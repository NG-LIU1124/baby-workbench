const storage = require('../../services/storage');
const { calcBabyAge } = require('../../utils/date');
const {
  CITY_NAMES,
  WEATHER_CONDITIONS,
  getSelectedCityName,
  saveSelectedCityName,
  saveManualWeatherForToday,
  fetchTodayWeather
} = require('../../utils/weather');
const { generateDressingAdvice } = require('../../utils/dressing');
const app = getApp();

Page({
  data: {
    elderMode: false,
    cityNames: CITY_NAMES,
    cityIndex: 0,
    weatherConditions: WEATHER_CONDITIONS,
    weatherLoading: false,
    weather: null,
    dressingAdvice: null,
    showModal: '',
    weatherForm: {
      minTemp: '',
      maxTemp: '',
      currentTemp: '',
      conditionLabel: ''
    }
  },

  onLoad() {
    this._loadedOnce = false;
  },

  onShow() {
    this.setData({ elderMode: app.getElderMode ? app.getElderMode() : false });
    this.loadData(false);
  },

  async onPullDownRefresh() {
    await this.loadData(true);
    wx.stopPullDownRefresh();
  },

  async loadData(forceRefresh) {
    try {
      const ctx = await storage.bootstrap();
      const baby = ctx && ctx.family ? ctx.family.baby : null;
      this._baby = baby || (app.globalData && app.globalData.family && app.globalData.family.baby) || {};
    } catch (err) {
      this._baby = this._baby || (app.globalData && app.globalData.family && app.globalData.family.baby) || {};
    }
    await this.loadWeatherAndDressing(forceRefresh);
  },

  async loadWeatherAndDressing(forceRefresh, forceLocation, clearManual) {
    const cityName = getSelectedCityName();
    const cityIndex = Math.max(0, CITY_NAMES.indexOf(cityName));
    this.setData({ weatherLoading: true, cityIndex });
    try {
      const weather = await fetchTodayWeather(cityName, {
        forceRefresh: Boolean(forceRefresh),
        forceLocation: Boolean(forceLocation),
        clearManual: Boolean(clearManual)
      });
      const updatedCity = getSelectedCityName();
      const updatedIndex = Math.max(0, CITY_NAMES.indexOf(updatedCity));
      const ageInfo = calcBabyAge((this._baby && this._baby.birthDate) || '', Date.now());
      const dressingAdvice = generateDressingAdvice(weather, ageInfo.text, ageInfo.totalMonths);
      this.setData({ weather, dressingAdvice, cityIndex: updatedIndex, weatherLoading: false });
      if (forceRefresh && weather && weather.refreshFailed) {
        wx.showToast({ title: '实时天气刷新超时，已保留参考数据', icon: 'none' });
      }
    } catch (err) {
      this.setData({ weatherLoading: false });
      if (forceLocation) {
        const msg = String((err && (err.errMsg || err.message)) || '');
        if (/auth deny|authorize|deny/i.test(msg) && typeof wx.openSetting === 'function') {
          wx.showModal({
            title: '需要开启位置权限',
            content: '开启定位权限后可自动匹配当前城市天气，也可直接手动选择城市。',
            confirmText: '去开启',
            confirmColor: '#F28C5A',
            success: (res) => {
              if (res.confirm) wx.openSetting();
            }
          });
        } else {
          wx.showToast({ title: '定位未授权或失败，请检查定位权限或手动选城', icon: 'none' });
        }
      }
    }
  },

  onWeatherCityChange(e) {
    const idx = Number(e.detail.value) || 0;
    const cityName = CITY_NAMES[idx] || '上海';
    saveSelectedCityName(cityName, true);
    this.setData({ cityIndex: idx });
    this.loadWeatherAndDressing(true, false, true);
  },

  async onLocateWeather() {
    wx.showToast({ title: '正在定位当前城市...', icon: 'none' });
    await this.loadWeatherAndDressing(true, true, true);
  },

  async onRefreshWeather() {
    wx.showToast({ title: '正在更新天气', icon: 'none' });
    await this.loadWeatherAndDressing(true, false, true);
  },

  openWeatherModal() {
    const w = this.data.weather || {};
    this.setData({
      showModal: 'weather',
      weatherForm: {
        minTemp: w.minTemp != null ? String(w.minTemp) : '12',
        maxTemp: w.maxTemp != null ? String(w.maxTemp) : '20',
        currentTemp: w.currentTemp != null ? String(w.currentTemp) : '16',
        conditionLabel: w.conditionLabel || `${w.weatherIcon || '☀️'} ${w.weatherLabel || '晴天'}`
      }
    });
  },

  closeModal() {
    this.setData({ showModal: '' });
  },

  noop() {},

  onWeatherInput(e) {
    this.setData({ [`weatherForm.${e.currentTarget.dataset.field}`]: e.detail.value });
  },

  onWeatherConditionSelect(e) {
    this.setData({ 'weatherForm.conditionLabel': e.currentTarget.dataset.val });
  },

  submitManualWeather() {
    const f = this.data.weatherForm;
    const minStr = String(f.minTemp || '').trim();
    const maxStr = String(f.maxTemp || '').trim();
    const curStr = String(f.currentTemp || '').trim();
    if (minStr === '' || maxStr === '') {
      return wx.showToast({ title: '请填写最高温和最低温', icon: 'none' });
    }
    const minVal = Number(minStr);
    const maxVal = Number(maxStr);
    const curVal = curStr === '' ? Math.round((minVal + maxVal) / 2) : Number(curStr);
    if (!Number.isFinite(minVal) || !Number.isFinite(maxVal) || !Number.isFinite(curVal)) {
      return wx.showToast({ title: '气温格式不正确（可输入负数如 -5）', icon: 'none' });
    }
    if (minVal < -50 || maxVal > 55 || curVal < -50 || curVal > 55) {
      return wx.showToast({ title: '请输入合理的气温范围（-50℃ ~ 55℃）', icon: 'none' });
    }
    if (minVal > maxVal) {
      return wx.showToast({ title: '最低温不能高于最高温', icon: 'none' });
    }
    const cityName = getSelectedCityName();
    const weather = saveManualWeatherForToday(cityName, {
      ...f,
      minTemp: minVal,
      maxTemp: maxVal,
      currentTemp: curVal
    });
    const ageInfo = calcBabyAge((this._baby && this._baby.birthDate) || '', Date.now());
    const dressingAdvice = generateDressingAdvice(weather, ageInfo.text, ageInfo.totalMonths);
    this.setData({
      weather,
      dressingAdvice,
      showModal: ''
    });
    wx.showToast({ title: '已更新当日穿衣建议', icon: 'success' });
  },

  resetAutoWeather() {
    this.setData({ showModal: '' });
    this.loadWeatherAndDressing(true, false, true);
  }
});
