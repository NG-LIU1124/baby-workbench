const config = require('../../config');
const storage = require('../../services/storage');
const {
  formatDate,
  formatTime,
  formatDurationMin,
  isSameDay,
  parseDateTimeInputs,
  calcBabyAge,
  formatRelativeDuration,
  classifyTemp
} = require('../../utils/date');
const { getPlanCountdown } = require('../../utils/schedule');
const {
  createEmptyDietForm,
  deriveOverallAppetite,
  buildDietPayload
} = require('../../utils/diet');
const { autoSplitDishToMajorGroups } = require('../../utils/foodTaxonomy');
const { getSelectedCityName, fetchTodayWeather } = require('../../utils/weather');
const { normalizeInviteCode, isValidInviteCodeFormat } = require('../../utils/inviteCode');
const { generateDressingAdvice } = require('../../utils/dressing');
const sssTracker = require('../../utils/sssAudioTracker');
const { buildTodayReminders, getAntipyreticMinHours } = require('../../utils/reminders');
const { extractCareItems, inferSleepType, reconcileActiveSleepState } = require('../../utils/analytics');
const {
  buildMedicineCalendarPayload,
  schedulePhoneNotification,
  requestOptionalSubscribeNotice,
  getNotifiedKeys,
  markNotified
} = require('../../utils/notify');

const app = getApp();
const ACTIVE_SLEEP_KEY = 'mm_active_sleep_v1';
const HOME_LAYOUT_KEY = 'mm_home_layout_v1';
const SICK_DISMISSED_KEY_PREFIX = 'mm_sick_dismissed_at_v1_';
const DEFAULT_SECTION_ORDER = ['grid', 'supplement', 'care', 'special', 'qa', 'hub'];
const DEFAULT_TILE_ORDER = [
  'milk',
  'water',
  'diet',
  'sleep',
  'poop',
  'outdoor',
  'early_ed',
  'reading',
  'english'
];

function sanitizeOrderList(saved, defaults) {
  if (!Array.isArray(saved)) return defaults.slice();
  const valid = saved.filter((k) => defaults.includes(k));
  defaults.forEach((k) => {
    if (!valid.includes(k)) valid.push(k);
  });
  return valid;
}

function buildOrderMap(list) {
  const map = {};
  (list || []).forEach((k, idx) => {
    map[k] = idx;
  });
  return map;
}

function loadHomeLayout() {
  let raw = null;
  try {
    raw = wx.getStorageSync(HOME_LAYOUT_KEY);
  } catch (e) {}
  const sections = sanitizeOrderList(raw && raw.sections, DEFAULT_SECTION_ORDER);
  const tiles = sanitizeOrderList(raw && raw.tiles, DEFAULT_TILE_ORDER);
  return {
    sectionOrder: sections,
    sectionOrderMap: buildOrderMap(sections),
    tileOrder: tiles,
    tileOrderMap: buildOrderMap(tiles)
  };
}

function saveHomeLayout(sections, tiles) {
  try {
    wx.setStorageSync(HOME_LAYOUT_KEY, { sections, tiles });
  } catch (e) {}
}

Page({
  data: {
    loading: true,
    isCloudMode: false,
    needsOnboarding: false,
    onboardTab: 'create',
    onboardForm: {
      name: '',
      gender: 'boy',
      birthDate: '2025-05-01',
      allergies: '',
      role: '妈妈',
      inviteCode: ''
    },

    roles: config.ROLES,
    mealTypes: config.MEAL_TYPES,
    appetiteLevels: config.APPETITE_LEVELS,
    foodCategories: config.FOOD_CATEGORIES,
    symptomTags: config.SYMPTOM_TAGS,
    medicinePresetItems: [],
    fruitPresets: config.FRUIT_PRESETS,
    fruitAmounts: config.FRUIT_AMOUNT_PRESETS,
    fruitUnits: config.FRUIT_UNITS,
    fruitUnitHint: config.FRUIT_UNIT_HINTS['苹果'] || config.FRUIT_UNIT_DEFAULT_HINT,
    fruitReactions: ['超爱吃', '一般', '不太爱', '需观察过敏'],
    specialCategories: config.SPECIAL_CATEGORIES,
    dishPreviewTags: [],
    sleepTypes: config.SLEEP_TYPES,
    sleepQualities: config.SLEEP_QUALITIES,
    poopConsistencies: config.POOP_CONSISTENCIES,
    poopColors: config.POOP_COLORS,
    poopAmounts: config.POOP_AMOUNTS,
    todoCategories: config.TODO_CATEGORIES,
    outdoorPlaces: config.OUTDOOR_PLACES,
    outdoorWeathers: config.OUTDOOR_WEATHERS,
    careItems: config.CARE_ITEMS,
    bathWaterTemps: config.BATH_WATER_TEMPS,

    baby: { name: '小团子', gender: 'boy', birthDate: '', allergies: '' },
    heroAvatarUrl: '',
    ageText: '',
    currentRole: '妈妈',
    memberCount: 1,
    latestGrowthText: '暂无身高体重记录',
    isOfflineSnapshot: false,
    bgPlayback: { isPlaying: false, songTitle: '', todayText: '00:00', songId: '' },
    undoToast: { visible: false, text: '', recordId: '' },
    todayStr: '',
    tomorrowStr: '',
    yesterdayStr: '',
    allPendingTodos: [],
    allDoneTodos: [],
    totalTodoCount: 0,
    sleepFinishForm: {
      startTime: 0,
      startTimeText: '',
      endDate: '',
      endTime: '',
      sleepType: '下午觉',
      durationText: '',
      quality: '安稳',
      note: ''
    },

    feverAlert: null,
    upcomingPlan: null,
    supplementChips: [],
    todaySuppRecords: [],
    todayCareChips: [],
    todayCareRecords: [],
    todayCareSummary: '暂未记录日常护理',
    recentSpecials: [],
    specialTotalCount: 0,

    todaySummary: {
      mealCount: 0,
      sleepText: '暂无',
      poopCount: 0,
      outdoorText: '暂无',
      lastMealText: '今日暂未记饮食'
    },
    todayLearn: {
      earlyCount: 0,
      englishMin: 0,
      englishGoal: config.ENGLISH_DAILY_GOAL_MIN,
      englishPct: 0
    },
    todayOutdoor: {
      totalMin: 0,
      goalMin: config.OUTDOOR_DAILY_GOAL_MIN,
      pct: 0,
      count: 0
    },
    weather: null,
    dressingAdvice: null,
    todayReminders: {
      todayStr: '',
      todayTodoItems: [],
      observationAlerts: [],
      combinedItems: [],
      todoCount: 0,
      alertCount: 0,
      totalCount: 0,
      hasItems: false
    },
    reminderExpanded: false,
    visibleReminders: [],
    hiddenReminderCount: 0,
    suppEditMode: false,
    layoutEditMode: '', // '' | 'section' | 'tile'
    selectedSortTile: '',
    sectionOrder: DEFAULT_SECTION_ORDER.slice(),
    sectionOrderMap: buildOrderMap(DEFAULT_SECTION_ORDER),
    tileOrder: DEFAULT_TILE_ORDER.slice(),
    tileOrderMap: buildOrderMap(DEFAULT_TILE_ORDER),

    activeModal: '',
    editingSuppId: '',
    editingBathId: '',
    editingSpecialId: '',
    dietForm: createEmptyDietForm('午餐', '', ''),
    sleepForm: {
      sleepType: '下午觉',
      startDate: '',
      startTime: '',
      endDate: '',
      endTime: '',
      durationText: '1小时30分',
      quality: '安稳',
      note: ''
    },
    poopForm: {
      consistency: '成形软便',
      color: '黄褐色',
      amount: '中',
      note: '',
      date: '',
      time: ''
    },
    healthForm: {
      temperature: '37.5',
      symptoms: [],
      otherSymptom: '',
      medicine: '',
      dosage: '',
      note: '',
      date: '',
      time: ''
    },
    healthSymptomMap: {},
    growthForm: {
      heightCm: '',
      weightKg: '',
      headCm: '',
      note: '',
      date: ''
    },
    suppForm: {
      name: '',
      dosage: '',
      date: '',
      time: ''
    },
    todoForm: {
      category: 'shopping',
      title: '',
      dueDate: '',
      urgent: false,
      note: ''
    },
    outdoorForm: {
      place: '小区公园',
      activity: '',
      durationMin: '60',
      weather: '☀️ 晴天',
      note: '',
      date: '',
      time: ''
    },
    bathForm: {
      items: ['洗澡'],
      waterTemp: '38℃',
      note: '',
      date: '',
      time: ''
    },
    bathItemMap: { 洗澡: true },
    specialForm: {
      category: '成长里程碑',
      title: '',
      note: '',
      date: '',
      time: '',
      photos: []
    },
    medNoticeForm: {
      noticeKey: '',
      title: '',
      medicine: '',
      dosage: '',
      note: '',
      date: '',
      time: '',
      alarmOffsetMin: 0
    },
    activeSleep: {
      running: false,
      startTime: 0,
      startTimeText: '',
      elapsedText: '',
      creatorRole: '',
      syncPending: false,
      syncUnsupported: false
    },
    wakeWindow: {
      text: '',
      isLong: false
    },
    todayFeedQuick: {
      milkCount: 0,
      milkSubText: '暂无记录',
      waterCount: 0,
      bookCount: 0
    },
    readingForm: {
      bookTitle: '',
      count: '1',
      date: '',
      time: '',
      note: ''
    }
  },

  onLoad(options) {
    const code = options && options.inviteCode ? normalizeInviteCode(options.inviteCode) : '';
    if (code) {
      app.globalData.pendingInviteCode = code;
      this.setData({
        onboardTab: 'join',
        'onboardForm.inviteCode': code
      });
    }
  },

  async onShow() {
    this._isPageVisible = true;
    const elder = app.getElderMode ? app.getElderMode() : false;
    if (app.attachTabBarAutoHide) {
      app.attachTabBarAutoHide(this, (d) => Boolean(d.activeModal));
    }
    if (app.syncTabBar) {
      app.syncTabBar(this, { selected: 0, elderMode: elder, hidden: Boolean(this.data.activeModal) });
    }
    const layout = loadHomeLayout();
    const now = Date.now();
    this.dismissUndoSnackbar();
    this.setData({
      elderMode: elder,
      layoutEditMode: '',
      selectedSortTile: '',
      todayStr: formatDate(now),
      tomorrowStr: formatDate(now + 86400000),
      yesterdayStr: formatDate(now - 86400000),
      ...layout
    });
    this.syncActiveSleepTimer();
    this.startActiveSleepPoll();
    this.refreshBgPlayback();
    this.loadWorkbench({ force: false });
    sssTracker
      .reconcileBackgroundAudio(false)
      .then(() => {
        this.refreshBgPlayback();
      })
      .catch(() => {});
  },

  refreshBgPlayback() {
    const meta = sssTracker.getPlaybackMeta ? sssTracker.getPlaybackMeta() : {};
    this.setData({
      bgPlayback: {
        isPlaying: Boolean(meta.isPlaying),
        songTitle: meta.songTitle || meta.title || '',
        todayText: meta.todayText || '00:00',
        songId: meta.songId || ''
      }
    });
  },

  onOpenBgAudioPlayer() {
    const sid = (this.data.bgPlayback && this.data.bgPlayback.songId) || '';
    const url = sid
      ? `/pages/knowledge/knowledge?tab=english&songId=${sid}&single=1`
      : '/pages/knowledge/knowledge?tab=english&single=1';
    wx.navigateTo({ url });
  },

  onStopBgAudio() {
    try {
      if (typeof wx.getBackgroundAudioManager === 'function') {
        wx.getBackgroundAudioManager().stop();
      }
    } catch (e) {}
    sssTracker.stopSession();
    sssTracker.syncToRecords({ flushStop: true }).catch(() => {});
    this.refreshBgPlayback();
    wx.showToast({ title: '已停止磨耳朵播放', icon: 'none' });
  },

  dismissUndoSnackbar() {
    if (this._undoTimer) {
      clearTimeout(this._undoTimer);
      this._undoTimer = null;
    }
    this._undoSeq = (this._undoSeq || 0) + 1;
    this._undoExpireAt = 0;
    const cur = this.data.undoToast;
    if (cur && (cur.visible || cur.recordId || cur.text)) {
      this.setData({ undoToast: { visible: false, text: '', recordId: '' } });
    }
  },

  showUndoSnackbar(text, recordId) {
    if (this._undoTimer) {
      clearTimeout(this._undoTimer);
      this._undoTimer = null;
    }
    if (!recordId) return;
    const seq = (this._undoSeq || 0) + 1;
    this._undoSeq = seq;
    this._undoExpireAt = Date.now() + 3800;
    this.setData({
      undoToast: { visible: true, text: text || '已打卡', recordId }
    });
    this._undoTimer = setTimeout(() => {
      if (this._undoSeq !== seq) return;
      this.dismissUndoSnackbar();
    }, 3800);
  },

  async onUndoRecentCheckin() {
    if (this._undoing) return;
    const id = this.data.undoToast && this.data.undoToast.recordId;
    this.dismissUndoSnackbar();
    if (!id) return;
    this._undoing = true;
    try {
      await storage.deleteRecord(id);
      this.applyLocalRecordDeleted(id);
      wx.showToast({ title: '已撤销刚才的打卡', icon: 'none' });
    } catch (err) {
      wx.showToast({ title: (err && err.message) || '撤销失败', icon: 'none' });
    } finally {
      this._undoing = false;
    }
  },

  toggleElderMode() {
    const next = !this.data.elderMode;
    if (app.setElderMode) app.setElderMode(next);
    this.setData({ elderMode: next, layoutEditMode: '', selectedSortTile: '' });
    if (app.syncTabBar) app.syncTabBar(this, { elderMode: next });
    wx.showToast({
      title: next ? '已开启长辈超大字模式' : '已恢复标准字号',
      icon: 'none'
    });
  },

  openLayoutSortPicker() {
    wx.showActionSheet({
      itemList: ['调整记录项目顺序', '调整首页板块上下顺序', '恢复默认顺序'],
      success: (res) => {
        if (res.tapIndex === 0) {
          this.setData({ layoutEditMode: 'tile', selectedSortTile: '' });
          wx.showToast({ title: '点选两个项目即可互换位置', icon: 'none' });
        } else if (res.tapIndex === 1) {
          this.setData({ layoutEditMode: 'section', selectedSortTile: '' });
          wx.showToast({ title: '点各板块右上角 ↑ ↓ 调整顺序', icon: 'none' });
        } else if (res.tapIndex === 2) {
          this.resetHomeLayout();
        }
      }
    });
  },

  onHide() {
    this._isPageVisible = false;
    this.stopActiveSleepTimers();
    this.dismissUndoSnackbar();
  },

  onUnload() {
    this._isPageVisible = false;
    this.stopActiveSleepTimers();
    this.dismissUndoSnackbar();
  },

  onPullDownRefresh() {
    this.loadWorkbench({ force: true }).finally(() => {
      wx.stopPullDownRefresh();
    });
  },

  applyLocalRecordAdded(created) {
    this._loadSeq = (this._loadSeq || 0) + 1;
    if (storage.getLastMutationTime) {
      this._lastSyncedMutationAt = storage.getLastMutationTime();
    }
    if (storage.patchHomeSnapshotRecord && created && created._id) {
      storage.patchHomeSnapshotRecord('add', created);
    }
    if (!created || !created._id || !this._lastWorkbenchData) {
      this.loadWorkbench({ force: true });
      return;
    }
    const d = this._lastWorkbenchData;
    const prev = Array.isArray(d.records) ? d.records : [];
    const nextRecords = [created, ...prev.filter((r) => r && r._id !== created._id)];
    this.applyWorkbenchData(d.ctx, nextRecords, d.plans, d.todos, { skipRemoteSleepSync: true });
  },

  applyLocalRecordDeleted(recordId) {
    this._loadSeq = (this._loadSeq || 0) + 1;
    if (storage.getLastMutationTime) {
      this._lastSyncedMutationAt = storage.getLastMutationTime();
    }
    if (storage.patchHomeSnapshotRecord && recordId) {
      storage.patchHomeSnapshotRecord('delete', recordId);
    }
    if (!recordId || !this._lastWorkbenchData) {
      this.loadWorkbench({ force: true });
      return;
    }
    const d = this._lastWorkbenchData;
    const prev = Array.isArray(d.records) ? d.records : [];
    const nextRecords = prev.filter((r) => r && r._id !== recordId);
    this.applyWorkbenchData(d.ctx, nextRecords, d.plans, d.todos, { skipRemoteSleepSync: true });
  },

  async loadWorkbench(options) {
    const force = !options || options.force !== false;
    const isCloud = storage.isCloudMode();
    if (this.data.isCloudMode !== isCloud) {
      this.setData({ isCloudMode: isCloud });
    }

    // 1. 首屏 SWR 秒开：先用本地快照立即渲染界面，再后台静默同步云端
    if (!this._hasRenderedWorkbench && storage.getHomeSnapshot) {
      const snap = storage.getHomeSnapshot();
      if (snap && snap.ctx && snap.ctx.family) {
        app.globalData.family = snap.ctx.family;
        app.globalData.member = snap.ctx.member;
        app.globalData.members = snap.ctx.members || [];
        this._hasRenderedWorkbench = true;
        this.applyWorkbenchData(snap.ctx, snap.records, snap.plans, snap.todos, {
          isOfflineSnapshot: true,
          isSWRPreview: true
        });
      }
    }

    // 2. 30 秒内切回今日页且无跨页写入时跳过重复全量拉取，但仍轻量同步家庭共享睡眠计时
    const lastMut = storage.getLastMutationTime ? storage.getLastMutationTime() : 0;
    const hasExternalMutation = lastMut > (this._lastSyncedMutationAt || 0);
    if (
      !force &&
      this._hasRenderedWorkbench &&
      !hasExternalMutation &&
      !this.data.isOfflineSnapshot &&
      this._lastCloudLoadAt &&
      Date.now() - this._lastCloudLoadAt < 30000
    ) {
      if (isCloud) {
        this.syncRemoteActiveSleep();
        if (app.globalData && app.globalData.family) {
          this.checkPendingInviteCode({ family: app.globalData.family });
        }
      }
      return;
    }

    const seq = (this._loadSeq || 0) + 1;
    this._loadSeq = seq;
    const loadStartedAt = Date.now();

    try {
      const res = await storage.loadHomeWorkbench({ windowDays: 30 });
      if (seq !== this._loadSeq) return;
      const ctx = res && res.ctx;
      if (!ctx || !ctx.family) {
        this._hasRenderedWorkbench = false;
        this.setData({
          loading: false,
          needsOnboarding: true
        });
        return;
      }

      app.globalData.family = ctx.family;
      app.globalData.member = ctx.member;
      app.globalData.members = ctx.members || [];

      this._hasRenderedWorkbench = true;
      this._lastSyncedMutationAt = storage.getLastMutationTime ? storage.getLastMutationTime() : Date.now();
      const fromSnapshot = Boolean(res.fromSnapshot);
      if (!fromSnapshot) {
        this._lastCloudLoadAt = Date.now();
      }
      this.applyWorkbenchData(ctx, res.records || [], res.plans || [], res.todos || [], {
        loadStartedAt,
        isOfflineSnapshot: fromSnapshot
      });
      this.checkPendingInviteCode(ctx);
      this.loadTodayWeather(ctx.family.baby).catch(() => {});
    } catch (err) {
      if (seq !== this._loadSeq) return;
      if (!this._hasRenderedWorkbench) {
        this.setData({ loading: false });
      }
      wx.showToast({
        title: err.message || '加载失败',
        icon: 'none'
      });
    }
  },

  checkPendingInviteCode(ctx) {
    const rawPending = (app && app.globalData && app.globalData.pendingInviteCode) || '';
    const pendingCode = normalizeInviteCode(rawPending);
    if (!pendingCode) return;
    if (!storage.isCloudMode()) {
      app.globalData.pendingInviteCode = '';
      return;
    }
    const family = ctx && ctx.family;
    if (!family) return;
    const currentCode = normalizeInviteCode(family.inviteCode || '');
    if (currentCode && pendingCode === currentCode) {
      app.globalData.pendingInviteCode = '';
      this._promptedInviteCode = '';
      wx.showToast({ title: '您已加入当前家庭啦', icon: 'none' });
      return;
    }
    if (this._promptedInviteCode === pendingCode) return;
    this._promptedInviteCode = pendingCode;
    const curBabyName = (family.baby && family.baby.name) || '当前宝宝';
    wx.showModal({
      title: '收到新的家庭邀请',
      content: `检测到家庭邀请码 ${pendingCode}。您当前已加入「${curBabyName}」的家庭，是否前往加入新家庭？`,
      confirmText: '去加入',
      cancelText: '暂不切换',
      confirmColor: '#F28C5A',
      success: (res) => {
        if (res.confirm) {
          app.globalData.pendingInviteCode = pendingCode;
          app.globalData.autoOpenJoinModal = true;
          wx.switchTab({ url: '/pages/family/family' });
        } else {
          app.globalData.pendingInviteCode = '';
          this._promptedInviteCode = '';
        }
      }
    });
  },

  applyWorkbenchData(ctx, records, plans, todos, meta) {
    const opts = meta && typeof meta === 'object' ? meta : {};
    const now = Date.now();
    this._familyId = (ctx.family && ctx.family._id) || 'default';
    this._lastWorkbenchData = { ctx, records, plans, todos };
    const baby = ctx.family.baby || {};
    const ageInfo = calcBabyAge(baby.birthDate, now);
    const list = (records || []).slice().sort((a, b) => b.recordTime - a.recordTime);

    // 同步家庭共享的进行中睡眠计时（防止未同步本地计时、离线快照或旧拉取覆盖本地计时）
    if (!opts.skipRemoteSleepSync && ctx.family) {
      const hasRemoteField = Object.prototype.hasOwnProperty.call(ctx.family, 'activeSleep');
      this.applyRemoteActiveSleep({
        remoteSleep: hasRemoteField ? ctx.family.activeSleep : null,
        hasRemoteField,
        isOfflineSnapshot: Boolean(opts.isOfflineSnapshot),
        loadStartedAt: Number(opts.loadStartedAt) || 0,
        familyUpdatedAt: Number(ctx.family.updatedAt) || 0,
        now
      });
    }

    // 同步云端“生病护理期已痊愈”时间点（多成员共享）
    if (ctx.family && Number(ctx.family.sickDismissedAt) > 0) {
      const localDismiss = this.getSickDismissedAt();
      if (Number(ctx.family.sickDismissedAt) > localDismiss) {
        try {
          wx.setStorageSync(this.getSickDismissedStorageKey(), Number(ctx.family.sickDismissedAt));
        } catch (e) {}
      }
    }

    // 异步解析宝宝头像与特殊事项照片的云存储临时链接
    if (baby.avatar) {
      storage
        .resolveSingleFileUrl(baby.avatar)
        .then((url) => {
          if (url && url !== this.data.heroAvatarUrl) {
            this.setData({ heroAvatarUrl: url });
          }
        })
        .catch(() => {});
    } else if (this.data.heroAvatarUrl) {
      this.setData({ heroAvatarUrl: '' });
    }

    // 计算最近一次睡眠结束时间，用于首页展示「已清醒时长」
    this._babyTotalMonths = ageInfo.totalMonths;
    let lastSleepEndTs = 0;
    list.forEach((r) => {
      if (r.type !== 'sleep') return;
      const p = r.payload || {};
      const endTs =
        Number(p.endTime) ||
        (Number(r.recordTime) || 0) + (Number(p.durationMin) || 0) * 60000;
      if (endTs > 0 && endTs <= now && endTs > lastSleepEndTs) {
        lastSleepEndTs = endTs;
      }
    });
    this._lastSleepEndTs = lastSleepEndTs;

    // 分别取最近一条非空身高和最近一条非空体重，避免单测体重时覆盖身高显示
    const growthRecords = list.filter((r) => r.type === 'growth' && r.payload);
    const latestHRec = growthRecords.find((r) => Number(r.payload.heightCm) > 0);
    const latestWRec = growthRecords.find((r) => Number(r.payload.weightKg) > 0);
    let latestGrowthText = '点击“身高体重”开始追踪';
    const gSegs = [];
    if (latestHRec) gSegs.push(`身高 ${latestHRec.payload.heightCm}cm`);
    if (latestWRec) gSegs.push(`体重 ${latestWRec.payload.weightKg}kg`);
    if (gSegs.length > 0) latestGrowthText = gSegs.join(' · ');

    const recentHealth = list.filter(
      (r) => r.type === 'health' && now - r.recordTime <= 48 * 3600000
    );
    const hasFeverOrMed = recentHealth.some(
      (r) =>
        (r.payload && Number(r.payload.temperature) >= 37.3) ||
        (r.payload && r.payload.medicine)
    );

    let feverAlert = null;
    if (hasFeverOrMed && recentHealth.length > 0) {
      const latestHealth = recentHealth[0];
      const latestTemp = Number(latestHealth.payload && latestHealth.payload.temperature) || 0;
      const tempInfo = classifyTemp(latestTemp);
      const lastMed = recentHealth.find((r) => r.payload && r.payload.medicine);
      let medText = '暂未记录退烧/护理用药';
      let medWarn = false;
      if (lastMed) {
        const rel = formatRelativeDuration(lastMed.recordTime, now);
        const minH = getAntipyreticMinHours(lastMed.payload.medicine);
        medText = `上次用药（${lastMed.payload.medicine}）：${rel.text}`;
        medWarn = minH > 0 && rel.hours < minH;
      }
      feverAlert = {
        tempText: latestTemp > 0 ? `${latestTemp.toFixed(1)}℃` : '无体温',
        tempLabel: tempInfo.label,
        tempColor: tempInfo.color,
        tempBg: tempInfo.bgColor,
        timeText: formatRelativeDuration(latestHealth.recordTime, now).text,
        medText,
        medWarn
      };
    }

    let upcomingPlan = null;
    const pendingPlans = (plans || [])
      .filter((p) => p.status !== 'done')
      .map((p) => ({
        ...p,
        cd: getPlanCountdown(p.dueDate, p.status, now)
      }))
      .sort((a, b) => a.cd.daysDiff - b.cd.daysDiff);

    if (pendingPlans.length > 0 && pendingPlans[0].cd.daysDiff <= 7) {
      const first = pendingPlans[0];
      upcomingPlan = {
        category: first.category,
        icon: first.category === '疫苗' ? '💉' : '🩺',
        title: first.title,
        dueDate: first.dueDate,
        badgeText: first.cd.text,
        badgeClass: first.cd.badgeClass
      };
    }

    const todayRecords = list.filter((r) => isSameDay(r.recordTime, now));
    const todayMilks = todayRecords.filter((r) => r.type === 'milk');
    const todayWaters = todayRecords.filter((r) => r.type === 'water');
    const todayReadings = todayRecords.filter((r) => r.type === 'reading');
    const todayDiets = todayRecords.filter((r) => r.type === 'diet');
    const todaySleeps = list.filter(
      (r) => r.type === 'sleep' && isSameDay((r.payload && r.payload.endTime) || r.recordTime, now)
    );
    const todayPoops = todayRecords.filter((r) => r.type === 'poop');
    const todaySupps = todayRecords.filter((r) => r.type === 'supplement');
    const todayEarlies = todayRecords.filter((r) => r.type === 'early_ed');
    const todayEnglishes = todayRecords.filter((r) => r.type === 'english');
    const todayOutdoors = todayRecords.filter((r) => r.type === 'outdoor');

    const bothMilkCount = todayMilks.filter((r) => r.payload && r.payload.side === '双边').length;
    const singleMilkCount = todayMilks.filter((r) => r.payload && r.payload.side === '单边').length;
    const milkSegs = [];
    if (bothMilkCount > 0) milkSegs.push(`双边${bothMilkCount}`);
    if (singleMilkCount > 0) milkSegs.push(`单边${singleMilkCount}`);
    const bookCount = todayReadings.reduce(
      (sum, r) => sum + (Number(r.payload && r.payload.count) || 1),
      0
    );
    const todayFeedQuick = {
      milkCount: todayMilks.length,
      milkSubText: milkSegs.length > 0 ? milkSegs.join(' · ') : todayMilks.length > 0 ? `共${todayMilks.length}次` : '暂无记录',
      waterCount: todayWaters.length,
      bookCount
    };

    const mapQuick = (arr, labelFn) =>
      arr.map((r) => ({
        _id: r._id,
        timeText: formatTime(r.recordTime),
        role: r.creatorRole || '家人',
        label: labelFn(r.payload || {})
      }));
    this._todayQuickRecs = {
      milk: mapQuick(todayMilks, (p) =>
        p.side
          ? `${p.milkType || '母乳'}·${p.side}`
          : Number(p.amountMl) > 0
            ? `${p.milkType || '配方奶'} ${Number(p.amountMl)}ml`
            : `${p.milkType || '母乳'} 1次`
      ),
      water: mapQuick(todayWaters, (p) =>
        Number(p.amountMl) > 0 ? `${p.waterType || '温开水'} ${Number(p.amountMl)}ml` : `${p.waterType || '温开水'} 1次`
      ),
      reading: mapQuick(todayReadings, (p) => `${p.bookTitle || '绘本共读'}${Number(p.count) > 1 ? ` ×${p.count}` : ''}`),
      outdoor: mapQuick(todayOutdoors, (p) => `${Number(p.durationMin) || 0}分钟`),
      english: mapQuick(todayEnglishes, (p) => `${Number(p.durationMin) || 0}分钟`)
    };

    const englishMin = todayEnglishes.reduce(
      (sum, r) => sum + (Number(r.payload && r.payload.durationMin) || 0),
      0
    );
    const englishGoal = storage.getEnglishDailyGoalMin
      ? storage.getEnglishDailyGoalMin()
      : config.ENGLISH_DAILY_GOAL_MIN;
    const englishPct = Math.min(100, Math.round((englishMin / englishGoal) * 100));

    const outdoorMin = todayOutdoors.reduce(
      (sum, r) => sum + (Number(r.payload && r.payload.durationMin) || 0),
      0
    );
    const outdoorGoal = config.OUTDOOR_DAILY_GOAL_MIN;
    const outdoorPct = Math.min(100, Math.round((outdoorMin / outdoorGoal) * 100));

    const totalSleepMin = todaySleeps.reduce(
      (sum, r) => sum + (Number(r.payload && r.payload.durationMin) || 0),
      0
    );

    const presets = storage.getSupplementPresets();
    const suppNames = presets.slice();
    todaySupps.forEach((r) => {
      const name = r.payload && r.payload.name;
      if (name && !suppNames.includes(name)) {
        suppNames.push(name);
      }
    });

    const supplementChips = suppNames.map((name) => {
      const hits = todaySupps.filter((r) => r.payload && r.payload.name === name);
      const count = hits.length;
      const latest = hits[0];
      const metaText =
        count === 0
          ? ''
          : count === 1
            ? `${latest.creatorRole || '家人'} ${formatTime(latest.recordTime)}`
            : `最近 ${formatTime(latest.recordTime)}`;
      return {
        key: `supp_${name}`,
        name,
        isMedicine: false,
        count,
        checked: count > 0,
        metaText,
        isDefault: name === '维生素AD',
        todayRecords: hits.map((r) => ({
          _id: r._id,
          timeText: formatTime(r.recordTime),
          role: r.creatorRole || '家人',
          hasTemp: false
        }))
      };
    });

    // 关联近48小时发生过的用药情况，支持在补剂区直接展示与打卡
    const recentMedMap = new Map();
    recentHealth.forEach((r) => {
      const p = r.payload || {};
      const medName = p.medicine ? String(p.medicine).trim() : '';
      if (!medName || recentMedMap.has(medName)) return;
      recentMedMap.set(medName, {
        dosage: p.dosage || '',
        remindIntervalHours: Number(p.remindIntervalHours) || 0,
        lastMedTime: Number(r.recordTime) || 0
      });
    });

    recentMedMap.forEach((info, medName) => {
      const todayMedHits = todayRecords.filter(
        (r) => r.type === 'health' && r.payload && String(r.payload.medicine || '').trim() === medName
      );
      const count = todayMedHits.length;
      const latest = todayMedHits[0];
      const metaText =
        count === 0
          ? '近48h用过 · 点此打卡'
          : count === 1
            ? `${latest.creatorRole || '家人'} ${formatTime(latest.recordTime)}`
            : `最近 ${formatTime(latest.recordTime)}`;
      supplementChips.push({
        key: `med_${medName}`,
        name: medName,
        isMedicine: true,
        dosage: info.dosage,
        remindIntervalHours: info.remindIntervalHours,
        lastMedTime: info.lastMedTime,
        count,
        checked: count > 0,
        metaText,
        isDefault: false,
        todayRecords: todayMedHits.map((r) => ({
          _id: r._id,
          timeText: formatTime(r.recordTime),
          role: r.creatorRole || '家人',
          hasTemp: Number(r.payload && r.payload.temperature) > 0
        }))
      });
    });
    const hasRecentMedicine = recentMedMap.size > 0;

    const bathRecords = list.filter((r) => r.type === 'bath');
    const dayLabel = (ts) => {
      if (!ts) return '暂无';
      const a = new Date(ts);
      const b = new Date(now);
      const dayA = new Date(a.getFullYear(), a.getMonth(), a.getDate()).getTime();
      const dayB = new Date(b.getFullYear(), b.getMonth(), b.getDate()).getTime();
      const diff = Math.round((dayB - dayA) / 86400000);
      if (diff <= 0) return '今天';
      if (diff === 1) return '昨天';
      return `${diff}天前`;
    };
    const todayCareRecs = bathRecords.filter((r) => isSameDay(r.recordTime, now));
    const todayCareChips = config.CARE_ITEMS.map((cat) => {
      const hits = todayCareRecs.filter((r) => extractCareItems(r.payload).includes(cat.name));
      const count = hits.length;
      const latest = hits[0];
      const metaText =
        count === 0
          ? ''
          : count === 1
            ? `${latest.creatorRole || '家人'} ${formatTime(latest.recordTime)}`
            : `最近 ${formatTime(latest.recordTime)}`;
      return {
        name: cat.name,
        icon: cat.icon,
        count,
        done: count > 0,
        metaText,
        todayRecords: hits.map((r) => ({
          _id: r._id,
          timeText: formatTime(r.recordTime),
          role: r.creatorRole || '家人',
          isSingle: extractCareItems(r.payload).length === 1
        }))
      };
    });
    const careDoneCount = todayCareChips.filter((c) => c.done).length;
    const careTotalCount = todayCareChips.reduce((sum, c) => sum + c.count, 0);
    const latestBathRec = bathRecords.find((r) => extractCareItems(r.payload).includes('洗澡'));
    const latestNailRec = bathRecords.find((r) => extractCareItems(r.payload).includes('剪指甲'));
    const todayCareSummary =
      careDoneCount > 0 || latestBathRec || latestNailRec
        ? `今日${careDoneCount}/6项（共${careTotalCount}次）· 上次洗澡：${latestBathRec ? dayLabel(latestBathRec.recordTime) : '暂无'} · 剪指甲：${latestNailRec ? dayLabel(latestNailRec.recordTime) : '暂无'}`
        : '点卡片可多次打卡 · 点 − 可撤销';

    const todaySuppRecords = todaySupps.map((r) => ({
      _id: r._id,
      isMedicine: false,
      name: (r.payload && r.payload.name) || '补剂',
      dosage: (r.payload && r.payload.dosage) || '',
      date: formatDate(r.recordTime),
      time: formatTime(r.recordTime),
      timeText: formatTime(r.recordTime),
      role: r.creatorRole || '家人'
    }));
    const todayMedRecs = todayRecords
      .filter((r) => r.type === 'health' && r.payload && r.payload.medicine)
      .map((r) => ({
        _id: r._id,
        isMedicine: true,
        hasTemp: Number(r.payload && r.payload.temperature) > 0,
        name: String(r.payload.medicine).trim(),
        dosage: r.payload.dosage || '',
        date: formatDate(r.recordTime),
        time: formatTime(r.recordTime),
        timeText: formatTime(r.recordTime),
        role: r.creatorRole || '家人'
      }));
    const allTodaySuppAndMedRecords = todaySuppRecords.concat(todayMedRecs);

    const todayCareRecords = todayCareRecs.map((r) => {
      const items = extractCareItems(r.payload);
      return {
        _id: r._id,
        items,
        itemsText: items.length > 0 ? items.join(' · ') : '日常护理',
        waterTemp: (r.payload && r.payload.waterTemp) || '',
        note: (r.payload && r.payload.note) || '',
        date: formatDate(r.recordTime),
        time: formatTime(r.recordTime),
        timeText: formatTime(r.recordTime),
        role: r.creatorRole || '家人'
      };
    });

    const catIconMap = {};
    (config.SPECIAL_CATEGORIES || []).forEach((c) => {
      catIconMap[c.key] = c.icon;
    });
    const allSpecials = list.filter((r) => r.type === 'special');
    const recentSpecials = allSpecials.slice(0, 3).map((r) => {
      const p = r.payload || {};
      const cat = p.category || '其他事项';
      return {
        _id: r._id,
        category: cat,
        icon: catIconMap[cat] || '🌟',
        title: p.title || '特殊事项',
        note: p.note || '',
        photos: Array.isArray(p.photos) ? p.photos.filter(Boolean) : [],
        date: formatDate(r.recordTime),
        time: formatTime(r.recordTime),
        dateLabel: dayLabel(r.recordTime),
        timeText: formatTime(r.recordTime),
        role: r.creatorRole || '家人'
      };
    });

    const medicinePresetItems = storage.getMedicinePresetItems(list);

    const todayReminders = buildTodayReminders(list, plans, todos || [], now, {
      sickDismissedAt: this.getSickDismissedAt(),
      supplementPresets: presets
    });
    // 整理全部待办供「全部待办管理弹窗」查看、勾选、删除与清理已完成
    const todoCatIcon = { shopping: '🛒', vaccine: '💉', care: '🩺', memo: '📝' };
    const mappedTodos = (todos || []).map((t) => ({
      ...t,
      icon: todoCatIcon[t.category] || '📝'
    }));
    const allPendingTodos = mappedTodos
      .filter((t) => !t.done)
      .sort((a, b) => {
        if (Boolean(a.urgent) !== Boolean(b.urgent)) return a.urgent ? -1 : 1;
        return (a.dueDate || '9999-99-99').localeCompare(b.dueDate || '9999-99-99');
      });
    const allDoneTodos = mappedTodos.filter((t) => t.done);

    // 异步解析特殊事项云照片缩略图
    const specialPhotoUrls = [];
    recentSpecials.forEach((s) => {
      (s.photos || []).forEach((u) => {
        if (String(u).startsWith('cloud://')) specialPhotoUrls.push(u);
      });
    });
    if (specialPhotoUrls.length > 0 && storage.resolveTempFileUrls) {
      storage
        .resolveTempFileUrls(specialPhotoUrls)
        .then((urlMap) => {
          const updated = (this.data.recentSpecials || []).map((s) => ({
            ...s,
            displayPhotos: (s.photos || []).map((u) => urlMap[u] || u)
          }));
          this.setData({ recentSpecials: updated });
        })
        .catch(() => {});
    }
    const decoratedSpecials = recentSpecials.map((s) => ({
      ...s,
      displayPhotos: (s.photos || []).slice()
    }));
    this._todayPoopRecords = todayPoops.map((r) => ({
      _id: r._id,
      timeText: formatTime(r.recordTime),
      role: r.creatorRole || '家人',
      summary: (r.payload && r.payload.consistency) || '正常便'
    }));
    const notifiedKeys = getNotifiedKeys();
    const combinedItems = (todayReminders.combinedItems || []).map((item) => ({
      ...item,
      phoneNotified: Boolean(item.noticeKey && notifiedKeys.includes(item.noticeKey))
    }));
    todayReminders.combinedItems = combinedItems;
    this._combinedReminders = combinedItems;
    const visibleReminders = this.data.reminderExpanded
      ? this._combinedReminders
      : this._combinedReminders.slice(0, 3);
    const hiddenReminderCount = Math.max(0, this._combinedReminders.length - 3);

    const hasDueMed = combinedItems.some((item) => item.isDueNow);
    if (hasDueMed && !this._vibratedMedDue && typeof wx.vibrateShort === 'function') {
      this._vibratedMedDue = true;
      wx.vibrateShort({ type: 'medium' });
    }

    this.setData({
      loading: false,
      needsOnboarding: false,
      isOfflineSnapshot: opts.isSWRPreview
        ? false
        : Boolean(
            opts.isOfflineSnapshot != null
              ? opts.isOfflineSnapshot
              : storage.isOfflineSnapshot && storage.isOfflineSnapshot()
          ),
      baby,
      ageText: ageInfo.text,
      currentRole: (ctx.member && ctx.member.role) || '妈妈',
      memberCount: (ctx.members && ctx.members.length) || 1,
      latestGrowthText,
      feverAlert,
      upcomingPlan,
      todayReminders,
      visibleReminders,
      hiddenReminderCount,
      allPendingTodos,
      allDoneTodos,
      totalTodoCount: mappedTodos.length,
      hasRecentMedicine,
      medicinePresetItems,
      supplementChips,
      todaySuppRecords: allTodaySuppAndMedRecords,
      todayCareChips,
      todayCareRecords,
      todayCareSummary,
      recentSpecials: decoratedSpecials,
      specialTotalCount: allSpecials.length,
      todaySummary: {
        mealCount: todayDiets.length,
        sleepText: totalSleepMin > 0 ? formatDurationMin(totalSleepMin) : '暂无',
        poopCount: todayPoops.length,
        outdoorText: outdoorMin > 0 ? formatDurationMin(outdoorMin) : '暂无',
        lastMealText:
          todayDiets.length > 0
            ? `上次进食 ${formatRelativeDuration(todayDiets[0].recordTime, now).text}`
            : '今日暂未记饮食'
      },
      todayLearn: {
        earlyCount: todayEarlies.length,
        englishCount: todayEnglishes.length,
        englishMin,
        englishGoal,
        englishPct
      },
      todayFeedQuick,
      todayOutdoor: {
        totalMin: outdoorMin,
        goalMin: outdoorGoal,
        pct: outdoorPct,
        count: todayOutdoors.length
      }
    });
    this.syncActiveSleepTimer();
  },

  async onTapSupplementChip(e) {
    if (this.data.layoutEditMode === 'section') return;
    if (this._submitting) return;
    const key = e.currentTarget.dataset.key;
    const chip = (this.data.supplementChips || []).find((c) => c.key === key);
    if (!chip) return;
    const nextCount = (chip.count || 0) + 1;

    if (chip.isMedicine) {
      const now = Date.now();
      const minH = getAntipyreticMinHours(chip.name);
      const tooClose = minH > 0 && chip.lastMedTime && now - chip.lastMedTime < minH * 3600000;

      const doSaveMedicine = async () => {
        if (this._submitting) return;
        this._submitting = true;
        const ts = Date.now();
        wx.showLoading({ title: '打卡中...' });
        try {
          const created = await storage.addRecord({
            type: 'health',
            recordTime: ts,
            payload: {
              temperature: null,
              symptoms: [],
              medicine: chip.name,
              dosage: chip.dosage || '',
              remindIntervalHours: chip.remindIntervalHours || 0,
              nextRemindAt:
                chip.remindIntervalHours > 0 ? ts + chip.remindIntervalHours * 3600000 : null,
              note: '首页快捷用药打卡'
            }
          });
          wx.hideLoading();
          this.applyLocalRecordAdded(created);
          this.showUndoSnackbar(`已记用药「${chip.name}」`, created && created._id);
        } catch (err) {
          wx.hideLoading();
          wx.showToast({ title: err.message || '打卡失败', icon: 'none' });
        } finally {
          this._submitting = false;
        }
      };

      if (tooClose) {
        wx.showModal({
          title: `确认再次服用「${chip.name}」？`,
          content: `距离上次退烧药记录不足 ${minH} 小时，请确认已到安全间隔并按医嘱服用。`,
          confirmColor: '#E06E38',
          success: (res) => {
            if (res.confirm) doSaveMedicine();
          }
        });
        return;
      }

      await doSaveMedicine();
      return;
    }

    this._submitting = true;
    wx.showLoading({ title: '打卡中...' });
    try {
      const created = await storage.addRecord({
        type: 'supplement',
        recordTime: Date.now(),
        payload: {
          name: chip.name,
          dosage: '常规1次'
        }
      });
      wx.hideLoading();
      this.applyLocalRecordAdded(created);
      this.showUndoSnackbar(`${chip.name} 已打卡（今日第${nextCount}次）`, created && created._id);
    } catch (err) {
      wx.hideLoading();
      wx.showToast({ title: err.message || '打卡失败', icon: 'none' });
    } finally {
      this._submitting = false;
    }
  },
  onCancelSupplementChip(e) {
    if (this.data.suppEditMode) return;
    const key = e.currentTarget.dataset.key;
    const chip = (this.data.supplementChips || []).find((c) => c.key === key);
    if (!chip) return;
    const todayRecords = chip.todayRecords || [];
    if (todayRecords.length === 0) return;

    const doDeleteRec = async (rec) => {
      try {
        await storage.deleteRecord(rec._id);
        this.applyLocalRecordDeleted(rec._id);
        wx.showToast({ title: `已撤销一次${chip.name}`, icon: 'none' });
      } catch (err) {
        wx.showToast({ title: (err && err.message) || '撤销失败', icon: 'none' });
      }
    };

    if (todayRecords.length === 1) {
      const rec = todayRecords[0];
      wx.showModal({
        title: `撤销今日 ${rec.timeText}「${chip.name}」${chip.isMedicine ? '用药' : '打卡'}？`,
        content: rec.hasTemp ? '注意：该条记录同时包含体温数据，撤销后将一并移除。' : '撤销后将移除该次记录。',
        confirmColor: '#E55B5B',
        success: (res) => {
          if (res.confirm) doDeleteRec(rec);
        }
      });
      return;
    }

    const shownRecs = todayRecords.slice(0, 5);
    const hasExtra = todayRecords.length > 5;
    const itemList = shownRecs.map((r) => `撤销 ${r.timeText}（${r.role}${r.hasTemp ? '·含体温' : ''}）`);
    if (hasExtra) itemList.push('查看全部记录');

    wx.showActionSheet({
      itemList,
      success: (res) => {
        const idx = res.tapIndex;
        if (idx < shownRecs.length) {
          const picked = shownRecs[idx];
          if (picked.hasTemp) {
            wx.showModal({
              title: '该记录同时包含体温数据',
              content: '撤销将同时移除该次体温与用药记录，确认删除吗？',
              confirmColor: '#E55B5B',
              success: (m) => {
                if (m.confirm) doDeleteRec(picked);
              }
            });
          } else {
            doDeleteRec(picked);
          }
        } else if (chip.isMedicine) {
          app.globalData.openPlanTab = 'medicine';
          wx.switchTab({ url: '/pages/plan/plan' });
        } else {
          wx.navigateTo({ url: '/pages/history/history?category=supplement' });
        }
      }
    });
  },

  switchOnboardTab(e) { this.setData({ onboardTab: e.currentTarget.dataset.tab }); },
  onOnboardInput(e) { this.setData({ [`onboardForm.${e.currentTarget.dataset.field}`]: e.detail.value }); },
  onOnboardGender(e) { this.setData({ 'onboardForm.gender': e.currentTarget.dataset.gender }); },
  onOnboardRole(e) { this.setData({ 'onboardForm.role': e.currentTarget.dataset.role }); },
  async submitOnboarding() {
    const f = this.data.onboardForm;
    wx.showLoading({ title: '正在进入工作台...' });
    try {
      if (this.data.onboardTab === 'create') {
        if (!f.name.trim()) {
          wx.hideLoading();
          return wx.showToast({ title: '请填写宝宝小名', icon: 'none' });
        }
        await storage.createFamily({
          baby: {
            name: f.name.trim(),
            gender: f.gender,
            birthDate: f.birthDate,
            allergies: f.allergies.trim()
          },
          role: f.role
        });
      } else {
        const normalizedCode = normalizeInviteCode(f.inviteCode);
        if (!normalizedCode) {
          wx.hideLoading();
          return wx.showToast({ title: '请输入家庭邀请码', icon: 'none' });
        }
        if (!isValidInviteCodeFormat(normalizedCode)) {
          wx.hideLoading();
          return wx.showToast({ title: '邀请码格式有误，请核对后重试', icon: 'none' });
        }
        await storage.joinFamily({ inviteCode: normalizedCode, role: f.role });
        if (app && app.globalData) {
          app.globalData.pendingInviteCode = '';
          app.globalData.autoOpenJoinModal = false;
        }
      }
      wx.hideLoading();
      this.loadWorkbench();
    } catch (err) {
      wx.hideLoading();
      wx.showToast({ title: err.message || '操作失败', icon: 'none' });
    }
  },

  openModal(e) {
    this.dismissUndoSnackbar();
    const type = e.currentTarget.dataset.type;
    const now = Date.now();
    const today = formatDate(now);
    const nowTime = formatTime(now);

    if (type === 'diet') {
      const hour = new Date(now).getHours();
      const autoMeal =
        hour < 9 ? '早餐' : hour < 11 ? '上午加餐' : hour < 14 ? '午餐' : hour < 17 ? '下午加餐' : '晚餐';
      this.setData({
        activeModal: 'diet',
        dishPreviewTags: [],
        fruitUnitHint: config.FRUIT_UNIT_HINTS['苹果'] || config.FRUIT_UNIT_DEFAULT_HINT,
        dietForm: createEmptyDietForm(autoMeal, today, nowTime)
      });
    } else if (type === 'sleep') {
      const startTs = now - 90 * 60000;
      this._sleepTypeManual = false;
      this.setData({
        activeModal: 'sleep',
        sleepForm: {
          sleepType: inferSleepType(startTs, now),
          startDate: formatDate(startTs),
          startTime: formatTime(startTs),
          endDate: today,
          endTime: nowTime,
          durationText: '1小时30分',
          quality: '安稳',
          note: ''
        }
      });
    } else if (type === 'poop') {
      this.setData({
        activeModal: 'poop',
        poopForm: {
          consistency: '成形软便',
          color: '黄褐色',
          amount: '中',
          note: '',
          date: today,
          time: nowTime
        }
      });
    } else if (type === 'health') {
      this.setData({
        activeModal: 'health',
        healthSymptomMap: {},
        healthForm: {
          temperature: '37.2',
          symptoms: [],
          otherSymptom: '',
          medicine: '',
          dosage: '',
          note: '',
          date: today,
          time: nowTime
        }
      });
    } else if (type === 'growth') {
      this.setData({
        activeModal: 'growth',
        growthForm: { heightCm: '', weightKg: '', headCm: '', note: '', date: today }
      });
    } else if (type === 'supplement') {
      this.setData({
        activeModal: 'supplement',
        editingSuppId: '',
        suppForm: { name: '', dosage: '', date: today, time: nowTime }
      });
    } else if (type === 'todo') {
      this.setData({
        activeModal: 'todo',
        todoForm: { category: 'shopping', title: '', dueDate: today, urgent: false, note: '' }
      });
    } else if (type === 'outdoor') {
      this.setData({
        activeModal: 'outdoor',
        outdoorForm: {
          place: '小区公园',
          activity: '',
          durationMin: '60',
          weather: '☀️ 晴天',
          note: '',
          date: today,
          time: nowTime
        }
      });
    } else if (type === 'bath') {
      this.setData({
        activeModal: 'bath',
        editingBathId: '',
        bathItemMap: { 洗澡: true },
        bathForm: {
          items: ['洗澡'],
          waterTemp: '38℃',
          note: '',
          date: today,
          time: nowTime
        }
      });
    } else if (type === 'special') {
      this.setData({
        activeModal: 'special',
        editingSpecialId: '',
        specialForm: {
          category: '成长里程碑',
          title: '',
          note: '',
          date: today,
          time: nowTime,
          photos: []
        }
      });
    }
  },

  closeModal() {
    this.setData({
      activeModal: '',
      editingSuppId: '',
      editingBathId: '',
      editingSpecialId: ''
    });
  },
  noop() {},

  onDietSelectMeal(e) {
    const val = e.currentTarget.dataset.val;
    const updates = { 'dietForm.mealType': val };
    if (val === '水果') {
      const fruitName = this.data.dietForm.fruitName || '苹果';
      if (!this.data.dietForm.fruitName) updates['dietForm.fruitName'] = fruitName;
      if (!this.data.dietForm.fruitAmount) updates['dietForm.fruitAmount'] = '半个';
      if (!this.data.dietForm.fruitReaction) updates['dietForm.fruitReaction'] = '超爱吃';
      updates.fruitUnitHint = config.FRUIT_UNIT_HINTS[fruitName] || config.FRUIT_UNIT_DEFAULT_HINT;
    }
    this.setData(updates);
  },
  onDietFruitSelect(e) {
    const field = e.currentTarget.dataset.field;
    const val = e.currentTarget.dataset.val;
    if (!field) return;
    const updates = { [`dietForm.${field}`]: val };
    if (field === 'fruitName') {
      updates.fruitUnitHint = config.FRUIT_UNIT_HINTS[val] || config.FRUIT_UNIT_DEFAULT_HINT;
    }
    this.setData(updates);
  },
  onDietFruitUnitTap(e) {
    const unit = e.currentTarget.dataset.unit || '';
    if (!unit) return;
    const cur = String(this.data.dietForm.fruitAmount || '').trim();
    const numMatch = cur.match(/^(\d+(?:\.\d+)?|半|1\/\d+)/);
    const matched = numMatch ? numMatch[1] : '';
    const isFraction = matched === '半' || /^1\//.test(matched);
    const prefix = unit === 'g'
      ? (matched && !isFraction ? matched : '50')
      : (matched || '1');
    this.setData({ 'dietForm.fruitAmount': `${prefix}${unit}` });
  },
  reuseLastSameMeal() {
    const mealType = this.data.dietForm.mealType;
    const records = (this._lastWorkbenchData && this._lastWorkbenchData.records) || [];
    const hit = records
      .filter((r) => r.type === 'diet' && r.payload && r.payload.mealType === mealType)
      .sort((a, b) => b.recordTime - a.recordTime)[0];
    if (!hit) {
      return wx.showToast({ title: `暂无历史「${mealType}」记录可复用`, icon: 'none' });
    }
    const p = hit.payload || {};
    const base = createEmptyDietForm(mealType, this.data.dietForm.date, this.data.dietForm.time);
    const nextGroups = { ...base.foodGroups };
    if (p.foodGroups && typeof p.foodGroups === 'object') {
      Object.keys(nextGroups).forEach((k) => {
        if (p.foodGroups[k]) {
          nextGroups[k] = {
            food: p.foodGroups[k].food || '',
            amount: p.foodGroups[k].amount || ''
          };
        }
      });
    }
    this.setData({
      dietForm: {
        ...base,
        dishName: p.dishName || '',
        dishHint: p.dishName || '',
        food: p.food || '',
        foodGroups: nextGroups,
        appetite: p.appetite || '全部(100%)',
        appetiteTouched: false,
        isNewFood: false,
        allergyNote: ''
      },
      dishPreviewTags: p.dishName ? autoSplitDishToMajorGroups(p.dishName).items : []
    });
    wx.showToast({ title: `已复用上次${mealType}搭配`, icon: 'none' });
  },
  onQuickFormDate(e) {
    const { form, offset } = e.currentTarget.dataset;
    if (!form) return;
    const targetDate = formatDate(Date.now() + (Number(offset) || 0) * 86400000);
    this.setData({ [`${form}.date`]: targetDate });
  },
  onDietGroupFoodInput(e) {
    const cat = e.currentTarget.dataset.cat;
    this.setData({ [`dietForm.foodGroups.${cat}.food`]: e.detail.value });
  },
  onDietGroupAmount(e) {
    const cat = e.currentTarget.dataset.cat;
    const val = e.currentTarget.dataset.val;
    const current =
      this.data.dietForm.foodGroups &&
      this.data.dietForm.foodGroups[cat] &&
      this.data.dietForm.foodGroups[cat].amount;
    const nextVal = current === val ? '' : val;
    const nextGroups = {
      ...this.data.dietForm.foodGroups,
      [cat]: {
        ...(this.data.dietForm.foodGroups[cat] || {}),
        amount: nextVal
      }
    };
    const updates = { [`dietForm.foodGroups.${cat}.amount`]: nextVal };
    if (!this.data.dietForm.appetiteTouched) {
      updates['dietForm.appetite'] = deriveOverallAppetite(nextGroups, '全部(100%)');
    }
    this.setData(updates);
  },
  onDietDishInput(e) {
    const val = e.detail.value;
    const parsed = autoSplitDishToMajorGroups(val);
    this.setData({
      'dietForm.dishName': val,
      'dietForm.dishHint': val,
      dishPreviewTags: parsed.items
    });
  },
  onDietAutoClassify() {
    const hint = String(this.data.dietForm.dishName || this.data.dietForm.dishHint || '').trim();
    if (!hint) {
      return wx.showToast({ title: '请先输入菜名，如：番茄虾仁鸡蛋面', icon: 'none' });
    }
    const parsed = autoSplitDishToMajorGroups(hint);
    if (!parsed.items || parsed.items.length === 0) {
      return wx.showToast({ title: '暂未识别出常见食材，可手动填入', icon: 'none' });
    }
    const curGroups = this.data.dietForm.foodGroups || {};
    const updates = { dishPreviewTags: parsed.items };
    config.FOOD_CATEGORIES.forEach((cat) => {
      const autoText = parsed.groupsText[cat.key];
      if (!autoText) return;
      const existing = String((curGroups[cat.key] && curGroups[cat.key].food) || '').trim();
      const merged = existing
        ? Array.from(new Set(`${existing}、${autoText}`.split(/[、,，\s]+/).filter(Boolean))).join('、')
        : autoText;
      updates[`dietForm.foodGroups.${cat.key}.food`] = merged;
    });
    this.setData(updates);
    wx.showToast({ title: `已拆分 ${parsed.items.length} 种纯食材`, icon: 'success' });
  },
  onDietSelectAppetite(e) {
    this.setData({
      'dietForm.appetite': e.currentTarget.dataset.val,
      'dietForm.appetiteTouched': true
    });
  },
  onDietToggleNewFood(e) { this.setData({ 'dietForm.isNewFood': e.detail.value }); },
  onDietInput(e) {
    const field = e.currentTarget.dataset.field;
    const val = e.detail.value;
    const updates = { [`dietForm.${field}`]: val };
    if (field === 'fruitName') {
      updates.fruitUnitHint = config.FRUIT_UNIT_HINTS[String(val || '').trim()] || config.FRUIT_UNIT_DEFAULT_HINT;
    }
    this.setData(updates);
  },
  async submitDiet() {
    const f = this.data.dietForm;
    if (f.mealType === '水果') {
      const fruitName = String(f.fruitName || '').trim();
      if (!fruitName) return wx.showToast({ title: '请填写或选择水果', icon: 'none' });
      wx.showLoading({ title: '保存中...' });
      try {
        await storage.addRecord({
          type: 'fruit',
          recordTime: parseDateTimeInputs(f.date, f.time),
          payload: {
            fruitName,
            amount: f.fruitAmount || '一份',
            reaction: f.fruitReaction || '超爱吃',
            note: String(f.allergyNote || '').trim()
          }
        });
        wx.hideLoading();
        this.setData({ activeModal: '' });
        wx.showToast({ title: `已记入「喂养-水果」：${fruitName}`, icon: 'none', duration: 2200 });
        this.loadWorkbench();
      } catch (err) {
        wx.hideLoading();
        wx.showToast({ title: err.message || '保存失败', icon: 'none' });
      }
      return;
    }

    const built = buildDietPayload(f);
    if (!built.ok) return wx.showToast({ title: built.error, icon: 'none' });
    wx.showLoading({ title: '保存中...' });
    try {
      await storage.addRecord({
        type: 'diet',
        recordTime: parseDateTimeInputs(f.date, f.time),
        payload: built.payload
      });
      wx.hideLoading();
      this.setData({ activeModal: '' });
      wx.showToast({ title: '已记录饮食', icon: 'success' });
      this.loadWorkbench();
    } catch (err) {
      wx.hideLoading();
      wx.showToast({ title: err.message || '保存失败', icon: 'none' });
    }
  },

  onSleepType(e) {
    this._sleepTypeManual = true;
    this.setData({ 'sleepForm.sleepType': e.currentTarget.dataset.val });
  },
  onSleepQuality(e) { this.setData({ 'sleepForm.quality': e.currentTarget.dataset.val }); },
  onSleepInput(e) {
    const field = e.currentTarget.dataset.field;
    this.setData({ [`sleepForm.${field}`]: e.detail.value }, () => {
      this.refreshSleepDuration(
        field === 'startDate' || field === 'startTime' || field === 'endDate' || field === 'endTime'
      );
    });
  },
  onSleepQuickMinutes(e) {
    const mins = Number(e.currentTarget.dataset.mins);
    const f = this.data.sleepForm;
    const endTs = parseDateTimeInputs(f.endDate, f.endTime);
    const startTs = endTs - mins * 60000;
    const nextType = !this._sleepTypeManual
      ? inferSleepType(startTs, endTs)
      : mins >= 360
        ? '夜觉'
        : f.sleepType;
    this.setData({
      'sleepForm.startDate': formatDate(startTs),
      'sleepForm.startTime': formatTime(startTs),
      'sleepForm.sleepType': nextType,
      'sleepForm.durationText': formatDurationMin(mins)
    });
  },
  refreshSleepDuration(autoSyncType) {
    const f = this.data.sleepForm;
    const startTs = parseDateTimeInputs(f.startDate, f.startTime);
    const endTs = parseDateTimeInputs(f.endDate, f.endTime);
    const mins = Math.max(0, Math.round((endTs - startTs) / 60000));
    const patch = {
      'sleepForm.durationText': mins > 0 ? formatDurationMin(mins) : '结束时间需晚于开始时间'
    };
    if (autoSyncType && !this._sleepTypeManual && mins > 0) {
      patch['sleepForm.sleepType'] = inferSleepType(startTs, endTs);
    }
    this.setData(patch);
  },
  async submitSleep() {
    if (this._submitting) return;
    const f = this.data.sleepForm;
    const startTs = parseDateTimeInputs(f.startDate, f.startTime);
    const endTs = parseDateTimeInputs(f.endDate, f.endTime);
    const mins = Math.round((endTs - startTs) / 60000);
    if (mins <= 0) {
      return wx.showToast({ title: '醒来时间要晚于入睡时间', icon: 'none' });
    }
    if (mins > 1440) {
      return wx.showToast({ title: '单次睡眠不能超过 24 小时，请检查日期', icon: 'none' });
    }
    this._submitting = true;
    wx.showLoading({ title: '保存中...' });
    try {
      await storage.addRecord({
        type: 'sleep',
        recordTime: startTs,
        payload: {
          sleepType: f.sleepType,
          startTime: startTs,
          endTime: endTs,
          durationMin: mins,
          quality: f.quality,
          note: f.note.trim()
        }
      });
      wx.hideLoading();
      this.setData({ activeModal: '' });
      wx.showToast({ title: '已记录睡眠', icon: 'success' });
      this.loadWorkbench();
    } catch (err) {
      wx.hideLoading();
      wx.showToast({ title: err.message || '保存失败', icon: 'none' });
    } finally {
      this._submitting = false;
    }
  },

  onPoopSelect(e) {
    const { field, val } = e.currentTarget.dataset;
    this.setData({ [`poopForm.${field}`]: val });
  },
  onPoopInput(e) { this.setData({ [`poopForm.${e.currentTarget.dataset.field}`]: e.detail.value }); },
  async submitPoop() {
    const f = this.data.poopForm;
    wx.showLoading({ title: '保存中...' });
    try {
      await storage.addRecord({
        type: 'poop',
        recordTime: parseDateTimeInputs(f.date, f.time),
        payload: {
          consistency: f.consistency,
          color: f.color,
          amount: f.amount,
          note: f.note.trim()
        }
      });
      wx.hideLoading();
      this.setData({ activeModal: '' });
      wx.showToast({ title: '已记录排便', icon: 'success' });
      this.loadWorkbench();
    } catch (err) {
      wx.hideLoading();
      wx.showToast({ title: err.message || '保存失败', icon: 'none' });
    }
  },

  onHealthInput(e) { this.setData({ [`healthForm.${e.currentTarget.dataset.field}`]: e.detail.value }); },
  onQuickTemp(e) { this.setData({ 'healthForm.temperature': e.currentTarget.dataset.val }); },
  onToggleSymptom(e) {
    const tag = e.currentTarget.dataset.val;
    const cur = (this.data.healthForm.symptoms || []).slice();
    const idx = cur.indexOf(tag);
    let removedOther = false;
    if (idx >= 0) {
      cur.splice(idx, 1);
      if (tag === '其他') removedOther = true;
    } else {
      cur.push(tag);
    }
    const map = {};
    cur.forEach((s) => { map[s] = true; });
    const updates = { 'healthForm.symptoms': cur, healthSymptomMap: map };
    if (removedOther) {
      updates['healthForm.otherSymptom'] = '';
    }
    this.setData(updates);
  },
  onSelectMedicine(e) {
    const med = e.currentTarget.dataset.val;
    this.setData({ 'healthForm.medicine': this.data.healthForm.medicine === med ? '' : med });
  },
  onDeleteCustomMedicine(e) {
    const name = e.currentTarget.dataset.val;
    if (!name) return;
    wx.showModal({
      title: `删除药名「${name}」？`,
      content: '将从药名快选列表中移除，不影响历史用药记录。',
      confirmColor: '#E55B5B',
      success: (res) => {
        if (res.confirm) {
          storage.removeCustomMedicinePreset(name);
          const updates = { medicinePresetItems: storage.getMedicinePresetItems() };
          if (this.data.healthForm.medicine === name) {
            updates['healthForm.medicine'] = '';
          }
          this.setData(updates);
          wx.showToast({ title: `已移除「${name}」`, icon: 'none' });
        }
      }
    });
  },
  onResetMedicinePresets() {
    storage.resetMedicinePresets();
    this.setData({ medicinePresetItems: storage.getMedicinePresetItems() });
    wx.showToast({ title: '已恢复默认药名', icon: 'success' });
  },
  async submitHealth() {
    const f = this.data.healthForm;
    const tempVal = Number(f.temperature);
    if (f.temperature && (isNaN(tempVal) || tempVal < 34 || tempVal > 43)) {
      return wx.showToast({ title: '请填写 34~43℃ 之间的有效体温', icon: 'none' });
    }
    const rawSyms = Array.isArray(f.symptoms) ? f.symptoms : [];
    const hasOther = rawSyms.includes('其他');
    const customSyms = hasOther
      ? String(f.otherSymptom || '')
          .split(/[、,，;；]+/)
          .map((s) => s.trim())
          .filter(Boolean)
      : [];
    if (hasOther && customSyms.length === 0) {
      return wx.showToast({ title: '已选择“其他”症状，请手动填写具体症状', icon: 'none' });
    }
    const finalSymptoms = Array.from(
      new Set(rawSyms.filter((s) => s && s !== '其他').concat(customSyms))
    );
    if (!f.temperature && finalSymptoms.length === 0 && !f.medicine && !f.note.trim()) {
      return wx.showToast({ title: '请至少填写体温、症状或用药之一', icon: 'none' });
    }
    const cleanMed = (f.medicine || '').trim();
    if (cleanMed) {
      storage.addCustomMedicinePreset(cleanMed);
    }
    wx.showLoading({ title: '保存中...' });
    try {
      await storage.addRecord({
        type: 'health',
        recordTime: parseDateTimeInputs(f.date, f.time),
        payload: {
          temperature: f.temperature ? Number(tempVal.toFixed(1)) : null,
          symptoms: finalSymptoms,
          medicine: cleanMed,
          dosage: f.dosage.trim(),
          note: f.note.trim()
        }
      });
      wx.hideLoading();
      this.setData({ activeModal: '' });
      wx.showToast({ title: '已记录健康状态', icon: 'success' });
      this.loadWorkbench();
    } catch (err) {
      wx.hideLoading();
      wx.showToast({ title: err.message || '保存失败', icon: 'none' });
    }
  },

  onGrowthInput(e) { this.setData({ [`growthForm.${e.currentTarget.dataset.field}`]: e.detail.value }); },
  async submitGrowth() {
    const f = this.data.growthForm;
    const hRaw = String(f.heightCm || '').trim();
    const wRaw = String(f.weightKg || '').trim();
    const hdRaw = String(f.headCm || '').trim();
    const h = hRaw !== '' ? Number(hRaw) : 0;
    const w = wRaw !== '' ? Number(wRaw) : 0;
    const hd = hdRaw !== '' ? Number(hdRaw) : 0;
    if ((hRaw !== '' && (!Number.isFinite(h) || h < 30 || h > 160)) ||
        (wRaw !== '' && (!Number.isFinite(w) || w < 1 || w > 60)) ||
        (hdRaw !== '' && (!Number.isFinite(hd) || hd < 20 || hd > 70))) {
      return wx.showToast({ title: '请输入合理的身高/体重/头围数值', icon: 'none' });
    }
    if (!(h > 0) && !(w > 0) && !(hd > 0)) {
      return wx.showToast({ title: '请至少填写一项有效测量值', icon: 'none' });
    }
    wx.showLoading({ title: '保存中...' });
    try {
      const now = Date.now();
      const timeStr = f.date === formatDate(now) ? formatTime(now) : '10:00';
      await storage.addRecord({
        type: 'growth',
        recordTime: parseDateTimeInputs(f.date, timeStr),
        payload: {
          heightCm: h > 0 ? Number(h.toFixed(1)) : null,
          weightKg: w > 0 ? Number(w.toFixed(2)) : null,
          headCm: hd > 0 ? Number(hd.toFixed(1)) : null,
          note: f.note.trim()
        }
      });
      wx.hideLoading();
      this.setData({ activeModal: '' });
      wx.showToast({ title: '已记录成长指标', icon: 'success' });
      this.loadWorkbench();
    } catch (err) {
      wx.hideLoading();
      wx.showToast({ title: err.message || '保存失败', icon: 'none' });
    }
  },

  onSuppInput(e) { this.setData({ [`suppForm.${e.currentTarget.dataset.field}`]: e.detail.value }); },
  toggleSuppEditMode() {
    this.setData({ suppEditMode: !this.data.suppEditMode });
  },
  onDeleteSupplementPreset(e) {
    const name = e.currentTarget.dataset.name;
    if (!name) return;
    wx.showModal({
      title: `删除常驻补剂「${name}」？`,
      content: '将从今日一键打卡列表中移除，已保存的历史打卡记录仍会保留。',
      confirmColor: '#E55B5B',
      success: (res) => {
        if (res.confirm) {
          storage.removeSupplementPreset(name);
          wx.showToast({ title: `已移除「${name}」`, icon: 'none' });
          this.loadWorkbench();
        }
      }
    });
  },
  async submitCustomSupp() {
    const f = this.data.suppForm;
    const name = (f.name || '').trim();
    if (!name) return wx.showToast({ title: '请填写补剂名称', icon: 'none' });
    const isEdit = Boolean(this.data.editingSuppId);
    wx.showLoading({ title: isEdit ? '保存中...' : '添加并打卡...' });
    try {
      const recordTime =
        f.date && f.time ? parseDateTimeInputs(f.date, f.time) : Date.now();
      if (isEdit) {
        await storage.updateRecord({
          id: this.data.editingSuppId,
          recordTime,
          payload: {
            name,
            dosage: (f.dosage || '').trim() || '常规1次'
          }
        });
      } else {
        storage.addSupplementPreset(name);
        await storage.addRecord({
          type: 'supplement',
          recordTime,
          payload: {
            name,
            dosage: (f.dosage || '').trim() || '常规1次'
          }
        });
      }
      wx.hideLoading();
      this.setData({ activeModal: '', editingSuppId: '', suppEditMode: false });
      wx.showToast({ title: isEdit ? '已更新补剂记录' : '已设为常驻补剂并打卡', icon: 'success' });
      this.loadWorkbench();
    } catch (err) {
      wx.hideLoading();
      wx.showToast({ title: err.message || '操作失败', icon: 'none' });
    }
  },
  openSuppDetailModal() {
    this.setData({ activeModal: 'supp_detail' });
  },
  openBathDetailModal() {
    this.setData({ activeModal: 'bath_detail' });
  },
  openEditSuppRecord(e) {
    const id = e.currentTarget.dataset.id;
    const rec = (this.data.todaySuppRecords || []).find((r) => r._id === id);
    if (!rec) return;
    if (rec.isMedicine) {
      this.setData({ activeModal: '' });
      app.globalData.openPlanTab = 'medicine';
      app.globalData.pendingEditRecordId = rec._id;
      wx.switchTab({ url: '/pages/plan/plan' });
      return;
    }
    this.setData({
      activeModal: 'supplement',
      editingSuppId: rec._id,
      suppForm: {
        name: rec.name || '',
        dosage: rec.dosage || '',
        date: rec.date || formatDate(Date.now()),
        time: rec.time || formatTime(Date.now())
      }
    });
  },
  deleteSuppRecord(e) {
    const id = e.currentTarget.dataset.id;
    if (!id) return;
    const rec = (this.data.todaySuppRecords || []).find((r) => r._id === id);
    const hasTemp = Boolean(rec && rec.hasTemp);
    wx.showModal({
      title: '删除这条补剂/用药记录？',
      content: hasTemp
        ? '注意：该记录同时包含体温数据，删除后将一并移除，确定吗？'
        : '删除后全家成员都将同步移除。',
      confirmColor: '#E55B5B',
      success: async (res) => {
        if (res.confirm) {
          try {
            await storage.deleteRecord(id);
            wx.showToast({ title: '已删除', icon: 'success' });
            this.loadWorkbench();
          } catch (err) {
            wx.showToast({ title: (err && err.message) || '删除失败', icon: 'none' });
          }
        }
      }
    });
  },
  openEditBathRecord(e) {
    const id = e.currentTarget.dataset.id;
    const rec = (this.data.todayCareRecords || []).find((r) => r._id === id);
    if (!rec) return;
    const items = Array.isArray(rec.items) ? rec.items.slice() : [];
    const map = {};
    items.forEach((n) => { map[n] = true; });
    this.setData({
      activeModal: 'bath',
      editingBathId: rec._id,
      bathItemMap: map,
      bathForm: {
        items,
        waterTemp: rec.waterTemp || '',
        note: rec.note || '',
        date: rec.date || formatDate(Date.now()),
        time: rec.time || formatTime(Date.now())
      }
    });
  },
  deleteBathRecord(e) {
    const id = e.currentTarget.dataset.id;
    if (!id) return;
    wx.showModal({
      title: '删除这条护理记录？',
      content: '删除后全家成员都将同步移除。',
      confirmColor: '#E55B5B',
      success: async (res) => {
        if (res.confirm) {
          await storage.deleteRecord(id);
          wx.showToast({ title: '已删除', icon: 'success' });
          this.loadWorkbench();
        }
      }
    });
  },
  goHistorySupplement() {
    this.setData({ activeModal: '' });
    wx.navigateTo({ url: '/pages/history/history?category=supplement' });
  },
  goHistorySpecial() {
    this.setData({ activeModal: '' });
    wx.navigateTo({ url: '/pages/history/history?category=special' });
  },
  openEditSpecialRecord(e) {
    const id = e.currentTarget.dataset.id;
    const rec = (this.data.recentSpecials || []).find((r) => r._id === id);
    if (!rec) return;
    this.setData({
      activeModal: 'special',
      editingSpecialId: rec._id,
      specialForm: {
        category: rec.category || '成长里程碑',
        title: rec.title || '',
        note: rec.note || '',
        date: rec.date || formatDate(Date.now()),
        time: rec.time || formatTime(Date.now()),
        photos: Array.isArray(rec.photos) ? rec.photos.slice() : []
      }
    });
  },
  onSpecialSelectCat(e) {
    this.setData({ 'specialForm.category': e.currentTarget.dataset.val });
  },
  onSpecialInput(e) {
    this.setData({ [`specialForm.${e.currentTarget.dataset.field}`]: e.detail.value });
  },
  onChooseSpecialPhotos() {
    const current = (this.data.specialForm.photos || []).slice();
    const remain = Math.max(0, 3 - current.length);
    if (remain <= 0) return wx.showToast({ title: '最多上传3张照片', icon: 'none' });
    const handlePicked = async (paths) => {
      if (!paths || paths.length === 0) return;
      wx.showLoading({ title: '保存照片中...' });
      const uploaded = [];
      try {
        for (const p of paths) {
          const savedPath = await storage.uploadImage(p, 'special_photos');
          if (savedPath) uploaded.push(savedPath);
        }
        this.setData({ 'specialForm.photos': current.concat(uploaded).slice(0, 3) });
      } catch (err) {
        wx.showToast({ title: '照片保存失败', icon: 'none' });
      } finally {
        wx.hideLoading();
      }
    };
    if (typeof wx.chooseMedia === 'function') {
      wx.chooseMedia({
        count: remain,
        mediaType: ['image'],
        sourceType: ['album', 'camera'],
        sizeType: ['compressed'],
        success: (res) => handlePicked((res.tempFiles || []).map((f) => f.tempFilePath).filter(Boolean))
      });
    } else if (typeof wx.chooseImage === 'function') {
      wx.chooseImage({
        count: remain,
        sizeType: ['compressed'],
        sourceType: ['album', 'camera'],
        success: (res) => handlePicked(res.tempFilePaths || [])
      });
    }
  },
  onRemoveSpecialPhoto(e) {
    const idx = Number(e.currentTarget.dataset.idx);
    const list = (this.data.specialForm.photos || []).slice();
    if (idx >= 0 && idx < list.length) {
      list.splice(idx, 1);
      this.setData({ 'specialForm.photos': list });
    }
  },
  async onPreviewSpecialPhotos(e) {
    const { id, current } = e.currentTarget.dataset;
    let urls = [];
    if (id) {
      const rec = (this.data.recentSpecials || []).find((r) => r._id === id);
      urls = (rec && (rec.displayPhotos || rec.photos)) || [];
    } else {
      urls = (this.data.specialForm && this.data.specialForm.photos) || [];
    }
    if (!urls.length) return;
    let resolvedUrls = urls.slice();
    if (storage.resolveTempFileUrls) {
      try {
        const map = await storage.resolveTempFileUrls(urls);
        resolvedUrls = urls.map((u) => map[u] || u);
      } catch (err) {}
    }
    const curUrl = current && resolvedUrls.includes(current) ? current : resolvedUrls[0];
    wx.previewImage({ current: curUrl, urls: resolvedUrls });
  },
  async submitSpecial() {
    const f = this.data.specialForm;
    const title = (f.title || '').trim();
    if (!title) return wx.showToast({ title: '请填写特殊事项标题', icon: 'none' });
    const isEdit = Boolean(this.data.editingSpecialId);
    const recordTime = parseDateTimeInputs(f.date, f.time);
    const payload = {
      category: f.category || '成长里程碑',
      title,
      note: (f.note || '').trim(),
      photos: Array.isArray(f.photos) ? f.photos.slice(0, 3) : []
    };
    wx.showLoading({ title: '保存中...' });
    try {
      if (isEdit) {
        await storage.updateRecord({ id: this.data.editingSpecialId, recordTime, payload });
      } else {
        await storage.addRecord({ type: 'special', recordTime, payload });
      }
      wx.hideLoading();
      this.setData({ activeModal: '', editingSpecialId: '' });
      wx.showToast({ title: isEdit ? '已更新特殊事项' : '已记录特殊事项', icon: 'success' });
      this.loadWorkbench();
    } catch (err) {
      wx.hideLoading();
      wx.showToast({ title: err.message || '保存失败', icon: 'none' });
    }
  },
  deleteSpecialRecord(e) {
    const id = e.currentTarget.dataset.id;
    if (!id) return;
    wx.showModal({
      title: '删除这条特殊事项？',
      content: '删除后全家成员都将同步移除。',
      confirmColor: '#E55B5B',
      success: async (res) => {
        if (res.confirm) {
          await storage.deleteRecord(id);
          wx.showToast({ title: '已删除', icon: 'success' });
          this.loadWorkbench();
        }
      }
    });
  },
  toggleReminderExpand() {
    const next = !this.data.reminderExpanded;
    const all =
      this._combinedReminders ||
      (this.data.todayReminders && this.data.todayReminders.combinedItems) ||
      [];
    this.setData({
      reminderExpanded: next,
      visibleReminders: next ? all : all.slice(0, 3)
    });
  },
  stopActiveSleepTimers() {
    if (this._sleepTimer) {
      clearInterval(this._sleepTimer);
      this._sleepTimer = null;
    }
    if (this._activeSleepPollTimer) {
      clearInterval(this._activeSleepPollTimer);
      this._activeSleepPollTimer = null;
    }
    if (this._activeSleepRetryTimer) {
      clearTimeout(this._activeSleepRetryTimer);
      this._activeSleepRetryTimer = null;
    }
  },
  startActiveSleepPoll() {
    if (this._activeSleepPollTimer) {
      clearInterval(this._activeSleepPollTimer);
      this._activeSleepPollTimer = null;
    }
    if (!storage.isCloudMode()) return;
    this._activeSleepPollTimer = setInterval(() => {
      if (!this._isPageVisible || this.data.needsOnboarding) return;
      const cur = this.readActiveSleep();
      if (cur && !cur.cloudSynced && !this._cloudActiveSleepUnsupported) {
        this.pushActiveSleepToCloud(cur);
        return;
      }
      this.syncRemoteActiveSleep();
    }, 25000);
  },
  applyRemoteActiveSleep({
    remoteSleep,
    hasRemoteField,
    isOfflineSnapshot,
    loadStartedAt,
    familyUpdatedAt,
    now
  }) {
    const nowTs = Number(now) || Date.now();
    const localSleep = this.readActiveSleep();
    const clearedAt = Number(this._sleepClearedLocallyAt) || 0;
    const clearedStart = Number(this._sleepClearedStartTime) || 0;
    const decision = reconcileActiveSleepState({
      localSleep,
      remoteSleep,
      hasRemoteField,
      isOfflineSnapshot: Boolean(isOfflineSnapshot),
      loadStartedAt: Number(loadStartedAt) || 0,
      familyUpdatedAt: Number(familyUpdatedAt) || 0,
      clearedLocallyAt: clearedAt,
      clearedStartTime: clearedStart,
      now: nowTs
    });

    // 非离线拉取且拉取晚于本地清除，若云端已确认无进行中睡眠，重置本地防复活标记
    if (
      !isOfflineSnapshot &&
      hasRemoteField &&
      (!remoteSleep || !Number(remoteSleep.startTime)) &&
      clearedAt > 0 &&
      (!loadStartedAt || loadStartedAt >= clearedAt)
    ) {
      this._sleepClearedLocallyAt = 0;
      this._sleepClearedStartTime = 0;
    }

    if (decision.action === 'use_remote' && decision.nextSleep) {
      this._sleepClearedLocallyAt = 0;
      this._sleepClearedStartTime = 0;
      this.saveActiveSleep(decision.nextSleep);
      return true;
    }
    if (decision.action === 'clear_local') {
      try {
        if (typeof wx !== 'undefined' && wx.removeStorageSync) {
          wx.removeStorageSync(ACTIVE_SLEEP_KEY);
        }
      } catch (err) {}
      return true;
    }
    if (
      decision.action === 'keep_local' &&
      decision.shouldRetryPush &&
      decision.nextSleep &&
      !this._cloudActiveSleepUnsupported
    ) {
      this.pushActiveSleepToCloud(decision.nextSleep);
    }
    return false;
  },
  async syncRemoteActiveSleep() {
    if (!storage.isCloudMode() || !storage.getActiveSleep || this.data.needsOnboarding) return;
    const now = Date.now();
    if (this._activeSleepSyncInFlight && now - this._activeSleepSyncInFlight < 4000) return;
    this._activeSleepSyncInFlight = now;
    const loadStartedAt = now;
    try {
      const res = await storage.getActiveSleep();
      this._activeSleepSyncInFlight = 0;
      if (!res || !res.hasRemoteField) return;
      if (res.familyId && this._familyId && res.familyId !== this._familyId) return;
      const changed = this.applyRemoteActiveSleep({
        remoteSleep: res.activeSleep,
        hasRemoteField: res.hasRemoteField,
        isOfflineSnapshot: Boolean(res.fromSnapshot),
        loadStartedAt,
        familyUpdatedAt: Number(res.familyUpdatedAt) || 0,
        now: Date.now()
      });
      if (changed) {
        this.syncActiveSleepTimer();
      }
    } catch (err) {
      this._activeSleepSyncInFlight = 0;
    }
  },
  readActiveSleep() {
    try {
      if (typeof wx !== 'undefined' && wx.getStorageSync) {
        const raw = wx.getStorageSync(ACTIVE_SLEEP_KEY);
        if (raw && raw.startTime) {
          if (this._familyId && raw.familyId && raw.familyId !== this._familyId) {
            return null;
          }
          return raw;
        }
      }
    } catch (err) {}
    return null;
  },
  saveActiveSleep(obj) {
    try {
      if (typeof wx !== 'undefined' && wx.setStorageSync) {
        const next =
          obj && this._familyId && !obj.familyId
            ? { ...obj, familyId: this._familyId }
            : obj;
        wx.setStorageSync(ACTIVE_SLEEP_KEY, next);
      }
    } catch (err) {}
  },
  scheduleActiveSleepRetry(attempt) {
    if (!this._isPageVisible || this._cloudActiveSleepUnsupported) return;
    if (this._activeSleepRetryTimer) {
      clearTimeout(this._activeSleepRetryTimer);
      this._activeSleepRetryTimer = null;
    }
    const delays = [3000, 8000, 15000];
    const idx = Math.max(0, Number(attempt) || 0);
    if (idx >= delays.length) return;
    this._activeSleepRetryTimer = setTimeout(() => {
      this._activeSleepRetryTimer = null;
      if (!this._isPageVisible) return;
      const cur = this.readActiveSleep();
      if (cur && !cur.cloudSynced && !this._cloudActiveSleepUnsupported) {
        this.pushActiveSleepToCloud(cur, idx + 1);
      }
    }, delays[idx]);
  },
  pushActiveSleepToCloud(payload, retryAttempt) {
    if (!payload || !Number(payload.startTime)) return;
    const now = Date.now();
    if (this._activeSleepPushInFlight && now - this._activeSleepPushInFlight < 8000) {
      this._pendingActiveSleepPush = true;
      return;
    }
    this._activeSleepPushInFlight = now;
    this._pendingActiveSleepPush = false;
    const targetStart = Number(payload.startTime);
    const targetRole = String(payload.creatorRole || this.data.currentRole || '家人').trim() || '家人';
    storage
      .setActiveSleep({ startTime: targetStart, creatorRole: targetRole })
      .then((res) => {
        this._activeSleepPushInFlight = 0;
        if (res && res.synced === false) {
          this._cloudActiveSleepUnsupported = true;
          this.syncActiveSleepTimer();
          return;
        }
        this._cloudActiveSleepUnsupported = false;
        const cur = this.readActiveSleep();
        if (cur && Number(cur.startTime) === targetStart) {
          const remoteUpdatedAt = Number(res && res.activeSleep && res.activeSleep.updatedAt) || 0;
          this.saveActiveSleep({
            ...cur,
            cloudSynced: true,
            syncedAt: Date.now(),
            remoteUpdatedAt
          });
          this.syncActiveSleepTimer();
        } else if (cur && Number(cur.startTime) > 0 && !cur.cloudSynced) {
          this.pushActiveSleepToCloud(cur, 0);
          return;
        }
        if (this._pendingActiveSleepPush) {
          this._pendingActiveSleepPush = false;
          const latest = this.readActiveSleep();
          if (latest && !latest.cloudSynced) {
            this.pushActiveSleepToCloud(latest, 0);
          }
        }
      })
      .catch(() => {
        this._activeSleepPushInFlight = 0;
        this.syncActiveSleepTimer();
        this.scheduleActiveSleepRetry(retryAttempt || 0);
      });
  },
  clearActiveSleep(skipCloudSync) {
    const prev = this.readActiveSleep();
    if (this._activeSleepRetryTimer) {
      clearTimeout(this._activeSleepRetryTimer);
      this._activeSleepRetryTimer = null;
    }
    this._pendingActiveSleepPush = false;
    try {
      if (typeof wx !== 'undefined' && wx.removeStorageSync) {
        wx.removeStorageSync(ACTIVE_SLEEP_KEY);
      }
    } catch (err) {}
    if (!skipCloudSync) {
      const clearTs = Date.now();
      this._sleepClearedLocallyAt = clearTs;
      this._sleepClearedStartTime = Number(prev && prev.startTime) || 0;
      storage
        .setActiveSleep(null)
        .then((res) => {
          if (res && res.synced && this._sleepClearedLocallyAt === clearTs) {
            this._sleepClearedLocallyAt = 0;
            this._sleepClearedStartTime = 0;
          }
        })
        .catch(() => {});
    }
    this.syncActiveSleepTimer();
  },
  computeWakeWindow(nowTs) {
    const endTs = Number(this._lastSleepEndTs) || 0;
    const now = nowTs || Date.now();
    if (!endTs || now < endTs || now - endTs > 18 * 3600000) {
      return { text: '', isLong: false };
    }
    const awakeMin = Math.floor((now - endTs) / 60000);
    const months = Number(this._babyTotalMonths) || 12;
    const warnMin = months < 6 ? 150 : months < 12 ? 240 : months < 24 ? 330 : 420;
    return {
      text: awakeMin < 1 ? '刚刚醒来' : `已清醒 ${formatDurationMin(awakeMin)}`,
      isLong: awakeMin >= warnMin
    };
  },
  syncActiveSleepTimer() {
    if (this._sleepTimer) {
      clearInterval(this._sleepTimer);
      this._sleepTimer = null;
    }
    const update = () => {
      const now = Date.now();
      const cur = this.readActiveSleep();
      if (!cur || !cur.startTime) {
        const nextWake = this.computeWakeWindow(now);
        const updates = {};
        if (this.data.activeSleep && this.data.activeSleep.running) {
          updates.activeSleep = {
            running: false,
            startTime: 0,
            startTimeText: '',
            elapsedText: '',
            creatorRole: '',
            syncPending: false,
            syncUnsupported: false
          };
        }
        const prevWake = this.data.wakeWindow || {};
        if (prevWake.text !== nextWake.text || prevWake.isLong !== nextWake.isLong) {
          updates.wakeWindow = nextWake;
        }
        if (Object.keys(updates).length > 0) {
          this.setData(updates);
        }
        return;
      }
      const elapsedMin = Math.max(0, Math.floor((now - cur.startTime) / 60000));
      const isCloud = storage.isCloudMode();
      const syncUnsupported = Boolean(isCloud && this._cloudActiveSleepUnsupported);
      const syncPending = Boolean(isCloud && !cur.cloudSynced && !syncUnsupported);
      const nextActive = {
        running: true,
        startTime: cur.startTime,
        startTimeText: formatTime(cur.startTime),
        elapsedText: elapsedMin < 1 ? '刚入睡' : `已睡 ${formatDurationMin(elapsedMin)}`,
        creatorRole: String(cur.creatorRole || '').trim(),
        syncPending,
        syncUnsupported
      };
      const prevActive = this.data.activeSleep || {};
      const prevWake = this.data.wakeWindow || {};
      const activeChanged =
        !prevActive.running ||
        prevActive.startTime !== nextActive.startTime ||
        prevActive.startTimeText !== nextActive.startTimeText ||
        prevActive.elapsedText !== nextActive.elapsedText ||
        prevActive.creatorRole !== nextActive.creatorRole ||
        Boolean(prevActive.syncPending) !== nextActive.syncPending ||
        Boolean(prevActive.syncUnsupported) !== nextActive.syncUnsupported;
      const wakeChanged = Boolean(prevWake.text) || Boolean(prevWake.isLong);
      if (activeChanged || wakeChanged) {
        const updates = {};
        if (activeChanged) updates.activeSleep = nextActive;
        if (wakeChanged) updates.wakeWindow = { text: '', isLong: false };
        this.setData(updates);
      }
    };
    update();
    if (this.readActiveSleep() || this._lastSleepEndTs) {
      this._sleepTimer = setInterval(update, 30000);
    }
  },
  async onToggleSleepTimer() {
    if (this.data.layoutEditMode === 'section') return;
    const cur = this.readActiveSleep();
    const now = Date.now();
    if (!cur || !cur.startTime) {
      const payload = {
        startTime: now,
        creatorRole: this.data.currentRole || '家人',
        startedLocallyAt: now,
        cloudSynced: false,
        syncedAt: 0,
        remoteUpdatedAt: 0
      };
      this._sleepClearedLocallyAt = 0;
      this._sleepClearedStartTime = 0;
      this.saveActiveSleep(payload);
      this.syncActiveSleepTimer();
      this.pushActiveSleepToCloud(payload, 0);
      wx.showToast({
        title: this.data.isCloudMode
          ? '已开始睡眠计时（同步中，点入睡时间可微调）'
          : '已开始睡眠计时（点入睡时间可微调）',
        icon: 'none'
      });
      return;
    }

    // 仅当本次计时已确认同步到云端且非离线快照时，才校验是否已被其他家人结束，避免本地计时被误清
    if (this.data.isCloudMode && cur.cloudSynced) {
      try {
        const checkStartedAt = Date.now();
        const freshState = storage.getActiveSleep ? await storage.getActiveSleep() : null;
        if (freshState && !freshState.fromSnapshot && freshState.hasRemoteField) {
          const remoteSleep = freshState.activeSleep;
          const syncedAt = Number(cur.syncedAt || cur.startedLocallyAt || 0);
          const serverSyncRef = Number(cur.remoteUpdatedAt || syncedAt || 0);
          const famUpdated = Number(freshState.familyUpdatedAt) || 0;
          if (
            (!remoteSleep || !Number(remoteSleep.startTime)) &&
            checkStartedAt >= syncedAt &&
            (!famUpdated || famUpdated >= serverSyncRef - 2000)
          ) {
            this.clearActiveSleep(true);
            wx.showToast({ title: '其他家人已结束并保存本次睡眠', icon: 'none' });
            this.loadWorkbench({ force: true });
            return;
          }
        }
      } catch (e) {}
    }

    const startTs = Number(cur.startTime);
    const mins = Math.round((now - startTs) / 60000);
    const saveSleepDirect = async (finalMins) => {
      const endTs = startTs + finalMins * 60000;
      const sleepType = inferSleepType(startTs, endTs);
      wx.showLoading({ title: '保存中...' });
      try {
        await storage.addRecord({
          type: 'sleep',
          recordTime: startTs,
          payload: {
            sleepType,
            startTime: startTs,
            endTime: endTs,
            durationMin: finalMins,
            quality: '安稳',
            note: '一键计时记录'
          }
        });
        wx.hideLoading();
        this._lastSleepEndTs = endTs;
        this.clearActiveSleep();
        wx.showToast({ title: `已记录${sleepType} ${formatDurationMin(finalMins)}`, icon: 'success' });
        this.loadWorkbench();
      } catch (err) {
        wx.hideLoading();
        wx.showToast({ title: err.message || '保存失败', icon: 'none' });
      }
    };

    if (mins < 1) {
      wx.showModal({
        title: '刚入睡不到 1 分钟',
        content: '要取消本次睡眠计时，还是按 1 分钟保存？',
        cancelText: '取消计时',
        confirmText: '按1分保存',
        success: (res) => {
          if (res.confirm) saveSleepDirect(1);
          else if (res.cancel) {
            this.clearActiveSleep();
            wx.showToast({ title: '已取消本次计时', icon: 'none' });
          }
        }
      });
      return;
    }

    // 弹出轻量结束确认弹窗：可选睡眠质量 & 微调醒来时间
    this.dismissUndoSnackbar();
    const sleepType = inferSleepType(startTs, now);
    this.setData({
      activeModal: 'sleep_finish',
      sleepFinishForm: {
        startTime: startTs,
        startTimeText: `${formatDate(startTs)} ${formatTime(startTs)}`,
        endDate: formatDate(now),
        endTime: formatTime(now),
        sleepType,
        durationText: formatDurationMin(mins),
        quality: '安稳',
        note: ''
      }
    });
  },
  onAdjustActiveSleepStart() {
    const cur = this.readActiveSleep();
    if (!cur || !cur.startTime) return;
    wx.showActionSheet({
      itemList: ['入睡时间往前调 5 分钟', '入睡时间往前调 10 分钟', '入睡时间往前调 15 分钟', '入睡时间往前调 30 分钟'],
      success: (res) => {
        const deltas = [5, 10, 15, 30];
        const min = deltas[res.tapIndex];
        if (!min) return;
        const nextStart = Number(cur.startTime) - min * 60000;
        const payload = {
          startTime: nextStart,
          creatorRole: cur.creatorRole || this.data.currentRole || '家人',
          startedLocallyAt: Date.now(),
          cloudSynced: false,
          syncedAt: 0,
          remoteUpdatedAt: 0
        };
        this.saveActiveSleep(payload);
        this.syncActiveSleepTimer();
        this.pushActiveSleepToCloud(payload, 0);
        wx.showToast({ title: `入睡时间已改为 ${formatTime(nextStart)}`, icon: 'none' });
      }
    });
  },
  onSleepFinishInput(e) {
    const field = e.currentTarget.dataset.field;
    this.setData({ [`sleepFinishForm.${field}`]: e.detail.value }, () => {
      const f = this.data.sleepFinishForm;
      const endTs = parseDateTimeInputs(f.endDate, f.endTime);
      const mins = Math.max(0, Math.round((endTs - f.startTime) / 60000));
      this.setData({
        'sleepFinishForm.durationText': mins > 0 ? formatDurationMin(mins) : '醒来需晚于入睡',
        'sleepFinishForm.sleepType': mins > 0 ? inferSleepType(f.startTime, endTs) : f.sleepType
      });
    });
  },
  onSleepFinishQuality(e) {
    this.setData({ 'sleepFinishForm.quality': e.currentTarget.dataset.val });
  },
  onSleepFinishType(e) {
    this.setData({ 'sleepFinishForm.sleepType': e.currentTarget.dataset.val });
  },
  async confirmFinishActiveSleep() {
    if (this._submitting) return;
    const f = this.data.sleepFinishForm;
    const startTs = Number(f.startTime);
    const endTs = parseDateTimeInputs(f.endDate, f.endTime);
    const mins = Math.round((endTs - startTs) / 60000);
    if (mins <= 0) {
      return wx.showToast({ title: '醒来时间需晚于入睡时间', icon: 'none' });
    }
    if (mins > 1440) {
      return wx.showToast({ title: '单次睡眠不能超过 24 小时，请检查日期', icon: 'none' });
    }
    this._submitting = true;
    wx.showLoading({ title: '保存中...' });
    try {
      await storage.addRecord({
        type: 'sleep',
        recordTime: startTs,
        payload: {
          sleepType: f.sleepType || inferSleepType(startTs, endTs),
          startTime: startTs,
          endTime: endTs,
          durationMin: mins,
          quality: f.quality || '安稳',
          note: (f.note || '').trim() || '一键计时记录'
        }
      });
      wx.hideLoading();
      this._lastSleepEndTs = endTs;
      this.clearActiveSleep();
      this.setData({ activeModal: '' });
      wx.showToast({ title: `已记录${f.sleepType} ${formatDurationMin(mins)}`, icon: 'success' });
      this.loadWorkbench();
    } catch (err) {
      wx.hideLoading();
      wx.showToast({ title: err.message || '保存失败', icon: 'none' });
    } finally {
      this._submitting = false;
    }
  },
  onCancelActiveSleep() {
    const cur = this.readActiveSleep();
    if (!cur || !cur.startTime) return;
    wx.showModal({
      title: '撤销当前睡眠计时？',
      content: `开始时间 ${formatTime(cur.startTime)}，撤销后不会保存本次睡眠。`,
      confirmColor: '#E55B5B',
      success: (res) => {
        if (res.confirm) {
          this.clearActiveSleep();
          wx.showToast({ title: '已取消睡眠计时', icon: 'none' });
        }
      }
    });
  },
  async onQuickMilkSide(e) {
    if (this.data.layoutEditMode === 'section' || this._submitting) return;
    this._submitting = true;
    const side = (e && e.currentTarget && e.currentTarget.dataset && e.currentTarget.dataset.side) || '双边';
    const count = ((this.data.todayFeedQuick && this.data.todayFeedQuick.milkCount) || 0) + 1;
    wx.showLoading({ title: '打卡中...' });
    try {
      const created = await storage.addRecord({
        type: 'milk',
        recordTime: Date.now(),
        payload: { milkType: '母乳', side, amountMl: 0, note: '母乳亲喂快捷打卡' }
      });
      wx.hideLoading();
      this.applyLocalRecordAdded(created);
      this.showUndoSnackbar(`已记母乳·${side}（今日第${count}次）`, created && created._id);
    } catch (err) {
      wx.hideLoading();
      wx.showToast({ title: err.message || '打卡失败', icon: 'none' });
    } finally {
      this._submitting = false;
    }
  },
  async onQuickWaterCheckin() {
    if (this.data.layoutEditMode === 'section' || this._submitting) return;
    this._submitting = true;
    const count = ((this.data.todayFeedQuick && this.data.todayFeedQuick.waterCount) || 0) + 1;
    wx.showLoading({ title: '打卡中...' });
    try {
      const created = await storage.addRecord({
        type: 'water',
        recordTime: Date.now(),
        payload: { waterType: '温开水', amountMl: 0, note: '饮水快捷打卡' }
      });
      wx.hideLoading();
      this.applyLocalRecordAdded(created);
      this.showUndoSnackbar(`已打卡饮水（今日第${count}次）`, created && created._id);
    } catch (err) {
      wx.hideLoading();
      wx.showToast({ title: err.message || '打卡失败', icon: 'none' });
    } finally {
      this._submitting = false;
    }
  },
  async onQuickReadingCheckin() {
    if (this.data.layoutEditMode === 'section' || this._submitting) return;
    this._submitting = true;
    const count = ((this.data.todayFeedQuick && this.data.todayFeedQuick.bookCount) || 0) + 1;
    wx.showLoading({ title: '打卡中...' });
    try {
      const created = await storage.addRecord({
        type: 'reading',
        recordTime: Date.now(),
        payload: { bookTitle: '亲子绘本共读', count: 1, note: '一键打卡' }
      });
      wx.hideLoading();
      this.applyLocalRecordAdded(created);
      this.showUndoSnackbar(`已读绘本 +1本（今日${count}本）`, created && created._id);
    } catch (err) {
      wx.hideLoading();
      wx.showToast({ title: err.message || '打卡失败', icon: 'none' });
    } finally {
      this._submitting = false;
    }
  },
  openReadingModal() {
    this.dismissUndoSnackbar();
    const now = Date.now();
    this.setData({
      activeModal: 'reading',
      readingForm: {
        bookTitle: '',
        count: '1',
        date: formatDate(now),
        time: formatTime(now),
        note: ''
      }
    });
  },
  onReadingInput(e) {
    this.setData({ [`readingForm.${e.currentTarget.dataset.field}`]: e.detail.value });
  },
  onReadingCount(e) {
    this.setData({ 'readingForm.count': e.currentTarget.dataset.val });
  },
  async submitReading() {
    if (this._submitting) return;
    this._submitting = true;
    const f = this.data.readingForm;
    const count = Math.max(1, Number(f.count) || 1);
    const cleanTitle = String(f.bookTitle || '')
      .trim()
      .replace(/^[《<「『\s]+|[》>」』\s]+$/g, '');
    const title = cleanTitle || '亲子绘本共读';
    wx.showLoading({ title: '保存中...' });
    try {
      const recordTime =
        f.date && f.time ? parseDateTimeInputs(f.date, f.time) : Date.now();
      await storage.addRecord({
        type: 'reading',
        recordTime,
        payload: { bookTitle: title, count, note: (f.note || '').trim() }
      });
      wx.hideLoading();
      this.setData({ activeModal: '' });
      wx.showToast({ title: `已记绘本 ${count} 本`, icon: 'success' });
      this.loadWorkbench();
    } catch (err) {
      wx.hideLoading();
      wx.showToast({ title: err.message || '保存失败', icon: 'none' });
    } finally {
      this._submitting = false;
    }
  },
  goHistoryReading() {
    app.globalData.openLearnTab = 'reading';
    wx.switchTab({ url: '/pages/learn/learn' });
  },
  async onQuickOutdoorCheckin() {
    if (this.data.layoutEditMode === 'section' || this._submitting) return;
    this._submitting = true;
    wx.showLoading({ title: '打卡中...' });
    try {
      const created = await storage.addRecord({
        type: 'outdoor',
        recordTime: Date.now(),
        payload: { place: '小区公园', activity: '户外散步玩耍', durationMin: 30, weather: '☀️ 晴天', note: '快捷累加' }
      });
      wx.hideLoading();
      this.applyLocalRecordAdded(created);
      this.showUndoSnackbar('已累加户外 +30分钟', created && created._id);
    } catch (err) {
      wx.hideLoading();
      wx.showToast({ title: err.message || '打卡失败', icon: 'none' });
    } finally {
      this._submitting = false;
    }
  },
  async onQuickEnglishCheckin() {
    if (this.data.layoutEditMode === 'section' || this._submitting) return;
    this._submitting = true;
    wx.showLoading({ title: '打卡中...' });
    try {
      const created = await storage.addRecord({
        type: 'english',
        recordTime: Date.now(),
        payload: { mode: '磨耳朵音频', durationMin: 10, resource: '日常磨耳朵', spokenWords: '', note: '快捷累加' }
      });
      wx.hideLoading();
      this.applyLocalRecordAdded(created);
      this.showUndoSnackbar('已累加磨耳朵 +10分钟', created && created._id);
    } catch (err) {
      wx.hideLoading();
      wx.showToast({ title: err.message || '打卡失败', icon: 'none' });
    } finally {
      this._submitting = false;
    }
  },
  onCancelQuickRecord(e) {
    const kind = e.currentTarget.dataset.kind;
    const list = (this._todayQuickRecs && this._todayQuickRecs[kind]) || [];
    if (list.length === 0) return;

    const kindNames = { milk: '奶量', water: '饮水', reading: '绘本', outdoor: '户外', english: '磨耳朵' };
    const titleName = kindNames[kind] || '记录';

    if (list.length === 1) {
      const rec = list[0];
      wx.showModal({
        title: `撤销今日 ${rec.timeText}「${rec.label}」？`,
        content: '撤销后将移除该次记录。',
        confirmColor: '#E55B5B',
        success: async (res) => {
          if (res.confirm) {
            await storage.deleteRecord(rec._id);
            this.applyLocalRecordDeleted(rec._id);
            wx.showToast({ title: `已撤销一次${titleName}`, icon: 'none' });
          }
        }
      });
      return;
    }

    const shown = list.slice(0, 5);
    const itemList = shown.map((r) => `撤销 ${r.timeText} · ${r.label}（${r.role}）`);
    if (list.length > 5) itemList.push(`查看全部${titleName}明细`);

    wx.showActionSheet({
      itemList,
      success: async (res) => {
        const idx = res.tapIndex;
        if (idx < shown.length) {
          await storage.deleteRecord(shown[idx]._id);
          this.applyLocalRecordDeleted(shown[idx]._id);
          wx.showToast({ title: `已撤销一次${titleName}`, icon: 'none' });
        } else if (kind === 'english') {
          this.goLearnEnglish();
        } else if (kind === 'reading') {
          this.goHistoryReading();
        } else {
          app.globalData.openHealthTab = kind;
          wx.switchTab({ url: '/pages/health/health' });
        }
      }
    });
  },
  async onQuickPoopCheckin() {
    if (this.data.layoutEditMode === 'section' || this._submitting) return;
    this._submitting = true;
    const nextCount = ((this._todayPoopRecords && this._todayPoopRecords.length) || 0) + 1;
    wx.showLoading({ title: '打卡中...' });
    try {
      const created = await storage.addRecord({
        type: 'poop',
        recordTime: Date.now(),
        payload: {
          consistency: '成形软便',
          color: '黄褐色',
          amount: '中',
          note: '正常便快捷打卡',
          isQuickNormal: true
        }
      });
      wx.hideLoading();
      this.applyLocalRecordAdded(created);
      this.showUndoSnackbar(`已打卡排便（今日第${nextCount}次）`, created && created._id);
    } catch (err) {
      wx.hideLoading();
      wx.showToast({ title: err.message || '打卡失败', icon: 'none' });
    } finally {
      this._submitting = false;
    }
  },
  onCancelTodayPoop() {
    const list = this._todayPoopRecords || [];
    if (list.length === 0) return;

    if (list.length === 1) {
      const rec = list[0];
      wx.showModal({
        title: `撤销今日 ${rec.timeText} 排便记录（${rec.summary}）？`,
        content: '撤销后将移除该次排便记录。',
        confirmColor: '#E55B5B',
        success: async (res) => {
          if (res.confirm) {
            await storage.deleteRecord(rec._id);
            this.applyLocalRecordDeleted(rec._id);
            wx.showToast({ title: '已撤销一次排便记录', icon: 'none' });
          }
        }
      });
      return;
    }

    const shownRecs = list.slice(0, 5);
    const hasExtra = list.length > 5;
    const itemList = shownRecs.map((r) => `撤销 ${r.timeText} · ${r.summary}（${r.role}）`);
    if (hasExtra) itemList.push('查看全部排便明细');

    wx.showActionSheet({
      itemList,
      success: async (res) => {
        const idx = res.tapIndex;
        if (idx < shownRecs.length) {
          await storage.deleteRecord(shownRecs[idx]._id);
          this.applyLocalRecordDeleted(shownRecs[idx]._id);
          wx.showToast({ title: '已撤销一次排便记录', icon: 'none' });
        } else {
          app.globalData.openHealthTab = 'poop';
          wx.switchTab({ url: '/pages/health/health' });
        }
      }
    });
  },
  goHealthTab(e) {
    const tab = e.currentTarget.dataset.tab || 'milk';
    if (tab === 'health' || tab === 'temp' || tab === 'medicine' || tab === 'visit' || tab === 'vaccine' || tab === 'checkup') {
      app.globalData.openPlanTab = tab === 'health' ? 'temp' : tab;
      wx.switchTab({ url: '/pages/plan/plan' });
      return;
    }
    if (tab === 'bath') {
      wx.navigateTo({ url: '/pages/history/history?category=bath' });
      return;
    }
    if (tab === 'dressing') {
      wx.navigateTo({ url: '/pages/dressing/dressing' });
      return;
    }
    app.globalData.openHealthTab = tab;
    wx.switchTab({ url: '/pages/health/health' });
  },

  onTodoCat(e) { this.setData({ 'todoForm.category': e.currentTarget.dataset.key }); },
  onTodoUrgent(e) { this.setData({ 'todoForm.urgent': e.detail.value }); },
  onTodoInput(e) { this.setData({ [`todoForm.${e.currentTarget.dataset.field}`]: e.detail.value }); },
  onTodoQuickDate(e) {
    const mode = e.currentTarget.dataset.mode;
    const val =
      mode === 'today'
        ? formatDate(Date.now())
        : mode === 'tomorrow'
          ? formatDate(Date.now() + 86400000)
          : '';
    this.setData({ 'todoForm.dueDate': val });
  },
  async submitQuickTodo() {
    const f = this.data.todoForm;
    if (!f.title.trim()) return wx.showToast({ title: '请填写内容', icon: 'none' });
    wx.showLoading({ title: '添加中...' });
    try {
      await storage.addTodo({
        category: f.category,
        title: f.title.trim(),
        dueDate: f.dueDate || '',
        urgent: f.urgent,
        note: f.note.trim()
      });
      wx.hideLoading();
      this.setData({ activeModal: '' });
      wx.showToast({ title: '已加入清单，全家可见', icon: 'none' });
      this.loadWorkbench();
    } catch (err) {
      wx.hideLoading();
      wx.showToast({ title: err.message || '添加失败', icon: 'none' });
    }
  },
  async onToggleHomeTodo(e) {
    const { id, source, category } = e.currentTarget.dataset;
    if (source === 'plan') {
      app.globalData.openPlanTab = category === '体检' ? 'checkup' : 'vaccine';
      wx.switchTab({ url: '/pages/plan/plan' });
      return;
    }
    if (!id) return;
    const confirmed = await new Promise((resolve) => {
      wx.showModal({
        title: '标记该待办已完成？',
        content: '完成后将从首页待办区收起，可在「全部待办」中回看或恢复。',
        confirmText: '已完成',
        confirmColor: '#399A68',
        success: (res) => resolve(Boolean(res.confirm)),
        fail: () => resolve(false)
      });
    });
    if (!confirmed) return;
    try {
      await storage.toggleTodo(id);
      wx.showToast({ title: '已完成该待办', icon: 'success' });
      this.loadWorkbench();
    } catch (err) {
      wx.showToast({ title: (err && err.message) || '操作失败', icon: 'none' });
    }
  },
  openTodoListModal() {
    this.setData({ activeModal: 'todo_list' });
  },
  async onToggleTodoInList(e) {
    const id = e.currentTarget.dataset.id;
    if (!id) return;
    try {
      await storage.toggleTodo(id);
      this.loadWorkbench();
    } catch (err) {
      wx.showToast({ title: (err && err.message) || '操作失败', icon: 'none' });
    }
  },
  onDeleteTodoInList(e) {
    const id = e.currentTarget.dataset.id;
    if (!id) return;
    wx.showModal({
      title: '删除这条待办？',
      content: '删除后全家成员都将同步移除。',
      confirmColor: '#E55B5B',
      success: async (res) => {
        if (!res.confirm) return;
        try {
          await storage.deleteTodo(id);
          wx.showToast({ title: '已删除待办', icon: 'none' });
          this.loadWorkbench();
        } catch (err) {
          wx.showToast({ title: (err && err.message) || '删除失败', icon: 'none' });
        }
      }
    });
  },
  onClearDoneTodos() {
    if (!(this.data.allDoneTodos && this.data.allDoneTodos.length > 0)) return;
    wx.showModal({
      title: '清空所有已完成待办？',
      content: `将永久移除 ${this.data.allDoneTodos.length} 条已完成待办记录。`,
      confirmColor: '#E55B5B',
      success: async (res) => {
        if (!res.confirm) return;
        try {
          await storage.clearDoneTodos();
          wx.showToast({ title: '已清空已完成待办', icon: 'success' });
          this.loadWorkbench();
        } catch (err) {
          wx.showToast({ title: (err && err.message) || '清空失败', icon: 'none' });
        }
      }
    });
  },
  goQuickPlanTemp() {
    app.globalData.openPlanTab = 'temp';
    app.globalData.pendingPlanModal = 'temp';
    wx.switchTab({ url: '/pages/plan/plan' });
  },
  goQuickPlanUrine() {
    app.globalData.openPlanTab = 'urine';
    app.globalData.pendingPlanModal = 'urine';
    wx.switchTab({ url: '/pages/plan/plan' });
  },
  getSickDismissedStorageKey() {
    return `${SICK_DISMISSED_KEY_PREFIX}${this._familyId || 'default'}`;
  },
  getSickDismissedAt() {
    try {
      return Number(wx.getStorageSync(this.getSickDismissedStorageKey())) || 0;
    } catch (e) {
      return 0;
    }
  },
  onDismissSickPeriod() {
    wx.showModal({
      title: '结束生病护理期？',
      content: '确认宝宝已痊愈后，将全家同步恢复日常饮食与户外提醒；后续若新记录发热、症状或用药会自动重新开启。',
      confirmText: '已痊愈',
      confirmColor: '#2E8B57',
      success: (res) => {
        if (!res.confirm) return;
        const ts = Date.now();
        try {
          wx.setStorageSync(this.getSickDismissedStorageKey(), ts);
        } catch (e) {}
        if (storage.setSickDismissedAt) {
          storage.setSickDismissedAt(ts).catch(() => {});
        }
        wx.showToast({ title: '已恢复日常提醒', icon: 'success' });
        if (this._lastWorkbenchData) {
          const d = this._lastWorkbenchData;
          this.applyWorkbenchData(d.ctx, d.records, d.plans, d.todos);
        } else {
          this.loadWorkbench();
        }
      }
    });
  },
  onTapObservationAlert(e) {
    const tab = e.currentTarget.dataset.tab;
    if (!tab) return;
    if (tab === 'supplement') {
      this.openSuppDetailModal();
      return;
    }
    if (tab === 'health' || tab === 'temp' || tab === 'medicine' || tab === 'visit' || tab === 'urine') {
      app.globalData.openPlanTab = tab === 'health' ? 'temp' : tab;
      wx.switchTab({ url: '/pages/plan/plan' });
      return;
    }
    app.globalData.openHealthTab = tab;
    wx.switchTab({ url: '/pages/health/health' });
  },
  onOpenMedicineNoticeModal(e) {
    const uid = e.currentTarget.dataset.uid;
    const item = (this._combinedReminders || []).find((r) => r.uid === uid) || {};
    const now = Date.now();
    const rawRemindAt = Number(item.remindAt) || 0;
    const baseTs = rawRemindAt > now + 60000 ? rawRemindAt : now + 3600000;
    this.setData({
      activeModal: 'med_notice',
      medNoticeForm: {
        noticeKey: item.noticeKey || uid || '',
        title: item.medicine ? `吃药提醒：${item.medicine}` : item.title || '宝宝吃药提醒',
        medicine: item.medicine || '',
        dosage: item.dosage || '',
        note: item.note || item.text || '',
        date: formatDate(baseTs),
        time: formatTime(baseTs),
        alarmOffsetMin: 0
      }
    });
  },
  onMedNoticeInput(e) {
    this.setData({ [`medNoticeForm.${e.currentTarget.dataset.field}`]: e.detail.value });
  },
  onMedNoticeQuickDelay(e) {
    const mins = Number(e.currentTarget.dataset.mins) || 60;
    const targetTs = Date.now() + mins * 60000;
    this.setData({
      'medNoticeForm.date': formatDate(targetTs),
      'medNoticeForm.time': formatTime(targetTs)
    });
  },
  onMedNoticeOffset(e) {
    this.setData({ 'medNoticeForm.alarmOffsetMin': Number(e.currentTarget.dataset.offset) || 0 });
  },
  async submitMedicinePhoneNotice() {
    const f = this.data.medNoticeForm;
    const cleanTitle = (f.title || '').trim();
    if (!cleanTitle) return wx.showToast({ title: '请填写提醒内容', icon: 'none' });
    const remindAt = parseDateTimeInputs(f.date, f.time);
    const payload = buildMedicineCalendarPayload({
      babyName: (this.data.baby && this.data.baby.name) || '',
      title: cleanTitle,
      medicine: f.medicine,
      dosage: f.dosage,
      remindAt,
      note: (f.note || '').trim(),
      alarmOffsetMin: f.alarmOffsetMin
    });
    const [res] = await Promise.all([
      schedulePhoneNotification(payload),
      requestOptionalSubscribeNotice()
    ]);
    if (res.ok) {
      markNotified(f.noticeKey);
      this.setData({ activeModal: '' });
      wx.showToast({ title: '已添加到手机通知', icon: 'success' });
      this.loadWorkbench();
    } else if (res.message) {
      wx.showToast({ title: res.message, icon: 'none' });
    }
  },

  onOutdoorSelect(e) {
    const { field, val } = e.currentTarget.dataset;
    this.setData({ [`outdoorForm.${field}`]: val });
  },
  onOutdoorInput(e) {
    this.setData({ [`outdoorForm.${e.currentTarget.dataset.field}`]: e.detail.value });
  },
  async submitOutdoor() {
    const f = this.data.outdoorForm;
    const rawMins = Number(f.durationMin);
    if (!Number.isFinite(rawMins) || rawMins < 1 || rawMins > 720) {
      return wx.showToast({ title: '请填写有效的户外时长（1~720分钟）', icon: 'none' });
    }
    const mins = Math.round(rawMins);
    wx.showLoading({ title: '保存中...' });
    try {
      await storage.addRecord({
        type: 'outdoor',
        recordTime: parseDateTimeInputs(f.date, f.time),
        payload: {
          place: f.place,
          activity: f.activity.trim() || `${f.place}户外活动`,
          durationMin: mins,
          weather: f.weather,
          note: f.note.trim()
        }
      });
      wx.hideLoading();
      this.setData({ activeModal: '' });
      wx.showToast({ title: `已记户外 ${mins} 分钟`, icon: 'success' });
      this.loadWorkbench();
    } catch (err) {
      wx.hideLoading();
      wx.showToast({ title: err.message || '保存失败', icon: 'none' });
    }
  },

  goHealthTemp() {
    app.globalData.openPlanTab = 'temp';
    wx.switchTab({ url: '/pages/plan/plan' });
  },
  goHealthOutdoor() {
    app.globalData.openHealthTab = 'outdoor';
    wx.switchTab({ url: '/pages/health/health' });
  },
  goHealthBath() {
    wx.navigateTo({ url: '/pages/history/history?category=bath' });
  },
  async onTapBathChip(e) {
    if (this.data.layoutEditMode === 'section' || this._submitting) return;
    const label = e.currentTarget.dataset.name;
    if (!label) return;
    this._submitting = true;
    const chip = (this.data.todayCareChips || []).find((c) => c.name === label) || {};
    const nextCount = (chip.count || 0) + 1;

    wx.showLoading({ title: '打卡中...' });
    try {
      const created = await storage.addRecord({
        type: 'bath',
        recordTime: Date.now(),
        payload: {
          items: [label],
          didBath: label === '洗澡',
          lotion: label === '保湿',
          waterTemp: '',
          note: ''
        }
      });
      wx.hideLoading();
      this.applyLocalRecordAdded(created);
      this.showUndoSnackbar(`已打卡${label}（今日第${nextCount}次）`, created && created._id);
    } catch (err) {
      wx.hideLoading();
      wx.showToast({ title: err.message || '打卡失败', icon: 'none' });
    } finally {
      this._submitting = false;
    }
  },
  onCancelBathChip(e) {
    const label = e.currentTarget.dataset.name;
    if (!label) return;
    const chip = (this.data.todayCareChips || []).find((c) => c.name === label) || {};
    const todayRecords = chip.todayRecords || [];
    if (todayRecords.length === 0) return;

    const singleRecs = todayRecords.filter((r) => r.isSingle);
    if (singleRecs.length === 0) {
      wx.showModal({
        title: `管理今日「${label}」记录`,
        content: `今日「${label}」包含在多项合并护理记录中，可前往护理明细管理。`,
        confirmText: '去查看',
        success: (res) => {
          if (res.confirm) this.goHealthBath();
        }
      });
      return;
    }

    if (singleRecs.length === 1 && todayRecords.length === 1) {
      const rec = singleRecs[0];
      wx.showModal({
        title: `撤销今日 ${rec.timeText}「${label}」打卡？`,
        content: '撤销后将移除该次护理记录。',
        confirmColor: '#E55B5B',
        success: async (res) => {
          if (res.confirm) {
            await storage.deleteRecord(rec._id);
            this.applyLocalRecordDeleted(rec._id);
            wx.showToast({ title: `已撤销一次${label}打卡`, icon: 'none' });
          }
        }
      });
      return;
    }

    const shownRecs = singleRecs.slice(0, 5);
    const hasExtra = singleRecs.length > 5 || todayRecords.length > singleRecs.length;
    const itemList = shownRecs.map((r) => `撤销 ${r.timeText}（${r.role}）`);
    if (hasExtra) itemList.push('查看全部护理明细');

    wx.showActionSheet({
      itemList,
      success: async (res) => {
        const idx = res.tapIndex;
        if (idx < shownRecs.length) {
          await storage.deleteRecord(shownRecs[idx]._id);
          this.applyLocalRecordDeleted(shownRecs[idx]._id);
          wx.showToast({ title: `已撤销一次${label}打卡`, icon: 'none' });
        } else {
          this.goHealthBath();
        }
      }
    });
  },
  onBathToggleItem(e) {
    const name = e.currentTarget.dataset.name;
    const items = (this.data.bathForm.items || []).slice();
    const idx = items.indexOf(name);
    if (idx >= 0) items.splice(idx, 1);
    else items.push(name);
    const map = {};
    items.forEach((n) => { map[n] = true; });
    this.setData({ 'bathForm.items': items, bathItemMap: map });
  },
  onBathSelectTemp(e) {
    const val = e.currentTarget.dataset.val;
    this.setData({ 'bathForm.waterTemp': this.data.bathForm.waterTemp === val ? '' : val });
  },
  onBathInput(e) {
    this.setData({ [`bathForm.${e.currentTarget.dataset.field}`]: e.detail.value });
  },
  async submitBath() {
    const f = this.data.bathForm;
    const items = (f.items || []).slice();
    if (items.length === 0) {
      return wx.showToast({ title: '请至少选择一项护理内容', icon: 'none' });
    }
    const isEdit = Boolean(this.data.editingBathId);
    const recordTime = parseDateTimeInputs(f.date, f.time);
    const payload = {
      items,
      didBath: items.includes('洗澡'),
      lotion: items.includes('保湿'),
      waterTemp: f.waterTemp || '',
      note: (f.note || '').trim()
    };
    wx.showLoading({ title: '保存中...' });
    try {
      if (isEdit) {
        await storage.updateRecord({ id: this.data.editingBathId, recordTime, payload });
      } else {
        await storage.addRecord({ type: 'bath', recordTime, payload });
      }
      wx.hideLoading();
      this.setData({ activeModal: '', editingBathId: '' });
      wx.showToast({ title: isEdit ? '已更新护理记录' : `已记录${items.join('·')}`, icon: 'success' });
      this.loadWorkbench();
    } catch (err) {
      wx.hideLoading();
      wx.showToast({ title: err.message || '保存失败', icon: 'none' });
    }
  },
  goHealthDressing() {
    wx.navigateTo({ url: '/pages/dressing/dressing' });
  },
  async loadTodayWeather(baby) {
    try {
      const weather = await fetchTodayWeather(getSelectedCityName(), { forceRefresh: false });
      const ageInfo = calcBabyAge((baby && baby.birthDate) || '', Date.now());
      const dressingAdvice = generateDressingAdvice(weather, ageInfo.text, ageInfo.totalMonths);
      this.setData({ weather, dressingAdvice });
    } catch (err) {}
  },
  goHealthGrowth() {
    app.globalData.openHealthTab = 'growth';
    wx.switchTab({ url: '/pages/health/health' });
  },
  goPlanVaccine() {
    app.globalData.openPlanTab = 'vaccine';
    wx.switchTab({ url: '/pages/plan/plan' });
  },
  goPlanTodo() {
    this.openModal({ currentTarget: { dataset: { type: 'todo' } } });
  },
  goLearnEarly() {
    app.globalData.openLearnTab = 'early_ed';
    wx.switchTab({ url: '/pages/learn/learn' });
  },
  goLearnEnglish() {
    app.globalData.openLearnTab = 'english';
    wx.switchTab({ url: '/pages/learn/learn' });
  },
  openKnowledge(e) {
    const tab = e.currentTarget.dataset.tab || 'maternal';
    wx.navigateTo({ url: `/pages/knowledge/knowledge?tab=${tab}&single=1` });
  },
  openHistory() {
    wx.navigateTo({ url: '/pages/history/history' });
  },
  openSummary() {
    wx.navigateTo({ url: '/pages/summary/summary' });
  },

  // ================= 首页板块 & 3×3 小框长按自定义排序（本机持久化） =================
  onLongPressSection() {
    if (this.data.elderMode) return;
    if (wx.vibrateShort) {
      try {
        wx.vibrateShort({ type: 'medium' });
      } catch (e) {}
    }
    this.setData({
      layoutEditMode: 'section',
      selectedSortTile: ''
    });
    wx.showToast({ title: '可点 ↑ ↓ 调整各板块顺序', icon: 'none' });
  },

  moveSectionUp(e) {
    const key = e.currentTarget.dataset.section;
    const list = (this.data.sectionOrder || DEFAULT_SECTION_ORDER).slice();
    const idx = list.indexOf(key);
    if (idx <= 0) return;
    [list[idx - 1], list[idx]] = [list[idx], list[idx - 1]];
    saveHomeLayout(list, this.data.tileOrder || DEFAULT_TILE_ORDER);
    this.setData({
      sectionOrder: list,
      sectionOrderMap: buildOrderMap(list)
    });
  },

  moveSectionDown(e) {
    const key = e.currentTarget.dataset.section;
    const list = (this.data.sectionOrder || DEFAULT_SECTION_ORDER).slice();
    const idx = list.indexOf(key);
    if (idx < 0 || idx >= list.length - 1) return;
    [list[idx], list[idx + 1]] = [list[idx + 1], list[idx]];
    saveHomeLayout(list, this.data.tileOrder || DEFAULT_TILE_ORDER);
    this.setData({
      sectionOrder: list,
      sectionOrderMap: buildOrderMap(list)
    });
  },

  onLongPressTile(e) {
    if (this.data.elderMode) return;
    const tile = e.currentTarget.dataset.tile;
    if (!tile) return;
    if (wx.vibrateShort) {
      try {
        wx.vibrateShort({ type: 'medium' });
      } catch (e) {}
    }
    this.setData({
      layoutEditMode: 'tile',
      selectedSortTile: tile
    });
    wx.showToast({ title: '已选中，点另一个项目即可互换位置', icon: 'none' });
  },

  onTapSortTile(e) {
    const target = e.currentTarget.dataset.tile;
    if (!target) return;
    const first = this.data.selectedSortTile;
    if (!first) {
      this.setData({ selectedSortTile: target });
      return;
    }
    if (first === target) {
      this.setData({ selectedSortTile: '' });
      return;
    }
    const list = (this.data.tileOrder || DEFAULT_TILE_ORDER).slice();
    const i = list.indexOf(first);
    const j = list.indexOf(target);
    if (i >= 0 && j >= 0) {
      [list[i], list[j]] = [list[j], list[i]];
      saveHomeLayout(this.data.sectionOrder || DEFAULT_SECTION_ORDER, list);
      this.setData({
        tileOrder: list,
        tileOrderMap: buildOrderMap(list),
        selectedSortTile: ''
      });
      wx.showToast({ title: '位置已互换 ✓', icon: 'none' });
    }
  },

  resetHomeLayout() {
    const sections = DEFAULT_SECTION_ORDER.slice();
    const tiles = DEFAULT_TILE_ORDER.slice();
    saveHomeLayout(sections, tiles);
    this.setData({
      sectionOrder: sections,
      sectionOrderMap: buildOrderMap(sections),
      tileOrder: tiles,
      tileOrderMap: buildOrderMap(tiles),
      selectedSortTile: ''
    });
    wx.showToast({ title: '已恢复默认顺序', icon: 'none' });
  },

  exitLayoutEditMode() {
    this.setData({
      layoutEditMode: '',
      selectedSortTile: ''
    });
    wx.showToast({ title: '布局已保存 ✓', icon: 'success' });
  }
});
