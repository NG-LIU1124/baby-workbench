const config = require('../../config');
const storage = require('../../services/storage');
const { formatDate, formatTime, isSameDay, calcBabyAge, parseDateTimeInputs } = require('../../utils/date');
const {
  normalizeMastery,
  buildEarlyEdSchedule,
  buildSssSchedule,
  buildPhraseSchedule,
  buildPeriodReview
} = require('../../utils/learningPlan');
const sssTracker = require('../../utils/sssAudioTracker');

const app = getApp();
const MILESTONE_KEY = 'mm_milestone_achieved_v1';
const MASTERY_KEY = 'mm_learning_mastery_v1';
const ENGLISH_GOAL_KEY = 'mm_english_daily_goal_v1';
const GOAL_OPTIONS = [10, 15, 20, 30, 45, 60];
const VALID_TABS = ['early_ed', 'reading', 'english'];
const WEEKDAY_LABELS = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
const DEFAULT_BOOK_TITLES = new Set(['亲子绘本共读', '绘本共读', '绘本阅读', '绘本']);

function buildDayTrend(records, valueFn, formatValFn, daysCount, nowTs, options) {
  const opts = options || {};
  const count = daysCount === 30 ? 30 : 7;
  const now = nowTs || Date.now();
  const selectedDate = opts.selectedDate || '';
  const goalValue = Number(opts.goalValue) || 0;
  const map = {};

  (records || []).forEach((r) => {
    const dk = formatDate(r.recordTime);
    map[dk] = (map[dk] || 0) + (Number(valueFn(r)) || 0);
  });

  const days = [];
  for (let i = count - 1; i >= 0; i--) {
    const ts = now - i * 86400000;
    const dk = formatDate(ts);
    const d = new Date(ts);
    const val = map[dk] || 0;
    const dayLabel =
      i === 0
        ? '今'
        : count === 7
          ? WEEKDAY_LABELS[d.getDay()]
          : d.getDate() === 1
            ? `${d.getMonth() + 1}/1`
            : `${d.getDate()}`;
    days.push({
      dateKey: dk,
      shortDate: dk.slice(5),
      dayLabel,
      value: val,
      valText: formatValFn(val),
      isToday: i === 0,
      isSelected: Boolean(selectedDate && selectedDate === dk),
      reachedGoal: goalValue > 0 && val >= goalValue
    });
  }

  const rawMax = Math.max(1, ...days.map((d) => d.value));
  const scaleMax = goalValue > 0 ? Math.max(rawMax, goalValue * 1.15) : rawMax;
  const goalPct =
    goalValue > 0 ? Math.min(92, Math.max(14, Math.round((goalValue / scaleMax) * 100))) : 0;

  return {
    bars: days.map((d) => ({
      ...d,
      pct: d.value > 0 ? Math.max(14, Math.min(100, Math.round((d.value / scaleMax) * 100))) : 0
    })),
    goalPct,
    goalLabel: opts.goalLabel || ''
  };
}

function calcStreakDays(records, nowTs) {
  const now = nowTs || Date.now();
  const dateSet = new Set();
  (records || []).forEach((r) => {
    if (r && r.recordTime) dateSet.add(formatDate(r.recordTime));
  });
  if (dateSet.size === 0) return 0;

  const todayKey = formatDate(now);
  const startOffset = dateSet.has(todayKey) ? 0 : 1;
  if (startOffset === 1 && !dateSet.has(formatDate(now - 86400000))) {
    return 0;
  }

  let streak = 0;
  for (let i = startOffset; i < 365; i++) {
    const dk = formatDate(now - i * 86400000);
    if (dateSet.has(dk)) {
      streak += 1;
    } else {
      break;
    }
  }
  return streak;
}

function formatDateGroupTitle(dateKey, nowTs) {
  const now = nowTs || Date.now();
  const todayKey = formatDate(now);
  const yesterdayKey = formatDate(now - 86400000);
  if (dateKey === todayKey) return '今天';
  if (dateKey === yesterdayKey) return '昨天';
  const parts = String(dateKey || '').split('-').map(Number);
  if (parts.length === 3) {
    const d = new Date(parts[0], parts[1] - 1, parts[2]);
    return `${dateKey.slice(5)} ${WEEKDAY_LABELS[d.getDay()]}`;
  }
  return dateKey || '未知日期';
}

function groupListByDate(items, nowTs) {
  const groups = [];
  const map = new Map();
  (items || []).forEach((item) => {
    const dk = item.dateKey || '';
    if (!map.has(dk)) {
      const grp = {
        dateKey: dk,
        title: formatDateGroupTitle(dk, nowTs),
        items: []
      };
      map.set(dk, grp);
      groups.push(grp);
    }
    map.get(dk).items.push(item);
  });
  return groups.map((g) => ({
    ...g,
    count: g.items.length
  }));
}

function splitWordTokens(raw) {
  if (!raw) return [];
  return String(raw)
    .split(/[,，、;；/\n]+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function extractSpokenWordEntries(englishRecords) {
  const sortedAsc = (englishRecords || [])
    .slice()
    .sort((a, b) => (a.recordTime || 0) - (b.recordTime || 0));
  const map = new Map();
  sortedAsc.forEach((r) => {
    const tokens = splitWordTokens(r && r.payload && r.payload.spokenWords);
    const dk = r && r.recordTime ? formatDate(r.recordTime) : '';
    tokens.forEach((word) => {
      const key = word.toLowerCase();
      if (!map.has(key)) {
        map.set(key, {
          key,
          word,
          firstDate: dk ? dk.slice(5) : '',
          firstTs: r.recordTime || 0,
          count: 1
        });
      } else {
        map.get(key).count += 1;
      }
    });
  });
  return Array.from(map.values()).sort((a, b) => b.firstTs - a.firstTs);
}

function normalizeBookTitle(raw) {
  return String(raw || '')
    .trim()
    .replace(/^[《<「『【]+/, '')
    .replace(/[》>」』】]+$/, '')
    .trim();
}

function startOfLocalDay(ts) {
  const d = new Date(ts || Date.now());
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

function isEnglishInputRecord(r) {
  const p = (r && r.payload) || {};
  return (Number(p.durationMin) || 0) > 0;
}

async function runInBatches(items, batchSize, worker) {
  const list = Array.isArray(items) ? items : [];
  const size = Math.max(1, Number(batchSize) || 5);
  for (let i = 0; i < list.length; i += size) {
    const chunk = list.slice(i, i + size);
    await Promise.all(chunk.map((item) => worker(item)));
  }
}

function getEffectiveMonths(totalMonths) {
  return totalMonths != null ? totalMonths : 18;
}

function loadSavedGoalMin() {
  const v = storage.getEnglishDailyGoalMin ? storage.getEnglishDailyGoalMin() : config.ENGLISH_DAILY_GOAL_MIN || 20;
  return GOAL_OPTIONS.includes(v) ? v : config.ENGLISH_DAILY_GOAL_MIN || 20;
}

function loadMasteryState() {
  const { rawMastery, achievedIds } = storage.getRawLearningMastery
    ? storage.getRawLearningMastery()
    : { rawMastery: null, achievedIds: [] };
  return normalizeMastery(rawMastery, achievedIds);
}

function saveMasteryState(mastery) {
  if (storage.saveLearningMastery) {
    storage.saveLearningMastery(mastery);
  }
}

Page({
  data: {
    isCloudMode: false,
    loading: true,
    hasFamily: false,
    isOfflineSnapshot: false,
    todayStr: '',
    submitting: false,
    activeTab: 'early_ed', // 'early_ed' | 'reading' | 'english'
    trendDays: 7,
    trendScrollLeft: 9999,
    selectedDates: {
      early_ed: '',
      reading: '',
      english: ''
    },
    pageLimits: {
      early_ed: 20,
      reading: 20,
      english: 20
    },
    moreCounts: {
      early_ed: 0,
      reading: 0,
      english: 0
    },

    weekOverviewText: '本周 早教 0 次 · 绘本 0 本 · 英语 0 分',
    babyAgeText: '',
    babyName: '宝宝',

    // 7/15日阶段复盘
    reviewDays: 7,
    periodReview: {
      periodDays: 7,
      cycleDays: 7,
      daysSinceReview: -1,
      lastReviewDateText: '尚未复盘',
      reviewDue: false,
      stats: {
        activeDays: 0,
        earlyCount: 0,
        earlyMin: 0,
        readingBooks: 0,
        englishMin: 0,
        newWordsCount: 0,
        totalWordsCount: 0
      },
      totalMasteredCount: 0,
      masteredEarly: [],
      masteredSss: [],
      masteredPhrases: [],
      newWordsInPeriod: [],
      reinforcingList: [],
      needsList: [],
      shareText: ''
    },

    // 1. 早教互动
    selectedDomain: '',
    showAllEarly: false,
    earlyOffset: 0,
    earlyEdDomains: config.EARLY_ED_DOMAINS,
    earlyEdReactions: config.EARLY_ED_REACTIONS,
    earlyStats: {
      weekCount: 0,
      weekMin: 0,
      todayMin: 0,
      streakDays: 0,
      coveredDomains: 0,
      missingDomains: [],
      missingDomainsText: '',
      domainCounts: []
    },
    earlyTrend: { bars: [], goalPct: 0, goalLabel: '' },
    stageLabel: '',
    stageAchievedCount: 0,
    todayEarlyPlan: [],
    earlyTotalCount: 0,
    earlyGroups: [],

    // 2. 绘本阅读
    selectedBookTitle: '',
    showAllReading: false,
    readingStats: {
      todayBooks: 0,
      weekBooks: 0,
      totalBooks: 0,
      streakDays: 0,
      uniqueBooks: 0
    },
    readingTrend: { bars: [], goalPct: 0, goalLabel: '' },
    bookAtlas: [],
    recentBookSuggestions: [],
    readingTotalCount: 0,
    readingGroups: [],

    // 3. 英语启蒙
    dailyGoalMin: config.ENGLISH_DAILY_GOAL_MIN || 20,
    goalOptions: GOAL_OPTIONS,
    showAllEnglish: false,
    bgPlayback: { isPlaying: false, songId: '', songTitle: '', title: '', zhTitle: '', todayText: '00:00' },
    selectedWordKey: '',
    selectedWordLabel: '',
    sssOffset: 0,
    phraseOffset: 0,
    englishModes: config.ENGLISH_MODES,
    englishStats: {
      todayMin: 0,
      goalMin: config.ENGLISH_DAILY_GOAL_MIN || 20,
      progressPct: 0,
      weekMin: 0,
      weekCount: 0,
      streakDays: 0
    },
    englishTrend: { bars: [], goalPct: 0, goalLabel: '' },
    spokenWordEntries: [],
    wordEditMode: false,
    todaySssSongs: [],
    todayPhrases: [],
    englishTotalCount: 0,
    englishGroups: [],

    // 弹窗状态（支持新建 + 编辑 + 复盘）
    showModal: '', // 'early_ed' | 'reading' | 'english' | 'word' | 'review' | ''
    editingId: '',
    earlyForm: {
      domain: '精细运动',
      title: '',
      durationMin: '15',
      reaction: '超喜欢',
      note: ''
    },
    readingForm: {
      bookTitle: '',
      count: '1',
      note: ''
    },
    englishForm: {
      mode: '磨耳朵音频',
      resource: '',
      durationMin: '15',
      spokenWords: '',
      note: ''
    },
    wordForm: {
      words: '',
      date: '',
      note: ''
    }
  },

  async onShow() {
    const elder = app.getElderMode ? app.getElderMode() : false;
    const isCloud = storage.isCloudMode();
    if (app.attachTabBarAutoHide) {
      app.attachTabBarAutoHide(this, (d) => Boolean(d.showModal));
    }
    if (app.syncTabBar) {
      app.syncTabBar(this, { selected: 2, elderMode: elder, hidden: Boolean(this.data.showModal) });
    }
    if (app.globalData.openLearnTab && VALID_TABS.includes(app.globalData.openLearnTab)) {
      this.setData({ activeTab: app.globalData.openLearnTab });
      app.globalData.openLearnTab = null;
    }
    this._mastery = loadMasteryState();
    this.setData({
      elderMode: elder,
      isCloudMode: isCloud,
      todayStr: formatDate(Date.now()),
      dailyGoalMin: loadSavedGoalMin(),
      reviewDays: this._mastery.reviewCycleDays || 7
    });
    const audioStatus = await sssTracker.reconcileBackgroundAudio(false).catch(() => null);
    const meta = (audioStatus && audioStatus.meta) || (sssTracker.getPlaybackMeta ? sssTracker.getPlaybackMeta() : null);
    if (meta) {
      const songTitle = meta.songTitle || meta.title || '';
      this.setData({
        bgPlayback: {
          isPlaying: Boolean(meta.isPlaying && songTitle),
          songId: meta.songId || '',
          songTitle,
          title: songTitle,
          zhTitle: meta.zhTitle || meta.songZhTitle || '',
          todayText: meta.todayText || '00:00'
        }
      });
    }
    this.loadLearnData({ force: false });
  },

  goHomeOnboarding() {
    wx.switchTab({ url: '/pages/home/home' });
  },

  guardFamilyReady() {
    if (this.data.isCloudMode && !this.data.hasFamily) {
      wx.showToast({ title: '请先去首页创建或加入家庭', icon: 'none' });
      return false;
    }
    return true;
  },

  onOpenBgAudioPlayer() {
    const sid = (this.data.bgPlayback && this.data.bgPlayback.songId) || '';
    const url = sid
      ? `/pages/knowledge/knowledge?tab=english&songId=${encodeURIComponent(sid)}`
      : '/pages/knowledge/knowledge?tab=english';
    wx.navigateTo({ url });
  },

  async onStopBgAudio() {
    if (this._stoppingBgAudio) return;
    this._stoppingBgAudio = true;
    try {
      const snap = sssTracker.getBgAudioSnapshot ? sssTracker.getBgAudioSnapshot() : null;
      if (snap && snap.bg) {
        try { snap.bg.stop(); } catch (e) {}
      }
      sssTracker.stopSession();
      const syncRes = await sssTracker.syncToRecords({ flushStop: true }).catch(() => null);
      this.setData({
        bgPlayback: { isPlaying: false, songId: '', songTitle: '', title: '', zhTitle: '', todayText: '00:00' }
      });
      await this.loadLearnData({ force: true });
      wx.showToast({
        title:
          syncRes && syncRes.synced && syncRes.deltaMin > 0
            ? `已停止，已记入 +${syncRes.deltaMin} 分钟`
            : '已停止后台磨耳朵',
        icon: 'none'
      });
    } finally {
      this._stoppingBgAudio = false;
    }
  },

  toggleShowAllEarly() {
    this.setData({ showAllEarly: !this.data.showAllEarly }, () => this.processEarlyEd());
  },

  toggleShowAllReading() {
    this.setData({ showAllReading: !this.data.showAllReading }, () => this.processReading());
  },

  toggleShowAllEnglish() {
    this.setData({ showAllEnglish: !this.data.showAllEnglish }, () => this.processEnglish());
  },

  onPullDownRefresh() {
    this.loadLearnData({ force: true }).finally(() => {
      wx.stopPullDownRefresh();
    });
  },

  applyLearnData(ctx, records, meta) {
    const opts = meta && typeof meta === 'object' ? meta : {};
    const baby = (ctx && ctx.family && ctx.family.baby) || { name: '宝宝', birthDate: '' };
    const ageInfo = calcBabyAge(baby.birthDate);
    this._totalMonths = ageInfo.totalMonths != null ? ageInfo.totalMonths : 18;
    this._babyName = baby.name || '宝宝';
    this._mastery = loadMasteryState();

    const byId = new Map();
    (records || []).forEach((r) => {
      if (r && r._id) byId.set(r._id, r);
    });
    this._allRecords = Array.from(byId.values()).sort((a, b) => (b.recordTime || 0) - (a.recordTime || 0));
    this._recordMap = {};
    this._allRecords.forEach((r) => {
      if (r && r._id) this._recordMap[r._id] = r;
    });

    this.setData({
      isCloudMode: Boolean(opts.isCloud),
      loading: false,
      hasFamily: true,
      isOfflineSnapshot: opts.isSWRPreview ? false : Boolean(opts.isOfflineSnapshot),
      dailyGoalMin: loadSavedGoalMin(),
      babyAgeText: ageInfo.text || '',
      babyName: this._babyName
    });

    this.refreshAllSections();
  },

  async loadLearnData(options) {
    const force = !options || options.force !== false;
    const isCloud = storage.isCloudMode();
    const hasPendingEdit = Boolean(app && app.globalData && app.globalData.pendingEditRecordId);

    // 1. 首屏 SWR 秒开：优先从本地快照渲染启蒙数据，避免空白闪烁
    if (!this._hasRenderedLearn && storage.getHomeSnapshot) {
      const snap = storage.getHomeSnapshot();
      if (snap && snap.ctx && snap.ctx.family) {
        const snapLearn = (snap.records || []).filter(
          (r) => r && (r.type === 'early_ed' || r.type === 'reading' || r.type === 'english')
        );
        this._hasRenderedLearn = true;
        this.applyLearnData(snap.ctx, snapLearn, {
          isCloud,
          isOfflineSnapshot: false,
          isSWRPreview: true
        });
      }
    }

    // 2. 30 秒内切回且无跨页写入、无待编辑跳转时复用内存跳过重复拉取
    const lastMut = storage.getLastMutationTime ? storage.getLastMutationTime() : 0;
    const hasExternalMutation = lastMut > (this._lastSyncedMutationAt || 0);
    if (
      !force &&
      !hasPendingEdit &&
      this._hasRenderedLearn &&
      !hasExternalMutation &&
      !this.data.isOfflineSnapshot &&
      this._lastCloudLoadAt &&
      Date.now() - this._lastCloudLoadAt < 30000
    ) {
      return;
    }

    const seq = (this._loadSeq || 0) + 1;
    this._loadSeq = seq;

    try {
      let fetchErr = null;
      const [ctx, earlyList, readingList, englishList] = await Promise.all([
        storage.bootstrap(),
        storage.listRecords('early_ed').catch((err) => { fetchErr = err; return null; }),
        storage.listRecords('reading').catch((err) => { fetchErr = err; return null; }),
        storage.listRecords('english').catch((err) => { fetchErr = err; return null; })
      ]);
      if (seq !== this._loadSeq) return;

      if (!ctx || !ctx.family) {
        this._hasRenderedLearn = false;
        this._allRecords = [];
        this._recordMap = {};
        this.setData({
          isCloudMode: isCloud,
          loading: false,
          hasFamily: false,
          isOfflineSnapshot: false
        });
        return;
      }

      if (earlyList === null && readingList === null && englishList === null && fetchErr) {
        throw fetchErr;
      }

      const merged = [
        ...(Array.isArray(earlyList) ? earlyList : []),
        ...(Array.isArray(readingList) ? readingList : []),
        ...(Array.isArray(englishList) ? englishList : [])
      ];
      const fromOffline = Boolean(isCloud && storage.isOfflineSnapshot && storage.isOfflineSnapshot());
      this._hasRenderedLearn = true;
      this._lastSyncedMutationAt = storage.getLastMutationTime ? storage.getLastMutationTime() : Date.now();
      if (!fromOffline) {
        this._lastCloudLoadAt = Date.now();
      }
      this.applyLearnData(ctx, merged, {
        isCloud,
        isOfflineSnapshot: fromOffline
      });

      if (app.globalData.pendingEditRecordId) {
        const editId = app.globalData.pendingEditRecordId;
        const matched = this._allRecords.find((r) => r._id === editId);
        if (matched) {
          app.globalData.pendingEditRecordId = null;
          this.openEditModal({ currentTarget: { dataset: { id: editId } } });
        }
      }
    } catch (err) {
      if (seq !== this._loadSeq) return;
      if (!this._hasRenderedLearn) {
        this.setData({ loading: false, isCloudMode: isCloud });
      }
      wx.showToast({ title: (err && err.message) || '加载失败', icon: 'none' });
    }
  },

  refreshAllSections() {
    this.processEarlyEd();
    this.processReading();
    this.processEnglish();
    this.processPeriodReview();
    this.updateWeekOverview();
  },

  updateWeekOverview() {
    const eCount = this.data.earlyStats.weekCount || 0;
    const rBooks = this.data.readingStats.weekBooks || 0;
    const engMin = this.data.englishStats.weekMin || 0;
    const mastered = this.data.periodReview.totalMasteredCount || 0;
    this.setData({
      weekOverviewText: `早教 ${eCount}次 · 绘本 ${rBooks}本 · 英语 ${engMin}分 · 已掌握 ${mastered}项`
    });
  },

  switchTab(e) {
    const tab = e.currentTarget.dataset.tab;
    if (!VALID_TABS.includes(tab)) return;
    this.setData({ activeTab: tab });
  },

  setTrendDays(e) {
    const days = Number(e.currentTarget.dataset.days) === 30 ? 30 : 7;
    if (days === this.data.trendDays) return;
    const nextScroll = this.data.trendScrollLeft === 9999 ? 9998 : 9999;
    this.setData({ trendDays: days, ...(days === 30 ? { trendScrollLeft: nextScroll } : {}) }, () => {
      this.refreshAllSections();
    });
  },

  scrollToDetailCard(tab) {
    const selectorMap = {
      early_ed: '#early-detail-card',
      reading: '#reading-detail-card',
      english: '#english-detail-card'
    };
    const selector = selectorMap[tab];
    if (!selector || typeof wx.pageScrollTo !== 'function') return;
    wx.pageScrollTo({ selector, duration: 280 });
  },

  toggleTrendDate(e) {
    const { tab, date } = e.currentTarget.dataset;
    if (!tab || !date) return;
    const cur = this.data.selectedDates[tab];
    const next = cur === date ? '' : date;
    this.setData({ [`selectedDates.${tab}`]: next }, () => {
      if (tab === 'early_ed') this.processEarlyEd();
      else if (tab === 'reading') this.processReading();
      else if (tab === 'english') this.processEnglish();
      if (next) {
        const count =
          tab === 'early_ed'
            ? this.data.earlyTotalCount
            : tab === 'reading'
              ? this.data.readingTotalCount
              : this.data.englishTotalCount;
        this.scrollToDetailCard(tab);
        wx.showToast({ title: `已筛 ${next.slice(5)} 明细（${count} 条）`, icon: 'none' });
      }
    });
  },

  clearTrendDate(e) {
    const tab = e.currentTarget.dataset.tab;
    if (!tab) return;
    this.setData({ [`selectedDates.${tab}`]: '' }, () => {
      if (tab === 'early_ed') this.processEarlyEd();
      else if (tab === 'reading') this.processReading();
      else if (tab === 'english') this.processEnglish();
    });
  },

  openDayHistory(e) {
    const date = e.currentTarget.dataset.date;
    if (!date) return;
    wx.navigateTo({ url: `/pages/history/history?date=${date}` });
  },

  loadMore(e) {
    const tab = e.currentTarget.dataset.tab;
    if (!tab) return;
    const cur = this.data.pageLimits[tab] || 20;
    this.setData({ [`pageLimits.${tab}`]: cur + 20 }, () => {
      if (tab === 'early_ed') this.processEarlyEd();
      else if (tab === 'reading') this.processReading();
      else if (tab === 'english') this.processEnglish();
    });
  },

  // ================= 统一掌握度切换（自动触发降频/高频排课） =================
  applyToggleMastered(kind, id) {
    const mastery = this._mastery || loadMasteryState();
    const bucket = mastery[kind] || {};
    let masteredNow = false;
    if (bucket[id] && bucket[id].masteredAt) {
      delete bucket[id];
    } else {
      bucket[id] = { masteredAt: Date.now() };
      masteredNow = true;
    }
    mastery[kind] = bucket;
    this._mastery = mastery;
    saveMasteryState(mastery);

    wx.showToast({
      title: masteredNow ? '已标掌握，后续自动降频回温 🎉' : '已移回高频强化练习',
      icon: 'none'
    });
    this.refreshAllSections();
  },

  toggleItemMastered(e) {
    const { kind, id, label } = e.currentTarget.dataset;
    if (!kind || !id) return;
    const mastery = this._mastery || loadMasteryState();
    const bucket = mastery[kind] || {};
    if (bucket[id] && bucket[id].masteredAt) {
      const display = label ? `「${label}」` : '该项目';
      wx.showModal({
        title: '取消已掌握标记？',
        content: `确定将${display}移回强化练习吗？`,
        confirmText: '移回练习',
        confirmColor: '#E06E38',
        success: (res) => {
          if (res.confirm) {
            this.applyToggleMastered(kind, id);
          }
        }
      });
      return;
    }
    this.applyToggleMastered(kind, id);
  },

  // ================= 7日 / 15日 阶段复盘 =================
  processPeriodReview() {
    const review = buildPeriodReview({
      days: this.data.reviewDays,
      totalMonths: getEffectiveMonths(this._totalMonths),
      babyName: this._babyName || '宝宝',
      babyAgeText: this.data.babyAgeText || '',
      records: this._allRecords || [],
      mastery: this._mastery || loadMasteryState(),
      spokenWordEntries: this.data.spokenWordEntries || [],
      bookAtlas: this.data.bookAtlas || [],
      nowTs: Date.now()
    });
    this.setData({ periodReview: review });
  },

  openReviewModal() {
    const savedCycle = (this._mastery && this._mastery.reviewCycleDays) || 7;
    this.setData({ reviewDays: savedCycle, showModal: 'review' }, () => {
      this.processPeriodReview();
    });
  },

  setReviewDays(e) {
    const days = Number(e.currentTarget.dataset.days) === 15 ? 15 : 7;
    if (days === this.data.reviewDays) return;
    // 切换 7/15 日仅在弹窗内预览，点击「完成本次复盘」时才持久化
    this.setData({ reviewDays: days }, () => {
      this.processPeriodReview();
    });
  },

  confirmPeriodReview() {
    const mastery = this._mastery || loadMasteryState();
    mastery.lastReviewAt = Date.now();
    mastery.reviewCycleDays = this.data.reviewDays;
    this._mastery = mastery;
    saveMasteryState(mastery);
    this.processPeriodReview();
    this.setData({ showModal: '' });
    wx.showToast({
      title: `复盘完成！${this.data.reviewDays}天后再次提醒 ✨`,
      icon: 'none'
    });
  },

  copyWeekSummary() {
    this.processPeriodReview();
    const text = (this.data.periodReview && this.data.periodReview.shareText) || '';
    wx.setClipboardData({
      data: text,
      success: () => {
        wx.showToast({ title: `近${this.data.reviewDays}日复盘报告已复制`, icon: 'success' });
      },
      fail: () => {
        wx.showToast({ title: '复制失败，请重试', icon: 'none' });
      }
    });
  },

  goPracticeFromReview(e) {
    const { kind, id } = e.currentTarget.dataset || {};
    this.closeModal();
    if (kind === 'early_ed') {
      wx.navigateTo({ url: '/pages/knowledge/knowledge?tab=early_ed' });
    } else if (kind === 'sss' && id) {
      wx.navigateTo({ url: `/pages/knowledge/knowledge?tab=english&songId=${encodeURIComponent(id)}` });
    } else {
      wx.navigateTo({ url: '/pages/knowledge/knowledge?tab=english' });
    }
  },

  // ================= 1. 早教互动处理 =================
  selectDomainFilter(e) {
    const domain = e.currentTarget.dataset.domain;
    const next = this.data.selectedDomain === domain ? '' : domain;
    this.setData({ selectedDomain: next }, () => {
      this.processEarlyEd();
      if (next) {
        this.scrollToDetailCard('early_ed');
        wx.showToast({
          title: `已筛「${next}」全部记录（${this.data.earlyTotalCount} 条）`,
          icon: 'none'
        });
      }
    });
  },

  clearDomainFilter() {
    this.setData({ selectedDomain: '' }, () => {
      this.processEarlyEd();
    });
  },

  rotateTodayEarly() {
    this.setData({ earlyOffset: (this.data.earlyOffset || 0) + 1 }, () => {
      this.processEarlyEd();
    });
  },

  processEarlyEd() {
    const now = Date.now();
    const raw = (this._allRecords || [])
      .filter((r) => r.type === 'early_ed')
      .sort((a, b) => b.recordTime - a.recordTime);

    let weekCount = 0;
    let weekMin = 0;
    let todayMin = 0;
    const countsMap = {};
    config.EARLY_ED_DOMAINS.forEach((d) => {
      countsMap[d] = 0;
    });

    const todayDoneTitles = new Set();
    const weekStartTs = startOfLocalDay(now) - 6 * 86400000;
    const todayEndTs = startOfLocalDay(now) + 86400000;
    raw.forEach((r) => {
      const p = r.payload || {};
      const mins = Number(p.durationMin) || 0;
      if (r.recordTime >= weekStartTs && r.recordTime < todayEndTs) {
        weekCount += 1;
        weekMin += mins;
        if (countsMap[p.domain] != null) countsMap[p.domain] += 1;
      }
      if (isSameDay(r.recordTime, now)) {
        todayMin += mins;
        if (p.title) todayDoneTitles.add(p.title);
      }
    });

    this._todayEarlyTitles = todayDoneTitles;

    const selectedDomain = this.data.selectedDomain;
    const domainCounts = config.EARLY_ED_DOMAINS.map((d) => ({
      name: d,
      count: countsMap[d] || 0,
      isMissing: (countsMap[d] || 0) === 0,
      isSelected: selectedDomain === d
    }));
    const missingDomains = domainCounts.filter((d) => d.isMissing).map((d) => d.name);
    const coveredDomains = domainCounts.length - missingDomains.length;
    const streakDays = calcStreakDays(raw, now);

    // 习得循环排课引擎：本月5大能区 + 今日重点2项
    const sched = buildEarlyEdSchedule({
      totalMonths: getEffectiveMonths(this._totalMonths),
      records: this._allRecords || [],
      mastery: this._mastery || loadMasteryState(),
      nowTs: now,
      offset: this.data.earlyOffset || 0
    });

    const allStageItems = sched.stageItems || [];
    const stageAchievedCount = allStageItems.filter((i) => i.isMastered).length;

    const selectedDate = this.data.selectedDates.early_ed;
    const earlyTrend = buildDayTrend(
      raw,
      (r) => Number(r.payload && r.payload.durationMin) || 0,
      (v) => (v > 0 ? `${v}分` : ''),
      this.data.trendDays,
      now,
      { selectedDate }
    );

    let filtered = raw;
    if (selectedDate) {
      filtered = filtered.filter((r) => formatDate(r.recordTime) === selectedDate);
      if (selectedDomain) {
        filtered = filtered.filter((r) => (r.payload && r.payload.domain) === selectedDomain);
      }
    } else if (selectedDomain) {
      filtered = filtered.filter((r) => (r.payload && r.payload.domain) === selectedDomain);
    } else if (!this.data.showAllEarly) {
      // 统一默认展示近7天早教互动明细；可一键切换查看全部历史
      filtered = filtered.filter((r) => r.recordTime >= weekStartTs && r.recordTime < todayEndTs);
    }

    const mapped = filtered.map((r) => {
      const p = r.payload || {};
      return {
        _id: r._id,
        dateKey: formatDate(r.recordTime),
        domain: p.domain || '早教',
        title: p.title || '亲子互动',
        durationMin: p.durationMin || 15,
        reaction: p.reaction || '',
        note: p.note || '',
        timeText: formatTime(r.recordTime),
        creatorRole: r.creatorRole || '家人'
      };
    });

    const limit = selectedDate || selectedDomain ? mapped.length : this.data.pageLimits.early_ed;
    const visible = mapped.slice(0, limit);
    const moreCount = Math.max(0, mapped.length - visible.length);

    this.setData({
      earlyStats: {
        weekCount,
        weekMin,
        todayMin,
        streakDays,
        coveredDomains,
        missingDomains,
        missingDomainsText: missingDomains.join('、'),
        domainCounts
      },
      earlyTrend,
      stageLabel: sched.stageLabel,
      stageAchievedCount,
      todayEarlyPlan: sched.todayPlan,
      earlyTotalCount: mapped.length,
      earlyGroups: groupListByDate(visible, now),
      'moreCounts.early_ed': moreCount
    });
  },

  async quickLogGame(e) {
    if (!this.guardFamilyReady() || this._submitting) return;
    const { domain, title, duration, method } = e.currentTarget.dataset;
    this._submitting = true;
    this.setData({ submitting: true });
    wx.showLoading({ title: '记录中...', mask: true });
    try {
      await storage.addRecord({
        type: 'early_ed',
        recordTime: Date.now(),
        payload: {
          domain: domain || '精细运动',
          title: title || '亲子互动',
          durationMin: Number(duration) || 15,
          reaction: '超喜欢',
          note: method ? `参考${method}练习完成` : '参考适龄推荐游戏完成'
        }
      });
      wx.hideLoading();
      wx.showToast({ title: '早教已记录 ✓', icon: 'success' });
      this.loadLearnData({ force: true });
    } catch (err) {
      wx.hideLoading();
      wx.showToast({ title: err.message || '记录失败', icon: 'none' });
    } finally {
      this._submitting = false;
      this.setData({ submitting: false });
    }
  },

  // ================= 2. 绘本阅读处理 =================
  processReading() {
    const now = Date.now();
    const raw = (this._allRecords || [])
      .filter((r) => r.type === 'reading')
      .sort((a, b) => b.recordTime - a.recordTime);

    let todayBooks = 0;
    let weekBooks = 0;
    let totalBooks = 0;
    const bookMap = new Map();

    const weekStartTs = startOfLocalDay(now) - 6 * 86400000;
    const todayEndTs = startOfLocalDay(now) + 86400000;
    raw.forEach((r) => {
      const p = r.payload || {};
      const cnt = Math.max(1, Number(p.count) || 1);
      const title = normalizeBookTitle(p.bookTitle);
      totalBooks += cnt;
      if (isSameDay(r.recordTime, now)) todayBooks += cnt;
      if (r.recordTime >= weekStartTs && r.recordTime < todayEndTs) weekBooks += cnt;

      if (title && !DEFAULT_BOOK_TITLES.has(title)) {
        if (!bookMap.has(title)) {
          bookMap.set(title, {
            title,
            count: cnt,
            sessions: 1,
            lastTs: r.recordTime || 0
          });
        } else {
          const item = bookMap.get(title);
          item.count += cnt;
          item.sessions += 1;
          if ((r.recordTime || 0) > item.lastTs) item.lastTs = r.recordTime || 0;
        }
      }
    });

    let selectedBookTitle = this.data.selectedBookTitle;
    if (selectedBookTitle && !bookMap.has(selectedBookTitle)) {
      selectedBookTitle = '';
    }
    const bookAtlas = Array.from(bookMap.values())
      .sort((a, b) => b.count - a.count || b.lastTs - a.lastTs)
      .map((item, idx) => ({
        ...item,
        isFav: idx < 3 && item.count >= 2,
        isSelected: selectedBookTitle === item.title
      }));

    const recentBookSuggestions = Array.from(bookMap.values())
      .sort((a, b) => b.lastTs - a.lastTs)
      .slice(0, 8)
      .map((b) => b.title);

    const streakDays = calcStreakDays(raw, now);
    const selectedDate = this.data.selectedDates.reading;
    const readingTrend = buildDayTrend(
      raw,
      (r) => Math.max(1, Number(r.payload && r.payload.count) || 1),
      (v) => (v > 0 ? `${v}本` : ''),
      this.data.trendDays,
      now,
      { selectedDate }
    );

    let filtered = raw;
    if (selectedDate) {
      filtered = filtered.filter((r) => formatDate(r.recordTime) === selectedDate);
    }
    if (selectedBookTitle) {
      filtered = filtered.filter(
        (r) => normalizeBookTitle(r.payload && r.payload.bookTitle) === selectedBookTitle
      );
    }
    if (!selectedDate && !selectedBookTitle && !this.data.showAllReading) {
      filtered = filtered.filter((r) => r.recordTime >= weekStartTs && r.recordTime < todayEndTs);
    }

    const mapped = filtered.map((r) => {
      const p = r.payload || {};
      const title = normalizeBookTitle(p.bookTitle) || '亲子绘本共读';
      return {
        _id: r._id,
        dateKey: formatDate(r.recordTime),
        bookTitle: title,
        isUnnamed: DEFAULT_BOOK_TITLES.has(title),
        count: Math.max(1, Number(p.count) || 1),
        note: p.note || '',
        timeText: formatTime(r.recordTime),
        creatorRole: r.creatorRole || '家人'
      };
    });

    const limit =
      selectedDate || selectedBookTitle ? mapped.length : this.data.pageLimits.reading;
    const visible = mapped.slice(0, limit);
    const moreCount = Math.max(0, mapped.length - visible.length);

    this.setData({
      selectedBookTitle,
      readingStats: {
        todayBooks,
        weekBooks,
        totalBooks,
        streakDays,
        uniqueBooks: bookAtlas.length
      },
      readingTrend,
      bookAtlas,
      recentBookSuggestions,
      readingTotalCount: mapped.length,
      readingGroups: groupListByDate(visible, now),
      'moreCounts.reading': moreCount
    });
  },

  toggleBookFilter(e) {
    const title = e.currentTarget.dataset.title;
    if (!title) return;
    const next = this.data.selectedBookTitle === title ? '' : title;
    this.setData({ selectedBookTitle: next }, () => {
      this.processReading();
    });
  },

  clearBookFilter() {
    this.setData({ selectedBookTitle: '' }, () => {
      this.processReading();
    });
  },

  async quickLogReading(e) {
    if (!this.guardFamilyReady() || this._submitting) return;
    const count = Math.max(1, Number(e.currentTarget.dataset.count) || 1);
    const bookTitle = normalizeBookTitle(e.currentTarget.dataset.title) || '亲子绘本共读';
    this._submitting = true;
    this.setData({ submitting: true });
    wx.showLoading({ title: '记录中...', mask: true });
    try {
      await storage.addRecord({
        type: 'reading',
        recordTime: Date.now(),
        payload: {
          bookTitle,
          count,
          note: bookTitle === '亲子绘本共读' ? '快捷打卡' : '重读打卡'
        }
      });
      wx.hideLoading();
      wx.showToast({
        title: bookTitle === '亲子绘本共读' ? `已记绘本 +${count} 本 ✓` : `《${bookTitle}》+1 ✓`,
        icon: 'success'
      });
      this.loadLearnData({ force: true });
    } catch (err) {
      wx.hideLoading();
      wx.showToast({ title: err.message || '记录失败', icon: 'none' });
    } finally {
      this._submitting = false;
      this.setData({ submitting: false });
    }
  },

  // ================= 3. 英语启蒙处理 =================
  processEnglish() {
    const now = Date.now();
    const raw = (this._allRecords || [])
      .filter((r) => r.type === 'english')
      .sort((a, b) => b.recordTime - a.recordTime);

    let todayMin = 0;
    let weekMin = 0;
    let weekCount = 0;
    const weekStartTs = startOfLocalDay(now) - 6 * 86400000;
    const todayEndTs = startOfLocalDay(now) + 86400000;

    // 仅时长 > 0 的有效英语输入计入磨耳朵时长、本周次数与连续打卡（纯记新词不污染统计）
    const inputRecs = raw.filter(isEnglishInputRecord);
    inputRecs.forEach((r) => {
      const p = r.payload || {};
      const mins = Number(p.durationMin) || 0;
      if (isSameDay(r.recordTime, now)) {
        todayMin += mins;
      }
      if (r.recordTime >= weekStartTs && r.recordTime < todayEndTs) {
        weekMin += mins;
        weekCount += 1;
      }
    });

    const goalMin = this.data.dailyGoalMin || config.ENGLISH_DAILY_GOAL_MIN || 20;
    const progressPct = Math.min(100, Math.round((todayMin / goalMin) * 100));
    const streakDays = calcStreakDays(inputRecs, now);
    const selectedWordKey = this.data.selectedWordKey;
    const spokenWordEntries = extractSpokenWordEntries(raw).map((item) => ({
      ...item,
      isSelected: selectedWordKey === item.key
    }));

    // 习得循环排课引擎：英文儿歌 3天主打 + 强化 + 回温；生活口语 今日2句
    const mastery = this._mastery || loadMasteryState();
    const sssSched = buildSssSchedule({
      totalMonths: getEffectiveMonths(this._totalMonths),
      records: this._allRecords || [],
      mastery,
      nowTs: now,
      offset: this.data.sssOffset || 0
    });
    const phraseSched = buildPhraseSchedule({
      records: this._allRecords || [],
      mastery,
      nowTs: now,
      offset: this.data.phraseOffset || 0
    });
    this._allAnnotatedPhrases = phraseSched.allPhrases || [];

    const selectedDate = this.data.selectedDates.english;
    const englishTrend = buildDayTrend(
      inputRecs,
      (r) => Number(r.payload && r.payload.durationMin) || 0,
      (v) => (v > 0 ? `${v}分` : ''),
      this.data.trendDays,
      now,
      { selectedDate, goalValue: goalMin, goalLabel: `${goalMin}分` }
    );

    let filtered = raw;
    if (selectedDate) {
      filtered = filtered.filter((r) => formatDate(r.recordTime) === selectedDate);
      if (selectedWordKey) {
        filtered = filtered.filter((r) => {
          const tokens = splitWordTokens(r && r.payload && r.payload.spokenWords);
          return tokens.some((w) => w.toLowerCase() === selectedWordKey);
        });
      }
    } else if (selectedWordKey) {
      filtered = filtered.filter((r) => {
        const tokens = splitWordTokens(r && r.payload && r.payload.spokenWords);
        return tokens.some((w) => w.toLowerCase() === selectedWordKey);
      });
    } else if (!this.data.showAllEnglish) {
      // 统一默认展示近7天英语启蒙明细；可一键切换查看全部历史
      filtered = filtered.filter((r) => r.recordTime >= weekStartTs && r.recordTime < todayEndTs);
    }

    const mapped = filtered.map((r) => {
      const p = r.payload || {};
      return {
        _id: r._id,
        dateKey: formatDate(r.recordTime),
        mode: p.mode || '磨耳朵音频',
        resource: p.resource || '英语启蒙',
        durationMin: p.durationMin || 0,
        spokenWords: p.spokenWords || '',
        note: p.note || '',
        timeText: formatTime(r.recordTime),
        creatorRole: r.creatorRole || '家人'
      };
    });

    const limit =
      selectedDate || selectedWordKey ? mapped.length : this.data.pageLimits.english;
    const visible = mapped.slice(0, limit);
    const moreCount = Math.max(0, mapped.length - visible.length);

    this.setData({
      englishStats: { todayMin, goalMin, progressPct, weekMin, weekCount, streakDays },
      englishTrend,
      spokenWordEntries,
      todaySssSongs: sssSched.todaySongs,
      todayPhrases: phraseSched.todayPhrases,
      englishTotalCount: mapped.length,
      englishGroups: groupListByDate(visible, now),
      'moreCounts.english': moreCount
    });
  },

  rotateTodayEnglishPlan() {
    this.setData(
      {
        sssOffset: (this.data.sssOffset || 0) + 1,
        phraseOffset: (this.data.phraseOffset || 0) + 1
      },
      () => {
        this.processEnglish();
      }
    );
  },

  cycleEnglishGoal() {
    const items = GOAL_OPTIONS.map((m) => `每天 ${m} 分钟${m === this.data.dailyGoalMin ? '（当前）' : ''}`);
    wx.showActionSheet({
      itemList: items,
      success: (res) => {
        const next = GOAL_OPTIONS[res.tapIndex];
        if (!next) return;
        if (storage.saveEnglishDailyGoalMin) {
          storage.saveEnglishDailyGoalMin(next);
        }
        this.setData({ dailyGoalMin: next }, () => {
          this.processEnglish();
          wx.showToast({ title: `每日目标已设为 ${next} 分钟`, icon: 'none' });
        });
      }
    });
  },

  rotateTodaySss() {
    this.setData({ sssOffset: (this.data.sssOffset || 0) + 1 }, () => {
      this.processEnglish();
    });
  },

  rotateTodayPhrases() {
    this.setData({ phraseOffset: (this.data.phraseOffset || 0) + 1 }, () => {
      this.processEnglish();
    });
  },

  toggleAllPhrases() {
    this.setData({ showAllPhrases: !this.data.showAllPhrases });
  },

  onTapWordPill(e) {
    if (this.data.wordEditMode) {
      this.onDeleteSpokenWord(e);
      return;
    }
    this.toggleWordFilter(e);
  },

  toggleWordFilter(e) {
    const { key, word } = e.currentTarget.dataset;
    if (!key) return;
    const same = this.data.selectedWordKey === key;
    this.setData(
      {
        selectedWordKey: same ? '' : key,
        selectedWordLabel: same ? '' : word
      },
      () => {
        this.processEnglish();
      }
    );
  },

  clearWordFilter() {
    this.setData({ selectedWordKey: '', selectedWordLabel: '' }, () => {
      this.processEnglish();
    });
  },

  setPhraseScene(e) {
    this.setData({ phraseScene: e.currentTarget.dataset.scene }, () => {
      this.refreshPhrases();
    });
  },

  refreshPhrases() {
    const all = this._allAnnotatedPhrases || [];
    const scene = this.data.phraseScene;
    const filtered = !scene || scene === '全部' ? all : all.filter((p) => p.scene === scene);
    this.setData({ phrases: filtered });
  },

  async quickLogEnglish(e) {
    const { mode, resource, mins } = e.currentTarget.dataset;
    wx.showLoading({ title: '记录中...' });
    try {
      await storage.addRecord({
        type: 'english',
        recordTime: Date.now(),
        payload: {
          mode,
          resource,
          durationMin: Number(mins) || 10,
          spokenWords: '',
          note: '快捷累加'
        }
      });
      wx.hideLoading();
      wx.showToast({ title: `已记 ${mins} 分钟 ✓`, icon: 'success' });
      this.loadLearnData();
    } catch (err) {
      wx.hideLoading();
      wx.showToast({ title: err.message || '记录失败', icon: 'none' });
    }
  },

  async quickLogPhrase(e) {
    const { en, zh } = e.currentTarget.dataset;
    wx.showLoading({ title: '记录中...' });
    try {
      await storage.addRecord({
        type: 'english',
        recordTime: Date.now(),
        payload: {
          mode: '亲子口语',
          resource: en,
          durationMin: 5,
          spokenWords: '',
          note: zh
        }
      });
      wx.hideLoading();
      wx.showToast({ title: '口语互动已打卡 ✓', icon: 'success' });
      this.loadLearnData();
    } catch (err) {
      wx.hideLoading();
      wx.showToast({ title: err.message || '记录失败', icon: 'none' });
    }
  },

  // ================= 弹窗新建与编辑 =================
  openResourceModal(e) {
    const { title, mode } = e.currentTarget.dataset;
    this.setData({
      showModal: 'english',
      editingId: '',
      englishForm: {
        mode: mode || '磨耳朵音频',
        resource: title || '',
        durationMin: '15',
        spokenWords: '',
        note: ''
      }
    });
  },

  openModal(e) {
    if (!this.guardFamilyReady()) return;
    const type = e.currentTarget.dataset.type;
    const now = Date.now();
    const today = formatDate(now);
    const nowTime = formatTime(now);
    this.setData({ todayStr: today });
    if (type === 'early_ed') {
      this.setData({
        showModal: 'early_ed',
        editingId: '',
        earlyForm: {
          domain: this.data.selectedDomain || '精细运动',
          title: '',
          durationMin: '15',
          reaction: '超喜欢',
          note: '',
          date: today,
          time: nowTime
        }
      });
    } else if (type === 'reading') {
      this.setData({
        showModal: 'reading',
        editingId: '',
        readingForm: {
          bookTitle: this.data.selectedBookTitle || '',
          count: '1',
          note: '',
          date: today,
          time: nowTime
        }
      });
    } else if (type === 'word') {
      this.setData({
        showModal: 'word',
        editingId: '',
        wordForm: {
          words: '',
          date: today,
          note: ''
        }
      });
    } else {
      this.setData({
        showModal: 'english',
        editingId: '',
        englishForm: {
          mode: '英文绘本',
          resource: '',
          durationMin: '15',
          spokenWords: '',
          note: '',
          date: today,
          time: nowTime
        }
      });
    }
  },

  openEditModal(e) {
    if (!this.guardFamilyReady()) return;
    const id = e.currentTarget.dataset.id;
    const rec = this._recordMap && this._recordMap[id];
    if (!rec) return;
    const p = rec.payload || {};
    const date = formatDate(rec.recordTime);
    const time = formatTime(rec.recordTime);
    this.setData({ todayStr: formatDate(Date.now()) });

    if (rec.type === 'early_ed') {
      this.setData({
        showModal: 'early_ed',
        editingId: rec._id,
        earlyForm: {
          domain: p.domain || '精细运动',
          title: p.title || '',
          durationMin: String(p.durationMin || 15),
          reaction: p.reaction || '超喜欢',
          note: p.note || '',
          date,
          time
        }
      });
    } else if (rec.type === 'reading') {
      this.setData({
        showModal: 'reading',
        editingId: rec._id,
        readingForm: {
          bookTitle: DEFAULT_BOOK_TITLES.has(String(p.bookTitle || '').trim()) ? '' : (p.bookTitle || ''),
          count: String(p.count || 1),
          note: p.note === '一键打卡' || p.note === '快捷打卡' ? '' : (p.note || ''),
          date,
          time
        }
      });
    } else if (rec.type === 'english') {
      const hasDur = p.durationMin !== undefined && p.durationMin !== null && p.durationMin !== '';
      this.setData({
        showModal: 'english',
        editingId: rec._id,
        englishForm: {
          mode: p.mode || '磨耳朵音频',
          resource: p.resource || '',
          durationMin: String(hasDur ? p.durationMin : 15),
          spokenWords: p.spokenWords || '',
          note: p.note || '',
          date,
          time
        }
      });
    }
  },

  closeModal() {
    const wasReview = this.data.showModal === 'review';
    const savedCycle = (this._mastery && this._mastery.reviewCycleDays) || 7;
    if (wasReview && this.data.reviewDays !== savedCycle) {
      this.setData({ showModal: '', editingId: '', reviewDays: savedCycle }, () => {
        this.processPeriodReview();
      });
      return;
    }
    this.setData({ showModal: '', editingId: '' });
  },
  noop() {},

  onEarlyDomain(e) { this.setData({ 'earlyForm.domain': e.currentTarget.dataset.val }); },
  onEarlyReaction(e) { this.setData({ 'earlyForm.reaction': e.currentTarget.dataset.val }); },
  onEarlyDuration(e) { this.setData({ 'earlyForm.durationMin': e.currentTarget.dataset.val }); },
  onEarlyInput(e) { this.setData({ [`earlyForm.${e.currentTarget.dataset.field}`]: e.detail.value }); },
  async submitEarlyEd() {
    if (!this.guardFamilyReady() || this._submitting) return;
    const f = this.data.earlyForm;
    if (!f.title.trim()) return wx.showToast({ title: '请填写早教活动名称', icon: 'none' });
    const rawDur = String(f.durationMin == null ? '' : f.durationMin).trim();
    const dur = Number(rawDur);
    if (!rawDur || !Number.isFinite(dur) || dur < 1 || dur > 300) {
      return wx.showToast({ title: '早教时长请填写 1~300 分钟', icon: 'none' });
    }
    const today = formatDate(Date.now());
    if (f.date && f.date > today) {
      return wx.showToast({ title: '记录日期不能晚于今天', icon: 'none' });
    }
    const payload = {
      domain: f.domain,
      title: f.title.trim(),
      durationMin: Math.round(dur),
      reaction: f.reaction,
      note: f.note.trim()
    };
    const recordTime = f.date ? parseDateTimeInputs(f.date, f.time || formatTime(Date.now())) : Date.now();
    this._submitting = true;
    this.setData({ submitting: true });
    wx.showLoading({ title: '保存中...', mask: true });
    try {
      if (this.data.editingId) {
        await storage.updateRecord({ id: this.data.editingId, recordTime, payload });
        wx.hideLoading();
        wx.showToast({ title: '已更新早教记录', icon: 'success' });
      } else {
        await storage.addRecord({ type: 'early_ed', recordTime, payload });
        wx.hideLoading();
        wx.showToast({ title: '已保存早教记录', icon: 'success' });
      }
      this.setData({ showModal: '', editingId: '' });
      this.loadLearnData({ force: true });
    } catch (err) {
      wx.hideLoading();
      wx.showToast({ title: err.message || '保存失败', icon: 'none' });
    } finally {
      this._submitting = false;
      this.setData({ submitting: false });
    }
  },

  onReadingInput(e) { this.setData({ [`readingForm.${e.currentTarget.dataset.field}`]: e.detail.value }); },
  onReadingCount(e) { this.setData({ 'readingForm.count': e.currentTarget.dataset.val }); },
  onPickRecentBook(e) { this.setData({ 'readingForm.bookTitle': e.currentTarget.dataset.title }); },
  async submitReading() {
    if (!this.guardFamilyReady() || this._submitting) return;
    const f = this.data.readingForm;
    const rawCnt = String(f.count == null ? '' : f.count).trim();
    const cnt = Number(rawCnt);
    if (!rawCnt || !Number.isFinite(cnt) || !Number.isInteger(cnt) || cnt < 1 || cnt > 50) {
      return wx.showToast({ title: '共读本数请填写 1~50 的整数', icon: 'none' });
    }
    const today = formatDate(Date.now());
    if (f.date && f.date > today) {
      return wx.showToast({ title: '记录日期不能晚于今天', icon: 'none' });
    }
    const payload = {
      bookTitle: normalizeBookTitle(f.bookTitle) || '亲子绘本共读',
      count: cnt,
      note: (f.note || '').trim()
    };
    const recordTime = f.date ? parseDateTimeInputs(f.date, f.time || formatTime(Date.now())) : Date.now();
    this._submitting = true;
    this.setData({ submitting: true });
    wx.showLoading({ title: '保存中...', mask: true });
    try {
      if (this.data.editingId) {
        await storage.updateRecord({ id: this.data.editingId, recordTime, payload });
        wx.hideLoading();
        wx.showToast({ title: '已更新绘本记录', icon: 'success' });
      } else {
        await storage.addRecord({ type: 'reading', recordTime, payload });
        wx.hideLoading();
        wx.showToast({ title: `已记绘本 ${payload.count} 本`, icon: 'success' });
      }
      this.setData({ showModal: '', editingId: '' });
      this.loadLearnData({ force: true });
    } catch (err) {
      wx.hideLoading();
      wx.showToast({ title: err.message || '保存失败', icon: 'none' });
    } finally {
      this._submitting = false;
      this.setData({ submitting: false });
    }
  },

  onEngMode(e) { this.setData({ 'englishForm.mode': e.currentTarget.dataset.val }); },
  onEngDuration(e) { this.setData({ 'englishForm.durationMin': e.currentTarget.dataset.val }); },
  onEngInput(e) { this.setData({ [`englishForm.${e.currentTarget.dataset.field}`]: e.detail.value }); },
  async submitEnglish() {
    if (!this.guardFamilyReady() || this._submitting) return;
    const f = this.data.englishForm;
    if (!f.resource.trim()) return wx.showToast({ title: '请填写绘本/童谣或互动内容', icon: 'none' });
    const rawDur = String(f.durationMin == null ? '' : f.durationMin).trim();
    const dur = Number(rawDur);
    const allowZero = Boolean((f.spokenWords || '').trim());
    if (!rawDur || !Number.isFinite(dur) || dur < (allowZero ? 0 : 1) || dur > 300) {
      return wx.showToast({
        title: allowZero ? '英语时长请填写 0~300 分钟' : '英语时长请填写 1~300 分钟',
        icon: 'none'
      });
    }
    const today = formatDate(Date.now());
    if (f.date && f.date > today) {
      return wx.showToast({ title: '记录日期不能晚于今天', icon: 'none' });
    }
    const payload = {
      mode: f.mode,
      resource: f.resource.trim(),
      durationMin: Math.round(dur),
      spokenWords: f.spokenWords.trim(),
      note: f.note.trim()
    };
    const recordTime = f.date ? parseDateTimeInputs(f.date, f.time || formatTime(Date.now())) : Date.now();
    this._submitting = true;
    this.setData({ submitting: true });
    wx.showLoading({ title: '保存中...', mask: true });
    try {
      if (this.data.editingId) {
        await storage.updateRecord({ id: this.data.editingId, recordTime, payload });
        wx.hideLoading();
        wx.showToast({ title: '已更新英语记录', icon: 'success' });
      } else {
        await storage.addRecord({ type: 'english', recordTime, payload });
        wx.hideLoading();
        wx.showToast({ title: '已保存英语记录', icon: 'success' });
      }
      this.setData({ showModal: '', editingId: '' });
      this.loadLearnData({ force: true });
    } catch (err) {
      wx.hideLoading();
      wx.showToast({ title: err.message || '保存失败', icon: 'none' });
    } finally {
      this._submitting = false;
      this.setData({ submitting: false });
    }
  },

  toggleWordEditMode() {
    this.setData({ wordEditMode: !this.data.wordEditMode });
  },

  onDeleteSpokenWord(e) {
    if (!this.guardFamilyReady() || this._submitting) return;
    const key = String(e.currentTarget.dataset.key || '').toLowerCase();
    const word = e.currentTarget.dataset.word || key;
    if (!key) return;
    wx.showModal({
      title: '删除开口词',
      content: `确认从小词本移除“${word}”吗？`,
      confirmColor: '#D64545',
      success: async (res) => {
        if (!res.confirm || this._submitting) return;
        this._submitting = true;
        this.setData({ submitting: true });
        wx.showLoading({ title: '删除中...', mask: true });
        try {
          const allEnglish = (this._allRecords || []).filter((r) => r.type === 'english');
          const matchedRecs = allEnglish.filter((r) =>
            splitWordTokens(r && r.payload && r.payload.spokenWords).some((t) => t.toLowerCase() === key)
          );
          await runInBatches(matchedRecs, 5, async (rec) => {
            const p = rec.payload || {};
            const remaining = splitWordTokens(p.spokenWords).filter((t) => t.toLowerCase() !== key);
            const isWordOnlyRec =
              String(p.resource || '').startsWith('宝宝开口新词：') && (Number(p.durationMin) || 0) <= 1;
            if (remaining.length === 0 && isWordOnlyRec) {
              await storage.deleteRecord(rec._id);
            } else {
              const nextWords = remaining.join(', ');
              const nextPayload = {
                ...p,
                spokenWords: nextWords
              };
              if (String(p.resource || '').startsWith('宝宝开口新词：') && nextWords) {
                nextPayload.resource = `宝宝开口新词：${nextWords}`;
              }
              await storage.updateRecord({ id: rec._id, payload: nextPayload });
            }
          });
          if (this.data.selectedWordKey === key) {
            this.setData({ selectedWordKey: '', selectedWordLabel: '' });
          }
          wx.hideLoading();
          wx.showToast({ title: '已删除', icon: 'success' });
          await this.loadLearnData({ force: true });
          if ((this.data.spokenWordEntries || []).length === 0 && this.data.wordEditMode) {
            this.setData({ wordEditMode: false });
          }
        } catch (err) {
          wx.hideLoading();
          wx.showToast({ title: (err && err.message) || '删除失败', icon: 'none' });
        } finally {
          this._submitting = false;
          this.setData({ submitting: false });
        }
      }
    });
  },

  onWordInput(e) { this.setData({ [`wordForm.${e.currentTarget.dataset.field}`]: e.detail.value }); },
  async submitSpokenWord() {
    if (!this.guardFamilyReady() || this._submitting) return;
    const f = this.data.wordForm || {};
    const rawWords = (f.words || '').trim();
    const tokens = splitWordTokens(rawWords);
    if (tokens.length === 0) {
      return wx.showToast({ title: '请填写宝宝说出的英文词', icon: 'none' });
    }
    const today = formatDate(Date.now());
    if (f.date && f.date > today) {
      return wx.showToast({ title: '开口日期不能晚于今天', icon: 'none' });
    }
    const cleanWords = tokens.join(', ');
    const recordTime =
      f.date && f.date !== today ? parseDateTimeInputs(f.date, '12:00') : Date.now();
    this._submitting = true;
    this.setData({ submitting: true });
    wx.showLoading({ title: '保存中...', mask: true });
    try {
      await storage.addRecord({
        type: 'english',
        recordTime,
        payload: {
          mode: '亲子口语',
          resource: `宝宝开口新词：${cleanWords}`,
          durationMin: 0,
          spokenWords: cleanWords,
          note: (f.note || '').trim()
        }
      });
      wx.hideLoading();
      this.setData({ showModal: '', editingId: '' });
      wx.showToast({ title: '已收进开口小词本 🎉', icon: 'success' });
      this.loadLearnData({ force: true });
    } catch (err) {
      wx.hideLoading();
      wx.showToast({ title: err.message || '保存失败', icon: 'none' });
    } finally {
      this._submitting = false;
      this.setData({ submitting: false });
    }
  },

  onRenameBookTitle() {
    if (!this.guardFamilyReady() || this._submitting) return;
    const oldTitle = this.data.selectedBookTitle;
    if (!oldTitle) return;
    wx.showModal({
      title: '修改/合并书名',
      content: oldTitle,
      editable: true,
      placeholderText: '输入统一后的书名（同名将自动合并）',
      success: async (res) => {
        if (!res.confirm || this._submitting) return;
        const nextTitle = normalizeBookTitle(res.content);
        if (!nextTitle) {
          wx.showToast({ title: '书名不能为空', icon: 'none' });
          return;
        }
        if (DEFAULT_BOOK_TITLES.has(nextTitle)) {
          wx.showToast({ title: '请勿改为默认占位书名', icon: 'none' });
          return;
        }
        if (nextTitle === oldTitle) return;
        this._submitting = true;
        this.setData({ submitting: true });
        wx.showLoading({ title: '批量更新中...', mask: true });
        try {
          const targets = (this._allRecords || []).filter(
            (r) => r.type === 'reading' && normalizeBookTitle(r.payload && r.payload.bookTitle) === oldTitle
          );
          await runInBatches(targets, 5, (rec) =>
            storage.updateRecord({
              id: rec._id,
              payload: { ...(rec.payload || {}), bookTitle: nextTitle }
            })
          );
          wx.hideLoading();
          this.setData({ selectedBookTitle: nextTitle });
          wx.showToast({ title: `已更新 ${targets.length} 条记录`, icon: 'success' });
          this.loadLearnData({ force: true });
        } catch (err) {
          wx.hideLoading();
          wx.showToast({ title: (err && err.message) || '更新失败', icon: 'none' });
        } finally {
          this._submitting = false;
          this.setData({ submitting: false });
        }
      }
    });
  },

  confirmDelete(e) {
    if (!this.guardFamilyReady() || this._submitting) return;
    const id = e.currentTarget.dataset.id;
    wx.showModal({
      title: '删除这条记录？',
      content: '删除后全家成员都将同步移除。',
      confirmColor: '#E55B5B',
      success: async (res) => {
        if (res.confirm && !this._submitting) {
          this._submitting = true;
          this.setData({ submitting: true });
          wx.showLoading({ title: '删除中...', mask: true });
          try {
            await storage.deleteRecord(id);
            wx.hideLoading();
            wx.showToast({ title: '已删除', icon: 'success' });
            this.loadLearnData({ force: true });
          } catch (err) {
            wx.hideLoading();
            wx.showToast({ title: (err && err.message) || '删除失败', icon: 'none' });
          } finally {
            this._submitting = false;
            this.setData({ submitting: false });
          }
        }
      }
    });
  },

  openLearnKnowledge(e) {
    const tab = e.currentTarget.dataset.tab || 'early_ed';
    wx.navigateTo({ url: `/pages/knowledge/knowledge?tab=${tab}` });
  },

  openSssSongPlayer(e) {
    const id = e.currentTarget.dataset.id;
    wx.navigateTo({ url: `/pages/knowledge/knowledge?tab=english&songId=${id}` });
  }
});
