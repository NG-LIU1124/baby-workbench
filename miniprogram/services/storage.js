const config = require('../config');
const { formatDate } = require('../utils/date');
const { generatePlansForBaby } = require('../utils/schedule');

const LOCAL_STORE_KEY = 'mm_workbench_local_db_v5';
const CLOUD_SNAPSHOT_KEY = 'mm_cloud_offline_snapshot_v1';
const SUPP_PRESETS_KEY = 'mm_supplement_presets_v1';
const CUSTOM_MED_PRESETS_KEY = 'mm_custom_medicine_presets_v1';
const MED_PRESETS_KEY = 'mm_medicine_presets_v2';
const MED_DELETED_KEY = 'mm_medicine_deleted_v1';
const SSS_CLOUD_BASE_KEY = 'mm_sss_cloud_base_v1';
const ENGLISH_GOAL_KEY = 'mm_english_daily_goal_v1';
const MASTERY_KEY = 'mm_learning_mastery_v1';
const MILESTONE_KEY = 'mm_milestone_achieved_v1';
const _tempUrlCache = {};
let _usingOfflineSnapshot = false;
let _lastFamilyId = '';
let _lastMutationAt = 0;
const READ_ONLY_CLOUD_ACTIONS = new Set([
  'bootstrap',
  'getHomeWorkbench',
  'getActiveSleep',
  'listRecords',
  'listPlans',
  'listTodos',
  'getWeather'
]);

function markMutation() {
  _lastMutationAt = Date.now();
}

function getLastMutationTime() {
  return _lastMutationAt;
}

function readCloudSnapshot() {
  try {
    if (typeof wx !== 'undefined' && wx.getStorageSync) {
      const raw = wx.getStorageSync(CLOUD_SNAPSHOT_KEY);
      if (raw && typeof raw === 'object') return raw;
    }
  } catch (e) {}
  return {};
}

function writeCloudSnapshotPatch(patch) {
  try {
    if (typeof wx !== 'undefined' && wx.setStorageSync) {
      const prev = readCloudSnapshot();
      wx.setStorageSync(CLOUD_SNAPSHOT_KEY, {
        ...prev,
        ...(patch || {}),
        cachedAt: Date.now()
      });
    }
  } catch (e) {}
}

function getHomeSnapshot() {
  if (!isCloudMode()) {
    const db = readLocalDb();
    if (!db || !db.family) return null;
    return {
      ctx: { family: db.family, member: db.member, members: db.members || [] },
      records: Array.isArray(db.records) ? db.records.slice() : [],
      plans: Array.isArray(db.plans) ? db.plans.slice() : [],
      todos: Array.isArray(db.todos) ? db.todos.slice() : [],
      cachedAt: Date.now()
    };
  }
  const snap = readCloudSnapshot();
  if (!snap || !snap.ctx || !snap.ctx.family) return null;
  const records = Array.isArray(snap.homeRecords)
    ? snap.homeRecords
    : Array.isArray(snap.records)
      ? snap.records
      : [];
  return {
    ctx: snap.ctx,
    records,
    plans: Array.isArray(snap.plans) ? snap.plans : [],
    todos: Array.isArray(snap.todos) ? snap.todos : [],
    cachedAt: Number(snap.cachedAt) || 0
  };
}

function patchHomeSnapshotRecord(op, itemOrId) {
  if (!isCloudMode()) return;
  const snap = readCloudSnapshot();
  if (!snap || !snap.ctx || !snap.ctx.family) return;
  const patchList = (arr) => {
    if (!Array.isArray(arr)) return arr;
    if (op === 'add' && itemOrId && itemOrId._id) {
      return [itemOrId, ...arr.filter((r) => r && r._id !== itemOrId._id)];
    }
    if (op === 'delete' && itemOrId) {
      return arr.filter((r) => r && r._id !== itemOrId);
    }
    return arr;
  };
  const nextPatch = {};
  if (Array.isArray(snap.homeRecords)) {
    nextPatch.homeRecords = patchList(snap.homeRecords);
  }
  if (Array.isArray(snap.records)) {
    nextPatch.records = patchList(snap.records);
  }
  if (Object.keys(nextPatch).length > 0) {
    writeCloudSnapshotPatch(nextPatch);
  }
}

function patchSnapshotActiveSleep(activeSleep) {
  if (!isCloudMode()) return;
  const snap = readCloudSnapshot();
  if (!snap || !snap.ctx || !snap.ctx.family) return;
  writeCloudSnapshotPatch({
    ctx: {
      ...snap.ctx,
      family: {
        ...snap.ctx.family,
        activeSleep: activeSleep || null
      }
    }
  });
}

function isOfflineSnapshot() {
  return Boolean(_usingOfflineSnapshot);
}

function getOfflineSnapshotTime() {
  const snap = readCloudSnapshot();
  return Number(snap && snap.cachedAt) || 0;
}

function hydrateFamilyPrefsFromRemote(family) {
  if (!family || typeof family !== 'object') return;
  if (family._id) _lastFamilyId = String(family._id);
  const prefs = family.prefs;
  if (!prefs || typeof prefs !== 'object') return;
  try {
    if (typeof wx !== 'undefined' && wx.setStorageSync) {
      if (Array.isArray(prefs.supplementPresets)) {
        wx.setStorageSync(SUPP_PRESETS_KEY, prefs.supplementPresets);
      }
      if (Array.isArray(prefs.medicinePresets)) {
        wx.setStorageSync(MED_PRESETS_KEY, prefs.medicinePresets);
      }
      if (Number(prefs.englishDailyGoalMin) >= 5) {
        wx.setStorageSync(ENGLISH_GOAL_KEY, Number(prefs.englishDailyGoalMin));
      }
      if (prefs.learningMastery && typeof prefs.learningMastery === 'object') {
        wx.setStorageSync(MASTERY_KEY, prefs.learningMastery);
        if (prefs.learningMastery.early_ed && typeof prefs.learningMastery.early_ed === 'object') {
          wx.setStorageSync(MILESTONE_KEY, Object.keys(prefs.learningMastery.early_ed));
        }
      }
      if (typeof prefs.sssCloudBaseId === 'string' && prefs.sssCloudBaseId.startsWith('cloud://')) {
        wx.setStorageSync(SSS_CLOUD_BASE_KEY, prefs.sssCloudBaseId);
      }
    }
  } catch (e) {}
}

function syncFamilyPrefsAsync(patch) {
  if (!isCloudMode() || !patch || typeof patch !== 'object') return;
  callCloud('setFamilyPrefs', { prefs: patch }).catch(() => {});
}

function extractCloudBaseFromFileId(raw) {
  const s = String(raw || '').trim();
  if (!s.startsWith('cloud://')) return '';
  // 兼容任意云存储子目录（保留实际大小写），支持直接填目录前缀或单首音频 File ID
  const lastSlash = s.lastIndexOf('/');
  if (lastSlash > 'cloud://'.length) {
    const tail = s.slice(lastSlash + 1);
    if (/\.[a-z0-9]{2,5}$/i.test(tail)) {
      return s.slice(0, lastSlash);
    }
    return s.replace(/\/+$/, '');
  }
  return `${s}/audio`;
}

function getSssCloudBaseId() {
  const fromConfig = extractCloudBaseFromFileId(config.SSS_CLOUD_BASE_ID || '');
  if (fromConfig) return fromConfig;
  try {
    if (typeof wx !== 'undefined' && wx.getStorageSync) {
      const saved = wx.getStorageSync(SSS_CLOUD_BASE_KEY);
      const clean = extractCloudBaseFromFileId(saved);
      if (clean) return clean;
    }
  } catch (e) {}
  return '';
}

function saveSssCloudBaseId(rawFileIdOrBase) {
  const base = extractCloudBaseFromFileId(rawFileIdOrBase);
  if (!base) return '';
  try {
    if (typeof wx !== 'undefined' && wx.setStorageSync) {
      wx.setStorageSync(SSS_CLOUD_BASE_KEY, base);
    }
  } catch (e) {}
  syncFamilyPrefsAsync({ sssCloudBaseId: base });
  return base;
}

function clearSssCloudBaseId() {
  try {
    if (typeof wx !== 'undefined' && wx.removeStorageSync) {
      wx.removeStorageSync(SSS_CLOUD_BASE_KEY);
    }
  } catch (e) {}
  syncFamilyPrefsAsync({ sssCloudBaseId: '' });
}

async function resolveTempFileUrls(urls) {
  const input = Array.isArray(urls) ? urls : [];
  if (input.length === 0) return [];
  const now = Date.now();
  const needResolve = [];
  input.forEach((raw) => {
    const s = String(raw || '').trim();
    if (s.startsWith('cloud://') && !(_tempUrlCache[s] && _tempUrlCache[s].exp > now)) {
      if (!needResolve.includes(s)) needResolve.push(s);
    }
  });

  if (needResolve.length > 0) {
    let resolvedViaCloud = false;
    if (isCloudMode()) {
      try {
        for (let i = 0; i < needResolve.length; i += 30) {
          const chunk = needResolve.slice(i, i + 30);
          const list = await callCloud('getTempFileUrls', { fileList: chunk });
          (Array.isArray(list) ? list : []).forEach((it) => {
            if (it && it.fileID && it.tempFileURL) {
              _tempUrlCache[it.fileID] = { url: it.tempFileURL, exp: Date.now() + 90 * 60000 };
            }
          });
        }
        resolvedViaCloud = true;
      } catch (e) {}
    }
    if (!resolvedViaCloud && typeof wx !== 'undefined' && wx.cloud && typeof wx.cloud.getTempFileURL === 'function') {
      try {
        const res = await wx.cloud.getTempFileURL({ fileList: needResolve.slice(0, 50) });
        ((res && res.fileList) || []).forEach((it) => {
          if (it && it.fileID && it.tempFileURL) {
            _tempUrlCache[it.fileID] = { url: it.tempFileURL, exp: Date.now() + 90 * 60000 };
          }
        });
      } catch (e) {}
    }
  }

  return input.map((raw) => {
    const s = String(raw || '').trim();
    if (!s) return '';
    if (s.startsWith('cloud://') && _tempUrlCache[s] && _tempUrlCache[s].url) {
      return _tempUrlCache[s].url;
    }
    return s;
  });
}

async function resolveSingleFileUrl(rawUrl) {
  const s = String(rawUrl || '').trim();
  if (!s || !s.startsWith('cloud://')) return s;
  const list = await resolveTempFileUrls([s]);
  return list[0] || s;
}

async function resolveCloudAudioUrl(src) {
  const s = String(src || '').trim();
  if (!s) return '';
  if (!s.startsWith('cloud://')) return s;
  if (_tempUrlCache[s] && _tempUrlCache[s].exp > Date.now()) {
    return _tempUrlCache[s].url;
  }

  // 优先走云函数服务端换取临时链接，避免其他家庭成员（如爸爸/奶奶）因云存储权限触发 Storage_exceed_authority
  if (isCloudMode()) {
    try {
      const list = await callCloud('getTempFileUrls', { fileList: [s] });
      const first = Array.isArray(list) ? list[0] : null;
      if (first && first.tempFileURL) {
        _tempUrlCache[s] = { url: first.tempFileURL, exp: Date.now() + 90 * 60000 };
        return first.tempFileURL;
      }
      if (first && first.errMsg && !/ok/i.test(first.errMsg)) {
        throw new Error(first.errMsg);
      }
    } catch (cloudErr) {
      const msg = String((cloudErr && cloudErr.message) || '');
      // 仅当云函数尚未更新（未知操作 getTempFileUrls）时回退前端直连
      if (!/未知操作/.test(msg)) {
        throw cloudErr;
      }
    }
  }

  if (typeof wx !== 'undefined' && wx.cloud && typeof wx.cloud.getTempFileURL === 'function') {
    try {
      const res = await wx.cloud.getTempFileURL({ fileList: [s] });
      const first = res && Array.isArray(res.fileList) ? res.fileList[0] : null;
      if (first && first.tempFileURL) {
        _tempUrlCache[s] = { url: first.tempFileURL, exp: Date.now() + 90 * 60000 };
        return first.tempFileURL;
      }
      throw new Error((first && first.errMsg) || '未在云存储找到该音频文件');
    } catch (err) {
      const msg = String((err && (err.errMsg || err.message)) || '');
      if (/exceed_authority|permission|auth/i.test(msg)) {
        throw new Error('无云存储读取权限：请上传部署 familyApi 云函数，或将云存储音频目录设为“所有用户可读”');
      }
      throw err;
    }
  }
  return s;
}

function isCloudMode() {
  return Boolean(
    config.CLOUD_ENV_ID &&
      typeof wx !== 'undefined' &&
      wx.cloud &&
      typeof wx.cloud.callFunction === 'function'
  );
}

function initCloud() {
  if (isCloudMode()) {
    wx.cloud.init({
      env: config.CLOUD_ENV_ID,
      traceUser: true
    });
  }
}

function makeSampleData() {
  const now = Date.now();
  const d = new Date(now);
  // 让演示宝宝固定约为 1岁6个月大
  const birth = new Date(d.getFullYear(), d.getMonth() - 18, Math.min(d.getDate(), 28));
  const birthDate = formatDate(birth.getTime());

  const monthsAgoTs = (m) => {
    const dt = new Date(d.getFullYear(), d.getMonth() - m, Math.min(d.getDate(), 28), 10, 0, 0);
    return dt.getTime();
  };

  const todayAt = (hour, min) => {
    const dt = new Date(d.getFullYear(), d.getMonth(), d.getDate(), hour, min, 0);
    return Math.min(dt.getTime(), now - 60000);
  };

  const familyId = 'local_demo_family';
  const records = [
    {
      _id: 'rec_diet_1',
      familyId,
      type: 'diet',
      recordTime: todayAt(8, 15),
      creatorRole: '妈妈',
      payload: {
        mealType: '早餐',
        dishName: '蒸鸡蛋羹、蒸南瓜、小米粥',
        food: '菜名：蒸鸡蛋羹、蒸南瓜、小米粥 · 蛋：鸡蛋(全部(100%)) · 菜：南瓜(全部(100%)) · 主食：小米(全部(100%)) · 蓝莓5颗',
        extraFood: '蓝莓5颗',
        appetite: '全部(100%)',
        foodGroups: {
          egg: { food: '鸡蛋', amount: '全部(100%)' },
          veg: { food: '南瓜', amount: '全部(100%)' },
          staple: { food: '小米', amount: '全部(100%)' }
        },
        isNewFood: false,
        allergyNote: ''
      }
    },
    {
      _id: 'rec_diet_2',
      familyId,
      type: 'diet',
      recordTime: todayAt(12, 10),
      creatorRole: '奶奶',
      payload: {
        mealType: '午餐',
        dishName: '番茄牛肉碎面条、清炒西兰花',
        food: '菜名：番茄牛肉碎面条、清炒西兰花 · 肉禽：牛肉(全部(100%)) · 菜：番茄、西兰花(1/4) · 主食：面条(3/4)',
        extraFood: '',
        appetite: '3/4',
        foodGroups: {
          meat: { food: '牛肉', amount: '全部(100%)' },
          veg: { food: '番茄、西兰花', amount: '1/4' },
          staple: { food: '面条', amount: '3/4' }
        },
        isNewFood: false,
        allergyNote: ''
      }
    },
    {
      _id: 'rec_diet_3',
      familyId,
      type: 'diet',
      recordTime: now - 36 * 3600000,
      creatorRole: '爸爸',
      payload: {
        mealType: '下午加餐',
        food: '芒果酸奶泥（首次少量尝试）',
        appetite: '少量',
        isNewFood: true,
        allergyNote: '嘴角轻微泛红，已观察无扩散，暂缓3天再试'
      }
    },
    {
      _id: 'rec_health_1',
      familyId,
      type: 'health',
      recordTime: now - 8 * 3600000,
      creatorRole: '爸爸',
      payload: {
        temperature: 38.2,
        symptoms: ['发烧', '流涕'],
        medicine: '',
        dosage: '',
        note: '精神尚可，物理降温+多喝温水'
      }
    },
    {
      _id: 'rec_health_2',
      familyId,
      type: 'health',
      recordTime: now - 4.5 * 3600000,
      creatorRole: '妈妈',
      payload: {
        temperature: 38.7,
        symptoms: ['发烧', '流涕', '食欲差'],
        medicine: '布洛芬(美林)',
        dosage: '4ml',
        note: '服药后约40分钟开始出汗'
      }
    },
    {
      _id: 'rec_health_3',
      familyId,
      type: 'health',
      recordTime: now - 1.2 * 3600000,
      creatorRole: '妈妈',
      payload: {
        temperature: 37.4,
        symptoms: ['流涕'],
        medicine: '',
        dosage: '',
        note: '体温已明显回落，喝了120ml温水'
      }
    },
    {
      _id: 'rec_growth_1',
      familyId,
      type: 'growth',
      recordTime: monthsAgoTs(6),
      creatorRole: '妈妈',
      payload: { heightCm: 75.5, weightKg: 9.5, headCm: 46.0, note: '12月龄儿保体检' }
    },
    {
      _id: 'rec_growth_2',
      familyId,
      type: 'growth',
      recordTime: monthsAgoTs(3),
      creatorRole: '爸爸',
      payload: { heightCm: 79.2, weightKg: 10.3, headCm: 47.0, note: '15月龄记录' }
    },
    {
      _id: 'rec_growth_3',
      familyId,
      type: 'growth',
      recordTime: monthsAgoTs(0),
      creatorRole: '妈妈',
      payload: { heightCm: 82.6, weightKg: 11.1, headCm: 47.8, note: '18月龄居家测量' }
    },
    {
      _id: 'rec_sleep_1',
      familyId,
      type: 'sleep',
      recordTime: todayAt(13, 0),
      creatorRole: '奶奶',
      payload: {
        sleepType: '下午觉',
        startTime: todayAt(13, 0),
        endTime: todayAt(14, 45),
        durationMin: 105,
        quality: '安稳',
        note: '睡前喝了一小杯温水，入睡很快'
      }
    },
    {
      _id: 'rec_sleep_2',
      familyId,
      type: 'sleep',
      recordTime: now - 14 * 3600000,
      creatorRole: '妈妈',
      payload: {
        sleepType: '夜觉',
        startTime: now - 14 * 3600000,
        endTime: now - 4 * 3600000,
        durationMin: 600,
        quality: '安稳',
        note: '夜间醒过1次拍拍又睡着'
      }
    },
    {
      _id: 'rec_poop_1',
      familyId,
      type: 'poop',
      recordTime: todayAt(9, 20),
      creatorRole: '爸爸',
      payload: {
        consistency: '成形软便',
        color: '黄褐色',
        amount: '中',
        note: '自己坐小马桶拉完的'
      }
    },
    {
      _id: 'rec_supp_1',
      familyId,
      type: 'supplement',
      recordTime: todayAt(8, 30),
      creatorRole: '妈妈',
      payload: {
        name: '维生素AD',
        dosage: '1粒'
      }
    },
    {
      _id: 'rec_early_1',
      familyId,
      type: 'early_ed',
      recordTime: todayAt(10, 15),
      creatorRole: '妈妈',
      payload: {
        domain: '精细运动',
        title: '纸杯叠高高与大木珠穿线',
        durationMin: 15,
        reaction: '超喜欢',
        note: '自己叠了4个纸杯不倒，超开心'
      }
    },
    {
      _id: 'rec_early_2',
      familyId,
      type: 'early_ed',
      recordTime: now - 26 * 3600000,
      creatorRole: '爸爸',
      payload: {
        domain: '语言',
        title: '指认绘本动物并学叫声',
        durationMin: 15,
        reaction: '超喜欢',
        note: '会指着小鸭子叫嘎嘎'
      }
    },
    {
      _id: 'rec_eng_1',
      familyId,
      type: 'english',
      recordTime: todayAt(9, 45),
      creatorRole: '妈妈',
      payload: {
        mode: '磨耳朵音频',
        resource: '英文启蒙儿歌',
        durationMin: 15,
        spokenWords: 'apple, bus, star',
        note: '跟着小星星节奏晃身体'
      }
    },
    {
      _id: 'rec_eng_2',
      familyId,
      type: 'english',
      recordTime: now - 22 * 3600000,
      creatorRole: '爸爸',
      payload: {
        mode: '英文绘本',
        resource: 'Brown Bear 棕熊绘本',
        durationMin: 10,
        spokenWords: 'bear, duck',
        note: '睡前共读两遍'
      }
    },
    {
      _id: 'rec_outdoor_1',
      familyId,
      type: 'outdoor',
      recordTime: todayAt(10, 30),
      creatorRole: '妈妈',
      payload: {
        place: '小区公园',
        activity: '滑滑梯、玩沙子、追泡泡',
        durationMin: 60,
        weather: '☀️ 晴天',
        note: '阳光很好，大运动量足'
      }
    },
    {
      _id: 'rec_outdoor_2',
      familyId,
      type: 'outdoor',
      recordTime: now - 20 * 3600000,
      creatorRole: '爸爸',
      payload: {
        place: '户外草坪',
        activity: '骑平衡车、踢皮球',
        durationMin: 90,
        weather: '⛅ 多云',
        note: '玩到满头汗很开心'
      }
    },
    {
      _id: 'rec_bath_1',
      familyId,
      type: 'bath',
      recordTime: now - 24 * 3600000,
      creatorRole: '妈妈',
      payload: {
        items: ['洗澡', '保湿', '刷牙'],
        didBath: true,
        lotion: true,
        waterTemp: '38℃',
        note: '洗完擦了保湿霜，刷牙很配合'
      }
    },
    {
      _id: 'rec_bath_2',
      familyId,
      type: 'bath',
      recordTime: now - 3 * 86400000,
      creatorRole: '爸爸',
      payload: {
        items: ['洗脸', '洗手', '剪指甲'],
        didBath: false,
        lotion: false,
        waterTemp: '',
        note: '晚饭后洗手洗脸，顺便修剪了手指甲'
      }
    },
    {
      _id: 'rec_milk_1',
      familyId,
      type: 'milk',
      recordTime: now - 3.5 * 3600000,
      creatorRole: '妈妈',
      payload: {
        milkType: '母乳',
        side: '双边',
        amountMl: 0,
        note: '早起亲喂双边，吃得很饱'
      }
    },
    {
      _id: 'rec_milk_2',
      familyId,
      type: 'milk',
      recordTime: now - 14 * 3600000,
      creatorRole: '妈妈',
      payload: {
        milkType: '母乳',
        side: '单边',
        amountMl: 0,
        note: '睡前安抚亲喂'
      }
    },
    {
      _id: 'rec_reading_1',
      familyId,
      type: 'reading',
      recordTime: now - 5 * 3600000,
      creatorRole: '爸爸',
      payload: {
        bookTitle: '小熊宝宝',
        count: 1,
        note: '指认绘本里的小熊刷牙画面'
      }
    },
    {
      _id: 'rec_fruit_1',
      familyId,
      type: 'fruit',
      recordTime: now - 2.5 * 3600000,
      creatorRole: '奶奶',
      payload: {
        fruitName: '蓝莓',
        amount: '6颗',
        reaction: '超爱吃',
        note: '午觉后加餐，自己用手抓着吃'
      }
    },
    {
      _id: 'rec_water_1',
      familyId,
      type: 'water',
      recordTime: now - 1.5 * 3600000,
      creatorRole: '妈妈',
      payload: {
        waterType: '温开水',
        amountMl: 120,
        note: '户外回来少量多次补充水分'
      }
    },
    {
      _id: 'rec_visit_1',
      familyId,
      type: 'visit',
      recordTime: now - 9 * 86400000,
      creatorRole: '妈妈',
      payload: {
        hospital: '市妇幼保健院',
        department: '儿内科',
        diagnosis: '轻度急性上呼吸道感染，精神尚可',
        note: '生理海盐水洗鼻，多喝温水，注意观察体温'
      }
    }
  ];

  const plans = generatePlansForBaby(birthDate, now).map((p) => ({
    ...p,
    familyId
  }));
  // 额外放一条5天后的贴近提醒，方便首次打开就能看到首页提醒条
  const soonDate = formatDate(now + 5 * 86400000);
  plans.unshift({
    _id: 'plan_demo_soon',
    familyId,
    category: '体检',
    title: '社区医院18月龄儿保复查',
    targetMonth: 18,
    dueDate: soonDate,
    status: 'pending',
    doneDate: '',
    note: '记得带上母子健康手册和疫苗接种本',
    creatorRole: '妈妈',
    createdAt: now - 86400000
  });

  const todos = [
    {
      _id: 'todo_1',
      familyId,
      category: 'shopping',
      title: '拉拉裤 XL 码（只剩半包了）',
      dueDate: formatDate(now),
      urgent: true,
      done: false,
      doneByRole: '',
      note: '晚上用得多，尽量选透气的',
      creatorRole: '妈妈',
      createdAt: now - 3600000
    },
    {
      _id: 'todo_2',
      familyId,
      category: 'shopping',
      title: '维生素D3 滴剂（还剩约5天量）',
      dueDate: '',
      urgent: false,
      done: false,
      doneByRole: '',
      note: '',
      creatorRole: '奶奶',
      createdAt: now - 7200000
    },
    {
      _id: 'todo_3',
      familyId,
      category: 'memo',
      title: '下周去社区医院体检别忘带疫苗本',
      dueDate: formatDate(now + 7 * 86400000),
      urgent: true,
      done: false,
      doneByRole: '',
      note: '早上空腹去更好',
      creatorRole: '爸爸',
      createdAt: now - 10800000
    },
    {
      _id: 'todo_4',
      familyId,
      category: 'shopping',
      title: '买新鲜蓝莓和牛肉馅',
      urgent: false,
      done: true,
      doneByRole: '奶奶',
      note: '',
      creatorRole: '妈妈',
      createdAt: now - 86400000
    }
  ];

  return {
    family: {
      _id: familyId,
      inviteCode: 'M8K4-X7P2-Q9R5',
      baby: {
        name: '小团子',
        gender: 'boy',
        birthDate,
        allergies: '芒果（嘴角轻微泛红观察中）'
      }
    },
    member: {
      _id: 'member_1',
      familyId,
      role: '妈妈',
      joinedAt: now - 30 * 86400000
    },
    members: [
      { _id: 'member_1', familyId, role: '妈妈', joinedAt: now - 30 * 86400000 },
      { _id: 'member_2', familyId, role: '爸爸', joinedAt: now - 29 * 86400000 },
      { _id: 'member_3', familyId, role: '奶奶', joinedAt: now - 20 * 86400000 }
    ],
    records,
    plans,
    todos
  };
}

function migrateSampleRecords(db) {
  if (!db || !db.family || db.family._id !== 'local_demo_family' || !Array.isArray(db.records)) {
    return false;
  }
  const patches = {
    rec_diet_1: {
      food: '肉：蒸鸡蛋羹(光盘) · 菜：蒸南瓜(光盘) · 主食：小米粥(光盘) · 蓝莓5颗',
      extraFood: '蓝莓5颗',
      foodGroups: {
        meat: { food: '蒸鸡蛋羹', amount: '光盘' },
        veg: { food: '蒸南瓜', amount: '光盘' },
        staple: { food: '小米粥', amount: '光盘' }
      }
    },
    rec_diet_2: {
      food: '肉：牛肉碎(光盘) · 菜：番茄、清炒西兰花(少量) · 主食：碎面条(大半)',
      extraFood: '',
      foodGroups: {
        meat: { food: '牛肉碎', amount: '光盘' },
        veg: { food: '番茄、清炒西兰花', amount: '少量' },
        staple: { food: '碎面条', amount: '大半' }
      }
    }
  };
  let changed = false;
  db.records.forEach((r) => {
    const patch = r && patches[r._id];
    if (patch && r.payload && !r.payload.foodGroups) {
      r.payload = { ...r.payload, ...patch };
      changed = true;
    }
    if (r && r._id === 'rec_sleep_1' && r.payload && r.payload.sleepType === '午睡') {
      r.payload = { ...r.payload, sleepType: '下午觉' };
      changed = true;
    }
  });
  if (!db.records.some((r) => r && r.type === 'bath')) {
    const now = Date.now();
    db.records.push(
      {
        _id: 'rec_bath_1',
        familyId: db.family._id,
        type: 'bath',
        recordTime: now - 24 * 3600000,
        creatorRole: '妈妈',
        payload: {
          items: ['洗澡', '保湿', '刷牙'],
          didBath: true,
          lotion: true,
          waterTemp: '38℃',
          note: '洗完擦了保湿霜，刷牙很配合'
        }
      },
      {
        _id: 'rec_bath_2',
        familyId: db.family._id,
        type: 'bath',
        recordTime: now - 3 * 86400000,
        creatorRole: '爸爸',
        payload: {
          items: ['洗脸', '洗手', '剪指甲'],
          didBath: false,
          lotion: false,
          waterTemp: '',
          note: '晚饭后洗手洗脸，顺便修剪了手指甲'
        }
      }
    );
    changed = true;
  } else {
    const b1 = db.records.find((r) => r && r._id === 'rec_bath_1');
    if (b1 && b1.payload && Array.isArray(b1.payload.items) && b1.payload.items.includes('洗头')) {
      b1.payload = {
        ...b1.payload,
        items: ['洗澡', '保湿', '刷牙'],
        didHair: false,
        lotion: true
      };
      changed = true;
    }
    const b2 = db.records.find((r) => r && r._id === 'rec_bath_2');
    if (b2 && b2.payload && Array.isArray(b2.payload.items) && !b2.payload.items.includes('剪指甲')) {
      b2.payload = {
        ...b2.payload,
        items: ['洗脸', '洗手', '剪指甲'],
        didBath: false,
        didHair: false,
        lotion: false,
        waterTemp: ''
      };
      changed = true;
    }
  }
  if (Array.isArray(db.todos)) {
    const todo1 = db.todos.find((t) => t && t._id === 'todo_1');
    if (todo1 && typeof todo1.dueDate === 'undefined') {
      todo1.dueDate = formatDate(Date.now());
      changed = true;
    }
  }
  const supp1 = db.records.find((r) => r && r._id === 'rec_supp_1');
  if (supp1 && supp1.payload && supp1.payload.name === '维生素D3') {
    supp1.payload = { ...supp1.payload, name: '维生素AD', dosage: '1粒' };
    changed = true;
  }
  const hasMilkDemo = db.records.some((r) => r && r.type === 'milk');
  if (!hasMilkDemo) {
    const now = Date.now();
    db.records.push(
      {
        _id: 'rec_milk_1',
        familyId: db.family._id,
        type: 'milk',
        recordTime: now - 3.5 * 3600000,
        creatorRole: '妈妈',
        payload: { milkType: '母乳', side: '双边', amountMl: 0, note: '早起亲喂双边，吃得很饱' }
      },
      {
        _id: 'rec_milk_2',
        familyId: db.family._id,
        type: 'milk',
        recordTime: now - 14 * 3600000,
        creatorRole: '妈妈',
        payload: { milkType: '母乳', side: '单边', amountMl: 0, note: '睡前安抚亲喂' }
      }
    );
    changed = true;
  } else {
    const m1 = db.records.find((r) => r && r._id === 'rec_milk_1');
    if (m1 && m1.payload && m1.payload.milkType === '配方奶' && !m1.payload.side) {
      m1.payload = { milkType: '母乳', side: '双边', amountMl: 0, note: '早起亲喂双边，吃得很饱' };
      changed = true;
    }
    const m2 = db.records.find((r) => r && r._id === 'rec_milk_2');
    if (m2 && m2.payload && m2.payload.milkType === '配方奶' && !m2.payload.side) {
      m2.payload = { milkType: '母乳', side: '单边', amountMl: 0, note: '睡前安抚亲喂' };
      changed = true;
    }
  }
  const r1 = db.records.find((r) => r && r._id === 'rec_reading_1');
  if (r1 && r1.payload && r1.payload.bookTitle === '《小熊宝宝》') {
    r1.payload = { ...r1.payload, bookTitle: '小熊宝宝' };
    changed = true;
  }
  if (!db.records.some((r) => r && r.type === 'reading')) {
    db.records.push({
      _id: 'rec_reading_1',
      familyId: db.family._id,
      type: 'reading',
      recordTime: Date.now() - 5 * 3600000,
      creatorRole: '爸爸',
      payload: { bookTitle: '小熊宝宝', count: 1, note: '指认绘本里的小熊刷牙画面' }
    });
    changed = true;
  }
  if (!db.records.some((r) => r && r.type === 'fruit')) {
    db.records.push({
      _id: 'rec_fruit_1',
      familyId: db.family._id,
      type: 'fruit',
      recordTime: Date.now() - 2.5 * 3600000,
      creatorRole: '奶奶',
      payload: { fruitName: '蓝莓', amount: '一份', note: '午觉后加餐，自己用手抓着吃' }
    });
    changed = true;
  }
  if (!db.records.some((r) => r && r.type === 'water')) {
    db.records.push({
      _id: 'rec_water_1',
      familyId: db.family._id,
      type: 'water',
      recordTime: Date.now() - 1.5 * 3600000,
      creatorRole: '妈妈',
      payload: { waterType: '温开水', amountMl: 120, note: '户外回来少量多次补充水分' }
    });
    changed = true;
  }
  if (!db.records.some((r) => r && r.type === 'visit')) {
    db.records.push({
      _id: 'rec_visit_1',
      familyId: db.family._id,
      type: 'visit',
      recordTime: Date.now() - 9 * 86400000,
      creatorRole: '妈妈',
      payload: {
        hospital: '市妇幼保健院',
        department: '儿内科',
        diagnosis: '轻度急性上呼吸道感染，精神尚可',
        note: '生理海盐水洗鼻，多喝温水，注意观察体温'
      }
    });
    changed = true;
  }
  return changed;
}

function readLocalDb() {
  let db = null;
  if (typeof wx !== 'undefined' && wx.getStorageSync) {
    db = wx.getStorageSync(LOCAL_STORE_KEY);
  }
  if (!db || !db.family) {
    db = makeSampleData();
    writeLocalDb(db);
  } else if (migrateSampleRecords(db)) {
    writeLocalDb(db);
  }
  return db;
}

function writeLocalDb(db) {
  markMutation();
  if (typeof wx !== 'undefined' && wx.setStorageSync) {
    wx.setStorageSync(LOCAL_STORE_KEY, db);
  }
}

async function callCloud(action, payload) {
  const res = await wx.cloud.callFunction({
    name: 'familyApi',
    data: { action, ...(payload || {}) }
  });
  const result = res && res.result;
  if (!result || !result.ok) {
    throw new Error((result && result.error) || '云同步失败，请稍后重试');
  }
  if (!READ_ONLY_CLOUD_ACTIONS.has(action)) {
    markMutation();
  }
  return result.data;
}

async function loadHomeWorkbench(options) {
  const opts = options && typeof options === 'object' ? options : {};
  const windowDays = Math.min(90, Math.max(7, Number(opts.windowDays) || 30));
  if (isCloudMode()) {
    try {
      const bundle = await callCloud('getHomeWorkbench', { windowDays });
      _usingOfflineSnapshot = false;
      const ctx = bundle && bundle.ctx ? bundle.ctx : { member: null, family: null, members: [] };
      const records = Array.isArray(bundle && bundle.records) ? bundle.records : [];
      const plans = Array.isArray(bundle && bundle.plans) ? bundle.plans : [];
      const todos = Array.isArray(bundle && bundle.todos) ? bundle.todos : [];
      if (ctx && ctx.family) {
        hydrateFamilyPrefsFromRemote(ctx.family);
        writeCloudSnapshotPatch({ ctx, homeRecords: records, plans, todos });
      }
      return { ctx, records, plans, todos, fromSnapshot: false };
    } catch (err) {
      const msg = String((err && err.message) || '');
      // 兼容尚未重新部署新版云函数时，自动回退旧接口
      if (/未知操作/.test(msg)) {
        const ctx = await bootstrap();
        if (!ctx || !ctx.family) {
          return {
            ctx: ctx || { member: null, family: null, members: [] },
            records: [],
            plans: [],
            todos: [],
            fromSnapshot: isOfflineSnapshot()
          };
        }
        const [records, plans, todos] = await Promise.all([
          listRecords(),
          listPlans(),
          listTodos()
        ]);
        writeCloudSnapshotPatch({ ctx, homeRecords: records, plans, todos });
        return { ctx, records, plans, todos, fromSnapshot: isOfflineSnapshot() };
      }
      const snap = getHomeSnapshot();
      if (snap && snap.ctx && snap.ctx.family) {
        _usingOfflineSnapshot = true;
        hydrateFamilyPrefsFromRemote(snap.ctx.family);
        return { ...snap, fromSnapshot: true };
      }
      throw err;
    }
  }
  _usingOfflineSnapshot = false;
  const db = readLocalDb();
  if (db.family && db.family._id) _lastFamilyId = String(db.family._id);
  return {
    ctx: { family: db.family, member: db.member, members: db.members || [] },
    records: (db.records || []).slice().sort((a, b) => (b.recordTime || 0) - (a.recordTime || 0)),
    plans: (db.plans || []).slice(),
    todos: (db.todos || []).slice(),
    fromSnapshot: false
  };
}

async function bootstrap() {
  if (isCloudMode()) {
    try {
      const ctx = await callCloud('bootstrap');
      _usingOfflineSnapshot = false;
      if (ctx && ctx.family) {
        hydrateFamilyPrefsFromRemote(ctx.family);
        writeCloudSnapshotPatch({ ctx });
      }
      return ctx;
    } catch (err) {
      const snap = readCloudSnapshot();
      if (snap && snap.ctx && snap.ctx.family) {
        _usingOfflineSnapshot = true;
        hydrateFamilyPrefsFromRemote(snap.ctx.family);
        return snap.ctx;
      }
      throw err;
    }
  }
  _usingOfflineSnapshot = false;
  const db = readLocalDb();
  if (db.family && db.family._id) _lastFamilyId = String(db.family._id);
  return {
    family: db.family,
    member: db.member,
    members: db.members
  };
}

async function createFamily({ baby, role }) {
  if (isCloudMode()) {
    const ctx = await callCloud('createFamily', { baby, role });
    if (ctx && ctx.family) {
      hydrateFamilyPrefsFromRemote(ctx.family);
      writeCloudSnapshotPatch({ ctx });
    }
    return ctx;
  }
  const db = readLocalDb();
  db.family.baby = { ...db.family.baby, ...(baby || {}) };
  db.member.role = role || db.member.role;
  const self = db.members.find((m) => m._id === db.member._id);
  if (self) self.role = db.member.role;
  writeLocalDb(db);
  return { family: db.family, member: db.member, members: db.members };
}

async function joinFamily({ inviteCode, role }) {
  if (isCloudMode()) {
    const ctx = await callCloud('joinFamily', { inviteCode, role });
    if (ctx && ctx.family) {
      hydrateFamilyPrefsFromRemote(ctx.family);
      writeCloudSnapshotPatch({ ctx, records: [], homeRecords: [], plans: [], todos: [] });
    }
    return ctx;
  }
  throw new Error('当前为本机体验模式，暂不支持通过邀请码加入云端家庭');
}

async function updateBaby(baby) {
  if (isCloudMode()) {
    const ctx = await callCloud('updateBaby', { baby });
    if (ctx && ctx.family) writeCloudSnapshotPatch({ ctx });
    return ctx;
  }
  const db = readLocalDb();
  db.family.baby = { ...db.family.baby, ...(baby || {}) };
  writeLocalDb(db);
  return { family: db.family, member: db.member, members: db.members };
}

async function updateMemberRole(role, nickname) {
  const hasNickname = nickname !== undefined;
  const cleanNickname = hasNickname ? String(nickname || '').trim().slice(0, 16) : undefined;
  if (isCloudMode()) {
    const payload = hasNickname ? { role, nickname: cleanNickname } : { role };
    const ctx = await callCloud('updateMemberRole', payload);
    if (ctx && ctx.family) writeCloudSnapshotPatch({ ctx });
    return ctx;
  }
  const db = readLocalDb();
  db.member.role = role;
  if (hasNickname) db.member.nickname = cleanNickname;
  const self = db.members.find((m) => m._id === db.member._id);
  if (self) {
    self.role = role;
    if (hasNickname) self.nickname = cleanNickname;
  }
  writeLocalDb(db);
  return { family: db.family, member: db.member, members: db.members };
}

async function removeMember(memberId) {
  if (!isCloudMode()) {
    throw new Error('仅云端同步模式支持移除成员');
  }
  const ctx = await callCloud('removeMember', { memberId });
  if (ctx && ctx.family) writeCloudSnapshotPatch({ ctx });
  return ctx;
}

async function leaveFamily() {
  if (!isCloudMode()) {
    throw new Error('仅云端同步模式支持退出家庭');
  }
  const res = await callCloud('leaveFamily');
  writeCloudSnapshotPatch({ ctx: null, records: [], homeRecords: [], plans: [], todos: [] });
  return res;
}

async function regenerateInviteCode() {
  if (!isCloudMode()) {
    throw new Error('仅云端同步模式支持重置邀请码');
  }
  const ctx = await callCloud('regenerateInviteCode');
  if (ctx && ctx.family) writeCloudSnapshotPatch({ ctx });
  return ctx;
}

async function setSickDismissedAt(ts) {
  const val = Number(ts) || 0;
  if (isCloudMode()) {
    try {
      const res = await callCloud('setSickDismissedAt', { sickDismissedAt: val });
      return { synced: true, sickDismissedAt: res != null ? res : val };
    } catch (err) {
      if (/未知操作/.test(String((err && err.message) || ''))) {
        return { synced: false, sickDismissedAt: val };
      }
      throw err;
    }
  }
  const db = readLocalDb();
  if (db.family) {
    db.family.sickDismissedAt = val;
    writeLocalDb(db);
  }
  return { synced: true, sickDismissedAt: val };
}

async function getActiveSleep() {
  if (isCloudMode()) {
    try {
      const res = await callCloud('getActiveSleep');
      _usingOfflineSnapshot = false;
      const hasRemoteField = Boolean(res && res.hasRemoteField);
      const activeSleep = hasRemoteField ? res.activeSleep : null;
      if (hasRemoteField) {
        patchSnapshotActiveSleep(activeSleep);
      }
      return {
        familyId: (res && res.familyId) || '',
        hasRemoteField,
        activeSleep,
        familyUpdatedAt: Number(res && res.familyUpdatedAt) || 0,
        serverTime: Number(res && res.serverTime) || Date.now(),
        fromSnapshot: false
      };
    } catch (err) {
      const msg = String((err && err.message) || '');
      if (/未知操作/.test(msg)) {
        const ctx = await bootstrap();
        const family = ctx && ctx.family;
        const hasRemoteField = Boolean(family && Object.prototype.hasOwnProperty.call(family, 'activeSleep'));
        return {
          familyId: (family && family._id) || '',
          hasRemoteField,
          activeSleep: hasRemoteField ? family.activeSleep : null,
          familyUpdatedAt: Number(family && family.updatedAt) || 0,
          serverTime: Date.now(),
          fromSnapshot: isOfflineSnapshot()
        };
      }
      throw err;
    }
  }
  const db = readLocalDb();
  const family = db && db.family;
  const hasRemoteField = Boolean(family && Object.prototype.hasOwnProperty.call(family, 'activeSleep'));
  return {
    familyId: (family && family._id) || '',
    hasRemoteField,
    activeSleep: hasRemoteField ? family.activeSleep : null,
    familyUpdatedAt: Number(family && family.updatedAt) || 0,
    serverTime: Date.now(),
    fromSnapshot: false
  };
}

async function setActiveSleep(activeSleep) {
  const normalized =
    activeSleep && Number(activeSleep.startTime) > 0
      ? {
          startTime: Number(activeSleep.startTime),
          creatorRole: String(activeSleep.creatorRole || '').trim() || '家人'
        }
      : null;
  if (isCloudMode()) {
    try {
      const res = await callCloud('setActiveSleep', { activeSleep: normalized });
      const finalVal = res !== undefined ? res : normalized;
      patchSnapshotActiveSleep(finalVal);
      return { synced: true, activeSleep: finalVal };
    } catch (err) {
      const msg = String((err && err.message) || '');
      if (/未知操作/.test(msg)) {
        patchSnapshotActiveSleep(normalized);
        return { synced: false, activeSleep: normalized };
      }
      throw err;
    }
  }
  const db = readLocalDb();
  if (db.family) {
    db.family.activeSleep = normalized;
    writeLocalDb(db);
  }
  return { synced: true, activeSleep: normalized };
}

async function getFamilyRecordStats() {
  if (isCloudMode()) {
    try {
      const res = await callCloud('getFamilyRecordStats');
      if (res && res.exact && Number.isFinite(Number(res.totalRecords))) {
        return res;
      }
      return null;
    } catch (err) {
      return null;
    }
  }
  const db = readLocalDb();
  const totalRecords = Array.isArray(db.records) ? db.records.length : 0;
  return {
    totalRecords,
    byOpenId: {},
    exact: true
  };
}

async function listRecords(type, options) {
  const opts = options && typeof options === 'object' ? options : {};
  if (isCloudMode()) {
    const reqLimit = Math.min(5000, Math.max(1, Number(opts.limit) || 2000));
    try {
      const list = await callCloud('listRecords', {
        type,
        limit: reqLimit,
        skip: opts.skip,
        afterTime: opts.afterTime,
        beforeTime: opts.beforeTime
      });
      _usingOfflineSnapshot = false;
      const rows = Array.isArray(list) ? list : [];
      // 兼容旧版未重新部署的云函数（单次返回被截断在 100/150/200 条时，补拉低频核心类型避免生长/过敏/就诊/启蒙丢失）
      if (!type && !opts.skip && (rows.length === 100 || rows.length === 150 || rows.length === 200)) {
        const supplementTypes = ['growth', 'visit', 'early_ed', 'reading', 'english', 'fruit', 'special'];
        try {
          const extraBatches = await Promise.all(
            supplementTypes.map((t) => callCloud('listRecords', { type: t, limit: 100 }).catch(() => []))
          );
          const byId = new Map();
          rows.forEach((r) => {
            if (r && r._id) byId.set(r._id, r);
          });
          extraBatches.forEach((batch) => {
            (Array.isArray(batch) ? batch : []).forEach((r) => {
              if (r && r._id && !byId.has(r._id)) byId.set(r._id, r);
            });
          });
          const merged = Array.from(byId.values()).sort((a, b) => (b.recordTime || 0) - (a.recordTime || 0));
          writeCloudSnapshotPatch({ records: merged });
          return merged;
        } catch (e) {
          writeCloudSnapshotPatch({ records: rows });
          return rows;
        }
      }
      if (!type && !opts.skip && opts.afterTime == null && opts.beforeTime == null) {
        writeCloudSnapshotPatch({ records: rows });
      }
      return rows;
    } catch (err) {
      const snap = readCloudSnapshot();
      if (snap && Array.isArray(snap.records)) {
        _usingOfflineSnapshot = true;
        let cached = snap.records.slice();
        if (type) cached = cached.filter((r) => r.type === type);
        if (opts.afterTime != null) cached = cached.filter((r) => (r.recordTime || 0) >= Number(opts.afterTime));
        if (opts.beforeTime != null) cached = cached.filter((r) => (r.recordTime || 0) <= Number(opts.beforeTime));
        return cached.sort((a, b) => (b.recordTime || 0) - (a.recordTime || 0));
      }
      throw err;
    }
  }
  const db = readLocalDb();
  let list = db.records.slice();
  if (type) {
    list = list.filter((r) => r.type === type);
  }
  if (opts.afterTime != null) {
    list = list.filter((r) => (r.recordTime || 0) >= Number(opts.afterTime));
  }
  if (opts.beforeTime != null) {
    list = list.filter((r) => (r.recordTime || 0) <= Number(opts.beforeTime));
  }
  list.sort((a, b) => b.recordTime - a.recordTime);
  const skip = Math.max(0, Number(opts.skip) || 0);
  const limit = Number(opts.limit) > 0 ? Number(opts.limit) : 0;
  if (skip > 0 || limit > 0) {
    return limit > 0 ? list.slice(skip, skip + limit) : list.slice(skip);
  }
  return list;
}

async function addRecord({ type, recordTime, payload }) {
  if (isCloudMode()) {
    return callCloud('addRecord', { type, recordTime, payload });
  }
  const db = readLocalDb();
  const doc = {
    _id: `rec_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
    familyId: db.family._id,
    type,
    recordTime: Number(recordTime) || Date.now(),
    payload: payload || {},
    creatorRole: db.member.role || '妈妈',
    createdAt: Date.now()
  };
  db.records.unshift(doc);
  writeLocalDb(db);
  return doc;
}

async function updateRecord({ id, recordTime, payload }) {
  if (!id) throw new Error('缺少记录ID');
  if (isCloudMode()) {
    return callCloud('updateRecord', { id, recordTime, payload });
  }
  const db = readLocalDb();
  const target = (db.records || []).find((r) => r._id === id);
  if (!target) {
    throw new Error('记录不存在');
  }
  if (recordTime != null && !isNaN(Number(recordTime))) {
    target.recordTime = Number(recordTime);
  }
  if (payload && typeof payload === 'object') {
    target.payload = payload;
  }
  target.updatedAt = Date.now();
  writeLocalDb(db);
  return target;
}

async function deleteRecord(id) {
  if (isCloudMode()) {
    return callCloud('deleteRecord', { id });
  }
  const db = readLocalDb();
  db.records = db.records.filter((r) => r._id !== id);
  writeLocalDb(db);
  return true;
}

async function listPlans() {
  if (isCloudMode()) {
    try {
      const list = await callCloud('listPlans');
      const rows = Array.isArray(list) ? list : [];
      writeCloudSnapshotPatch({ plans: rows });
      return rows;
    } catch (err) {
      const snap = readCloudSnapshot();
      if (snap && Array.isArray(snap.plans)) {
        _usingOfflineSnapshot = true;
        return snap.plans.slice();
      }
      throw err;
    }
  }
  const db = readLocalDb();
  return (db.plans || []).slice().sort((a, b) => (a.dueDate > b.dueDate ? 1 : -1));
}

async function addPlan(plan) {
  if (isCloudMode()) {
    return callCloud('addPlan', plan);
  }
  const db = readLocalDb();
  if (!Array.isArray(db.plans)) db.plans = [];
  const doc = {
    _id: `plan_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
    familyId: db.family._id,
    category: plan.category || '疫苗',
    title: String(plan.title || '').trim(),
    dueDate: plan.dueDate || formatDate(Date.now()),
    targetMonth: Number(plan.targetMonth) || 0,
    status: plan.status === 'done' ? 'done' : 'pending',
    doneDate: plan.status === 'done' ? (plan.doneDate || plan.dueDate || formatDate(Date.now())) : '',
    note: String(plan.note || '').trim(),
    creatorRole: db.member.role || '妈妈',
    createdAt: Date.now()
  };
  db.plans.push(doc);
  writeLocalDb(db);
  return doc;
}

async function batchInitPlans(plans) {
  if (isCloudMode()) {
    return callCloud('batchInitPlans', { plans });
  }
  const db = readLocalDb();
  if (!Array.isArray(db.plans)) db.plans = [];
  const existingTitles = new Set(db.plans.map((p) => p.title));
  (plans || []).forEach((item) => {
    if (!item || !item.title || existingTitles.has(item.title)) return;
    db.plans.push({
      ...item,
      _id: item._id || `plan_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
      familyId: db.family._id
    });
  });
  writeLocalDb(db);
  return db.plans.slice().sort((a, b) => (a.dueDate > b.dueDate ? 1 : -1));
}

async function togglePlan(id) {
  if (isCloudMode()) {
    return callCloud('togglePlan', { id });
  }
  const db = readLocalDb();
  const target = (db.plans || []).find((p) => p._id === id);
  if (target) {
    target.status = target.status === 'done' ? 'pending' : 'done';
    target.doneDate = target.status === 'done' ? formatDate(Date.now()) : '';
    writeLocalDb(db);
  }
  return target;
}

async function updatePlan(plan) {
  const id = plan && plan.id;
  if (!id) throw new Error('缺少计划ID');
  if (isCloudMode()) {
    return callCloud('updatePlan', plan);
  }
  const db = readLocalDb();
  const target = (db.plans || []).find((p) => p._id === id);
  if (!target) {
    throw new Error('计划不存在');
  }
  if (typeof plan.category === 'string' && plan.category.trim()) {
    target.category = plan.category.trim();
  }
  if (typeof plan.title === 'string' && plan.title.trim()) {
    target.title = plan.title.trim();
  }
  if (typeof plan.dueDate === 'string' && plan.dueDate.trim()) {
    target.dueDate = plan.dueDate.trim();
  }
  if (plan.status === 'done' || plan.status === 'pending') {
    target.status = plan.status;
  }
  if (typeof plan.doneDate === 'string') {
    target.doneDate = plan.doneDate.trim();
  }
  if (typeof plan.note === 'string') {
    target.note = plan.note.trim();
  }
  target.updatedAt = Date.now();
  writeLocalDb(db);
  return target;
}

async function uploadImage(filePath, folder) {
  if (!filePath) return '';
  if (isCloudMode() && typeof wx !== 'undefined' && wx.cloud && typeof wx.cloud.uploadFile === 'function') {
    const extMatch = String(filePath).match(/\.([a-zA-Z0-9]+)$/);
    const ext = extMatch ? extMatch[1] : 'jpg';
    const famPrefix = _lastFamilyId ? `fam_${_lastFamilyId}/` : '';
    const cloudPath = `${famPrefix}${folder || 'visit_photos'}/${Date.now()}_${Math.floor(Math.random() * 10000)}.${ext}`;
    const res = await wx.cloud.uploadFile({ cloudPath, filePath });
    if (res && res.fileID) {
      return res.fileID;
    }
    return filePath;
  }
  try {
    if (typeof wx !== 'undefined' && wx.getFileSystemManager) {
      const fs = wx.getFileSystemManager();
      if (typeof fs.saveFileSync === 'function') {
        const saved = fs.saveFileSync(filePath);
        if (saved) return saved;
      }
    }
  } catch (e) {
    // 模拟器或权限限制时直接回退临时路径
  }
  return filePath;
}

async function ocrImage(fileID) {
  if (!fileID) {
    return { ok: false, error: '缺少图片路径' };
  }
  if (!isCloudMode()) {
    return {
      ok: false,
      localDemo: true,
      error: '当前暂未开启照片自动识字，可长按原图提取文字后点“粘贴并提炼”'
    };
  }
  try {
    const data = await callCloud('ocrImage', { fileID });
    return { ok: true, text: (data && data.text) || '', lines: (data && data.lines) || [] };
  } catch (err) {
    return { ok: false, error: (err && err.message) || '照片文字提取失败' };
  }
}

async function deletePlan(id) {
  if (isCloudMode()) {
    return callCloud('deletePlan', { id });
  }
  const db = readLocalDb();
  db.plans = (db.plans || []).filter((p) => p._id !== id);
  writeLocalDb(db);
  return true;
}

async function listTodos() {
  if (isCloudMode()) {
    try {
      const list = await callCloud('listTodos');
      const rows = Array.isArray(list) ? list : [];
      writeCloudSnapshotPatch({ todos: rows });
      return rows;
    } catch (err) {
      const snap = readCloudSnapshot();
      if (snap && Array.isArray(snap.todos)) {
        _usingOfflineSnapshot = true;
        return snap.todos.slice();
      }
      throw err;
    }
  }
  const db = readLocalDb();
  return (db.todos || []).slice().sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
}

async function addTodo(todo) {
  if (isCloudMode()) {
    return callCloud('addTodo', todo);
  }
  const db = readLocalDb();
  if (!Array.isArray(db.todos)) db.todos = [];
  const doc = {
    _id: `todo_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
    familyId: db.family._id,
    category: todo.category === 'memo' ? 'memo' : 'shopping',
    title: String(todo.title || '').trim(),
    dueDate: String(todo.dueDate || '').trim(),
    urgent: Boolean(todo.urgent),
    done: false,
    doneByRole: '',
    note: String(todo.note || '').trim(),
    creatorRole: db.member.role || '妈妈',
    createdAt: Date.now()
  };
  db.todos.unshift(doc);
  writeLocalDb(db);
  return doc;
}

async function toggleTodo(id) {
  if (isCloudMode()) {
    return callCloud('toggleTodo', { id });
  }
  const db = readLocalDb();
  const target = (db.todos || []).find((t) => t._id === id);
  if (target) {
    target.done = !target.done;
    target.doneByRole = target.done ? db.member.role || '妈妈' : '';
    writeLocalDb(db);
  }
  return target;
}

async function deleteTodo(id) {
  if (isCloudMode()) {
    return callCloud('deleteTodo', { id });
  }
  const db = readLocalDb();
  db.todos = (db.todos || []).filter((t) => t._id !== id);
  writeLocalDb(db);
  return true;
}

async function clearDoneTodos() {
  if (isCloudMode()) {
    return callCloud('clearDoneTodos');
  }
  const db = readLocalDb();
  db.todos = (db.todos || []).filter((t) => !t.done);
  writeLocalDb(db);
  return true;
}

async function exportAll() {
  if (isCloudMode()) {
    return callCloud('exportAll');
  }
  const db = readLocalDb();
  return {
    exportedAt: new Date().toISOString(),
    mode: 'local_demo',
    family: db.family,
    members: db.members,
    records: db.records,
    plans: db.plans || [],
    todos: db.todos || []
  };
}

function getSupplementPresets() {
  if (typeof wx !== 'undefined' && wx.getStorageSync) {
    try {
      const saved = wx.getStorageSync(SUPP_PRESETS_KEY);
      if (Array.isArray(saved)) return saved;
    } catch (e) {}
  }
  return config.SUPPLEMENT_PRESETS.slice();
}

function saveSupplementPresets(list) {
  if (typeof wx !== 'undefined' && wx.setStorageSync) {
    try {
      wx.setStorageSync(SUPP_PRESETS_KEY, list);
    } catch (e) {}
  }
  syncFamilyPrefsAsync({ supplementPresets: list });
}

function addSupplementPreset(name) {
  const clean = String(name || '').trim();
  const list = getSupplementPresets().slice();
  if (clean && !list.includes(clean)) {
    list.push(clean);
    saveSupplementPresets(list);
  }
  return list;
}

function removeSupplementPreset(name) {
  const clean = String(name || '').trim();
  const list = getSupplementPresets().filter((item) => item !== clean);
  saveSupplementPresets(list);
  return list;
}

function getBuiltinMedicineNames() {
  return (config.MEDICINE_PRESETS || []).filter((n) => n && n !== '其他');
}

function getDeletedMedicineNames() {
  try {
    if (typeof wx !== 'undefined' && wx.getStorageSync) {
      const raw = wx.getStorageSync(MED_DELETED_KEY);
      if (Array.isArray(raw)) return raw;
    }
  } catch (e) {}
  return [];
}

function saveDeletedMedicineNames(list) {
  try {
    if (typeof wx !== 'undefined' && wx.setStorageSync) {
      wx.setStorageSync(MED_DELETED_KEY, Array.from(new Set(list || [])));
    }
  } catch (e) {}
}

function saveMedicinePresets(list, skipCloudSync) {
  const cleanList = Array.from(
    new Set(
      (Array.isArray(list) ? list : [])
        .map((s) => String(s || '').trim())
        .filter((s) => s && s !== '其他')
    )
  );
  if (typeof wx !== 'undefined' && wx.setStorageSync) {
    try {
      wx.setStorageSync(MED_PRESETS_KEY, cleanList);
    } catch (e) {}
  }
  if (!skipCloudSync) {
    syncFamilyPrefsAsync({ medicinePresets: cleanList });
  }
  return cleanList;
}

function getCustomMedicinePresets(seedRecords) {
  let list = null;
  if (typeof wx !== 'undefined' && wx.getStorageSync) {
    try {
      const savedV2 = wx.getStorageSync(MED_PRESETS_KEY);
      if (Array.isArray(savedV2)) {
        list = savedV2.map((s) => String(s || '').trim()).filter((s) => s && s !== '其他');
      }
    } catch (e) {}
  }

  let changed = false;
  if (!list) {
    list = getBuiltinMedicineNames().slice();
    changed = true;
    if (typeof wx !== 'undefined' && wx.getStorageSync) {
      try {
        const legacyCustom = wx.getStorageSync(CUSTOM_MED_PRESETS_KEY);
        if (Array.isArray(legacyCustom)) {
          legacyCustom.forEach((s) => {
            const clean = String(s || '').trim();
            if (clean && clean !== '其他' && !list.includes(clean)) list.push(clean);
          });
        }
      } catch (e) {}
    }
  }

  // 合并其他家庭成员近期记录过的新药名（尊重用户显式删除的药名）
  if (Array.isArray(seedRecords)) {
    const deleted = new Set(getDeletedMedicineNames());
    seedRecords.forEach((r) => {
      const med = r && r.type === 'health' && r.payload && String(r.payload.medicine || '').trim();
      if (med && med !== '其他' && !deleted.has(med) && !list.includes(med)) {
        list.push(med);
        changed = true;
      }
    });
  }

  return changed ? saveMedicinePresets(list, true) : list;
}

function saveCustomMedicinePresets(list) {
  return saveMedicinePresets(list);
}

function addCustomMedicinePreset(name) {
  const clean = String(name || '').trim();
  const list = getCustomMedicinePresets().slice();
  if (clean && clean !== '其他') {
    const deleted = getDeletedMedicineNames().filter((n) => n !== clean);
    saveDeletedMedicineNames(deleted);
    if (!list.includes(clean)) {
      list.push(clean);
      saveMedicinePresets(list);
    }
  }
  return list;
}

function removeCustomMedicinePreset(name) {
  const clean = String(name || '').trim();
  if (clean) {
    const deleted = getDeletedMedicineNames();
    deleted.push(clean);
    saveDeletedMedicineNames(deleted);
  }
  const list = getCustomMedicinePresets().filter((item) => item !== clean);
  saveMedicinePresets(list);
  return list;
}

function resetMedicinePresets() {
  saveDeletedMedicineNames([]);
  return saveMedicinePresets(getBuiltinMedicineNames());
}

function getMedicinePresetItems(seedRecords) {
  return getCustomMedicinePresets(seedRecords).map((name) => ({
    name,
    isCustom: true,
    canDelete: true
  }));
}

function getEnglishDailyGoalMin() {
  try {
    if (typeof wx !== 'undefined' && wx.getStorageSync) {
      const v = Number(wx.getStorageSync(ENGLISH_GOAL_KEY));
      if (Number.isFinite(v) && v >= 5 && v <= 180) return v;
    }
  } catch (e) {}
  return config.ENGLISH_DAILY_GOAL_MIN || 20;
}

function saveEnglishDailyGoalMin(mins) {
  const val = Math.max(5, Math.min(180, Math.round(Number(mins) || config.ENGLISH_DAILY_GOAL_MIN || 20)));
  try {
    if (typeof wx !== 'undefined' && wx.setStorageSync) {
      wx.setStorageSync(ENGLISH_GOAL_KEY, val);
    }
  } catch (e) {}
  syncFamilyPrefsAsync({ englishDailyGoalMin: val });
  return val;
}

function getRawLearningMastery() {
  let rawMastery = null;
  let achievedIds = [];
  try {
    if (typeof wx !== 'undefined' && wx.getStorageSync) {
      rawMastery = wx.getStorageSync(MASTERY_KEY);
      const arr = wx.getStorageSync(MILESTONE_KEY);
      if (Array.isArray(arr)) achievedIds = arr;
    }
  } catch (e) {}
  return { rawMastery, achievedIds };
}

function saveLearningMastery(mastery) {
  if (!mastery || typeof mastery !== 'object') return;
  try {
    if (typeof wx !== 'undefined' && wx.setStorageSync) {
      wx.setStorageSync(MASTERY_KEY, mastery);
      wx.setStorageSync(MILESTONE_KEY, Object.keys(mastery.early_ed || {}));
    }
  } catch (e) {}
  syncFamilyPrefsAsync({ learningMastery: mastery });
}

function resetLocalDemo() {
  const fresh = makeSampleData();
  writeLocalDb(fresh);
  return fresh;
}

function importLocalBackup(backupObj) {
  if (!backupObj || typeof backupObj !== 'object' || !backupObj.family || !backupObj.family.baby) {
    throw new Error('备份格式无效：缺少 family 或 baby 字段');
  }
  const cur = readLocalDb();
  const familyId = (backupObj.family && backupObj.family._id) || cur.family._id || 'local_demo_family';
  const importedMembers =
    Array.isArray(backupObj.members) && backupObj.members.length > 0 ? backupObj.members : cur.members;
  let resolvedMember = backupObj.member || null;
  if (!resolvedMember || !importedMembers.some((m) => m && m._id === resolvedMember._id)) {
    const matchByRole = cur.member && importedMembers.find((m) => m && m.role === cur.member.role);
    resolvedMember = matchByRole || importedMembers[0] || cur.member;
  }
  const nextDb = {
    family: {
      ...cur.family,
      ...backupObj.family,
      _id: familyId,
      baby: {
        ...(cur.family && cur.family.baby ? cur.family.baby : {}),
        ...(backupObj.family.baby || {})
      }
    },
    member: resolvedMember,
    members: importedMembers,
    records: Array.isArray(backupObj.records) ? backupObj.records : [],
    plans: Array.isArray(backupObj.plans) ? backupObj.plans : [],
    todos: Array.isArray(backupObj.todos) ? backupObj.todos : []
  };
  writeLocalDb(nextDb);
  return {
    recordsCount: nextDb.records.length,
    plansCount: nextDb.plans.length,
    todosCount: nextDb.todos.length
  };
}

const CLOUD_IMPORT_BATCH_SIZE = 150;

function extractCloudImportStat(res) {
  const s = res && typeof res === 'object' ? res : {};
  const recordsCount = Number(s.recordsCount != null ? s.recordsCount : s.recordsInserted) || 0;
  const plansCount = Number(s.plansCount != null ? s.plansCount : s.plansInserted) || 0;
  const todosCount = Number(s.todosCount != null ? s.todosCount : s.todosInserted) || 0;
  return {
    recordsCount,
    plansCount,
    todosCount,
    recordsInserted: recordsCount,
    plansInserted: plansCount,
    todosInserted: todosCount
  };
}

function buildCloudImportBatches(backupObj, batchSize) {
  if (!backupObj || typeof backupObj !== 'object') return [];
  const size = Math.max(1, Number(batchSize) || CLOUD_IMPORT_BATCH_SIZE);
  // 记录按时间降序排序后再分批，确保每批在云端按 recordTime 区间查询去重时窗口最窄
  const records = Array.isArray(backupObj.records)
    ? backupObj.records.slice().sort((a, b) => (Number(b && b.recordTime) || 0) - (Number(a && a.recordTime) || 0))
    : [];
  const plans = Array.isArray(backupObj.plans) ? backupObj.plans : [];
  const todos = Array.isArray(backupObj.todos) ? backupObj.todos : [];
  const total = records.length + plans.length + todos.length;
  if (total === 0) return [];
  if (total <= size) {
    return [{ records, plans, todos }];
  }

  const batches = [];
  for (let i = 0; i < records.length; i += size) {
    batches.push({ records: records.slice(i, i + size), plans: [], todos: [] });
  }
  for (let i = 0; i < plans.length; i += size) {
    batches.push({ records: [], plans: plans.slice(i, i + size), todos: [] });
  }
  for (let i = 0; i < todos.length; i += size) {
    batches.push({ records: [], plans: [], todos: todos.slice(i, i + size) });
  }
  return batches;
}

async function importCloudBackup(backupObj, options) {
  if (!isCloudMode()) {
    throw new Error('当前非云端同步模式');
  }
  if (!backupObj || typeof backupObj !== 'object') {
    throw new Error('备份格式无效');
  }
  const opts = options && typeof options === 'object' ? options : {};
  const onProgress = typeof opts.onProgress === 'function' ? opts.onProgress : null;
  const batches = buildCloudImportBatches(backupObj, opts.batchSize || CLOUD_IMPORT_BATCH_SIZE);
  const totalItems = batches.reduce(
    (sum, b) => sum + b.records.length + b.plans.length + b.todos.length,
    0
  );

  let recordsCount = 0;
  let plansCount = 0;
  let todosCount = 0;
  let processedItems = 0;

  for (let i = 0; i < batches.length; i += 1) {
    const batch = batches[i];
    if (onProgress) {
      onProgress({
        batchIndex: i + 1,
        totalBatches: batches.length,
        processedItems,
        totalItems
      });
    }
    try {
      const res = await callCloud('importFamilyBackup', batch);
      const part = extractCloudImportStat(res);
      recordsCount += part.recordsCount;
      plansCount += part.plansCount;
      todosCount += part.todosCount;
      processedItems += batch.records.length + batch.plans.length + batch.todos.length;
    } catch (err) {
      if (i > 0) {
        const msg = (err && err.message) || '网络异常';
        throw new Error(
          `第 ${i + 1}/${batches.length} 批导入中断（前 ${i} 批已安全合并 ${recordsCount} 条记录、${plansCount} 项计划、${todosCount} 条待办，可重新导入续传）：${msg}`
        );
      }
      throw err;
    }
  }

  return {
    recordsCount,
    plansCount,
    todosCount,
    recordsInserted: recordsCount,
    plansInserted: plansCount,
    todosInserted: todosCount,
    totalBatches: batches.length
  };
}

module.exports = {
  isCloudMode,
  initCloud,
  isOfflineSnapshot,
  getOfflineSnapshotTime,
  getLastMutationTime,
  getHomeSnapshot,
  patchHomeSnapshotRecord,
  loadHomeWorkbench,
  bootstrap,
  createFamily,
  joinFamily,
  updateBaby,
  updateMemberRole,
  removeMember,
  leaveFamily,
  regenerateInviteCode,
  setSickDismissedAt,
  getActiveSleep,
  setActiveSleep,
  getFamilyRecordStats,
  listRecords,
  addRecord,
  updateRecord,
  deleteRecord,
  listPlans,
  addPlan,
  batchInitPlans,
  togglePlan,
  updatePlan,
  uploadImage,
  ocrImage,
  getSssCloudBaseId,
  saveSssCloudBaseId,
  clearSssCloudBaseId,
  resolveCloudAudioUrl,
  resolveTempFileUrls,
  resolveSingleFileUrl,
  deletePlan,
  listTodos,
  addTodo,
  toggleTodo,
  deleteTodo,
  clearDoneTodos,
  getSupplementPresets,
  addSupplementPreset,
  removeSupplementPreset,
  getCustomMedicinePresets,
  addCustomMedicinePreset,
  removeCustomMedicinePreset,
  resetMedicinePresets,
  getMedicinePresetItems,
  getEnglishDailyGoalMin,
  saveEnglishDailyGoalMin,
  getRawLearningMastery,
  saveLearningMastery,
  exportAll,
  importLocalBackup,
  importCloudBackup,
  buildCloudImportBatches,
  extractCloudImportStat,
  resetLocalDemo
};
