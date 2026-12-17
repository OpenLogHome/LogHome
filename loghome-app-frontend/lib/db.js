// db.js
import Dexie from 'dexie';

const articleDB = new Dexie('loghomeArticleDatabase');
articleDB.version(1).stores({
  articles: 'article_id, article_type, title, content, novel_id, article_chapter, update_time',
  novels: 'novel_id, name, content, author_id, picUrl, create_time, update_time, is_complete, text_count, novel_type'
});

const imgDB = new Dexie('loghomeImgDatabase');
imgDB.version(1).stores({
  imgs: 'img_url, img_hash, img_blob, last_accessed_time',
});

const writerArticleDB = new Dexie('writerArticleDatabase');
writerArticleDB.version(6).stores({
  articles: `++id, article_id, user_id, [user_id+article_id], title, content, create_time, is_slow_save`
})

const textCorrectionDB = new Dexie('textCorrectionDatabase');
textCorrectionDB.version(1).stores({
  standardCache: 'id',
  standardIgnored: 'id',
  smartCache: 'id',
  smartIgnored: 'id',
});

export { articleDB, imgDB, writerArticleDB, textCorrectionDB };

// Explicit downloads and unsynchronized data have their own lifecycle.
const offlineDB = new Dexie('loghomeOffline');
offlineDB.version(1).stores({
  readerCatalogs: 'novel_id',
  downloads: 'article_id, novel_id',
  downloadImages: 'img_url',
  readingProgress: '[user_id+novel_id], user_id',
  writerCatalogs: '[user_id+novel_id], user_id',
  writerSnapshots: '[user_id+article_id], user_id, novel_id',
  writerDrafts: '[user_id+article_id], user_id, [user_id+novel_id], create_key'
});
offlineDB.version(2).stores({
  readerDownloadJobs: 'novel_id, state'
});

export { offlineDB };
