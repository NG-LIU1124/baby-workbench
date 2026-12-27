const config = require('../../config');
const storage = require('../../services/storage');
const {
  formatDate,
  formatTime,
  formatDateTime,
  parseDateTimeInputs,
  formatRelativeDuration,
  classifyTemp,
  buildMedicalSummary
} = require('../../utils/date');
const {
  OPTIONAL_VACCINE_GROUPS,
  getOptionalDoseTitle,
  generatePlansForBaby,
  generateOptionalVaccinePlans,
  getPlanCountdown
} = require('../../utils/schedule');
const { drawTempChart } = require('../../utils/chart');
const { extractMedicalInfo } = require('../../utils/medicalOcr');
const { buildAntipyreticDosageHint, getLatestWeightKg } = require('../../utils/aiPrompt');
const { buildAllergySummary } = require('../../utils/diet');
const { identifyAntipyretic, evaluateAntipyreticSafety, evaluateUrineAlert } = require('../../utils/reminders');
const {
  buildMedicineCalendarPayload,
  buildPlanCalendarPayload,
  schedulePhoneNotification,
  requestOptionalSubscribeNotice,
  getNotifiedKeys,
  markNotified
} = require('../../utils/notify');

const app = getApp();
const VALID_TABS = ['vaccine', 'checkup', 'visit', 'temp', 'medicine', 'urine'];
const PAGE_SIZE = 20;
const DONE_COLLAPSE_LIMIT = 5;

function getPlanNoticeKey(planId, dueDate) {
  return `plan_due_${planId}_${dueDate || ''}`;
}

function getMedNoticeKey(recId, remindAt) {
  return `med_next_${recId}_${Number(remindAt) || 0}`;
}

function formatUpcomingRemindText(remindAt, nowTs) {
  const ts = Number(remindAt) || 0;
  if (!ts) return '';
  const now = nowTs || Date.now();
  const todayStr = formatDate(now);
  const tomorrowStr = formatDate(now + 86400000);
  const targetDate = formatDate(ts);
  const timePart = formatTime(ts);
  if (targetDate === todayStr) return timePart;
  if (targetDate === tomorrowStr) return `明天 ${timePart}`;
  return `${targetDate.slice(5)} ${timePart}`;
}

function formatNextRemindPreview(dateStr, timeStr, hours) {
  const h = Number(hours);
  if (!h || isNaN(h) || h <= 0) return '';
  const baseTs = parseDateTimeInputs(dateStr, timeStr);
  const nextTs = baseTs + Math.round(h * 3600000);
  const baseDate = formatDate(baseTs);
  const nextDate = formatDate(nextTs);
  const dayPrefix = nextDate === baseDate ? '当天' : nextDate.slice(5);
  return `预计下次提醒：${dayPrefix} ${formatTime(nextTs)}`;
}
const TEMP_RANGES = [
  { key: '24h', label: '近24h', ms: 24 * 3600000 },
  { key: '3d', label: '近3天', ms: 3 * 86400000 },
  { key: '7d', label: '近7天', ms: 7 * 86400000 },
  { key: 'all', label: '全部', ms: 0 }
];

function getDateGroupLabel(dateStr, todayStr, yesterdayStr) {
  if (dateStr === todayStr) return `今天 · ${dateStr.slice(5)}`;
  if (dateStr === yesterdayStr) return `昨天 · ${dateStr.slice(5)}`;
  return dateStr;
}

function groupRecordsByDate(items, limit, nowTs) {
  const list = Array.isArray(items) ? items : [];
  const total = list.length;
  const sliced = list.slice(0, limit);
  const now = nowTs || Date.now();
  const todayStr = formatDate(now);
  const yesterdayStr = formatDate(now - 86400000);
  const map = new Map();

  sliced.forEach((item) => {
    const key = item.dateStr || formatDate(item.recordTime || now);
    if (!map.has(key)) {
      map.set(key, {
        date: key,
        label: getDateGroupLabel(key, todayStr, yesterdayStr),
        items: []
      });
    }
    map.get(key).items.push(item);
  });

  return {
    groups: Array.from(map.values()),
    total,
    hasMore: total > limit,
    remaining: Math.max(0, total - limit)
  };
}

function analyzeAntipyretics(rawHealth, now) {
  const medRecords = (rawHealth || []).filter((r) => r && r.payload && r.payload.medicine);
  const recent48h = medRecords.filter((r) => now - r.recordTime >= 0 && now - r.recordTime <= 48 * 3600000);

  const defs = [
    { key: 'ibuprofen', name: '布洛芬(美林)', minHours: 6 },
    { key: 'acetaminophen', name: '对乙酰氨基酚(泰诺林)', minHours: 4 }
  ];

  const antipyreticStats = [];
  let anyWarn = false;

  defs.forEach((def) => {
    const matched48h = recent48h.filter((r) => {
      const drug = identifyAntipyretic(r.payload.medicine);
      return drug && drug.key === def.key;
    });
    if (matched48h.length === 0) return;

    const latest = matched48h[0];
    const count24h = matched48h.filter((r) => now - r.recordTime <= 24 * 3600000).length;
    const rel = formatRelativeDuration(latest.recordTime, now);
    const tooSoon = rel.hours < def.minHours;
    const overLimit = count24h >= 4;
    const warn = tooSoon || overLimit;
    if (warn) anyWarn = true;

    const earliestNextMs = latest.recordTime + def.minHours * 3600000;
    const earliestNextText = tooSoon ? `${formatTime(earliestNextMs)} 后可再服` : `已满${def.minHours}小时间隔`;

    let statusText = `${rel.text} · 24h已服 ${count24h}/4次`;
    if (overLimit) {
      statusText = `24h已服 ${count24h} 次（已达上限4次），请勿继续使用同成分退烧药`;
    } else if (tooSoon) {
      statusText = `${rel.text}（不足${def.minHours}h，${earliestNextText}）· 24h ${count24h}/4次`;
    }

    antipyreticStats.push({
      key: def.key,
      name: def.name,
      dosage: latest.payload.dosage || '',
      count24h,
      tooSoon,
      overLimit,
      warn,
      earliestNextText,
      statusText
    });
  });

  const lastAny = recent48h[0] || null;
  let medText = '近48小时暂无退烧/用药记录';
  if (antipyreticStats.length > 0) {
    const primary = antipyreticStats.find((s) => s.warn) || antipyreticStats[0];
    medText = `${primary.name}：${primary.statusText}`;
  } else if (lastAny) {
    const rel = formatRelativeDuration(lastAny.recordTime, now);
    const label = `${lastAny.payload.medicine}${lastAny.payload.dosage ? ' ' + lastAny.payload.dosage : ''}`;
    medText = `上次用药（${label}）：${rel.text}`;
  }

  return {
    antipyreticStats,
    medText,
    medWarn: anyWarn
  };
}

Page({
  data: {
    activeTab: 'vaccine', // 'vaccine' | 'checkup' | 'visit' | 'temp' | 'medicine' | 'urine'
    elderMode: false,
    isCloudMode: false,
    loading: true,
    hasFamily: false,
    isOfflineSnapshot: false,
    todayStr: '',
    submitting: false,

    baby: { name: '', birthDate: '' },

    // 疫苗与儿保（近期置顶 + 远期折叠 + 已完成超5条默认折叠）
    pendingVaccinesCount: 0,
    urgentVaccines: [],
    laterVaccines: [],
    showLaterVaccines: false,
    doneVaccines: [],
    visibleDoneVaccines: [],
    showAllDoneVaccines: false,

    pendingCheckupsCount: 0,
    urgentCheckups: [],
    laterCheckups: [],
    showLaterCheckups: false,
    doneCheckups: [],
    visibleDoneCheckups: [],
    showAllDoneCheckups: false,

    // 就诊 / 体温 / 用药（按日期分组 + 分页）
    hospitalHistory: [],
    filteredHospitals: [],
    showHospitalDropdown: false,
    autoOcrVisitPhoto: true,
    ocrLoading: false,
    visitPhotoUrlMap: {},
    visitPhotoBrokenMap: {},
    visitDeptOptions: [],
    visitFilterDept: '',
    visitFilterHospital: '',
    visitGroups: [],
    visitTotal: 0,
    visitFilteredTotal: 0,
    visitHasMore: false,
    visitRemaining: 0,
    visitLimit: PAGE_SIZE,

    tempRanges: TEMP_RANGES,
    tempRange: '3d',
    tempRangeLabel: '近3天',
    tempChartImg: '',
    hasTempChartPoints: false,
    tempGroups: [],
    tempTotal: 0,
    tempHasMore: false,
    tempRemaining: 0,
    tempLimit: PAGE_SIZE,

    medicineGroups: [],
    medicineTotal: 0,
    medicineHasMore: false,
    medicineRemaining: 0,
    medicineLimit: PAGE_SIZE,

    urineGroups: [],
    urineTotal: 0,
    urineHasMore: false,
    urineRemaining: 0,
    urineLimit: PAGE_SIZE,
    urineSummary: {
      todayCount: 0,
      count24h: 0,
      lastAgoText: '暂无记录',
      latestDesc: '暂无排尿记录',
      needAttention: false,
      alertText: '',
      staleHint: ''
    },

    nursingCard: {
      hasData: false,
      latestTempText: '--',
      levelLabel: '暂无数据',
      levelColor: '#8C857B',
      levelBg: '#F3EFE9',
      advice: '点击“+ 记体温”即可记录并绘制体温变化曲线',
      showRedFlag: false,
      medText: '近48小时暂无退烧/用药记录',
      medWarn: false,
      antipyreticStats: []
    },
    medicineCard: {
      medText: '近48小时暂无退烧/用药记录',
      medWarn: false,
      antipyreticStats: []
    },

    // 弹窗状态
    showModal: '', // 'plan' | 'completePlan' | 'optionalVaccine' | 'standardImport' | 'visit' | 'temp' | 'medicine' | ''
    editingPlanId: '',
    editingRecordId: '',

    symptomTags: config.SYMPTOM_TAGS,
    tempMethods: config.TEMP_METHODS || ['耳温', '额温', '腋温'],
    medicinePresetItems: [],
    medEditMode: false,
    hasRemovedDefaultMeds: false,
    medicineRemindIntervals: config.MEDICINE_REMIND_INTERVALS,
    visitDepartments: config.VISIT_DEPARTMENTS,
    urineVolumes: config.URINE_VOLUMES,
    urineColors: config.URINE_COLORS,
    urineStates: config.URINE_STATES,
    optionalVaccineGroups: OPTIONAL_VACCINE_GROUPS,
    selectedOptionalKeys: ['pcv13', 'ev71', 'varicella'],
    selectedOptionalMap: { pcv13: true, ev71: true, varicella: true },
    optionalExistingTitleMap: {},
    optionalProgressMap: {},
    standardImportSource: 'standard', // 'standard' | 'optional'
    standardHasPastAge: false,
    standardImportList: [],
    standardImportFilter: 'all',
    standardSelectedCount: 0,

    planForm: {
      category: '疫苗',
      title: '',
      dueDate: '',
      status: 'pending',
      doneDate: '',
      note: ''
    },
    completePlanForm: {
      id: '',
      category: '疫苗',
      title: '',
      doneDate: '',
      note: '',
      weightKg: '',
      heightCm: '',
      headCm: ''
    },
    medicalSummaryText: '',
    medicalSummaryRangeLabel: '',
    visitForm: {
      hospital: '',
      department: '儿内科',
      diagnosis: '',
      note: '',
      date: '',
      time: '',
      photos: [],
      followUpDate: '',
      syncFollowUpTodo: true
    },
    tempForm: {
      temperature: '37.2',
      tempMethod: '耳温',
      symptoms: [],
      otherSymptom: '',
      note: '',
      date: '',
      time: '',
      withMedicine: false,
      preset: '',
      medicine: '',
      dosage: '',
      remindHours: 4,
      customRemindHours: '4',
      nextRemindPreview: '',
      syncPhoneNotice: true
    },
    tempSymptomMap: {},
    tempDosageHint: null,
    medicineDosageHint: null,
    medicineForm: {
      preset: '',
      medicine: '',
      dosage: '',
      temperature: '',
      tempMethod: '耳温',
      remindHours: 0,
      customRemindHours: '',
      nextRemindPreview: '',
      syncPhoneNotice: true,
      note: '',
      date: '',
      time: ''
    },
    urineForm: {
      volume: '正常',
      color: '正常浅黄',
      state: '无异常',
      note: '',
      date: '',
      time: ''
    }
  },

  onShow() {
    const elder = app.getElderMode ? app.getElderMode() : false;
    const isCloud = storage.isCloudMode();
    if (app.attachTabBarAutoHide) {
      app.attachTabBarAutoHide(this, (d) => Boolean(d.showModal));
    }
    if (app.syncTabBar) {
      app.syncTabBar(this, { selected: 3, elderMode: elder, hidden: Boolean(this.data.showModal) });
    }
    this.setData({
      elderMode: elder,
      isCloudMode: isCloud,
      todayStr: formatDate(Date.now())
    });
    if (app.globalData.openPlanTab) {
      const requested = app.globalData.openPlanTab;
      app.globalData.openPlanTab = null;
      const mapped = requested === 'plan' ? 'vaccine' : requested;
      this.setData({ activeTab: VALID_TABS.includes(mapped) ? mapped : 'vaccine' });
    }
    this.loadData({ force: false });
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

  onPullDownRefresh() {
    this.loadData({ force: true }).finally(() => {
      wx.stopPullDownRefresh();
    });
  },

  applyPlanData(ctx, plans, allRecords, meta) {
    const opts = meta && typeof meta === 'object' ? meta : {};
    const baby = (ctx && ctx.family && ctx.family.baby) || { name: '', birthDate: '' };
    this._baby = baby;
    this._rawPlans = Array.isArray(plans) ? plans : [];
    this._allRecords = Array.isArray(allRecords) ? allRecords : [];

    this.setData({
      isCloudMode: Boolean(opts.isCloud),
      loading: false,
      hasFamily: true,
      isOfflineSnapshot: opts.isSWRPreview ? false : Boolean(opts.isOfflineSnapshot),
      baby,
      ...this.buildMedicinePresetState(this._allRecords)
    });
    this.processPlans();
    this.processVisitRecords();
    this.processHealthAndMedicineRecords();
    this.processUrineRecords();
    if (this.data.activeTab === 'temp' && !this.data.showModal) {
      this.renderTempCanvas();
    }
  },

  consumePendingIntents() {
    if (app && app.globalData && app.globalData.pendingEditRecordId) {
      const editId = app.globalData.pendingEditRecordId;
      app.globalData.pendingEditRecordId = null;
      const matched = (this._allRecords || []).find((r) => r._id === editId);
      if (matched) {
        let mode = 'temp';
        if (matched.type === 'visit') mode = 'visit';
        else if (matched.type === 'urine') mode = 'urine';
        else if (matched.type === 'health') {
          const p = matched.payload || {};
          mode = p.medicine && !Number(p.temperature) ? 'medicine' : 'temp';
        }
        this.openEditRecord({ currentTarget: { dataset: { id: editId, mode } } });
        return;
      }
      wx.showToast({ title: '该记录已不存在或超出当前加载范围', icon: 'none' });
    }
    if (app && app.globalData && app.globalData.pendingPlanModal) {
      const modalType = app.globalData.pendingPlanModal;
      app.globalData.pendingPlanModal = null;
      this.openModal({ currentTarget: { dataset: { type: modalType } } });
    }
  },

  async loadData(options) {
    const force = !options || options.force !== false;
    const isCloud = storage.isCloudMode();
    const hasPendingIntent = Boolean(
      app && app.globalData && (app.globalData.pendingEditRecordId || app.globalData.pendingPlanModal)
    );

    // 1. 首屏 SWR 秒开：优先从本地快照渲染，避免闪现写死姓名
    if (!this._hasRenderedPlan && storage.getHomeSnapshot) {
      const snap = storage.getHomeSnapshot();
      if (snap && snap.ctx && snap.ctx.family) {
        this._hasRenderedPlan = true;
        this.applyPlanData(snap.ctx, snap.plans || [], snap.records || [], {
          isCloud,
          isOfflineSnapshot: false,
          isSWRPreview: true
        });
      }
    }

    // 2. 30 秒内切回且无跨页写入、无待打开跳转意图时复用内存跳过重复拉取
    const lastMut = storage.getLastMutationTime ? storage.getLastMutationTime() : 0;
    const hasExternalMutation = lastMut > (this._lastSyncedMutationAt || 0);
    if (
      !force &&
      !hasPendingIntent &&
      this._hasRenderedPlan &&
      !hasExternalMutation &&
      !this.data.isOfflineSnapshot &&
      this._lastCloudLoadAt &&
      Date.now() - this._lastCloudLoadAt < 30000
    ) {
      if (this.data.activeTab === 'temp' && !this.data.showModal) {
        this.renderTempCanvas();
      }
      return;
    }

    const seq = (this._loadSeq || 0) + 1;
    this._loadSeq = seq;

    try {
      let fetchErr = null;
      const [ctx, plans, allRecords] = await Promise.all([
        storage.bootstrap(),
        storage.listPlans().catch((err) => { fetchErr = err; return null; }),
        storage.listRecords().catch((err) => { fetchErr = err; return null; })
      ]);
      if (seq !== this._loadSeq) return;

      if (!ctx || !ctx.family) {
        this._hasRenderedPlan = false;
        this._rawPlans = [];
        this._allRecords = [];
        this.setData({
          isCloudMode: isCloud,
          loading: false,
          hasFamily: false,
          isOfflineSnapshot: false
        });
        return;
      }

      if (plans === null && allRecords === null && fetchErr) {
        throw fetchErr;
      }

      const fromOffline = Boolean(isCloud && storage.isOfflineSnapshot && storage.isOfflineSnapshot());
      this._hasRenderedPlan = true;
      this._lastSyncedMutationAt = storage.getLastMutationTime ? storage.getLastMutationTime() : Date.now();
      if (!fromOffline) {
        this._lastCloudLoadAt = Date.now();
      }
      this.applyPlanData(ctx, plans || [], allRecords || [], {
        isCloud,
        isOfflineSnapshot: fromOffline
      });
      this.consumePendingIntents();
    } catch (err) {
      if (seq !== this._loadSeq) return;
      if (!this._hasRenderedPlan) {
        this.setData({ loading: false, isCloudMode: isCloud });
      }
      wx.showToast({ title: (err && err.message) || '加载失败', icon: 'none' });
    }
  },

  switchTab(e) {
    const tab = e.currentTarget.dataset.tab;
    this.setData({ activeTab: tab }, () => {
      if (tab === 'temp' && !this.data.showModal) {
        this.renderTempCanvas();
      }
    });
  },

  toggleLaterVaccines() {
    this.setData({ showLaterVaccines: !this.data.showLaterVaccines });
  },

  toggleLaterCheckups() {
    this.setData({ showLaterCheckups: !this.data.showLaterCheckups });
  },

  toggleShowAllDoneVaccines() {
    const next = !this.data.showAllDoneVaccines;
    const all = this.data.doneVaccines || [];
    this.setData({
      showAllDoneVaccines: next,
      visibleDoneVaccines: next ? all : all.slice(0, DONE_COLLAPSE_LIMIT)
    });
  },

  toggleShowAllDoneCheckups() {
    const next = !this.data.showAllDoneCheckups;
    const all = this.data.doneCheckups || [];
    this.setData({
      showAllDoneCheckups: next,
      visibleDoneCheckups: next ? all : all.slice(0, DONE_COLLAPSE_LIMIT)
    });
  },

  switchTempRange(e) {
    const key = e.currentTarget.dataset.range;
    this._userPickedTempRange = true;
    this.setData({ tempRange: key, tempLimit: PAGE_SIZE }, () => {
      this.processHealthAndMedicineRecords();
      if (this.data.activeTab === 'temp' && !this.data.showModal) {
        this.renderTempCanvas();
      }
    });
  },

  loadMoreVisit() {
    this.setData({ visitLimit: this.data.visitLimit + PAGE_SIZE }, () => {
      this.processVisitRecords();
    });
  },

  loadMoreTemp() {
    this.setData({ tempLimit: this.data.tempLimit + PAGE_SIZE }, () => {
      this.processHealthAndMedicineRecords();
    });
  },

  loadMoreMedicine() {
    this.setData({ medicineLimit: this.data.medicineLimit + PAGE_SIZE }, () => {
      this.processHealthAndMedicineRecords();
    });
  },

  loadMoreUrine() {
    this.setData({ urineLimit: this.data.urineLimit + PAGE_SIZE }, () => {
      this.processUrineRecords();
    });
  },

  goUrineTab() {
    this.setData({ activeTab: 'urine' });
  },

  processPlans() {
    const now = Date.now();
    const notifiedKeys = getNotifiedKeys();
    const list = (this._rawPlans || []).map((p) => {
      const cd = getPlanCountdown(p.dueDate, p.status, now);
      return {
        ...p,
        countdownText: cd.text,
        badgeClass: cd.badgeClass,
        daysDiff: cd.daysDiff,
        phoneNotified: notifiedKeys.includes(getPlanNoticeKey(p._id, p.dueDate))
      };
    });

    const vaccines = list.filter((p) => p.category !== '体检');
    const checkups = list.filter((p) => p.category === '体检');

    const sortPending = (arr) =>
      arr.filter((p) => p.status !== 'done').sort((a, b) => a.daysDiff - b.daysDiff);
    const sortDone = (arr) =>
      arr.filter((p) => p.status === 'done').sort((a, b) => ((a.doneDate || a.dueDate) < (b.doneDate || b.dueDate) ? 1 : -1));

    const pendingV = sortPending(vaccines);
    const pendingC = sortPending(checkups);
    const doneV = sortDone(vaccines);
    const doneC = sortDone(checkups);

    this.setData({
      pendingVaccinesCount: pendingV.length,
      urgentVaccines: pendingV.filter((p) => p.daysDiff <= 7),
      laterVaccines: pendingV.filter((p) => p.daysDiff > 7),
      doneVaccines: doneV,
      visibleDoneVaccines: this.data.showAllDoneVaccines ? doneV : doneV.slice(0, DONE_COLLAPSE_LIMIT),

      pendingCheckupsCount: pendingC.length,
      urgentCheckups: pendingC.filter((p) => p.daysDiff <= 7),
      laterCheckups: pendingC.filter((p) => p.daysDiff > 7),
      doneCheckups: doneC,
      visibleDoneCheckups: this.data.showAllDoneCheckups ? doneC : doneC.slice(0, DONE_COLLAPSE_LIMIT)
    });
  },

  openPlanHistory(e) {
    const category = (e && e.currentTarget && e.currentTarget.dataset && e.currentTarget.dataset.category) || 'all';
    wx.navigateTo({ url: `/pages/history/history?category=${encodeURIComponent(category)}` });
  },

  buildMedicinePresetState(seedRecords) {
    const items = storage.getMedicinePresetItems(seedRecords);
    const nameSet = new Set(items.map((it) => it && it.name));
    const defaults = (config.MEDICINE_PRESETS || []).filter((n) => n && n !== '其他');
    const hasRemovedDefaultMeds = defaults.some((n) => !nameSet.has(n));
    return {
      medicinePresetItems: items,
      hasRemovedDefaultMeds
    };
  },

  onSelectVisitDeptFilter(e) {
    const dept = e.currentTarget.dataset.val || '';
    const next = this.data.visitFilterDept === dept ? '' : dept;
    this.setData({ visitFilterDept: next, visitLimit: PAGE_SIZE }, () => {
      this.processVisitRecords();
    });
  },

  onSelectVisitHospitalFilter(e) {
    const hospital = e.currentTarget.dataset.val || '';
    const next = this.data.visitFilterHospital === hospital ? '' : hospital;
    this.setData({ visitFilterHospital: next, visitLimit: PAGE_SIZE }, () => {
      this.processVisitRecords();
    });
  },

  clearVisitFilters() {
    this.setData({ visitFilterDept: '', visitFilterHospital: '', visitLimit: PAGE_SIZE }, () => {
      this.processVisitRecords();
    });
  },

  processVisitRecords() {
    const now = Date.now();
    const raw = (this._allRecords || [])
      .filter((r) => r.type === 'visit')
      .sort((a, b) => b.recordTime - a.recordTime);

    const mapped = raw.map((r) => {
      const p = r.payload || {};
      return {
        _id: r._id,
        recordTime: r.recordTime,
        dateStr: formatDate(r.recordTime),
        hospital: p.hospital || '医院就诊',
        department: p.department || '儿内科',
        diagnosis: p.diagnosis || '',
        note: p.note || '',
        followUpDate: p.followUpDate || '',
        photos: Array.isArray(p.photos) ? p.photos.filter(Boolean) : [],
        timeText: formatTime(r.recordTime),
        fullTimeText: formatDateTime(r.recordTime),
        creatorRole: r.creatorRole || '家人'
      };
    });

    const seenHospitals = new Set();
    const hospitalHistory = [];
    const seenDepts = new Set();
    const visitDeptOptions = [];
    mapped.forEach((it) => {
      const h = String(it.hospital || '').trim();
      if (h && !seenHospitals.has(h)) {
        seenHospitals.add(h);
        hospitalHistory.push(h);
      }
      const d = String(it.department || '').trim();
      if (d && !seenDepts.has(d)) {
        seenDepts.add(d);
        visitDeptOptions.push(d);
      }
    });

    const visitFilterDept = seenDepts.has(this.data.visitFilterDept) ? this.data.visitFilterDept : '';
    const visitFilterHospital = seenHospitals.has(this.data.visitFilterHospital) ? this.data.visitFilterHospital : '';
    const filtered = mapped.filter((it) => {
      if (visitFilterDept && it.department !== visitFilterDept) return false;
      if (visitFilterHospital && it.hospital !== visitFilterHospital) return false;
      return true;
    });

    const grouped = groupRecordsByDate(filtered, this.data.visitLimit, now);
    const visiblePhotos = [];
    grouped.groups.forEach((g) => {
      (g.items || []).forEach((it) => {
        (it.photos || []).forEach((u) => {
          if (u) visiblePhotos.push(u);
        });
      });
    });
    this.setData({
      hospitalHistory,
      visitDeptOptions,
      visitFilterDept,
      visitFilterHospital,
      visitGroups: grouped.groups,
      visitTotal: mapped.length,
      visitFilteredTotal: grouped.total,
      visitHasMore: grouped.hasMore,
      visitRemaining: grouped.remaining
    });
    this.resolveVisitPhotoUrls(visiblePhotos);
  },

  async resolveVisitPhotoUrls(urls) {
    const list = Array.from(new Set((urls || []).map((u) => String(u || '').trim()).filter(Boolean)));
    if (list.length === 0) return;
    if (!this._visitPhotoUrlCache) this._visitPhotoUrlCache = {};

    const nextUrlMap = { ...(this.data.visitPhotoUrlMap || {}) };
    let urlChanged = false;
    const needCloudResolve = [];
    list.forEach((raw) => {
      if (!raw.startsWith('cloud://')) {
        if (nextUrlMap[raw] !== raw) {
          nextUrlMap[raw] = raw;
          urlChanged = true;
        }
      } else if (this._visitPhotoUrlCache[raw]) {
        if (nextUrlMap[raw] !== this._visitPhotoUrlCache[raw]) {
          nextUrlMap[raw] = this._visitPhotoUrlCache[raw];
          urlChanged = true;
        }
      } else {
        needCloudResolve.push(raw);
      }
    });
    if (urlChanged) {
      this.setData({ visitPhotoUrlMap: nextUrlMap });
    }
    if (needCloudResolve.length === 0) return;

    try {
      const resolvedList = await storage.resolveTempFileUrls(needCloudResolve);
      const updatedUrlMap = { ...(this.data.visitPhotoUrlMap || {}) };
      const updatedBrokenMap = { ...(this.data.visitPhotoBrokenMap || {}) };
      let hasUrlUpdate = false;
      let hasBrokenUpdate = false;
      needCloudResolve.forEach((raw, idx) => {
        const resolved = resolvedList && resolvedList[idx];
        if (resolved && !String(resolved).startsWith('cloud://')) {
          this._visitPhotoUrlCache[raw] = resolved;
          updatedUrlMap[raw] = resolved;
          hasUrlUpdate = true;
          if (updatedBrokenMap[raw]) {
            delete updatedBrokenMap[raw];
            hasBrokenUpdate = true;
          }
        } else {
          updatedBrokenMap[raw] = true;
          hasBrokenUpdate = true;
        }
      });
      const patch = {};
      if (hasUrlUpdate) patch.visitPhotoUrlMap = updatedUrlMap;
      if (hasBrokenUpdate) patch.visitPhotoBrokenMap = updatedBrokenMap;
      if (Object.keys(patch).length > 0) {
        this.setData(patch);
      }
    } catch (e) {
      const updatedBrokenMap = { ...(this.data.visitPhotoBrokenMap || {}) };
      needCloudResolve.forEach((raw) => {
        updatedBrokenMap[raw] = true;
      });
      this.setData({ visitPhotoBrokenMap: updatedBrokenMap });
    }
  },

  onVisitPhotoError(e) {
    const raw = e && e.currentTarget && e.currentTarget.dataset && e.currentTarget.dataset.raw;
    if (!raw) return;
    if (this._visitPhotoUrlCache && this._visitPhotoUrlCache[raw]) {
      delete this._visitPhotoUrlCache[raw];
    }
    const updatedBrokenMap = { ...(this.data.visitPhotoBrokenMap || {}) };
    updatedBrokenMap[raw] = true;
    this.setData({ visitPhotoBrokenMap: updatedBrokenMap });
  },

  getFilteredHealthByRange(raw, rangeKey, now) {
    const rangeObj = TEMP_RANGES.find((r) => r.key === rangeKey) || TEMP_RANGES[3];
    if (!rangeObj.ms) return { list: raw.slice(), rangeObj };
    const cutoff = now - rangeObj.ms;
    return {
      list: raw.filter((r) => r.recordTime >= cutoff),
      rangeObj
    };
  },

  processHealthAndMedicineRecords() {
    const now = Date.now();
    const raw = (this._allRecords || [])
      .filter((r) => r.type === 'health')
      .sort((a, b) => b.recordTime - a.recordTime);

    this._rawHealth = raw;

    // 退烧药独立安全计时 + 24小时限次统计
    const medAnalysis = analyzeAntipyretics(raw, now);

    // 体温时间范围自动回退：首次打开若近3天无数据但历史有数据，自动切到全部
    let activeRangeKey = this.data.tempRange || '3d';
    let { list: rangedHealth, rangeObj } = this.getFilteredHealthByRange(raw, activeRangeKey, now);
    const hasAnyTempAll = raw.some(
      (r) => r.payload && (Number(r.payload.temperature) > 0 || (Array.isArray(r.payload.symptoms) && r.payload.symptoms.length > 0))
    );
    const hasTempInRange = rangedHealth.some(
      (r) => r.payload && (Number(r.payload.temperature) > 0 || (Array.isArray(r.payload.symptoms) && r.payload.symptoms.length > 0))
    );
    if (!this._userPickedTempRange && activeRangeKey !== 'all' && !hasTempInRange && hasAnyTempAll) {
      activeRangeKey = 'all';
      const fallback = this.getFilteredHealthByRange(raw, 'all', now);
      rangedHealth = fallback.list;
      rangeObj = fallback.rangeObj;
    }

    this._rangedHealth = rangedHealth;

    const allTempRecords = raw.filter(
      (r) => r.payload && (Number(r.payload.temperature) > 0 || (Array.isArray(r.payload.symptoms) && r.payload.symptoms.length > 0))
    );
    const rangedTempRecords = rangedHealth.filter(
      (r) => r.payload && (Number(r.payload.temperature) > 0 || (Array.isArray(r.payload.symptoms) && r.payload.symptoms.length > 0))
    );

    let nursingCard = {
      hasData: false,
      latestTempText: '--',
      levelLabel: '暂无数据',
      levelColor: '#8C857B',
      levelBg: '#F3EFE9',
      advice: '点击右上角“+ 记体温”即可记录体温并绘制变化曲线',
      showRedFlag: false,
      medText: medAnalysis.medText,
      medWarn: medAnalysis.medWarn,
      antipyreticStats: medAnalysis.antipyreticStats
    };

    if (allTempRecords.length > 0) {
      const latestWithTemp = allTempRecords.find((r) => Number(r.payload.temperature) > 0) || allTempRecords[0];
      const tempVal = Number(latestWithTemp.payload && latestWithTemp.payload.temperature) || 0;
      const isRecent48h =
        now - Number(latestWithTemp.recordTime || 0) >= 0 &&
        now - Number(latestWithTemp.recordTime || 0) <= 48 * 3600000;
      const tInfo = classifyTemp(tempVal);
      const methodSuffix = latestWithTemp.payload && latestWithTemp.payload.tempMethod ? ` · ${latestWithTemp.payload.tempMethod}` : '';
      const timeTag = isRecent48h
        ? formatRelativeDuration(latestWithTemp.recordTime, now).text
        : formatDate(latestWithTemp.recordTime);
      if (isRecent48h) {
        nursingCard = {
          hasData: true,
          latestTempText: tempVal > 0 ? `${tempVal.toFixed(1)}℃${methodSuffix}` : '症状观察',
          levelLabel: tempVal > 0 ? `${tInfo.label}（${timeTag}）` : `症状记录（${timeTag}）`,
          levelColor: tInfo.color,
          levelBg: tInfo.bgColor,
          advice: tInfo.advice,
          showRedFlag: tempVal >= 37.3,
          medText: medAnalysis.medText,
          medWarn: medAnalysis.medWarn,
          antipyreticStats: medAnalysis.antipyreticStats
        };
      } else {
        nursingCard = {
          hasData: true,
          latestTempText: tempVal > 0 ? `上次 ${tempVal.toFixed(1)}℃` : '近期无发热',
          levelLabel: `${timeTag}`,
          levelColor: '#5DBB8A',
          levelBg: '#EAF8F0',
          advice: '近 48 小时暂无体温异常或发热记录，宝宝体温平稳。',
          showRedFlag: false,
          medText: medAnalysis.medText,
          medWarn: medAnalysis.medWarn,
          antipyreticStats: medAnalysis.antipyreticStats
        };
      }
    }

    const mappedTemp = rangedTempRecords.map((r) => {
      const p = r.payload || {};
      const tempVal = Number(p.temperature);
      const tInfo = classifyTemp(tempVal);
      return {
        _id: r._id,
        recordTime: r.recordTime,
        dateStr: formatDate(r.recordTime),
        tempText: tempVal > 0 ? `${tempVal.toFixed(1)}℃` : '',
        tempMethod: p.tempMethod || '',
        levelLabel: tempVal > 0 ? tInfo.label : '症状记录',
        levelColor: tInfo.color,
        levelBg: tInfo.bgColor,
        symptomsText: Array.isArray(p.symptoms) ? p.symptoms.join('、') : '',
        medicineText: p.medicine ? `${p.medicine}${p.dosage ? ' ' + p.dosage : ''}` : '',
        note: p.note || '',
        timeText: formatTime(r.recordTime),
        creatorRole: r.creatorRole || '家人'
      };
    });

    const notifiedKeys = getNotifiedKeys();
    const mappedMed = raw
      .filter((r) => r.payload && r.payload.medicine)
      .map((r) => {
        const p = r.payload || {};
        const tempVal = Number(p.temperature);
        const nextRemindAt = Number(p.nextRemindAt) || 0;
        const hasUpcomingRemind = nextRemindAt > now;
        const noticeKey = getMedNoticeKey(r._id, nextRemindAt);
        return {
          _id: r._id,
          recordTime: r.recordTime,
          dateStr: formatDate(r.recordTime),
          medicine: p.medicine,
          dosage: p.dosage || '',
          tempText: tempVal > 0 ? `${tempVal.toFixed(1)}℃` : '',
          nextRemindAt,
          hasUpcomingRemind,
          nextRemindText: hasUpcomingRemind ? formatUpcomingRemindText(nextRemindAt, now) : '',
          phoneNotified: notifiedKeys.includes(noticeKey),
          note: p.note || '',
          timeText: formatTime(r.recordTime),
          creatorRole: r.creatorRole || '家人'
        };
      });

    const tempGrouped = groupRecordsByDate(mappedTemp, this.data.tempLimit, now);
    const medGrouped = groupRecordsByDate(mappedMed, this.data.medicineLimit, now);
    const hasTempChartPoints = rangedHealth.some((r) => r.payload && Number(r.payload.temperature) > 0);

    this.setData({
      tempRange: activeRangeKey,
      tempRangeLabel: rangeObj.label,
      hasTempChartPoints,
      ...(hasTempChartPoints ? {} : { tempChartImg: '' }),
      nursingCard,
      medicineCard: {
        medText: medAnalysis.medText,
        medWarn: medAnalysis.medWarn,
        antipyreticStats: medAnalysis.antipyreticStats
      },
      tempGroups: tempGrouped.groups,
      tempTotal: tempGrouped.total,
      tempHasMore: tempGrouped.hasMore,
      tempRemaining: tempGrouped.remaining,
      medicineGroups: medGrouped.groups,
      medicineTotal: medGrouped.total,
      medicineHasMore: medGrouped.hasMore,
      medicineRemaining: medGrouped.remaining
    });
  },

  processUrineRecords() {
    const now = Date.now();
    const todayStr = formatDate(now);
    const raw = (this._allRecords || [])
      .filter((r) => r.type === 'urine')
      .sort((a, b) => b.recordTime - a.recordTime);

    this._rawUrine = raw;

    const todayList = raw.filter((r) => formatDate(r.recordTime) === todayStr);
    const count24h = raw.filter((r) => now - r.recordTime >= 0 && now - r.recordTime <= 24 * 3600000).length;
    const latest = raw[0] || null;
    const evalRes = evaluateUrineAlert({
      latest,
      allRecords: this._allRecords || [],
      nowTs: now
    });

    const mapped = raw.map((r) => {
      const p = r.payload || {};
      const isAlert =
        p.volume === '偏少' ||
        p.volume === '明显减少/无尿' ||
        p.color === '深黄/茶色' ||
        p.color === '异常色' ||
        p.state === '排尿哭闹';
      return {
        _id: r._id,
        recordTime: r.recordTime,
        dateStr: formatDate(r.recordTime),
        volume: p.volume || '正常',
        color: p.color || '正常浅黄',
        state: p.state || '无异常',
        note: p.note || '',
        isAlert,
        timeText: formatTime(r.recordTime),
        creatorRole: r.creatorRole || '家人'
      };
    });

    const grouped = groupRecordsByDate(mapped, this.data.urineLimit, now);
    this.setData({
      urineSummary: {
        todayCount: todayList.length,
        count24h,
        lastAgoText: evalRes.lastAgoText,
        latestDesc: evalRes.latestDesc,
        needAttention: evalRes.needAttention,
        alertText: evalRes.alertText,
        staleHint: evalRes.staleHint
      },
      urineGroups: grouped.groups,
      urineTotal: grouped.total,
      urineHasMore: grouped.hasMore,
      urineRemaining: grouped.remaining
    });
  },

  async onQuickUrineNormal() {
    if (!this.guardFamilyReady() || this._submitting) return;
    this._submitting = true;
    this.setData({ submitting: true });
    wx.showLoading({ title: '记录中...', mask: true });
    try {
      await storage.addRecord({
        type: 'urine',
        recordTime: Date.now(),
        payload: {
          volume: '正常',
          color: '正常浅黄',
          state: '无异常',
          note: '快捷打卡'
        }
      });
      wx.hideLoading();
      wx.showToast({ title: '已记录正常排尿', icon: 'success' });
      this.loadData({ force: true });
    } catch (err) {
      wx.hideLoading();
      wx.showToast({ title: (err && err.message) || '记录失败', icon: 'none' });
    } finally {
      this._submitting = false;
      this.setData({ submitting: false });
    }
  },

  renderTempCanvas() {
    if (this.data.activeTab !== 'temp' || this.data.showModal) return;
    if (!this.data.hasTempChartPoints) {
      if (this.data.tempChartImg) {
        this.setData({ tempChartImg: '' });
      }
      return;
    }
    const seq = (this._tempChartSeq = (this._tempChartSeq || 0) + 1);
    const drawNow = () => {
      if (seq !== this._tempChartSeq || this.data.activeTab !== 'temp' || this.data.showModal) return;
      const query = wx.createSelectorQuery().in(this);
      query
        .select('#tempChart')
        .fields({ node: true, size: true })
        .exec((res) => {
          if (seq !== this._tempChartSeq || this.data.activeTab !== 'temp' || this.data.showModal) return;
          if (!res || !res[0] || !res[0].node) return;
          const { node, width, height } = res[0];
          const drawW = width || 320;
          const drawH = height || 180;
          drawTempChart(node, drawW, drawH, this._rangedHealth || this._rawHealth || [], {
            elderMode: this.data.elderMode
          });
          if (typeof wx.canvasToTempFilePath === 'function') {
            setTimeout(() => {
              if (seq !== this._tempChartSeq || this.data.activeTab !== 'temp' || this.data.showModal) return;
              wx.canvasToTempFilePath({
                canvas: node,
                success: (r) => {
                  if (seq !== this._tempChartSeq || this.data.activeTab !== 'temp' || this.data.showModal) return;
                  if (r && r.tempFilePath) {
                    this.setData({ tempChartImg: r.tempFilePath });
                  }
                },
                fail: () => {}
              });
            }, 80);
          }
        });
    };

    if (this.data.tempChartImg) {
      this.setData({ tempChartImg: '' }, () => {
        setTimeout(drawNow, 30);
      });
    } else {
      drawNow();
    }
  },

  openMedicalSummaryPreview(source, rangeLabel, cutoff) {
    const allRecs = this._allRecords || [];
    const urines = (this._rawUrine || []).filter((u) => !cutoff || u.recordTime >= cutoff).slice(0, 10);
    const stools = allRecs
      .filter((r) => r && r.type === 'poop' && (!cutoff || r.recordTime >= cutoff))
      .sort((a, b) => b.recordTime - a.recordTime)
      .slice(0, 10);
    const weightInfo = getLatestWeightKg(allRecs, this._baby);
    const latestWeightText = weightInfo
      ? `${weightInfo.weightKg}kg（${weightInfo.dateStr || weightInfo.source}）`
      : '';
    const allergySum = buildAllergySummary(allRecs, this._baby && this._baby.allergies);
    const allergyText = allergySum && allergySum.summaryNamesText ? allergySum.summaryNamesText : '暂无记录';

    const summary = buildMedicalSummary(this._baby, source, {
      rangeLabel,
      urineRecords: urines,
      stoolRecords: stools,
      latestWeightText,
      allergyText
    });
    this._medicalSummaryOrigin = summary;
    this._formSnapshot = '';
    this.setData({
      showModal: 'medicalSummary',
      medicalSummaryText: summary,
      medicalSummaryRangeLabel: rangeLabel
    });
  },

  copyMedicalSummary() {
    const ranged = this._rangedHealth || [];
    const allHealth = this._rawHealth || [];
    if (ranged.length > 0) {
      const rangeObj = TEMP_RANGES.find((r) => r.key === this.data.tempRange);
      const cutoff = rangeObj && rangeObj.ms ? Date.now() - rangeObj.ms : 0;
      this.openMedicalSummaryPreview(ranged, this.data.tempRangeLabel, cutoff);
      return;
    }
    if (allHealth.length === 0) {
      wx.showToast({ title: '暂无体温或用药记录可导出', icon: 'none' });
      return;
    }
    wx.showModal({
      title: `${this.data.tempRangeLabel}暂无记录`,
      content: `当前所选「${this.data.tempRangeLabel}」内没有体温或用药记录，是否改为导出全部历史病程摘要？`,
      confirmText: '导出全部历史',
      cancelText: '取消',
      success: (res) => {
        if (res.confirm) {
          this.openMedicalSummaryPreview(allHealth, '全部历史', 0);
        }
      }
    });
  },

  onMedicalSummaryInput(e) {
    this.setData({ medicalSummaryText: e.detail.value });
  },

  onResetMedicalSummary() {
    this.setData({ medicalSummaryText: this._medicalSummaryOrigin || '' });
  },

  confirmCopyMedicalSummary() {
    const text = String(this.data.medicalSummaryText || '').trim();
    if (!text) {
      return wx.showToast({ title: '摘要内容不能为空', icon: 'none' });
    }
    wx.setClipboardData({
      data: text,
      success: () => {
        wx.showToast({ title: `已复制${this.data.medicalSummaryRangeLabel}病情摘要`, icon: 'success' });
        this.forceCloseModal();
      },
      fail: () => {
        wx.showToast({ title: '复制失败，请长按文本框手动复制', icon: 'none' });
      }
    });
  },

  importStandardPlans() {
    if (!this.guardFamilyReady()) return;
    const birthDate = this._baby && this._baby.birthDate;
    if (!birthDate) {
      return wx.showToast({ title: '请先在“家庭”页设置宝宝出生日期', icon: 'none' });
    }
    const existingSet = new Set((this._rawPlans || []).map((p) => String(p.title || '').trim()));
    const targetCategory = this.data.activeTab === 'checkup' ? '体检' : '疫苗';
    const rawList = generatePlansForBaby(birthDate).filter((item) => item.category === targetCategory);

    const previewList = rawList.map((item, idx) => {
      const exists = existingSet.has(String(item.title || '').trim());
      const isPastAge = Boolean(item.isPastAge);
      return {
        idx,
        category: item.category,
        title: item.title,
        targetMonth: item.targetMonth,
        monthLabel: item.targetMonth === 0 ? '出生' : `${item.targetMonth}月龄`,
        dueDate: item.dueDate,
        note: item.note,
        status: 'pending',
        doneDate: '',
        isPastAge,
        creatorRole: '系统标准',
        source: 'standard',
        alreadyExists: exists,
        checked: !exists && !isPastAge
      };
    });

    const selectedCount = previewList.filter((it) => it.checked && !it.alreadyExists).length;
    const hasPastAge = previewList.some((it) => it.isPastAge && !it.alreadyExists);
    this.setData({
      showModal: 'standardImport',
      standardImportSource: 'standard',
      standardHasPastAge: hasPastAge,
      standardImportFilter: targetCategory,
      standardImportList: previewList,
      standardSelectedCount: selectedCount
    });
  },

  setStandardImportFilter(e) {
    const filter = e.currentTarget.dataset.filter || 'all';
    this.setData({ standardImportFilter: filter });
  },

  toggleStandardImportItem(e) {
    const idx = Number(e.currentTarget.dataset.idx);
    const list = (this.data.standardImportList || []).slice();
    const target = list[idx];
    if (!target || target.alreadyExists) return;
    list[idx] = { ...target, checked: !target.checked };
    const selectedCount = list.filter((it) => it.checked && !it.alreadyExists).length;
    this.setData({
      standardImportList: list,
      standardSelectedCount: selectedCount
    });
  },

  toggleStandardImportItemStatus(e) {
    const idx = Number(e.currentTarget.dataset.idx);
    const list = (this.data.standardImportList || []).slice();
    const target = list[idx];
    if (!target || target.alreadyExists) return;
    const nextStatus = target.status === 'done' ? 'pending' : 'done';
    list[idx] = {
      ...target,
      status: nextStatus,
      doneDate: nextStatus === 'done' ? target.dueDate : '',
      checked: nextStatus === 'done' ? true : target.checked
    };
    const selectedCount = list.filter((it) => it.checked && !it.alreadyExists).length;
    this.setData({
      standardImportList: list,
      standardSelectedCount: selectedCount
    });
  },

  onChangeStandardImportDate(e) {
    const idx = Number(e.currentTarget.dataset.idx);
    const nextDate = e.detail.value;
    if (!nextDate) return;
    const list = (this.data.standardImportList || []).slice();
    const target = list[idx];
    if (!target || target.alreadyExists) return;
    list[idx] = {
      ...target,
      dueDate: nextDate,
      doneDate: target.status === 'done' ? nextDate : target.doneDate
    };
    this.setData({ standardImportList: list });
  },

  selectAllStandardImport() {
    const filter = this.data.standardImportFilter || 'all';
    const list = (this.data.standardImportList || []).map((it) => {
      if (it.alreadyExists) return it;
      if (filter === 'all' || it.category === filter) {
        return { ...it, checked: true };
      }
      return it;
    });
    const selectedCount = list.filter((it) => it.checked && !it.alreadyExists).length;
    this.setData({
      standardImportList: list,
      standardSelectedCount: selectedCount
    });
  },

  clearAllStandardImport() {
    const list = (this.data.standardImportList || []).map((it) => ({ ...it, checked: false }));
    this.setData({
      standardImportList: list,
      standardSelectedCount: 0
    });
  },

  async submitStandardImport() {
    if (this._submitting) return;
    const selected = (this.data.standardImportList || []).filter((it) => it.checked && !it.alreadyExists);
    if (selected.length === 0) {
      return wx.showToast({ title: '请至少勾选一项未导入的计划', icon: 'none' });
    }
    const isOptional = this.data.standardImportSource === 'optional';
    const now = Date.now();
    const plans = selected.map((it) => ({
      _id: `${isOptional ? 'plan_opt' : 'plan_std'}_${it.targetMonth}_${it.idx}_${now}`,
      category: it.category,
      title: it.title,
      targetMonth: it.targetMonth,
      dueDate: it.dueDate,
      status: it.status,
      doneDate: it.status === 'done' ? it.doneDate || it.dueDate : '',
      note: it.note,
      creatorRole: it.creatorRole || (isOptional ? '二类推荐' : '系统标准'),
      source: it.source || (isOptional ? 'optional' : 'standard'),
      createdAt: now
    }));
    this._submitting = true;
    this.setData({ submitting: true });
    wx.showLoading({ title: '正在导入已选计划...', mask: true });
    try {
      await storage.batchInitPlans(plans);
      wx.hideLoading();
      this.forceCloseModal();
      wx.showToast({ title: `已导入 ${plans.length} 项计划`, icon: 'success' });
      this.loadData({ force: true });
    } catch (err) {
      wx.hideLoading();
      wx.showToast({ title: (err && err.message) || '导入失败', icon: 'none' });
    } finally {
      this._submitting = false;
      this.setData({ submitting: false });
    }
  },

  openOptionalVaccineModal() {
    if (!this.guardFamilyReady()) return;
    const now = Date.now();
    const existingSet = new Set((this._rawPlans || []).map((p) => String(p.title || '').trim()));
    const groupDoneMap = {};
    const progressMap = {};
    OPTIONAL_VACCINE_GROUPS.forEach((g) => {
      const doses = g.doses || [];
      const total = doses.length;
      const imported = doses.filter((d) => existingSet.has(getOptionalDoseTitle(g.key, d, now))).length;
      const allDone = total > 0 && imported === total;
      groupDoneMap[g.key] = allDone;
      progressMap[g.key] = {
        imported,
        total,
        allDone,
        partial: imported > 0 && imported < total,
        label: allDone ? '已导入' : imported > 0 ? `已导入 ${imported}/${total} 剂` : ''
      };
    });
    const curKeys = this.data.selectedOptionalKeys || [];
    const map = {};
    curKeys.forEach((k) => {
      if (!groupDoneMap[k]) map[k] = true;
    });
    const cleanKeys = Object.keys(map);
    this.setData({
      showModal: 'optionalVaccine',
      selectedOptionalKeys: cleanKeys,
      selectedOptionalMap: map,
      optionalExistingTitleMap: groupDoneMap,
      optionalProgressMap: progressMap
    });
  },

  toggleOptionalVaccineKey(e) {
    const key = e.currentTarget.dataset.key;
    if (!key) return;
    const map = { ...(this.data.selectedOptionalMap || {}) };
    if (map[key]) {
      delete map[key];
    } else {
      map[key] = true;
    }
    const keys = OPTIONAL_VACCINE_GROUPS.map((g) => g.key).filter((k) => Boolean(map[k]));
    this.setData({
      selectedOptionalKeys: keys,
      selectedOptionalMap: map
    });
  },

  async submitOptionalVaccines() {
    if (this._submitting) return;
    const map = this.data.selectedOptionalMap || {};
    const keys = OPTIONAL_VACCINE_GROUPS.map((g) => g.key).filter((k) => Boolean(map[k]));
    if (keys.length === 0) {
      return wx.showToast({ title: '请至少选择一种二类疫苗', icon: 'none' });
    }
    const birthDate = (this._baby && this._baby.birthDate) || '';
    const needsBirthDate = OPTIONAL_VACCINE_GROUPS.some(
      (g) => keys.includes(g.key) && (g.doses || []).some((d) => d.relativeDays == null)
    );
    if (!birthDate && needsBirthDate) {
      wx.showModal({
        title: '请先设置宝宝出生日期',
        content: '所选二类疫苗需根据出生日期推算建议接种月龄，请先前往「家庭」页设置宝宝出生日期。',
        confirmText: '去设置',
        success: (res) => {
          if (res.confirm) {
            this.setData({ showModal: '' });
            wx.switchTab({ url: '/pages/family/family' });
          }
        }
      });
      return;
    }
    const existingSet = new Set((this._rawPlans || []).map((p) => String(p.title || '').trim()));
    const rawList = generateOptionalVaccinePlans(birthDate, keys);
    // 展示挑选预览弹窗，让家长核对每一针的日期与「待接种 / 已接种」状态，绝不默认捏造已接种日期
    const previewList = rawList.map((item, idx) => {
      const exists = existingSet.has(String(item.title || '').trim());
      return {
        idx,
        category: item.category,
        title: item.title,
        targetMonth: item.targetMonth,
        monthLabel: item.targetMonth > 0 ? `${item.targetMonth}月龄` : '本季',
        dueDate: item.dueDate,
        note: item.note,
        status: 'pending',
        doneDate: '',
        isPastAge: false,
        creatorRole: item.creatorRole || '二类推荐',
        source: 'optional',
        alreadyExists: exists,
        checked: !exists
      };
    });
    const selectedCount = previewList.filter((it) => it.checked && !it.alreadyExists).length;
    if (selectedCount === 0) {
      return wx.showToast({ title: '所选二类疫苗均已导入过', icon: 'none' });
    }
    this.setData({
      showModal: 'standardImport',
      standardImportSource: 'optional',
      standardHasPastAge: false,
      standardImportFilter: '疫苗',
      standardImportList: previewList,
      standardSelectedCount: selectedCount
    });
  },

  openCompletePlanModal(e) {
    if (!this.guardFamilyReady()) return;
    const id = e.currentTarget.dataset.id;
    const target = (this._rawPlans || []).find((p) => p._id === id);
    if (!target) return;
    const completePlanForm = {
      id: target._id,
      category: target.category || '疫苗',
      title: target.title || '',
      doneDate: formatDate(Date.now()),
      note: target.note || '',
      weightKg: '',
      heightCm: '',
      headCm: ''
    };
    this._formSnapshot = JSON.stringify(completePlanForm);
    this.setData({
      todayStr: formatDate(Date.now()),
      showModal: 'completePlan',
      completePlanForm
    });
  },

  onCompletePlanInput(e) {
    this.setData({ [`completePlanForm.${e.currentTarget.dataset.field}`]: e.detail.value });
  },

  onGoGrowthFromComplete() {
    wx.showModal({
      title: '前往查看生长曲线？',
      content: '当前未确认的儿保完成弹窗将会关闭，确定前往「喂养 → 生长曲线」吗？',
      confirmText: '前往查看',
      cancelText: '留在此页',
      success: (res) => {
        if (res.confirm) {
          this.forceCloseModal();
          app.globalData.openHealthTab = 'growth';
          wx.switchTab({ url: '/pages/health/health' });
        }
      }
    });
  },

  async submitCompletePlan() {
    if (!this.guardFamilyReady() || this._submitting) return;
    const f = this.data.completePlanForm;
    if (!f.id) return;

    const wRaw = String(f.weightKg || '').trim();
    const hRaw = String(f.heightCm || '').trim();
    const hdRaw = String(f.headCm || '').trim();
    const hasGrowthInput = f.category === '体检' && Boolean(wRaw || hRaw || hdRaw);
    const weightKg = wRaw ? Number(wRaw) : null;
    const heightCm = hRaw ? Number(hRaw) : null;
    const headCm = hdRaw ? Number(hdRaw) : null;
    if (wRaw && (!Number.isFinite(weightKg) || weightKg <= 0 || weightKg > 50)) {
      return wx.showToast({ title: '请填写有效的体重（0~50kg）', icon: 'none' });
    }
    if (hRaw && (!Number.isFinite(heightCm) || heightCm < 30 || heightCm > 160)) {
      return wx.showToast({ title: '请填写有效的身高（30~160cm）', icon: 'none' });
    }
    if (hdRaw && (!Number.isFinite(headCm) || headCm < 20 || headCm > 70)) {
      return wx.showToast({ title: '请填写有效的头围（20~70cm）', icon: 'none' });
    }

    const doneDate = f.doneDate || formatDate(Date.now());
    this._submitting = true;
    this.setData({ submitting: true });
    wx.showLoading({ title: '保存中...', mask: true });
    try {
      await storage.updatePlan({
        id: f.id,
        status: 'done',
        doneDate,
        note: (f.note || '').trim()
      });
      if (hasGrowthInput) {
        await storage.addRecord({
          type: 'growth',
          recordTime: parseDateTimeInputs(doneDate, '10:00'),
          payload: {
            weightKg,
            heightCm,
            headCm,
            note: `${f.title} 儿保同步`
          }
        });
      }
      wx.hideLoading();
      this.forceCloseModal();
      wx.showToast({
        title: hasGrowthInput
          ? '已完成儿保并同步生长曲线'
          : f.category === '体检'
            ? '已标记完成儿保'
            : '已标记完成接种',
        icon: 'success'
      });
      await this.loadData({ force: true });
    } catch (err) {
      wx.hideLoading();
      wx.showToast({ title: (err && err.message) || '操作失败', icon: 'none' });
    } finally {
      this._submitting = false;
      this.setData({ submitting: false });
    }
  },

  async togglePlanStatus(e) {
    if (!this.guardFamilyReady() || this._submitting) return;
    const id = e.currentTarget.dataset.id;
    const target = (this._rawPlans || []).find((p) => p._id === id);
    if (!id || !target) return;
    if (target.status === 'done') {
      const confirmed = await new Promise((resolve) => {
        wx.showModal({
          title: '恢复为待办状态？',
          content: `将取消「${target.title}」的已完成标记并清空完成日期，确定吗？`,
          confirmText: '确认恢复',
          confirmColor: '#E06E38',
          success: (res) => resolve(Boolean(res.confirm)),
          fail: () => resolve(false)
        });
      });
      if (!confirmed) return;
    }
    this._submitting = true;
    try {
      await storage.togglePlan(id);
      wx.showToast({ title: target.status === 'done' ? '已恢复为待办' : '已标记完成', icon: 'success' });
      this.loadData({ force: true });
    } catch (err) {
      wx.showToast({ title: (err && err.message) || '操作失败', icon: 'none' });
    } finally {
      this._submitting = false;
    }
  },

  openEditPlan(e) {
    if (!this.guardFamilyReady()) return;
    const id = e.currentTarget.dataset.id;
    const target = (this._rawPlans || []).find((p) => p._id === id);
    if (!target) return;
    const planForm = {
      category: target.category || '疫苗',
      title: target.title || '',
      dueDate: target.dueDate || formatDate(Date.now()),
      status: target.status || 'pending',
      doneDate: target.doneDate || '',
      note: target.note || ''
    };
    this._formSnapshot = JSON.stringify(planForm);
    this.setData({
      todayStr: formatDate(Date.now()),
      showModal: 'plan',
      editingPlanId: target._id,
      planForm
    });
  },

  async onSetPlanNotice(e) {
    if (!this.guardFamilyReady() || this._submitting) return;
    const id = e.currentTarget.dataset.id;
    const target = (this._rawPlans || []).find((p) => p._id === id);
    if (!target) return;
    this._submitting = true;
    try {
      const payload = buildPlanCalendarPayload({
        babyName: (this._baby && this._baby.name) || '',
        category: target.category,
        title: target.title,
        dueDate: target.dueDate,
        note: target.note,
        advanceDays: 1
      });
      const res = await schedulePhoneNotification(payload, { scene: 'plan' });
      if (res.ok) {
        markNotified(getPlanNoticeKey(id, target.dueDate));
        wx.showToast({ title: '已设手机日历提醒', icon: 'success' });
        this.processPlans();
      } else if (!res.cancelled && res.message) {
        wx.showToast({ title: res.message, icon: 'none' });
      }
    } finally {
      this._submitting = false;
    }
  },

  confirmDeletePlan(e) {
    if (!this.guardFamilyReady() || this._submitting) return;
    const id = e.currentTarget.dataset.id;
    if (!id) return;
    wx.showModal({
      title: '删除这项计划？',
      content: '删除后全家成员都将移除该条提醒。',
      confirmColor: '#E55B5B',
      success: async (res) => {
        if (!res.confirm || this._submitting) return;
        this._submitting = true;
        wx.showLoading({ title: '删除中...', mask: true });
        try {
          await storage.deletePlan(id);
          wx.hideLoading();
          wx.showToast({ title: '已删除计划', icon: 'success' });
          this.loadData({ force: true });
        } catch (err) {
          wx.hideLoading();
          wx.showToast({ title: (err && err.message) || '删除失败，请重试', icon: 'none' });
        } finally {
          this._submitting = false;
        }
      }
    });
  },

  confirmDeleteRecord(e) {
    if (!this.guardFamilyReady() || this._submitting) return;
    const id = e.currentTarget.dataset.id;
    if (!id) return;
    const target = (this._allRecords || []).find((r) => r._id === id);
    const p = (target && target.payload) || {};
    const isHealth = Boolean(target && target.type === 'health');
    const hasTempOrSym =
      isHealth &&
      (Number(p.temperature) > 0 || (Array.isArray(p.symptoms) && p.symptoms.length > 0));
    const hasMed = isHealth && Boolean(String(p.medicine || '').trim());
    const isCombined = Boolean(hasTempOrSym && hasMed);

    const doDeleteWhole = async () => {
      if (this._submitting) return;
      this._submitting = true;
      wx.showLoading({ title: '删除中...', mask: true });
      try {
        await storage.deleteRecord(id);
        wx.hideLoading();
        wx.showToast({ title: '已删除', icon: 'success' });
        this.loadData({ force: true });
      } catch (err) {
        wx.hideLoading();
        wx.showToast({ title: (err && err.message) || '删除失败，请重试', icon: 'none' });
      } finally {
        this._submitting = false;
      }
    };

    if (isCombined) {
      const fromMedicine = this.data.activeTab === 'medicine';
      const medLabel = `${p.medicine}${p.dosage ? ' ' + p.dosage : ''}`;
      const tempLabel = Number(p.temperature) > 0 ? `${Number(p.temperature).toFixed(1)}℃` : '症状记录';
      const onlySideLabel = fromMedicine
        ? `仅清除用药（保留 ${tempLabel}）`
        : `仅清除体温/症状（保留 ${p.medicine} 计时）`;
      const wholeLabel = fromMedicine
        ? `整条删除（同时删掉 ${tempLabel}）`
        : `整条删除（同时删掉 ${p.medicine}）`;

      wx.showActionSheet({
        alertText: `该记录同时包含体温（${tempLabel}）与用药（${medLabel}），整条删除会一并移除另一侧数据并影响退烧药安全计时`,
        itemList: [onlySideLabel, wholeLabel],
        success: async (res) => {
          if (res.tapIndex === 0) {
            const nextPayload = fromMedicine
              ? {
                  ...p,
                  medicine: '',
                  dosage: '',
                  remindIntervalHours: 0,
                  nextRemindAt: 0
                }
              : {
                  ...p,
                  temperature: '',
                  tempMethod: '',
                  symptoms: []
                };
            wx.showLoading({ title: '更新中...' });
            try {
              await storage.updateRecord({ id, recordTime: target.recordTime, payload: nextPayload });
              wx.hideLoading();
              wx.showToast({
                title: fromMedicine ? '已清除用药，体温已保留' : '已清除体温，用药已保留',
                icon: 'success'
              });
              this.loadData({ force: true });
            } catch (err) {
              wx.hideLoading();
              wx.showToast({ title: (err && err.message) || '操作失败，请重试', icon: 'none' });
            }
          } else if (res.tapIndex === 1) {
            wx.showModal({
              title: '确认整条删除？',
              content: `将一并删除关联的${fromMedicine ? `体温/症状（${tempLabel}）` : `用药记录（${medLabel}）并影响退烧药安全计时`}，全家成员同步移除。`,
              confirmText: '确认删除',
              confirmColor: '#E55B5B',
              success: (mRes) => {
                if (mRes.confirm) doDeleteWhole();
              }
            });
          }
        }
      });
      return;
    }

    wx.showModal({
      title: '删除这条记录？',
      content: '删除后全家成员都将同步移除。',
      confirmColor: '#E55B5B',
      success: (res) => {
        if (res.confirm) doDeleteWhole();
      }
    });
  },

  getModalFormSnapshot(modalType) {
    const d = this.data || {};
    if (modalType === 'plan') return JSON.stringify(d.planForm || {});
    if (modalType === 'completePlan') return JSON.stringify(d.completePlanForm || {});
    if (modalType === 'visit') return JSON.stringify(d.visitForm || {});
    if (modalType === 'temp') return JSON.stringify(d.tempForm || {});
    if (modalType === 'medicine') return JSON.stringify(d.medicineForm || {});
    if (modalType === 'urine') return JSON.stringify(d.urineForm || {});
    return '';
  },

  hasUnsavedModalChanges() {
    const m = this.data.showModal;
    if (!m || !this._formSnapshot) return false;
    return this.getModalFormSnapshot(m) !== this._formSnapshot;
  },

  forceCloseModal() {
    if (this._hospitalBlurTimer) {
      clearTimeout(this._hospitalBlurTimer);
      this._hospitalBlurTimer = null;
    }
    this._formSnapshot = '';
    this.setData(
      { showModal: '', editingPlanId: '', editingRecordId: '', showHospitalDropdown: false, medEditMode: false },
      () => {
        if (this.data.activeTab === 'temp') {
          this.renderTempCanvas();
        }
      }
    );
  },

  openModal(e) {
    if (!this.guardFamilyReady()) return;
    const type = e.currentTarget.dataset.type;
    const now = Date.now();
    const today = formatDate(now);
    const nowTime = formatTime(now);
    this.setData({ todayStr: today });

    if (type === 'plan') {
      const presetCat = e.currentTarget.dataset.category || (this.data.activeTab === 'checkup' ? '体检' : '疫苗');
      const planForm = {
        category: presetCat,
        title: '',
        dueDate: formatDate(now + 7 * 86400000),
        status: 'pending',
        doneDate: today,
        note: ''
      };
      this._formSnapshot = JSON.stringify(planForm);
      this.setData({
        showModal: 'plan',
        editingPlanId: '',
        planForm
      });
    } else if (type === 'visit') {
      const visitForm = {
        hospital: '',
        department: '儿内科',
        diagnosis: '',
        note: '',
        date: today,
        time: nowTime,
        photos: [],
        followUpDate: '',
        syncFollowUpTodo: true
      };
      this._editingVisitOrigFollowUp = '';
      this._editingVisitOrigHospital = '';
      this._formSnapshot = JSON.stringify(visitForm);
      this.setData({
        showModal: 'visit',
        editingRecordId: '',
        showHospitalDropdown: false,
        filteredHospitals: this.data.hospitalHistory || [],
        visitForm
      });
    } else if (type === 'temp') {
      const tempForm = {
        temperature: '37.2',
        tempMethod: '耳温',
        symptoms: [],
        otherSymptom: '',
        note: '',
        date: today,
        time: nowTime,
        withMedicine: false,
        preset: '',
        medicine: '',
        dosage: '',
        remindHours: 0,
        customRemindHours: '',
        nextRemindPreview: '',
        syncPhoneNotice: false
      };
      this._formSnapshot = JSON.stringify(tempForm);
      this.setData({
        showModal: 'temp',
        editingRecordId: '',
        tempSymptomMap: {},
        tempDosageHint: null,
        tempForm
      });
    } else if (type === 'medicine') {
      const medicineForm = {
        preset: '',
        medicine: '',
        dosage: '',
        temperature: '',
        tempMethod: '耳温',
        remindHours: 0,
        customRemindHours: '',
        nextRemindPreview: '',
        syncPhoneNotice: true,
        note: '',
        date: today,
        time: nowTime
      };
      this._formSnapshot = JSON.stringify(medicineForm);
      this.setData({
        showModal: 'medicine',
        editingRecordId: '',
        medicineDosageHint: null,
        medicineForm
      });
    } else if (type === 'urine') {
      const urineForm = {
        volume: '正常',
        color: '正常浅黄',
        state: '无异常',
        note: '',
        date: today,
        time: nowTime
      };
      this._formSnapshot = JSON.stringify(urineForm);
      this.setData({
        showModal: 'urine',
        editingRecordId: '',
        urineForm
      });
    }
  },

  openEditRecord(e) {
    if (!this.guardFamilyReady()) return;
    const id = e.currentTarget.dataset.id;
    const mode = e.currentTarget.dataset.mode; // 'visit' | 'temp' | 'medicine' | 'urine'
    const target = (this._allRecords || []).find((r) => r._id === id);
    if (!target) return;
    const p = target.payload || {};
    const date = formatDate(target.recordTime);
    const time = formatTime(target.recordTime);
    const presetNames = (this.data.medicinePresetItems || []).map((it) => it.name);
    this.setData({ todayStr: formatDate(Date.now()) });

    if (mode === 'visit') {
      const photos = Array.isArray(p.photos) ? p.photos.slice() : [];
      const visitForm = {
        hospital: p.hospital || '',
        department: p.department || '儿内科',
        diagnosis: p.diagnosis || '',
        note: p.note || '',
        date,
        time,
        photos,
        followUpDate: p.followUpDate || '',
        syncFollowUpTodo: false
      };
      this._editingVisitOrigFollowUp = p.followUpDate || '';
      this._editingVisitOrigHospital = p.hospital || '';
      this._formSnapshot = JSON.stringify(visitForm);
      this.setData({
        showModal: 'visit',
        editingRecordId: target._id,
        showHospitalDropdown: false,
        filteredHospitals: this.data.hospitalHistory || [],
        visitForm
      });
      this.resolveVisitPhotoUrls(photos);
    } else if (mode === 'temp') {
      const med = p.medicine || '';
      const matchedPreset = presetNames.includes(med) ? med : '';
      const rawSyms = Array.isArray(p.symptoms) ? p.symptoms.slice() : [];
      const builtinSyms = (config.SYMPTOM_TAGS || []).filter((t) => t !== '其他');
      const stdSyms = [];
      const customSyms = [];
      rawSyms.forEach((s) => {
        const clean = String(s || '').trim();
        if (!clean || clean === '其他') return;
        if (builtinSyms.includes(clean)) stdSyms.push(clean);
        else customSyms.push(clean);
      });
      if (customSyms.length > 0) stdSyms.push('其他');
      const symMap = {};
      stdSyms.forEach((s) => { symMap[s] = true; });
      const rHours = Number(p.remindIntervalHours) || 0;
      const tempForm = {
        temperature: p.temperature ? Number(p.temperature).toFixed(1) : '',
        tempMethod: p.tempMethod || '耳温',
        symptoms: stdSyms,
        otherSymptom: customSyms.join('、'),
        note: p.note || '',
        date,
        time,
        withMedicine: Boolean(med),
        preset: matchedPreset,
        medicine: med,
        dosage: p.dosage || '',
        remindHours: rHours,
        customRemindHours: rHours > 0 ? String(rHours) : '',
        nextRemindPreview: formatNextRemindPreview(date, time, rHours),
        syncPhoneNotice: false
      };
      this._formSnapshot = JSON.stringify(tempForm);
      this.setData({
        showModal: 'temp',
        editingRecordId: target._id,
        tempSymptomMap: symMap,
        tempDosageHint: buildAntipyreticDosageHint(med, this._allRecords, this._baby),
        tempForm
      });
    } else if (mode === 'medicine') {
      const med = p.medicine || '';
      const matchedPreset = presetNames.includes(med) ? med : '';
      const rHours = Number(p.remindIntervalHours) || 0;
      const medicineForm = {
        preset: matchedPreset,
        medicine: med,
        dosage: p.dosage || '',
        temperature: p.temperature ? Number(p.temperature).toFixed(1) : '',
        tempMethod: p.tempMethod || '耳温',
        remindHours: rHours,
        customRemindHours: rHours > 0 ? String(rHours) : '',
        nextRemindPreview: formatNextRemindPreview(date, time, rHours),
        syncPhoneNotice: false,
        note: p.note || '',
        date,
        time
      };
      this._formSnapshot = JSON.stringify(medicineForm);
      this.setData({
        showModal: 'medicine',
        editingRecordId: target._id,
        medicineDosageHint: buildAntipyreticDosageHint(med, this._allRecords, this._baby),
        medicineForm
      });
    } else if (mode === 'urine') {
      const urineForm = {
        volume: p.volume || '正常',
        color: p.color || '正常浅黄',
        state: p.state || '无异常',
        note: p.note || '',
        date,
        time
      };
      this._formSnapshot = JSON.stringify(urineForm);
      this.setData({
        showModal: 'urine',
        editingRecordId: target._id,
        urineForm
      });
    }
  },

  closeModal() {
    if (this.hasUnsavedModalChanges()) {
      wx.showModal({
        title: '放弃未保存的内容？',
        content: '当前表单已有修改，关闭后将不会保存。',
        confirmText: '放弃并关闭',
        confirmColor: '#D64545',
        cancelText: '继续填写',
        success: (res) => {
          if (res.confirm) {
            this.forceCloseModal();
          }
        }
      });
      return;
    }
    this.forceCloseModal();
  },
  noop() {},

  // ---- 疫苗 / 儿保表单 ----
  onPlanCategory(e) { this.setData({ 'planForm.category': e.currentTarget.dataset.val }); },
  onPlanStatus(e) {
    const val = e.currentTarget.dataset.val === 'done' ? 'done' : 'pending';
    const updates = { 'planForm.status': val };
    if (val === 'done' && !this.data.planForm.doneDate) {
      updates['planForm.doneDate'] = formatDate(Date.now());
    }
    this.setData(updates);
  },
  onPlanInput(e) { this.setData({ [`planForm.${e.currentTarget.dataset.field}`]: e.detail.value }); },
  async submitPlan() {
    if (!this.guardFamilyReady() || this._submitting) return;
    const f = this.data.planForm;
    if (!f.title.trim()) return wx.showToast({ title: '请填写计划名称', icon: 'none' });
    const isDone = f.status === 'done';
    const doneDate = isDone ? (f.doneDate || formatDate(Date.now())) : '';
    const dueDate = isDone && !this.data.editingPlanId ? doneDate : f.dueDate;
    this._submitting = true;
    this.setData({ submitting: true });
    wx.showLoading({ title: '保存中...', mask: true });
    try {
      if (this.data.editingPlanId) {
        const patch = {
          id: this.data.editingPlanId,
          category: f.category,
          title: f.title.trim(),
          dueDate,
          note: f.note.trim()
        };
        if (isDone && doneDate) {
          patch.doneDate = doneDate;
        }
        await storage.updatePlan(patch);
        wx.hideLoading();
        wx.showToast({ title: '计划已更新', icon: 'success' });
      } else {
        await storage.addPlan({
          category: f.category,
          title: f.title.trim(),
          dueDate,
          status: isDone ? 'done' : 'pending',
          doneDate,
          note: f.note.trim()
        });
        wx.hideLoading();
        wx.showToast({ title: isDone ? '已保存补录记录' : '已添加提醒', icon: 'success' });
      }
      this.forceCloseModal();
      await this.loadData({ force: true });
    } catch (err) {
      wx.hideLoading();
      wx.showToast({ title: (err && err.message) || '保存失败', icon: 'none' });
    } finally {
      this._submitting = false;
      this.setData({ submitting: false });
    }
  },

  onQuickModalDate(e) {
    const formName = e.currentTarget.dataset.form;
    const offset = Number(e.currentTarget.dataset.offset) || 0;
    if (!formName) return;
    const dateVal = formatDate(Date.now() + offset * 86400000);
    const updates = { [`${formName}.date`]: dateVal };
    if (formName === 'tempForm') {
      updates['tempForm.nextRemindPreview'] = formatNextRemindPreview(
        dateVal,
        this.data.tempForm.time,
        this.data.tempForm.remindHours
      );
    } else if (formName === 'medicineForm') {
      updates['medicineForm.nextRemindPreview'] = formatNextRemindPreview(
        dateVal,
        this.data.medicineForm.time,
        this.data.medicineForm.remindHours
      );
    }
    this.setData(updates);
  },

  goGrowthFromDosage() {
    wx.showModal({
      title: '前往录入宝宝最新体重？',
      content: '跳转后当前未保存的表单内容将会清空，确定前往「喂养 → 生长曲线」吗？',
      confirmText: '前往录入',
      cancelText: '留在此页',
      success: (res) => {
        if (res.confirm) {
          this.forceCloseModal();
          app.globalData.openHealthTab = 'growth';
          wx.switchTab({ url: '/pages/health/health' });
        }
      }
    });
  },

  onHospitalOptionTouchStart() {
    if (this._hospitalBlurTimer) {
      clearTimeout(this._hospitalBlurTimer);
      this._hospitalBlurTimer = null;
    }
  },

  onHospitalBlur() {
    if (this._hospitalBlurTimer) {
      clearTimeout(this._hospitalBlurTimer);
    }
    this._hospitalBlurTimer = setTimeout(() => {
      this._hospitalBlurTimer = null;
      if (this.data.showHospitalDropdown) {
        this.setData({ showHospitalDropdown: false });
      }
    }, 260);
  },

  // ---- 就诊表单与照片 ----
  onVisitSelectDept(e) { this.setData({ 'visitForm.department': e.currentTarget.dataset.val }); },
  onVisitInput(e) {
    const field = e.currentTarget.dataset.field;
    const val = e.detail.value;
    const updates = { [`visitForm.${field}`]: val };
    if (field === 'followUpDate' && val && this.data.editingRecordId && val !== this._editingVisitOrigFollowUp) {
      updates['visitForm.syncFollowUpTodo'] = true;
    }
    this.setData(updates);
  },
  onVisitHospitalInput(e) {
    const val = e.detail.value || '';
    const kw = val.trim().toLowerCase();
    const history = this.data.hospitalHistory || [];
    const matched = kw
      ? history.filter((h) => h.toLowerCase().includes(kw))
      : history.slice();
    this.setData({
      'visitForm.hospital': val,
      filteredHospitals: matched,
      showHospitalDropdown: matched.length > 0
    });
  },
  onHospitalFocus() {
    if (this._hospitalBlurTimer) {
      clearTimeout(this._hospitalBlurTimer);
      this._hospitalBlurTimer = null;
    }
    const history = this.data.hospitalHistory || [];
    if (history.length === 0) return;
    const kw = (this.data.visitForm.hospital || '').trim().toLowerCase();
    const matched = kw
      ? history.filter((h) => h.toLowerCase().includes(kw))
      : history.slice();
    if (matched.length > 0) {
      this.setData({
        filteredHospitals: matched,
        showHospitalDropdown: true
      });
    }
  },
  onToggleHospitalDropdown() {
    if (this._hospitalBlurTimer) {
      clearTimeout(this._hospitalBlurTimer);
      this._hospitalBlurTimer = null;
    }
    const history = this.data.hospitalHistory || [];
    if (history.length === 0) return;
    const nextOpen = !this.data.showHospitalDropdown;
    this.setData({
      filteredHospitals: history.slice(),
      showHospitalDropdown: nextOpen
    });
  },
  onSelectHistoryHospital(e) {
    if (this._hospitalBlurTimer) {
      clearTimeout(this._hospitalBlurTimer);
      this._hospitalBlurTimer = null;
    }
    const val = e.currentTarget.dataset.val || '';
    this.setData({
      'visitForm.hospital': val,
      showHospitalDropdown: false
    });
  },
  onClearFollowUpDate() { this.setData({ 'visitForm.followUpDate': '' }); },
  onVisitSyncFollowUpSwitch(e) { this.setData({ 'visitForm.syncFollowUpTodo': Boolean(e.detail.value) }); },
  onToggleAutoOcr(e) { this.setData({ autoOcrVisitPhoto: Boolean(e.detail.value) }); },

  applyExtractedMedicalInfo(rawLinesOrText) {
    const info = extractMedicalInfo(rawLinesOrText);
    if (!info.hasUsefulInfo) {
      return { ok: false, info };
    }
    const updates = {};
    const curDiag = String(this.data.visitForm.diagnosis || '').trim();
    if (info.diagnosisText) {
      if (!curDiag) {
        updates['visitForm.diagnosis'] = info.diagnosisText;
      } else if (!curDiag.includes(info.diagnosisText)) {
        updates['visitForm.diagnosis'] = `${curDiag}；${info.diagnosisText}`;
      }
    }
    const curNote = String(this.data.visitForm.note || '').trim();
    if (info.medicationSummaryText) {
      if (!curNote) {
        updates['visitForm.note'] = info.medicationSummaryText;
      } else if (!curNote.includes(info.medicationSummaryText)) {
        updates['visitForm.note'] = `${curNote}\n${info.medicationSummaryText}`;
      }
    }
    if (!String(this.data.visitForm.hospital || '').trim() && info.hospitalHint) {
      updates['visitForm.hospital'] = info.hospitalHint;
    }
    if (info.departmentHint && this.data.visitForm.department === '儿内科') {
      updates['visitForm.department'] = info.departmentHint;
    }
    if (Object.keys(updates).length > 0) {
      this.setData(updates);
    }
    return { ok: true, info };
  },

  appendTextToVisitNote(text) {
    const clean = String(text || '').trim();
    if (!clean) return;
    const prev = String(this.data.visitForm.note || '').trim();
    const next = prev ? `${prev}\n${clean}` : clean;
    this.setData({ 'visitForm.note': next });
  },

  onPasteVisitNote() {
    if (typeof wx.getClipboardData !== 'function') return;
    wx.getClipboardData({
      success: (res) => {
        const text = String((res && res.data) || '').trim();
        if (!text) {
          return wx.showToast({ title: '剪贴板暂无文字', icon: 'none' });
        }
        // 多行或较长的病历/处方文本，自动提炼诊断与用药说明
        if (text.includes('\n') || text.length > 35) {
          const parsed = this.applyExtractedMedicalInfo(text);
          if (parsed.ok) {
            return wx.showToast({ title: '已智能提炼诊断与用药说明', icon: 'success' });
          }
        }
        this.appendTextToVisitNote(text);
        wx.showToast({ title: '已填入医嘱说明', icon: 'success' });
      },
      fail: () => {
        wx.showToast({ title: '未能读取剪贴板', icon: 'none' });
      }
    });
  },

  async runOcrForVisitPhotos(filePaths, options) {
    const opts = options || {};
    const list = (Array.isArray(filePaths) ? filePaths : [filePaths]).filter(Boolean);
    if (list.length === 0) return;

    if (!storage.isCloudMode()) {
      if (!opts.silentLocalDemo) {
        wx.showToast({
          title: '当前暂未开启照片自动识字，可长按原图提取文字后点“粘贴并提炼”',
          icon: 'none',
          duration: 2800
        });
      }
      return;
    }

    this.setData({ ocrLoading: true });
    let extractedCount = 0;
    let sawRawText = false;
    let lastError = '';
    try {
      for (const fileID of list) {
        const res = await storage.ocrImage(fileID);
        if (res && res.ok && (res.text || (Array.isArray(res.lines) && res.lines.length > 0))) {
          sawRawText = true;
          const parsed = this.applyExtractedMedicalInfo(
            Array.isArray(res.lines) && res.lines.length > 0 ? res.lines : res.text
          );
          if (parsed.ok) {
            extractedCount += 1;
          }
        } else if (res && res.error) {
          lastError = res.error;
        }
      }
      if (extractedCount > 0) {
        wx.showToast({ title: '已提炼诊断与用药说明', icon: 'success' });
      } else if (sawRawText) {
        wx.showToast({ title: '未识别到明确的诊断或用药说明，请手动补充', icon: 'none', duration: 2600 });
      } else if (lastError) {
        wx.showToast({ title: lastError, icon: 'none', duration: 2600 });
      } else {
        wx.showToast({ title: '未识别到清晰文字', icon: 'none' });
      }
    } finally {
      this.setData({ ocrLoading: false });
    }
  },

  async onOcrSinglePhoto(e) {
    const idx = Number(e.currentTarget.dataset.idx);
    const photos = this.data.visitForm.photos || [];
    const target = photos[idx];
    if (!target) return;
    await this.runOcrForVisitPhotos([target], { silentLocalDemo: false });
  },

  onChooseVisitPhotos() {
    const current = (this.data.visitForm.photos || []).slice();
    const remain = Math.max(0, 3 - current.length);
    if (remain <= 0) {
      return wx.showToast({ title: '最多上传3张照片', icon: 'none' });
    }

    const handlePicked = async (paths) => {
      if (!paths || paths.length === 0) return;
      wx.showLoading({ title: '保存照片中...' });
      const uploaded = [];
      try {
        for (const p of paths) {
          const savedPath = await storage.uploadImage(p, 'visit_photos');
          if (savedPath) uploaded.push(savedPath);
        }
        const nextPhotos = current.concat(uploaded).slice(0, 3);
        this.setData({ 'visitForm.photos': nextPhotos });
        this.resolveVisitPhotoUrls(nextPhotos);
      } catch (err) {
        wx.showToast({ title: '照片保存失败', icon: 'none' });
      } finally {
        wx.hideLoading();
      }
      if (uploaded.length > 0 && this.data.autoOcrVisitPhoto) {
        await this.runOcrForVisitPhotos(uploaded, { silentLocalDemo: true });
      }
    };

    if (typeof wx.chooseMedia === 'function') {
      wx.chooseMedia({
        count: remain,
        mediaType: ['image'],
        sourceType: ['album', 'camera'],
        sizeType: ['compressed'],
        success: (res) => {
          const paths = (res.tempFiles || []).map((f) => f.tempFilePath).filter(Boolean);
          handlePicked(paths);
        }
      });
    } else if (typeof wx.chooseImage === 'function') {
      wx.chooseImage({
        count: remain,
        sizeType: ['compressed'],
        sourceType: ['album', 'camera'],
        success: (res) => {
          handlePicked(res.tempFilePaths || []);
        }
      });
    }
  },

  onRemoveVisitPhoto(e) {
    const idx = Number(e.currentTarget.dataset.idx);
    const list = (this.data.visitForm.photos || []).slice();
    if (idx >= 0 && idx < list.length) {
      list.splice(idx, 1);
      this.setData({ 'visitForm.photos': list });
    }
  },

  async onPreviewVisitPhotos(e) {
    const urls = e.currentTarget.dataset.urls || [];
    const current = e.currentTarget.dataset.current || urls[0];
    if (!urls.length) return;
    const resolved = await storage.resolveTempFileUrls(urls);
    const curIdx = Math.max(0, urls.indexOf(current));
    wx.previewImage({ current: resolved[curIdx] || resolved[0], urls: resolved });
  },

  async submitVisit() {
    if (!this.guardFamilyReady() || this._submitting) return;
    const f = this.data.visitForm;
    if (!f.hospital.trim()) return wx.showToast({ title: '请填写就诊医院', icon: 'none' });
    const recordTime = parseDateTimeInputs(f.date, f.time);
    const payload = {
      hospital: f.hospital.trim(),
      department: f.department || '儿内科',
      diagnosis: (f.diagnosis || '').trim(),
      note: (f.note || '').trim(),
      followUpDate: (f.followUpDate || '').trim(),
      photos: Array.isArray(f.photos) ? f.photos.slice(0, 3) : []
    };

    const syncFollowUpReminder = async () => {
      const targetTitle = `复诊提醒：${payload.hospital}（${payload.department}）`;
      const existingTodos = await storage.listTodos().catch(() => []);
      const alreadySame = (existingTodos || []).find(
        (t) => !t.done && t.category === 'memo' && t.title === targetTitle && t.dueDate === payload.followUpDate
      );
      if (alreadySame) return false;
      if (this.data.editingRecordId && this._editingVisitOrigFollowUp) {
        const oldTitlePrefix = `复诊提醒：${this._editingVisitOrigHospital || payload.hospital}`;
        const staleTodo = (existingTodos || []).find(
          (t) =>
            !t.done &&
            t.category === 'memo' &&
            String(t.title || '').startsWith(oldTitlePrefix) &&
            t.dueDate === this._editingVisitOrigFollowUp
        );
        if (staleTodo && staleTodo._id && storage.deleteTodo) {
          await storage.deleteTodo(staleTodo._id).catch(() => {});
        }
      }
      await storage.addTodo({
        category: 'memo',
        title: targetTitle,
        dueDate: payload.followUpDate,
        urgent: true,
        note: payload.diagnosis || payload.note || '按医嘱按时复诊'
      });
      return true;
    };

    this._submitting = true;
    this.setData({ submitting: true });
    wx.showLoading({ title: '保存中...', mask: true });
    try {
      let syncedTodo = false;
      if (this.data.editingRecordId) {
        await storage.updateRecord({
          id: this.data.editingRecordId,
          recordTime,
          payload
        });
        if (payload.followUpDate && f.syncFollowUpTodo) {
          syncedTodo = await syncFollowUpReminder();
        }
        wx.hideLoading();
        wx.showToast({
          title: syncedTodo ? '已更新并同步复诊待办' : '就诊记录已更新',
          icon: 'success'
        });
      } else {
        await storage.addRecord({ type: 'visit', recordTime, payload });
        if (payload.followUpDate && f.syncFollowUpTodo) {
          syncedTodo = await syncFollowUpReminder();
        }
        wx.hideLoading();
        wx.showToast({
          title: syncedTodo ? '已保存并添加复诊待办' : '已保存就诊记录',
          icon: 'success'
        });
      }

      this.forceCloseModal();
      await this.loadData({ force: true });
    } catch (err) {
      wx.hideLoading();
      wx.showToast({ title: (err && err.message) || '保存失败', icon: 'none' });
    } finally {
      this._submitting = false;
      this.setData({ submitting: false });
    }
  },

  // ---- 体温（含联动用药）表单 ----
  onTempInput(e) {
    const field = e.currentTarget.dataset.field;
    const val = e.detail.value;
    const updates = { [`tempForm.${field}`]: val };
    if (field === 'medicine') {
      const presetNames = (this.data.medicinePresetItems || []).map((it) => it.name);
      updates['tempForm.preset'] = presetNames.includes(String(val || '').trim()) ? String(val).trim() : '';
      updates.tempDosageHint = buildAntipyreticDosageHint(val, this._allRecords, this._baby);
    }
    if (field === 'date' || field === 'time') {
      const nextDate = field === 'date' ? val : this.data.tempForm.date;
      const nextTime = field === 'time' ? val : this.data.tempForm.time;
      updates['tempForm.nextRemindPreview'] = formatNextRemindPreview(nextDate, nextTime, this.data.tempForm.remindHours);
    }
    this.setData(updates);
  },
  onQuickTemp(e) { this.setData({ 'tempForm.temperature': e.currentTarget.dataset.val }); },
  onStepTemp(e) {
    const delta = Number(e.currentTarget.dataset.delta) || 0;
    const base = Number(this.data.tempForm.temperature);
    const cur = isNaN(base) || base <= 0 ? 37.2 : base;
    const next = Math.min(43.0, Math.max(34.0, Math.round((cur + delta) * 10) / 10));
    this.setData({ 'tempForm.temperature': next.toFixed(1) });
  },
  onSelectTempMethod(e) { this.setData({ 'tempForm.tempMethod': e.currentTarget.dataset.val }); },
  onToggleSymptom(e) {
    const tag = e.currentTarget.dataset.val;
    const cur = (this.data.tempForm.symptoms || []).slice();
    const idx = cur.indexOf(tag);
    let removedOther = false;
    if (idx >= 0) {
      cur.splice(idx, 1);
      if (tag === '其他') removedOther = true;
    } else {
      cur.push(tag);
    }
    const symMap = {};
    cur.forEach((s) => { symMap[s] = true; });
    const updates = {
      'tempForm.symptoms': cur,
      tempSymptomMap: symMap
    };
    if (removedOther) {
      updates['tempForm.otherSymptom'] = '';
    }
    this.setData(updates);
  },
  onToggleTempWithMedicine(e) {
    this.setData({ 'tempForm.withMedicine': Boolean(e.detail.value) });
  },
  onTempSelectMedicine(e) {
    if (this.data.medEditMode) {
      this.onDeleteCustomMedicine(e);
      return;
    }
    const preset = e.currentTarget.dataset.val;
    const nextPreset = this.data.tempForm.preset === preset ? '' : preset;
    const drug = identifyAntipyretic(nextPreset);
    const hours = drug ? drug.minHours : 0;
    this.setData({
      'tempForm.preset': nextPreset,
      'tempForm.medicine': nextPreset,
      'tempForm.remindHours': hours,
      'tempForm.customRemindHours': hours > 0 ? String(hours) : '',
      'tempForm.syncPhoneNotice': hours > 0,
      'tempForm.nextRemindPreview': formatNextRemindPreview(this.data.tempForm.date, this.data.tempForm.time, hours),
      tempDosageHint: buildAntipyreticDosageHint(nextPreset, this._allRecords, this._baby)
    });
  },
  onTempRemindInterval(e) {
    const hours = Number(e.currentTarget.dataset.hours) || 0;
    const prevHours = Number(this.data.tempForm.remindHours) || 0;
    const updates = {
      'tempForm.remindHours': hours,
      'tempForm.customRemindHours': hours > 0 ? String(hours) : '',
      'tempForm.nextRemindPreview': formatNextRemindPreview(this.data.tempForm.date, this.data.tempForm.time, hours)
    };
    if (hours > 0 && prevHours === 0) {
      updates['tempForm.syncPhoneNotice'] = true;
    } else if (hours === 0) {
      updates['tempForm.syncPhoneNotice'] = false;
    }
    this.setData(updates);
  },
  onTempCustomRemindInput(e) {
    const raw = String(e.detail.value || '').trim();
    const num = Number(raw);
    const hours = raw && !isNaN(num) && num > 0 ? Math.min(168, num) : 0;
    const prevHours = Number(this.data.tempForm.remindHours) || 0;
    const updates = {
      'tempForm.customRemindHours': raw,
      'tempForm.remindHours': hours,
      'tempForm.nextRemindPreview': formatNextRemindPreview(this.data.tempForm.date, this.data.tempForm.time, hours)
    };
    if (hours > 0 && prevHours === 0) {
      updates['tempForm.syncPhoneNotice'] = true;
    } else if (hours === 0) {
      updates['tempForm.syncPhoneNotice'] = false;
    }
    this.setData(updates);
  },
  onTempSyncSwitch(e) {
    this.setData({ 'tempForm.syncPhoneNotice': Boolean(e.detail.value) });
  },
  toggleMedEditMode() {
    this.setData({ medEditMode: !this.data.medEditMode });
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
          const presetState = this.buildMedicinePresetState();
          const updates = {
            ...presetState,
            ...(presetState.medicinePresetItems.length === 0 ? { medEditMode: false } : {})
          };
          if (this.data.tempForm.medicine === name) {
            updates['tempForm.medicine'] = '';
            updates['tempForm.preset'] = '';
            updates.tempDosageHint = null;
          }
          if (this.data.medicineForm.medicine === name) {
            updates['medicineForm.medicine'] = '';
            updates['medicineForm.preset'] = '';
            updates.medicineDosageHint = null;
          }
          this.setData(updates);
          wx.showToast({ title: `已移除「${name}」`, icon: 'none' });
        }
      }
    });
  },
  onResetMedicinePresets() {
    storage.resetMedicinePresets();
    this.setData({
      ...this.buildMedicinePresetState(),
      medEditMode: false
    });
    wx.showToast({ title: '已恢复默认药名', icon: 'success' });
  },

  async confirmAntipyreticSafety(med, recordTime) {
    if (!med) return true;
    const result = evaluateAntipyreticSafety({
      medicine: med,
      recordTime,
      records: this._allRecords || [],
      excludeRecordId: this.data.editingRecordId || ''
    });
    if (!result.hasWarning) return true;
    return new Promise((resolve) => {
      wx.showModal({
        title: '⚠️ 退烧药用药安全提醒',
        content: `${result.warnMsgs.join('；')}。请核对医嘱与用药时间，确认要继续记录吗？`,
        confirmText: '仍要记录',
        confirmColor: '#D64545',
        cancelText: '返回检查',
        success: (res) => resolve(Boolean(res.confirm)),
        fail: () => resolve(false)
      });
    });
  },

  async submitTemp() {
    if (this._submitting) return;
    const f = this.data.tempForm;
    const tempVal = Number(f.temperature);
    if (f.temperature && (isNaN(tempVal) || tempVal < 34 || tempVal > 43)) {
      return wx.showToast({ title: '请填写有效体温（34~43℃）', icon: 'none' });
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
    if (!f.temperature && finalSymptoms.length === 0) {
      return wx.showToast({ title: '请填写体温或选择症状', icon: 'none' });
    }

    const med = f.withMedicine ? (f.medicine || '').trim() : '';
    if (f.withMedicine && !med) {
      return wx.showToast({ title: '已勾选同时用药，请填写药品名称', icon: 'none' });
    }

    const recordTime = parseDateTimeInputs(f.date, f.time);
    if (med) {
      const ok = await this.confirmAntipyreticSafety(med, recordTime);
      if (!ok) return;
      storage.addCustomMedicinePreset(med);
    }

    const remindHours = med ? Number(f.remindHours) || 0 : 0;
    const nextRemindAt = med && remindHours > 0 ? recordTime + Math.round(remindHours * 3600000) : null;
    const dosage = med ? (f.dosage || '').trim() : '';
    const note = (f.note || '').trim();

    const payload = {
      temperature: f.temperature ? Number(tempVal.toFixed(1)) : null,
      tempMethod: f.temperature ? f.tempMethod || '耳温' : '',
      symptoms: finalSymptoms,
      medicine: med,
      dosage,
      remindIntervalHours: remindHours,
      nextRemindAt,
      note
    };

    this._submitting = true;
    this.setData({ submitting: true });
    wx.showLoading({ title: '保存中...', mask: true });
    try {
      let saved = null;
      let toastTitle = med ? '已记录体温与用药' : '已记录体温观察';
      if (this.data.editingRecordId) {
        saved = await storage.updateRecord({ id: this.data.editingRecordId, recordTime, payload });
        toastTitle = '体温记录已更新';
      } else {
        saved = await storage.addRecord({ type: 'health', recordTime, payload });
      }

      if (med && nextRemindAt && nextRemindAt > Date.now() && f.syncPhoneNotice) {
        const calPayload = buildMedicineCalendarPayload({
          babyName: (this._baby && this._baby.name) || '',
          medicine: med,
          dosage,
          remindAt: nextRemindAt,
          note,
          alarmOffsetMin: 0
        });
        const [res] = await Promise.all([
          schedulePhoneNotification(calPayload, { scene: 'medicine' }),
          requestOptionalSubscribeNotice()
        ]);
        if (res.ok) {
          const recId = (saved && saved._id) || this.data.editingRecordId;
          if (recId) markNotified(getMedNoticeKey(recId, nextRemindAt));
          toastTitle = '已记体温用药并设手机通知';
        }
      }

      // 若补录的体温早于当前筛选范围，自动切换至能展示该记录的范围并提示
      const curRangeObj = TEMP_RANGES.find((r) => r.key === this.data.tempRange);
      const ageMs = Date.now() - recordTime;
      if (curRangeObj && curRangeObj.ms > 0 && ageMs > curRangeObj.ms) {
        const nextRangeObj =
          ageMs <= 3 * 86400000
            ? TEMP_RANGES[1]
            : ageMs <= 7 * 86400000
              ? TEMP_RANGES[2]
              : TEMP_RANGES[3];
        this._userPickedTempRange = true;
        this.setData({ tempRange: nextRangeObj.key, tempRangeLabel: nextRangeObj.label });
        toastTitle = `已保存，已切至「${nextRangeObj.label}」查看`;
      }

      wx.hideLoading();
      this.forceCloseModal();
      wx.showToast({ title: toastTitle, icon: 'none' });
      await this.loadData({ force: true });
    } catch (err) {
      wx.hideLoading();
      wx.showToast({ title: (err && err.message) || '保存失败', icon: 'none' });
    } finally {
      this._submitting = false;
      this.setData({ submitting: false });
    }
  },

  // ---- 用药（含可选关联体温）表单 ----
  onSelectMedicine(e) {
    if (this.data.medEditMode) {
      this.onDeleteCustomMedicine(e);
      return;
    }
    const preset = e.currentTarget.dataset.val;
    const nextPreset = this.data.medicineForm.preset === preset ? '' : preset;
    const drug = identifyAntipyretic(nextPreset);
    const hours = drug ? drug.minHours : 0;
    this.setData({
      'medicineForm.preset': nextPreset,
      'medicineForm.medicine': nextPreset,
      'medicineForm.remindHours': hours,
      'medicineForm.customRemindHours': hours > 0 ? String(hours) : '',
      'medicineForm.nextRemindPreview': formatNextRemindPreview(this.data.medicineForm.date, this.data.medicineForm.time, hours),
      medicineDosageHint: buildAntipyreticDosageHint(nextPreset, this._allRecords, this._baby)
    });
  },
  onMedicineTempMethod(e) {
    this.setData({ 'medicineForm.tempMethod': e.currentTarget.dataset.val });
  },
  onMedicineRemindInterval(e) {
    const hours = Number(e.currentTarget.dataset.hours) || 0;
    this.setData({
      'medicineForm.remindHours': hours,
      'medicineForm.customRemindHours': hours > 0 ? String(hours) : '',
      'medicineForm.nextRemindPreview': formatNextRemindPreview(this.data.medicineForm.date, this.data.medicineForm.time, hours)
    });
  },
  onMedicineCustomRemindInput(e) {
    const raw = String(e.detail.value || '').trim();
    const num = Number(raw);
    const hours = raw && !isNaN(num) && num > 0 ? Math.min(168, num) : 0;
    this.setData({
      'medicineForm.customRemindHours': raw,
      'medicineForm.remindHours': hours,
      'medicineForm.nextRemindPreview': formatNextRemindPreview(this.data.medicineForm.date, this.data.medicineForm.time, hours)
    });
  },
  onMedicineSyncSwitch(e) {
    this.setData({ 'medicineForm.syncPhoneNotice': Boolean(e.detail.value) });
  },
  onMedicineInput(e) {
    const field = e.currentTarget.dataset.field;
    const val = e.detail.value;
    const updates = { [`medicineForm.${field}`]: val };
    if (field === 'medicine') {
      const presetNames = (this.data.medicinePresetItems || []).map((it) => it.name);
      updates['medicineForm.preset'] = presetNames.includes(String(val || '').trim()) ? String(val).trim() : '';
      updates.medicineDosageHint = buildAntipyreticDosageHint(val, this._allRecords, this._baby);
    }
    if (field === 'date' || field === 'time') {
      const nextDate = field === 'date' ? val : this.data.medicineForm.date;
      const nextTime = field === 'time' ? val : this.data.medicineForm.time;
      updates['medicineForm.nextRemindPreview'] = formatNextRemindPreview(nextDate, nextTime, this.data.medicineForm.remindHours);
    }
    this.setData(updates);
  },
  async submitMedicine() {
    if (this._submitting) return;
    const f = this.data.medicineForm;
    const med = (f.medicine || '').trim();
    if (!med) return wx.showToast({ title: '请填写或选择药品名称', icon: 'none' });

    const tempVal = Number(f.temperature);
    if (f.temperature && (isNaN(tempVal) || tempVal < 34 || tempVal > 43)) {
      return wx.showToast({ title: '体温请填写 34~43℃', icon: 'none' });
    }

    const recordTime = parseDateTimeInputs(f.date, f.time);

    // 退烧药用药安全主动拦截（布洛芬 ≥6h / 对乙酰氨基酚 ≥4h，24h ≤4次）
    const safeOk = await this.confirmAntipyreticSafety(med, recordTime);
    if (!safeOk) return;
    storage.addCustomMedicinePreset(med);

    const remindHours = Number(f.remindHours) || 0;
    const nextRemindAt = remindHours > 0 ? recordTime + Math.round(remindHours * 3600000) : null;
    const dosage = (f.dosage || '').trim();
    const note = (f.note || '').trim();

    // 若是编辑已有记录，保留其原有症状标签避免丢失
    let prevSymptoms = [];
    if (this.data.editingRecordId) {
      const old = (this._allRecords || []).find((r) => r._id === this.data.editingRecordId);
      if (old && old.payload && Array.isArray(old.payload.symptoms)) {
        prevSymptoms = old.payload.symptoms.slice();
      }
    }

    const payload = {
      temperature: f.temperature ? Number(tempVal.toFixed(1)) : null,
      tempMethod: f.temperature ? f.tempMethod || '耳温' : '',
      symptoms: prevSymptoms,
      medicine: med,
      dosage,
      remindIntervalHours: remindHours,
      nextRemindAt,
      note
    };

    this._submitting = true;
    this.setData({ submitting: true });
    wx.showLoading({ title: '保存中...', mask: true });
    try {
      let saved = null;
      let toastTitle = '已记录用药';
      if (this.data.editingRecordId) {
        saved = await storage.updateRecord({ id: this.data.editingRecordId, recordTime, payload });
        toastTitle = '用药记录已更新';
      } else {
        saved = await storage.addRecord({ type: 'health', recordTime, payload });
      }

      if (nextRemindAt && nextRemindAt > Date.now() && f.syncPhoneNotice) {
        const calPayload = buildMedicineCalendarPayload({
          babyName: (this._baby && this._baby.name) || '',
          medicine: med,
          dosage,
          remindAt: nextRemindAt,
          note,
          alarmOffsetMin: 0
        });
        const [res] = await Promise.all([
          schedulePhoneNotification(calPayload, { scene: 'medicine' }),
          requestOptionalSubscribeNotice()
        ]);
        if (res.ok) {
          const recId = (saved && saved._id) || this.data.editingRecordId;
          if (recId) {
            markNotified(getMedNoticeKey(recId, nextRemindAt));
          }
          toastTitle = '已记用药并设好手机通知';
        } else if (res.unsupported) {
          toastTitle = '已记用药（手机端可设通知）';
        }
      }

      wx.hideLoading();
      this.forceCloseModal();
      wx.showToast({ title: toastTitle, icon: 'success' });
      await this.loadData({ force: true });
    } catch (err) {
      wx.hideLoading();
      wx.showToast({ title: (err && err.message) || '保存失败', icon: 'none' });
    } finally {
      this._submitting = false;
      this.setData({ submitting: false });
    }
  },

  // ---- 尿量记录表单 ----
  onUrineSelect(e) {
    this.setData({ [`urineForm.${e.currentTarget.dataset.field}`]: e.currentTarget.dataset.val });
  },
  onUrineInput(e) {
    this.setData({ [`urineForm.${e.currentTarget.dataset.field}`]: e.detail.value });
  },
  async submitUrine() {
    if (!this.guardFamilyReady() || this._submitting) return;
    const f = this.data.urineForm;
    const recordTime = parseDateTimeInputs(f.date, f.time);
    const payload = {
      volume: f.volume || '正常',
      color: f.color || '正常浅黄',
      state: f.state || '无异常',
      note: (f.note || '').trim()
    };
    this._submitting = true;
    this.setData({ submitting: true });
    wx.showLoading({ title: '保存中...', mask: true });
    try {
      if (this.data.editingRecordId) {
        await storage.updateRecord({ id: this.data.editingRecordId, recordTime, payload });
        wx.hideLoading();
        wx.showToast({ title: '尿量记录已更新', icon: 'success' });
      } else {
        await storage.addRecord({ type: 'urine', recordTime, payload });
        wx.hideLoading();
        wx.showToast({ title: '已记录尿量', icon: 'success' });
      }
      this.forceCloseModal();
      await this.loadData({ force: true });
    } catch (err) {
      wx.hideLoading();
      wx.showToast({ title: (err && err.message) || '保存失败', icon: 'none' });
    } finally {
      this._submitting = false;
      this.setData({ submitting: false });
    }
  },

  async onSetMedicineCardNotice(e) {
    if (!this.guardFamilyReady() || this._submitting) return;
    const { id, medicine, dosage, remindat, note } = e.currentTarget.dataset;
    const remindAtNum = Number(remindat) || Date.now() + 3600000;
    this._submitting = true;
    try {
      const calPayload = buildMedicineCalendarPayload({
        babyName: (this._baby && this._baby.name) || '',
        medicine,
        dosage,
        remindAt: remindAtNum,
        note,
        alarmOffsetMin: 0
      });
      const [res] = await Promise.all([
        schedulePhoneNotification(calPayload, { scene: 'medicine' }),
        requestOptionalSubscribeNotice()
      ]);
      if (res.ok) {
        markNotified(getMedNoticeKey(id, remindAtNum));
        wx.showToast({ title: '已添加到手机通知', icon: 'success' });
        this.processHealthAndMedicineRecords();
      } else if (!res.cancelled && res.message) {
        wx.showToast({ title: res.message, icon: 'none' });
      }
    } finally {
      this._submitting = false;
    }
  }
});
