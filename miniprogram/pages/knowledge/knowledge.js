const config = require('../../config');
const storage = require('../../services/storage');
const { calcBabyAge, isSameDay } = require('../../utils/date');
const {
  MATERNAL_QA_TOPICS,
  MATERNAL_QUICK_QUESTIONS,
  ENGLISH_SCENES,
  searchMaternalQA,
  getDailyEnglishPlan,
  filterEnglishGuides,
  getQAById,
  formatQAForShare
} = require('../../utils/knowledge');
const {
  OFFICIAL_DOMAINS,
  EARLY_ED_STAGES,
  matchStandardMonth,
  getStageByMonth,
  filterStageItems
} = require('../../utils/earlyEdStandards');
const { getPracticeVariants, applyPracticeVariant } = require('../../utils/earlyEdVariants');
const {
  SSS_STAGES,
  SSS_SONGS,
  matchSssStage,
  getDailySssPlaylist,
  filterSssSongs,
  getSssSongById
} = require('../../utils/sssSongs');
const { getTimedLyricsBySongId } = require('../../utils/sssLyrics');
const sssTracker = require('../../utils/sssAudioTracker');
const {
  normalizeMastery,
  buildEarlyEdSchedule,
  buildSssSchedule,
  buildPhraseSchedule,
  matchSongTitleInRecord
} = require('../../utils/learningPlan');

const app = getApp();

const FAV_KEY = 'mm_kb_favorites_v1';
const MILESTONE_KEY = 'mm_milestone_achieved_v1';
const SSS_AUDIO_KEY = 'mm_sss_audio_map_v1';

function loadMasteryState() {
  const { rawMastery, achievedIds } = storage.getRawLearningMastery
    ? storage.getRawLearningMastery()
    : { rawMastery: null, achievedIds: [] };
  return normalizeMastery(rawMastery, achievedIds);
}

const TAB_TITLE_MAP = {
  early_ed: '今日早教陪玩',
  english: '今日英语启蒙',
  maternal: '育儿问答速查'
};

function getTodaySeedBase() {
  const d = new Date();
  return d.getFullYear() * 366 + d.getMonth() * 31 + d.getDate();
}

function formatClock(sec) {
  const s = Math.max(0, Math.floor(Number(sec) || 0));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m < 10 ? '0' + m : m}:${rem < 10 ? '0' + rem : rem}`;
}

function getSongAudioMeta(songId, audioMap) {
  const manualUrl = (audioMap && audioMap[songId]) || '';
  const cloudBase = storage.getSssCloudBaseId ? storage.getSssCloudBaseId() : '';
  const autoCloudUrl = !manualUrl && cloudBase ? `${cloudBase}/${songId}.mp3` : '';
  return {
    manualUrl,
    cloudBase,
    autoCloudUrl,
    audioUrl: manualUrl || autoCloudUrl,
    isCloudAuto: Boolean(autoCloudUrl)
  };
}

function buildInitialLyric(song) {
  if (!song) return null;
  const timed = getTimedLyricsBySongId(song.id);
  if (timed.length > 0) {
    return {
      en: timed[0].t > 1.5 ? '♪ 准备开始，听前奏...' : timed[0].en,
      nextEn: timed[0].t > 1.5 ? timed[0].en : (timed[1] ? timed[1].en : ''),
      zh: song.zhTitle || '',
      action: (song.keyLyrics && song.keyLyrics[0] && song.keyLyrics[0].action) || ''
    };
  }
  return (song.keyLyrics && song.keyLyrics[0]) || null;
}

Page({
  data: {
    elderMode: false,
    pageTitle: '育儿问答速查',
    activeTab: 'maternal', // 'maternal' | 'early_ed' | 'english'
    singleTabMode: false,
    keyword: '',

    // 1. 母婴 Q&A
    qaTopics: MATERNAL_QA_TOPICS,
    quickQuestions: MATERNAL_QUICK_QUESTIONS,
    activeTopic: '全部',
    onlyFavorites: false,
    favoriteIds: [],
    qaList: [],
    activeQA: null,
    activeQAIsFav: false,

    // 2. 早教：首屏今日陪玩指南（老人友好）+ 底部折叠卫健委五大能区量表（父母/儿保参考）
    babyAgeText: '1岁6个月',
    officialDomains: OFFICIAL_DOMAINS,
    stageTabs: EARLY_ED_STAGES.map((s) => ({ month: s.month, shortLabel: s.shortLabel })),
    matchedMonth: 18,
    matchedStageLabel: '18月龄 (1岁半)',
    selectedMonth: 18,
    selectedStageLabel: '18月龄 (1岁半)',
    selectedWarningSign: '',
    earlyDomainFilter: '全部',
    todayDomainDoneCount: 0,
    achievedMilestoneIds: [],
    earlyPlayOffset: 0,
    itemVariantOffsets: {},
    showStdReference: false,
    todayPlayGuides: [],
    earlyItems: [],

    // 3. 英语启蒙 + 分阶段儿歌曲库与执行播放器
    sssStages: SSS_STAGES,
    matchedSssStageKey: 'stage2',
    selectedSssStageKey: 'stage2',
    selectedSssStageInfo: SSS_STAGES[1],
    sssOffset: 0,
    showAllSssInStage: false,
    dailySssPlaylist: [],
    stageSssSongs: [],
    sssAudioMap: {},

    activeSssSong: null,
    activeSssMastered: false,
    playingSong: null,
    activeLyricIndex: 0,
    currentLyric: null,
    sssAudioPct: 0,
    sssAudioCurSec: 0,
    sssAudioDurSec: 0,
    sssAudioUrl: '',
    sssAudioIsCloudAuto: false,
    sssCloudBaseReady: false,
    sssPlayingAudio: false,
    sssLoopAudio: true,
    sssPlayMode: 'single', // 'single' | 'playlist'
    sssSleepTimerLabel: '',
    sssAudioPosText: '00:00',
    sssAudioDurText: '00:00',
    sssTimerRunning: false,
    sssElapsedSec: 0,
    sssTimerText: '00:00',
    showUrlBinder: false,
    bindUrlInput: '',

    englishDayOffset: 0,
    englishScene: '全部',
    englishScenes: ENGLISH_SCENES,
    englishKind: '全部',
    englishKinds: ['全部', '儿歌律动', '生活口语', '亲子游戏'],
    dailyEnglishPlan: [],
    englishGuideList: []
  },

  onLoad(options) {
    const opts = options || {};
    const tab = ['maternal', 'early_ed', 'english'].includes(opts.tab)
      ? opts.tab
      : 'maternal';
    const singleTabMode = opts.single === '1' || opts.single === 'true';
    const titleMap = {
      early_ed: '今日早教陪玩',
      english: '今日英语启蒙',
      maternal: '育儿问答速查'
    };
    const pageTitle = titleMap[tab] || '育儿问答速查';
    wx.setNavigationBarTitle({ title: pageTitle });
    const topic =
      opts.topic && MATERNAL_QA_TOPICS.includes(opts.topic) ? opts.topic : '全部';

    let favs = [];
    let achieved = [];
    let audioMap = {};
    try {
      const storedFav = wx.getStorageSync(FAV_KEY);
      if (Array.isArray(storedFav)) favs = storedFav;
      const storedMs = wx.getStorageSync(MILESTONE_KEY);
      if (Array.isArray(storedMs)) achieved = storedMs;
      const storedAudio = wx.getStorageSync(SSS_AUDIO_KEY);
      if (storedAudio && typeof storedAudio === 'object') audioMap = storedAudio;
    } catch (e) {
      favs = [];
      achieved = [];
      audioMap = {};
    }

    this._pageUnloaded = false;
    this._isSeeking = false;
    this._manualTimerSec = 0;
    this._sleepMode = 'off'; // 'off' | '15m' | '30m' | 'one'
    this._hasInitializedMonth = false;
    this._hasInitializedSssStage = false;
    this._pendingSongId = opts.songId || '';

    this.setData({
      pageTitle,
      activeTab: tab,
      singleTabMode,
      activeTopic: topic,
      favoriteIds: favs,
      achievedMilestoneIds: achieved,
      sssAudioMap: audioMap
    });
  },

  async onShow() {
    this._pageUnloaded = false;
    // 每次回到页面都重新拉取最新掌握状态，保持与早教统计页双向同步（完整保留复盘周期与各模块已掌握项）
    const mastery = loadMasteryState();
    this._mastery = mastery;
    const mergedAchieved = Object.keys(mastery.early_ed || {});
    this.setData({
      elderMode: app.getElderMode ? app.getElderMode() : false,
      achievedMilestoneIds: mergedAchieved
    });
    await this.syncBackgroundAudioState();
    this.loadContextAndRefresh();
  },

  async syncBackgroundAudioState() {
    const innerPlaying = Boolean(this._audioCtx && this._audioCtx.paused === false);
    const status = await sssTracker.reconcileBackgroundAudio(innerPlaying);
    const meta = sssTracker.getPlaybackMeta ? sssTracker.getPlaybackMeta() : {};
    const totalSec = sssTracker.getTodayPlaybackSec();
    const playMode = meta.playMode === 'playlist' ? 'playlist' : 'single';
    const sleepLabel =
      meta.sleepTimerEndAt && meta.sleepTimerEndAt > Date.now()
        ? meta.sleepTimerLabel || `${Math.max(1, Math.ceil((meta.sleepTimerEndAt - Date.now()) / 60000))}分`
        : this._sleepMode === 'one'
          ? '播完本首'
          : '';

    if (!status.isPlaying) {
      this.stopTimerOnly();
      const patch = {
        sssPlayingAudio: false,
        sssTimerRunning: false,
        sssPlayMode: playMode,
        sssLoopAudio: playMode === 'single',
        sssSleepTimerLabel: sleepLabel,
        sssElapsedSec: totalSec,
        sssTimerText: formatClock(totalSec)
      };
      if (status.isStopped && !this.data.activeSssSong) {
        patch.playingSong = null;
        patch.sssAudioPct = 0;
        patch.sssAudioCurSec = 0;
      } else if (status.isStopped && this.data.playingSong) {
        patch.playingSong = null;
      }
      this.setData(patch);
      return;
    }

    // 后台音频仍在播放：恢复当前播放歌曲与 BackgroundAudioManager 监听（支持从其他页返回继续同步歌词/控制）
    let restoredSong = this.data.playingSong || this.data.activeSssSong || null;
    if (!restoredSong && meta.songId) {
      restoredSong = getSssSongById(meta.songId);
    }
    if (!restoredSong && meta.songTitle) {
      restoredSong = SSS_SONGS.find((s) => s.title === meta.songTitle) || null;
    }

    const patch = {
      sssPlayingAudio: true,
      sssPlayMode: playMode,
      sssLoopAudio: playMode === 'single',
      sssSleepTimerLabel: sleepLabel,
      sssElapsedSec: totalSec,
      sssTimerText: formatClock(totalSec)
    };

    if (restoredSong) {
      const audioMeta = getSongAudioMeta(restoredSong.id, this.data.sssAudioMap);
      patch.playingSong = restoredSong;
      if (!this.data.sssAudioUrl && audioMeta.audioUrl) {
        patch.sssAudioUrl = audioMeta.audioUrl;
        patch.sssAudioIsCloudAuto = audioMeta.isCloudAuto;
      }
      if (!this.data.currentLyric) {
        patch.currentLyric = buildInitialLyric(restoredSong);
      }
    }

    if (typeof wx.getBackgroundAudioManager === 'function') {
      try {
        const bg = wx.getBackgroundAudioManager();
        if (bg && bg.src) {
          this._bgAudio = bg;
          this._bgAudioSrc = bg.src;
          this.bindBgAudioListeners(bg);
          if (restoredSong && Number.isFinite(bg.currentTime)) {
            this.syncLyricProgress(restoredSong, bg.currentTime, bg.duration);
          }
        }
      } catch (e) {}
    }

    this.setData(patch);
    if (!this._timerHandle) {
      this.startTimerOnly();
    }
  },

  toggleElderMode() {
    const next = !this.data.elderMode;
    if (app.setElderMode) app.setElderMode(next);
    if (app.syncNavBar) app.syncNavBar(this);
    this.setData({ elderMode: next });
    wx.showToast({
      title: next ? '已开启长辈大字模式' : '已恢复标准字号',
      icon: 'none'
    });
  },

  onHide() {
    // 若正在使用后台音频播放（支持息屏磨耳朵），不打断音乐，但先把已播秒数同步一次
    sssTracker.syncToRecords({ flushStop: false });
    if (!this.data.sssPlayingAudio) {
      this.stopTimerOnly();
    }
  },

  onUnload() {
    this._pageUnloaded = true;
    sssTracker.syncToRecords({ flushStop: !this.data.sssPlayingAudio });
    this.stopTimerOnly();
    if (this._audioCtx) {
      try {
        this._audioCtx.stop();
        this._audioCtx.destroy();
      } catch (e) {}
      this._audioCtx = null;
    }
  },

  stopTimerOnly() {
    if (this._timerHandle) {
      clearInterval(this._timerHandle);
      this._timerHandle = null;
    }
  },

  async loadContextAndRefresh() {
    try {
      const ctx = await storage.bootstrap();
      const latestMastery = loadMasteryState();
      this._mastery = latestMastery;
      const baby = (ctx && ctx.family && ctx.family.baby) || { birthDate: '' };
      const ageInfo = calcBabyAge(baby.birthDate);
      const totalMonths = ageInfo.totalMonths !== null && ageInfo.totalMonths !== undefined ? ageInfo.totalMonths : 18;
      const matchedMonth = matchStandardMonth(totalMonths);
      const matchedSss = matchSssStage(totalMonths);

      const records = await storage.listRecords();
      const now = Date.now();
      const todayRecords = (records || []).filter((r) => isSameDay(r.recordTime, now));

      const doneEarlyTitleSet = new Set();
      const doneEarlyDomainSet = new Set();
      const doneEngSet = new Set();
      const todayEarlyRecords = [];
      const todayEnglishRecords = [];

      todayRecords.forEach((r) => {
        const p = r.payload || {};
        if (r.type === 'early_ed') {
          todayEarlyRecords.push(r);
          if (p.title) doneEarlyTitleSet.add(p.title);
          if (p.domain) doneEarlyDomainSet.add(p.domain);
        }
        if (r.type === 'english') {
          todayEnglishRecords.push(r);
          if (p.resource) doneEngSet.add(p.resource);
          if (p.guideTitle) doneEngSet.add(p.guideTitle);
        }
      });

      this._allRecords = records || [];
      this._todayEarlyRecords = todayEarlyRecords;
      this._todayEnglishRecords = todayEnglishRecords;
      this._totalMonths = totalMonths;
      this._doneEarlyTitleSet = doneEarlyTitleSet;
      this._doneEarlyDomainSet = doneEarlyDomainSet;
      this._doneEngSet = doneEngSet;

      const nextData = {
        babyAgeText: ageInfo.text,
        matchedMonth,
        matchedSssStageKey: matchedSss.key,
        achievedMilestoneIds: Object.keys(latestMastery.early_ed || {})
      };
      if (!this._hasInitializedMonth) {
        nextData.selectedMonth = matchedMonth;
        this._hasInitializedMonth = true;
      }
      if (!this._hasInitializedSssStage) {
        nextData.selectedSssStageKey = matchedSss.key;
        this._hasInitializedSssStage = true;
      }

      this.setData(nextData, () => {
        this.refreshAllViews();
        if (this._pendingSongId) {
          const sid = this._pendingSongId;
          this._pendingSongId = '';
          const song = getSssSongById(sid);
          if (song) {
            this.openSssPlayerBySong(song);
          }
        }
      });
    } catch (e) {
      this._totalMonths = 18;
      this._doneEarlyTitleSet = new Set();
      this._doneEarlyDomainSet = new Set();
      this._doneEngSet = new Set();
      this.refreshAllViews();
    }
  },

  refreshAllViews() {
    this.refreshQAList();
    this.refreshEarlyViews();
    this.refreshEnglishViews();
  },

  switchMainTab(e) {
    if (this.data.singleTabMode) return;
    const tab = e.currentTarget.dataset.tab;
    if (!tab || tab === this.data.activeTab) return;
    const pageTitle = TAB_TITLE_MAP[tab] || '育儿问答速查';
    wx.setNavigationBarTitle({ title: pageTitle });
    this.setData({ activeTab: tab, pageTitle });
  },

  onSearchInput(e) {
    this.setData({ keyword: e.detail.value }, () => {
      this.refreshAllViews();
    });
  },

  clearSearch() {
    this.setData({ keyword: '' }, () => {
      this.refreshAllViews();
    });
  },

  // --- 母婴 Q&A ---
  selectTopic(e) {
    this.setData(
      { activeTopic: e.currentTarget.dataset.topic, onlyFavorites: false },
      () => this.refreshQAList()
    );
  },

  tapQuickQuestion(e) {
    const q = e.currentTarget.dataset.q;
    this.setData({ keyword: q, activeTopic: '全部', onlyFavorites: false }, () => {
      this.refreshQAList();
    });
  },

  toggleFavFilter() {
    this.setData({ onlyFavorites: !this.data.onlyFavorites }, () => {
      this.refreshQAList();
    });
  },

  resetQAFilters() {
    this.setData({ keyword: '', activeTopic: '全部', onlyFavorites: false }, () => {
      this.refreshQAList();
    });
  },

  refreshQAList() {
    const { activeTopic, keyword, onlyFavorites, favoriteIds } = this.data;
    const favSet = new Set(favoriteIds);
    const list = searchMaternalQA({
      topic: activeTopic,
      keyword,
      onlyFavorites,
      favoriteIds
    }).map((item) => ({
      ...item,
      isFav: favSet.has(item.id)
    }));
    this.setData({ qaList: list });
  },

  openQADetail(e) {
    const id = e.currentTarget.dataset.id;
    const qa = getQAById(id);
    if (!qa) return;
    this.setData({
      activeQA: qa,
      activeQAIsFav: this.data.favoriteIds.includes(id)
    });
  },

  closeQADetail() {
    this.setData({ activeQA: null });
  },

  toggleFavorite(e) {
    const id = e.currentTarget.dataset.id;
    if (!id) return;
    const next = this.data.favoriteIds.slice();
    const idx = next.indexOf(id);
    if (idx >= 0) next.splice(idx, 1);
    else next.unshift(id);
    try {
      wx.setStorageSync(FAV_KEY, next);
    } catch (err) {
      // ignore
    }
    this.setData(
      {
        favoriteIds: next,
        activeQAIsFav:
          this.data.activeQA && this.data.activeQA.id === id
            ? next.includes(id)
            : this.data.activeQAIsFav
      },
      () => this.refreshQAList()
    );
    wx.showToast({
      title: next.includes(id) ? '已收藏 ⭐' : '已取消收藏',
      icon: 'none'
    });
  },

  copyQAShare() {
    const qa = this.data.activeQA;
    if (!qa) return;
    wx.setClipboardData({
      data: formatQAForShare(qa),
      success: () => {
        wx.showToast({ title: '已复制实操建议，可发家人', icon: 'none' });
      }
    });
  },

  // --- 早教：今日陪玩指南（老人友好） + 折叠量表（父母参考） ---
  rotateTodayPlayGuides() {
    this.setData({ earlyPlayOffset: (this.data.earlyPlayOffset || 0) + 1 }, () => {
      this.refreshEarlyViews();
    });
  },

  swapSinglePracticeVariant(e) {
    const id = e.currentTarget.dataset.id;
    if (!id) return;
    const map = { ...(this.data.itemVariantOffsets || {}) };
    map[id] = (map[id] || 0) + 1;
    this.setData({ itemVariantOffsets: map }, () => {
      this.refreshEarlyViews();
    });
  },

  toggleStdReference() {
    this.setData({ showStdReference: !this.data.showStdReference });
  },

  selectStageMonth(e) {
    const month = Number(e.currentTarget.dataset.month);
    this.setData({ selectedMonth: month }, () => {
      this.refreshEarlyViews();
    });
  },

  jumpToBabyMonth() {
    this.setData({ selectedMonth: this.data.matchedMonth }, () => {
      this.refreshEarlyViews();
    });
  },

  selectEarlyDomain(e) {
    const domain = e.currentTarget.dataset.domain;
    this.setData({ earlyDomainFilter: domain }, () => {
      this.refreshEarlyViews();
    });
  },

  refreshEarlyViews() {
    const stage = getStageByMonth(this.data.selectedMonth);
    const babyStage = getStageByMonth(this.data.matchedMonth);
    const doneTitleSet = this._doneEarlyTitleSet || new Set();
    const doneDomainSet = this._doneEarlyDomainSet || new Set();
    const achievedSet = new Set(this.data.achievedMilestoneIds || []);
    const daySeed = getTodaySeedBase();
    const playOffset = this.data.earlyPlayOffset || 0;
    const variantOffsets = this.data.itemVariantOffsets || {};
    const mastery = this._mastery || { early_ed: {}, sss: {}, phrase: {} };

    // 接入 SRS 习得排课状态（掌握后自动降频并透出阶段标签）
    const sched = buildEarlyEdSchedule({
      totalMonths: this._totalMonths !== undefined ? this._totalMonths : 18,
      records: this._allRecords || [],
      mastery,
      nowTs: Date.now()
    });
    const srsMap = {};
    (sched.allItems || []).forEach((it) => {
      srsMap[it.id] = it;
    });

    // 首屏：面向老人/日常带娃的「今日陪玩指南（5个方向各1项）」，同一能力支持3套居家玩法轮换
    const todayPlayGuides = (babyStage.items || []).map((raw, idx) => {
      const vSeed = daySeed + playOffset + (variantOffsets[raw.id] || 0) + idx;
      const item = applyPracticeVariant(raw, babyStage.month, vSeed);
      const srs = srsMap[raw.id] || {};
      return {
        ...item,
        isAchieved: achievedSet.has(item.id),
        stageBadge: srs.stageBadge || '',
        count30d: srs.count30d || 0,
        // 仅按当前展示的玩法判断是否今日已玩，切到玩法2/3后允许继续打卡
        isDoneToday: doneTitleSet.has(item.activityTitle)
      };
    });

    // 底部折叠区：完整卫健委五大能区量表（支持跨月龄+全3套变体检索 + 与首屏玩法种子对齐）
    const items = filterStageItems({
      month: this.data.selectedMonth,
      domain: this.data.earlyDomainFilter,
      keyword: this.data.keyword,
      getVariants: getPracticeVariants
    }).map((raw, idx) => {
      const m = raw.stageMonth || this.data.selectedMonth;
      const vSeed =
        raw.matchedVariantIdx !== null && raw.matchedVariantIdx !== undefined
          ? raw.matchedVariantIdx
          : daySeed + playOffset + (variantOffsets[raw.id] || 0) + idx;
      const item = applyPracticeVariant(raw, m, vSeed);
      const srs = srsMap[raw.id] || {};
      return {
        ...item,
        isAchieved: achievedSet.has(item.id),
        stageBadge: srs.stageBadge || '',
        isDoneToday: doneTitleSet.has(item.activityTitle)
      };
    });

    const todayDomainDoneCount = OFFICIAL_DOMAINS.filter((d) =>
      doneDomainSet.has(d.key)
    ).length;

    this.setData({
      matchedStageLabel: babyStage.label,
      selectedStageLabel: stage.label,
      selectedWarningSign: stage.warningSign,
      todayDomainDoneCount,
      todayPlayGuides,
      earlyItems: items
    });
  },

  toggleMilestoneAchieved(e) {
    const id = e.currentTarget.dataset.id;
    if (!id) return;
    const next = this.data.achievedMilestoneIds.slice();
    const idx = next.indexOf(id);
    const isNowAchieved = idx < 0;
    if (idx >= 0) next.splice(idx, 1);
    else next.push(id);
    const mastery = this._mastery ? normalizeMastery(this._mastery, []) : loadMasteryState();
    const earlyBucket = { ...(mastery.early_ed || {}) };
    if (isNowAchieved) earlyBucket[id] = { masteredAt: Date.now() };
    else delete earlyBucket[id];
    const nextMastery = { ...mastery, early_ed: earlyBucket };
    this._mastery = nextMastery;
    try {
      wx.setStorageSync(MILESTONE_KEY, Object.keys(earlyBucket));
      if (storage.saveLearningMastery) storage.saveLearningMastery(nextMastery);
    } catch (err) {
      // ignore
    }
    this.setData({ achievedMilestoneIds: Object.keys(earlyBucket) }, () => {
      this.refreshEarlyViews();
    });
    wx.showToast({
      title: isNowAchieved ? '已标记掌握 ✓（自动降频复习）' : '已取消掌握标记',
      icon: 'none'
    });
  },

  async checkInEarlyPractice(e) {
    const { domain, title, duration, method, done } = e.currentTarget.dataset;
    const doLog = async () => {
      wx.showLoading({ title: '记录中...' });
      try {
        await storage.addRecord({
          type: 'early_ed',
          recordTime: Date.now(),
          payload: {
            domain: domain || '大运动',
            title,
            durationMin: Number(duration) || 10,
            reaction: '超喜欢',
            note: method ? `早教方法：${method}` : '按五大能区引导完成'
          }
        });
        wx.hideLoading();
        wx.showToast({ title: `${domain}已打卡 ✓`, icon: 'success' });
        this.loadContextAndRefresh();
      } catch (err) {
        wx.hideLoading();
        wx.showToast({ title: err.message || '打卡失败', icon: 'none' });
      }
    };

    if (done) {
      wx.showActionSheet({
        itemList: ['再记一次（多玩了一轮）', '撤销今日该项打卡'],
        success: async (res) => {
          if (res.tapIndex === 0) {
            doLog();
          } else if (res.tapIndex === 1) {
            const target = (this._todayEarlyRecords || []).find(
              (r) => r.payload && r.payload.title === title
            );
            if (!target) {
              wx.showToast({ title: '未找到今日对应记录', icon: 'none' });
              return;
            }
            try {
              await storage.deleteRecord(target._id);
              wx.showToast({ title: '已撤销今日打卡', icon: 'none' });
              this.loadContextAndRefresh();
            } catch (err) {
              wx.showToast({ title: (err && err.message) || '撤销失败', icon: 'none' });
            }
          }
        }
      });
      return;
    }
    doLog();
  },

  // --- 英语启蒙 + 分阶段儿歌曲库 ---
  selectSssStage(e) {
    const key = e.currentTarget.dataset.key;
    this.setData({ selectedSssStageKey: key }, () => {
      this.refreshEnglishViews();
    });
  },

  rotateSssPlaylist() {
    this.setData({ sssOffset: this.data.sssOffset + 1 }, () => {
      this.refreshEnglishViews();
    });
  },

  toggleShowAllSss() {
    this.setData({ showAllSssInStage: !this.data.showAllSssInStage });
  },

  rotateEnglishPlan() {
    this.setData({ englishDayOffset: this.data.englishDayOffset + 1 }, () => {
      this.refreshEnglishViews();
    });
  },

  setEnglishScene(e) {
    this.setData({ englishScene: e.currentTarget.dataset.val }, () => {
      this.refreshEnglishViews();
    });
  },

  setEnglishKind(e) {
    this.setData({ englishKind: e.currentTarget.dataset.val }, () => {
      this.refreshEnglishViews();
    });
  },

  refreshEnglishViews() {
    const doneSet = this._doneEngSet || new Set();
    const todayEngRecs = this._todayEnglishRecords || [];
    const audioMap = this.data.sssAudioMap || {};
    const cloudBase = storage.getSssCloudBaseId ? storage.getSssCloudBaseId() : '';
    const seedBase = getTodaySeedBase();
    const mastery = this._mastery || { early_ed: {}, sss: {}, phrase: {} };
    const sssMasteredMap = mastery.sss || {};
    const phraseMasteredMap = mastery.phrase || {};

    const selectedSssStageInfo =
      SSS_STAGES.find((s) => s.key === this.data.selectedSssStageKey) || SSS_STAGES[0];

    // 接入 SRS 排课引擎：按当前选定阶段输出今日 3 首（3天主打 + 强化 + 回温，已听熟自动降频）
    const sssSched = buildSssSchedule({
      totalMonths: this._totalMonths !== undefined ? this._totalMonths : 18,
      stageKey: this.data.selectedSssStageKey,
      records: this._allRecords || [],
      mastery,
      nowTs: Date.now(),
      offset: this.data.sssOffset || 0
    });
    const srsSongMap = {};
    (sssSched.allSongs || []).forEach((s) => {
      srsSongMap[s.id] = s;
    });

    const decorateSss = (s) => {
      const srs = srsSongMap[s.id] || s;
      return {
        ...s,
        roleTag: s.roleTag || '',
        stageBadge: srs.stageBadge || '',
        isMastered: Boolean(sssMasteredMap[s.id]),
        isDoneToday: todayEngRecs.some((r) => matchSongTitleInRecord(r.payload, s.title)),
        hasAudio: Boolean(audioMap[s.id] || cloudBase)
      };
    };

    const dailySssPlaylist =
      sssSched.todaySongs && sssSched.todaySongs.length > 0
        ? sssSched.todaySongs.map(decorateSss)
        : getDailySssPlaylist(
            selectedSssStageInfo.minMonth + 1,
            seedBase + this.data.sssOffset
          ).map(decorateSss);

    const stageSssSongs = filterSssSongs({
      stageKey: this.data.selectedSssStageKey,
      scene: '全部',
      keyword: this.data.keyword
    }).map(decorateSss);

    // 同步当前阶段播放列表 ID，供顺播模式与上一首/下一首切换
    this._stageSongIds = stageSssSongs.map((s) => s.id);
    if (sssTracker.setPlayConfig) {
      sssTracker.setPlayConfig({ playlistSongIds: this._stageSongIds });
    }

    const daily = getDailyEnglishPlan(
      seedBase + this.data.englishDayOffset,
      this._totalMonths !== undefined ? this._totalMonths : 18
    ).map((g) => ({
      ...g,
      isMastered: Boolean(phraseMasteredMap[g.id]),
      isDoneToday: doneSet.has(g.resource) || doneSet.has(g.title)
    }));
    const list = filterEnglishGuides({
      scene: this.data.englishScene,
      kind: this.data.englishKind,
      keyword: this.data.keyword
    }).map((g) => ({
      ...g,
      isMastered: Boolean(phraseMasteredMap[g.id]),
      isDoneToday: doneSet.has(g.resource) || doneSet.has(g.title)
    }));

    const activeSong = this.data.activeSssSong;
    this.setData({
      sssCloudBaseReady: Boolean(cloudBase),
      selectedSssStageInfo,
      dailySssPlaylist,
      stageSssSongs,
      dailyEnglishPlan: daily,
      englishGuideList: list,
      activeSssMastered: activeSong ? Boolean(sssMasteredMap[activeSong.id]) : false
    });
  },

  toggleSssMastered(e) {
    const id = e.currentTarget.dataset.id;
    if (!id) return;
    const mastery = this._mastery ? normalizeMastery(this._mastery, []) : loadMasteryState();
    const bucket = { ...(mastery.sss || {}) };
    const isNow = !bucket[id];
    if (isNow) bucket[id] = { masteredAt: Date.now() };
    else delete bucket[id];
    const nextMastery = { ...mastery, sss: bucket };
    this._mastery = nextMastery;
    if (storage.saveLearningMastery) storage.saveLearningMastery(nextMastery);
    this.refreshEnglishViews();
    wx.showToast({
      title: isNow ? '已标听熟 ✓（自动降频回温）' : '已取消听熟标记',
      icon: 'none'
    });
  },

  togglePhraseMastered(e) {
    const id = e.currentTarget.dataset.id;
    if (!id) return;
    const mastery = this._mastery ? normalizeMastery(this._mastery, []) : loadMasteryState();
    const bucket = { ...(mastery.phrase || {}) };
    const isNow = !bucket[id];
    if (isNow) bucket[id] = { masteredAt: Date.now() };
    else delete bucket[id];
    const nextMastery = { ...mastery, phrase: bucket };
    this._mastery = nextMastery;
    if (storage.saveLearningMastery) storage.saveLearningMastery(nextMastery);
    this.refreshEnglishViews();
    wx.showToast({
      title: isNow ? '已标听懂 ✓' : '已取消标记',
      icon: 'none'
    });
  },

  copyEnglishLine(e) {
    const text = e.currentTarget.dataset.text;
    if (!text) return;
    wx.setClipboardData({
      data: text,
      success: () => {
        wx.showToast({ title: '已复制英文表达', icon: 'none' });
      }
    });
  },

  // --- 英文儿歌播放与执行弹窗 ---
  openSssPlayer(e) {
    const id = e.currentTarget.dataset.id;
    const song = getSssSongById(id);
    if (song) {
      this.openSssPlayerBySong(song);
    }
  },

  openSssPlayerBySong(song, options = {}) {
    const autoPlay = Boolean(options && options.autoPlay);
    const mastery = this._mastery || { sss: {} };
    const isMastered = Boolean(mastery.sss && mastery.sss[song.id]);
    // 若点开的正是当前后台在播的歌曲，直接无感展开弹窗，不中断播放与歌词同步
    if (!autoPlay && this.data.playingSong && this.data.playingSong.id === song.id && this.data.sssAudioUrl) {
      this.setData({ activeSssSong: song, activeSssMastered: isMastered });
      return;
    }
    this.stopPlayerAndTimer();
    const audioMeta = getSongAudioMeta(song.id, this.data.sssAudioMap);
    const firstLyric = buildInitialLyric(song);
    this._manualTimerSec = 0;

    this.setData(
      {
        activeSssSong: song,
        activeSssMastered: isMastered,
        playingSong: null,
        activeLyricIndex: 0,
        currentLyric: firstLyric,
        sssAudioPct: 0,
        sssAudioCurSec: 0,
        sssAudioDurSec: 0,
        sssAudioUrl: audioMeta.audioUrl,
        sssAudioIsCloudAuto: audioMeta.isCloudAuto,
        sssCloudBaseReady: Boolean(audioMeta.cloudBase),
        sssPlayingAudio: false,
        sssAudioPosText: '00:00',
        sssAudioDurText: '00:00',
        sssTimerRunning: false,
        sssElapsedSec: sssTracker.getTodayPlaybackSec(),
        sssTimerText: formatClock(sssTracker.getTodayPlaybackSec()),
        showUrlBinder: false,
        bindUrlInput: audioMeta.manualUrl || audioMeta.cloudBase
      },
      () => {
        if (autoPlay && audioMeta.audioUrl) {
          this.toggleAudioPlay();
        }
      }
    );
  },

  getCurrentPlaylistIds() {
    const curSong = this.data.activeSssSong || this.data.playingSong;
    if (this._stageSongIds && this._stageSongIds.length > 0 && curSong && this._stageSongIds.includes(curSong.id)) {
      return this._stageSongIds;
    }
    const stageKey = (curSong && curSong.stageKey) || this.data.selectedSssStageKey || 'stage2';
    const stageSongs = SSS_SONGS.filter((s) => s.stageKey === stageKey);
    return (stageSongs.length > 0 ? stageSongs : SSS_SONGS).map((s) => s.id);
  },

  switchAdjacentSong(step, keepModalClosed) {
    const curSong = this.data.activeSssSong || this.data.playingSong;
    const ids = this.getCurrentPlaylistIds();
    if (!ids.length) return;
    const curIdx = curSong ? ids.indexOf(curSong.id) : -1;
    const nextIdx = (curIdx + step + ids.length) % ids.length;
    const nextSong = getSssSongById(ids[nextIdx]);
    if (!nextSong) return;

    const modalWasOpen = Boolean(this.data.activeSssSong) && !keepModalClosed;
    const audioMeta = getSongAudioMeta(nextSong.id, this.data.sssAudioMap);
    if (!audioMeta.audioUrl) {
      if (!this._pageUnloaded) {
        this.openSssPlayerBySong(nextSong);
      }
      return;
    }

    if (modalWasOpen) {
      this.openSssPlayerBySong(nextSong, { autoPlay: true });
      return;
    }

    // 浮条或后台顺播模式：直接切歌播放，不强制弹出大窗
    this.stopPlayerAndTimer();
    const firstLyric = buildInitialLyric(nextSong);
    const mastery = this._mastery || { sss: {} };
    if (!this._pageUnloaded) {
      this.setData(
        {
          playingSong: nextSong,
          activeSssMastered: Boolean(mastery.sss && mastery.sss[nextSong.id]),
          activeLyricIndex: 0,
          currentLyric: firstLyric,
          sssAudioPct: 0,
          sssAudioCurSec: 0,
          sssAudioDurSec: 0,
          sssAudioUrl: audioMeta.audioUrl,
          sssAudioIsCloudAuto: audioMeta.isCloudAuto,
          sssPlayingAudio: false,
          sssAudioPosText: '00:00',
          sssAudioDurText: '00:00'
        },
        () => {
          this.toggleAudioPlay();
        }
      );
    } else {
      // 页面已卸载但仍在后台顺播：直接启动下一首 BackgroundAudioManager
      this.playSongInBackgroundWhenUnloaded(nextSong, audioMeta.audioUrl);
    }
  },

  async playSongInBackgroundWhenUnloaded(song, rawUrl) {
    if (!song || !rawUrl || typeof wx.getBackgroundAudioManager !== 'function') return;
    try {
      let playableUrl = rawUrl;
      if (rawUrl.startsWith('cloud://')) {
        playableUrl = await storage.resolveCloudAudioUrl(rawUrl);
      }
      if (!/^https?:\/\//i.test(playableUrl)) return;
      const bg = wx.getBackgroundAudioManager();
      this._bgAudio = bg;
      this._bgAudioSrc = playableUrl;
      bg.title = song.title || '英文启蒙儿歌';
      bg.epname = '宝宝英语磨耳朵';
      bg.singer = song.zhTitle || '亲子儿歌';
      bg.src = playableUrl;
      sssTracker.startSession({
        songId: song.id,
        songTitle: song.title,
        songZhTitle: song.zhTitle
      });
    } catch (e) {}
  },

  prevSssSong() {
    this.switchAdjacentSong(-1, false);
  },

  nextSssSong() {
    this.switchAdjacentSong(1, false);
  },

  closeSssPlayer() {
    // 若正在播放，收起弹窗并保留底部“歌词同步轻量条”继续播放
    if (this.data.sssPlayingAudio && this.data.activeSssSong) {
      this.setData({
        playingSong: this.data.activeSssSong,
        activeSssSong: null
      });
      return;
    }
    this.stopPlayerAndTimer();
    this.setData({ activeSssSong: null, playingSong: null });
  },

  reopenPlayingSong() {
    if (this.data.playingSong) {
      const mastery = this._mastery || { sss: {} };
      this.setData({
        activeSssSong: this.data.playingSong,
        activeSssMastered: Boolean(mastery.sss && mastery.sss[this.data.playingSong.id])
      });
    }
  },

  stopFloatingPlayer() {
    this.stopPlayerAndTimer();
    sssTracker.syncToRecords({ flushStop: true });
    this.setData({
      playingSong: null,
      sssPlayingAudio: false,
      sssTimerRunning: false,
      sssAudioPct: 0,
      sssAudioCurSec: 0
    });
  },

  syncLyricProgress(song, currentTime, duration) {
    const targetSong = song || this.data.activeSssSong || this.data.playingSong;
    const cur = Number(currentTime) || 0;
    const dur = Number(duration) || 0;
    const pct = dur > 0 ? Math.min(100, Math.round((cur / dur) * 100)) : 0;

    const timed = targetSong ? getTimedLyricsBySongId(targetSong.id) : [];
    const keyLyrics = (targetSong && Array.isArray(targetSong.keyLyrics) && targetSong.keyLyrics) || [];
    let currentLyric = null;
    let highlightKeyIdx = 0;

    if (timed.length > 0) {
      // 提前 0.25s 响应人眼阅读习惯，严格查找最后一个 t <= cur + 0.25 的真实唱词行
      let matchedIdx = -1;
      for (let i = 0; i < timed.length; i++) {
        if (timed[i].t <= cur + 0.25) {
          matchedIdx = i;
        } else {
          break;
        }
      }

      if (matchedIdx < 0) {
        currentLyric = {
          en: '♪ 音乐前奏中...',
          nextEn: timed[0].en,
          zh: targetSong.zhTitle || '',
          action: (keyLyrics[0] && keyLyrics[0].action) || ''
        };
      } else {
        const curLine = timed[matchedIdx];
        const nextLine = timed[matchedIdx + 1] || null;
        // 尝试用当前唱词关键词匹配对应的中文动作提词卡
        const curLower = String(curLine.en || '').toLowerCase();
        let matchedKey = null;
        let bestScore = 0;
        keyLyrics.forEach((kl, kIdx) => {
          const words = String(kl.en || '')
            .toLowerCase()
            .replace(/[^a-z\s]/g, ' ')
            .split(/\s+/)
            .filter((w) => w.length >= 3);
          let score = 0;
          words.forEach((w) => {
            if (curLower.includes(w)) score += 1;
          });
          if (score > bestScore) {
            bestScore = score;
            matchedKey = kl;
            highlightKeyIdx = kIdx;
          }
        });

        currentLyric = {
          en: curLine.en,
          nextEn: nextLine ? nextLine.en : '',
          zh: matchedKey ? matchedKey.zh : '',
          action: matchedKey ? matchedKey.action : ''
        };
      }
    } else if (keyLyrics.length > 0) {
      highlightKeyIdx = 0;
      currentLyric = keyLyrics[0];
    }

    if (this._pageUnloaded) return;
    const patch = {
      sssAudioPosText: formatClock(cur),
      sssAudioDurText: formatClock(dur),
      sssAudioPct: pct,
      activeLyricIndex: highlightKeyIdx,
      currentLyric
    };
    if (!this._isSeeking) {
      patch.sssAudioCurSec = Math.floor(cur);
      patch.sssAudioDurSec = Math.floor(dur);
    }
    this.setData(patch);
  },

  stopPlayerAndTimer() {
    sssTracker.stopSession();
    this.stopTimerOnly();
    if (this._bgAudio) {
      try {
        this._bgAudio.stop();
      } catch (e) {}
      this._bgAudio = null;
      this._bgAudioSrc = '';
    }
    if (this._audioCtx) {
      try {
        this._audioCtx.stop();
        this._audioCtx.destroy();
      } catch (e) {
        // ignore
      }
      this._audioCtx = null;
    }
  },

  startTimerOnly() {
    if (this._timerHandle) {
      clearInterval(this._timerHandle);
      this._timerHandle = null;
    }
    if (!this._pageUnloaded) {
      this.setData({ sssTimerRunning: true });
    }
    this._timerHandle = setInterval(() => {
      if (this._pageUnloaded) {
        this.stopTimerOnly();
        return;
      }
      // 定时停止检查（15分 / 30分）
      const meta = sssTracker.getPlaybackMeta ? sssTracker.getPlaybackMeta() : {};
      if (this.data.sssPlayingAudio && meta.sleepTimerEndAt && Date.now() >= meta.sleepTimerEndAt) {
        this.stopPlayerAndTimer();
        sssTracker.setPlayConfig({ sleepTimerEndAt: 0, sleepTimerLabel: '' });
        this._sleepMode = 'off';
        sssTracker.syncToRecords({ flushStop: true });
        this.setData({
          sssPlayingAudio: false,
          sssTimerRunning: false,
          sssSleepTimerLabel: ''
        });
        wx.showToast({ title: '定时时间到，已自动停止磨耳朵 🌙', icon: 'none' });
        return;
      }

      let next = 0;
      if (this.data.sssPlayingAudio) {
        next = sssTracker.getTodayPlaybackSec();
      } else {
        this._manualTimerSec = (this._manualTimerSec || 0) + 1;
        next = this._manualTimerSec;
      }

      const patch = {
        sssElapsedSec: next,
        sssTimerText: formatClock(next)
      };
      if (meta.sleepTimerEndAt && meta.sleepTimerEndAt > Date.now()) {
        const remMin = Math.max(1, Math.ceil((meta.sleepTimerEndAt - Date.now()) / 60000));
        patch.sssSleepTimerLabel = `${remMin}分后停`;
      }
      this.setData(patch);
      if (this.data.sssPlayingAudio && next > 0 && next % 60 === 0) {
        sssTracker.syncToRecords({ flushStop: false });
      }
    }, 1000);
  },

  toggleTimer() {
    if (this.data.sssTimerRunning) {
      this.stopTimerOnly();
      this.setData({ sssTimerRunning: false });
      return;
    }
    this.startTimerOnly();
  },

  resetTimer() {
    if (this._timerHandle) {
      clearInterval(this._timerHandle);
      this._timerHandle = null;
    }
    this._manualTimerSec = 0;
    this.setData({
      sssTimerRunning: false,
      sssElapsedSec: 0,
      sssTimerText: '00:00'
    });
  },

  onSliderChanging(e) {
    this._isSeeking = true;
    const sec = Number(e.detail.value) || 0;
    this.setData({
      sssAudioCurSec: sec,
      sssAudioPosText: formatClock(sec)
    });
  },

  onSeekAudio(e) {
    const sec = Number(e.detail.value) || 0;
    this._isSeeking = false;
    if (this._bgAudio && typeof this._bgAudio.seek === 'function') {
      try { this._bgAudio.seek(sec); } catch (err) {}
    } else if (this._audioCtx && typeof this._audioCtx.seek === 'function') {
      try { this._audioCtx.seek(sec); } catch (err) {}
    }
    const curSong = this.data.activeSssSong || this.data.playingSong;
    this.syncLyricProgress(curSong, sec, this.data.sssAudioDurSec || 0);
  },

  cycleSleepTimer() {
    const order = ['off', '15m', '30m', 'one'];
    const idx = order.indexOf(this._sleepMode || 'off');
    const nextMode = order[(idx + 1) % order.length];
    this._sleepMode = nextMode;
    let endAt = 0;
    let label = '';
    if (nextMode === '15m') {
      endAt = Date.now() + 15 * 60000;
      label = '15分后停';
    } else if (nextMode === '30m') {
      endAt = Date.now() + 30 * 60000;
      label = '30分后停';
    } else if (nextMode === 'one') {
      endAt = 0;
      label = '播完本首';
    }
    if (sssTracker.setPlayConfig) {
      sssTracker.setPlayConfig({ sleepTimerEndAt: endAt, sleepTimerLabel: label });
    }
    this.setData({ sssSleepTimerLabel: label });
    wx.showToast({
      title: label ? `定时关闭：${label}` : '已关闭定时停止',
      icon: 'none'
    });
  },

  bindBgAudioListeners(bg) {
    if (!bg) return;
    bg.onPlay(() => {
      const curSong = this.data.activeSssSong || this.data.playingSong;
      if (curSong) {
        sssTracker.startSession({
          songId: curSong.id,
          songTitle: curSong.title,
          songZhTitle: curSong.zhTitle
        });
      }
      if (this._pageUnloaded) return;
      const curSec = sssTracker.getTodayPlaybackSec();
      this.setData({
        sssPlayingAudio: true,
        sssElapsedSec: curSec,
        sssTimerText: formatClock(curSec)
      });
      if (!this._timerHandle) {
        this.startTimerOnly();
      }
    });
    bg.onTimeUpdate(() => {
      const curSong = this.data.activeSssSong || this.data.playingSong;
      if (!this._pageUnloaded && curSong) {
        this.syncLyricProgress(curSong, bg.currentTime, bg.duration);
      }
      sssTracker.syncToRecords({ flushStop: false });
    });
    bg.onPause(() => {
      sssTracker.pauseSession();
      this.stopTimerOnly();
      if (!this._pageUnloaded) {
        this.setData({ sssPlayingAudio: false, sssTimerRunning: false });
      }
      sssTracker.syncToRecords({ flushStop: true });
    });
    bg.onStop(() => {
      sssTracker.stopSession();
      this.stopTimerOnly();
      this._bgAudioSrc = '';
      if (!this._pageUnloaded) {
        this.setData({
          sssPlayingAudio: false,
          sssTimerRunning: false,
          playingSong: null,
          sssAudioPct: 0,
          sssAudioCurSec: 0
        });
      }
      sssTracker.syncToRecords({ flushStop: true });
    });
    bg.onEnded(() => {
      const curSong = this.data.activeSssSong || this.data.playingSong;
      const meta = sssTracker.getPlaybackMeta ? sssTracker.getPlaybackMeta() : {};
      const timerExpired =
        this._sleepMode === 'one' ||
        (meta.sleepTimerEndAt && Date.now() >= meta.sleepTimerEndAt);

      if (timerExpired) {
        this._sleepMode = 'off';
        if (sssTracker.setPlayConfig) {
          sssTracker.setPlayConfig({ sleepTimerEndAt: 0, sleepTimerLabel: '' });
        }
        sssTracker.stopSession();
        this.stopTimerOnly();
        if (!this._pageUnloaded) {
          this.setData({
            sssPlayingAudio: false,
            sssTimerRunning: false,
            sssSleepTimerLabel: ''
          });
          wx.showToast({ title: '本首播完，已定时停止 🌙', icon: 'none' });
        }
        sssTracker.syncToRecords({ flushStop: true });
        return;
      }

      if (this.data.sssPlayMode === 'playlist') {
        this.switchAdjacentSong(1, !this.data.activeSssSong);
        return;
      }

      if (this.data.sssLoopAudio && curSong && this._bgAudioSrc) {
        bg.title = curSong.title || '英文启蒙儿歌';
        bg.src = this._bgAudioSrc;
      } else {
        sssTracker.stopSession();
        this.stopTimerOnly();
        if (!this._pageUnloaded) {
          this.setData({ sssPlayingAudio: false, sssTimerRunning: false });
        }
        sssTracker.syncToRecords({ flushStop: true });
      }
    });
    bg.onError((err) => {
      sssTracker.pauseSession();
      this.stopTimerOnly();
      if (!this._pageUnloaded) {
        this.setData({ sssPlayingAudio: false, sssTimerRunning: false });
        wx.showToast({
          title: (err && err.errMsg) || '音频播放失败，请确认文件已上传',
          icon: 'none'
        });
      }
    });
    if (typeof bg.onPrev === 'function') {
      bg.onPrev(() => this.switchAdjacentSong(-1, !this.data.activeSssSong));
    }
    if (typeof bg.onNext === 'function') {
      bg.onNext(() => this.switchAdjacentSong(1, !this.data.activeSssSong));
    }
  },

  copySssSongTitle() {
    const song = this.data.activeSssSong;
    if (!song) return;
    wx.setClipboardData({
      data: song.title,
      success: () => {
        wx.showToast({ title: '已复制歌名，去音乐App或对音箱念即可', icon: 'none' });
      }
    });
  },

  // 真实音频播放（优先使用 BackgroundAudioManager，支持息屏后台播放 + 锁屏切歌 + 云存储自动换取临时链接）
  async toggleAudioPlay() {
    const rawUrl = this.data.sssAudioUrl;
    const song = this.data.activeSssSong || this.data.playingSong;
    if (!rawUrl || !song) return;

    if (this.data.sssPlayingAudio) {
      sssTracker.pauseSession();
      if (this._bgAudio) {
        try { this._bgAudio.pause(); } catch (e) {}
      } else if (this._audioCtx) {
        try { this._audioCtx.pause(); } catch (e) {}
      }
      this.stopTimerOnly();
      this.setData({ sssPlayingAudio: false, sssTimerRunning: false });
      sssTracker.syncToRecords({ flushStop: true });
      return;
    }

    let playableUrl = rawUrl;
    if (rawUrl.startsWith('cloud://')) {
      wx.showLoading({ title: '加载云端音频...' });
      try {
        playableUrl = await storage.resolveCloudAudioUrl(rawUrl);
        wx.hideLoading();
      } catch (err) {
        wx.hideLoading();
        wx.showToast({
          title: (err && err.message) || '云存储未找到该歌曲，请确认已上传至对应音频目录',
          icon: 'none',
          duration: 2800
        });
        return;
      }
    }

    const canUseBgAudio =
      typeof wx.getBackgroundAudioManager === 'function' && /^https?:\/\//i.test(playableUrl);

    if (canUseBgAudio) {
      const bg = wx.getBackgroundAudioManager();
      this._bgAudio = bg;
      this.bindBgAudioListeners(bg);
      if (this._bgAudioSrc === playableUrl && bg.paused) {
        bg.play();
      } else {
        this._bgAudioSrc = playableUrl;
        bg.title = song.title || '英文启蒙儿歌';
        bg.epname = '宝宝英语磨耳朵';
        bg.singer = song.zhTitle || '亲子儿歌';
        bg.src = playableUrl;
      }
    } else {
      if (!this._audioCtx) {
        const ctx = wx.createInnerAudioContext();
        ctx.onPlay(() => {
          const curSong = this.data.activeSssSong || this.data.playingSong || song;
          sssTracker.startSession({
            songId: curSong.id,
            songTitle: curSong.title,
            songZhTitle: curSong.zhTitle
          });
          if (!this._pageUnloaded && !this._timerHandle) {
            this.startTimerOnly();
          }
        });
        ctx.onTimeUpdate(() => {
          const curSong = this.data.activeSssSong || this.data.playingSong || song;
          if (!this._pageUnloaded) {
            this.syncLyricProgress(curSong, ctx.currentTime, ctx.duration);
          }
          sssTracker.syncToRecords({ flushStop: false });
        });
        ctx.onPause(() => {
          sssTracker.pauseSession();
          this.stopTimerOnly();
          if (!this._pageUnloaded) {
            this.setData({ sssPlayingAudio: false, sssTimerRunning: false });
          }
          sssTracker.syncToRecords({ flushStop: true });
        });
        ctx.onStop(() => {
          sssTracker.stopSession();
          this.stopTimerOnly();
          if (!this._pageUnloaded) {
            this.setData({ sssPlayingAudio: false, sssTimerRunning: false });
          }
          sssTracker.syncToRecords({ flushStop: true });
        });
        ctx.onEnded(() => {
          if (this._sleepMode === 'one') {
            this._sleepMode = 'off';
            sssTracker.stopSession();
            this.stopTimerOnly();
            if (!this._pageUnloaded) {
              this.setData({ sssPlayingAudio: false, sssTimerRunning: false, sssSleepTimerLabel: '' });
              wx.showToast({ title: '本首播完，已定时停止 🌙', icon: 'none' });
            }
            sssTracker.syncToRecords({ flushStop: true });
            return;
          }
          if (this.data.sssPlayMode === 'playlist') {
            this.switchAdjacentSong(1, !this.data.activeSssSong);
            return;
          }
          if (!this.data.sssLoopAudio) {
            sssTracker.stopSession();
            this.stopTimerOnly();
            if (!this._pageUnloaded) {
              this.setData({ sssPlayingAudio: false, sssTimerRunning: false });
            }
            sssTracker.syncToRecords({ flushStop: true });
          }
        });
        ctx.onError((err) => {
          sssTracker.pauseSession();
          this.stopTimerOnly();
          if (!this._pageUnloaded) {
            this.setData({ sssPlayingAudio: false, sssTimerRunning: false });
            wx.showToast({ title: (err && err.errMsg) || '音频加载失败，请检查链接或文件', icon: 'none' });
          }
        });
        this._audioCtx = ctx;
      }
      if (this._audioCtx.src !== playableUrl) {
        this._audioCtx.src = playableUrl;
      }
      this._audioCtx.loop = this.data.sssPlayMode === 'single';
      this._audioCtx.play();
    }

    sssTracker.startSession({
      songId: song.id,
      songTitle: song.title,
      songZhTitle: song.zhTitle
    });
    const curSec = sssTracker.getTodayPlaybackSec();
    const patch = {
      playingSong: song,
      sssPlayingAudio: true,
      sssElapsedSec: curSec,
      sssTimerText: formatClock(curSec)
    };
    if (!this.data.currentLyric) {
      patch.currentLyric = buildInitialLyric(song);
    }
    this.setData(patch);
    if (!this.data.sssTimerRunning) {
      this.startTimerOnly();
    }
  },

  toggleAudioLoop() {
    const nextMode = this.data.sssPlayMode === 'single' ? 'playlist' : 'single';
    const nextLoop = nextMode === 'single';
    if (this._audioCtx) {
      this._audioCtx.loop = nextLoop;
    }
    if (sssTracker.setPlayConfig) {
      sssTracker.setPlayConfig({ playMode: nextMode });
    }
    this.setData({ sssPlayMode: nextMode, sssLoopAudio: nextLoop });
    wx.showToast({
      title: nextMode === 'playlist' ? '已切换：顺播本阶段歌单' : '已切换：单曲循环',
      icon: 'none'
    });
  },

  bindAudioFromChat() {
    const song = this.data.activeSssSong;
    if (!song) return;
    wx.chooseMessageFile({
      count: 1,
      type: 'file',
      extension: ['mp3', 'm4a', 'aac', 'wav'],
      success: async (res) => {
        const file = res.tempFiles && res.tempFiles[0];
        if (!file || !file.path) return;
        const extMatch = String(file.name || file.path).match(/\.(mp3|m4a|aac|wav)$/i);
        const ext = extMatch ? extMatch[1].toLowerCase() : 'mp3';
        let finalSrc = file.path;

        if (storage.isCloudMode() && config.CLOUD_ENV_ID && wx.cloud) {
          wx.showLoading({ title: '正在上传音频...' });
          try {
            const up = await wx.cloud.uploadFile({
              cloudPath: `sss_audio/${song.id}_${Date.now()}.${ext}`,
              filePath: file.path
            });
            if (up && up.fileID) finalSrc = up.fileID;
          } catch (err) {
            // 上传失败则退回本地持久化路径
          }
          wx.hideLoading();
        }

        // 本地模式或云上传失败时，将临时文件持久化到 USER_DATA_PATH，防止重启后失效
        if (!String(finalSrc).startsWith('cloud://') && !/^https?:\/\//i.test(finalSrc)) {
          try {
            const fs = wx.getFileSystemManager();
            const savedPath = fs.saveFileSync(finalSrc);
            if (savedPath) finalSrc = savedPath;
          } catch (e) {}
        }

        this.saveAudioBinding(song.id, finalSrc);
      }
    });
  },

  toggleUrlBinder() {
    this.setData({ showUrlBinder: !this.data.showUrlBinder });
  },

  onBindUrlInput(e) {
    this.setData({ bindUrlInput: e.detail.value });
  },

  saveBindUrl() {
    const song = this.data.activeSssSong;
    const url = String(this.data.bindUrlInput || '').trim();
    if (!song) return;
    if (!url) {
      return wx.showToast({ title: '请输入有效的音频链接或云存储 File ID', icon: 'none' });
    }
    const isAudioFileExt = /\.(mp3|m4a|aac|wav)(\?.*)?$/i.test(url);
    // 仅当粘贴的是云存储目录，或 sss/ / audio/ 下的 File ID 时，自动关联全 29 首目录
    if (url.startsWith('cloud://') && (/\/(sss|audio)(\/|$)/i.test(url) || !isAudioFileExt)) {
      const base = storage.saveSssCloudBaseId(url);
      if (base) {
        const autoUrl = `${base}/${song.id}.mp3`;
        this.stopPlayerAndTimer();
        this.setData(
          {
            sssAudioUrl: autoUrl,
            sssAudioIsCloudAuto: true,
            sssCloudBaseReady: true,
            sssPlayingAudio: false,
            showUrlBinder: false
          },
          () => this.refreshEnglishViews()
        );
        wx.showToast({ title: '已关联云存储音频目录，全 29 首自动就绪 ✓', icon: 'none', duration: 2600 });
        return;
      }
    }
    this.saveAudioBinding(song.id, url);
  },

  clearSssCloudBase() {
    if (storage.clearSssCloudBaseId) {
      storage.clearSssCloudBaseId();
    }
    const song = this.data.activeSssSong;
    this.stopPlayerAndTimer();
    const manualUrl = (song && this.data.sssAudioMap && this.data.sssAudioMap[song.id]) || '';
    this.setData(
      {
        sssCloudBaseReady: false,
        sssAudioIsCloudAuto: false,
        sssAudioUrl: manualUrl,
        sssPlayingAudio: false,
        showUrlBinder: false,
        bindUrlInput: manualUrl
      },
      () => this.refreshEnglishViews()
    );
    wx.showToast({ title: '已清除云存储目录绑定', icon: 'none' });
  },

  clearAudioBinding() {
    const song = this.data.activeSssSong;
    if (!song) return;
    this.stopPlayerAndTimer();
    const map = { ...(this.data.sssAudioMap || {}) };
    delete map[song.id];
    try {
      wx.setStorageSync(SSS_AUDIO_KEY, map);
    } catch (e) {
      // ignore
    }
    const audioMeta = getSongAudioMeta(song.id, map);
    this.setData(
      {
        sssAudioMap: map,
        sssAudioUrl: audioMeta.audioUrl,
        sssAudioIsCloudAuto: audioMeta.isCloudAuto,
        sssPlayingAudio: false,
        showUrlBinder: false
      },
      () => this.refreshEnglishViews()
    );
    wx.showToast({
      title: audioMeta.isCloudAuto ? '已清除单曲绑定，恢复云目录自动匹配' : '已解绑音频',
      icon: 'none'
    });
  },

  saveAudioBinding(songId, src) {
    this.stopPlayerAndTimer();
    const map = { ...(this.data.sssAudioMap || {}), [songId]: src };
    try {
      wx.setStorageSync(SSS_AUDIO_KEY, map);
    } catch (e) {
      // ignore
    }
    this.setData(
      {
        sssAudioMap: map,
        sssAudioUrl: src,
        sssAudioIsCloudAuto: false,
        sssPlayingAudio: false,
        showUrlBinder: false
      },
      () => this.refreshEnglishViews()
    );
    wx.showToast({ title: '音频已绑定，可直接点击播放 ✓', icon: 'success' });
  },

  async finishSssExecution() {
    const song = this.data.activeSssSong;
    if (!song) return;
    // 在 stopSession 清零前先读取本次播放秒数
    const sessionSec = sssTracker.getSessionPlaybackSec ? sssTracker.getSessionPlaybackSec() : 0;
    const manualSec = this._manualTimerSec || 0;
    const effectiveSec = Math.max(sessionSec, manualSec);

    this.stopPlayerAndTimer();
    const syncRes = await sssTracker.syncToRecords({ flushStop: true });

    const mins = Math.max(song.durationMin || 3, Math.ceil(effectiveSec / 60));

    wx.showLoading({ title: '正在记录磨耳朵...' });
    try {
      // 仅按“本次播放是否已自动同步出增量分钟”去重，不再被今天前面听过的其他歌曲吃掉
      const deltaAutoSynced = Number(syncRes && syncRes.deltaMin) || 0;
      const finalMin = Math.max(1, mins - deltaAutoSynced);

      await storage.addRecord({
        type: 'english',
        recordTime: Date.now(),
        payload: {
          mode: '磨耳朵音频',
          resource: `英文儿歌 - ${song.title}`,
          guideTitle: song.title,
          durationMin: finalMin,
          spokenWords: '',
          note: `英文儿歌陪玩（${song.zhTitle} · ${song.playCountHint}）`
        }
      });
      this._manualTimerSec = 0;
      wx.hideLoading();
      this.setData({ activeSssSong: null, playingSong: null, sssPlayingAudio: false, sssTimerRunning: false });
      wx.showToast({ title: `已记录 ${finalMin} 分钟磨耳朵 ✓`, icon: 'success' });
      this.loadContextAndRefresh();
    } catch (err) {
      wx.hideLoading();
      wx.showToast({ title: err.message || '记录失败', icon: 'none' });
    }
  },

  async checkInEnglishGuide(e) {
    const { mode, resource, title, duration, words, done } = e.currentTarget.dataset;
    const doLog = async () => {
      wx.showLoading({ title: '打卡中...' });
      try {
        await storage.addRecord({
          type: 'english',
          recordTime: Date.now(),
          payload: {
            mode: mode || '亲子口语',
            resource: resource || title,
            guideTitle: title,
            durationMin: Number(duration) || 5,
            spokenWords: '',
            note: words ? `重点词：${words}` : '按每日英语引导完成'
          }
        });
        wx.hideLoading();
        wx.showToast({ title: '英语互动已打卡 ✓', icon: 'success' });
        this.loadContextAndRefresh();
      } catch (err) {
        wx.hideLoading();
        wx.showToast({ title: err.message || '打卡失败', icon: 'none' });
      }
    };

    if (done) {
      wx.showActionSheet({
        itemList: ['再记一次', '撤销今日该项打卡'],
        success: async (res) => {
          if (res.tapIndex === 0) {
            doLog();
          } else if (res.tapIndex === 1) {
            const target = (this._todayEnglishRecords || []).find(
              (r) =>
                r.payload &&
                (r.payload.guideTitle === title || r.payload.resource === resource)
            );
            if (!target) {
              wx.showToast({ title: '未找到今日对应记录', icon: 'none' });
              return;
            }
            try {
              await storage.deleteRecord(target._id);
              wx.showToast({ title: '已撤销今日打卡', icon: 'none' });
              this.loadContextAndRefresh();
            } catch (err) {
              wx.showToast({ title: (err && err.message) || '撤销失败', icon: 'none' });
            }
          }
        }
      });
      return;
    }
    doLog();
  },

  noop() {}
});
