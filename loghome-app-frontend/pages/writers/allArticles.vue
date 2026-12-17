<template>
	<view class="content" v-dark :style="{ '--statusBarHeight': 0 + 'px' }">
		<div class="articles">
			<div class="searchPanel">
				<el-input
					v-model="searchQuery"
					clearable
					prefix-icon="el-icon-search"
					maxlength="60"
					:placeholder="$t('writer.work.search.placeholder', { scope: searchScopeText })"
					@input="handleSearchInput"
					@clear="clearSearch"
				></el-input>
				<div class="searchMeta">
					<!-- <span>{{ searchScopeText }}</span> -->
					<span v-if="hasActiveSearch && !searchLoading && !searchError">{{ searchSummaryText }}</span>
				</div>
			</div>
			<div class="articlesSkeleton" v-if="isLoading" :aria-label="$t('writer.work.search.chaptersLoading')">
				<div class="articleSkeleton" v-for="index in 7" :key="index">
					<div class="skeletonBlock skeletonTitle" :class="`skeletonWidth${index % 3}`"></div>
					<div class="skeletonBlock skeletonMeta"></div>
				</div>
			</div>
			<div v-else-if="hasActiveSearch" class="searchResults">
				<div class="searchStateCard" v-if="searchLoading">
					<i class="el-icon-loading"></i>
					<span>{{ searchStatusText }}</span>
				</div>
				<div class="searchStateCard error" v-else-if="searchError">
					<i class="el-icon-warning-outline"></i>
					<span>{{ searchError }}</span>
				</div>
				<div class="searchStateCard empty" v-else-if="searchResults.length === 0">
					<i class="el-icon-document"></i>
					<span>{{ $t('writer.work.search.empty') }}</span>
				</div>
				<div v-else class="searchResultList">
					<div
						class="searchResultCard"
						v-for="item in searchResults"
						:key="item.resultKey"
						@click="openSearchResult(item)"
					>
						<div class="searchResultHeader">
							<div class="searchResultTitle" v-html="item.highlightedTitle"></div>
							<div class="searchResultTags">
								<el-tag size="mini" effect="dark" :type="item.versionTagType" disable-transitions>{{ item.versionLabel }}</el-tag>
								<el-tag size="mini" effect="plain" v-if="item.typeLabel" disable-transitions>{{ item.typeLabel }}</el-tag>
							</div>
						</div>
						<div class="searchResultMeta">
							{{ item.chapterLabel }}
							<span v-if="item.matchLabel"> · {{ item.matchLabel }}</span>
						</div>
						<div class="searchResultParagraph" v-html="item.highlightedPreview"></div>
					</div>
				</div>
			</div>
			<template v-else>
				<uni-collapse accordion @touchstart.native="touchstart" @touchend.native="touchend"
					@touchmove.native="touchmove">
					<uni-collapse-item class="titleOuter" v-for="item in renderedArticles" :key="item.article_id"
					:mainClick="gotoEditor" :clickInfo="item"
					:class="{
						'splitterRow': item.article_type == 'spliter',
						'selectedRow': frameInfo.isEnabled && frameInfo.currentSelected == item.article_id
					}">
						<template v-slot:title>
							<div class="title">
								{{ item.title }}
								<el-tag type="success" v-if="item.article_type == 'worldOutline'" effect="dark" disable-transitions
									style="margin-left:10rpx; transform:translateY(-5rpx)" size="mini">{{ $t('writer.work.labels.outline') }}</el-tag>
								<el-tag type="success" v-if="item.article_type == 'worldVocabulary'" effect="dark" disable-transitions
									style="margin-left:10rpx; transform:translateY(-5rpx)" size="mini">{{ $t('writer.work.labels.vocabulary') }}</el-tag>
								<el-tag type="info" v-if="item.article_type == 'spliter'" effect="dark" disable-transitions
									style="margin-left:10rpx; transform:translateY(-5rpx)" size="mini">{{ $t('writer.work.labels.volume') }}</el-tag>
								<el-tag type="danger" v-if="item.is_draft == true" effect="dark" disable-transitions
									style="margin-left:10rpx; transform:translateY(-5rpx)" size="mini">{{ $t('writer.work.labels.draft') }}</el-tag>
								<el-tag v-if="item.localDraft" :type="item.localDraft.conflict ? 'danger' : 'warning'" size="mini"
									style="margin-left:10rpx; transform:translateY(-5rpx)" disable-transitions>{{ $t(item.localDraft.conflict ? 'writer.work.labels.cloudConflict' : 'offline.pendingShort') }}</el-tag>
								<el-tag
									type="success"
									v-if="item.collaboration_mode === 'realtime_crdt'"
									effect="dark"
									disable-transitions
									style="margin-left:10rpx; transform:translateY(-5rpx)"
									size="mini"
								> {{ $t('writer.work.labels.realtimeCollaboration') }}</el-tag>
								<div
									v-if="item.collaboration_mode === 'realtime_crdt' && item.realtime_collaborators && item.realtime_collaborators.length"
									class="realtimeCollaborators"
									:aria-label="$t('writer.work.labels.collaboratorsEditing', { count: item.realtime_collaborators.length })"
									@click.stop="gotoEditor(item)"
								>
									<span
										v-for="(participant, participantIndex) in getRealtimeCollaboratorStack(item)"
										:key="participant.user_id"
										class="realtimeCollaboratorAvatarWrap"
										:style="{ borderColor: participant.color, zIndex: 20 - participantIndex }"
										:title="$t('writer.work.labels.editingNow', { name: participant.name })"
									>
										<img
											class="realtimeCollaboratorAvatar"
											:src="participant.avatar_url"
											onerror="this.onerror=null;this.src='./static/user/defaultAvatar.jpg'"
										/>
									</span>
									<span
										v-if="getRealtimeCollaboratorOverflow(item) > 0"
										class="realtimeCollaboratorAvatarWrap realtimeCollaboratorOverflow"
									>
										+{{ getRealtimeCollaboratorOverflow(item) }}
									</span>
								</div>
								<el-tag type="warning" v-if="item.feedback_count && item.feedback_count > 0" effect="dark" disable-transitions
									style="margin-left:10rpx; transform:translateY(-5rpx)"
									size="mini">{{ $t('writer.work.labels.feedbackCount', { count: item.feedback_count }) }}</el-tag>
								<el-tag type="danger" v-if="item.hasWriterModify == true && item.is_draft == false" disable-transitions
									style="margin-left:10rpx; transform:translateY(-5rpx)" size="mini">{{ $t('writer.work.labels.publishedEdited') }}</el-tag>
								<el-tag type="warning" v-if="!item.localDraft && item.collaboration_mode !== 'realtime_crdt' && item.isSyncing == true" disable-transitions
									style="margin-left:10rpx; transform:translateY(-5rpx)" size="mini" effect="dark">Syncing</el-tag>
								<el-tag type="info" v-if="!item.localDraft && item.collaboration_mode !== 'realtime_crdt' && item.hasCloudCollision == true" disable-transitions
									style="margin-left:10rpx; transform:translateY(-5rpx)" size="mini" effect="dark" >
									<i class="el-icon-warning-outline" style="margin-right: 5rpx;"></i>{{ $t('writer.work.labels.cloudConflict') }}
								</el-tag>
								<el-tag
									type="warning"
									v-if="item.collaboration_mode !== 'realtime_crdt' && item.remoteEditSummary"
									style="margin-left:10rpx; transform:translateY(-5rpx)"
									size="mini"
									effect="dark"
									disable-transitions
								>
									{{ item.remoteEditSummary }}
								</el-tag>
								<div class="activeEditor" v-if="item.collaboration_mode !== 'realtime_crdt' && item.active_editor">
									<img
										class="activeEditorAvatar"
										:src="item.active_editor.avatar_url"
										onerror="this.onerror=null;this.src='./static/user/defaultAvatar.jpg'"
									/>
									<span>
										{{ Number(item.active_editor.user_id) === Number(currentUserId) ? $t('writer.work.labels.youAreEditing') : $t('writer.work.labels.editingNow', { name: item.active_editor.name }) }}
									</span>
								</div>
								<i class="el-icon-loading articleStatusLoading" v-if="item.isCheckingStatus"></i>

							</div>
							<div class="miniTitle">
								<div v-if="item.article_type != 'spliter' && item.localDraft">
									{{ $t('writer.work.common.charCount', { count: getLocalDraftTextCount(item) }) }}
									{{ formatLocalDraftTime(item.localDraft.updated_at) }}
								</div>
								<div
									v-else-if="!item.offlineLocal && item.article_type != 'spliter' && item.hasWriterModify">
									{{ $t('writer.work.common.charCount', { count: item.modifiedTextCount }) }}
									{{ item.modify_time }}
								</div>
								<div v-else-if="item.article_type != 'spliter' && !item.offlineLocal">
									{{ $t('writer.work.common.charCount', { count: item.text_count }) }}
									{{ utc2beijing(item.update_time) }}
								</div>
							</div>
						</template>
						<view class="menuContent">
							<navigator @click="gotoEditor(item)">
								<div class="subTitle">
									<uni-icons type="compose" size="20" :color="actionIconColor" />
									<span>{{ item.article_type == 'spliter' ? $t('writer.work.actions.editVolumeInfo') : $t('writer.work.actions.edit') }}</span>
								</div>
							</navigator>
							<navigator :url="'../readers/article?id=' + item.article_id" open-type="navigate"
								v-show="item.is_draft == false && !frameInfo.isEnabled">
								<div class="subTitle">
									<uni-icons type="eye" size="20" :color="actionIconColor" />
									<span>{{ $t('writer.work.actions.read') }}</span>
								</div>
							</navigator>
							<navigator :url="'./chapterTimeMachine?id=' + item.article_id + '&novelId=' + item.novel_id"
								open-type="navigate" v-show="!item.offlineLocal && item.article_type != 'spliter'">
								<div class="subTitle">
									<uni-icons type="loop" size="20" :color="actionIconColor" />
									<span>{{ $t('writer.work.actions.chapterTimeMachine') }}</span>
								</div>
							</navigator>
							<navigator :url="'./articleFeedbacks?id=' + item.article_id" open-type="navigate"
								v-show="item.article_type != 'spliter' && item.feedback_count > 0">
								<div class="subTitle">
									<uni-icons type="help" size="20" :color="actionIconColor" />
									<span>{{ $t('writer.work.actions.feedbacks', { count: item.feedback_count }) }}</span>
								</div>
							</navigator>
							<div
								v-if="!item.offlineLocal && !offlineCatalog && isOwner && supportsRealtimeCollaboration(item)"
								class="subTitle collaborationModeAction"
								:class="{
									disabled: isCollaborationModeSwitching(item),
									realtime: item.collaboration_mode === 'realtime_crdt'
								}"
								@click.stop="confirmCollaborationModeSwitch(item)"
							>
								<i
									v-if="isCollaborationModeSwitching(item)"
									class="el-icon-loading"
								></i>
								<uni-icons
									v-else
									type="link"
									size="20"
									:color="actionIconColor"
								/>
								<span>{{ getCollaborationModeActionText(item) }}</span>
							</div>
							<div class="subTitle" @click="discardLocalDraft(item)" v-show="!item.offlineLocal && item.localDraft">
								<uni-icons type="loop" size="20" :color="actionIconColor" />
								<span>{{ $t('offline.discardLocalDraft') }}</span>
							</div>
							<div class="subTitle" @click="deleteLocalOnlyDraft(item)" v-show="item.offlineLocal">
								<uni-icons type="trash" size="20" :color="actionIconColor" />
								<span>{{ $t('offline.deleteLocalDraft') }}</span>
							</div>
							<div class="subTitle" @click="deleteArticle(item.article_id)" v-show="!item.offlineLocal && !offlineCatalog && canDeleteArticle">
								<uni-icons type="trash" size="20" :color="actionIconColor" />
								<span>{{ item.article_type == 'spliter' ? $t('writer.work.actions.deleteVolume') : $t('writer.work.actions.delete') }}</span>
							</div>
						</view>
					</uni-collapse-item>
				</uni-collapse>
				<div v-if="renderedArticles.length < shownArticles.length" ref="moreArticles" class="moreArticles">
					<button @click="loadMoreArticles">{{ $t('common.loadMore.more') }}</button>
				</div>
				<view v-if="offlineCatalog && !articles.length && !canAddArticle" class="searchStateCard empty">
					{{ $t('offline.noWriterCatalog') }}
				</view>
				<div class="newArticle" v-if="novel.novel_type != 'world' && canAddArticle">
					<div class="tit">{{ $t('writer.work.newArticle.normalTitle') }}</div>
					<div class="share">
						<div class="add richArticle" @click="addArticle('richtext')">
							{{ $t('writer.work.newArticle.addChapter') }}
						</div>
					</div>
					<div class="monopolize" v-show="!offlineCatalog && bookPart.currentPart.id == -1">
						<div class="add split" @click="addArticle('spliter')">
							{{ $t('writer.work.newArticle.addVolume') }}
						</div>
					</div>
				</div>
				<div class="newArticle" v-show="novel.novel_type == 'world' && canAddArticle && !offlineCatalog">
					<div class="tit">{{ $t('writer.work.newArticle.settingsTitle') }}</div>
					<div class="share">
						<div class="add commonArticle" @click="addArticle('worldOutline')">
							{{ $t('writer.work.newArticle.addOutline') }}
						</div>
						<div class="add richArticle" @click="addArticle('worldVocabulary')">
							{{ $t('writer.work.newArticle.addVocabulary') }}
						</div>
					</div>
					<div class="monopolize" v-show="bookPart.currentPart.id == -1">
						<div class="add split" @click="addArticle('spliter')">
							{{ $t('writer.work.newArticle.addVolume') }}
						</div>
					</div>
				</div>
			</template>
		</div>
		<uni-popup
			ref="setPopup"
			type="top"
			style="z-index:101"
			:background-color="bookPartPopupBackground"
		>
			<div class="bookParts">
				<navigator v-for="(item, index) in bookPart.parts" :key="index" @click="changeBookPart(item, true)">
					<div class="part" :class="{ 'selected': item.id == bookPart.currentPart.id }">
						<div class="partTitle">{{ item.id == -1 ? $t('writer.work.volume.all') : item.name }}</div>
					</div>
				</navigator>
			</div>
		</uni-popup>
		<uni-popup ref="splitterRenamePopup" type="dialog">
			<view class="splitterRenameDialog">
				<uni-popup-dialog
					mode="input"
					:title="$t('writer.work.volume.renameTitle')"
					:placeholder="$t('writer.work.volume.renamePlaceholder')"
					:value="splitterRenameValue"
					:cancel-text="$t('common.cancel')"
					:confirm-text="$t('common.confirm')"
					:before-close="true"
					@confirm="confirmSplitterRename"
					@close="closeSplitterRename"
				></uni-popup-dialog>
			</view>
		</uni-popup>
		<uni-popup ref="exportPopup" type="bottom" :background-color="popupBackground">
			<view class="share-popup">
				<view class="share-title">{{ $t('writer.work.export.title') }}</view>
				<view class="share-content">
					<view class="share-item" @click="exportSimple">
						<image :src="'./static/simple_pack.png'" mode=""></image>
						<view class="share-text">{{ $t('writer.work.export.packageOnly') }}</view>
					</view>
					<view class="share-item" @click="exportAdvanced">
						<image :src="'./static/e_book.png'" mode=""></image>
						<view class="share-text">{{ $t('writer.work.export.ebook') }} <text style="font-size: 20rpx; color: #ff0000; border: 1rpx solid #ff0000; border-radius: 4rpx; padding: 0 4rpx; margin-left: 8rpx;">{{ $t('writer.work.export.membershipOnly') }}</text></view>
					</view>
				</view>
				<view class="share-bottom">
					<view class="share-btn-cancel" @click="cancelExport">{{ $t('common.cancel') }}</view>
				</view>
			</view>
		</uni-popup>
	</view>
</template>

<script>
import axios from 'axios'
import uniCollapse from '../../uni_modules/uni-collapse/components/uni-collapse/uni-collapse.vue'
import uniCollapseItem from '../../uni_modules/uni-collapse/components/uni-collapse-item/uni-collapse-item.vue'
import uniIcons from '../../uni_modules/uni-icons/components/uni-icons/uni-icons.vue'
import darkModeMixin from '@/mixins/dark-mode.js'
import { writerArticleDB, offlineDB } from "../../lib/db.js"
import { isOffline } from "../../lib/connectivity.js"
import { localAccountId } from "../../lib/offlineSession.js"
import { countOfflineDraftText, createOfflineDraft, getOfflineDrafts, mergeWriterCatalog, OFFLINE_DRAFT_CHANGE_EVENT, removeOfflineDraft } from "../../lib/offlineWriter.js"
import {
	clearWriterSyncState,
	computeWriterContentHash,
	readWriterSyncState,
} from "../../lib/writerSyncState.js"
import { areLegacyContentsEquivalent } from "../../lib/writerEditorLegacyAdapter.js"

const SYNC_RECHECK_DELAY_MS = 3000;
const SEARCH_DEBOUNCE_MS = 250;
const REALTIME_PRESENCE_POLL_MS = 10000;
const REALTIME_PRESENCE_BATCH_SIZE = 100;
const REALTIME_AVATAR_STACK_LIMIT = 4;
const CATALOG_RENDER_BATCH_SIZE = 30;
const CATALOG_STATUS_BATCH_SIZE = 30;
const RECOVERABLE_SYNC_STATE_STATUSES = ["pending", "invalidated"];

export default {
	components: {
		uniCollapse, uniCollapseItem, uniIcons
	},
	mixins: [darkModeMixin],
	data() {
		return {
			offlineCatalog: false,
			creatingLocalChapter: false,
			uid: 0,
			worldId: 0,
			currentUserId: 0,
			bookName: "",
			novel: {},
			novelAccess: {
				access_role: "",
				can_add_article: false,
				can_delete_article: false,
				can_sort_article: false,
				can_manage_structure: false,
				can_publish: false,
				can_edit_draft: false,
			},
			articles: [],
			shownArticles: [],
			visibleArticleCount: CATALOG_RENDER_BATCH_SIZE,
			pageVisible: true,
			bookPart: {
				currentPart: { id: -1, name: "" },
				parts: [],
				btnOpened: false
			},
			titleBtn: undefined,
			startTouchX: 0,
			startTouchY: 0,
			touchNotMoved: true,
			frameInfo: {
				isEnabled: false,
				currentSelected: -1
			},
			statusRecheckTimers: {},
			articleHistoryMetaCache: {},
			searchQuery: "",
			searchResults: [],
			searchLoading: false,
			searchError: "",
			searchStatusText: "",
			searchSnapshotMap: {},
			searchLocalLatestMap: {},
			searchDocumentMap: {},
			searchPreparedNovelId: 0,
			searchMaterialsPromise: null,
			searchRequestId: 0,
			isLoading: true,
			hasLoadedPage: false,
			refreshPromise: null,
			refreshRequestId: 0,
			statusCheckGeneration: 0,
			statusCheckTimer: null,
			feedbackCountsTimer: null,
			feedbackCountsRequestId: 0,
			searchDebounceTimer: null,
			collaborationModeSwitchingArticleId: null,
			realtimePresenceTimer: null,
			realtimePresenceRequestId: 0,
			splitterRenameTargetId: null,
			splitterRenameValue: ""
		}
	},
	computed: {
		renderedArticles() {
			return this.shownArticles.slice(0, this.visibleArticleCount);
		},
		actionIconColor() {
			return this.isDarkMode ? '#e7b37d' : 'rgb(113, 52, 24)';
		},
		bookPartPopupBackground() {
			return this.isDarkMode ? '#1e1e1e' : '#fff2d9';
		},
		popupBackground() {
			return this.isDarkMode ? '#252525' : '#ffffff';
		},
		canAddArticle() {
			return this.novelAccess && this.novelAccess.can_add_article === true;
		},
		canDeleteArticle() {
			return this.novelAccess && this.novelAccess.can_delete_article === true;
		},
		canSortArticle() {
			return this.novelAccess && this.novelAccess.can_sort_article === true;
		},
		canEditDraft() {
			return this.novelAccess && this.novelAccess.can_edit_draft === true;
		},
		canPublishArticle() {
			return this.novelAccess && this.novelAccess.can_publish === true;
		},
		canManageStructure() {
			return this.novelAccess && this.novelAccess.can_manage_structure === true;
		},
		isOwner() {
			return this.novelAccess && this.novelAccess.access_role === "owner";
		},
		normalizedSearchQuery() {
			return String(this.searchQuery || "").trim();
		},
		hasActiveSearch() {
			return this.normalizedSearchQuery.length > 0;
		},
		searchScopeText() {
			if (this.bookPart.currentPart && this.bookPart.currentPart.id !== -1) {
				return `${this.bookPart.currentPart.name}`;
			}
			return this.$t('writer.work.search.allChapters');
		},
		searchSummaryText() {
			return this.$t('writer.work.search.summary', { count: this.searchResults.length });
		},
		currentPartDisplayName() {
			return this.bookPart.currentPart.id === -1
				? this.$t('writer.work.volume.all')
				: this.bookPart.currentPart.name;
		},
	},
	onLoad(option) {
		if (JSON.stringify(option) == "{}") {
			this.isLoading = false;
			uni.showToast({
				title: "undefined",
				icon: 'none',
				duration: 2000
			});
			return;
		}
		window.addEventListener(OFFLINE_DRAFT_CHANGE_EVENT, this.handleOfflineDraftsChanged);
		window.addEventListener('storage', this.handleOfflineDraftStorageChange);
		document.addEventListener('visibilitychange', this.refreshCatalogOnResume);
		this.uid = option.id;
		this.worldId = option.worldId;
		this.refreshPage(true);
	},
	onShow() {
		this.pageVisible = true;
		this.refreshPage();
		if (!this.$offlineState || this.$offlineState.status === 'online') this.startRealtimePresencePolling();
		setTimeout(() => {
			this.titleBtn = document.getElementsByClassName("uni-page-head__title")[0];
			if (!this.titleBtn) return;
			this.titleBtn.addEventListener("click", this.toggleTitleBtn);
			this.titleBtn.style.fontSize = "17px";
		}, 200)
		
		// 检测是否运行在iframe中并与父框架通信
		this.checkFrameEnvironment();
	},
	onHide() {
		this.pageVisible = false;
		this.disconnectCatalogObserver();
		this.stopRealtimePresencePolling();
		this.statusCheckGeneration += 1;
		this.feedbackCountsRequestId += 1;
		if (this.statusCheckTimer) {
			clearTimeout(this.statusCheckTimer);
			this.statusCheckTimer = null;
		}
		if (this.feedbackCountsTimer) {
			clearTimeout(this.feedbackCountsTimer);
			this.feedbackCountsTimer = null;
		}
	},
	beforeDestroy() {
		window.removeEventListener(OFFLINE_DRAFT_CHANGE_EVENT, this.handleOfflineDraftsChanged);
		window.removeEventListener('storage', this.handleOfflineDraftStorageChange);
		document.removeEventListener('visibilitychange', this.refreshCatalogOnResume);
		this.pageVisible = false;
		this.disconnectCatalogObserver();
		this.stopRealtimePresencePolling();
		this.refreshRequestId += 1;
		this.statusCheckGeneration += 1;
		this.feedbackCountsRequestId += 1;
		if (this.statusCheckTimer) {
			clearTimeout(this.statusCheckTimer);
		}
		if (this.feedbackCountsTimer) {
			clearTimeout(this.feedbackCountsTimer);
		}
		if (this.titleBtn) {
			this.titleBtn.removeEventListener("click", this.toggleTitleBtn);
		}
		// 清理postMessage事件监听器
		window.removeEventListener('message', this.handleParentMessage);
		Object.values(this.statusRecheckTimers).forEach((timerId) => {
			clearTimeout(timerId);
		});
		if (this.searchDebounceTimer) {
			clearTimeout(this.searchDebounceTimer);
		}
		this.statusRecheckTimers = {};
		this.articleHistoryMetaCache = {};
	},
	onReachBottom() {
		this.loadMoreArticles();
	},
	methods: {
		getTokenInfo() {
			let token = JSON.parse(window.localStorage.getItem("token"));
			return token || null;
		},
		getAuthToken() {
			const token = this.getTokenInfo();
			return token ? token.tk : null;
		},
		getCollaborationHttpBaseUrl() {
			const override = window.localStorage.getItem("loghomeCollaborationHttpUrl");
			return String(override || this.$readerAiBaseUrl || "").replace(/\/+$/, "");
		},
		getRealtimeCollaboratorStack(article) {
			return Array.isArray(article && article.realtime_collaborators)
				? article.realtime_collaborators.slice(0, REALTIME_AVATAR_STACK_LIMIT)
				: [];
		},
		getRealtimeCollaboratorOverflow(article) {
			const count = Array.isArray(article && article.realtime_collaborators)
				? article.realtime_collaborators.length
				: 0;
			return Math.max(0, count - REALTIME_AVATAR_STACK_LIMIT);
		},
		async refreshRealtimePresence() {
			const articleIds = this.renderedArticles
				.filter((article) => article.collaboration_mode === "realtime_crdt")
				.map((article) => Number(article.article_id || 0))
				.filter((articleId) => articleId > 0);
			const requestId = ++this.realtimePresenceRequestId;
			if (articleIds.length === 0) return;

			const batches = [];
			for (let index = 0; index < articleIds.length; index += REALTIME_PRESENCE_BATCH_SIZE) {
				batches.push(articleIds.slice(index, index + REALTIME_PRESENCE_BATCH_SIZE));
			}

			try {
				const responses = await Promise.all(batches.map((batch) => axios.post(
					`${this.getCollaborationHttpBaseUrl()}/collaboration/presence`,
					{ article_ids: batch },
					{
						headers: {
							"Content-Type": "application/json",
							Authorization: "Bearer " + this.getAuthToken(),
						},
					}
				)));
				if (requestId !== this.realtimePresenceRequestId) return;

				const presenceByArticleId = {};
				responses.forEach((response) => {
					Object.assign(
						presenceByArticleId,
						response.data && response.data.data ? response.data.data : {}
					);
				});
				this.articles.forEach((article) => {
					if (article.collaboration_mode !== "realtime_crdt") return;
					const participants = presenceByArticleId[Number(article.article_id)] || [];
					this.$set(article, "realtime_collaborators", participants);
				});
			} catch (error) {
				// 在线状态只是辅助信息；临时失败时保留上一次成功结果。
			}
		},
		startRealtimePresencePolling() {
			this.stopRealtimePresencePolling();
			this.refreshRealtimePresence();
			this.realtimePresenceTimer = setInterval(
				() => this.refreshRealtimePresence(),
				REALTIME_PRESENCE_POLL_MS
			);
		},
		stopRealtimePresencePolling() {
			if (this.realtimePresenceTimer) {
				clearInterval(this.realtimePresenceTimer);
				this.realtimePresenceTimer = null;
			}
			this.realtimePresenceRequestId += 1;
		},
		supportsRealtimeCollaboration(article) {
			return ["text", "richtext"].includes(
				String((article && article.article_type) || "richtext")
			);
		},
		isCollaborationModeSwitching(article) {
			return Number(this.collaborationModeSwitchingArticleId || 0) ===
				Number(article && article.article_id || 0);
		},
		getCollaborationModeActionText(article) {
			if (this.isCollaborationModeSwitching(article)) {
				return this.$t('writer.work.collaboration.switchingMode');
			}
			return article && article.collaboration_mode === "realtime_crdt"
				? this.$t('writer.work.collaboration.disable')
				: this.$t('writer.work.collaboration.enable');
		},
		getCollaborationModeErrorMessage(error) {
			const data = error && error.response && error.response.data
				? error.response.data
				: {};
			const messages = {
				legacy_editor_active: this.$t('writer.work.collaboration.legacyEditorActive'),
				collaboration_disabled: this.$t('writer.work.collaboration.disabled'),
				unsupported_article_type: this.$t('writer.work.collaboration.unsupportedType'),
			};
			return messages[data.code] || data.msg || this.$t('writer.work.collaboration.switchFailed');
		},
		confirmCollaborationModeSwitch(article) {
			if (!this.isOwner || !this.supportsRealtimeCollaboration(article)) {
				this.showPermissionDenied(this.$t('writer.work.collaboration.ownerOnly'));
				return;
			}
			if (this.collaborationModeSwitchingArticleId) return;

			const enabling = article.collaboration_mode !== "realtime_crdt";
			uni.showModal({
				title: enabling ? this.$t('writer.work.collaboration.enableTitle') : this.$t('writer.work.collaboration.disableTitle'),
				content: enabling
					? this.$t('writer.work.collaboration.enableContent')
					: this.$t('writer.work.collaboration.disableContent'),
				confirmText: enabling ? this.$t('writer.work.collaboration.enableAction') : this.$t('writer.work.collaboration.disableAction'),
				cancelText: this.$t('common.cancel'),
				confirmColor: enabling ? "#409eff" : "#e6a23c",
				success: (result) => {
					if (result.confirm) this.switchArticleCollaborationMode(article, enabling);
				},
			});
		},
		async switchArticleCollaborationMode(article, enabling) {
			const articleId = Number(article && article.article_id || 0);
			if (!articleId) return;
			this.collaborationModeSwitchingArticleId = articleId;
			try {
				const response = await axios.post(
					`${this.getCollaborationHttpBaseUrl()}/collaboration/articles/${articleId}/mode`,
					{ mode: enabling ? "realtime_crdt" : "legacy_lock" },
					{
						headers: {
							"Content-Type": "application/json",
							Authorization: "Bearer " + this.getAuthToken(),
						},
					}
				);
				const nextMode = response.data && response.data.data
					? response.data.data.mode
					: enabling ? "realtime_crdt" : "legacy_lock";
				this.$set(article, "collaboration_mode", nextMode);
				this.$set(article, "active_editor", null);
				uni.showToast({
					title: enabling ? this.$t('writer.work.collaboration.enabledToast') : this.$t('writer.work.collaboration.disabledToast'),
					icon: "none",
					duration: 2000,
				});
				await this.refreshPage();
			} catch (error) {
				uni.showToast({
					title: this.getCollaborationModeErrorMessage(error),
					icon: "none",
					duration: 3000,
				});
			} finally {
				this.collaborationModeSwitchingArticleId = null;
			}
		},
		resolveCurrentUserId() {
			const token = this.getTokenInfo();
			this.currentUserId = token && token.id ? Number(token.id) : this.$offlineState ? localAccountId() : 0;
			return this.currentUserId;
		},
		async loadCollaborationInfo() {
			const tk = this.getAuthToken();
			const response = await axios.get(
				this.$baseUrl + "/essays/get_novel_collaboration_info?novel_id=" + this.uid,
				{
					headers: {
						"Content-Type": "application/json",
						Authorization: "Bearer " + tk,
					},
				}
			);
			this.novelAccess = response.data.access || this.novelAccess;
			return response.data;
		},
		scheduleFeedbackCountsLoad() {
			if (this.feedbackCountsTimer) {
				clearTimeout(this.feedbackCountsTimer);
			}
			const requestId = ++this.feedbackCountsRequestId;
			this.feedbackCountsTimer = setTimeout(() => {
				this.feedbackCountsTimer = null;
				this.loadFeedbackCounts(requestId);
			}, 120);
		},
		async loadFeedbackCounts(requestId = this.feedbackCountsRequestId) {
			try {
				const response = await axios.get(
					this.$baseUrl + "/essays/get_article_feedback_counts?id=" + this.uid,
					{
						headers: {
							"Content-Type": "application/json",
							Authorization: "Bearer " + this.getAuthToken(),
						},
					}
				);
				if (requestId !== this.feedbackCountsRequestId) return;
				const counts = {};
				(response.data || []).forEach((item) => {
					counts[Number(item.article_id)] = Number(item.feedback_count || 0);
				});
				(this.articles || []).forEach((article) => {
					this.$set(
						article,
						"feedback_count",
						counts[Number(article.article_id)] || 0
					);
				});
			} catch (error) {
				// 反馈数量只影响辅助徽标，不阻塞章节目录展示。
			}
		},
		showPermissionDenied(title) {
			uni.showToast({
				title: title || this.$t('writer.work.permission.noPermission'),
				icon: "none",
				duration: 2000,
			});
		},
		resolveInsertChapter() {
			const articles = this.articles.filter(article => !article.offlineLocal);
			if (this.bookPart.currentPart.id == -1) {
				return articles.length + 1;
			}

			let index = 0;
			for (index = 0; index < articles.length; index++) {
				let item = articles[index];
				if (item.article_id == this.bookPart.currentPart.id) {
					index++;
					break;
				}
			}
			for (; index < articles.length; index++) {
				let item = articles[index];
				if (item.article_type == "spliter") {
					break;
				}
			}
			return index + 1;
		},
		toggleTitleBtn() {
			if (!this.bookPart.btnOpened) {
				this.$refs.setPopup.open('top');
			} else {
				this.$refs.setPopup.close();
			}
			this.bookPart.btnOpened = !this.bookPart.btnOpened;
		},
		utc2beijing(utc_datetime) {
			// 转为正常的时间格式 年-月-日 时:分:秒
			var T_pos = utc_datetime.indexOf('T');
			var Z_pos = utc_datetime.indexOf('Z');
			var year_month_day = utc_datetime.substr(0, T_pos);
			var hour_minute_second = utc_datetime.substr(T_pos + 1, Z_pos - T_pos - 1);
			var new_datetime = year_month_day + " " + hour_minute_second; // 2017-03-31 08:02:06

			// 处理成为时间戳
			timestamp = new Date(Date.parse(new_datetime));
			timestamp = timestamp.getTime();
			timestamp = timestamp / 1000;

			// 增加8个小时，北京时间比utc时间多八个时区
			var timestamp = timestamp + 8 * 60 * 60;

			// 时间戳转为时间
			var beijing_datetime = new Date(parseInt(timestamp) * 1000).toLocaleString("chinese", { hour12: false }).replace(/年|月/g, "-").replace(/日/g, " ");
			return beijing_datetime; // 2017-03-31 16:02:06
		},
		resetSearchCache(preserveQuery = true) {
			if (this.searchDebounceTimer) {
				clearTimeout(this.searchDebounceTimer);
				this.searchDebounceTimer = null;
			}
			this.searchRequestId += 1;
			this.searchLoading = false;
			this.searchError = "";
			this.searchStatusText = this.$t('writer.work.search.searching');
			this.searchResults = [];
			this.searchSnapshotMap = {};
			this.searchLocalLatestMap = {};
			this.searchDocumentMap = {};
			this.searchPreparedNovelId = 0;
			this.searchMaterialsPromise = null;
			if (!preserveQuery) {
				this.searchQuery = "";
			}
		},
		handleSearchInput() {
			this.scheduleSearch();
		},
		clearSearch() {
			this.searchQuery = "";
			this.scheduleSearch(true);
		},
		scheduleSearch(force = false) {
			if (this.searchDebounceTimer) {
				clearTimeout(this.searchDebounceTimer);
				this.searchDebounceTimer = null;
			}

			if (!this.hasActiveSearch) {
				this.searchRequestId += 1;
				this.searchLoading = false;
				this.searchError = "";
				this.searchStatusText = this.$t('writer.work.search.searching');
				this.searchResults = [];
				this.observeMoreArticles();
				return;
			}

			if (force) {
				this.runSearch();
				return;
			}

			this.searchDebounceTimer = setTimeout(() => {
				this.runSearch();
			}, SEARCH_DEBOUNCE_MS);
		},
		async runSearch() {
			const query = this.normalizedSearchQuery;
			if (!query) {
				this.searchResults = [];
				this.searchLoading = false;
				this.searchError = "";
				return;
			}

			const requestId = ++this.searchRequestId;
			this.searchLoading = true;
			this.searchError = "";
			this.searchStatusText = this.$t('writer.work.search.searching');

			try {
				await this.ensureSearchMaterials();
				if (requestId !== this.searchRequestId) {
					return;
				}

				this.searchStatusText = this.$t('writer.work.search.searching');
				const results = this.buildSearchResults(query);
				if (requestId !== this.searchRequestId) {
					return;
				}
				this.searchResults = results;
			} catch (error) {
				if (requestId !== this.searchRequestId) {
					return;
				}
				this.searchResults = [];
				this.searchError = this.$t('writer.work.search.loadFailed');
			} finally {
				if (requestId === this.searchRequestId) {
					this.searchLoading = false;
				}
			}
		},
		async ensureSearchMaterials() {
			if (Number(this.searchPreparedNovelId) === Number(this.uid) && Object.keys(this.searchDocumentMap).length > 0) {
				return;
			}
			if (this.searchMaterialsPromise) {
				return this.searchMaterialsPromise;
			}

			this.searchMaterialsPromise = (async () => {
				this.searchStatusText = this.$t('writer.work.search.loadingContent');
				const tk = this.getAuthToken();
				const articleIdSet = new Set(
					(this.articles || []).map((item) => Number(item.article_id || 0)).filter(Boolean)
				);
				const [snapshotResponse, localRecords] = await Promise.all([
					this.offlineCatalog ? { data: [] } : axios.get(
						this.$baseUrl + "/essays/get_articles_search_snapshot?id=" + this.uid,
						{
							headers: {
								"Content-Type": "application/json",
								Authorization: "Bearer " + tk,
							},
						}
					),
					writerArticleDB.articles.where("user_id").equals(Number(this.currentUserId || 0)).toArray(),
				]);

				const snapshotList = Array.isArray(snapshotResponse.data) ? snapshotResponse.data : [];
				const snapshotMap = {};
				snapshotList.forEach((item) => {
					snapshotMap[Number(item.article_id)] = item;
				});

				const localLatestMap = {};
				(localRecords || []).forEach((record) => {
					const articleId = Number(record.article_id || 0);
					if (!articleIdSet.has(articleId)) {
						return;
					}
					const current = localLatestMap[articleId];
					if (!current || String(record.create_time || "") >= String(current.create_time || "")) {
						localLatestMap[articleId] = record;
					}
				});

				this.searchSnapshotMap = snapshotMap;
				this.searchLocalLatestMap = localLatestMap;
				this.buildSearchDocuments();
				this.searchPreparedNovelId = Number(this.uid);
			})().finally(() => {
				this.searchMaterialsPromise = null;
			});

			return this.searchMaterialsPromise;
		},
		buildSearchDocuments() {
			const documentMap = {};
			for (const article of this.articles || []) {
				const articleId = Number(article.article_id || 0);
				if (!articleId || article.article_type === "spliter") {
					continue;
				}
				const docs = this.buildDocumentsForArticle(article);
				if (docs.length > 0) {
					documentMap[articleId] = docs;
				}
			}
			this.searchDocumentMap = documentMap;
		},
		buildDocumentsForArticle(article) {
			const articleId = Number(article.article_id || 0);
			if (!articleId) {
				return [];
			}

			const snapshot = this.searchSnapshotMap[articleId] || null;
			const localLatest = this.searchLocalLatestMap[articleId] || null;
			const latestVersion = article.localDraft || this.resolveLatestSearchVersion(article, snapshot, localLatest) ||
				(this.offlineCatalog ? { title: article.title } : null);
			const publishedVersion = this.resolvePublishedSearchVersion(article, snapshot);
			const latestDoc = latestVersion
				? this.createSearchDocument(article, latestVersion, "latest", this.$t('writer.work.search.latestDraft'), 0)
				: null;
			const publishedDoc = publishedVersion
				? this.createSearchDocument(article, publishedVersion, "published", this.$t('writer.work.search.published'), 2)
				: null;

			if (latestDoc && publishedDoc && latestDoc.signature === publishedDoc.signature) {
				return [
					{
						...latestDoc,
						versionKey: "current",
						versionLabel: Number(article.is_draft) === 1 ? this.$t('writer.work.search.latestDraft') : this.$t('writer.work.search.currentVersion'),
						versionPriority: 1,
					},
				];
			}

			const docs = [];
			if (latestDoc) {
				docs.push(latestDoc);
			}
			if (publishedDoc) {
				docs.push(publishedDoc);
			}
			return docs;
		},
		resolvePublishedSearchVersion(article, snapshot) {
			if (Number(article.is_draft) === 1 || !snapshot || !snapshot.published) {
				return null;
			}
			return {
				title: snapshot.published.title || "",
				content: snapshot.published.content || "",
				timestamp: snapshot.published.update_time || "",
			};
		},
		resolveLatestSearchVersion(article, snapshot, localLatest) {
			const published = snapshot && snapshot.published
				? {
					title: snapshot.published.title || "",
					content: snapshot.published.content || "",
					timestamp: snapshot.published.update_time || "",
				}
				: null;
			const remoteLatest = snapshot && snapshot.latest_writer
				? {
					title: snapshot.latest_writer.title || "",
					content: snapshot.latest_writer.content || "",
					timestamp:
						snapshot.latest_writer.updated_at ||
						snapshot.latest_writer.create_time ||
						"",
				}
				: null;
			const localVersion = localLatest
				? {
					title: localLatest.title || "",
					content: localLatest.content || "",
					timestamp: localLatest.create_time || "",
				}
				: null;

			if (localVersion && remoteLatest) {
				return this.normalizeCreateTime(localVersion.timestamp) >= this.normalizeCreateTime(remoteLatest.timestamp)
					? localVersion
					: remoteLatest;
			}

			return localVersion || remoteLatest || published;
		},
		createSearchDocument(article, version, versionKey, versionLabel, versionPriority) {
			const title = String(version && version.title ? version.title : "");
			const rawContent = String(version && version.content ? version.content : "");
			const paragraphs = this.extractSearchParagraphs(article.article_type, rawContent);
			if (!title && paragraphs.length === 0) {
				return null;
			}

			return {
				article,
				articleId: Number(article.article_id || 0),
				articleType: article.article_type,
				articleChapter: Number(article.article_chapter || 0),
				versionKey,
				versionLabel,
				versionPriority,
				title,
				paragraphs,
				searchTitle: this.normalizeSearchText(title),
				searchParagraphs: paragraphs.map((item) => this.normalizeSearchText(item)),
				searchBody: this.normalizeSearchText(paragraphs.join("\n")),
				signature: `${title}\n${rawContent}`,
			};
		},
		extractSearchParagraphs(articleType, content) {
			if (articleType === "worldVocabulary") {
				return this.extractVocabularyParagraphs(content);
			}
			return this.extractTextParagraphs(content);
		},
		extractVocabularyParagraphs(content) {
			if (!content) {
				return [];
			}

			try {
				const parsed = JSON.parse(content);
				if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
					return this.extractTextParagraphs(content);
				}

				const paragraphs = [];
				if (typeof parsed.desc === "string" && parsed.desc.trim()) {
					paragraphs.push(parsed.desc);
				}
				if (Array.isArray(parsed.attributes)) {
					parsed.attributes.forEach((item) => {
						const line = [item && item.name, item && item.content]
							.filter((value) => typeof value === "string" && value.trim())
							.join("：");
						if (line) {
							paragraphs.push(line);
						}
					});
				}
				if (Array.isArray(parsed.relations)) {
					parsed.relations.forEach((item) => {
						const line = [item && item.name, item && item.relation]
							.filter((value) => typeof value === "string" && value.trim())
							.join("：");
						if (line) {
							paragraphs.push(line);
						}
					});
				}
				return this.cleanParagraphs(paragraphs);
			} catch (error) {
				return this.extractTextParagraphs(content);
			}
		},
		extractTextParagraphs(content) {
			if (!content) {
				return [];
			}

			try {
				const parsed = JSON.parse(content);
				if (Array.isArray(parsed)) {
					const paragraphs = [];
					parsed.forEach((block) => {
						if (!block || block.type !== "text" || typeof block.value !== "string") {
							return;
						}
						this.splitTextLines(block.value).forEach((line) => paragraphs.push(line));
					});
					return this.cleanParagraphs(paragraphs);
				}
				if (parsed && typeof parsed === "object") {
					const collected = [];
					this.collectObjectText(parsed, collected);
					return this.cleanParagraphs(collected);
				}
			} catch (error) {}

			return this.cleanParagraphs(this.splitTextLines(content));
		},
		collectObjectText(source, bucket) {
			if (typeof source === "string") {
				this.splitTextLines(source).forEach((line) => bucket.push(line));
				return;
			}
			if (Array.isArray(source)) {
				source.forEach((item) => this.collectObjectText(item, bucket));
				return;
			}
			if (!source || typeof source !== "object") {
				return;
			}

			Object.keys(source).forEach((key) => {
				if (["pic", "img", "image", "cover", "src", "avatar_url"].includes(key)) {
					return;
				}
				this.collectObjectText(source[key], bucket);
			});
		},
		splitTextLines(text) {
			return String(text || "")
				.replace(/\r/g, "")
				.split("\n")
				.map((line) => line.replace(/\s+$/, ""))
				.filter((line) => line.trim().length > 0);
		},
		cleanParagraphs(paragraphs) {
			return (paragraphs || [])
				.map((line) => String(line || "").replace(/\s+$/, ""))
				.filter((line) => line.trim().length > 0);
		},
		normalizeSearchText(text) {
			return String(text || "").toLocaleLowerCase();
		},
		buildSearchKeywords(query) {
			const rawKeywords = String(query || "")
				.trim()
				.split(/\s+/)
				.filter(Boolean)
				.map((item) => item.toLocaleLowerCase());
			return Array.from(new Set(rawKeywords));
		},
		getScopedSearchArticles() {
			const source = Array.isArray(this.shownArticles) && this.shownArticles.length > 0
				? this.shownArticles
				: this.articles;
			const seen = new Set();
			return (source || []).filter((item) => {
				const articleId = Number(item.article_id || 0);
				if (!articleId || item.article_type === "spliter" || seen.has(articleId)) {
					return false;
				}
				seen.add(articleId);
				return true;
			});
		},
		buildSearchResults(query) {
			const keywords = this.buildSearchKeywords(query);
			if (keywords.length === 0) {
				return [];
			}

			const results = [];
			for (const article of this.getScopedSearchArticles()) {
				const docs = this.searchDocumentMap[Number(article.article_id || 0)] || [];
				docs.forEach((doc) => {
					const result = this.matchSearchDocument(doc, keywords);
					if (result) {
						results.push(result);
					}
				});
			}

			return results.sort((left, right) => {
				if (right.score !== left.score) {
					return right.score - left.score;
				}
				if (left.articleChapter !== right.articleChapter) {
					return left.articleChapter - right.articleChapter;
				}
				return left.versionPriority - right.versionPriority;
			});
		},
		matchSearchDocument(doc, keywords) {
			const titleHitCount = keywords.filter((keyword) => doc.searchTitle.includes(keyword)).length;
			const bodyMatched = keywords.every(
				(keyword) => doc.searchTitle.includes(keyword) || doc.searchBody.includes(keyword)
			);
			if (!bodyMatched) {
				return null;
			}

			const titleHit = titleHitCount > 0;
			const firstParagraphIndex = this.findFirstMatchingParagraphIndex(doc.searchParagraphs, keywords);
			const bodyHit = firstParagraphIndex !== -1;
			if (!titleHit && !bodyHit) {
				return null;
			}

			const previewStartIndex = titleHit ? 0 : firstParagraphIndex;
			const previewParagraphs = doc.paragraphs.length > 0
				? doc.paragraphs.slice(previewStartIndex, previewStartIndex + 3)
				: [this.$t('writer.work.search.noBody')];
			const previewText = previewParagraphs.join("\n");
			const score =
				(titleHit ? 300 : 0) +
				(bodyHit ? 80 : 0) +
				titleHitCount * 25 +
				(Math.max(0, 10 - Math.max(previewStartIndex, 0))) +
				(doc.versionPriority === 0 ? 10 : doc.versionPriority === 1 ? 6 : 0);

			return {
				resultKey: `${doc.articleId}_${doc.versionKey}`,
				article: doc.article,
				articleChapter: doc.articleChapter,
				versionPriority: doc.versionPriority,
				versionLabel: doc.versionLabel,
				versionTagType: this.getVersionTagType(doc.versionKey),
				typeLabel: this.getArticleTypeLabel(doc.articleType),
				chapterLabel: this.getArticleChapterLabel(doc.article),
				matchLabel: titleHit && bodyHit ? this.$t('writer.work.search.matchBoth') : titleHit ? this.$t('writer.work.search.matchTitle') : this.$t('writer.work.search.matchBody'),
				highlightedTitle: this.highlightText(doc.title || this.$t('writer.work.search.untitledChapter'), keywords),
				highlightedPreview: this.highlightText(previewText, keywords),
				score,
			};
		},
		findFirstMatchingParagraphIndex(paragraphs, keywords) {
			for (let index = 0; index < paragraphs.length; index++) {
				const paragraph = paragraphs[index];
				if (keywords.some((keyword) => paragraph.includes(keyword))) {
					return index;
				}
			}
			return -1;
		},
		getVersionTagType(versionKey) {
			if (versionKey === "latest") {
				return "warning";
			}
			if (versionKey === "current") {
				return "success";
			}
			return "info";
		},
		getArticleTypeLabel(articleType) {
			if (articleType === "worldOutline") {
				return this.$t('writer.work.search.typeOutline');
			}
			if (articleType === "worldVocabulary") {
				return this.$t('writer.work.search.typeVocabulary');
			}
			if (articleType === "richtext") {
				return this.$t('writer.work.search.typeChapter');
			}
			return "";
		},
		getArticleChapterLabel(article) {
			const chapter = Number(article && article.article_chapter ? article.article_chapter : 0);
			if (article.article_type === "richtext") {
				return this.$t('writer.work.search.chapterLabel', { chapter });
			}
			if (article.article_type === "worldOutline") {
				return this.$t('writer.work.search.outlineIndex', { chapter });
			}
			if (article.article_type === "worldVocabulary") {
				return this.$t('writer.work.search.vocabularyIndex', { chapter });
			}
			return this.$t('writer.work.search.indexLabel', { chapter });
		},
		escapeHtml(text) {
			return String(text || "")
				.replace(/&/g, "&amp;")
				.replace(/</g, "&lt;")
				.replace(/>/g, "&gt;")
				.replace(/"/g, "&quot;")
				.replace(/'/g, "&#39;");
		},
		escapeRegExp(text) {
			return String(text || "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
		},
		highlightText(text, keywords) {
			const source = String(text || "");
			const sortedKeywords = Array.from(new Set((keywords || []).filter(Boolean)))
				.sort((left, right) => right.length - left.length);
			if (sortedKeywords.length === 0) {
				return this.escapeHtml(source);
			}

			const matcher = new RegExp(sortedKeywords.map((item) => this.escapeRegExp(item)).join("|"), "ig");
			let lastIndex = 0;
			let result = "";

			source.replace(matcher, (match, offset) => {
				result += this.escapeHtml(source.slice(lastIndex, offset));
				result += `<mark>${this.escapeHtml(match)}</mark>`;
				lastIndex = offset + match.length;
				return match;
			});

			result += this.escapeHtml(source.slice(lastIndex));
			return result || this.escapeHtml(source);
		},
		openSearchResult(result) {
			if (result && result.article) {
				this.gotoEditor(result.article);
			}
		},
		async handleOfflineDraftsChanged({ detail }) {
			if (detail?.userId !== this.currentUserId || !detail.novelIds?.some(id => id === 0 || Number(id) === Number(this.uid))) return;
			if (this.refreshPromise) await this.refreshPromise;
			this.refreshCatalogOnResume();
		},
		handleOfflineDraftStorageChange(event) {
			if (event.key !== OFFLINE_DRAFT_CHANGE_EVENT || !event.newValue) return;
			let detail;
			try { detail = JSON.parse(event.newValue); } catch (_) { return; }
			this.handleOfflineDraftsChanged({ detail });
		},
		refreshCatalogOnResume() {
			if (this.pageVisible && document.visibilityState !== 'hidden') this.refreshPage();
		},
		async refreshPage(changeToLastBookpart = false) {
			if (!this.uid) return;
			// onLoad 与首次 onShow 会连续触发；复用同一个请求，避免大目录被加载两次。
			if (this.refreshPromise) return this.refreshPromise;

			const shouldShowSkeleton = !this.hasLoadedPage && this.articles.length === 0;
			if (shouldShowSkeleton) this.isLoading = true;
			this.resolveCurrentUserId();
			this.articleHistoryMetaCache = {};
			this.resetSearchCache(true);
			this.statusCheckGeneration += 1;
			this.feedbackCountsRequestId += 1;
			Object.values(this.statusRecheckTimers).forEach(clearTimeout);
			this.statusRecheckTimers = {};

			const uid = this.uid;
			const tk = this.getAuthToken();
			const requestId = ++this.refreshRequestId;
			const refreshPromise = (async () => {
				try {
					if (this.$offlineState && (isOffline() || !tk)) {
						await this.restoreWriterCatalog(uid, requestId, changeToLastBookpart);
						return;
					}
					const articlesRes = await axios.get(
						this.$baseUrl + '/essays/get_articles?id=' + uid + '&catalog_only=1&defer_status=1',
						{
							timeout: 8000,
							headers: {
								'Content-Type': 'application/json',
								'Authorization': 'Bearer ' + tk
							}
						}
					);
					if (requestId !== this.refreshRequestId) return;

					const catalog = articlesRes.data;
					this.offlineCatalog = false;
					// 旧版服务返回数组，保留兼容；新版一次返回目录、类型和权限。
					const deferredStatus = !Array.isArray(catalog);
					if (deferredStatus) {
						this.novelAccess = catalog.access;
						this.novel = { ...catalog.novel, current_access: catalog.access };
					}
					this.articles = (deferredStatus ? catalog.articles : catalog).map((item) => ({
						...item,
						articleStatusChecked: false,
						statusMetadataLoaded: !deferredStatus,
						isCheckingStatus: false,
						hasWriterModify: false,
						hasCloudCollision: false,
						isSyncing: false,
						remoteEditSummary: '',
					}));
					if (this.$offlineState && this.currentUserId) {
						const accountId = this.currentUserId;
						if (deferredStatus) {
							const cached = { ...catalog, user_id: accountId, novel_id: Number(uid) };
							await offlineDB.writerCatalogs.put(cached).catch(() => {});
						}
						const drafts = await getOfflineDrafts(accountId, uid, this.articles).catch(() => []);
						if (requestId !== this.refreshRequestId || accountId !== localAccountId()) return;
						this.articles = mergeWriterCatalog(this.articles, drafts);
					}
					this.refreshBookPart(changeToLastBookpart);
					this.hasLoadedPage = true;
					this.isLoading = false;
					this.observeMoreArticles();
					if (this.pageVisible) this.scheduleFeedbackCountsLoad();
					if (this.hasActiveSearch) {
						this.scheduleSearch(true);
					}
					if (!deferredStatus) {
						// 兼容未升级的服务端，辅助请求失败不影响目录。
						await Promise.all([
							axios.get(this.$baseUrl + '/essays/get_novel_by_id?id=' + uid, {}).then((response) => {
								if (requestId === this.refreshRequestId) this.novel = response.data[0] || {};
							}).catch(() => {}),
							this.loadCollaborationInfo().catch(() => {}),
						]);
					}
				} catch (error) {
					if (requestId === this.refreshRequestId) {
						if (this.$offlineState && (isOffline() || error?.response?.status === 401)) {
							await this.restoreWriterCatalog(uid, requestId, changeToLastBookpart);
							return;
						}
						uni.showToast({
							title: error.toString(),
							icon: 'none',
							duration: 2000
						});
						this.isLoading = false;
					}
				}
			})().finally(() => {
				if (requestId === this.refreshRequestId) {
					this.refreshPromise = null;
				}
			});

			this.refreshPromise = refreshPromise;
			return refreshPromise;
		},
		async restoreWriterCatalog(novelId, requestId, changeToLastBookpart) {
			this.offlineCatalog = true;
			this.stopRealtimePresencePolling();
			const accountId = this.currentUserId;
			const cached = accountId
				? await offlineDB.writerCatalogs.get([accountId, Number(novelId)]).catch(() => null)
				: null;
			const drafts = await getOfflineDrafts(accountId, novelId, cached?.articles).catch(() => []);
			if (requestId !== this.refreshRequestId || accountId !== localAccountId()) return;
			this.novel = cached?.novel || {};
			this.novelAccess = {
				can_add_article: cached?.access?.can_add_article === true,
				can_edit_draft: cached?.access?.can_edit_draft === true
			};
			const rows = (cached?.articles || []).map(article => ({ ...article, articleStatusChecked: true }));
			this.articles = mergeWriterCatalog(rows, drafts);
			this.isLoading = false;
			this.refreshBookPart(changeToLastBookpart);
			this.hasLoadedPage = true;
		},
		async addLocalChapter() {
			const accountId = this.currentUserId;
			if (!accountId || accountId !== localAccountId() || !this.canAddArticle || this.creatingLocalChapter) return;
			this.creatingLocalChapter = true;
			try {
				const volumeId = Number(this.bookPart.currentPart.id);
				const draft = await createOfflineDraft(accountId, this.uid, this.$t('writer.work.defaults.newChapter'),
					undefined, volumeId > 0 ? volumeId : 0);
				if (accountId !== localAccountId()) return;
				uni.navigateTo({ url: this.chapterEditorUrl(draft, true) });
			} catch (_) {
				uni.showToast({ title: this.$t('offline.storageError'), icon: 'none' });
			} finally {
				this.creatingLocalChapter = false;
			}
		},
		chapterEditorUrl(article, local = false) {
			return './chapterEditor?id=' + article.article_id + '&novelId=' + Number(this.uid) + (local ? '&local=1' : '');
		},
		addArticle(type) {
			if (!this.canAddArticle) {
				this.showPermissionDenied(this.$t('writer.work.permission.noAddPermission'));
				return;
			}
			if (this.offlineCatalog || (this.$offlineState && isOffline())) {
				if (type === 'richtext' && this.novel.novel_type !== 'world') this.addLocalChapter();
				else this.showPermissionDenied(this.$t('offline.requiresNetwork'));
				return;
			}
			let _this = this;
			let insertChapter = this.resolveInsertChapter();
			let tk = this.getAuthToken();
			if (type != undefined) {
				let typeInfo = {
					"richtext": {
						title: this.$t('writer.work.defaults.newChapter'),
						content: "[]",
						name: this.$t('writer.work.defaults.typeChapter'),
						is_draft: 1
					},
					"spliter": {
						title: this.$t('writer.work.defaults.newVolume'),
						content: "",
						name: this.$t('writer.work.defaults.typeVolume'),
						is_draft: 0
					},
					"worldOutline": {
						title: this.$t('writer.work.defaults.newWorldOutline'),
						content: this.$t('writer.work.defaults.newWorldOutline'),
						name: this.$t('writer.work.defaults.typeWorldOutline'),
						is_draft: 1
					},
					"worldVocabulary": {
						title: this.$t('writer.work.defaults.newWorldVocabulary'),
						content: "{}",
						name: this.$t('writer.work.defaults.typeWorldVocabulary'),
						is_draft: 1
					},
				}
				if (typeInfo[type] != undefined) {
					axios.post(_this.$baseUrl + '/essays/add_article',
						{
							title: typeInfo[type].title,
							content: typeInfo[type].content,
							article_type: type,
							id: _this.uid,
							article_chapter: insertChapter,
							is_draft: typeInfo[type].is_draft
						},
						{
							headers: {
								'Content-Type': 'application/json', //设置请求头请求格式为JSON
								'Authorization': 'Bearer ' + tk //设置token 其中K名要和后端协调好
							}
						},
					)
						.then(function (response) {
							uni.showToast({
								title: _this.$t('writer.work.addSuccess', { name: typeInfo[type].name }),
								icon: 'none',
								duration: 2000
							});
							_this.refreshPage();
						})
						.catch(function (error) {
							if (error) {
								const msg = error.response && error.response.data && error.response.data.msg;
								uni.showToast({
									title: msg || _this.$t('writer.work.addFailed', { name: typeInfo[type].name }),
									icon: 'none',
									duration: 2500
								});
							}
						})
						.then(function () {
							_this.buttonLock = true;
						});
				}
				return;
			}
		},
		getLocalDraftTextCount(item) {
			if (Number.isFinite(item?.localTextCount)) {
				return item.localTextCount;
			}
			if (typeof countOfflineDraftText === 'function') {
				return countOfflineDraftText(item?.localDraft?.content);
			}
			return 0;
		},
		formatLocalDraftTime(timestamp) {
			const numeric = Number(timestamp);
			if (!Number.isFinite(numeric) || numeric <= 0) {
				return '';
			}
			const date = new Date(numeric);
			if (Number.isNaN(date.getTime())) {
				return '';
			}
			const pad = (n) => String(n).padStart(2, '0');
			return `${date.getFullYear()}/${date.getMonth() + 1}/${date.getDate()} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
		},
		deleteLocalOnlyDraft(item) {
			const accountId = this.currentUserId || localAccountId();
			const articleId = Number(item?.article_id);
			if (!accountId || !articleId) return;
			uni.showModal({
				title: this.$t('offline.deleteLocalDraft'),
				content: this.$t('offline.deleteLocalDraftConfirm'),
				confirmColor: "#EA7034",
				success: async (res) => {
					if (!res.confirm) return;
					try {
						await removeOfflineDraft(accountId, articleId, {
							novelId: this.uid,
							clearSnapshot: true,
							clearLegacy: true,
						});
						if (typeof clearWriterSyncState === 'function') {
							clearWriterSyncState(accountId, articleId);
						}
						this.articles = (this.articles || []).filter(
							(row) => Number(row.article_id) !== articleId
						);
						this.refreshBookPart(false);
						uni.showToast({
							title: this.$t('offline.localDraftDeleted'),
							icon: 'none',
							duration: 2000,
						});
						this.refreshPage();
					} catch (_) {
						uni.showToast({
							title: this.$t('offline.storageError'),
							icon: 'none',
						});
					}
				},
			});
		},
		discardLocalDraft(item) {
			const accountId = this.currentUserId || localAccountId();
			const articleId = Number(item?.article_id);
			if (!accountId || !articleId) return;
			uni.showModal({
				title: this.$t('offline.discardLocalDraft'),
				content: this.$t('offline.discardLocalDraftConfirm'),
				confirmColor: "#EA7034",
				success: async (res) => {
					if (!res.confirm) return;
					try {
						await removeOfflineDraft(accountId, articleId, {
							novelId: this.uid,
							clearSnapshot: false,
							clearLegacy: true,
						});
						if (typeof clearWriterSyncState === 'function') {
							clearWriterSyncState(accountId, articleId);
						}
						uni.showToast({
							title: this.$t('offline.localDraftDiscarded'),
							icon: 'none',
							duration: 2000,
						});
						this.refreshPage();
					} catch (_) {
						uni.showToast({
							title: this.$t('offline.storageError'),
							icon: 'none',
						});
					}
				},
			});
		},
		deleteArticle(article_id) {
			if (!this.canDeleteArticle) {
				this.showPermissionDenied(this.$t('writer.work.permission.noDeletePermission'));
				return;
			}
			let tk = this.getAuthToken();
			let _this = this;
			uni.showModal({
				title: _this.$t('common.prompt'),
				content: _this.$t('writer.work.deleteConfirm'),
				confirmColor: "#EA7034",
				success: function (res) {
					if (res.confirm) {
						axios.post(_this.$baseUrl + '/essays/delete_article',
							{
								id: article_id
							},
							{
								headers: {
									'Content-Type': 'application/json', //设置请求头请求格式为JSON
									'Authorization': 'Bearer ' + tk //设置token 其中K名要和后端协调好
								}
							},
						)
							.then(async function (response) {
								const accountId = _this.currentUserId || (typeof localAccountId === 'function' ? localAccountId() : 0);
								if (accountId && typeof removeOfflineDraft === 'function') {
									await removeOfflineDraft(accountId, article_id, {
										novelId: _this.uid,
										clearSnapshot: true,
										clearLegacy: true,
									}).catch(() => {});
								}
								if (accountId && typeof clearWriterSyncState === 'function') {
									clearWriterSyncState(accountId, article_id);
								}
								uni.showToast({
									title: _this.$t('writer.work.chapterDeleted'),
									icon: 'none',
									duration: 2000
								});
								_this.refreshPage();
							})
							.catch(function (error) {
								console.log(error);
								if (error) {
									uni.showToast({
										title: _this.$t('writer.work.chapterDeleteFailed'),
										icon: 'none',
										duration: 2000
									});
								}
							})
							.then(function () {
								_this.buttonLock = true;
							});
					} else if (res.cancel) {
						return;
					}
				}
			});
		},
		changeSpliterName(id, content) {
			if (!this.canSortArticle) {
				this.showPermissionDenied(this.$t('writer.work.permission.noSortPermission'));
				return;
			}
			let tk = this.getAuthToken();
			let _this = this;
			axios.post(this.$baseUrl + '/essays/modify_article',
				{
					title: content,
					content: "",
					is_draft: 0,
					article_id: id
				},
				{
					headers: {
						'Content-Type': 'application/json', //设置请求头请求格式为JSON
						'Authorization': 'Bearer ' + tk //设置token 其中K名要和后端协调好
					}
				},
			)
				.then(function (response) {
					uni.showToast({
						title: _this.$t('writer.work.updateSuccess'),
						icon: 'none',
						duration: 2000
					});
					_this.refreshPage();
				})
				.catch(function (error) {
					//console.log(error);
					if (error) {
						uni.showToast({
							title: _this.$t('writer.work.updateFailed'),
							icon: 'none',
							duration: 2000
						});
					}
				})
		},
		gotoEditor(item) {
			if (item.localDraft || (this.offlineCatalog && this.canEditDraft &&
				['text', 'richtext', 'worldOutline'].includes(item.article_type) && item.collaboration_mode !== "realtime_crdt")) {
				uni.navigateTo({ url: this.chapterEditorUrl(item, item.offlineLocal || this.offlineCatalog) });
				return;
			}
			if (this.offlineCatalog) {
				uni.showToast({ title: this.$t('offline.requiresNetwork'), icon: 'none' });
				return;
			}
			
			// 原有的跳转逻辑
			if (item.article_type == "spliter") {
				if (!this.canSortArticle) {
					this.showPermissionDenied(this.$t('writer.work.permission.noSortPermission'));
					return;
				}
				this.splitterRenameTargetId = item.article_id;
				this.splitterRenameValue = item.title || "";
				this.$nextTick(() => {
					this.$refs.splitterRenamePopup.open();
				});
			} else if (!this.canEditDraft) {
				this.showPermissionDenied(this.$t('writer.work.permission.noEditPermission'));
				return;
			} else if (item.article_type == "worldVocabulary") {
				uni.navigateTo({
					url: './worldVocabularyEditor?id=' + item.article_id
				})
			} else {
				// 如果在iframe模式下，向父框架发送编辑消息
				if (this.frameInfo.isEnabled) {
					this.sendMessageToParent({
						type: 'edit_article',
						source: 'allArticles',
						data: {
							article_id: item.article_id,
							article_type: item.article_type,
							title: item.title,
							novel_id: item.novel_id
						}
					});
					return;
				}
				uni.navigateTo({
					url: this.chapterEditorUrl(item)
				})
			}
		},
		confirmSplitterRename(value) {
			const targetId = this.splitterRenameTargetId;
			const nextName = String(value || "").trim();
			if (targetId == null) return;
			if (!nextName) {
				uni.showToast({
					title: this.$t('writer.work.volumeNameRequired'),
					icon: "none",
					duration: 2000
				});
				return;
			}
			this.changeSpliterName(targetId, nextName);
			this.closeSplitterRename();
		},
		closeSplitterRename() {
			if (this.$refs.splitterRenamePopup) {
				this.$refs.splitterRenamePopup.close();
			}
			this.splitterRenameTargetId = null;
			this.splitterRenameValue = "";
		},
		refreshBookPart(changeToLastBookpart = false) {
			this.bookPart.parts = [{
				id: -1,
				name: ""
			}];
			for (let item of this.articles) {
				if (item.article_type == "spliter") {
					this.bookPart.parts.push({
						id: item.article_id,
						name: item.title
					});
				}
			}
			let targetPart = this.bookPart.parts.find(
				(item) => item.id == this.bookPart.currentPart.id
			) || this.bookPart.parts[0];
			if (changeToLastBookpart) {
				const lastPartId = window.localStorage.getItem('lastPartId_' + this.uid);
				targetPart = lastPartId == null
					? this.bookPart.parts[this.bookPart.parts.length - 1]
					: this.bookPart.parts.find((item) => item.id == lastPartId) || this.bookPart.parts[0];
			}
			// 一次性确定目标分卷，避免先渲染/扫描全书后又切换分卷。
			this.changeBookPart(targetPart);
		},
		exportNovel() {
			this.$refs.exportPopup.open();
		},
		cancelExport() {
			this.$refs.exportPopup.close();
		},
		exportSimple() {
			uni.navigateTo({
				url: './exportNovel?id=' + encodeURIComponent(this.uid) + '&name=' + encodeURIComponent(this.novel.name || '') + '&mode=pack'
			});
			this.cancelExport();
		},
		exportAdvanced() {
			uni.navigateTo({
				url: './exportNovel?id=' + encodeURIComponent(this.uid) + '&name=' + encodeURIComponent(this.novel.name || '')
			});
			this.cancelExport();
		},
		touchstart(ev) {
			if (!this.canSortArticle) {
				return;
			}
			let that = this;
			this.startTouchX = ev.touches[0].pageX;
			this.startTouchY = ev.touches[0].pageY;
			this.touchNotMoved = true;
			clearInterval(this.Loop); //再次清空定时器，防止重复注册定时器
			this.Loop = setTimeout(function () {
				if (this.touchNotMoved) {
					uni.navigateTo({
						url: "./sortArticles?id=" + that.uid
					})
				}
				that.touchend();
			}.bind(this), 500);
		},
		touchmove(ev) {
			let w = this.startTouchX - ev.touches[0].pageX;
			let h = this.startTouchY - ev.touches[0].pageY;
			if (w * w + h * h > 50) {
				this.touchNotMoved = false;
			}
		},
		touchend() {
			clearInterval(this.Loop);
		},
		changeBookPart(bookPart, isManual = false) {
			const previousPartId = this.bookPart.currentPart.id;
			this.bookPart.currentPart = bookPart;
			if (isManual) {
				window.localStorage.setItem('lastPartId_' + this.uid, bookPart.id);
			}
			console.log(this.bookPart.currentPart);
			// 如果不是全部分卷，则只显示当前选择的分卷
			this.shownArticles = [];
			if (bookPart.id != -1) {
				let startSpliter = false;
				for (let item of this.articles) {
					if (item.article_type == "spliter" && startSpliter) {
						break;
					}
					if (item.article_id == bookPart.id)
						startSpliter = true;
					if (startSpliter) {
						this.shownArticles.push(item);
					}
				}
			} else {
				this.shownArticles = this.articles;
			}
			this.visibleArticleCount = previousPartId == bookPart.id
				? Math.max(CATALOG_RENDER_BATCH_SIZE, this.visibleArticleCount)
				: CATALOG_RENDER_BATCH_SIZE;
			this.scheduleArticleStatusCheck();
			this.observeMoreArticles();
			this.bookPart.btnOpened = false;
			if (this.$refs.setPopup) this.$refs.setPopup.close();
			if (this.hasActiveSearch) {
				this.scheduleSearch(true);
			}
			this.$forceUpdate();
		},
		disconnectCatalogObserver() {
			if (this._catalogObserver) {
				this._catalogObserver.disconnect();
				this._catalogObserver = null;
			}
		},
		observeMoreArticles() {
			this.$nextTick(() => {
				this.disconnectCatalogObserver();
				if (!this.pageVisible || this.isLoading || this.hasActiveSearch ||
					!this.$refs.moreArticles || !window.IntersectionObserver) return;
				const observer = new window.IntersectionObserver((entries) => {
					if (this._catalogObserver !== observer) return;
					if (entries.some((entry) => entry.isIntersecting)) this.loadMoreArticles();
				}, { rootMargin: '300px' });
				this._catalogObserver = observer;
				observer.observe(this.$refs.moreArticles);
			});
		},
		loadMoreArticles() {
			if (!this.pageVisible || this.isLoading || this.hasActiveSearch ||
				this.visibleArticleCount >= this.shownArticles.length) return;
			this.visibleArticleCount += CATALOG_RENDER_BATCH_SIZE;
			this.scheduleArticleStatusCheck();
			this.observeMoreArticles();
		},
		scheduleArticleStatusCheck() {
			if (this.statusCheckTimer) {
				clearTimeout(this.statusCheckTimer);
			}
			const generation = ++this.statusCheckGeneration;
			this.$nextTick(() => {
				if (!this.pageVisible || generation !== this.statusCheckGeneration) return;
				this.statusCheckTimer = setTimeout(() => {
					this.statusCheckTimer = null;
					this.refreshRealtimePresence();
					this.checkArticleStatus(generation);
				}, 100);
			});
		},
		async loadArticleStatusMetadata(articles, generation) {
			const pending = articles.filter((item) => !item.statusMetadataLoaded &&
				item.article_type !== 'spliter' && item.collaboration_mode !== 'realtime_crdt');
			if (pending.length === 0) return;
			const response = await axios.get(
				this.$baseUrl + '/essays/get_articles?id=' + this.uid +
				'&catalog_only=1&article_ids=' + pending.map((item) => Number(item.article_id)).join(','),
				{ headers: { Authorization: 'Bearer ' + this.getAuthToken() } }
			);
			if (generation !== this.statusCheckGeneration) return;
			const byId = new Map(response.data.map((item) => [Number(item.article_id), item]));
			pending.forEach((item) => {
				const metadata = byId.get(Number(item.article_id));
				if (!metadata) return;
				this.$set(item, 'article_writer', metadata.article_writer || null);
				this.$set(item, 'active_editor', metadata.active_editor || null);
				item.collaboration_mode = metadata.collaboration_mode;
				item.statusMetadataLoaded = true;
			});
		},
		async checkArticleStatus(generation = this.statusCheckGeneration) {
			const articlesToCheck = this.renderedArticles.filter((item) => !item.articleStatusChecked);
			for (let i = 0; i < articlesToCheck.length; i += CATALOG_STATUS_BATCH_SIZE) {
				if (!this.pageVisible || generation !== this.statusCheckGeneration) return;
				const batch = articlesToCheck.slice(i, i + CATALOG_STATUS_BATCH_SIZE);
				try {
					await this.loadArticleStatusMetadata(batch, generation);
				} catch (error) {
					// 元数据未加载时不能把“未知”误判为没有云端草稿。
					return;
				}
				if (generation !== this.statusCheckGeneration) return;
				for (let offset = 0; offset < batch.length; offset += 10) {
					if (generation !== this.statusCheckGeneration) return;
					await Promise.all(batch.slice(offset, offset + 10).map(async (item) => {
						if (!item.statusMetadataLoaded && item.article_type !== 'spliter' &&
							item.collaboration_mode !== 'realtime_crdt') return;
						item.isCheckingStatus = true;
						try {
							await this._checkArticleStatusSingle(item);
						} catch (error) {
							item.articleStatusChecked = false;
						} finally {
							item.isCheckingStatus = false;
						}
					}));
				}
				if (generation === this.statusCheckGeneration) this.$forceUpdate();
			}
		},
		async getArticleWriter(articleId) {
			let tk = JSON.parse(window.localStorage.getItem('token')); if (tk) tk = tk.tk;
			let res = await axios.get(this.$baseUrl + '/essays/get_article_writer?id=' + articleId,
				{
					headers: {
						'Content-Type': 'application/json', //设置请求头请求格式为JSON
						'Authorization': 'Bearer ' + tk //设置token 其中K名要和后端协调好
					}
				}
			)
			return res;
		},
		getArticleWriterHash(article) {
			if(article.article_writer) {
				return article.article_writer;
			} else {
				return "no data";
			}
		},
		async getArticleWriterWithContent(article, latestRemoteArticle) {
			if (!latestRemoteArticle || latestRemoteArticle.content) {
				return latestRemoteArticle;
			}

			try {
				const response = await this.getArticleWriter(article.article_id);
				if (!response || !response.data || response.data === "no data") {
					return latestRemoteArticle;
				}
				return {
					...latestRemoteArticle,
					...response.data,
				};
			} catch (error) {
				return latestRemoteArticle;
			}
		},
		getSyncState(articleId) {
			return readWriterSyncState(this.currentUserId, articleId);
		},
		isRecoverableSyncState(syncState) {
			return !!syncState && RECOVERABLE_SYNC_STATE_STATUSES.includes(String(syncState.status || ""));
		},
		getLocalWriterHash(article) {
			if (!article) {
				return "";
			}
			if (article.content) {
				return computeWriterContentHash(article.content);
			}
			return article.content_hash || "";
		},
		getVersionMarker(record) {
			if (!record) {
				return "";
			}
			return this.normalizeCreateTime(
				record.updated_at ||
				record.remote_updated_at ||
				record.writer_updated_at ||
				record.create_time ||
				record.timestamp ||
				""
			);
		},
		doesSyncStateMatchLocal(syncState, latestLocalArticle) {
			if (!this.isRecoverableSyncState(syncState) || !latestLocalArticle) {
				return false;
			}

			const localHash = this.getLocalWriterHash(latestLocalArticle);
			return !!syncState.local_hash && syncState.local_hash === localHash;
		},
		async resolveRecoverableSyncState(article, latestLocalArticle, latestRemoteArticle) {
			const syncState = this.getSyncState(article.article_id);
			if (!this.doesSyncStateMatchLocal(syncState, latestLocalArticle)) {
				return {
					isRecoverable: false,
					syncState,
					remoteEditors: [],
				};
			}

			const baseRemoteCreateTime = this.normalizeCreateTime(
				syncState.remote_updated_at || syncState.remote_create_time || ""
			);
			const remoteCreateTime = this.getVersionMarker(latestRemoteArticle);
			const remoteSessionId = String(
				(latestRemoteArticle && latestRemoteArticle.edit_session_id) || ""
			).trim();
			const syncSessionId = String(syncState.session_id || "").trim();

			if (
				baseRemoteCreateTime &&
				remoteCreateTime &&
				remoteCreateTime > baseRemoteCreateTime &&
				remoteSessionId &&
				syncSessionId &&
				remoteSessionId !== syncSessionId
			) {
				return {
					isRecoverable: false,
					syncState,
					remoteEditors: [],
				};
			}

			if (!baseRemoteCreateTime) {
				return {
					isRecoverable: true,
					syncState,
					remoteEditors: [],
				};
			}

			try {
				const historyRecords = await this.getArticleHistoryMeta(article.article_id);
				const remoteEditors = this.getRemoteEditorsSince(
					historyRecords,
					baseRemoteCreateTime
				);
				return {
					isRecoverable: remoteEditors.length === 0,
					syncState,
					remoteEditors,
				};
			} catch (error) {
				return {
					isRecoverable: false,
					syncState,
					remoteEditors: [],
				};
			}
		},
		async markRemoteConflict(article, sinceCreateTime) {
			const historyRecords = await this.getArticleHistoryMeta(article.article_id);
			const editors = this.getRemoteEditorsSince(historyRecords, sinceCreateTime);
			const summary = this.formatRemoteEditSummary(editors);
			if (summary) {
				article.remoteEditSummary = summary;
			} else {
				article.hasCloudCollision = true;
			}
			return editors;
		},
		scheduleArticleStatusRecheck(articleId) {
			if (this.statusRecheckTimers[articleId]) {
				return;
			}
			this.statusRecheckTimers[articleId] = setTimeout(async () => {
				delete this.statusRecheckTimers[articleId];
				const target = this.renderedArticles.find(
					(item) => Number(item.article_id) === Number(articleId)
				);
				if (!this.pageVisible || !target) return;
				const generation = this.statusCheckGeneration;
				target.isCheckingStatus = true;
				try {
					target.statusMetadataLoaded = false;
					await this.loadArticleStatusMetadata([target], generation);
					if (generation !== this.statusCheckGeneration || !target.statusMetadataLoaded) return;
					await this._checkArticleStatusSingle(target);
					this.$forceUpdate();
				} catch (error) {
					target.articleStatusChecked = false;
				} finally {
					target.isCheckingStatus = false;
				}
			}, SYNC_RECHECK_DELAY_MS);
		},
		async getArticle(articleId) {
			let tk = JSON.parse(window.localStorage.getItem('token')); if (tk) tk = tk.tk;
			let res = await axios.get(this.$baseUrl + '/essays/get_article?id=' + articleId,
				{
					headers: {
						'Content-Type': 'application/json', //设置请求头请求格式为JSON
						'Authorization': 'Bearer ' + tk //设置token 其中K名要和后端协调好
					}
				}
			)
			return res;
		},
		async getArticleHash(articleId) {
			let tk = JSON.parse(window.localStorage.getItem('token')); if (tk) tk = tk.tk;
			let res = await axios.get(this.$baseUrl + '/essays/get_article_hash?id=' + articleId,
				{
					headers: {
						'Content-Type': 'application/json', //设置请求头请求格式为JSON
						'Authorization': 'Bearer ' + tk //设置token 其中K名要和后端协调好
					}
				}
			)
			return res;
		},
		async getArticleHistoryMeta(articleId) {
			const cacheKey = Number(articleId || 0);
			if (!cacheKey) {
				return [];
			}

			const cached = this.articleHistoryMetaCache[cacheKey];
			if (Array.isArray(cached)) {
				return cached;
			}
			if (cached && typeof cached.then === "function") {
				return cached;
			}

			const request = axios.get(
				this.$baseUrl + "/essays/get_article_history_meta?id=" + cacheKey,
				{
					headers: {
						"Content-Type": "application/json",
						Authorization: "Bearer " + this.getAuthToken(),
					},
				}
			)
				.then((response) => {
					const records = Array.isArray(response.data) ? response.data : [];
					this.articleHistoryMetaCache[cacheKey] = records;
					return records;
				})
				.catch((error) => {
					delete this.articleHistoryMetaCache[cacheKey];
					throw error;
				});

			this.articleHistoryMetaCache[cacheKey] = request;
			return request;
		},
		normalizeCreateTime(createTime) {
			const digits = String(createTime || "").replace(/\D/g, "");
			if (!digits) {
				return "";
			}
			if (digits.length >= 20) {
				return digits.slice(0, 20);
			}
			if (digits.length >= 14) {
				return `${digits.slice(0, 14)}${digits.slice(14, 20).padEnd(6, "0")}`;
			}
			return digits.padEnd(20, "0");
		},
		getRemoteEditorsSince(historyRecords, sinceCreateTime) {
			const since = this.normalizeCreateTime(sinceCreateTime);
			const editors = [];
			const seen = new Set();

			for (const record of historyRecords || []) {
				const recordTime = this.getVersionMarker(record);
				if (since && recordTime && recordTime <= since) {
					continue;
				}

				const editorId = Number(record.editor_user_id || 0);
				const editorName = String(record.editor_name || "").trim();
				if (editorId && editorId === Number(this.currentUserId || 0)) {
					continue;
				}
				if (!editorId && !editorName) {
					continue;
				}

				const uniqueKey = editorId ? `user:${editorId}` : `name:${editorName}`;
				if (seen.has(uniqueKey)) {
					continue;
				}
				seen.add(uniqueKey);
				editors.push({
					user_id: editorId || null,
					name: editorName || this.$t('writer.work.unknownAuthor'),
				});
			}

			return editors;
		},
		formatRemoteEditSummary(editors) {
			if (!editors || editors.length === 0) {
				return "";
			}

			const names = editors
				.map((editor) => String(editor.name || "").trim())
				.filter(Boolean);
			if (names.length === 0) {
				return "";
			}
			if (names.length === 1) {
				return this.$t('writer.work.remoteEditSummaryOne', { name: names[0] });
			}
			if (names.length === 2) {
				return this.$t('writer.work.remoteEditSummaryTwo', { a: names[0], b: names[1] });
			}
			return this.$t('writer.work.remoteEditSummaryMany', { name: names[0], count: names.length });
		},
		countText(content) {
			let textCount = 0;
			let imageCount = 0;
			for (let item of content) {
				if (item.type == "text") {
					textCount += item.value.length;
				} else if (item.type == "image") {
					imageCount++;
				}
			}
			return {
				textCount: textCount,
				imageCount: imageCount
			}
		},
		async _checkArticleStatusSingle(article) {
			article.articleStatusChecked = true;
			article.hasCloudCollision = false;
			article.isSyncing = false;
			article.hasWriterModify = false;
			article.remoteEditSummary = "";
			if (article.article_type === 'spliter' || article.collaboration_mode === "realtime_crdt") {
				// 实时协作章节以 CRDT 检查点为唯一同步状态，不参与旧版的
				// IndexedDB 草稿与 article_writer 哈希冲突判断。
				article.active_editor = null;
				article.isCheckingStatus = false;
				return;
			}
			// 查找最近保存的本地文章和云端文章
			const localArticles = await writerArticleDB.articles
				.where('[user_id+article_id]')
				.equals([Number(this.currentUserId || 0), Number(article.article_id)])
				.toArray();
			let latestLocalArticle = null;
			if (localArticles.length > 0) {
				latestLocalArticle = localArticles.reduce((latest, current) => {
					return latest.create_time > current.create_time ? latest : current;
				});
				latestLocalArticle.content_hash = this.getLocalWriterHash(latestLocalArticle);
			}
			let latestRemoteArticle = this.getArticleWriterHash(article);
			if (latestRemoteArticle == "no data") {
				latestRemoteArticle = null;
			}

			let writerArticle = null;

			// 比较本地和云端的文章状态
			if (latestLocalArticle == null && latestRemoteArticle == null) {
				// 本地和云端都没有保存过文章
			} else if (latestLocalArticle == null) {
				writerArticle = latestRemoteArticle;
				// 本地没有保存过文章，但是云端有保存过文章
			} else if (latestRemoteArticle == null) {
				writerArticle = latestLocalArticle;
				// 本地有保存过文章，但是云端没有保存过文章
				const recoverableSync = await this.resolveRecoverableSyncState(
					article,
					latestLocalArticle,
					null
				);
				if (recoverableSync.isRecoverable) {
					article.isSyncing = true;
					this.scheduleArticleStatusRecheck(article.article_id);
				}
			} else {
				// 本地和云端都有保存过文章
				// 比较本地和云端的文章内容
				if (latestLocalArticle.content_hash != latestRemoteArticle.content_hash) {
					latestRemoteArticle = await this.getArticleWriterWithContent(
						article,
						latestRemoteArticle
					);
					if (
						latestRemoteArticle.content &&
						areLegacyContentsEquivalent(
							latestLocalArticle.content,
							latestRemoteArticle.content
						)
					) {
						writerArticle = latestRemoteArticle;
						this.$forceUpdate();
					} else {
						const recoverableSync = await this.resolveRecoverableSyncState(
							article,
							latestLocalArticle,
							latestRemoteArticle
						);
						// 本地和云端的文章内容不一致
						if (recoverableSync.isRecoverable) {
							writerArticle = latestLocalArticle;
							article.isSyncing = true;
							this.scheduleArticleStatusRecheck(article.article_id);
						} else {
							writerArticle = latestRemoteArticle;
							if (
								Array.isArray(recoverableSync.remoteEditors) &&
								recoverableSync.remoteEditors.length > 0
							) {
								article.remoteEditSummary = this.formatRemoteEditSummary(
									recoverableSync.remoteEditors
								);
							} else {
								const latestRemoteTime = this.getVersionMarker(latestRemoteArticle);
								const latestLocalTime = this.getVersionMarker(latestLocalArticle);
								if (latestRemoteTime && latestLocalTime && latestRemoteTime > latestLocalTime) {
									try {
										await this.markRemoteConflict(
											article,
											latestLocalArticle.create_time
										);
									} catch (error) {
										article.hasCloudCollision = true;
									}
								} else {
									article.hasCloudCollision = true;
								}
							}
						}
						this.$forceUpdate();
					}
				} else {
					writerArticle = latestLocalArticle;
				}
			}

			if (writerArticle != null) {
				if (writerArticle.content_hash != article.content_hash) {
					// 批量元数据已包含字数；仅在冲突比较或旧服务缺少字数时取正文。
					let textCount = writerArticle.text_count;
					if (textCount == null) {
						if (!writerArticle.content) {
							writerArticle = await this.getArticleWriterWithContent(article, writerArticle);
						}
						const content = JSON.parse(writerArticle.content || '[]');
						textCount = article.article_type === 'worldVocabulary'
							? String(content.desc || '').length
							: this.countText(content).textCount;
					}
					article.hasWriterModify = true;
					// 将writerArticle.create_time原本的YYYYMMDDhhmmss格式调整为YYYY/MM/DD hh:mm:ss
					article.modify_time = Number(writerArticle.create_time.substring(0, 4)) + "/" +
						Number(writerArticle.create_time.substring(4, 6)) + "/" +
						Number(writerArticle.create_time.substring(6, 8)) + " " +
						writerArticle.create_time.substring(8, 10) + ":" +
						writerArticle.create_time.substring(10, 12) + ":" +
						writerArticle.create_time.substring(12, 14);

					article.title = writerArticle.title;
					article.modifiedTextCount = textCount;
				}
			}

			article.isCheckingStatus = false;
		},
		
		checkFrameEnvironment() {
			// 检测是否运行在iframe中
			if (window.self !== window.top) {
				console.log('检测到运行在iframe中，尝试与父框架通信');
				
				// 监听来自父框架的消息
				window.addEventListener('message', this.handleParentMessage);
				
				// 向父框架发送握手消息
				this.sendMessageToParent({
					type: 'iframe_ready',
					source: 'allArticles',
					message: '移动端编辑器已准备就绪'
				});
			} else {
				console.log('运行在独立窗口中');
			}
		},
		
		handleParentMessage(event) {
			// 验证消息来源（可选，根据实际需求调整）
			// if (event.origin !== 'http://localhost:3000') return;
			
			console.log('收到父框架消息:', event.data);
			
			if (event.data.type === 'frame_confirmed') {
				// 父框架确认通信成功
				this.frameInfo.isEnabled = true;
				
				// 向父框架发送确认消息
				this.sendMessageToParent({
					type: 'frame_enabled',
					source: 'allArticles',
					message: 'iframe模式已启用'
				});
			} else if (event.data.type === 'current_selected' && (event.data.source === 'chapterEditor' || event.data.source === 'parentFrame')) {
				this.handleCurrentSelected(event.data.data);
				setTimeout(() => {
					this.refreshPage();
				}, 100)
			} else if (event.data.type === 'clear_selection' && event.data.source === 'parentFrame') {
				// 处理取消选中消息
				console.log('AllArticles: 收到取消选中消息，清除当前选中状态');
				this.frameInfo.currentSelected = null;
				setTimeout(() => {
					this.refreshPage();
				}, 100)
			}
		},
		
		sendMessageToParent(data) {
			if (window.parent && window.parent !== window) {
				window.parent.postMessage(data, '*');
				console.log('向父框架发送消息:', data);
			}
		},
		
		handleCurrentSelected(data) {
			console.log('AllArticles: 收到当前选中文章信息', data);
			if (data.article_id) {
				// 更新当前选中的文章ID
				this.frameInfo.currentSelected = parseInt(data.article_id);
				console.log('AllArticles: 设置当前选中文章ID为', this.frameInfo.currentSelected);
			}
		}
	},
	onNavigationBarButtonTap(e) {
		let _this = this;
		if (e.text == "\ue790 ") {
			const actions = [];
			if (this.canSortArticle) {
				actions.push({ key: 'sort', label: _this.$t('writer.work.menu.sortChapters') });
			}
			if (this.canDeleteArticle) {
				actions.push({ key: 'recycleBin', label: _this.$t('writer.work.menu.recycleBin') });
			}
			if (this.canPublishArticle) {
				actions.push({ key: 'scheduledTasks', label: _this.$t('writer.work.menu.scheduledTasks') });
			}
			if (this.novel.novel_type == "world") {
				actions.push({ key: 'viewWorld', label: _this.$t('writer.work.menu.viewWorld') });
				actions.push({ key: 'settings', label: this.isOwner ? _this.$t('writer.work.menu.worldSettings') : _this.$t('writer.work.menu.collaborationSettings') });
			} else {
				actions.push({ key: 'read', label: _this.$t('writer.work.menu.read') });
				actions.push({ key: 'settings', label: this.isOwner ? _this.$t('writer.work.menu.workSettings') : _this.$t('writer.work.menu.collaborationSettings') });
				if (this.isOwner) {
					actions.push({ key: 'export', label: _this.$t('writer.work.menu.exportWork') });
				}
			}

			uni.showActionSheet({
				itemList: actions.map((action) => action.label),
				success: function (res) {
					const action = actions[res.tapIndex];
					if (!action) return;
					if (action.key == 'sort') {
						uni.navigateTo({
							url: "./sortArticles?id=" + _this.uid
						})
					}
					if (action.key == 'recycleBin') {
						uni.navigateTo({
							url: "./articlesDustbin?id=" + _this.uid
						})
					}
					if (action.key == 'scheduledTasks') {
						uni.navigateTo({
							url: "./scheduledTasks?id=" + _this.uid
						})
					}
					if (action.key == 'viewWorld') {
						uni.navigateTo({
							url: "../worlds/worldPage?id=" + _this.worldId
						})
					}
					if (action.key == 'settings') {
						uni.navigateTo({
							url: "./essaySet?id=" + _this.uid
						})
					}
					if (action.key == 'read') {
						uni.navigateTo({
							url: "../readers/bookInfo?id=" + _this.uid + "&from=works"
						})
					}
					if (action.key == 'export') {
						_this.exportNovel();
					}
				},
				fail: function (res) {
					console.log(res.errMsg);
				}
			});
		}
	},
	watch: {
		bookPart: {
			handler: function (newValue, oldValue) {
				let _this = this;
				// 仅在当前页面时，才设置标题
				if (this.$router.history.current.meta.name == "pages-writers-allArticles") {
					uni.setNavigationBarTitle({
						title: _this.currentPartDisplayName + (_this.bookPart.btnOpened ? " ▴" : " ▾")
					});
				}
			},
			deep: true,
			immediate: true
		}
	}
}
</script>

<style scoped lang="less">
.moreArticles {
	padding: 16rpx 24rpx;
	button {
		font-size: 26rpx;
		color: var(--text-color-secondary);
		background: var(--card-background);
	}
}

.searchPanel {
	padding: 0;
	background: rgba(0, 0, 0, 0.04);
	border-bottom: 1rpx solid rgba(0, 0, 0, 0.08);

	.dark-mode & {
		background: rgba(255, 255, 255, 0.04);
		border-bottom-color: rgba(255, 255, 255, 0.08);
	}

	::v-deep .el-input__inner {
		height: 88rpx;
		padding: 0 88rpx 0 76rpx;
		border-radius: 0;
		border: 0;
		border-bottom: 1rpx solid rgba(0, 0, 0, 0.08);
		background: transparent;
		box-shadow: none;
		font-size: 28rpx;
	}

	::v-deep .el-input__prefix {
		display: flex;
		justify-content: center;
		align-items: center;
		left: 0;
		width: 64rpx;
		color: rgba(0, 0, 0, 0.48);
	}

	::v-deep .el-input__prefix-inner {
		display: flex;
		align-items: center;
		justify-content: center;
	}

	::v-deep .el-input__suffix {
		right: 20rpx;
	}

	.dark-mode & {
		::v-deep .el-input__inner {
			background: transparent;
			color: var(--text-color-primary);
			border-bottom-color: var(--border-color);
		}

		::v-deep .el-input__inner::placeholder {
			color: var(--text-color-secondary);
			opacity: 1;
		}

		::v-deep .el-input__prefix {
			color: rgba(255, 255, 255, 0.5);
		}
	}
}

.searchMeta {
	display: flex;
	justify-content: space-between;
	align-items: center;
	padding: 0rpx 24rpx 0rpx;
	font-size: 24rpx;
	color: #8a6d53;

	.dark-mode & {
		color: var(--text-color-secondary);
	}
}

.articlesSkeleton {
	width: 100%;
	background-color: #ffffff;

	.dark-mode & {
		background-color: var(--card-background);
	}
}

.articleSkeleton {
	height: 110rpx;
	padding: 20rpx 35rpx 16rpx;
	border-bottom: 1rpx solid #f2f2f2;
	box-sizing: border-box;

	.dark-mode & {
		background-color: var(--card-background);
		border-bottom-color: var(--border-color);
	}
}

.skeletonBlock {
	position: relative;
	overflow: hidden;
	border-radius: 8rpx;
	background-color: #e8e8e8;

	&::after {
		content: '';
		position: absolute;
		top: 0;
		left: -100%;
		width: 100%;
		height: 100%;
		background: linear-gradient(90deg, transparent, rgba(255, 255, 255, 0.75), transparent);
		animation: writer-skeleton-shimmer 1.4s ease-in-out infinite;
	}

	.dark-mode & {
		background-color: #444444;

		&::after {
			background: linear-gradient(90deg, transparent, rgba(255, 255, 255, 0.08), transparent);
		}
	}
}

.skeletonTitle {
	width: 64%;
	height: 32rpx;
}

.skeletonMeta {
	width: 34%;
	height: 22rpx;
	margin-top: 16rpx;
}

.skeletonWidth0 { width: 48%; }
.skeletonWidth1 { width: 76%; }

@keyframes writer-skeleton-shimmer {
	100% {
		left: 100%;
	}
}

.searchResults {
	padding: 16rpx 20rpx 28rpx;
}

.searchResultList {
	display: flex;
	flex-direction: column;
	gap: 16rpx;
}

.searchStateCard,
.searchResultCard {
	background: #ffffff;
	border-radius: 18rpx;
	padding: 22rpx 24rpx;
	box-shadow: 0 6rpx 20rpx rgba(118, 58, 24, 0.08);

	.dark-mode & {
		background: var(--card-background);
		box-shadow: none;
	}
}

.searchStateCard {
	display: flex;
	align-items: center;
	justify-content: center;
	gap: 12rpx;
	min-height: 140rpx;
	color: #7b5f49;
	font-size: 28rpx;
	text-align: center;

	&.error {
		color: #c45656;
	}

	&.empty {
		color: #8c7b6c;
	}

	.dark-mode & {
		color: var(--text-color-secondary);
	}
}

.searchResultCard {
	cursor: pointer;
	transition: transform 0.2s ease, box-shadow 0.2s ease;

	&:active {
		transform: scale(0.985);
	}
}

.searchResultHeader {
	display: flex;
	align-items: flex-start;
	justify-content: space-between;
	gap: 20rpx;
}

.searchResultTitle {
	flex: 1;
	font-size: 32rpx;
	line-height: 1.45;
	font-weight: 700;
	color: #5d2f14;
	word-break: break-word;

	.dark-mode & {
		color: var(--text-color-primary);
	}

	::v-deep mark {
		background: #ffe08a;
		color: #5d2f14;
		padding: 0 4rpx;
		border-radius: 6rpx;
	}
}

.searchResultTags {
	display: inline-flex;
	align-items: center;
	flex-wrap: wrap;
	gap: 8rpx;
}

.searchResultMeta {
	margin-top: 10rpx;
	font-size: 24rpx;
	color: #9a816b;

	.dark-mode & {
		color: var(--text-color-secondary);
	}
}

.searchResultParagraph {
	margin-top: 14rpx;
	font-size: 27rpx;
	line-height: 1.7;
	color: #5e5348;
	white-space: pre-wrap;
	word-break: break-word;
	overflow: hidden;
	display: -webkit-box;
	-webkit-box-orient: vertical;
	-webkit-line-clamp: 3;

	.dark-mode & {
		color: var(--text-color-regular);
	}

	::v-deep mark {
		background: #ffe08a;
		color: #5d2f14;
		padding: 0 4rpx;
		border-radius: 6rpx;
	}
}

.menuContent {
	display: flex;
	flex-direction: column;

	.subTitle {
		line-height: 80rpx;
		height: 80rpx;
		text-align: center;
		background-color: rgb(244, 244, 244);
		border-bottom: #bec3ca 1px solid;
		font-size: 35rpx;
		color: rgb(113, 52, 24);

		.dark-mode & {
			background-color: var(--card-background);
			color: var(--text-color-primary);
			border-bottom-color: #41454b;
		}

		span {
			margin-left: 10rpx;
		}

		.draft {
			font-size: 28rpx;
			margin-left: 10rpx;
			color: rgb(195, 0, 0);
		}

		&.collaborationModeAction {
			color: #287c62;

			&.realtime {
				color: #b76b18;
			}

			&.disabled {
				opacity: 0.55;
				pointer-events: none;
			}

			.dark-mode & {
				color: #79c9ae;

				&.realtime {
					color: #e7b37d;
				}
			}
		}
	}
}

.titleOuter {
	background-color: rgb(255, 255, 255);
	cursor: pointer;

	::v-deep .uni-collapse-item__title.uni-collapse-item-border {
		border-bottom-color: #e5e5e5;
	}

	&.splitterRow {
		background-color: #dddddd;

		::v-deep .uni-collapse-item__title {
			background-color: #dddddd;
		}

		.title {
			color: #444444;
		}
	}

	&.selectedRow {
		background-color: #fffaf0;

		::v-deep .uni-collapse-item__title {
			background-color: #fffaf0;
		}

		.title {
			color: #0a0e16;
		}
	}

	.dark-mode & {
		background-color: var(--card-background);

		::v-deep .uni-collapse-item__title.uni-collapse-item-border {
			border-bottom-color: #41454b;
		}

		&.splitterRow {
			background-color: #30343a;

			::v-deep .uni-collapse-item__title {
				background-color: #30343a;
			}

			.title {
				color: #eef0f3;
			}
		}

		&.selectedRow {
			background-color: #343b45;
			box-shadow: inset 6rpx 0 0 #e7a665;

			::v-deep .uni-collapse-item__title {
				background-color: #343b45;
			}

			.title {
				color: #fff5e8;
			}
		}
	}
}

.activeEditor {
	display: inline-flex;
	align-items: center;
	margin-left: 12rpx;
	padding: 4rpx 10rpx 4rpx 6rpx;
	border-radius: 999rpx;
	background-color: rgba(255, 186, 120, 0.18);
	color: #9a4f1f;
	font-size: 22rpx;
	vertical-align: middle;

	.dark-mode & {
		background-color: rgba(255, 186, 120, 0.12);
		color: #ffd4a8;
	}
}

.activeEditorAvatar {
	width: 34rpx;
	height: 34rpx;
	border-radius: 50%;
	margin-right: 8rpx;
	object-fit: cover;
}

.realtimeCollaborators {
	display: inline-flex;
	align-items: center;
	margin-left: 12rpx;
	padding: 2rpx 6rpx;
	border-radius: 999rpx;
	background-color: rgba(124, 58, 237, 0.08);
	vertical-align: middle;
	cursor: pointer;

	.dark-mode & {
		background-color: rgba(167, 139, 250, 0.12);
	}
}

.realtimeCollaboratorAvatarWrap {
	position: relative;
	display: inline-flex;
	align-items: center;
	justify-content: center;
	flex: 0 0 38rpx;
	width: 38rpx;
	height: 38rpx;
	overflow: hidden;
	border: 3rpx solid #7c3aed;
	border-radius: 50%;
	background-color: #f4efff;
	box-sizing: border-box;
	box-shadow: 0 2rpx 6rpx rgba(0, 0, 0, 0.16);

	& + & {
		margin-left: -12rpx;
	}
}

.realtimeCollaboratorAvatar {
	display: block;
	width: 100%;
	height: 100%;
	object-fit: cover;
}

.realtimeCollaboratorOverflow {
	color: #6d28d9;
	font-size: 18rpx;
	font-weight: 700;
	line-height: 1;

	.dark-mode & {
		color: #ddd6fe;
		background-color: #3b2d55;
	}
}

.title {
	margin-top: 20rpx;
	padding-left: 35rpx;
	font-size: 35rpx;
	font-weight: bold;
	color: rgb(113, 52, 24);
	line-height: 35rpx;

	.dark-mode & {
		color: #e7b37d;
	}

	.draft {
		font-size: 28rpx;
		margin-left: 10rpx;
		color: rgb(195, 0, 0);
	}

	.specialType {
		font-size: 28rpx;
		margin-left: 10rpx;
		color: rgb(130, 0, 195);
	}
}

.articleStatusLoading {
	margin-left: 10rpx;
	color: #444444;

	.dark-mode & {
		color: var(--text-color-secondary);
	}
}

.title.last {
	margin-top: 40rpx;
	margin-bottom: 40rpx;
}

.newArticle {
	margin-top: 10rpx;
	background-color: rgb(255, 255, 255);

	.dark-mode & {
		background-color: var(--card-background);
	}

	.tit {
		padding: 5rpx 35rpx;
		background-color: #f2f2f2;
		color: #444444;

		.dark-mode & {
			background-color: var(--background-color-tertiary);
			color: var(--text-color-regular);
		}
	}

	div.add {
		width: 100%;
		margin: 10rpx 0;
		margin-left: 34rpx;
		padding: 20rpx;
		font-size: 32rpx;
		color: #713418;
		background-color: rgb(236, 236, 236);
		border-radius: 14rpx;
		text-align: center;
		transition: all .3s;

		.dark-mode & {
			background-color: rgba(255, 255, 255, 0.05);
			color: var(--text-color-primary);
		}
	}

	div.add:active {
		transform: scale(.95);
		filter: brightness(.9);
	}

	.share {
		display: flex;

		div.add:last-child {
			margin-right: 34rpx;
		}
	}

	.monopolize {
		display: flex;
		width: 100%;

		div.add {
			width: 100%;
			margin-right: 34rpx;
		}
	}
}

.miniTitle {
	padding-left: 35rpx;
	font-size: 30rpx;
	color: rgb(134, 133, 132);
	line-height: 50rpx;
	margin-bottom: 10rpx;

	.dark-mode & {
		color: #bdc2ca;
	}

	.openBtn {}
}

.content {
	display: flex;
	flex-direction: column;
	align-items: center;
	justify-content: center;
	flex-flow: wrap;
	background-color: #f2f2f2;
	width: 100vw;

	&.dark-mode {
		background-color: var(--background-color-secondary);
	}

	.articles {
		width: 100%;

		.article {
			border-bottom: #f2f2f2 1rpx solid;
		}

	}

	div.underBar {
		height: 150rpx
	}
}

.content.dark-mode {
	background-color: #1e1e1e;
}

.bookParts {
	width: 100%;
	margin-top: var(--statusBarHeight);

	.part {
		padding-left: 35rpx;
		border-bottom: #cacaca 1rpx solid;
		background-color: #dddddd !important;

		.dark-mode & {
			border-bottom-color: var(--border-color);
			background-color: var(--background-color-tertiary) !important;
		}

		.partTitle {
			font-size: 35rpx;
			color: #444444;
			line-height: 80rpx;

			.dark-mode & {
				color: var(--text-color-primary);
			}
		}
	}

	.part.selected {
		background-color: #ffffff !important;

		.dark-mode & {
			background-color: rgba(234, 112, 52, 0.16) !important;
		}

		.partTitle {
			color: #222222;
			font-weight: bold;

			.dark-mode & {
				color: var(--text-color-primary);
			}
		}
	}

}

.splitterRenameDialog {
	::v-deep .uni-popup-dialog {
		background-color: #ffffff;
	}

	::v-deep .uni-dialog-title-text {
		color: #303133;
	}

	::v-deep .uni-dialog-input {
		background-color: #f5f5f5;
		border-color: #dedede;
		color: #303133;
	}

	::v-deep .uni-dialog-button-group {
		border-top-color: #e5e5e5;
	}

	::v-deep .uni-border-left {
		border-left-color: #e5e5e5;
	}

	::v-deep .uni-dialog-button-text {
		color: #303133;
	}

	::v-deep .uni-button-color {
		color: #ea7034;
	}

	.dark-mode & {
		::v-deep .uni-popup-dialog {
			background-color: #282c32;
			box-shadow: 0 18rpx 60rpx rgba(0, 0, 0, 0.5);
		}

		::v-deep .uni-dialog-title-text {
			color: #f1f3f5;
		}

		::v-deep .uni-dialog-input {
			background-color: #1f2227;
			border-color: #4a5058;
			color: #f4f5f7;
			caret-color: #e7a665;
		}

		::v-deep .uni-dialog-input::placeholder {
			color: #8f959e;
			opacity: 1;
		}

		::v-deep .uni-dialog-button-group {
			border-top-color: #454a52;
		}

		::v-deep .uni-border-left {
			border-left-color: #454a52;
		}

		::v-deep .uni-dialog-button-text {
			color: #d9dde3;
		}

		::v-deep .uni-button-color {
			color: #f0ad6d;
		}
	}
}

/* 导出作品弹出菜单样式 */
.share-popup {
	padding: 20rpx;
	border-radius: 20rpx 20rpx 0 0;
	background-color: #FFFFFF;

	.dark-mode & {
		background-color: var(--card-background);
	}

	.share-title {
		font-size: 32rpx;
		font-weight: bold;
		text-align: center;
		padding-bottom: 20rpx;
		color: #333333;

		.dark-mode & {
			color: var(--text-color-primary);
		}
	}

	.share-content {
		display: flex;
		justify-content: space-around;
		padding: 20rpx 0;
		border-bottom: 1rpx solid #EEEEEE;

		.dark-mode & {
			border-bottom-color: var(--border-color);
		}

		.share-item {
			display: flex;
			flex-direction: column;
			align-items: center;
			width: 30%;
			padding: 30rpx 40rpx;
			border-radius: 16rpx;
			background-color: #F8F9FA;
			transition: all 0.2s ease;

			.dark-mode & {
				background-color: var(--background-color-secondary);
			}

			&:active {
				background-color: #E9ECEF;
				transform: scale(0.95);

				.dark-mode & {
					background-color: var(--background-color-tertiary);
				}
			}

			image {
				width: 80rpx;
				height: 80rpx;
				margin-bottom: 15rpx;
			}

			.share-text {
				margin-top: 10rpx;
				font-size: 28rpx;
				color: #495057;
				font-weight: 500;

				.dark-mode & {
					color: var(--text-color-regular);
				}
			}
		}
	}

	.share-bottom {
		padding-top: 20rpx;

		.share-btn-cancel {
			width: 100%;
			height: 80rpx;
			line-height: 80rpx;
			text-align: center;
			font-size: 32rpx;
			color: #6C757D;
			background-color: transparent;
			transition: all 0.2s ease;

			.dark-mode & {
				color: var(--text-color-secondary);
			}

			&:active {
				background-color: #F1F3F5;
				color: #495057;

				.dark-mode & {
					background-color: var(--background-color-secondary);
					color: var(--text-color-primary);
				}
			}
		}
	}
}
</style>

<style lang="less">
/* 桌面 H5 下 uni-popup 的顶部弹层被 fixforpc-top 强制 top:0，会盖住导航栏，把分卷列表压到导航栏下方 */
.uni-popup.fixforpc-top .bookParts {
	margin-top: var(--window-top, 0px);
}
</style>
