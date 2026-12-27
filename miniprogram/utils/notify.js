const config = require('../config');

const PHONE_NOTIFIED_STORAGE_KEY = 'mm_phone_notified_v1';
const MEDICINE_KEYWORD_RE =
  /吃药|喂药|服药|用药|退烧药|布洛芬|美林|对乙酰|泰诺林|豉翘|补液盐|蒙脱石|滴剂|雾化|抗生素|头孢|阿莫西林/;

function isMedicineRelatedText(text) {
  return MEDICINE_KEYWORD_RE.test(String(text || ''));
}

function getNotifiedKeys() {
  try {
    if (typeof wx !== 'undefined' && wx.getStorageSync) {
      const raw = wx.getStorageSync(PHONE_NOTIFIED_STORAGE_KEY);
      if (Array.isArray(raw)) return raw;
    }
  } catch (err) {}
  return [];
}

function markNotified(key) {
  const clean = String(key || '').trim();
  if (!clean) return [];
  const prev = getNotifiedKeys().filter((k) => k !== clean);
  const next = [clean, ...prev].slice(0, 50);
  try {
    if (typeof wx !== 'undefined' && wx.setStorageSync) {
      wx.setStorageSync(PHONE_NOTIFIED_STORAGE_KEY, next);
    }
  } catch (err) {}
  return next;
}

function buildMedicineCalendarPayload(options) {
  const opts = options || {};
  const nowSec = Math.floor((opts.nowMs || Date.now()) / 1000);
  const rawRemindSec = Math.floor((Number(opts.remindAt) || 0) / 1000);
  const startTime = Math.max(nowSec + 60, rawRemindSec || nowSec + 60);
  const endTime = startTime + 15 * 60;

  const babyPrefix = opts.babyName ? `${opts.babyName} · ` : '';
  const medTitle = opts.title || (opts.medicine ? `吃药提醒：${opts.medicine}` : '宝宝吃药提醒');
  const title = medTitle.startsWith(babyPrefix) || !babyPrefix ? medTitle : `${babyPrefix}${medTitle}`;

  const descParts = [];
  if (opts.medicine) descParts.push(`药品：${opts.medicine}`);
  if (opts.dosage) descParts.push(`剂量：${opts.dosage}`);
  if (opts.note) descParts.push(`备注：${opts.note}`);
  if (descParts.length === 0) descParts.push('请按医嘱核对药品名称、剂量与用药间隔。');

  const offsetMin = Math.max(0, Number(opts.alarmOffsetMin) || 0);
  return {
    title,
    startTime,
    endTime,
    description: descParts.join('\n'),
    alarm: true,
    alarmOffset: offsetMin * 60,
    scene: 'medicine'
  };
}

function buildPlanCalendarPayload(options) {
  const opts = options || {};
  const nowMs = opts.nowMs || Date.now();
  const parts = String(opts.dueDate || '').split('-').map(Number);
  let targetMs = nowMs + 3600000;
  if (parts.length === 3 && !parts.some(isNaN)) {
    // 默认提醒时间为计划日当天上午 9:00
    targetMs = new Date(parts[0], parts[1] - 1, parts[2], 9, 0, 0).getTime();
  }
  const nowSec = Math.floor(nowMs / 1000);
  // 若计划日 9:00 已过（当天上午后或已逾期），顺延至 1 小时后提醒，避免 1 分钟内突兀弹窗
  const targetSec = Math.floor(targetMs / 1000);
  const startTime = targetSec > nowSec + 120 ? targetSec : nowSec + 3600;
  const endTime = startTime + 30 * 60;
  const babyPrefix = opts.babyName ? `${opts.babyName} · ` : '';
  const icon = opts.category === '体检' ? '🩺' : '💉';
  const title = `${babyPrefix}${icon} ${opts.title || '疫苗/儿保提醒'}`;
  const descParts = [];
  if (opts.dueDate) descParts.push(`计划日期：${opts.dueDate}`);
  if (opts.note) descParts.push(`备注：${opts.note}`);
  descParts.push('请记得提前在社区医院/公众号预约，并携带预防接种证或母子健康手册。');

  // 默认提前 1 天（1440 分钟）提醒，若已不足 1 天则到点提醒
  const advanceDays = opts.advanceDays != null ? Number(opts.advanceDays) : 1;
  const maxOffsetSec = Math.max(0, startTime - nowSec - 60);
  const alarmOffset = Math.min(Math.max(0, advanceDays * 86400), maxOffsetSec);

  return {
    title,
    startTime,
    endTime,
    description: descParts.join('\n'),
    alarm: true,
    alarmOffset,
    scene: 'plan'
  };
}

function getCalendarPermissionTip(scene) {
  if (scene === 'plan') {
    return '开启“添加到日历”权限后，疫苗接种或儿保体检前手机会自动在锁屏/通知栏弹出提醒。';
  }
  return '开启“添加到日历”权限后，吃药时间一到手机就会自动在锁屏/通知栏弹出提醒。';
}

function schedulePhoneNotification(payload, options) {
  const opts = options || {};
  const scene = opts.scene || (payload && payload.scene) || 'medicine';
  return new Promise((resolve) => {
    if (typeof wx === 'undefined' || typeof wx.addPhoneCalendar !== 'function') {
      return resolve({
        ok: false,
        unsupported: true,
        message: '当前环境不支持写入手机系统日历通知，请在手机微信中使用'
      });
    }

    wx.addPhoneCalendar({
      title: payload.title,
      startTime: payload.startTime,
      endTime: payload.endTime,
      description: payload.description || '',
      alarm: payload.alarm !== false,
      alarmOffset: typeof payload.alarmOffset === 'number' ? payload.alarmOffset : 0,
      success: () => {
        resolve({ ok: true, mode: 'calendar' });
      },
      fail: (err) => {
        const msg = (err && err.errMsg) || '';
        if (/cancel/i.test(msg)) {
          return resolve({ ok: false, cancelled: true, message: '' });
        }
        if (/auth deny|authorize/i.test(msg)) {
          if (typeof wx.showModal === 'function') {
            wx.showModal({
              title: '需要开启日历权限',
              content: getCalendarPermissionTip(scene),
              confirmText: '去开启',
              success: (res) => {
                if (res.confirm && typeof wx.openSetting === 'function') {
                  wx.openSetting();
                }
              }
            });
          }
          return resolve({ ok: false, denied: true, message: '未授权手机日历权限' });
        }
        if (/not supported|not support|devtools/i.test(msg)) {
          return resolve({
            ok: false,
            unsupported: true,
            message: '电脑模拟器暂不支持系统通知弹窗，请在微信真机测试'
          });
        }
        resolve({ ok: false, message: '添加手机日历提醒失败，请稍后重试' });
      }
    });
  });
}

function requestOptionalSubscribeNotice() {
  const tmplId = config.MEDICINE_SUBSCRIBE_TMPL_ID;
  if (!tmplId || typeof wx === 'undefined' || typeof wx.requestSubscribeMessage !== 'function') {
    return Promise.resolve({ skipped: true });
  }
  return new Promise((resolve) => {
    wx.requestSubscribeMessage({
      tmplIds: [tmplId],
      success: (res) => resolve({ ok: true, res }),
      fail: () => resolve({ ok: false })
    });
  });
}

module.exports = {
  isMedicineRelatedText,
  getNotifiedKeys,
  markNotified,
  buildMedicineCalendarPayload,
  buildPlanCalendarPayload,
  getCalendarPermissionTip,
  schedulePhoneNotification,
  requestOptionalSubscribeNotice
};
