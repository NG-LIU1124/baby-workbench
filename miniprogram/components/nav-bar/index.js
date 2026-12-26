Component({
  properties: {
    title: {
      type: String,
      value: '宝宝成长工作台'
    },
    showBack: {
      type: Boolean,
      value: false
    }
  },
  data: {
    statusBarHeight: 20,
    navBarHeight: 44,
    totalHeight: 64,
    canBack: false,
    elderMode: false
  },
  pageLifetimes: {
    show() {
      try {
        const app = getApp();
        if (app && typeof app.getElderMode === 'function') {
          this.setData({ elderMode: app.getElderMode() });
        }
      } catch (e) {}
    }
  },
  lifetimes: {
    attached() {
      let statusBarHeight = 20;
      let navBarHeight = 44;
      let elderMode = false;
      try {
        const app = getApp();
        if (app && typeof app.registerNavBar === 'function') {
          app.registerNavBar(this);
        }
        if (app && typeof app.getElderMode === 'function') {
          elderMode = app.getElderMode();
        }
      } catch (e) {}
      try {
        const sys = wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync();
        statusBarHeight = (sys && sys.statusBarHeight) || 20;
        if (wx.getMenuButtonBoundingClientRect) {
          const menu = wx.getMenuButtonBoundingClientRect();
          if (menu && menu.top && menu.height) {
            navBarHeight = Math.max(40, (menu.top - statusBarHeight) * 2 + menu.height);
          }
        }
      } catch (e) {}

      let canBack = this.data.showBack;
      try {
        const pages = getCurrentPages();
        if (pages && pages.length > 1) canBack = true;
      } catch (e) {}

      this.setData({
        statusBarHeight,
        navBarHeight,
        totalHeight: statusBarHeight + navBarHeight,
        canBack,
        elderMode
      });
    },
    detached() {
      try {
        const app = getApp();
        if (app && typeof app.unregisterNavBar === 'function') {
          app.unregisterNavBar(this);
        }
      } catch (e) {}
    }
  },
  methods: {
    onBack() {
      const pages = getCurrentPages();
      if (pages && pages.length > 1) {
        wx.navigateBack({ delta: 1 });
      } else {
        wx.switchTab({ url: '/pages/home/home' });
      }
    }
  }
});
