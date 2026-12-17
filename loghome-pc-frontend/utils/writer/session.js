import { writerGet, writerPost, writerIdentity, writerRequest } from "./api";
import {
  persistWriterDraft,
  readWriterDraft,
  writerSignature,
  writerTime,
} from "./drafts";
import { validateWriterContent } from "./validate";

// One session per chapter. Never let a late response mutate another chapter.
export class WriterSession {
  constructor({
    onState = () => {},
    api = { get: writerGet, post: writerPost },
    drafts = { persist: persistWriterDraft, read: readWriterDraft },
    identity = writerIdentity(),
  } = {}) {
    this.api = api;
    this.drafts = drafts;
    this.identity = identity;
    this.onState = onState;
    this.sessionId = `pc_${Date.now()}_${Math.random().toString(36).slice(2)}`;
    this.article = null;
    this.baseline = "";
    this.publishedSignature = null;
    this.writable = false;
    this.closed = false;
    this.saving = null;
    this.baseWriter = null;
    this.supportsConditionalSave = false;
    this.unacknowledgedUploads = [];
  }
  state(status, detail = "") {
    if (!this.closed) this.onState({ status, detail });
  }
  async open(id) {
    const [reader, initialWriter] = await Promise.all([
      this.api.get("get_article", { id }),
      this.api.get("get_article_writer", { id }),
    ]);
    if (!reader || Number(reader.article_id) !== Number(id))
      throw new Error("章节不存在或无权访问");
    this.publishedSignature = writerSignature(reader);
    let writer = initialWriter;
    this.supportsConditionalSave = writer?.supports_conditional_save === true;
    this.article = { ...reader, ...(writer || {}) };
    validateWriterContent(this.article);
    this.setBaseline(this.article);
    const access = this.article.current_access || {};
    const realtime =
      this.article.collaboration &&
      this.article.collaboration.mode === "realtime_crdt";
    if (access.can_edit_draft && !realtime) {
      try {
        await this.api.post("claim_article_edit_lock", {
          article_id: id,
          session_id: this.sessionId,
        });
        this.writable = true;
        if (!writer) {
          await this.api.post("sync_article_writer_from_reader", {
            article_id: id,
            edit_session_id: this.sessionId,
            create_time: writerTime(),
          });
          writer = await this.api.get("get_article_writer", { id });
          this.supportsConditionalSave = writer?.supports_conditional_save === true;
          this.article = { ...this.article, ...writer };
          this.setBaseline(this.article);
        }
        this.heartbeat = setInterval(() => this.renew(), 20000);
      } catch (error) {
        this.state(
          "readonly",
          error.data && error.data.lock
            ? `${error.data.lock.name || "其他作者"} 正在编辑`
            : error.message
        );
        return { article: this.article, readonly: true, error };
      }
    }
    const local = await this.drafts.read(this.identity.id, id);
    this.state(realtime ? "connecting" : this.writable ? "synced" : "readonly");
    return {
      article: this.article,
      local: local && writerSignature(local) !== this.baseline ? local : null,
      readonly: !this.writable && !realtime,
    };
  }
  async renew() {
    if (this.closed || !this.writable) return;
    try {
      await this.api.post("heartbeat_article_edit_lock", {
        article_id: this.article.article_id,
        session_id: this.sessionId,
      });
    } catch (error) {
      this.writable = false;
      clearInterval(this.heartbeat);
      this.state(
        "readonly",
        `编辑锁失效：${error.message}。本机草稿已保留，请重新进入章节。`
      );
    }
  }
  async backup(snapshot = false) {
    if (this.article)
      return this.drafts.persist(
        this.identity.id,
        { ...this.article },
        this.baseline,
        snapshot
      );
  }
  async save(snapshot = false) {
    if (this.saving) {
      await this.saving;
      if (writerSignature(this.article) !== this.baseline)
        return this.save(snapshot);
      if (snapshot) await this.backup(true);
      return;
    }
    const pending = this.saveOnce(snapshot);
    this.saving = pending;
    try {
      return await pending;
    } finally {
      if (this.saving === pending) this.saving = null;
    }
  }
  async saveOnce(snapshot) {
    await this.backup(snapshot);
    if (!this.writable || this.closed)
      throw new Error("当前章节不可写入云端，本机草稿已保留");
    const captured = { ...this.article },
      signature = writerSignature(captured);
    if (signature === this.baseline) {
      this.state("synced");
      return;
    }
    return this.upload(captured, signature, snapshot);
  }
  isOwnUnacknowledgedRemote(remote) {
    if (!remote || !this.unacknowledgedUploads.length) return false;
    const remoteSessionId = remote.edit_session_id || "";
    if (remoteSessionId && remoteSessionId !== this.sessionId) return false;
    const remoteSignature = writerSignature(remote);
    const remoteCreateTime = remote.create_time
      ? String(remote.create_time)
      : "";
    return this.unacknowledgedUploads.some((entry) => {
      if (remoteCreateTime && entry.create_time !== remoteCreateTime)
        return false;
      if (entry.signature === remoteSignature) return true;
      return Boolean(
        remoteSessionId === this.sessionId &&
          remoteCreateTime &&
          entry.title === (remote.title || "")
      );
    });
  }
  recordUnacknowledgedUpload(entry) {
    this.unacknowledgedUploads = [
      ...this.unacknowledgedUploads.filter(
        (item) =>
          item.create_time !== entry.create_time ||
          item.signature !== entry.signature
      ),
      entry,
    ].slice(-5);
  }
  acknowledgeSnapshot(captured, meta) {
    this.baseline = writerSignature(captured);
    this.baseWriter = meta?.content_hash
      ? { content_hash: meta.content_hash, title: meta.title ?? captured.title }
      : null;
    this.unacknowledgedUploads = [];
    if (this.article && meta) {
      if (meta.updated_at) this.article.updated_at = meta.updated_at;
      if (meta.create_time) this.article.create_time = meta.create_time;
      if (meta.content_hash) this.article.content_hash = meta.content_hash;
    }
  }
  async upload(captured, signature, snapshot, retried = false) {
    this.state("saving");
    const createTime = writerTime();
    let attemptedUpload = false;
    try {
      const baseWriter = this.supportsConditionalSave && this.baseWriter;
      if (!baseWriter) {
        const remote = await this.api.get("get_article_writer", {
          id: captured.article_id,
        });
        if (remote && writerSignature(remote) !== this.baseline) {
          if (this.isOwnUnacknowledgedRemote(remote)) {
            this.setBaseline(remote);
            if (this.article) {
              if (remote.updated_at) this.article.updated_at = remote.updated_at;
              if (remote.create_time) this.article.create_time = remote.create_time;
              if (remote.content_hash) this.article.content_hash = remote.content_hash;
            }
            if (signature === this.baseline) {
              await this.backup(false);
              this.state(
                writerSignature(this.article) === signature
                  ? "synced"
                  : "pending"
              );
              return { writer_snapshot: remote };
            }
          } else {
            const error = new Error("云端内容已变化，请比较本机与云端版本后继续");
            error.remote = remote;
            throw error;
          }
        }
      }
      const unacknowledged = this.unacknowledgedUploads.map(
        ({ create_time, title }) => ({ create_time, title })
      );
      const conditionalBase =
        this.supportsConditionalSave && this.baseWriter
          ? unacknowledged.length
            ? { ...this.baseWriter, unacknowledged }
            : this.baseWriter
          : null;
      attemptedUpload = true;
      const result = await this.api.post("upload_article_writer", {
        article_id: captured.article_id,
        novel_id: captured.novel_id,
        title: captured.title,
        content: captured.content,
        create_time: createTime,
        is_fast_save: !snapshot,
        edit_session_id: this.sessionId,
        ...(conditionalBase ? { base_writer: conditionalBase } : {}),
      });
      const meta = result && result.writer_snapshot;
      this.acknowledgeSnapshot(captured, meta);
      await this.backup(false);
      this.state(
        writerSignature(this.article) === signature ? "synced" : "pending"
      );
      return result;
    } catch (error) {
      if (
        attemptedUpload &&
        (!error.status || error.status >= 500) &&
        error.data?.code !== "writer_revision_conflict"
      ) {
        this.recordUnacknowledgedUpload({
          signature,
          title: captured.title || "",
          create_time: createTime,
        });
      }
      if (error.data?.code === "writer_revision_conflict") {
        const remote = await this.api
          .get("get_article_writer", {
            id: captured.article_id,
          })
          .catch(() => null);
        if (!retried && remote && this.isOwnUnacknowledgedRemote(remote)) {
          this.setBaseline(remote);
          if (this.article) {
            if (remote.updated_at) this.article.updated_at = remote.updated_at;
            if (remote.create_time) this.article.create_time = remote.create_time;
            if (remote.content_hash) this.article.content_hash = remote.content_hash;
          }
          if (signature === this.baseline) {
            await this.backup(false);
            this.state(
              writerSignature(this.article) === signature ? "synced" : "pending"
            );
            return { writer_snapshot: remote };
          }
          return this.upload(captured, signature, snapshot, true);
        }
        error.remote = remote;
      }
      this.state(error.remote ? "conflict" : "offline", error.message);
      throw error;
    }
  }
  adoptRemote(remote) {
    this.article = { ...this.article, ...remote };
    this.setBaseline(this.article);
    this.state("synced");
    return this.article;
  }
  setBaseline(article) {
    this.baseline = writerSignature(article);
    this.baseWriter = article.content_hash
      ? { content_hash: article.content_hash, title: article.title || "" }
      : null;
    this.unacknowledgedUploads = [];
  }
  async close() {
    clearInterval(this.heartbeat);
    await this.backup(false);
    if (this.saving) await this.saving.catch(() => {});
    this.closed = true;
    if (this.writable && this.article)
      await this.api
        .post("release_article_edit_lock", {
          article_id: this.article.article_id,
          session_id: this.sessionId,
        })
        .catch(() => {});
    this.writable = false;
  }
  releaseOnUnload() {
    if (this.writable && this.article)
      writerRequest("/essays/release_article_edit_lock", {
        method: "POST",
        keepalive: true,
        body: {
          article_id: this.article.article_id,
          session_id: this.sessionId,
        },
      }).catch(() => {});
  }
}
