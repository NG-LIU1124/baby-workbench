const config = require('../../config');
const storage = require('../../services/storage');
const { calcBabyAge, formatDate } = require('../../utils/date');
const { computeStandardPlanRecalcUpdates } = require('../../utils/schedule');
const {
  computeMemberRecordStats,
  formatMemberDisplayName,
  formatTotalRecordsDisplay
} = require('../../utils/analytics');
const { buildAllergySummary, formatAllergyDetailItems } = require('../../utils/diet');
const { buildHandoverSummary } = require('../../utils/handover');
const { normalizeInviteCode, isValidInviteCodeFormat } = require('../../utils/inviteCode');

const app = getApp();
const HOME_LAYOUT_STORAGE_KEY = 'mm_home_layout_v1';
const BLOOD_TYPES = ['未知', 'A型', 'B型', 'AB型', 'O型'];
const RECORD_FETCH_LIMIT = 2000;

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

function isCloudFileId(url) {
  return String(url || '').trim().startsWith('cloud://');
}

function hasAnyOpenModal(d) {
  return Boolean(
    d &&
      (d.showBabyModal ||
        d.showJoinModal ||
        d.showImportModal ||
        d.showRoleModal ||
        d.showHandoverModal ||
        d.showAllergyModal)
  );
}

Page({
  data: {
    elderMode: false,
    isCloudMode: false,
    loading: true,
    hasFamily: false,
    isOfflineSnapshot: false,
    isCreator: false,
    todayStr: '',
    roles: config.ROLES,
    bloodTypes: BLOOD_TYPES,
    baby: getEmptyBaby(),
    avatarDisplayUrl: '',
    babyFormAvatarUrl: '',
    ageText: '',
    daysAliveText: '',
    birthdayText: '',
    birthBodyText: '未填写',
    inviteCode: '',
    currentRole: '妈妈',
    currentNickname: '',
    currentIdentityText: '妈妈',
    members: [],
    totalRecordsCount: 0,
    totalRecordsText: '0',
    isRecordsStatsTruncated: false,
    allergySummaryText: '',
    allergyCount: 0,
    allergyItems: [],
    showAllergyModal: false,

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

    showRoleModal: false,
    roleSaving: false,
    roleForm: {
      role: '妈妈',
      nickname: ''
    },

    showHandoverModal: false,
    handoverText: '',

    showJoinModal: false,
    joinForm: { inviteCode: '', role: '爸爸' },

    showImportModal: false,
    importJsonText: '',
    importFileName: '',
    importFileSummary: ''
  },

  onShow() {
    const elder = app.getElderMode ? app.getElderMode() : false;
    const isCloud = storage.isCloudMode();
    if (app.attachTabBarAutoHide) {
      app.attachTabBarAutoHide(this, (d) => hasAnyOpenModal(d));
    }
    if (app.syncTabBar) {
      app.syncTabBar(this, {
        selected: 4,
        elderMode: elder,
        hidden: hasAnyOpenModal(this.data)
      });
    }
    this.setData({ elderMode: elder, isCloudMode: isCloud, todayStr: formatDate(Date.now()) });
    this.loadFamily({ force: false });

    // 若从首页收到新家庭邀请卡片并确认切换，自动弹出加入家庭弹窗并回填邀请码
    if (isCloud && app && app.globalData && app.globalData.autoOpenJoinModal && app.globalData.pendingInviteCode) {
      app.globalData.autoOpenJoinModal = false;
      this.openJoinModal();
    }
  },

  onShareAppMessage() {
    if (!this.data.isCloudMode || !this.data.hasFamily) {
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
    this._serverRecordStats = null;
    this._babyFormSnapshot = '';
    this._roleFormSnapshot = '';
    this._joinFormSnapshot = '';
    this._handoverInitialText = '';
    this._hasRenderedFamily = false;
    this._lastCloudLoadAt = 0;
    this._resolvedAvatarSource = '';
    this._avatarResolveSeq = (this._avatarResolveSeq || 0) + 1;
    if (app && app.globalData) {
      app.globalData.family = null;
      app.globalData.member = null;
      app.globalData.members = [];
    }
    this.setData({
      isCloudMode: Boolean(isCloud),
      loading: false,
      hasFamily: false,
      isOfflineSnapshot: false,
      isCreator: false,
      baby: getEmptyBaby(),
      avatarDisplayUrl: '',
      babyFormAvatarUrl: '',
      ageText: '',
      daysAliveText: '',
      birthdayText: '',
      birthBodyText: '未填写',
      inviteCode: '',
      currentRole: '妈妈',
      currentNickname: '',
      currentIdentityText: '妈妈',
      members: [],
      totalRecordsCount: 0,
      totalRecordsText: '0',
      isRecordsStatsTruncated: false,
      allergySummaryText: '',
      allergyCount: 0,
      allergyItems: [],
      showBabyModal: false,
      showRoleModal: false,
      showHandoverModal: false,
      showAllergyModal: false
    });
  },

  syncAvatarDisplay(rawAvatar) {
    const raw = String(rawAvatar || '').trim();
    if (!raw) {
      this._avatarResolveSeq = (this._avatarResolveSeq || 0) + 1;
      this._resolvedAvatarSource = '';
      if (this.data.avatarDisplayUrl) {
        this.setData({ avatarDisplayUrl: '' });
      }
      return;
    }
    if (!isCloudFileId(raw)) {
      this._avatarResolveSeq = (this._avatarResolveSeq || 0) + 1;
      this._resolvedAvatarSource = raw;
      if (this.data.avatarDisplayUrl !== raw) {
        this.setData({ avatarDisplayUrl: raw });
      }
      return;
    }
    // 同一云头像已解析成功时复用，避免刷新闪烁
    if (raw === this._resolvedAvatarSource && this.data.avatarDisplayUrl) {
      return;
    }
    // 切换家庭或新头像先清空旧图，避免显示上一个家庭的残影或直接渲染 cloud:// 导致非上传成员裂图
    this._resolvedAvatarSource = '';
    if (this.data.avatarDisplayUrl) {
      this.setData({ avatarDisplayUrl: '' });
    }
    const seq = (this._avatarResolveSeq || 0) + 1;
    this._avatarResolveSeq = seq;
    if (!storage.resolveSingleFileUrl) return;
    storage
      .resolveSingleFileUrl(raw)
      .then((url) => {
        if (seq !== this._avatarResolveSeq) return;
        const resolved = String(url || '').trim();
        if (resolved && !isCloudFileId(resolved)) {
          this._resolvedAvatarSource = raw;
          this.setData({ avatarDisplayUrl: resolved });
        }
      })
      .catch(() => {});
  },

  onAvatarImageError() {
    this._resolvedAvatarSource = '';
    if (this.data.avatarDisplayUrl) {
      this.setData({ avatarDisplayUrl: '' });
    }
  },

  onModalAvatarImageError() {
    if (this.data.babyFormAvatarUrl) {
      this.setData({ babyFormAvatarUrl: '' });
    }
  },

  applyFamilyData(ctx, records, plans, todos, meta) {
    const opts = meta && typeof meta === 'object' ? meta : {};
    const isCloud = Boolean(opts.isCloud);
    this._family = ctx.family;
    this._records = Array.isArray(records) ? records : [];
    this._plans = Array.isArray(plans) ? plans : [];
    this._todos = Array.isArray(todos) ? todos : [];

    if (app && app.globalData) {
      app.globalData.family = ctx.family;
      app.globalData.member = ctx.member;
      app.globalData.members = ctx.members || [];
    }

    const baby = ctx.family.baby || getEmptyBaby();
    const ageInfo = calcBabyAge(baby.birthDate);
    const bdayMeta = calcBirthdayMeta(baby.birthDate);
    const currentRole = (ctx.member && ctx.member.role) || '妈妈';
    const currentNickname = String((ctx.member && ctx.member.nickname) || '').trim();
    const currentIdentityText = formatMemberDisplayName(currentRole, currentNickname);
    const selfId = ctx.member && ctx.member._id;
    const creatorOpenId = (ctx.family && ctx.family.createdBy) || '';

    const effectiveServerStats = opts.serverStats !== undefined ? opts.serverStats : null;
    if (opts.serverStats !== undefined) {
      this._serverRecordStats = opts.serverStats;
    }

    const members = computeMemberRecordStats(ctx.members || [], this._records, {
      selfId,
      currentRole,
      creatorOpenId,
      isCloudMode: isCloud,
      serverStats: effectiveServerStats
    });
    const isCreator = Boolean(isCloud && members.some((m) => m.isMe && m.isCreator));
    const totalDisplay = formatTotalRecordsDisplay(this._records.length, {
      isCloudMode: isCloud,
      serverStats: effectiveServerStats,
      recordsLimit: RECORD_FETCH_LIMIT
    });

    const bodyParts = [];
    if (baby.birthWeightKg) bodyParts.push(`${baby.birthWeightKg}kg`);
    if (baby.birthHeightCm) bodyParts.push(`${baby.birthHeightCm}cm`);
    const birthBodyText = bodyParts.length > 0 ? bodyParts.join(' / ') : '未填写';
    const allergySum = buildAllergySummary(this._records, baby.allergies, Date.now());
    const allergyItems = formatAllergyDetailItems(allergySum);

    this.syncAvatarDisplay(baby.avatar);

    this.setData({
      isCloudMode: isCloud,
      loading: false,
      hasFamily: true,
      isOfflineSnapshot: opts.isSWRPreview ? false : Boolean(opts.isOfflineSnapshot),
      isCreator,
      baby,
      ageText: ageInfo.text,
      daysAliveText: bdayMeta.daysAlive > 0 ? `来到世界第 ${bdayMeta.daysAlive} 天` : '',
      birthdayText: bdayMeta.birthdayText,
      birthBodyText,
      inviteCode: isCloud ? ctx.family.inviteCode || '' : '',
      currentRole,
      currentNickname,
      currentIdentityText,
      members,
      totalRecordsCount: totalDisplay.count,
      totalRecordsText: totalDisplay.text,
      isRecordsStatsTruncated: totalDisplay.isTruncated,
      allergySummaryText: allergySum.summaryNamesText || '',
      allergyCount: allergySum.totalCount,
      allergyItems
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
    this.loadFamily({ force: true }).finally(() => {
      wx.stopPullDownRefresh();
    });
  },

  async loadFamily(options) {
    const force = !options || options.force !== false;
    const isCloud = storage.isCloudMode();

    // 1. 首屏 SWR 秒开：优先用本地快照渲染（无快照时保持轻量骨架屏，不闪现写死的样例名）
    if (!this._hasRenderedFamily && storage.getHomeSnapshot) {
      const snap = storage.getHomeSnapshot();
      if (snap && snap.ctx && snap.ctx.family) {
        this._hasRenderedFamily = true;
        this.applyFamilyData(snap.ctx, snap.records, snap.plans, snap.todos, {
          isCloud,
          isOfflineSnapshot: false,
          isSWRPreview: true
        });
      }
    }

    // 2. 30 秒内切回家庭页且无跨页写入时，复用当前内存数据跳过重复拉取
    const lastMut = storage.getLastMutationTime ? storage.getLastMutationTime() : 0;
    const hasExternalMutation = lastMut > (this._lastSyncedMutationAt || 0);
    if (
      !force &&
      this._hasRenderedFamily &&
      !hasExternalMutation &&
      !this.data.isOfflineSnapshot &&
      this._lastCloudLoadAt &&
      Date.now() - this._lastCloudLoadAt < 30000
    ) {
      return;
    }

    const seq = (this._loadSeq || 0) + 1;
    this._loadSeq = seq;

    try {
      const [ctx, records, plans, todos, serverStats] = await Promise.all([
        storage.bootstrap(),
        storage.listRecords().catch(() => []),
        storage.listPlans().catch(() => []),
        storage.listTodos().catch(() => []),
        isCloud && storage.getFamilyRecordStats
          ? storage.getFamilyRecordStats().catch(() => null)
          : Promise.resolve(null)
      ]);
      if (seq !== this._loadSeq) return;

      if (!ctx || !ctx.family) {
        this.resetFamilyState(isCloud);
        return;
      }

      const fromOffline = Boolean(isCloud && storage.isOfflineSnapshot && storage.isOfflineSnapshot());
      this._hasRenderedFamily = true;
      this._lastSyncedMutationAt = storage.getLastMutationTime ? storage.getLastMutationTime() : Date.now();
      if (!fromOffline) {
        this._lastCloudLoadAt = Date.now();
      }
      this.applyFamilyData(ctx, records, plans, todos, {
        isCloud,
        isOfflineSnapshot: fromOffline,
        serverStats: fromOffline ? null : serverStats
      });
    } catch (err) {
      if (seq !== this._loadSeq) return;
      if (!this._hasRenderedFamily) {
        this.setData({ loading: false, isCloudMode: isCloud });
      }
      wx.showToast({ title: (err && err.message) || '加载失败', icon: 'none' });
    }
  },

  copyInviteCode() {
    if (!this.data.isCloudMode) {
      wx.showToast({ title: '本机体验模式暂不支持邀请码共享', icon: 'none' });
      return;
    }
    if (!this.data.inviteCode) return;
    wx.setClipboardData({
      data: this.data.inviteCode,
      success: () => {
        wx.showToast({ title: '已复制邀请码，发给家人即可加入', icon: 'none' });
      },
      fail: () => {
        wx.showToast({ title: '复制失败，请稍后重试', icon: 'none' });
      }
    });
  },

  onMedicalCardTap() {
    const no = this.data.baby && this.data.baby.medicalCardNo;
    if (!no) {
      this.openBabyEdit();
      return;
    }
    this.copyMedicalCardNo();
  },

  copyMedicalCardNo() {
    const no = this.data.baby && this.data.baby.medicalCardNo;
    if (!no) return;
    wx.setClipboardData({
      data: no,
      success: () => {
        wx.showToast({ title: '已复制医保/接种证号', icon: 'none' });
      },
      fail: () => {
        wx.showToast({ title: '复制失败，请稍后重试', icon: 'none' });
      }
    });
  },

  openAllergyModal() {
    if (!this.data.allergyItems || this.data.allergyItems.length === 0) return;
    this.setData({ showAllergyModal: true });
  },

  closeAllergyModal() {
    this.setData({ showAllergyModal: false });
  },

  onJumpAllergyRecord(e) {
    const source = (e.currentTarget && e.currentTarget.dataset && e.currentTarget.dataset.source) || 'diet';
    const name = (e.currentTarget && e.currentTarget.dataset && e.currentTarget.dataset.name) || '';
    this.setData({ showAllergyModal: false });
    const params = [`category=${encodeURIComponent(source)}`];
    if (name) {
      params.push(`keyword=${encodeURIComponent(name)}`);
    }
    wx.navigateTo({
      url: `/pages/history/history?${params.join('&')}`
    });
  },

  onEditAllergyFromModal() {
    this.setData({ showAllergyModal: false });
    this.openBabyEdit();
  },

  confirmDiscardIfDirty(isDirty, opts, onDiscard) {
    if (!isDirty) {
      onDiscard();
      return;
    }
    const cfg = opts && typeof opts === 'object' ? opts : {};
    wx.showModal({
      title: cfg.title || '放弃未保存的修改？',
      content: cfg.content || '当前表单尚有未保存的修改，关闭后已填内容将会丢失。',
      confirmText: cfg.confirmText || '放弃修改',
      confirmColor: '#D64545',
      cancelText: cfg.cancelText || '继续编辑',
      success: (res) => {
        if (res.confirm) {
          onDiscard();
        }
      }
    });
  },

  chooseAvatarImage(onUploaded, onSuccess) {
    const handlePicked = async (path) => {
      if (!path) return;
      let loadingShown = false;
      try {
        wx.showLoading({ title: '保存头像中...', mask: true });
        loadingShown = true;
        const saved = await storage.uploadImage(path, 'baby_avatars');
        if (saved && typeof onUploaded === 'function') {
          await onUploaded(saved);
        }
        if (loadingShown) {
          wx.hideLoading();
          loadingShown = false;
        }
        if (saved && typeof onSuccess === 'function') {
          onSuccess(saved);
        }
      } catch (err) {
        if (loadingShown) {
          wx.hideLoading();
          loadingShown = false;
        }
        wx.showToast({ title: (err && err.message) || '头像保存失败', icon: 'none' });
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

  async clearBabyAvatarDirectly() {
    let loadingShown = false;
    try {
      wx.showLoading({ title: '恢复默认头像...', mask: true });
      loadingShown = true;
      const nextBaby = { ...this.data.baby, avatar: '' };
      await storage.updateBaby(nextBaby);
      this.syncAvatarDisplay('');
      await this.loadFamily({ force: true });
      if (loadingShown) {
        wx.hideLoading();
        loadingShown = false;
      }
      wx.showToast({ title: '已恢复默认头像', icon: 'success' });
    } catch (err) {
      if (loadingShown) {
        wx.hideLoading();
        loadingShown = false;
      }
      wx.showToast({ title: (err && err.message) || '操作失败', icon: 'none' });
    }
  },

  onQuickChangeAvatar() {
    const startPick = () => {
      this.chooseAvatarImage(
        async (savedUrl) => {
          const nextBaby = { ...this.data.baby, avatar: savedUrl };
          await storage.updateBaby(nextBaby);
          await this.loadFamily({ force: true });
        },
        () => {
          wx.showToast({ title: '宝宝头像已更新', icon: 'success' });
        }
      );
    };

    const hasAvatar = Boolean((this.data.baby && this.data.baby.avatar) || this.data.avatarDisplayUrl);
    if (!hasAvatar) {
      startPick();
      return;
    }
    wx.showActionSheet({
      itemList: ['更换宝宝头像', '恢复默认头像'],
      success: (res) => {
        if (res.tapIndex === 0) {
          startPick();
        } else if (res.tapIndex === 1) {
          this.clearBabyAvatarDirectly();
        }
      }
    });
  },

  onModalChangeAvatar() {
    this.chooseAvatarImage(async (savedUrl) => {
      let displayUrl = isCloudFileId(savedUrl) ? '' : savedUrl;
      if (isCloudFileId(savedUrl) && storage.resolveSingleFileUrl) {
        try {
          const resolved = await storage.resolveSingleFileUrl(savedUrl);
          if (resolved && !isCloudFileId(resolved)) {
            displayUrl = resolved;
          }
        } catch (e) {}
      }
      this.setData({
        'babyForm.avatar': savedUrl,
        babyFormAvatarUrl: displayUrl
      });
    });
  },

  onModalClearAvatar() {
    this._modalAvatarResolveSeq = (this._modalAvatarResolveSeq || 0) + 1;
    this.setData({
      'babyForm.avatar': '',
      babyFormAvatarUrl: ''
    });
    wx.showToast({ title: '已恢复默认头像（保存后生效）', icon: 'none' });
  },

  goHomeOnboarding() {
    wx.switchTab({ url: '/pages/home/home' });
  },

  onRegenerateInviteCode() {
    if (!this.data.isCloudMode) return;
    if (!this.data.isCreator) {
      wx.showToast({ title: '仅家庭创建者可重置邀请码', icon: 'none' });
      return;
    }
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
    const { id, role, name } = e.currentTarget.dataset;
    if (!id || !this.data.isCloudMode) return;
    if (!this.data.isCreator) {
      wx.showToast({ title: '仅家庭创建者可移出成员', icon: 'none' });
      return;
    }
    const label = name || role || '家人';
    wx.showModal({
      title: `移出成员「${label}」？`,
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
          await this.loadFamily({ force: true });
        } catch (err) {
          wx.hideLoading();
          wx.showToast({ title: (err && err.message) || '移出失败', icon: 'none' });
        }
      }
    });
  },

  onLeaveFamily() {
    if (!this.data.isCloudMode) return;
    const isLastMember = (this.data.members || []).length <= 1;
    wx.showModal({
      title: isLastMember ? '⚠️ 您是当前家庭唯一成员' : '退出当前家庭？',
      content: isLastMember
        ? '退出后家庭将暂无其他成员管理；若未提前导出备份或记下邀请码，云端历史成长记录可能无法再找回。强烈建议先导出备份或复制邀请码后再退出。'
        : '退出后本机将不再同步该家庭的记录，稍后可重新创建家庭或输入邀请码加入其他家庭。',
      confirmText: isLastMember ? '仍要退出' : '确认退出',
      cancelText: isLastMember ? '先去备份' : '取消',
      confirmColor: '#E55B5B',
      success: async (res) => {
        if (!res.confirm) return;
        wx.showLoading({ title: '正在退出...' });
        try {
          await storage.leaveFamily();
          wx.hideLoading();
          this.resetFamilyState(true);
          wx.showToast({ title: '已退出当前家庭', icon: 'none' });
          await this.loadFamily({ force: true });
        } catch (err) {
          wx.hideLoading();
          wx.showToast({ title: (err && err.message) || '退出失败', icon: 'none' });
        }
      }
    });
  },

  openRoleModal() {
    const initialRoleForm = {
      role: this.data.currentRole || '妈妈',
      nickname: this.data.currentNickname || ''
    };
    this._roleFormSnapshot = JSON.stringify(initialRoleForm);
    this.setData({
      showRoleModal: true,
      roleSaving: false,
      roleForm: initialRoleForm
    });
  },

  closeRoleModal() {
    if (this._roleUpdating) return;
    const dirty = Boolean(
      this._roleFormSnapshot && JSON.stringify(this.data.roleForm) !== this._roleFormSnapshot
    );
    this.confirmDiscardIfDirty(
      dirty,
      {
        title: '放弃未保存的身份修改？',
        content: '关闭后本次选择的身份或备注称呼不会生效。'
      },
      () => {
        this._roleFormSnapshot = '';
        this.setData({ showRoleModal: false });
      }
    );
  },

  onRoleModalPick(e) {
    const role = e.currentTarget.dataset.role;
    if (!role) return;
    this.setData({ 'roleForm.role': role });
  },

  onRoleNicknameInput(e) {
    this.setData({ 'roleForm.nickname': e.detail.value });
  },

  async submitMyRole() {
    if (this._roleUpdating) return;
    const nextRole = (this.data.roleForm && this.data.roleForm.role) || this.data.currentRole || '妈妈';
    const nextNickname = String((this.data.roleForm && this.data.roleForm.nickname) || '').trim().slice(0, 16);
    const prevRole = this.data.currentRole;
    const prevNickname = this.data.currentNickname || '';
    if (nextRole === prevRole && nextNickname === prevNickname) {
      this.setData({ showRoleModal: false });
      return;
    }

    this._roleUpdating = true;
    this.setData({ roleSaving: true });
    wx.showLoading({ title: '更新身份...' });
    try {
      await storage.updateMemberRole(nextRole, nextNickname);
      wx.hideLoading();
      this._roleFormSnapshot = '';
      this.setData({ showRoleModal: false });
      const displayName = formatMemberDisplayName(nextRole, nextNickname);
      wx.showToast({ title: `已更新为${displayName}`, icon: 'success' });
      await this.loadFamily({ force: true });
      if (nextRole !== prevRole && ['奶奶', '爷爷', '外婆', '外公'].includes(nextRole) && !this.data.elderMode) {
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
      wx.showToast({ title: (err && err.message) || '切换失败', icon: 'none' });
    } finally {
      this._roleUpdating = false;
      this.setData({ roleSaving: false });
    }
  },

  openBabyEdit() {
    const b = this.data.baby || {};
    const rawAvatar = String(b.avatar || '').trim();
    const immediateAvatarUrl = !rawAvatar
      ? ''
      : isCloudFileId(rawAvatar)
        ? this.data.avatarDisplayUrl || ''
        : rawAvatar;

    const initialBabyForm = {
      name: b.name || '',
      gender: b.gender || 'boy',
      birthDate: b.birthDate || '',
      allergies: b.allergies || '',
      avatar: rawAvatar,
      bloodType: b.bloodType || '未知',
      birthWeightKg: b.birthWeightKg || '',
      birthHeightCm: b.birthHeightCm || '',
      medicalCardNo: b.medicalCardNo || ''
    };
    this._babyFormSnapshot = JSON.stringify(initialBabyForm);

    this.setData({
      showBabyModal: true,
      babyFormAvatarUrl: immediateAvatarUrl,
      babyForm: initialBabyForm
    });

    if (isCloudFileId(rawAvatar) && !immediateAvatarUrl && storage.resolveSingleFileUrl) {
      const mSeq = (this._modalAvatarResolveSeq || 0) + 1;
      this._modalAvatarResolveSeq = mSeq;
      storage
        .resolveSingleFileUrl(rawAvatar)
        .then((url) => {
          if (mSeq !== this._modalAvatarResolveSeq || !this.data.showBabyModal) return;
          if (url && !isCloudFileId(url) && this.data.babyForm.avatar === rawAvatar) {
            this.setData({ babyFormAvatarUrl: url });
          }
        })
        .catch(() => {});
    }
  },

  closeBabyEdit() {
    const dirty = Boolean(
      this._babyFormSnapshot && JSON.stringify(this.data.babyForm) !== this._babyFormSnapshot
    );
    this.confirmDiscardIfDirty(
      dirty,
      {
        title: '放弃未保存的修改？',
        content: '宝宝资料尚有未保存的修改，关闭后已填内容将会丢失。'
      },
      () => {
        this._babyFormSnapshot = '';
        this.setData({ showBabyModal: false });
      }
    );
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
    const newBirthDate = String(f.birthDate || '').trim();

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
      this._babyFormSnapshot = '';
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
                await this.loadFamily({ force: true });
              } catch (err) {
                wx.hideLoading();
                wx.showToast({ title: '部分计划重算失败', icon: 'none' });
              }
            }
          });
        }
      }

      await this.loadFamily({ force: true });
    } catch (err) {
      wx.hideLoading();
      wx.showToast({ title: (err && err.message) || '保存失败', icon: 'none' });
    }
  },

  openJoinModal() {
    if (!this.data.isCloudMode) {
      wx.showModal({
        title: '本机体验模式暂不支持加入家庭',
        content: '当前处于本机体验模式，数据仅保存在本机。开启云端同步后，即可输入家庭邀请码与家人实时共享宝宝记录。',
        showCancel: false
      });
      return;
    }
    const pendingCode =
      app && app.globalData && app.globalData.pendingInviteCode
        ? normalizeInviteCode(app.globalData.pendingInviteCode)
        : '';
    if (pendingCode && app && app.globalData) {
      app.globalData.pendingInviteCode = '';
    }
    const initialJoinForm = { inviteCode: pendingCode, role: this.data.currentRole || '爸爸' };
    this._joinFormSnapshot = JSON.stringify(initialJoinForm);
    this.setData({
      showJoinModal: true,
      joinForm: initialJoinForm
    });
  },

  closeJoinModal() {
    const dirty = Boolean(
      this._joinFormSnapshot && JSON.stringify(this.data.joinForm) !== this._joinFormSnapshot
    );
    this.confirmDiscardIfDirty(
      dirty,
      {
        title: '放弃加入家庭？',
        content: '关闭后已输入的邀请码内容将被清空。',
        confirmText: '确定关闭',
        cancelText: '继续填写'
      },
      () => {
        this._joinFormSnapshot = '';
        this.setData({ showJoinModal: false });
      }
    );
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
      if (app && app.globalData) {
        app.globalData.pendingInviteCode = '';
        app.globalData.autoOpenJoinModal = false;
      }
      this._resolvedAvatarSource = '';
      this._hasRenderedFamily = false;
      this._joinFormSnapshot = '';
      wx.hideLoading();
      this.setData({ showJoinModal: false, avatarDisplayUrl: '' });
      wx.showToast({ title: '已加入新家庭', icon: 'success' });
      await this.loadFamily({ force: true });
    } catch (err) {
      wx.hideLoading();
      wx.showToast({ title: (err && err.message) || '加入失败', icon: 'none' });
    }
  },

  generateHandoverText() {
    return buildHandoverSummary({
      baby: this.data.baby || {},
      ageText: this.data.ageText || '',
      allergySummaryText: this.data.allergySummaryText || '',
      records: this._records || [],
      plans: this._plans || [],
      todos: this._todos || [],
      activeSleep: this._family && this._family.activeSleep,
      nowTs: Date.now()
    });
  },

  copyHandoverSummary() {
    const text = this.generateHandoverText();
    this._handoverInitialText = text;
    this.setData({
      showHandoverModal: true,
      handoverText: text
    });
  },

  closeHandoverModal() {
    const dirty = Boolean(
      this._handoverInitialText !== undefined &&
        this._handoverInitialText !== '' &&
        this.data.handoverText !== this._handoverInitialText
    );
    this.confirmDiscardIfDirty(
      dirty,
      {
        title: '放弃已编辑的交接卡？',
        content: '关闭后您在交接卡中手动修改的文字将不会保留。',
        confirmText: '确定关闭',
        cancelText: '继续编辑'
      },
      () => {
        this._handoverInitialText = '';
        this.setData({ showHandoverModal: false });
      }
    );
  },

  onHandoverInput(e) {
    this.setData({ handoverText: e.detail.value });
  },

  resetHandoverText() {
    const text = this.generateHandoverText();
    this._handoverInitialText = text;
    this.setData({ handoverText: text });
    wx.showToast({ title: '已按最新记录重新生成', icon: 'none' });
  },

  confirmCopyHandover() {
    const text = String(this.data.handoverText || '').trim();
    if (!text) {
      wx.showToast({ title: '交接卡内容为空', icon: 'none' });
      return;
    }
    wx.setClipboardData({
      data: text,
      success: () => {
        this._handoverInitialText = '';
        this.setData({ showHandoverModal: false });
        wx.showToast({ title: '已复制带娃交接卡，可直接发微信', icon: 'none' });
      },
      fail: () => {
        wx.showToast({ title: '复制失败，请稍后重试', icon: 'none' });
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
              content: '全家成长记录备份已复制到手机剪贴板，可粘贴到微信收藏或备忘录保存；换机时可点「导入恢复」还原。',
              showCancel: false
            });
          },
          fail: () => {
            wx.showToast({ title: '复制到剪贴板失败，请重试或选择发送文件', icon: 'none' });
          }
        });
      };

      // 优先写成本地备份文件并通过微信转发到文件传输助手（突破大记录剪贴板截断限制）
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
            itemList: ['发送备份文件到微信（推荐，不限大小）', '复制备份文本到剪贴板'],
            success: (res) => {
              if (res.tapIndex === 0) {
                wx.shareFileMessage({
                  filePath,
                  fileName,
                  fail: (err) => {
                    const msg = String((err && err.errMsg) || '');
                    if (/cancel/i.test(msg)) {
                      wx.showToast({ title: '已取消发送', icon: 'none' });
                      return;
                    }
                    copyFallback();
                  }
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
      wx.showToast({ title: (err && err.message) || '导出失败', icon: 'none' });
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
    const dirty = Boolean(this._importedFileData || String(this.data.importJsonText || '').trim());
    this.confirmDiscardIfDirty(
      dirty,
      {
        title: '放弃当前导入内容？',
        content: '关闭后已选择的备份文件或粘贴的文本将被清空。',
        confirmText: '确定关闭',
        cancelText: '继续导入'
      },
      () => {
        this._importedFileData = null;
        this.setData({
          showImportModal: false,
          importJsonText: '',
          importFileName: '',
          importFileSummary: ''
        });
      }
    );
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
          wx.showToast({ title: '备份文件读取失败或格式损坏，请确认文件完整', icon: 'none' });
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
      },
      fail: () => {
        wx.showToast({ title: '读取剪贴板失败', icon: 'none' });
      }
    });
  },

  async submitImportBackup() {
    let parsed = this._importedFileData || null;
    if (!parsed) {
      const raw = String(this.data.importJsonText || '').replace(/^\uFEFF/, '').trim();
      if (!raw) {
        return wx.showToast({ title: '请先选择备份文件或粘贴备份文本', icon: 'none' });
      }
      try {
        parsed = JSON.parse(raw);
      } catch (e) {
        return wx.showToast({ title: '备份文本格式不正确，请检查是否复制完整', icon: 'none' });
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
      await this.loadFamily({ force: true });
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
          this.loadFamily({ force: true });
        }
      }
    });
  },

  noop() {}
});
