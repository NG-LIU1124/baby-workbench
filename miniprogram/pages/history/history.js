const config = require('../../config');
const storage = require('../../services/storage');
const { formatDate, formatTime, parseDateTimeInputs } = require('../../utils/date');
const { HISTORY_CATEGORIES, extractCareItems, groupHistoryRecords } = require('../../utils/analytics');

const app = getApp();
const PAGE_SIZE = 30;

function safeDecodeParam(val) {
  if (typeof val !== 'string') return '';
  try {
    return decodeURIComponent(val);
  } catch (err) {
    return val;
  }
}

Page({
  data: {
    elderMode: false,
    loading: true,
    range: 'all',
    specificDate: formatDate(Date.now()),
    customStartDate: '',
    customEndDate: '',
    category: 'all',
    roleFilter: 'all',
    rangeScrollIntoView: '',
    categoryScrollIntoView: '',
    availableRoles: [],
    keyword: '',
    categories: HISTORY_CATEGORIES,
    limit: PAGE_SIZE,
    totalCount: 0,
    hasMore: false,
    remaining: 0,
    hasActiveFilter: false,
    showOverviewMode: true,
    timelineExpanded: false,
    categoryOverviews: [],
    groups: [],

    careItems: config.CARE_ITEMS,
    bathWaterTemps: config.BATH_WATER_TEMPS,
    specialCategories: config.SPECIAL_CATEGORIES,
    editModal: '', // '' | 'bath' | 'supplement' | 'special'
    editingId: '',
    bathForm: { items: [], waterTemp: '', note: '', date: '', time: '' },
    bathItemMap: {},
    suppForm: { name: '', dosage: '', date: '', time: '' },
    specialForm: { category: '成长里程碑', title: '', note: '', date: '', time: '' }
  },

  onLoad(options) {
    const updates = {};
    if (options && options.category) {
      const cat = safeDecodeParam(options.category);
      updates.category = cat;
      updates.categoryScrollIntoView = `cat-${cat}`;
    }
    if (options && options.range) {
      const r = safeDecodeParam(options.range);
      updates.range = r;
      updates.rangeScrollIntoView = `range-${r}`;
    }
    if (options && options.role) updates.roleFilter = safeDecodeParam(options.role);
    if (options && options.keyword) updates.keyword = safeDecodeParam(options.keyword);
    if (options && options.date) {
      updates.specificDate = safeDecodeParam(options.date);
      if (!options.range) {
        updates.range = 'date';
        updates.rangeScrollIntoView = 'range-date';
      }
    }
    if (options && options.startDate && options.endDate) {
      updates.customStartDate = safeDecodeParam(options.startDate);
      updates.customEndDate = safeDecodeParam(options.endDate);
      if (!options.range) {
        updates.range = 'custom';
        updates.rangeScrollIntoView = 'range-custom';
      }
    }
    if (Object.keys(updates).length > 0) {
      this.setData(updates);
    }
  },

  onShow() {
    this.setData({ elderMode: app.getElderMode ? app.getElderMode() : false });
    this.loadHistory();
  },

  onPullDownRefresh() {
    this.loadHistory().finally(() => {
      wx.stopPullDownRefresh();
    });
  },

  async loadHistory() {
    try {
      const ctx = await storage.bootstrap();
      this._baby = (ctx && ctx.family && ctx.family.baby) || { name: '宝宝' };
      const records = await storage.listRecords();
      this._allRecords = records || [];
      this.applyFilters();
      this.setData({ loading: false });
    } catch (err) {
      this.setData({ loading: false });
      wx.showToast({ title: err.message || '加载失败', icon: 'none' });
    }
  },

  applyFilters() {
    const res = groupHistoryRecords(this._allRecords || [], {
      range: this.data.range,
      date: this.data.specificDate,
      startDate: this.data.customStartDate,
      endDate: this.data.customEndDate,
      category: this.data.category,
      role: this.data.roleFilter,
      keyword: this.data.keyword,
      limit: this.data.limit
    });
    const hasKeyword = Boolean(String(this.data.keyword || '').trim());
    const hasActiveFilter = Boolean(
      this.data.range !== 'all' ||
        this.data.category !== 'all' ||
        this.data.roleFilter !== 'all' ||
        hasKeyword
    );
    const showOverviewMode = this.data.category === 'all' && !hasKeyword;
    this.setData({
      totalCount: res.totalCount,
      hasMore: res.hasMore,
      remaining: res.remaining,
      availableRoles: res.availableRoles || [],
      hasActiveFilter,
      showOverviewMode,
      categoryOverviews: res.categoryOverviews || [],
      groups: res.groups
    });
  },

  onSearchInput(e) {
    this.setData({ keyword: e.detail.value, limit: PAGE_SIZE }, () => {
      this.applyFilters();
    });
  },

  clearSearch() {
    this.setData({ keyword: '', limit: PAGE_SIZE }, () => {
      this.applyFilters();
    });
  },

  onSelectRange(e) {
    const range = e.currentTarget.dataset.range;
    this.setData({ range, limit: PAGE_SIZE, timelineExpanded: false }, () => {
      this.applyFilters();
    });
  },

  onPickDate(e) {
    this.setData(
      {
        range: 'date',
        specificDate: e.detail.value,
        limit: PAGE_SIZE,
        timelineExpanded: false
      },
      () => {
        this.applyFilters();
      }
    );
  },

  onSelectCategory(e) {
    const category = e.currentTarget.dataset.key;
    this.setData(
      { category, categoryScrollIntoView: `cat-${category}`, limit: PAGE_SIZE, timelineExpanded: false },
      () => {
        this.applyFilters();
      }
    );
  },

  onSelectRole(e) {
    const roleFilter = e.currentTarget.dataset.role;
    this.setData({ roleFilter, limit: PAGE_SIZE, timelineExpanded: false }, () => {
      this.applyFilters();
    });
  },

  toggleTimelineExpand() {
    this.setData({ timelineExpanded: !this.data.timelineExpanded });
  },

  resetAllFilters() {
    this.setData(
      {
        range: 'all',
        customStartDate: '',
        customEndDate: '',
        category: 'all',
        roleFilter: 'all',
        rangeScrollIntoView: 'range-all',
        categoryScrollIntoView: 'cat-all',
        keyword: '',
        limit: PAGE_SIZE,
        timelineExpanded: false
      },
      () => {
        this.applyFilters();
      }
    );
  },

  loadMore() {
    this.setData({ limit: this.data.limit + PAGE_SIZE }, () => {
      this.applyFilters();
    });
  },

  async onPreviewPhotos(e) {
    const urls = e.currentTarget.dataset.urls || [];
    const current = e.currentTarget.dataset.current || urls[0];
    if (!urls.length) return;
    const resolved = await storage.resolveTempFileUrls(urls);
    const curIdx = Math.max(0, urls.indexOf(current));
    wx.previewImage({ current: resolved[curIdx] || resolved[0], urls: resolved });
  },

  copyFilteredRecords() {
    const full = groupHistoryRecords(this._allRecords || [], {
      range: this.data.range,
      date: this.data.specificDate,
      startDate: this.data.customStartDate,
      endDate: this.data.customEndDate,
      category: this.data.category,
      role: this.data.roleFilter,
      keyword: this.data.keyword
    });
    if (!full.groups || full.groups.length === 0) {
      return wx.showToast({ title: '当前没有可复制的记录', icon: 'none' });
    }
    const babyName = (this._baby && this._baby.name) || '宝宝';
    const lines = [`【${babyName} · 历史记录明细（共 ${full.totalCount} 条）】`];
    full.groups.forEach((g) => {
      lines.push('');
      lines.push(`📅 ${g.dateLabel}（${g.count}条）`);
      g.items.forEach((it) => {
        const extra = [it.detail, it.subNote].filter(Boolean).join(' · ');
        lines.push(`- ${it.timeText} [${it.categoryLabel}] ${it.title}${extra ? '：' + extra : ''}（${it.creatorRole}）`);
      });
    });
    wx.setClipboardData({
      data: lines.join('\n'),
      success: () => {
        wx.showToast({ title: `已复制 ${full.totalCount} 条筛选明细`, icon: 'none' });
      }
    });
  },

  goRecordModule(e) {
    const type = e.currentTarget.dataset.type;
    const id = e.currentTarget.dataset.id;
    const rec = id ? (this._allRecords || []).find((r) => r._id === id) : null;
    if (!rec) return;

    // 护理、补剂、特殊事项：直接在历史页弹窗修改，不再跳错页
    if (type === 'bath' && rec) {
      const p = rec.payload || {};
      const items = extractCareItems(p);
      const map = {};
      items.forEach((n) => { map[n] = true; });
      this.setData({
        editModal: 'bath',
        editingId: rec._id,
        bathItemMap: map,
        bathForm: {
          items,
          waterTemp: p.waterTemp || '',
          note: p.note || '',
          date: formatDate(rec.recordTime),
          time: formatTime(rec.recordTime)
        }
      });
      return;
    }
    if (type === 'supplement' && rec) {
      const p = rec.payload || {};
      this.setData({
        editModal: 'supplement',
        editingId: rec._id,
        suppForm: {
          name: p.name || '',
          dosage: p.dosage || '',
          date: formatDate(rec.recordTime),
          time: formatTime(rec.recordTime)
        }
      });
      return;
    }
    if (type === 'special' && rec) {
      const p = rec.payload || {};
      this.setData({
        editModal: 'special',
        editingId: rec._id,
        specialForm: {
          category: p.category || '成长里程碑',
          title: p.title || '',
          note: p.note || '',
          date: formatDate(rec.recordTime),
          time: formatTime(rec.recordTime)
        }
      });
      return;
    }

    if (['early_ed', 'reading', 'english'].includes(type)) {
      app.globalData.openLearnTab = type === 'early_ed' ? 'early_ed' : type;
      app.globalData.pendingEditRecordId = rec._id;
      wx.switchTab({ url: '/pages/learn/learn' });
      return;
    }
    if (type === 'visit' || type === 'health' || type === 'urine') {
      if (type === 'visit') {
        app.globalData.openPlanTab = 'visit';
      } else if (type === 'urine') {
        app.globalData.openPlanTab = 'urine';
      } else {
        const p = (rec && rec.payload) || {};
        app.globalData.openPlanTab = p.medicine && !p.temperature ? 'medicine' : 'temp';
      }
      app.globalData.pendingEditRecordId = rec._id;
      wx.switchTab({ url: '/pages/plan/plan' });
      return;
    }
    const healthTabMap = {
      milk: 'milk',
      diet: 'diet',
      fruit: 'fruit',
      water: 'water',
      sleep: 'sleep',
      poop: 'poop',
      outdoor: 'outdoor',
      growth: 'growth'
    };
    app.globalData.openHealthTab = healthTabMap[type] || 'diet';
    app.globalData.pendingEditRecordId = rec._id;
    wx.switchTab({ url: '/pages/health/health' });
  },

  closeEditModal() {
    this.setData({ editModal: '', editingId: '' });
  },
  noop() {},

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
  async submitBathEdit() {
    const f = this.data.bathForm;
    const items = (f.items || []).slice();
    if (items.length === 0) return wx.showToast({ title: '请至少选择一项护理内容', icon: 'none' });
    try {
      await storage.updateRecord({
        id: this.data.editingId,
        recordTime: parseDateTimeInputs(f.date, f.time),
        payload: {
          items,
          didBath: items.includes('洗澡'),
          lotion: items.includes('保湿'),
          waterTemp: f.waterTemp || '',
          note: (f.note || '').trim()
        }
      });
      this.setData({ editModal: '', editingId: '' });
      wx.showToast({ title: '护理记录已更新', icon: 'success' });
      this.loadHistory();
    } catch (err) {
      wx.showToast({ title: (err && err.message) || '更新失败', icon: 'none' });
    }
  },

  onSuppInput(e) {
    this.setData({ [`suppForm.${e.currentTarget.dataset.field}`]: e.detail.value });
  },
  async submitSuppEdit() {
    const f = this.data.suppForm;
    const name = (f.name || '').trim();
    if (!name) return wx.showToast({ title: '请填写补剂名称', icon: 'none' });
    try {
      await storage.updateRecord({
        id: this.data.editingId,
        recordTime: parseDateTimeInputs(f.date, f.time),
        payload: {
          name,
          dosage: (f.dosage || '').trim() || '常规1次'
        }
      });
      this.setData({ editModal: '', editingId: '' });
      wx.showToast({ title: '补剂记录已更新', icon: 'success' });
      this.loadHistory();
    } catch (err) {
      wx.showToast({ title: (err && err.message) || '更新失败', icon: 'none' });
    }
  },

  onSpecialSelectCat(e) {
    this.setData({ 'specialForm.category': e.currentTarget.dataset.val });
  },
  onSpecialInput(e) {
    this.setData({ [`specialForm.${e.currentTarget.dataset.field}`]: e.detail.value });
  },
  async submitSpecialEdit() {
    const f = this.data.specialForm;
    const title = (f.title || '').trim();
    if (!title) return wx.showToast({ title: '请填写事项标题', icon: 'none' });
    const old = (this._allRecords || []).find((r) => r._id === this.data.editingId);
    const prevPhotos = (old && old.payload && Array.isArray(old.payload.photos) && old.payload.photos) || [];
    try {
      await storage.updateRecord({
        id: this.data.editingId,
        recordTime: parseDateTimeInputs(f.date, f.time),
        payload: {
          category: f.category || '成长里程碑',
          title,
          note: (f.note || '').trim(),
          photos: prevPhotos
        }
      });
      this.setData({ editModal: '', editingId: '' });
      wx.showToast({ title: '特殊事项已更新', icon: 'success' });
      this.loadHistory();
    } catch (err) {
      wx.showToast({ title: (err && err.message) || '更新失败', icon: 'none' });
    }
  },

  confirmDelete(e) {
    const id = e.currentTarget.dataset.id;
    wx.showModal({
      title: '删除这条历史记录？',
      content: '删除后全家成员都将同步移除。',
      confirmColor: '#E55B5B',
      success: async (res) => {
        if (res.confirm) {
          await storage.deleteRecord(id);
          wx.showToast({ title: '已删除', icon: 'success' });
          this.loadHistory();
        }
      }
    });
  },

  goSummary() {
    wx.navigateTo({ url: '/pages/summary/summary' });
  }
});
