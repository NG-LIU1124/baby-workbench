const storage = require('./services/storage');

const ELDER_MODE_KEY = 'mm_elder_mode_v1';

App({
  onLaunch() {
    storage.initCloud();
    this._elderModeLoaded = false;
    this._navBarInstances = new Set();
    this.globalData.elderMode = this.getElderMode();
  },
  getElderMode() {
    if (this._elderModeLoaded) {
      return Boolean(this._elderMode);
    }
    try {
      this._elderMode = Boolean(wx.getStorageSync(ELDER_MODE_KEY));
      this._elderModeLoaded = true;
      return this._elderMode;
    } catch (e) {
      return Boolean(this.globalData && this.globalData.elderMode);
    }
  },
  setElderMode(enabled) {
    const val = Boolean(enabled);
    this._elderMode = val;
    this._elderModeLoaded = true;
    this.globalData.elderMode = val;
    try {
      wx.setStorageSync(ELDER_MODE_KEY, val);
    } catch (e) {}
    this.syncNavBar();
    return val;
  },
  registerNavBar(inst) {
    if (!this._navBarInstances) this._navBarInstances = new Set();
    if (inst) this._navBarInstances.add(inst);
  },
  unregisterNavBar(inst) {
    if (this._navBarInstances && inst) this._navBarInstances.delete(inst);
  },
  syncNavBar() {
    if (!this._navBarInstances) return;
    const elder = this.getElderMode();
    this._navBarInstances.forEach((inst) => {
      try {
        if (inst && typeof inst.setData === 'function' && inst.data && inst.data.elderMode !== elder) {
          inst.setData({ elderMode: elder });
        }
      } catch (e) {}
    });
  },
  syncTabBar(page, opts) {
    if (!page || typeof page.getTabBar !== 'function') return;
    const tb = page.getTabBar();
    if (!tb || typeof tb.setData !== 'function') return;
    const nextElder =
      opts && typeof opts.elderMode === 'boolean' ? opts.elderMode : this.getElderMode();
    const patch = {};
    const cur = tb.data || {};
    if (cur.elderMode !== nextElder) patch.elderMode = nextElder;
    if (opts && typeof opts.selected === 'number' && cur.selected !== opts.selected) {
      patch.selected = opts.selected;
    }
    if (opts && typeof opts.hidden === 'boolean' && cur.hidden !== opts.hidden) {
      patch.hidden = opts.hidden;
    }
    if (Object.keys(patch).length > 0) {
      tb.setData(patch);
    }
  },
  attachTabBarAutoHide(page, hasModalFn) {
    if (!page || page.__tbAutoHideAttached || typeof page.setData !== 'function') return;
    page.__tbAutoHideAttached = true;
    const origSetData = page.setData.bind(page);
    const self = this;
    page.setData = function (data, cb) {
      return origSetData(data, () => {
        try {
          const hidden = Boolean(hasModalFn(page.data || {}));
          if (page.__lastTbHidden !== hidden) {
            page.__lastTbHidden = hidden;
            self.syncTabBar(page, { hidden });
          }
        } catch (e) {}
        if (typeof cb === 'function') cb();
      });
    };
  },
  globalData: {
    family: null,
    member: null,
    members: [],
    elderMode: false,
    openHealthTab: null,
    openLearnTab: null,
    openPlanTab: null,
    pendingPlanModal: null,
    pendingEditRecordId: null,
    pendingInviteCode: '',
    autoOpenJoinModal: false
  }
});
