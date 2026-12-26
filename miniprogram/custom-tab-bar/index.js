Component({
  data: {
    selected: 0,
    elderMode: false,
    hidden: false,
    list: [
      {
        pagePath: '/pages/home/home',
        text: '今日',
        icon: '🏠'
      },
      {
        pagePath: '/pages/health/health',
        text: '喂养',
        icon: '🍼'
      },
      {
        pagePath: '/pages/learn/learn',
        text: '启蒙',
        icon: '📖'
      },
      {
        pagePath: '/pages/plan/plan',
        text: '健康',
        icon: '🩺'
      },
      {
        pagePath: '/pages/family/family',
        text: '家庭',
        icon: '👨‍👩‍👧'
      }
    ]
  },
  lifetimes: {
    attached() {
      try {
        const app = getApp();
        if (app && typeof app.getElderMode === 'function') {
          this.setData({ elderMode: app.getElderMode() });
        }
      } catch (e) {}
    }
  },
  methods: {
    switchTab(e) {
      const idx = Number(e.currentTarget.dataset.index);
      const item = this.data.list[idx];
      if (!item) return;
      wx.switchTab({
        url: item.pagePath
      });
    }
  }
});
