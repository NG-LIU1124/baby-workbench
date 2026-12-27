const config = require('../../config');
const storage = require('../../services/storage');
const {
  calcBabyAge,
  formatDate,
  formatTime,
  formatDurationMin,
  isSameDay,
  formatRelativeDuration
} = require('../../utils/date');
const { getPlanCountdown, computeStandardPlanRecalcUpdates } = require('../../utils/schedule');
const { computeMemberRecordStats } = require('../../utils/analytics');
const { buildAllergySummary } = require('../../utils/diet');
const { normalizeInviteCode, isValidInviteCodeFormat } = require('../../utils/inviteCode');

const app = getApp();
const HOME_LAYOUT_STORAGE_KEY = 'mm_home_layout_v1';
const BLOOD_TYPES = ['未知', 'A型', 'B型', 'AB型', 'O型'];

function getEmptyBaby() {
  return {
    name: '',
    gender: 'boy',
    birthDate: '',
    allergies: '',
    avatar: '',
    bloodType: '',
    birthWeightKg: '',
    birthHeightCm: '',
    medicalCardNo: ''
  };
}

function isLeapYear(y) {
  return (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
}

function getBirthdayDateForYear(year, month, day) {
  if (month === 2 && day === 29 && !isLeapYear(year)) {
    return new Date(year, 1, 28).getTime();
  }
  return new Date(year, month - 1, day).getTime();
}

function calcBirthdayMeta(birthDateStr, nowTs) {
  const parts = String(birthDateStr || '').split('-').map(Number);
  if (parts.length !== 3 || parts.some(isNaN)) {
    return { daysAlive: 0, birthdayText: '' };
  }
  const now = nowTs != null ? nowTs : Date.now();
  const d = new Date(now);
  const todayStart = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const birthStart = new Date(parts[0], parts[1] - 1, parts[2]).getTime();
  if (todayStart < birthStart) {
    return { daysAlive: 0, birthdayText: '' };
  }
  const diffDays = Math.floor((todayStart - birthStart) / 86400000);
  const daysAlive = diffDays + 1;
  if (diffDays === 0) {
    return { daysAlive: 1, birthdayText: '🎉 今天出生啦，欢迎来到世界！' };
  }

  let nextYear = d.getFullYear();
  let nextBday = getBirthdayDateForYear(nextYear, parts[1], parts[2]);
  if (nextBday < todayStart) {
    nextYear += 1;
    nextBday = getBirthdayDateForYear(nextYear, parts[1], parts[2]);
  }
  const daysToNext = Math.round((nextBday - todayStart) / 86400000);
  const nextAge = Math.max(1, nextYear - parts[0]);
  const birthdayText =
    daysToNext === 0
      ? `🎂 今天 ${nextAge} 周岁生日快乐！`
      : `🎂 距 ${nextAge} 岁生日还有 ${daysToNext} 天`;

  return { daysAlive, birthdayText };
}

Page({
  data: {
    elderMode: false,
    isCloudMode: false,
    hasFamily: true,
    todayStr: '',
    roles: config.ROLES,
    bloodTypes: BLOOD_TYPES,
    baby: {
      name: '小团子',
      gender: 'boy',
      birthDate: '',
      allergies: '',
      avatar: '',
      bloodType: '',
      birthWeightKg: '',
      birthHeightCm: '',
      medicalCardNo: ''
    },
    avatarDisplayUrl: '',
    babyFormAvatarUrl: '',
    ageText: '',
    daysAliveText: '',
    birthdayText: '',
    birthBodyText: '未填写',
    inviteCode: '',
    currentRole: '妈妈',
    members: [],
    totalRecordsCount: 0,
    allergySummaryText: '',
    allergyCount: 0,

    showBabyModal: false,
    babyForm: {
      name: '',
      gender: 'boy',
      birthDate: '',
      allergies: '',
      avatar: '',
      bloodType: '未知',
      birthWeightKg: '',
      birthHeightCm: '',
      medicalCardNo: ''
    },

    showJoinModal: false,
    joinForm: { inviteCode: '', role: '爸爸' },

    showImportModal: false,
    importJsonText: '',
    importFileName: '',
    importFileSummary: ''
  },

  onShow() {
    const elder = app.getElderMode ? app.getElderMode() : false;
    if (app.attachTabBarAutoHide) {
      app.attachTabBarAutoHide(this, (d) => Boolean(d.showBabyModal || d.showJoinModal || d.showImportModal));
    }
    if (app.syncTabBar) {
      app.syncTabBar(this, {
        selected: 4,
        elderMode: elder,
        hidden: Boolean(this.data.showBabyModal || this.data.showJoinModal || this.data.showImportModal)
      });
    }
    this.setData({ elderMode: elder, todayStr: formatDate(Date.now()) });
    this.loadFamily();
  },

  onShareAppMessage() {
    if (!this.data.hasFamily) {
      return {
        title: '宝宝成长工作台 · 一起记录宝宝的每日成长',
        path: '/pages/home/home'
      };
    }
    const babyName = (this.data.baby && this.data.baby.name) || '宝宝';
    const code = this.data.inviteCode || '';
    return {
      title: code
        ? `邀请你加入「${babyName}」的家庭成长记录（邀请码：${code}）`
        : `邀请你一起记录「${babyName}」的每日成长`,
      path: code ? `/pages/home/home?inviteCode=${encodeURIComponent(code)}` : '/pages/home/home'
    };
  },

  resetFamilyState(isCloud) {
    this._family = null;
    this._records = [];
    this._plans = [];
    this._todos = [];
    if (app && app.globalData) {
      app.globalData.family = null;
      app.globalData.member = null;
      app.globalData.members = [];
    }
    this.setData({
      isCloudMode: Boolean(isCloud),
      hasFamily: false,
      baby: getEmptyBaby(),
      avatarDisplayUrl: '',
      babyFormAvatarUrl: '',
      ageText: '',
      daysAliveText: '',
      birthdayText: '',
      birthBodyText: '未填写',
      inviteCode: '',
      currentRole: '妈妈',
      members: [],
      totalRecordsCount: 0,
      allergySummaryText: '',
      allergyCount: 0,
      showBabyModal: false
    });
  },

  onToggleElderMode(e) {
    const enabled = Boolean(e.detail && e.detail.value);
    if (app.setElderMode) app.setElderMode(enabled);
    this.setData({ elderMode: enabled });
    if (app.syncTabBar) app.syncTabBar(this, { elderMode: enabled });
    wx.showToast({
      title: enabled ? '已开启长辈大字模式' : '已恢复标准字号',
      icon: 'none'
    });
  },

  resetHomeLayout() {
    wx.showModal({
      title: '恢复首页默认布局？',
      content: '仅影响本机首页的板块顺序与 9 宫格排列，不会删除任何记录。',
      confirmColor: '#F28C5A',
      success: (res) => {
        if (res.confirm) {
          try {
            if (typeof wx.removeStorageSync === 'function') {
              wx.removeStorageSync(HOME_LAYOUT_STORAGE_KEY);
            }
          } catch (e) {}
          wx.showToast({ title: '已恢复首页默认布局', icon: 'success' });
        }
      }
    });
  },

  onPullDownRefresh() {
    this.loadFamily().finally(() => {
      wx.stopPullDownRefresh();
    });
  },

  async loadFamily() {
    const isCloud = storage.isCloudMode();
    try {
      const [ctx, records, plans, todos] = await Promise.all([
        storage.bootstrap(),
        storage.listRecords().catch(() => []),
        storage.listPlans().catch(() => []),
        storage.listTodos().catch(() => [])
      ]);

      this._records = records || [];
      this._plans = plans || [];
      this._todos = todos || [];

      if (!ctx || !ctx.family) {
        this.resetFamilyState(isCloud);
        return;
      }
      this._family = ctx.family;
      app.globalData.family = ctx.family;
      app.globalData.member = ctx.member;
      app.globalData.members = ctx.members || [];

      const baby = ctx.family.baby || {};
      const ageInfo = calcBabyAge(baby.birthDate);
      const bdayMeta = calcBirthdayMeta(baby.birthDate);
      const currentRole = (ctx.member && ctx.member.role) || '妈妈';
      const selfId = ctx.member && ctx.member._id;

      // 优先按 creatorOpenId / member.openId 统计每位成员的累计与近 7 天记录数（无 openId 时回退到角色名）
      const members = computeMemberRecordStats(ctx.members || [], this._records, {
        selfId,
        currentRole
      });

      const bodyParts = [];
      if (baby.birthWeightKg) bodyParts.push(`${baby.birthWeightKg}kg`);
      if (baby.birthHeightCm) bodyParts.push(`${baby.birthHeightCm}cm`);
      const birthBodyText = bodyParts.length > 0 ? bodyParts.join(' / ') : '未填写';
      const allergySum = buildAllergySummary(this._records, baby.allergies, Date.now());

      if (baby.avatar && storage.resolveSingleFileUrl) {
        storage
          .resolveSingleFileUrl(baby.avatar)
          .then((url) => {
            if (url) this.setData({ avatarDisplayUrl: url });
          })
          .catch(() => {});
      } else {
        this.setData({ avatarDisplayUrl: '' });
      }

      this.setData({
        isCloudMode: isCloud,
        hasFamily: true,
        baby,
        ageText: ageInfo.text,
        daysAliveText: bdayMeta.daysAlive > 0 ? `来到世界第 ${bdayMeta.daysAlive} 天` : '',
        birthdayText: bdayMeta.birthdayText,
        birthBodyText,
        inviteCode: ctx.family.inviteCode || '',
        currentRole,
        members,
        totalRecordsCount: this._records.length,
        allergySummaryText: allergySum.summaryNamesText || baby.allergies || '',
        allergyCount: allergySum.totalCount
      });
    } catch (err) {
      wx.showToast({ title: err.message || '加载失败', icon: 'none' });
    }
  },

  copyInviteCode() {
    if (!this.data.inviteCode) return;
    wx.setClipboardData({
      data: this.data.inviteCode,
      success: () => {
        wx.showToast({ title: '已复制邀请码，发给家人即可加入', icon: 'none' });
      }
    });
  },

  copyMedicalCardNo() {
    const no = this.data.baby && this.data.baby.medicalCardNo;
    if (!no) return;
    wx.setClipboardData({
      data: no,
      success: () => {
        wx.showToast({ title: '已复制医保/接种证号', icon: 'none' });
      }
    });
  },

  chooseAvatarImage(onDone) {
    const handlePicked = async (path) => {
      if (!path) return;
      wx.showLoading({ title: '保存头像中...' });
      try {
        const saved = await storage.uploadImage(path, 'baby_avatars');
        wx.hideLoading();
        if (saved && typeof onDone === 'function') {
          await onDone(saved);
        }
      } catch (err) {
        wx.hideLoading();
        wx.showToast({ title: '头像保存失败', icon: 'none' });
      }
    };

    if (typeof wx.chooseMedia === 'function') {
      wx.chooseMedia({
        count: 1,
        mediaType: ['image'],
        sourceType: ['album', 'camera'],
        sizeType: ['compressed'],
        success: (res) => {
          const first = res.tempFiles && res.tempFiles[0];
          if (first && first.tempFilePath) handlePicked(first.tempFilePath);
        }
      });
    } else if (typeof wx.chooseImage === 'function') {
      wx.chooseImage({
        count: 1,
        sizeType: ['compressed'],
        sourceType: ['album', 'camera'],
        success: (res) => {
          const first = res.tempFilePaths && res.tempFilePaths[0];
          if (first) handlePicked(first);
        }
      });
    }
  },

  onQuickChangeAvatar() {
    this.chooseAvatarImage(async (savedUrl) => {
      const nextBaby = { ...this.data.baby, avatar: savedUrl };
      await storage.updateBaby(nextBaby);
      wx.showToast({ title: '宝宝头像已更新', icon: 'success' });
      await this.loadFamily();
    });
  },

  onModalChangeAvatar() {
    this.chooseAvatarImage(async (savedUrl) => {
      let displayUrl = savedUrl;
      if (storage.resolveSingleFileUrl) {
        try {
          displayUrl = (await storage.resolveSingleFileUrl(savedUrl)) || savedUrl;
        } catch (e) {}
      }
      this.setData({
        'babyForm.avatar': savedUrl,
        babyFormAvatarUrl: displayUrl
      });
    });
  },

  goHomeOnboarding() {
    wx.switchTab({ url: '/pages/home/home' });
  },

  onRegenerateInviteCode() {
    if (!this.data.isCloudMode) return;
    wx.showModal({
      title: '重置家庭邀请码？',
      content: '重置后旧邀请码立即失效，已加入的家人不受影响。',
      confirmColor: '#F28C5A',
      success: async (res) => {
        if (!res.confirm) return;
        wx.showLoading({ title: '重置中...' });
        try {
          const r = await storage.regenerateInviteCode();
          wx.hideLoading();
          const nextCode = (r && r.family && r.family.inviteCode) || (r && r.inviteCode) || '';
          if (nextCode) {
            this.setData({ inviteCode: nextCode });
          }
          wx.showToast({ title: '邀请码已更新', icon: 'success' });
        } catch (err) {
          wx.hideLoading();
          wx.showToast({ title: (err && err.message) || '重置失败', icon: 'none' });
        }
      }
    });
  },

  onRemoveMember(e) {
    const { id, role } = e.currentTarget.dataset;
    if (!id || !this.data.isCloudMode) return;
    wx.showModal({
      title: `移出成员「${role || '家人'}」？`,
      content: '移出后对方将无法访问本家庭记录（可凭新邀请码重新加入），对方此前填写的历史记录仍会保留。',
      confirmText: '确认移出',
      confirmColor: '#E55B5B',
      success: async (res) => {
        if (!res.confirm) return;
        wx.showLoading({ title: '处理中...' });
        try {
          await storage.removeMember(id);
          wx.hideLoading();
          wx.showToast({ title: '已移出该成员', icon: 'success' });
          await this.loadFamily();
        } catch (err) {
          wx.hideLoading();
          wx.showToast({ title: (err && err.message) || '移出失败', icon: 'none' });
        }
      }
    });
  },

  onLeaveFamily() {
    if (!this.data.isCloudMode) return;
    wx.showModal({
      title: '退出当前家庭？',
      content: '退出后本机将不再同步该家庭的记录，稍后可重新创建家庭或输入邀请码加入其他家庭。',
      confirmText: '确认退出',
      confirmColor: '#E55B5B',
      success: async (res) => {
        if (!res.confirm) return;
        wx.showLoading({ title: '正在退出...' });
        try {
          await storage.leaveFamily();
          wx.hideLoading();
          this.resetFamilyState(true);
          wx.showToast({ title: '已退出当前家庭', icon: 'none' });
          await this.loadFamily();
        } catch (err) {
          wx.hideLoading();
          wx.showToast({ title: (err && err.message) || '退出失败', icon: 'none' });
        }
      }
    });
  },

  async selectMyRole(e) {
    const role = e.currentTarget.dataset.role;
    if (role === this.data.currentRole) return;
    wx.showLoading({ title: '更新身份...' });
    try {
      await storage.updateMemberRole(role);
      wx.hideLoading();
      wx.showToast({ title: `已切换为${role}`, icon: 'success' });
      await this.loadFamily();
      if (['奶奶', '爷爷', '外婆', '外公'].includes(role) && !this.data.elderMode) {
        wx.showModal({
          title: '开启长辈大字模式？',
          content: '开启后字体更大、按钮更易点，仅对您这部手机生效，不影响其他家人。',
          confirmText: '立即开启',
          confirmColor: '#F28C5A',
          cancelText: '暂不需要',
          success: (res) => {
            if (res.confirm) {
              if (app.setElderMode) app.setElderMode(true);
              if (app.syncTabBar) app.syncTabBar(this, { elderMode: true });
              this.setData({ elderMode: true });
              wx.showToast({ title: '已开启长辈大字模式', icon: 'none' });
            }
          }
        });
      }
    } catch (err) {
      wx.hideLoading();
      wx.showToast({ title: err.message || '切换失败', icon: 'none' });
    }
  },

  openBabyEdit() {
    const b = this.data.baby || {};
    this.setData({
      showBabyModal: true,
      babyFormAvatarUrl: this.data.avatarDisplayUrl || b.avatar || '',
      babyForm: {
        name: b.name || '',
        gender: b.gender || 'boy',
        birthDate: b.birthDate || '2025-05-01',
        allergies: b.allergies || '',
        avatar: b.avatar || '',
        bloodType: b.bloodType || '未知',
        birthWeightKg: b.birthWeightKg || '',
        birthHeightCm: b.birthHeightCm || '',
        medicalCardNo: b.medicalCardNo || ''
      }
    });
  },

  closeBabyEdit() {
    this.setData({ showBabyModal: false });
  },

  onBabyInput(e) {
    const field = e.currentTarget.dataset.field;
    this.setData({ [`babyForm.${field}`]: e.detail.value });
  },

  onBabyGender(e) {
    this.setData({ 'babyForm.gender': e.currentTarget.dataset.gender });
  },

  onBabyBloodType(e) {
    this.setData({ 'babyForm.bloodType': e.currentTarget.dataset.val });
  },

  async saveBabyProfile() {
    const f = this.data.babyForm;
    if (!f.name.trim()) {
      wx.showToast({ title: '请填写宝宝小名', icon: 'none' });
      return;
    }
    const bwRaw = String(f.birthWeightKg || '').trim();
    const bhRaw = String(f.birthHeightCm || '').trim();
    if (bwRaw !== '') {
      const bw = Number(bwRaw);
      if (!Number.isFinite(bw) || bw < 0.5 || bw > 10) {
        return wx.showToast({ title: '出生体重请填写 0.5~10 kg 之间的数值', icon: 'none' });
      }
    }
    if (bhRaw !== '') {
      const bh = Number(bhRaw);
      if (!Number.isFinite(bh) || bh < 25 || bh > 70) {
        return wx.showToast({ title: '出生身长请填写 25~70 cm 之间的数值', icon: 'none' });
      }
    }
    const oldBirthDate = (this.data.baby && this.data.baby.birthDate) || '';
    const newBirthDate = f.birthDate || '';

    wx.showLoading({ title: '保存中...' });
    try {
      await storage.updateBaby({
        name: f.name.trim(),
        gender: f.gender,
        birthDate: newBirthDate,
        allergies: (f.allergies || '').trim(),
        avatar: f.avatar || '',
        bloodType: f.bloodType === '未知' ? '' : f.bloodType,
        birthWeightKg: bwRaw,
        birthHeightCm: bhRaw,
        medicalCardNo: String(f.medicalCardNo || '').trim()
      });
      wx.hideLoading();
      this.setData({ showBabyModal: false });
      wx.showToast({ title: '宝宝档案已更新', icon: 'success' });

      // 若修改了出生日期且存在待完成的标准疫苗/儿保计划，提示是否按新出生日期同步重算预约日
      if (newBirthDate && newBirthDate !== oldBirthDate) {
        const pendingUpdates = computeStandardPlanRecalcUpdates(this._plans || [], newBirthDate);
        if (pendingUpdates.length > 0) {
          wx.showModal({
            title: '同步更新疫苗/儿保日期？',
            content: `检测到宝宝出生日期已变更为 ${newBirthDate}，是否同步按新日期重算 ${pendingUpdates.length} 项待接种疫苗与儿保体检的建议日期？`,
            confirmText: '同步重算',
            confirmColor: '#F28C5A',
            success: async (res) => {
              if (!res.confirm) return;
              wx.showLoading({ title: '正在重算...' });
              try {
                let updated = 0;
                for (let i = 0; i < pendingUpdates.length; i += 1) {
                  const item = pendingUpdates[i];
                  if (item.id && item.dueDate) {
                    await storage.updatePlan({ id: item.id, dueDate: item.dueDate });
                    updated += 1;
                  }
                }
                wx.hideLoading();
                wx.showToast({ title: `已重算 ${updated} 项计划日期 ✓`, icon: 'success' });
                await this.loadFamily();
              } catch (err) {
                wx.hideLoading();
                wx.showToast({ title: '部分计划重算失败', icon: 'none' });
              }
            }
          });
        }
      }

      await this.loadFamily();
    } catch (err) {
      wx.hideLoading();
      wx.showToast({ title: err.message || '保存失败', icon: 'none' });
    }
  },

  openJoinModal() {
    if (!this.data.isCloudMode) {
      wx.showModal({
        title: '本地体验模式不支持加入家庭',
        content: '请在 miniprogram/config.js 配置云开发环境 ID 并开启云同步后，再通过家庭邀请码加入家人工作台。',
        showCancel: false
      });
      return;
    }
    this.setData({
      showJoinModal: true,
      joinForm: { inviteCode: '', role: this.data.currentRole || '爸爸' }
    });
  },

  closeJoinModal() {
    this.setData({ showJoinModal: false });
  },

  onJoinInput(e) {
    this.setData({ 'joinForm.inviteCode': e.detail.value });
  },

  onJoinRole(e) {
    this.setData({ 'joinForm.role': e.currentTarget.dataset.role });
  },

  async submitJoinFamily() {
    const f = this.data.joinForm;
    const normalizedCode = normalizeInviteCode(f.inviteCode);
    if (!normalizedCode) {
      wx.showToast({ title: '请输入家庭邀请码', icon: 'none' });
      return;
    }
    if (!isValidInviteCodeFormat(normalizedCode)) {
      wx.showToast({ title: '邀请码格式有误，请核对后重试', icon: 'none' });
      return;
    }
    if (this.data.hasFamily) {
      const ok = await new Promise((resolve) => {
        wx.showModal({
          title: '确认加入其他家庭？',
          content: '加入后您将退出当前家庭并切换到新家庭（原家庭的数据仍保留给其他成员）。',
          confirmText: '确认加入',
          confirmColor: '#F28C5A',
          success: (res) => resolve(Boolean(res.confirm)),
          fail: () => resolve(false)
        });
      });
      if (!ok) return;
    }
    wx.showLoading({ title: '正在加入...' });
    try {
      await storage.joinFamily({
        inviteCode: normalizedCode,
        role: f.role
      });
      wx.hideLoading();
      this.setData({ showJoinModal: false });
      wx.showToast({ title: '已加入新家庭', icon: 'success' });
      await this.loadFamily();
    } catch (err) {
      wx.hideLoading();
      wx.showToast({ title: err.message || '加入失败', icon: 'none' });
    }
  },

  copyHandoverSummary() {
    const b = this.data.baby || {};
    const now = Date.now();
    const records = (this._records || []).slice().sort((a, c) => c.recordTime - a.recordTime);
    const plans = this._plans || [];
    const todos = this._todos || [];

    const latestHRec = records.find((r) => r.type === 'growth' && r.payload && Number(r.payload.heightCm) > 0);
    const latestWRec = records.find((r) => r.type === 'growth' && r.payload && Number(r.payload.weightKg) > 0);

    // 实时今日状态速览（奶、饭、觉、便、补剂、近24h发烧与用药）
    const todayRecs = records.filter((r) => isSameDay(r.recordTime, now));
    const lastMilk = records.find((r) => r.type === 'milk');
    const lastDiet = records.find((r) => r.type === 'diet');
    const todaySleeps = records.filter(
      (r) => r.type === 'sleep' && isSameDay((r.payload && r.payload.endTime) || r.recordTime, now)
    );
    const todaySleepMin = todaySleeps.reduce((s, r) => s + (Number(r.payload && r.payload.durationMin) || 0), 0);
    const lastSleep = records.find((r) => r.type === 'sleep');
    const todayPoops = todayRecs.filter((r) => r.type === 'poop');
    const todaySupps = todayRecs.filter((r) => r.type === 'supplement');
    const recentHealth24h = records.filter((r) => r.type === 'health' && now - r.recordTime <= 24 * 3600000);
    const activeSleep = this._family && this._family.activeSleep;

    const statusLines = [];
    if (lastMilk && isSameDay(lastMilk.recordTime, now)) {
      const mp = lastMilk.payload || {};
      const mDetail = mp.side ? `母乳·${mp.side}` : mp.amountMl ? `${mp.amountMl}ml` : (mp.milkType || '喝奶');
      statusLines.push(`- 喝奶：今日 ${todayRecs.filter((r) => r.type === 'milk').length} 次，最近 ${formatTime(lastMilk.recordTime)}（${mDetail}）`);
    }
    if (lastDiet && isSameDay(lastDiet.recordTime, now)) {
      const dp = lastDiet.payload || {};
      statusLines.push(`- 辅食：今日 ${todayRecs.filter((r) => r.type === 'diet').length} 顿，最近 ${formatTime(lastDiet.recordTime)} ${dp.mealType || ''}（${dp.dishName || dp.food || '已吃'}）`);
    }
    if (activeSleep && Number(activeSleep.startTime) > 0 && now - Number(activeSleep.startTime) < 24 * 3600000) {
      statusLines.push(`- 睡眠：🌙 正在睡（${formatTime(activeSleep.startTime)} 入睡）`);
    } else if (lastSleep) {
      const sp = lastSleep.payload || {};
      const wakeTs = Number(sp.endTime) || (lastSleep.recordTime + (Number(sp.durationMin) || 0) * 60000);
      statusLines.push(`- 睡眠：今日累计 ${todaySleepMin > 0 ? formatDurationMin(todaySleepMin) : '暂无'}，最近醒来 ${formatTime(wakeTs)}（${formatRelativeDuration(wakeTs, now).text}）`);
    }
    statusLines.push(
      todayPoops.length > 0
        ? `- 排便：今日 ${todayPoops.length} 次（最近 ${formatTime(todayPoops[0].recordTime)} ${(todayPoops[0].payload && todayPoops[0].payload.consistency) || ''}）`
        : '- 排便：今日暂无排便'
    );
    if (todaySupps.length > 0) {
      const suppNames = Array.from(new Set(todaySupps.map((r) => r.payload && r.payload.name).filter(Boolean)));
      statusLines.push(`- 今日补剂已吃：${suppNames.join('、')}`);
    }
    const maxTempRec = recentHealth24h
      .filter((r) => r.payload && Number(r.payload.temperature) > 0)
      .sort((a, c) => Number(c.payload.temperature) - Number(a.payload.temperature))[0];
    const lastMedRec = recentHealth24h.find((r) => r.payload && r.payload.medicine);
    if (maxTempRec || lastMedRec) {
      const hParts = [];
      if (maxTempRec) hParts.push(`近24h最高 ${Number(maxTempRec.payload.temperature).toFixed(1)}℃（${formatTime(maxTempRec.recordTime)}）`);
      if (lastMedRec) {
        const mp = lastMedRec.payload || {};
        hParts.push(`上次用药：${mp.medicine}${mp.dosage ? ' ' + mp.dosage : ''}（${formatTime(lastMedRec.recordTime)}，${formatRelativeDuration(lastMedRec.recordTime, now).text}）`);
        if (Number(mp.nextRemindAt) > now) {
          hParts.push(`下次提醒 ${formatTime(mp.nextRemindAt)}`);
        }
      }
      statusLines.push(`- 🩺 健康关注：${hParts.join('；')}`);
    }

    const upcomingPlans = plans
      .filter((p) => p.status !== 'done')
      .map((p) => ({ ...p, cd: getPlanCountdown(p.dueDate, p.status, now) }))
      .sort((a, c) => a.cd.daysDiff - c.cd.daysDiff)
      .slice(0, 2);

    const pendingTodos = todos.filter((t) => !t.done).slice(0, 4);

    const lines = [
      `【${b.name || '宝宝'} · 家庭带娃交接卡（${formatDate(now)} ${formatTime(now)}）】`,
      `基本信息：${b.gender === 'girl' ? '女宝' : '男宝'} · ${this.data.ageText || '未设月龄'}${b.birthDate ? '（' + b.birthDate + '）' : ''}`,
      b.bloodType ? `血型：${b.bloodType}` : '',
      b.medicalCardNo ? `医保/接种证号：${b.medicalCardNo}` : '',
      `⚠️ 过敏与忌口：${this.data.allergySummaryText || b.allergies || '暂无记录'}`
    ].filter(Boolean);

    const gParts = [];
    if (latestHRec) gParts.push(`身高 ${latestHRec.payload.heightCm}cm`);
    if (latestWRec) gParts.push(`体重 ${latestWRec.payload.weightKg}kg`);
    if (gParts.length > 0) {
      lines.push(`最近体格：${gParts.join(' · ')}`);
    }

    if (statusLines.length > 0) {
      lines.push('');
      lines.push('【今日状态速览】');
      statusLines.forEach((l) => lines.push(l));
    }

    if (upcomingPlans.length > 0) {
      lines.push('');
      lines.push('【近期疫苗 / 儿保】');
      upcomingPlans.forEach((p) => {
        lines.push(`- ${p.title}：${p.dueDate}（${p.cd.text}）`);
      });
    }

    if (pendingTodos.length > 0) {
      lines.push('');
      lines.push('【待办事项】');
      pendingTodos.forEach((t) => {
        lines.push(`- ${t.title}${t.note ? '（' + t.note + '）' : ''}`);
      });
    }

    wx.setClipboardData({
      data: lines.join('\n'),
      success: () => {
        wx.showToast({ title: '已复制带娃交接卡（含今日实时状态）', icon: 'none' });
      }
    });
  },

  async exportBackup() {
    wx.showLoading({ title: '正在打包记录...' });
    try {
      const data = await storage.exportAll();
      wx.hideLoading();
      const jsonStr = JSON.stringify(data, null, 2);
      const copyFallback = () => {
        wx.setClipboardData({
          data: jsonStr,
          success: () => {
            wx.showModal({
              title: '导出成功',
              content: '全家记录（JSON 格式）已复制到手机剪贴板，可粘贴到微信收藏或备忘录保存；换机时可点「导入恢复」还原。',
              showCancel: false
            });
          }
        });
      };

      // 优先写成本地 .json 文件并通过微信转发到文件传输助手（突破大记录剪贴板截断限制）
      if (
        typeof wx.getFileSystemManager === 'function' &&
        typeof wx.shareFileMessage === 'function' &&
        wx.env &&
        wx.env.USER_DATA_PATH
      ) {
        const fileName = `baby_backup_${formatDate(Date.now())}.json`;
        const filePath = `${wx.env.USER_DATA_PATH}/${fileName}`;
        try {
          wx.getFileSystemManager().writeFileSync(filePath, jsonStr, 'utf8');
          wx.showActionSheet({
            itemList: ['发送 .json 文件到微信（推荐，不限大小）', '复制 JSON 文本到剪贴板'],
            success: (res) => {
              if (res.tapIndex === 0) {
                wx.shareFileMessage({
                  filePath,
                  fileName,
                  fail: () => copyFallback()
                });
              } else {
                copyFallback();
              }
            }
          });
          return;
        } catch (e) {}
      }
      copyFallback();
    } catch (err) {
      wx.hideLoading();
      wx.showToast({ title: err.message || '导出失败', icon: 'none' });
    }
  },

  openImportModal() {
    this._importedFileData = null;
    this.setData({
      showImportModal: true,
      importJsonText: '',
      importFileName: '',
      importFileSummary: ''
    });
  },

  closeImportModal() {
    this._importedFileData = null;
    this.setData({
      showImportModal: false,
      importJsonText: '',
      importFileName: '',
      importFileSummary: ''
    });
  },

  onImportJsonInput(e) {
    if (this._importedFileData) {
      this._importedFileData = null;
      this.setData({
        importJsonText: e.detail.value,
        importFileName: '',
        importFileSummary: ''
      });
      return;
    }
    this.setData({ importJsonText: e.detail.value });
  },

  onChooseImportFile() {
    if (typeof wx.chooseMessageFile !== 'function' || typeof wx.getFileSystemManager !== 'function') {
      wx.showToast({ title: '当前环境不支持选文件，请使用粘贴导入', icon: 'none' });
      return;
    }
    wx.chooseMessageFile({
      count: 1,
      type: 'file',
      extension: ['json'],
      success: (res) => {
        const file = res && res.tempFiles && res.tempFiles[0];
        if (!file || !file.path) return;
        wx.showLoading({ title: '正在读取文件...' });
        try {
          const raw = wx.getFileSystemManager().readFileSync(file.path, 'utf8');
          const cleaned = String(raw || '').replace(/^\uFEFF/, '').trim();
          const parsed = JSON.parse(cleaned);
          if (!parsed || typeof parsed !== 'object') {
            throw new Error('备份内容格式无效');
          }
          const recCount = Array.isArray(parsed.records) ? parsed.records.length : 0;
          const planCount = Array.isArray(parsed.plans) ? parsed.plans.length : 0;
          const todoCount = Array.isArray(parsed.todos) ? parsed.todos.length : 0;
          this._importedFileData = parsed;
          this.setData({
            importFileName: file.name || 'backup.json',
            importFileSummary: `${recCount} 条记录 / ${planCount} 项计划 / ${todoCount} 条待办`,
            importJsonText: ''
          });
          wx.hideLoading();
          wx.showToast({ title: '备份文件解析成功', icon: 'success' });
        } catch (err) {
          wx.hideLoading();
          this._importedFileData = null;
          this.setData({ importFileName: '', importFileSummary: '' });
          wx.showToast({ title: '文件读取或 JSON 解析失败，请确认文件完整', icon: 'none' });
        }
      },
      fail: (err) => {
        const msg = String((err && err.errMsg) || '');
        if (/cancel/i.test(msg)) return;
        wx.showToast({ title: '选择文件失败，可尝试剪贴板粘贴', icon: 'none' });
      }
    });
  },

  onClearImportFile() {
    this._importedFileData = null;
    this.setData({ importFileName: '', importFileSummary: '' });
  },

  onPasteImportJson() {
    if (typeof wx.getClipboardData !== 'function') return;
    wx.getClipboardData({
      success: (res) => {
        const text = String((res && res.data) || '').trim();
        if (!text) {
          return wx.showToast({ title: '剪贴板暂无内容', icon: 'none' });
        }
        this._importedFileData = null;
        this.setData({
          importJsonText: text,
          importFileName: '',
          importFileSummary: ''
        });
        wx.showToast({ title: '已读取剪贴板内容', icon: 'none' });
      }
    });
  },

  async submitImportBackup() {
    let parsed = this._importedFileData || null;
    if (!parsed) {
      const raw = String(this.data.importJsonText || '').replace(/^\uFEFF/, '').trim();
      if (!raw) {
        return wx.showToast({ title: '请先选择 .json 文件或粘贴备份内容', icon: 'none' });
      }
      try {
        parsed = JSON.parse(raw);
      } catch (e) {
        return wx.showToast({ title: 'JSON 格式不正确，请检查是否粘贴完整', icon: 'none' });
      }
    }
    if (!parsed || typeof parsed !== 'object') {
      return wx.showToast({ title: '备份格式无效，请重新选择或粘贴', icon: 'none' });
    }
    const recCount = Array.isArray(parsed.records) ? parsed.records.length : 0;
    const planCount = Array.isArray(parsed.plans) ? parsed.plans.length : 0;
    const todoCount = Array.isArray(parsed.todos) ? parsed.todos.length : 0;
    const isCloud = this.data.isCloudMode;
    const confirmed = await new Promise((resolve) => {
      wx.showModal({
        title: isCloud ? '合并导入备份到云端家庭？' : '确认覆盖还原备份？',
        content: isCloud
          ? `即将把 ${recCount} 条记录、${planCount} 项计划与 ${todoCount} 条待办安全合并到当前云端家庭（自动去重，不会删除现有云端数据），确定继续吗？`
          : `即将导入 ${recCount} 条成长记录、${planCount} 项计划与 ${todoCount} 条待办并覆盖当前本机数据，操作不可撤销，确定继续吗？`,
        confirmText: isCloud ? '开始合并导入' : '确认覆盖',
        confirmColor: isCloud ? '#F28C5A' : '#D64545',
        success: (res) => resolve(Boolean(res.confirm)),
        fail: () => resolve(false)
      });
    });
    if (!confirmed) return;

    wx.showLoading({ title: isCloud ? '正在云端合并导入...' : '正在恢复...', mask: true });
    try {
      const stat = isCloud
        ? await storage.importCloudBackup(parsed, {
            onProgress: ({ batchIndex, totalBatches }) => {
              if (totalBatches > 1) {
                wx.showLoading({
                  title: `合并导入 ${batchIndex}/${totalBatches}...`,
                  mask: true
                });
              }
            }
          })
        : storage.importLocalBackup(parsed);
      wx.hideLoading();
      this._importedFileData = null;
      this.setData({
        showImportModal: false,
        importJsonText: '',
        importFileName: '',
        importFileSummary: ''
      });
      const recAdded =
        stat && stat.recordsCount != null ? stat.recordsCount : (stat && stat.recordsInserted) || 0;
      const planAdded =
        stat && stat.plansCount != null ? stat.plansCount : (stat && stat.plansInserted) || 0;
      const todoAdded =
        stat && stat.todosCount != null ? stat.todosCount : (stat && stat.todosInserted) || 0;
      wx.showModal({
        title: isCloud ? '云端合并导入成功' : '备份恢复成功',
        content: isCloud
          ? `已新增合并 ${recAdded} 条记录、${planAdded} 项计划、${todoAdded} 条待办（已自动跳过重复项）。`
          : `已还原 ${recAdded} 条成长记录、${planAdded} 项疫苗/儿保计划、${todoAdded} 条家庭待办。`,
        showCancel: false
      });
      await this.loadFamily();
    } catch (err) {
      wx.hideLoading();
      wx.showModal({
        title: '导入未完成',
        content: (err && err.message) || '导入失败，请稍后重试',
        showCancel: false
      });
    }
  },

  resetDemoData() {
    wx.showModal({
      title: '恢复默认演示数据？',
      content: '仅影响本地演示模式的数据，将重置回初始样例状态。',
      success: (res) => {
        if (res.confirm) {
          storage.resetLocalDemo();
          wx.showToast({ title: '已恢复演示数据', icon: 'success' });
          this.loadFamily();
        }
      }
    });
  },

  noop() {}
});
