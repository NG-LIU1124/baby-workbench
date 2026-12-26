const storage = require('../../services/storage');
const { buildPeriodSummary } = require('../../utils/analytics');
const { buildSummaryAiPrompt } = require('../../utils/aiPrompt');
const { drawRoutineChart } = require('../../utils/chart');

const app = getApp();

Page({
  data: {
    elderMode: false,
    loading: true,
    periodKey: 'week',
    periodOffset: 0,
    summary: null,
    routineChartImg: ''
  },

  onShow() {
    this.setData({ elderMode: app.getElderMode ? app.getElderMode() : false });
    this.loadSummary();
  },

  onPullDownRefresh() {
    this.loadSummary().finally(() => {
      wx.stopPullDownRefresh();
    });
  },

  async loadSummary() {
    try {
      const ctx = await storage.bootstrap();
      const records = await storage.listRecords();
      this._baby = (ctx && ctx.family && ctx.family.baby) || { name: '小团子', birthDate: '' };
      this._allRecords = records || [];
      this.rebuildSummary();
      this.setData({ loading: false });
    } catch (err) {
      this.setData({ loading: false });
      wx.showToast({ title: err.message || '加载失败', icon: 'none' });
    }
  },

  switchPeriod(e) {
    const periodKey = e.currentTarget.dataset.period;
    this.setData({ periodKey, periodOffset: 0 }, () => {
      this.rebuildSummary();
    });
  },

  prevPeriod() {
    this.setData({ periodOffset: this.data.periodOffset + 1 }, () => {
      this.rebuildSummary();
    });
  },

  nextPeriod() {
    if (this.data.periodOffset <= 0) return;
    this.setData({ periodOffset: Math.max(0, this.data.periodOffset - 1) }, () => {
      this.rebuildSummary();
    });
  },

  resetToCurrentPeriod() {
    if (this.data.periodOffset === 0) return;
    this.setData({ periodOffset: 0 }, () => {
      this.rebuildSummary();
    });
  },

  rebuildSummary() {
    const summary = buildPeriodSummary(
      this._allRecords || [],
      this._baby || {},
      this.data.periodKey,
      Date.now(),
      this.data.periodOffset
    );
    this.setData({ summary, routineChartImg: '' }, () => {
      if (summary && summary.periodKey === 'week') {
        this.renderWeeklyRoutineCanvas();
      }
    });
  },

  renderWeeklyRoutineCanvas() {
    const summary = this.data.summary;
    if (!summary || summary.periodKey !== 'week') return;
    const query = wx.createSelectorQuery().in(this);
    query
      .select('#summaryRoutineChart')
      .fields({ node: true, size: true })
      .exec((res) => {
        if (!res || !res[0] || !res[0].node) return;
        const { node, width, height } = res[0];
        drawRoutineChart(node, width || 320, height || 215, this._allRecords || [], {
          elderMode: this.data.elderMode,
          nowTs: Date.now(),
          endTs: summary.endDisplayTs || Date.now()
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

  copyShareText() {
    const text = this.data.summary && this.data.summary.shareText;
    if (!text) return;
    wx.setClipboardData({
      data: text,
      success: () => {
        wx.showToast({ title: '小结已复制，可发到家庭群', icon: 'none' });
      }
    });
  },

  copyAiContextPrompt() {
    if (!this.data.summary) return;
    const prompt = buildSummaryAiPrompt({
      baby: this._baby || {},
      records: this._allRecords || [],
      summary: this.data.summary,
      nowTs: Date.now()
    });
    wx.setClipboardData({
      data: prompt,
      success: () => {
        wx.showToast({ title: '已复制 AI 育儿分析包，贴给大模型即可深度复盘', icon: 'none' });
      }
    });
  },

  goHistory(e) {
    const dataset = (e && e.currentTarget && e.currentTarget.dataset) || {};
    const category = dataset.category || '';
    const role = dataset.role || '';
    const ignoreRangeIfEmpty = Boolean(dataset.ignoreRangeIfEmpty);
    const s = this.data.summary;
    const params = [];

    if (s && !ignoreRangeIfEmpty) {
      if (s.periodKey === 'today') {
        if (s.periodOffset === 0) {
          params.push('range=today');
        } else {
          params.push('range=date');
          params.push(`date=${encodeURIComponent(s.endDate)}`);
        }
      } else if (s.periodKey === 'week' && s.periodOffset === 0) {
        params.push('range=7d');
      } else if (s.periodKey === 'month' && s.periodOffset === 0) {
        params.push('range=30d');
      } else if (s.startDate && s.endDate) {
        params.push('range=custom');
        params.push(`startDate=${encodeURIComponent(s.startDate)}`);
        params.push(`endDate=${encodeURIComponent(s.endDate)}`);
      }
    }

    if (category) {
      params.push(`category=${encodeURIComponent(category)}`);
    }
    if (role) {
      params.push(`role=${encodeURIComponent(role)}`);
    }

    const url = params.length > 0 ? `/pages/history/history?${params.join('&')}` : '/pages/history/history';
    wx.navigateTo({ url });
  }
});
