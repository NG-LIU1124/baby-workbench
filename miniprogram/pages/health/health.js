const config = require('../../config');
const storage = require('../../services/storage');
const {
  formatDate,
  formatTime,
  formatDateTime,
  formatDurationMin,
  isSameDay,
  parseDateTimeInputs,
  calcBabyAge,
  formatRelativeDuration
} = require('../../utils/date');
const { getWhoSeries, evaluateGrowth } = require('../../utils/who');
const { drawGrowthChart, drawRoutineChart } = require('../../utils/chart');
const { buildDietAiPrompt } = require('../../utils/aiPrompt');
const {
  analyzeRoutineRhythm,
  summarizeSleepRhythm,
  inferSleepType
} = require('../../utils/analytics');
const {
  createEmptyDietForm,
  deriveOverallAppetite,
  buildDietPayload,
  extractDietGroupItems,
  extractDietClassifiedItems,
  hasDietCategory,
  summarizeTodayDietGroups,
  buildAllergySummary,
  getAmountBadgeClass,
  isGoodAppetite,
  isPoorAppetite,
  isRealAllergyNote
} = require('../../utils/diet');
const { autoSplitDishToMajorGroups } = require('../../utils/foodTaxonomy');

const app = getApp();
const VALID_TABS = ['milk', 'diet', 'fruit', 'water', 'sleep', 'poop', 'outdoor', 'growth'];
const WEEKDAY_LABELS = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
const SLEEP_GOAL_MIN = 660; // 11小时（1~2岁推荐总睡眠下限参考）

function buildDayTrend(records, valueFn, formatValFn, daysCount, nowTs, options) {
  const opts = options || {};
  const count = daysCount === 30 ? 30 : 7;
  const now = nowTs || Date.now();
  const getTs = opts.getRecordTs || ((r) => r.recordTime);
  const selectedDate = opts.selectedDate || '';
  const goalValue = Number(opts.goalValue) || 0;
  const map = {};

  (records || []).forEach((r) => {
    const dk = formatDate(getTs(r));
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
  const scaleMax = goalValue > 0 ? Math.max(rawMax, goalValue * 1.12) : rawMax;
  const goalPct = goalValue > 0 ? Math.min(92, Math.max(12, Math.round((goalValue / scaleMax) * 100))) : 0;

  return {
    bars: days.map((d) => ({
      ...d,
      pct: d.value > 0 ? Math.max(12, Math.min(100, Math.round((d.value / scaleMax) * 100))) : 0
    })),
    goalPct,
    goalLabel: opts.goalLabel || ''
  };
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

function formatSignedDelta(diff, digits, unit) {
  if (diff == null || isNaN(diff)) return '';
  const rounded = Number(diff.toFixed(digits));
  if (Math.abs(rounded) < Math.pow(10, -digits) / 2) return `持平`;
  return `${rounded > 0 ? '+' : ''}${rounded}${unit}`;
}

function extractFoodTokens(text) {
  if (!text) return [];
  return String(text)
    .replace(/（[^）]*）|\([^)]*\)/g, '')
    .split(/[、,，/+\s·]+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 1 && !/^(肉|菜|主食|补充|光盘|大半|一半|少量|几乎没吃)$/.test(s));
}

function isNightHour(ts) {
  const h = new Date(ts).getHours();
  return h >= 22 || h < 6;
}

Page({
  data: {
    activeTab: 'milk', // 'milk' | 'diet' | 'fruit' | 'water' | 'sleep' | 'poop' | 'outdoor' | 'growth'
    trendDays: 7, // 7 | 30
    trendScrollLeft: 9999,
    selectedDates: {
      milk: '',
      water: '',
      sleep: '',
      poop: '',
      outdoor: ''
    },
    pageLimits: {
      milk: 20,
      diet: 20,
      fruit: 20,
      water: 20,
      sleep: 20,
      poop: 20,
      outdoor: 20
    },
    moreCounts: {
      milk: 0,
      diet: 0,
      fruit: 0,
      water: 0,
      sleep: 0,
      poop: 0,
      outdoor: 0
    },
    dietFilter: 'all',
    selectedNewFood: '',
    selectedFruitName: '',
    growthMetric: 'height', // 'height' | 'weight' | 'head'
    growthChartImg: '',
    routineChartImg: '',
    sleepChartMode: 'trend', // 'trend' | 'routine'
    routineInsight: null,

    baby: { name: '小团子', gender: 'boy', birthDate: '', allergies: '' },

    milkList: [],
    milkGroups: [],
    milkTrend: { bars: [], goalPct: 0, goalLabel: '' },
    milkSummary: {
      todayMl: 0,
      todayCount: 0,
      bothCount: 0,
      singleCount: 0,
      avg7CountText: '暂无',
      lastAgoText: '暂无',
      avgIntervalText: '暂无',
      nightTodayCount: 0,
      night7PctText: '暂无'
    },

    dietList: [],
    dietGroups: [],
    dietWeekDetailExpanded: false,
    expandedDietIds: {},
    dietTodaySummary: { todayMealCount: 0, categories: [], eatenLineText: '' },
    dietWeekStats: {
      meatDays: 0,
      seafoodDays: 0,
      eggDays: 0,
      vegDays: 0,
      stapleDays: 0,
      uniqueFoodsCount: 0,
      uniqueFoodsPreview: '',
      subCategoryList: [],
      favoriteFoodsText: '',
      lessEatenFoodsText: '',
      balanceHint: ''
    },
    newFoodTags: [],
    newFoodStats: { total: 0, safeCount: 0, alertCount: 0 },
    recent2DaysWatch: [],
    allergySummary: { items: [], totalCount: 0, recent2DaysCount: 0, summaryNamesText: '' },
    dietShowingHistory: false,

    fruitList: [],
    fruitGroups: [],
    fruitAtlas: [],
    fruitSummary: {
      todayCount: 0,
      todayKindsText: '今日暂未记水果',
      totalKinds: 0,
      favoriteCount: 0,
      alertCount: 0
    },

    waterList: [],
    waterGroups: [],
    waterTrend: { bars: [], goalPct: 0, goalLabel: '' },
    waterSummary: {
      todayMl: 0,
      todayCount: 0,
      avg7CountText: '暂无'
    },

    sleepList: [],
    sleepGroups: [],
    sleepTrend: { bars: [], goalPct: 0, goalLabel: '' },
    sleepSummary: {
      todayTotalText: '0分',
      morningText: '0分',
      afternoonText: '0分',
      nightText: '0分',
      avg7Text: '暂无',
      avgBedtimeText: '暂无',
      avgWakeText: '暂无',
      avgNapsText: '暂无',
      avgNapDurationText: '暂无',
      avgNightText: '暂无',
      calmPctText: '暂无'
    },

    poopList: [],
    poopGroups: [],
    poopTrend: { bars: [], goalPct: 0, goalLabel: '' },
    poopSummary: {
      lastText: '暂无排便记录',
      todayCount: 0,
      needAttention: false,
      avgIntervalText: '暂无',
      recentAlertText: ''
    },

    outdoorList: [],
    outdoorGroups: [],
    outdoorTrend: { bars: [], goalPct: 0, goalLabel: '' },
    outdoorSummary: {
      todayMin: 0,
      goalMin: config.OUTDOOR_DAILY_GOAL_MIN,
      pct: 0,
      avg7Text: '暂无',
      goalDays7: 0
    },

    growthList: [],
    growthEval: {
      latestText: '暂无测量记录',
      status: '',
      color: '#5DBB8A',
      refText: ''
    },

    poopDietModal: {
      visible: false,
      poopTimeText: '',
      poopDesc: '',
      items: []
    },

    showModal: '',
    editingId: '',
    milkTypes: config.MILK_TYPES,
    breastSides: config.BREAST_SIDES,
    mealTypes: config.MEAL_TYPES,
    appetiteLevels: config.APPETITE_LEVELS,
    foodCategories: config.FOOD_CATEGORIES,
    fruitPresets: config.FRUIT_PRESETS,
    fruitAmounts: config.FRUIT_AMOUNT_PRESETS,
    fruitUnits: config.FRUIT_UNITS,
    fruitUnitHint: config.FRUIT_UNIT_HINTS['苹果'] || config.FRUIT_UNIT_DEFAULT_HINT,
    dietFruitUnitHint: config.FRUIT_UNIT_HINTS['苹果'] || config.FRUIT_UNIT_DEFAULT_HINT,
    fruitReactions: ['超爱吃', '一般', '不太爱', '需观察过敏'],
    dishPreviewTags: [],
    waterTypes: config.WATER_TYPES,
    sleepTypes: config.SLEEP_TYPES,
    sleepQualities: config.SLEEP_QUALITIES,
    poopConsistencies: config.POOP_CONSISTENCIES,
    poopColors: config.POOP_COLORS,
    poopAmounts: config.POOP_AMOUNTS,
    outdoorPlaces: config.OUTDOOR_PLACES,
    outdoorWeathers: config.OUTDOOR_WEATHERS,

    milkForm: { milkType: '母乳', side: '双边', amountMl: '', note: '', date: '', time: '' },
    dietForm: createEmptyDietForm('午餐', '', ''),
    fruitForm: { fruitName: '苹果', amount: '半个', reaction: '超爱吃', note: '', date: '', time: '' },
    waterForm: { waterType: '温开水', amountMl: '', note: '', date: '', time: '' },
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
    poopForm: { consistency: '成形软便', color: '黄褐色', amount: '中', note: '', date: '', time: '' },
    outdoorForm: { place: '小区公园', activity: '', durationMin: '60', weather: '☀️ 晴天', note: '', date: '', time: '' },
    growthForm: { heightCm: '', weightKg: '', headCm: '', note: '', date: '' }
  },

  onShow() {
    const elder = app.getElderMode ? app.getElderMode() : false;
    if (app.attachTabBarAutoHide) {
      app.attachTabBarAutoHide(this, (d) => Boolean(d.showModal || (d.poopDietModal && d.poopDietModal.visible)));
    }
    if (app.syncTabBar) {
      app.syncTabBar(this, {
        selected: 1,
        elderMode: elder,
        hidden: Boolean(this.data.showModal || (this.data.poopDietModal && this.data.poopDietModal.visible))
      });
    }
    this.setData({ elderMode: elder });
    if (app.globalData.openHealthTab) {
      const targetTab = app.globalData.openHealthTab;
      app.globalData.openHealthTab = null;
      this.setData({ activeTab: VALID_TABS.includes(targetTab) ? targetTab : 'milk' });
    }
    this.loadHealthData();
  },

  onPullDownRefresh() {
    this.loadHealthData().finally(() => {
      wx.stopPullDownRefresh();
    });
  },

  async loadHealthData() {
    try {
      const ctx = await storage.bootstrap();
      const baby = (ctx && ctx.family && ctx.family.baby) || { name: '小团子', gender: 'boy' };
      const allRecords = await storage.listRecords();
      this._allRecords = allRecords || [];
      this._baby = baby;

      this.setData({ baby });
      this.recomputeAll();
      if (app.globalData.pendingEditRecordId) {
        const editId = app.globalData.pendingEditRecordId;
        const matched = this._allRecords.find((r) => r._id === editId);
        if (matched) {
          app.globalData.pendingEditRecordId = null;
          this.openEditModal({ currentTarget: { dataset: { id: editId } } });
        }
      }
    } catch (err) {
      wx.showToast({ title: err.message || '加载失败', icon: 'none' });
    }
  },

  recomputeAll() {
    this.processMilkRecords();
    this.processDietRecords();
    this.processFruitRecords();
    this.processWaterRecords();
    this.processSleepRecords();
    this.processPoopRecords();
    this.processOutdoorRecords();
    this.processGrowthRecords();
    this.renderActiveChart();
  },

  switchTab(e) {
    const tab = e.currentTarget.dataset.tab;
    const updates = { activeTab: tab };
    if (this.data.trendDays === 30) {
      updates.trendScrollLeft = this.data.trendScrollLeft === 9999 ? 9998 : 9999;
    }
    this.setData(updates, () => {
      this.renderActiveChart();
    });
  },

  switchSleepChartMode(e) {
    const mode = e.currentTarget.dataset.mode === 'trend' ? 'trend' : 'routine';
    if (mode === this.data.sleepChartMode) return;
    this.setData({ sleepChartMode: mode }, () => {
      if (mode === 'routine') {
        this.renderRoutineCanvas();
      }
    });
  },

  setTrendDays(e) {
    const days = Number(e.currentTarget.dataset.days) === 30 ? 30 : 7;
    if (days === this.data.trendDays) return;
    const updates = { trendDays: days };
    if (days === 30) {
      updates.trendScrollLeft = this.data.trendScrollLeft === 9999 ? 9998 : 9999;
    }
    this.setData(updates, () => {
      this.processMilkRecords();
      this.processWaterRecords();
      this.processSleepRecords();
      this.processPoopRecords();
      this.processOutdoorRecords();
    });
  },

  loadMore(e) {
    const tab = e.currentTarget.dataset.tab;
    if (!tab) return;
    const nextLimit = (this.data.pageLimits[tab] || 20) + 20;
    this.setData({ [`pageLimits.${tab}`]: nextLimit }, () => {
      this.refreshTabByKey(tab);
    });
  },

  openDayHistory(e) {
    const date = e.currentTarget.dataset.date;
    if (!date) return;
    wx.navigateTo({
      url: `/pages/history/history?range=date&date=${encodeURIComponent(date)}`
    });
  },

  toggleTrendDate(e) {
    const tab = e.currentTarget.dataset.tab;
    const dateKey = e.currentTarget.dataset.date;
    if (!tab || !dateKey) return;
    const current = this.data.selectedDates[tab] || '';
    const nextVal = current === dateKey ? '' : dateKey;
    this.setData({ [`selectedDates.${tab}`]: nextVal }, () => {
      this.refreshTabByKey(tab);
    });
  },

  clearTrendDate(e) {
    const tab = e.currentTarget.dataset.tab;
    if (!tab) return;
    this.setData({ [`selectedDates.${tab}`]: '' }, () => {
      this.refreshTabByKey(tab);
    });
  },

  refreshTabByKey(tab) {
    if (tab === 'milk') this.processMilkRecords();
    else if (tab === 'diet') this.processDietRecords();
    else if (tab === 'fruit') this.processFruitRecords();
    else if (tab === 'water') this.processWaterRecords();
    else if (tab === 'sleep') this.processSleepRecords();
    else if (tab === 'poop') this.processPoopRecords();
    else if (tab === 'outdoor') this.processOutdoorRecords();
  },

  setDietFilter(e) {
    this.setData({ dietFilter: e.currentTarget.dataset.filter, selectedNewFood: '' }, () => {
      this.processDietRecords();
    });
  },

  toggleDietWeekDetail() {
    this.setData({
      dietWeekDetailExpanded: !this.data.dietWeekDetailExpanded
    });
  },

  toggleDietRecordDetail(e) {
    const id = e.currentTarget.dataset.id;
    if (!id) return;
    const cur = Boolean(this.data.expandedDietIds && this.data.expandedDietIds[id]);
    this.setData({
      [`expandedDietIds.${id}`]: !cur
    });
  },

  toggleNewFoodFilter(e) {
    const food = e.currentTarget.dataset.food || '';
    const nextVal = this.data.selectedNewFood === food ? '' : food;
    this.setData({ selectedNewFood: nextVal, dietFilter: 'all' }, () => {
      this.processDietRecords();
    });
  },

  openCategoryHistory(e) {
    const category = (e && e.currentTarget && e.currentTarget.dataset && e.currentTarget.dataset.category) || 'all';
    wx.navigateTo({ url: `/pages/history/history?category=${encodeURIComponent(category)}` });
  },

  openDietHistory() {
    wx.navigateTo({ url: '/pages/history/history?category=diet' });
  },

  clearNewFoodFilter() {
    this.setData({ selectedNewFood: '', dietFilter: 'all' }, () => {
      this.processDietRecords();
    });
  },

  toggleFruitFilter(e) {
    const name = e.currentTarget.dataset.name || '';
    const nextVal = this.data.selectedFruitName === name ? '' : name;
    this.setData({ selectedFruitName: nextVal }, () => {
      this.processFruitRecords();
    });
  },

  clearFruitFilter() {
    this.setData({ selectedFruitName: '' }, () => {
      this.processFruitRecords();
    });
  },

  switchGrowthMetric(e) {
    this.setData({ growthMetric: e.currentTarget.dataset.metric, growthChartImg: '' }, () => {
      this.processGrowthRecords();
      this.renderActiveChart();
    });
  },

  processMilkRecords() {
    const now = Date.now();
    const daysCount = this.data.trendDays;
    const selectedDate = this.data.selectedDates.milk || '';
    const raw = (this._allRecords || [])
      .filter((r) => r.type === 'milk')
      .sort((a, b) => b.recordTime - a.recordTime);

    let todayMl = 0;
    let todayCount = 0;
    let bothCount = 0;
    let singleCount = 0;
    let nightTodayCount = 0;
    let count7Total = 0;
    let night7Count = 0;
    const dayCounts = {};
    const recent7Ts = [];

    raw.forEach((r) => {
      const p = r.payload || {};
      const ml = Number(p.amountMl) || 0;
      const isNight = isNightHour(r.recordTime);
      if (isSameDay(r.recordTime, now)) {
        todayMl += ml;
        todayCount += 1;
        if (p.side === '双边') bothCount += 1;
        else if (p.side === '单边') singleCount += 1;
        if (isNight) nightTodayCount += 1;
      }
      if (now - r.recordTime <= 7 * 86400000) {
        const dk = formatDate(r.recordTime);
        dayCounts[dk] = (dayCounts[dk] || 0) + 1;
        count7Total += 1;
        if (isNight) night7Count += 1;
        recent7Ts.push(r.recordTime);
      }
    });

    const dayKeys = Object.keys(dayCounts);
    const totalCount7 = dayKeys.reduce((sum, k) => sum + dayCounts[k], 0);
    const avg7Count = dayKeys.length > 0 ? Math.round((totalCount7 / dayKeys.length) * 10) / 10 : 0;

    let lastAgoText = '暂无';
    if (raw.length > 0) {
      lastAgoText = formatRelativeDuration(raw[0].recordTime, now).text;
    }

    let avgIntervalText = '暂无';
    if (recent7Ts.length >= 2) {
      recent7Ts.sort((a, b) => a - b);
      const gaps = [];
      for (let i = 1; i < recent7Ts.length; i++) {
        const gapMin = (recent7Ts[i] - recent7Ts[i - 1]) / 60000;
        if (gapMin >= 20 && gapMin <= 720) gaps.push(gapMin);
      }
      if (gaps.length > 0) {
        const avgMin = gaps.reduce((s, v) => s + v, 0) / gaps.length;
        avgIntervalText = avgMin >= 60 ? `${(avgMin / 60).toFixed(1)}h` : `${Math.round(avgMin)}分`;
      }
    }

    const night7PctText =
      count7Total > 0 ? `${Math.round((night7Count / count7Total) * 100)}%（${night7Count}次）` : '暂无';

    const mapped = raw
      .filter((r) => (selectedDate ? formatDate(r.recordTime) === selectedDate : isSameDay(r.recordTime, now)))
      .map((r) => {
        const p = r.payload || {};
        return {
          _id: r._id,
          dateKey: formatDate(r.recordTime),
          milkType: p.milkType || '母乳',
          side: p.side || '',
          amountMl: Number(p.amountMl) || 0,
          isNight: isNightHour(r.recordTime),
          note: p.note || '',
          timeText: formatTime(r.recordTime),
          creatorRole: r.creatorRole || '家人'
        };
      });

    const milkTrend = buildDayTrend(
      raw,
      () => 1,
      (v) => (v > 0 ? `${v}${daysCount === 7 ? '次' : ''}` : ''),
      daysCount,
      now,
      { selectedDate }
    );

    const milkLimit = selectedDate ? mapped.length : this.data.pageLimits.milk || 20;
    const milkVisible = mapped.slice(0, milkLimit);

    this.setData({
      milkSummary: {
        todayMl,
        todayCount,
        bothCount,
        singleCount,
        avg7CountText: avg7Count > 0 ? `${avg7Count}次` : '暂无',
        lastAgoText,
        avgIntervalText,
        nightTodayCount,
        night7PctText
      },
      milkTrend,
      milkList: mapped,
      milkGroups: groupListByDate(milkVisible, now),
      'moreCounts.milk': Math.max(0, mapped.length - milkVisible.length)
    });
  },

  processFruitRecords() {
    const now = Date.now();
    const selectedFruitName = this.data.selectedFruitName || '';
    const rawFruit = (this._allRecords || [])
      .filter((r) => r.type === 'fruit')
      .sort((a, b) => b.recordTime - a.recordTime);
    const dietFruitRecs = (this._allRecords || []).filter(
      (r) => r.type === 'diet' && r.payload && r.payload.mealType === '水果'
    );

    const combined = rawFruit
      .map((r) => ({
        _id: r._id,
        fruitName: (r.payload && r.payload.fruitName) || '水果',
        amount: (r.payload && r.payload.amount) || '',
        reaction: (r.payload && r.payload.reaction) || '',
        note: (r.payload && r.payload.note) || '',
        recordTime: r.recordTime,
        creatorRole: r.creatorRole || '家人',
        isFromDiet: false
      }))
      .concat(
        dietFruitRecs.map((r) => {
          const p = r.payload || {};
          const rawName = (p.extraFood || p.food || '水果').split(/[、,，\s]/)[0] || '水果';
          return {
            _id: r._id,
            fruitName: rawName,
            amount: p.appetite || '',
            reaction: p.allergyNote ? '需观察过敏' : '',
            note: p.allergyNote || p.food || '',
            recordTime: r.recordTime,
            creatorRole: r.creatorRole || '家人',
            isFromDiet: true
          };
        })
      )
      .sort((a, b) => b.recordTime - a.recordTime);

    const todayNames = [];
    let todayCount = 0;
    const atlasMap = new Map();

    combined.forEach((item) => {
      const name = String(item.fruitName || '水果').trim();
      if (isSameDay(item.recordTime, now)) {
        todayCount += 1;
        if (!todayNames.includes(name)) todayNames.push(name);
      }
      if (!atlasMap.has(name)) {
        atlasMap.set(name, { name, count: 0, latestReaction: item.reaction || '' });
      }
      const entry = atlasMap.get(name);
      entry.count += 1;
      if (!entry.latestReaction && item.reaction) {
        entry.latestReaction = item.reaction;
      }
    });

    const fruitAtlas = Array.from(atlasMap.values())
      .map((entry) => {
        const react = entry.latestReaction;
        let badgeClass = 'pill-green';
        let icon = '✅';
        if (react === '需观察过敏') {
          badgeClass = 'pill-red';
          icon = '⚠️';
        } else if (react === '超爱吃') {
          badgeClass = 'pill-warm';
          icon = '❤️';
        } else if (react === '不太爱') {
          badgeClass = 'pill-gray';
          icon = '😐';
        }
        return {
          ...entry,
          badgeClass,
          icon,
          isSelected: selectedFruitName === entry.name
        };
      })
      .sort((a, b) => b.count - a.count);

    const fruitList = combined
      .filter((item) =>
        selectedFruitName
          ? String(item.fruitName || '').trim() === selectedFruitName
          : isSameDay(item.recordTime, now)
      )
      .map((item) => ({
        _id: item._id,
        dateKey: formatDate(item.recordTime),
        fruitName: item.fruitName,
        amount: item.amount,
        reaction: item.reaction,
        reactionBadgeClass:
          item.reaction === '需观察过敏'
            ? 'pill-red'
            : item.reaction === '超爱吃'
              ? 'pill-warm'
              : 'pill-gray',
        note: item.note,
        timeText: formatTime(item.recordTime),
        creatorRole: item.creatorRole,
        isFromDiet: item.isFromDiet
      }));

    const fruitLimit = selectedFruitName ? fruitList.length : this.data.pageLimits.fruit || 20;
    const fruitVisible = fruitList.slice(0, fruitLimit);

    this.setData({
      fruitSummary: {
        todayCount,
        todayKindsText: todayNames.length > 0 ? todayNames.join('、') : '今日暂未记水果',
        totalKinds: fruitAtlas.length,
        favoriteCount: fruitAtlas.filter((f) => f.latestReaction === '超爱吃').length,
        alertCount: fruitAtlas.filter((f) => f.latestReaction === '需观察过敏').length
      },
      fruitAtlas,
      fruitList,
      fruitGroups: groupListByDate(fruitVisible, now),
      'moreCounts.fruit': Math.max(0, fruitList.length - fruitVisible.length)
    });
  },

  processWaterRecords() {
    const now = Date.now();
    const daysCount = this.data.trendDays;
    const selectedDate = this.data.selectedDates.water || '';
    const raw = (this._allRecords || [])
      .filter((r) => r.type === 'water')
      .sort((a, b) => b.recordTime - a.recordTime);

    let todayMl = 0;
    let todayCount = 0;
    const dayCounts = {};
    raw.forEach((r) => {
      const p = r.payload || {};
      const ml = Number(p.amountMl) || 0;
      if (isSameDay(r.recordTime, now)) {
        todayMl += ml;
        todayCount += 1;
      }
      if (now - r.recordTime <= 7 * 86400000) {
        const dk = formatDate(r.recordTime);
        dayCounts[dk] = (dayCounts[dk] || 0) + 1;
      }
    });

    const dayKeys = Object.keys(dayCounts);
    const totalCount7 = dayKeys.reduce((sum, k) => sum + dayCounts[k], 0);
    const avg7Count = dayKeys.length > 0 ? Math.round((totalCount7 / dayKeys.length) * 10) / 10 : 0;

    const waterList = raw
      .filter((r) => (selectedDate ? formatDate(r.recordTime) === selectedDate : isSameDay(r.recordTime, now)))
      .map((r) => {
        const p = r.payload || {};
        return {
          _id: r._id,
          dateKey: formatDate(r.recordTime),
          waterType: p.waterType || '温开水',
          amountMl: Number(p.amountMl) || 0,
          note: p.note || '',
          timeText: formatTime(r.recordTime),
          creatorRole: r.creatorRole || '家人'
        };
      });

    const waterTrend = buildDayTrend(
      raw,
      () => 1,
      (v) => (v > 0 ? `${v}${daysCount === 7 ? '次' : ''}` : ''),
      daysCount,
      now,
      { selectedDate }
    );

    const waterLimit = selectedDate ? waterList.length : this.data.pageLimits.water || 20;
    const waterVisible = waterList.slice(0, waterLimit);

    this.setData({
      waterSummary: {
        todayMl,
        todayCount,
        avg7CountText: avg7Count > 0 ? `${avg7Count}次` : '暂无'
      },
      waterTrend,
      waterList,
      waterGroups: groupListByDate(waterVisible, now),
      'moreCounts.water': Math.max(0, waterList.length - waterVisible.length)
    });
  },

  processDietRecords() {
    const now = Date.now();
    const raw = (this._allRecords || [])
      .filter((r) => r.type === 'diet')
      .sort((a, b) => b.recordTime - a.recordTime);
    const rawTodaySummary = summarizeTodayDietGroups(raw, now);
    const compactCategories = (rawTodaySummary.categories || []).map((c) => ({
      ...c,
      shortStatus:
        c.count === 0
          ? '未吃'
          : c.latestAmount
            ? String(c.latestAmount).replace(/\(.*?\)/g, '')
            : '已吃'
    }));
    const eatenParts = compactCategories
      .filter((c) => c.count > 0 && c.foodsText && c.foodsText !== '今日暂未记录')
      .map((c) => `${c.icon} ${c.foodsText}`);
    const dietTodaySummary = {
      ...rawTodaySummary,
      categories: compactCategories,
      eatenLineText: eatenParts.join(' · ')
    };

    // 近7天五大类营养覆盖率、二级子类统计、三级去重食材数与近30天喜好统计
    const meatDaySet = new Set();
    const seafoodDaySet = new Set();
    const eggDaySet = new Set();
    const vegDaySet = new Set();
    const stapleDaySet = new Set();
    const foodSet = new Set();
    const subCatMap = {};
    const foodPrefMap = new Map();
    let recent7MealCount = 0;

    const recordClassifiedPref = (items, fallbackAmt) => {
      items.forEach((it) => {
        const amt = it.amount || fallbackAmt;
        const isGood = isGoodAppetite(amt);
        const isPoor = isPoorAppetite(amt);
        if (!isGood && !isPoor) return;
        const name = it.canonical;
        if (!foodPrefMap.has(name)) foodPrefMap.set(name, { name, good: 0, poor: 0 });
        const item = foodPrefMap.get(name);
        if (isGood) item.good += 1;
        if (isPoor) item.poor += 1;
      });
    };

    raw.forEach((r) => {
      const p = r.payload || {};
      const ageMs = now - r.recordTime;
      const classified = extractDietClassifiedItems(p);

      if (ageMs <= 7 * 86400000) {
        recent7MealCount += 1;
        const dk = formatDate(r.recordTime);
        if (hasDietCategory(p, 'meat')) meatDaySet.add(dk);
        if (hasDietCategory(p, 'seafood')) seafoodDaySet.add(dk);
        if (hasDietCategory(p, 'egg')) eggDaySet.add(dk);
        if (hasDietCategory(p, 'veg')) vegDaySet.add(dk);
        if (hasDietCategory(p, 'staple')) stapleDaySet.add(dk);

        classified.forEach((it) => {
          foodSet.add(it.canonical);
          if (!subCatMap[it.subCat]) {
            subCatMap[it.subCat] = { subCat: it.subCat, count: 0, foods: new Set() };
          }
          subCatMap[it.subCat].count += 1;
          subCatMap[it.subCat].foods.add(it.canonical);
        });
      }
      if (ageMs <= 30 * 86400000) {
        recordClassifiedPref(classified, p.appetite);
      }
    });

    const uniqueFoods = Array.from(foodSet);
    const subCategoryList = Object.values(subCatMap)
      .map((x) => ({
        subCat: x.subCat,
        count: x.count,
        foodsText: Array.from(x.foods).slice(0, 4).join('、')
      }))
      .sort((a, b) => b.count - a.count);

    const prefList = Array.from(foodPrefMap.values());
    const favoriteFoods = prefList
      .filter((x) => x.good >= 1 && x.good >= x.poor)
      .sort((a, b) => b.good - a.good)
      .slice(0, 4)
      .map((x) => x.name);
    const lessEatenFoods = prefList
      .filter((x) => x.poor >= 1 && x.poor > x.good)
      .sort((a, b) => b.poor - a.poor)
      .slice(0, 4)
      .map((x) => x.name);

    let balanceHint = '';
    if (recent7MealCount === 0) {
      balanceHint = '近7天暂无辅食记录，记几顿就能看到营养搭配提示啦';
    } else {
      const catArr = [
        { label: '肉禽', days: meatDaySet.size },
        { label: '海鲜', days: seafoodDaySet.size },
        { label: '蛋类', days: eggDaySet.size },
        { label: '蔬菜', days: vegDaySet.size },
        { label: '主食', days: stapleDaySet.size }
      ].sort((a, b) => a.days - b.days);
      const lowCats = catArr.filter((c) => c.days < 3);
      if (lowCats.length > 0) {
        const desc = lowCats.slice(0, 3).map((c) => `${c.label}（${c.days}/7天）`).join('、');
        balanceHint = `💡 本周 ${desc} 覆盖偏少，明天可以优先安排`;
      } else if (catArr[0].days >= 4) {
        balanceHint = '✨ 本周肉禽、海鲜、蛋、菜、主食搭配很均衡，继续保持！';
      } else {
        balanceHint = `💡 本周五大类整体不错，可适当多换些${catArr[0].label}花样`;
      }
    }

    const dietWeekStats = {
      meatDays: meatDaySet.size,
      seafoodDays: seafoodDaySet.size,
      eggDays: eggDaySet.size,
      vegDays: vegDaySet.size,
      stapleDays: stapleDaySet.size,
      uniqueFoodsCount: uniqueFoods.length,
      uniqueFoodsPreview: uniqueFoods.slice(0, 6).join('、'),
      subCategoryList,
      favoriteFoodsText: favoriteFoods.join('、'),
      lessEatenFoodsText: lessEatenFoods.join('、'),
      balanceHint
    };

    const selectedNewFood = this.data.selectedNewFood || '';
    const allergySummary = buildAllergySummary(
      this._allRecords || [],
      this._baby && this._baby.allergies,
      now
    );

    // 观察区仅展示近 2 天（48小时）的新食材/过敏观察记录
    const recent2DaysWatch = [];
    raw.forEach((r) => {
      const p = r.payload || {};
      const hasAllergy = isRealAllergyNote(p.allergyNote);
      if ((p.isNewFood || hasAllergy) && now - r.recordTime >= 0 && now - r.recordTime <= 48 * 3600000) {
        const label = p.dishName || p.food || '新食材';
        recent2DaysWatch.push({
          id: r._id,
          food: label,
          hasAlert: hasAllergy,
          note: hasAllergy ? p.allergyNote : '新食材观察中（48h内）',
          timeText: formatDateTime(r.recordTime),
          isSelected: selectedNewFood === label
        });
      }
    });
    (this._allRecords || [])
      .filter((r) => r.type === 'fruit' && r.payload && r.payload.reaction === '需观察过敏' && now - r.recordTime >= 0 && now - r.recordTime <= 48 * 3600000)
      .forEach((r) => {
        const p = r.payload || {};
        recent2DaysWatch.push({
          id: r._id,
          food: p.fruitName || '水果',
          hasAlert: true,
          note: p.note || '水果需观察过敏（48h内）',
          timeText: formatDateTime(r.recordTime),
          isSelected: false
        });
      });

    const filter = this.data.dietFilter;
    let filtered = raw;
    let dietShowingHistory = false;
    if (selectedNewFood) {
      dietShowingHistory = true;
      filtered = raw.filter((r) => {
        const p = r.payload || {};
        const fullText = [p.dishName, p.food, p.extraFood, p.allergyNote].filter(Boolean).join(' ');
        return fullText.includes(selectedNewFood);
      });
    } else if (filter === 'new_allergy') {
      dietShowingHistory = true;
      filtered = raw.filter((r) => r.payload && (r.payload.isNewFood || isRealAllergyNote(r.payload.allergyNote)));
    } else {
      // 默认辅食明细仅显示当天明细
      filtered = raw.filter((r) => isSameDay(r.recordTime, now));
      if (filter === 'meat' || filter === 'seafood' || filter === 'egg' || filter === 'veg' || filter === 'staple') {
        filtered = filtered.filter((r) => hasDietCategory(r.payload, filter));
      }
    }

    const isMajorCatFilter = ['meat', 'seafood', 'egg', 'veg', 'staple'].includes(filter);
    const filterCatMeta = isMajorCatFilter
      ? config.FOOD_CATEGORIES.find((c) => c.key === filter)
      : null;

    const dietList = filtered.map((r) => {
      const p = r.payload || {};
      const groupItems = extractDietGroupItems(p);
      let briefSummary = '';
      if (isMajorCatFilter && filterCatMeta) {
        const allClassified = extractDietClassifiedItems(p);
        const catItems = allClassified.filter((it) => it.majorKey === filter);
        const rawGroupFood =
          p.foodGroups && p.foodGroups[filter] ? String(p.foodGroups[filter].food || '').trim() : '';
        const rawGroupAmt =
          p.foodGroups && p.foodGroups[filter] ? String(p.foodGroups[filter].amount || '').trim() : '';
        const rawGroupClassified = rawGroupFood ? extractDietClassifiedItems({ foodGroups: { [filter]: { food: rawGroupFood } } }) : [];
        const rawGroupIsPure =
          Boolean(rawGroupFood) &&
          rawGroupClassified.length > 0 &&
          rawGroupClassified.every((it) => it.majorKey === filter);

        if (rawGroupIsPure) {
          briefSummary = `${filterCatMeta.icon} ${rawGroupFood}`;
        } else if (catItems.length > 0) {
          const names = Array.from(new Set(catItems.map((it) => it.canonical)));
          briefSummary = `${filterCatMeta.icon} ${names.join('、')}`;
        } else if (rawGroupAmt) {
          briefSummary = `${filterCatMeta.icon} ${filterCatMeta.label}（${rawGroupAmt}）`;
        } else {
          briefSummary = `${filterCatMeta.icon} ${p.food || filterCatMeta.label}`;
        }
      } else {
        const briefParts = groupItems.map((g) => `${g.icon} ${g.food}`);
        if (p.extraFood) briefParts.push(p.extraFood);
        briefSummary = briefParts.join(' · ') || (!p.dishName ? p.food || '已记录辅食' : '');
      }

      return {
        _id: r._id,
        dateKey: formatDate(r.recordTime),
        mealType: p.mealType || '饮食',
        dishName: p.dishName || '',
        appetite: p.appetite || '',
        appetiteBadgeClass: getAmountBadgeClass(p.appetite || ''),
        food: isMajorCatFilter && briefSummary ? briefSummary : p.food || '',
        extraFood: p.extraFood || '',
        groupItems,
        briefSummary,
        isNewFood: Boolean(p.isNewFood),
        allergyNote: p.allergyNote || '',
        timeText: formatTime(r.recordTime),
        creatorRole: r.creatorRole || '家人'
      };
    });

    const dietLimit = dietShowingHistory ? this.data.pageLimits.diet || 20 : dietList.length;
    const dietVisible = dietList.slice(0, dietLimit);

    this.setData({
      dietList,
      dietGroups: groupListByDate(dietVisible, now),
      'moreCounts.diet': Math.max(0, dietList.length - dietVisible.length),
      dietShowingHistory,
      recent2DaysWatch,
      allergySummary,
      newFoodTags: recent2DaysWatch,
      newFoodStats: {
        total: recent2DaysWatch.length,
        safeCount: recent2DaysWatch.filter((t) => !t.hasAlert).length,
        alertCount: recent2DaysWatch.filter((t) => t.hasAlert).length
      },
      dietTodaySummary,
      dietWeekStats
    });
  },

  processSleepRecords() {
    const now = Date.now();
    const daysCount = this.data.trendDays;
    const selectedDate = this.data.selectedDates.sleep || '';
    const raw = (this._allRecords || [])
      .filter((r) => r.type === 'sleep')
      .sort((a, b) => b.recordTime - a.recordTime);

    let todayMorningMin = 0;
    let todayAfternoonMin = 0;
    let todayNightMin = 0;

    raw.forEach((r) => {
      const p = r.payload || {};
      const mins = Number(p.durationMin) || 0;
      const startTs = p.startTime || r.recordTime;
      const refTs = p.endTime || r.recordTime;
      if (isSameDay(refTs, now)) {
        if (p.sleepType === '夜觉') {
          todayNightMin += mins;
        } else if (p.sleepType === '上午觉') {
          todayMorningMin += mins;
        } else if (p.sleepType === '下午觉') {
          todayAfternoonMin += mins;
        } else {
          const startHour = new Date(startTs).getHours();
          if (startHour < 12) todayMorningMin += mins;
          else todayAfternoonMin += mins;
        }
      }
    });

    // 作息规律统计（近7天：夜觉同晚首尾聚合、日均小睡与日均总睡眠优先按完整自然日且30分钟内接觉合并）
    const rhythmStats = summarizeSleepRhythm(raw, {
      endTs: now,
      days: 7,
      excludeToday: true
    });
    const avg7Min = rhythmStats.avgDailySleepMin;
    const todayTotalMin = todayMorningMin + todayAfternoonMin + todayNightMin;
    const {
      avgBedtimeText,
      avgWakeText,
      avgNapsText,
      avgNapDurationText,
      avgNightText,
      calmPctText
    } = rhythmStats;

    const sleepList = raw
      .filter((r) => {
        const refTs = (r.payload && r.payload.endTime) || r.recordTime;
        return selectedDate ? formatDate(refTs) === selectedDate : isSameDay(refTs, now);
      })
      .map((r) => {
        const p = r.payload || {};
        const startTs = p.startTime || r.recordTime;
        const refTs = p.endTime || r.recordTime;
        const startStr = formatTime(startTs);
        const endStr = p.endTime ? formatTime(p.endTime) : '';
        const sleepType = p.sleepType || '睡眠';
        const typeBadgeClass =
          sleepType === '上午觉' ? 'pill-warm' : sleepType === '下午觉' ? 'pill-green' : 'pill-blue';
        return {
          _id: r._id,
          dateKey: formatDate(refTs),
          sleepType,
          typeBadgeClass,
          durationText: formatDurationMin(p.durationMin),
          rangeText: endStr ? `${startStr} ~ ${endStr}` : startStr,
          quality: p.quality || '',
          note: p.note || '',
          creatorRole: r.creatorRole || '家人'
        };
      });

    const sleepTrend = buildDayTrend(
      raw,
      (r) => Number(r.payload && r.payload.durationMin) || 0,
      (v) => (v > 0 ? `${(v / 60).toFixed(1)}${daysCount === 7 ? 'h' : ''}` : ''),
      daysCount,
      now,
      {
        getRecordTs: (r) => (r.payload && r.payload.endTime) || r.recordTime,
        selectedDate,
        goalValue: SLEEP_GOAL_MIN,
        goalLabel: '11h参考线'
      }
    );

    const sleepLimit = selectedDate ? sleepList.length : this.data.pageLimits.sleep || 20;
    const sleepVisible = sleepList.slice(0, sleepLimit);
    const routineInsight = analyzeRoutineRhythm(this._allRecords || [], this._baby || {}, {
      endTs: now
    });

    this.setData({
      sleepSummary: {
        todayTotalText: todayTotalMin > 0 ? formatDurationMin(todayTotalMin) : '0分',
        morningText: todayMorningMin > 0 ? formatDurationMin(todayMorningMin) : '0分',
        afternoonText: todayAfternoonMin > 0 ? formatDurationMin(todayAfternoonMin) : '0分',
        nightText: todayNightMin > 0 ? formatDurationMin(todayNightMin) : '0分',
        avg7Text: avg7Min > 0 ? formatDurationMin(avg7Min) : '暂无',
        avgBedtimeText,
        avgWakeText,
        avgNapsText,
        avgNapDurationText,
        avgNightText,
        calmPctText
      },
      routineInsight,
      sleepTrend,
      sleepList,
      sleepGroups: groupListByDate(sleepVisible, now),
      'moreCounts.sleep': Math.max(0, sleepList.length - sleepVisible.length)
    });
  },

  processPoopRecords() {
    const now = Date.now();
    const daysCount = this.data.trendDays;
    const selectedDate = this.data.selectedDates.poop || '';
    const raw = (this._allRecords || [])
      .filter((r) => r.type === 'poop')
      .sort((a, b) => b.recordTime - a.recordTime);

    let lastText = '暂无排便记录';
    let needAttention = false;
    if (raw.length > 0) {
      const rel = formatRelativeDuration(raw[0].recordTime, now);
      lastText = `距离上次排便：${rel.text}`;
      needAttention = rel.hours >= 48;
    }

    const todayCount = raw.filter((r) => isSameDay(r.recordTime, now)).length;

    // 近30天平均排便间隔（平时正常便也完全适用）
    const recent30 = raw.filter((r) => now - r.recordTime <= 30 * 86400000);
    let avgIntervalText = '暂无';
    if (recent30.length >= 2) {
      const spanHours = (recent30[0].recordTime - recent30[recent30.length - 1].recordTime) / 3600000;
      const avgHours = spanHours / (recent30.length - 1);
      if (avgHours >= 24) {
        avgIntervalText = `约 ${(avgHours / 24).toFixed(1)} 天/次`;
      } else {
        avgIntervalText = `约 ${Math.max(1, Math.round(avgHours))} 小时/次`;
      }
    }

    // 仅在近30天存在异常便时，汇总异常原因（平时全正常则不展示冗余性状分布）
    const alertCounts = {};
    let alertTotal = 0;
    recent30.forEach((r) => {
      const p = r.payload || {};
      const isAlert = p.consistency === '水样稀便' || p.consistency === '偏干硬' || p.color === '异常色';
      if (isAlert) {
        alertTotal += 1;
        const label = p.color === '异常色' ? '颜色异常' : p.consistency || '异常';
        alertCounts[label] = (alertCounts[label] || 0) + 1;
      }
    });
    const recentAlertText =
      alertTotal > 0
        ? `近30天异常 ${alertTotal} 次：${Object.keys(alertCounts)
            .map((k) => `${k}×${alertCounts[k]}`)
            .join('、')}`
        : '';

    const poopList = raw
      .filter((r) => (selectedDate ? formatDate(r.recordTime) === selectedDate : isSameDay(r.recordTime, now)))
      .map((r) => {
        const p = r.payload || {};
        const isAlert = p.consistency === '水样稀便' || p.consistency === '偏干硬' || p.color === '异常色';
        return {
          _id: r._id,
          dateKey: formatDate(r.recordTime),
          recordTime: r.recordTime,
          consistency: p.consistency || '成形软便',
          color: p.color || '',
          amount: p.amount || '',
          note: p.note || '',
          isAlert,
          timeText: formatTime(r.recordTime),
          fullTimeText: formatDateTime(r.recordTime),
          creatorRole: r.creatorRole || '家人'
        };
      });

    const poopTrend = buildDayTrend(
      raw,
      () => 1,
      (v) => (v > 0 ? `${v}${daysCount === 7 ? '次' : ''}` : ''),
      daysCount,
      now,
      { selectedDate }
    );

    const poopLimit = selectedDate ? poopList.length : this.data.pageLimits.poop || 20;
    const poopVisible = poopList.slice(0, poopLimit);

    this.setData({
      poopSummary: {
        lastText,
        todayCount,
        needAttention,
        avgIntervalText,
        recentAlertText
      },
      poopTrend,
      poopList,
      poopGroups: groupListByDate(poopVisible, now),
      'moreCounts.poop': Math.max(0, poopList.length - poopVisible.length)
    });
  },

  inspectPoopDiet24h(e) {
    const id = e.currentTarget.dataset.id;
    const poopRec = (this._allRecords || []).find((r) => r._id === id);
    if (!poopRec) return;

    const endTs = poopRec.recordTime;
    const startTs = endTs - 24 * 3600000;
    const p = poopRec.payload || {};
    const related = (this._allRecords || [])
      .filter((r) => {
        if (r.recordTime < startTs || r.recordTime > endTs) return false;
        return r.type === 'diet' || r.type === 'fruit' || r.type === 'milk';
      })
      .sort((a, b) => b.recordTime - a.recordTime)
      .map((r) => {
        const rp = r.payload || {};
        let tag = '饮食';
        let tagClass = 'pill-warm';
        let content = '';
        if (r.type === 'diet') {
          tag = rp.mealType || '辅食';
          content = rp.food || '辅食记录';
          if (rp.isNewFood) content = `【新食材】${content}`;
          if (rp.allergyNote) content += `（⚠️ ${rp.allergyNote}）`;
        } else if (r.type === 'fruit') {
          tag = '水果';
          tagClass = 'pill-green';
          content = `${rp.fruitName || '水果'}${rp.amount ? ' · ' + rp.amount : ''}${rp.reaction ? ' · ' + rp.reaction : ''}`;
        } else if (r.type === 'milk') {
          tag = rp.milkType || '奶量';
          tagClass = 'pill-blue';
          content = rp.amountMl > 0 ? `${rp.amountMl}ml` : rp.side ? `亲喂·${rp.side}` : '喝奶 1 次';
        }
        const hoursBefore = Math.max(0.1, (endTs - r.recordTime) / 3600000);
        return {
          _id: r._id,
          tag,
          tagClass,
          content,
          timeText: formatDateTime(r.recordTime),
          hoursBeforeText: `${hoursBefore >= 1 ? hoursBefore.toFixed(1) + '小时前' : Math.round(hoursBefore * 60) + '分钟前'}`
        };
      });

    this.setData({
      poopDietModal: {
        visible: true,
        poopTimeText: formatDateTime(endTs),
        poopDesc: `${p.consistency || '异常'}${p.color ? ' · ' + p.color : ''}${p.note ? ' · ' + p.note : ''}`,
        items: related
      }
    });
  },

  closePoopDietModal() {
    this.setData({ 'poopDietModal.visible': false });
  },

  processOutdoorRecords() {
    const now = Date.now();
    const daysCount = this.data.trendDays;
    const selectedDate = this.data.selectedDates.outdoor || '';
    const raw = (this._allRecords || [])
      .filter((r) => r.type === 'outdoor')
      .sort((a, b) => b.recordTime - a.recordTime);

    let todayMin = 0;
    const dayTotals = {};
    raw.forEach((r) => {
      const p = r.payload || {};
      const mins = Number(p.durationMin) || 0;
      if (isSameDay(r.recordTime, now)) {
        todayMin += mins;
      }
      if (now - r.recordTime <= 7 * 86400000) {
        const dk = formatDate(r.recordTime);
        dayTotals[dk] = (dayTotals[dk] || 0) + mins;
      }
    });

    const goalMin = config.OUTDOOR_DAILY_GOAL_MIN;
    const dayKeys = Object.keys(dayTotals);
    const total7 = dayKeys.reduce((sum, k) => sum + dayTotals[k], 0);
    const avg7Min = dayKeys.length > 0 ? Math.round(total7 / dayKeys.length) : 0;
    const goalDays7 = dayKeys.filter((k) => dayTotals[k] >= goalMin).length;
    const pct = Math.min(100, Math.round((todayMin / goalMin) * 100));

    const outdoorList = raw
      .filter((r) => (selectedDate ? formatDate(r.recordTime) === selectedDate : isSameDay(r.recordTime, now)))
      .map((r) => {
        const p = r.payload || {};
        return {
          _id: r._id,
          dateKey: formatDate(r.recordTime),
          place: p.place || '户外活动',
          activity: p.activity || '',
          durationText: formatDurationMin(p.durationMin),
          weather: p.weather || '',
          note: p.note || '',
          timeText: formatTime(r.recordTime),
          creatorRole: r.creatorRole || '家人'
        };
      });

    const outdoorTrend = buildDayTrend(
      raw,
      (r) => Number(r.payload && r.payload.durationMin) || 0,
      (v) => (v > 0 ? `${v}${daysCount === 7 ? '分' : ''}` : ''),
      daysCount,
      now,
      {
        selectedDate,
        goalValue: goalMin,
        goalLabel: `${goalMin}分目标`
      }
    );

    const outdoorLimit = selectedDate ? outdoorList.length : this.data.pageLimits.outdoor || 20;
    const outdoorVisible = outdoorList.slice(0, outdoorLimit);

    this.setData({
      outdoorSummary: {
        todayMin,
        goalMin,
        pct,
        avg7Text: avg7Min > 0 ? formatDurationMin(avg7Min) : '暂无',
        goalDays7
      },
      outdoorTrend,
      outdoorList,
      outdoorGroups: groupListByDate(outdoorVisible, now),
      'moreCounts.outdoor': Math.max(0, outdoorList.length - outdoorVisible.length)
    });
  },

  processGrowthRecords() {
    const baby = this._baby || {};
    const metric = this.data.growthMetric;
    const raw = (this._allRecords || [])
      .filter((r) => r.type === 'growth')
      .sort((a, b) => b.recordTime - a.recordTime);

    this._rawGrowth = raw;

    const now = Date.now();
    const growthList = raw
      .map((r, idx) => {
        const p = r.payload || {};
        const age = calcBabyAge(baby.birthDate, r.recordTime);
        const older = raw.slice(idx + 1);
        const prevH = older.find((o) => o.payload && Number(o.payload.heightCm) > 0);
        const prevW = older.find((o) => o.payload && Number(o.payload.weightKg) > 0);
        const prevHd = older.find((o) => o.payload && Number(o.payload.headCm) > 0);

        const heightDelta =
          Number(p.heightCm) > 0 && prevH
            ? formatSignedDelta(Number(p.heightCm) - Number(prevH.payload.heightCm), 1, 'cm')
            : '';
        const weightDelta =
          Number(p.weightKg) > 0 && prevW
            ? formatSignedDelta(Number(p.weightKg) - Number(prevW.payload.weightKg), 2, 'kg')
            : '';
        const headDelta =
          Number(p.headCm) > 0 && prevHd
            ? formatSignedDelta(Number(p.headCm) - Number(prevHd.payload.headCm), 1, 'cm')
            : '';

        return {
          _id: r._id,
          recordTime: r.recordTime,
          dateText: formatDate(r.recordTime),
          ageText: age.text,
          heightCm: p.heightCm,
          weightKg: p.weightKg,
          headCm: p.headCm,
          heightDelta,
          weightDelta,
          headDelta,
          note: p.note || '',
          creatorRole: r.creatorRole || '家人'
        };
      })
      .slice(0, 15);

    let growthEval = {
      latestText: '暂无测量记录',
      status: '',
      color: '#5DBB8A',
      refText: ''
    };

    const getVal = (p) =>
      metric === 'height' ? Number(p.heightCm) : metric === 'weight' ? Number(p.weightKg) : Number(p.headCm);
    const labelMap = { height: '身高', weight: '体重', head: '头围' };
    const unitMap = { height: 'cm', weight: 'kg', head: 'cm' };

    const latestMatch = raw.find((r) => r.payload && getVal(r.payload) > 0);

    if (latestMatch) {
      const val = getVal(latestMatch.payload);
      const unit = unitMap[metric];
      const age = calcBabyAge(baby.birthDate, latestMatch.recordTime);
      const ev = evaluateGrowth(baby.gender, metric, age.totalMonths != null ? age.totalMonths : 18, val);
      growthEval = {
        latestText: `${labelMap[metric]} ${val}${unit}（${age.text}）`,
        status: ev.status,
        color: ev.color,
        refText: ev.outOfWhoRange
          ? 'WHO 标准曲线覆盖 0~5 岁（60月龄），5 岁以上继续为您保留完整成长趋势'
          : `同月龄 WHO P50 标准参考：${ev.ref.p50}${unit}（正常范围 ${ev.ref.p3}~${ev.ref.p97}${unit}）`
      };
    }

    this.setData({ growthList, growthEval });
  },

  renderActiveChart() {
    if (this.data.activeTab === 'growth') {
      this.renderGrowthCanvas();
    } else if (this.data.activeTab === 'sleep' && this.data.sleepChartMode === 'routine') {
      this.renderRoutineCanvas();
    }
  },

  renderRoutineCanvas() {
    const query = wx.createSelectorQuery().in(this);
    query
      .select('#routineChart')
      .fields({ node: true, size: true })
      .exec((res) => {
        if (!res || !res[0] || !res[0].node) return;
        const { node, width, height } = res[0];
        drawRoutineChart(node, width || 320, height || 215, this._allRecords || [], {
          elderMode: this.data.elderMode,
          nowTs: Date.now()
        });
        if (typeof wx.canvasToTempFilePath === 'function') {
          setTimeout(() => {
            wx.canvasToTempFilePath({
              canvas: node,
              success: (r) => {
                if (r && r.tempFilePath) {
                  this.setData({ routineChartImg: r.tempFilePath });
                }
              },
              fail: () => {}
            });
          }, 80);
        }
      });
  },

  renderGrowthCanvas() {
    const query = wx.createSelectorQuery().in(this);
    query
      .select('#growthChart')
      .fields({ node: true, size: true })
      .exec((res) => {
        if (!res || !res[0] || !res[0].node) return;
        const { node, width, height } = res[0];
        const baby = this._baby || {};
        const metric = this.data.growthMetric;
        const points = (this._rawGrowth || [])
          .map((r) => {
            const p = r.payload || {};
            const val =
              metric === 'height' ? Number(p.heightCm) : metric === 'weight' ? Number(p.weightKg) : Number(p.headCm);
            const age = calcBabyAge(baby.birthDate, r.recordTime);
            return { month: age.totalMonths, value: val };
          })
          .filter((pt) => pt.value > 0);

        const curAge = calcBabyAge(baby.birthDate);
        const curMonths = curAge.totalMonths != null ? curAge.totalMonths : 18;
        const pointMonths = points.map((pt) => pt.month).filter((m) => m != null && !isNaN(m));
        const minPt = pointMonths.length > 0 ? Math.min(...pointMonths) : curMonths;
        const maxMonth = Math.min(60, Math.max(12, Math.ceil((Math.max(curMonths, 6) + 6) / 3) * 3));
        const minMonth = Math.max(0, Math.min(minPt, curMonths < 12 ? 0 : maxMonth - 18));
        const whoSeries = getWhoSeries(baby.gender, metric, minMonth, maxMonth);

        const labelMap = { height: '身高', weight: '体重', head: '头围' };
        const unitMap = { height: 'cm', weight: 'kg', head: 'cm' };

        drawGrowthChart(node, width || 320, height || 180, points, whoSeries, labelMap[metric], unitMap[metric], {
          elderMode: this.data.elderMode
        });
        if (typeof wx.canvasToTempFilePath === 'function') {
          setTimeout(() => {
            wx.canvasToTempFilePath({
              canvas: node,
              success: (r) => {
                if (r && r.tempFilePath) {
                  this.setData({ growthChartImg: r.tempFilePath });
                }
              },
              fail: () => {}
            });
          }, 80);
        }
      });
  },

  copyWeeklySummary() {
    const baby = this._baby || {};
    const age = calcBabyAge(baby.birthDate);
    const ms = this.data.milkSummary;
    const ws = this.data.waterSummary;
    const dw = this.data.dietWeekStats;
    const ss = this.data.sleepSummary;
    const ps = this.data.poopSummary;
    const os = this.data.outdoorSummary;
    const latestGrowth = (this._rawGrowth && this._rawGrowth[0] && this._rawGrowth[0].payload) || null;

    const lines = [
      `【${baby.name || '宝宝'} 近7日喂养与作息摘要（${age.text}）】`,
      `• 奶量：7天日均 ${ms.avg7CountText}，平均间隔 ${ms.avgIntervalText}，夜奶占比 ${ms.night7PctText}`,
      `• 饮水：7天日均 ${ws.avg7CountText}`,
      `• 辅食：近7天肉禽 ${dw.meatDays}天、海鲜 ${dw.seafoodDays}天、蛋 ${dw.eggDays}天、蔬菜 ${dw.vegDays}天、主食 ${dw.stapleDays}天，吃过 ${dw.uniqueFoodsCount} 种食材（同食材不同性状已自动合并）`,
      `• 睡眠：7天日均 ${ss.avg7Text}，平均夜觉 ${ss.avgNightText}（${ss.avgBedtimeText} 入睡 / ${ss.avgWakeText} 起床），日均小睡 ${ss.avgNapDurationText}`,
      `• 排便：${ps.lastText}，平均间隔 ${ps.avgIntervalText}${ps.recentAlertText ? '（' + ps.recentAlertText + '）' : '（近期无异常）'}`,
      `• 户外：7天日均 ${os.avg7Text}，达标 ${os.goalDays7}/7天`
    ];
    if (latestGrowth) {
      const gParts = [];
      if (latestGrowth.heightCm) gParts.push(`身高 ${latestGrowth.heightCm}cm`);
      if (latestGrowth.weightKg) gParts.push(`体重 ${latestGrowth.weightKg}kg`);
      if (latestGrowth.headCm) gParts.push(`头围 ${latestGrowth.headCm}cm`);
      if (gParts.length > 0) {
        lines.push(`• 最新生长：${gParts.join(' / ')}`);
      }
    }

    wx.setClipboardData({
      data: lines.join('\n'),
      success: () => {
        wx.showToast({ title: '已复制近7日摘要', icon: 'success' });
      }
    });
  },

  copyDietAiPrompt() {
    const prompt = buildDietAiPrompt({
      baby: this._baby || this.data.baby || {},
      records: this._allRecords || [],
      dietWeekStats: this.data.dietWeekStats || {},
      allergySummary: this.data.allergySummary || {},
      nowTs: Date.now()
    });
    wx.setClipboardData({
      data: prompt,
      success: () => {
        wx.showToast({ title: '已复制辅食上下文，贴给 AI 即可出下周食谱', icon: 'none' });
      }
    });
  },

  confirmDelete(e) {
    const id = e.currentTarget.dataset.id;
    wx.showModal({
      title: '删除这条记录？',
      content: '删除后全家成员都将同步移除。',
      confirmColor: '#E55B5B',
      success: async (res) => {
        if (res.confirm) {
          await storage.deleteRecord(id);
          wx.showToast({ title: '已删除', icon: 'success' });
          this.loadHealthData();
        }
      }
    });
  },

  openEditModal(e) {
    const id = e.currentTarget.dataset.id;
    const rec = (this._allRecords || []).find((r) => r._id === id);
    if (!rec) return;
    const p = rec.payload || {};
    const date = formatDate(rec.recordTime);
    const time = formatTime(rec.recordTime);

    if (rec.type === 'milk') {
      this.setData({
        showModal: 'milk',
        editingId: rec._id,
        milkForm: {
          milkType: p.milkType || '母乳',
          side: p.side || '双边',
          amountMl: p.amountMl ? String(p.amountMl) : '',
          note: p.note || '',
          date,
          time
        }
      });
    } else if (rec.type === 'diet') {
      const base = createEmptyDietForm(p.mealType || '午餐', date, time);
      base.dishName = p.dishName || '';
      base.dishHint = p.dishName || '';
      if (p.foodGroups) {
        config.FOOD_CATEGORIES.forEach((cat) => {
          const k = cat.key;
          if (p.foodGroups[k]) {
            base.foodGroups[k] = {
              food: p.foodGroups[k].food || '',
              amount: p.foodGroups[k].amount || ''
            };
          }
        });
      }
      base.food = p.extraFood || (!p.foodGroups && !p.dishName ? p.food || '' : '');
      base.appetite = p.appetite || '全部(100%)';
      base.appetiteTouched = true;
      base.isNewFood = Boolean(p.isNewFood);
      base.allergyNote = p.allergyNote || '';
      this.setData({
        showModal: 'diet',
        editingId: rec._id,
        dishPreviewTags: [],
        dietForm: base
      });
    } else if (rec.type === 'fruit') {
      const fname = p.fruitName || '苹果';
      this.setData({
        showModal: 'fruit',
        editingId: rec._id,
        fruitUnitHint: config.FRUIT_UNIT_HINTS[fname] || config.FRUIT_UNIT_DEFAULT_HINT,
        fruitForm: {
          fruitName: fname,
          amount: p.amount || '半个',
          reaction: p.reaction || '超爱吃',
          note: p.note || '',
          date,
          time
        }
      });
    } else if (rec.type === 'water') {
      this.setData({
        showModal: 'water',
        editingId: rec._id,
        waterForm: {
          waterType: p.waterType || '温开水',
          amountMl: p.amountMl ? String(p.amountMl) : '',
          note: p.note || '',
          date,
          time
        }
      });
    } else if (rec.type === 'sleep') {
      const startTs = p.startTime || rec.recordTime;
      const endTs = p.endTime || startTs + (Number(p.durationMin) || 60) * 60000;
      this._sleepTypeManual = true;
      this.setData({
        showModal: 'sleep',
        editingId: rec._id,
        sleepForm: {
          sleepType: p.sleepType || inferSleepType(startTs, endTs),
          startDate: formatDate(startTs),
          startTime: formatTime(startTs),
          endDate: formatDate(endTs),
          endTime: formatTime(endTs),
          durationText: formatDurationMin(p.durationMin || Math.round((endTs - startTs) / 60000)),
          quality: p.quality || '安稳',
          note: p.note || ''
        }
      });
    } else if (rec.type === 'poop') {
      this.setData({
        showModal: 'poop',
        editingId: rec._id,
        poopForm: {
          consistency: p.consistency || '成形软便',
          color: p.color || '黄褐色',
          amount: p.amount || '中',
          note: p.note || '',
          date,
          time
        }
      });
    } else if (rec.type === 'outdoor') {
      this.setData({
        showModal: 'outdoor',
        editingId: rec._id,
        outdoorForm: {
          place: p.place || '小区公园',
          activity: p.activity || '',
          durationMin: String(p.durationMin || 60),
          weather: p.weather || '☀️ 晴天',
          note: p.note || '',
          date,
          time
        }
      });
    } else if (rec.type === 'growth') {
      this.setData({
        showModal: 'growth',
        editingId: rec._id,
        growthForm: {
          heightCm: p.heightCm ? String(p.heightCm) : '',
          weightKg: p.weightKg ? String(p.weightKg) : '',
          headCm: p.headCm ? String(p.headCm) : '',
          note: p.note || '',
          date
        }
      });
    }
  },

  openModal(e) {
    const type = e.currentTarget.dataset.type;
    const now = Date.now();
    const today = formatDate(now);
    const nowTime = formatTime(now);
    if (type === 'milk') {
      this.setData({
        showModal: 'milk',
        editingId: '',
        milkForm: { milkType: '母乳', side: '双边', amountMl: '', note: '', date: today, time: nowTime }
      });
    } else if (type === 'diet') {
      const hour = new Date(now).getHours();
      const autoMeal =
        hour < 9 ? '早餐' : hour < 11 ? '上午加餐' : hour < 14 ? '午餐' : hour < 17 ? '下午加餐' : '晚餐';
      this.setData({
        showModal: 'diet',
        editingId: '',
        dishPreviewTags: [],
        dietFruitUnitHint: config.FRUIT_UNIT_HINTS['苹果'] || config.FRUIT_UNIT_DEFAULT_HINT,
        dietForm: createEmptyDietForm(autoMeal, today, nowTime)
      });
    } else if (type === 'fruit') {
      this.setData({
        showModal: 'fruit',
        editingId: '',
        fruitUnitHint: config.FRUIT_UNIT_HINTS['苹果'] || config.FRUIT_UNIT_DEFAULT_HINT,
        fruitForm: { fruitName: '苹果', amount: '半个', reaction: '超爱吃', note: '', date: today, time: nowTime }
      });
    } else if (type === 'water') {
      this.setData({
        showModal: 'water',
        editingId: '',
        waterForm: { waterType: '温开水', amountMl: '', note: '', date: today, time: nowTime }
      });
    } else if (type === 'sleep') {
      const startTs = now - 90 * 60000;
      this._sleepTypeManual = false;
      this.setData({
        showModal: 'sleep',
        editingId: '',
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
        showModal: 'poop',
        editingId: '',
        poopForm: { consistency: '成形软便', color: '黄褐色', amount: '中', note: '', date: today, time: nowTime }
      });
    } else if (type === 'outdoor') {
      this.setData({
        showModal: 'outdoor',
        editingId: '',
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
    } else if (type === 'growth') {
      this.setData({
        showModal: 'growth',
        editingId: '',
        growthForm: { heightCm: '', weightKg: '', headCm: '', note: '', date: today }
      });
    }
  },

  closeModal() {
    this.setData({ showModal: '', editingId: '' }, () => {
      if (this.data.activeTab === 'growth') {
        this.renderGrowthCanvas();
      }
    });
  },
  noop() {},

  async saveOrUpdateRecord(type, recordTime, payload) {
    if (this.data.editingId) {
      await storage.updateRecord({
        id: this.data.editingId,
        recordTime,
        payload
      });
    } else {
      await storage.addRecord({
        type,
        recordTime,
        payload
      });
    }
  },

  onMilkSelect(e) {
    this.setData({ [`milkForm.${e.currentTarget.dataset.field}`]: e.currentTarget.dataset.val });
  },
  onMilkInput(e) {
    this.setData({ [`milkForm.${e.currentTarget.dataset.field}`]: e.detail.value });
  },
  onQuickMilk(e) {
    this.setData({ 'milkForm.amountMl': e.currentTarget.dataset.val });
  },
  async submitMilk() {
    const f = this.data.milkForm;
    const milkType = f.milkType || '母乳';
    const isBreast = milkType === '母乳';
    const ml = isBreast ? 0 : Math.round(Number(f.amountMl) || 0);
    if (!isBreast && ml <= 0) return wx.showToast({ title: '请填写有效的奶量', icon: 'none' });
    const side = isBreast ? f.side || '双边' : '';
    const isEdit = Boolean(this.data.editingId);
    await this.saveOrUpdateRecord('milk', parseDateTimeInputs(f.date, f.time), {
      milkType,
      side,
      amountMl: ml,
      note: (f.note || '').trim()
    });
    this.setData({ showModal: '', editingId: '' });
    wx.showToast({ title: isEdit ? '已更新奶量' : isBreast ? `已记母乳·${side}` : `已记喝奶 ${ml}ml`, icon: 'success' });
    this.loadHealthData();
  },

  onFruitSelect(e) {
    const field = e.currentTarget.dataset.field;
    const val = e.currentTarget.dataset.val;
    const updates = { [`fruitForm.${field}`]: val };
    if (field === 'fruitName') {
      updates.fruitUnitHint = config.FRUIT_UNIT_HINTS[val] || config.FRUIT_UNIT_DEFAULT_HINT;
    }
    this.setData(updates);
  },
  onFruitInput(e) {
    const field = e.currentTarget.dataset.field;
    const val = e.detail.value;
    const updates = { [`fruitForm.${field}`]: val };
    if (field === 'fruitName') {
      updates.fruitUnitHint = config.FRUIT_UNIT_HINTS[String(val || '').trim()] || config.FRUIT_UNIT_DEFAULT_HINT;
    }
    this.setData(updates);
  },
  onQuickModalDate(e) {
    const formName = e.currentTarget.dataset.form;
    const offset = Number(e.currentTarget.dataset.offset) || 0;
    if (!formName) return;
    const dateVal = formatDate(Date.now() + offset * 86400000);
    this.setData({ [`${formName}.date`]: dateVal });
  },

  reuseLastSameMeal() {
    const mealType = (this.data.dietForm && this.data.dietForm.mealType) || '午餐';
    const raw = (this._allRecords || [])
      .filter((r) => r.type === 'diet' && r.payload)
      .sort((a, b) => b.recordTime - a.recordTime);
    const matched = raw.find((r) => r.payload.mealType === mealType) || raw[0];
    if (!matched) {
      return wx.showToast({ title: '暂无可复用的历史辅食记录', icon: 'none' });
    }
    const p = matched.payload || {};
    const cur = this.data.dietForm || createEmptyDietForm(mealType, formatDate(Date.now()), formatTime(Date.now()));
    const next = createEmptyDietForm(mealType, cur.date, cur.time);
    next.dishName = p.dishName || '';
    next.dishHint = p.dishName || '';
    if (p.foodGroups) {
      config.FOOD_CATEGORIES.forEach((cat) => {
        if (p.foodGroups[cat.key]) {
          next.foodGroups[cat.key] = {
            food: p.foodGroups[cat.key].food || '',
            amount: p.foodGroups[cat.key].amount || ''
          };
        }
      });
    }
    next.food = p.extraFood || '';
    next.appetite = p.appetite || '全部(100%)';
    this.setData({
      dietForm: next,
      dishPreviewTags: next.dishName ? autoSplitDishToMajorGroups(next.dishName).items : []
    });
    wx.showToast({ title: `已复用最近一次「${p.mealType || mealType}」`, icon: 'none' });
  },

  onFruitUnitTap(e) {
    const unit = e.currentTarget.dataset.unit || '';
    if (!unit) return;
    const cur = String(this.data.fruitForm.amount || '').trim();
    const numMatch = unit === 'g' ? cur.match(/^(\d+(?:\.\d+)?)/) : cur.match(/^(\d+(?:\.\d+)?|半|1\/\d+)/);
    const prefix = numMatch ? numMatch[1] : unit === 'g' ? '50' : '1';
    this.setData({ 'fruitForm.amount': `${prefix}${unit}` });
  },
  async submitFruit() {
    const f = this.data.fruitForm;
    const name = (f.fruitName || '').trim();
    if (!name) return wx.showToast({ title: '请填写或选择水果', icon: 'none' });
    const isEdit = Boolean(this.data.editingId);
    await this.saveOrUpdateRecord('fruit', parseDateTimeInputs(f.date, f.time), {
      fruitName: name,
      amount: (f.amount || '').trim() || '半个',
      reaction: f.reaction || '超爱吃',
      note: (f.note || '').trim()
    });
    this.setData({ showModal: '', editingId: '' });
    wx.showToast({ title: isEdit ? '已更新水果记录' : `已记录 ${name}`, icon: 'success' });
    this.loadHealthData();
  },

  onWaterSelect(e) {
    this.setData({ [`waterForm.${e.currentTarget.dataset.field}`]: e.currentTarget.dataset.val });
  },
  onWaterInput(e) {
    this.setData({ [`waterForm.${e.currentTarget.dataset.field}`]: e.detail.value });
  },
  onQuickWater(e) {
    this.setData({ 'waterForm.amountMl': e.currentTarget.dataset.val });
  },
  async submitWater() {
    const f = this.data.waterForm;
    const ml = Math.max(0, Math.round(Number(f.amountMl) || 0));
    const isEdit = Boolean(this.data.editingId);
    await this.saveOrUpdateRecord('water', parseDateTimeInputs(f.date, f.time), {
      waterType: f.waterType || '温开水',
      amountMl: ml,
      note: (f.note || '').trim()
    });
    this.setData({ showModal: '', editingId: '' });
    wx.showToast({ title: isEdit ? '已更新饮水' : ml > 0 ? `已记饮水 ${ml}ml` : '已打卡饮水 1 次', icon: 'success' });
    this.loadHealthData();
  },

  onDietSelectMeal(e) {
    const val = e.currentTarget.dataset.val;
    const updates = { 'dietForm.mealType': val };
    if (val === '水果') {
      const fruitName = this.data.dietForm.fruitName || '苹果';
      if (!this.data.dietForm.fruitName) updates['dietForm.fruitName'] = fruitName;
      if (!this.data.dietForm.fruitAmount) updates['dietForm.fruitAmount'] = '半个';
      if (!this.data.dietForm.fruitReaction) updates['dietForm.fruitReaction'] = '超爱吃';
      updates.dietFruitUnitHint = config.FRUIT_UNIT_HINTS[fruitName] || config.FRUIT_UNIT_DEFAULT_HINT;
    }
    this.setData(updates);
  },
  onDietFruitSelect(e) {
    const field = e.currentTarget.dataset.field;
    const val = e.currentTarget.dataset.val;
    if (!field) return;
    const updates = { [`dietForm.${field}`]: val };
    if (field === 'fruitName') {
      updates.dietFruitUnitHint = config.FRUIT_UNIT_HINTS[val] || config.FRUIT_UNIT_DEFAULT_HINT;
    }
    this.setData(updates);
  },
  onDietFruitUnitTap(e) {
    const unit = e.currentTarget.dataset.unit || '';
    if (!unit) return;
    const cur = String(this.data.dietForm.fruitAmount || '').trim();
    const numMatch = unit === 'g' ? cur.match(/^(\d+(?:\.\d+)?)/) : cur.match(/^(\d+(?:\.\d+)?|半|1\/\d+)/);
    const prefix = numMatch ? numMatch[1] : unit === 'g' ? '50' : '1';
    this.setData({ 'dietForm.fruitAmount': `${prefix}${unit}` });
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
  onDietSelectAppetite(e) {
    this.setData({
      'dietForm.appetite': e.currentTarget.dataset.val,
      'dietForm.appetiteTouched': true
    });
  },
  onDietToggleNewFood(e) {
    this.setData({ 'dietForm.isNewFood': e.detail.value });
  },
  onDietInput(e) {
    const field = e.currentTarget.dataset.field;
    const val = e.detail.value;
    const updates = { [`dietForm.${field}`]: val };
    if (field === 'fruitName') {
      updates.dietFruitUnitHint = config.FRUIT_UNIT_HINTS[String(val || '').trim()] || config.FRUIT_UNIT_DEFAULT_HINT;
    }
    this.setData(updates);
  },
  async submitDiet() {
    if (this._submitting) return;
    const f = this.data.dietForm;
    if (f.mealType === '水果' && !this.data.editingId) {
      const fruitName = String(f.fruitName || '').trim();
      if (!fruitName) return wx.showToast({ title: '请填写或选择水果', icon: 'none' });
      this._submitting = true;
      try {
        await this.saveOrUpdateRecord('fruit', parseDateTimeInputs(f.date, f.time), {
          fruitName,
          amount: f.fruitAmount || '一份',
          reaction: f.fruitReaction || '超爱吃',
          note: String(f.allergyNote || '').trim()
        });
        this.setData({ showModal: '', editingId: '' });
        wx.showToast({ title: `已记录 ${fruitName}`, icon: 'success' });
        this.loadHealthData();
      } catch (err) {
        wx.showToast({ title: (err && err.message) || '保存失败', icon: 'none' });
      } finally {
        this._submitting = false;
      }
      return;
    }
    const built = buildDietPayload(f);
    if (!built.ok) return wx.showToast({ title: built.error, icon: 'none' });
    const isEdit = Boolean(this.data.editingId);
    this._submitting = true;
    try {
      await this.saveOrUpdateRecord('diet', parseDateTimeInputs(f.date, f.time), built.payload);
      this.setData({ showModal: '', editingId: '' });
      wx.showToast({ title: isEdit ? '已更新饮食记录' : '已记录饮食', icon: 'success' });
      this.loadHealthData();
    } catch (err) {
      wx.showToast({ title: (err && err.message) || '保存失败', icon: 'none' });
    } finally {
      this._submitting = false;
    }
  },

  onSleepType(e) {
    this._sleepTypeManual = true;
    this.setData({ 'sleepForm.sleepType': e.currentTarget.dataset.val });
  },
  onSleepQuality(e) {
    this.setData({ 'sleepForm.quality': e.currentTarget.dataset.val });
  },
  onSleepInput(e) {
    const field = e.currentTarget.dataset.field;
    this.setData({ [`sleepForm.${field}`]: e.detail.value }, () => {
      const f = this.data.sleepForm;
      const startTs = parseDateTimeInputs(f.startDate, f.startTime);
      const endTs = parseDateTimeInputs(f.endDate, f.endTime);
      const mins = Math.max(0, Math.round((endTs - startTs) / 60000));
      const patch = {
        'sleepForm.durationText': mins > 0 ? formatDurationMin(mins) : '结束时间需晚于开始时间'
      };
      if (
        !this._sleepTypeManual &&
        mins > 0 &&
        (field === 'startDate' || field === 'startTime' || field === 'endDate' || field === 'endTime')
      ) {
        patch['sleepForm.sleepType'] = inferSleepType(startTs, endTs);
      }
      this.setData(patch);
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
  async submitSleep() {
    if (this._submitting) return;
    const f = this.data.sleepForm;
    const startTs = parseDateTimeInputs(f.startDate, f.startTime);
    const endTs = parseDateTimeInputs(f.endDate, f.endTime);
    const mins = Math.round((endTs - startTs) / 60000);
    if (mins <= 0) return wx.showToast({ title: '醒来时间需晚于入睡时间', icon: 'none' });
    if (mins > 1440) return wx.showToast({ title: '单次睡眠不能超过 24 小时，请核对日期', icon: 'none' });
    const isEdit = Boolean(this.data.editingId);
    this._submitting = true;
    try {
      await this.saveOrUpdateRecord('sleep', startTs, {
        sleepType: f.sleepType,
        startTime: startTs,
        endTime: endTs,
        durationMin: mins,
        quality: f.quality,
        note: f.note.trim()
      });
      this.setData({ showModal: '', editingId: '' });
      wx.showToast({ title: isEdit ? '已更新睡眠' : '已记录睡眠', icon: 'success' });
      this.loadHealthData();
    } catch (err) {
      wx.showToast({ title: (err && err.message) || '保存失败', icon: 'none' });
    } finally {
      this._submitting = false;
    }
  },

  onPoopSelect(e) {
    this.setData({ [`poopForm.${e.currentTarget.dataset.field}`]: e.currentTarget.dataset.val });
  },
  onPoopInput(e) {
    this.setData({ [`poopForm.${e.currentTarget.dataset.field}`]: e.detail.value });
  },
  async submitPoop() {
    const f = this.data.poopForm;
    const isEdit = Boolean(this.data.editingId);
    await this.saveOrUpdateRecord('poop', parseDateTimeInputs(f.date, f.time), {
      consistency: f.consistency,
      color: f.color,
      amount: f.amount,
      note: f.note.trim()
    });
    this.setData({ showModal: '', editingId: '' });
    wx.showToast({ title: isEdit ? '已更新排便' : '已记录排便', icon: 'success' });
    this.loadHealthData();
  },

  onOutdoorSelect(e) {
    this.setData({ [`outdoorForm.${e.currentTarget.dataset.field}`]: e.currentTarget.dataset.val });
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
    const isEdit = Boolean(this.data.editingId);
    try {
      await this.saveOrUpdateRecord('outdoor', parseDateTimeInputs(f.date, f.time), {
        place: f.place,
        activity: f.activity.trim() || `${f.place}户外活动`,
        durationMin: mins,
        weather: f.weather,
        note: f.note.trim()
      });
      this.setData({ showModal: '', editingId: '' });
      wx.showToast({ title: isEdit ? '已更新户外记录' : `已记户外 ${mins} 分钟`, icon: 'success' });
      this.loadHealthData();
    } catch (err) {
      wx.showToast({ title: (err && err.message) || '保存失败', icon: 'none' });
    }
  },

  onGrowthInput(e) {
    this.setData({ [`growthForm.${e.currentTarget.dataset.field}`]: e.detail.value });
  },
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
    const isEdit = Boolean(this.data.editingId);
    const nowTime = formatTime(Date.now());
    const recTs = f.date === formatDate(Date.now()) ? parseDateTimeInputs(f.date, nowTime) : parseDateTimeInputs(f.date, '10:00');
    try {
      await this.saveOrUpdateRecord('growth', recTs, {
        heightCm: h > 0 ? Number(h.toFixed(1)) : null,
        weightKg: w > 0 ? Number(w.toFixed(2)) : null,
        headCm: hd > 0 ? Number(hd.toFixed(1)) : null,
        note: f.note.trim()
      });
      this.setData({ showModal: '', editingId: '' });
      wx.showToast({ title: isEdit ? '已更新测量记录' : '已记录成长指标', icon: 'success' });
      this.loadHealthData();
    } catch (err) {
      wx.showToast({ title: (err && err.message) || '保存失败', icon: 'none' });
    }
  }
});
