const config = require('../config');
const { isSameDay, formatDate } = require('./date');
const { classifyFoodItems, autoSplitDishToMajorGroups } = require('./foodTaxonomy');

const APPETITE_RATIO = {
  '全部(100%)': 1.0,
  光盘: 1.0,
  '3/4': 0.75,
  大半: 0.75,
  '2/3': 0.67,
  '一半(1/2)': 0.5,
  '1/4': 0.25,
  几口: 0.12,
  少量: 0.2,
  未吃: 0,
  拒食: 0,
  几乎没吃: 0
};

const NEW_LEVEL_POINTS = [
  { label: '未吃', ratio: 0 },
  { label: '几口', ratio: 0.12 },
  { label: '1/4', ratio: 0.25 },
  { label: '一半(1/2)', ratio: 0.5 },
  { label: '2/3', ratio: 0.67 },
  { label: '3/4', ratio: 0.75 },
  { label: '全部(100%)', ratio: 1.0 }
];

const NEGATIVE_ALLERGY_RE =
  /^(?:无|无异常|暂无|暂无异常|正常|无过敏|无已知过敏|无过敏史|无忌口|暂无忌口|无已知忌口|没过敏|没有过敏|没有|没异常|没有异常|未见异常|未过敏|一切正常|良好|无不适|无反应|无不良反应|不过敏|安全|ok|none|no)[。！!.\s]*$/i;

function isNegativeAllergyNote(note) {
  const s = String(note || '').trim();
  if (!s) return true;
  return NEGATIVE_ALLERGY_RE.test(s);
}

function isRealAllergyNote(note) {
  return !isNegativeAllergyNote(note);
}

function getAppetiteRatio(amount) {
  const key = String(amount || '').trim();
  if (Object.prototype.hasOwnProperty.call(APPETITE_RATIO, key)) {
    return APPETITE_RATIO[key];
  }
  return null;
}

function isGoodAppetite(amount) {
  const r = getAppetiteRatio(amount);
  return r != null && r >= 0.65;
}

function isPoorAppetite(amount) {
  const r = getAppetiteRatio(amount);
  return r != null && r <= 0.25;
}

/**
 * 创建饮食表单初始状态（录入层 = 5大类）
 */
function createEmptyDietForm(mealType, date, time) {
  const foodGroups = {};
  config.FOOD_CATEGORIES.forEach((cat) => {
    foodGroups[cat.key] = { food: '', amount: '' };
  });
  return {
    mealType: mealType || '午餐',
    dishName: '',
    dishHint: '',
    foodGroups,
    food: '',
    appetite: '全部(100%)',
    appetiteTouched: false,
    fruitName: '苹果',
    fruitAmount: '半个',
    fruitReaction: '超爱吃',
    isNewFood: false,
    allergyNote: '',
    date: date || '',
    time: time || ''
  };
}

/**
 * 根据五大食材大类的进食量推导整顿进食量（比例平均映射到量化档位）
 */
function deriveOverallAppetite(foodGroups, fallback) {
  const groups = foodGroups || {};
  const ratios = [];
  config.FOOD_CATEGORIES.forEach((cat) => {
    const item = groups[cat.key];
    const r = item ? getAppetiteRatio(item.amount) : null;
    if (r != null) {
      ratios.push(r);
    }
  });
  if (ratios.length === 0) {
    return fallback || '全部(100%)';
  }
  const avg = ratios.reduce((sum, s) => sum + s, 0) / ratios.length;
  let best = NEW_LEVEL_POINTS[NEW_LEVEL_POINTS.length - 1];
  let bestDiff = Infinity;
  NEW_LEVEL_POINTS.forEach((pt) => {
    const diff = Math.abs(pt.ratio - avg);
    if (diff < bestDiff) {
      bestDiff = diff;
      best = pt;
    }
  });
  return best.label;
}

/**
 * 根据进食量返回对应的徽章样式类名
 */
function getAmountBadgeClass(amount) {
  const r = getAppetiteRatio(amount);
  if (r == null) return 'pill-gray';
  if (r >= 0.9) return 'pill-green';
  if (r >= 0.6) return 'pill-blue';
  if (r > 0) return 'pill-warm';
  return 'pill-red';
}

/**
 * 校验并构建饮食记录 payload（菜名归菜名，食材归食材，同时保留向后兼容的 food 摘要字符串）
 */
function buildDietPayload(form) {
  const f = form || {};
  const rawGroups = f.foodGroups || {};
  const dishName = String(f.dishName || f.dishHint || '').trim();
  const foodGroups = {};
  let hasGroupEntry = false;

  config.FOOD_CATEGORIES.forEach((cat) => {
    const raw = rawGroups[cat.key] || {};
    const food = String(raw.food || '').trim();
    const amount = String(raw.amount || '').trim();
    foodGroups[cat.key] = { food, amount };
    if (food || amount) {
      hasGroupEntry = true;
    }
  });

  // 如果仅填写了菜名而未手动填写食材，则自动从菜名提取纯食材归入对应大类
  if (dishName && !hasGroupEntry) {
    const parsed = autoSplitDishToMajorGroups(dishName);
    config.FOOD_CATEGORIES.forEach((cat) => {
      const autoText = parsed.groupsText && parsed.groupsText[cat.key];
      if (autoText) {
        foodGroups[cat.key] = { food: autoText, amount: '' };
        hasGroupEntry = true;
      }
    });
  }

  const extraFood = String(f.food || '').trim();
  if (!dishName && !hasGroupEntry && !extraFood) {
    return {
      ok: false,
      error: '请至少填写菜名或一类食材'
    };
  }

  const summaryParts = [];
  if (dishName) {
    summaryParts.push(`菜名：${dishName}`);
  }
  config.FOOD_CATEGORIES.forEach((cat) => {
    const g = foodGroups[cat.key];
    if (g.food || g.amount) {
      summaryParts.push(`${cat.label}：${g.food || '已吃'}${g.amount ? `(${g.amount})` : ''}`);
    }
  });
  if (extraFood) {
    summaryParts.push(extraFood);
  }

  const appetite = f.appetite || deriveOverallAppetite(foodGroups, '全部(100%)');

  return {
    ok: true,
    payload: {
      mealType: f.mealType || '午餐',
      dishName,
      food: summaryParts.join(' · '),
      extraFood,
      appetite,
      foodGroups,
      isNewFood: Boolean(f.isNewFood),
      allergyNote: String(f.allergyNote || '').trim()
    }
  };
}

/**
 * 提取一条饮食记录中的五大类明细用于展示
 */
function extractDietGroupItems(payload) {
  const groups = (payload && payload.foodGroups) || {};
  const items = [];
  config.FOOD_CATEGORIES.forEach((cat) => {
    const g = groups[cat.key];
    if (!g) return;
    const food = String(g.food || '').trim();
    const amount = String(g.amount || '').trim();
    if (!food && !amount) return;
    items.push({
      key: cat.key,
      label: cat.label,
      icon: cat.icon,
      food: food || '已标记进食量',
      hasFood: Boolean(food),
      amount,
      badgeClass: getAmountBadgeClass(amount)
    });
  });
  return items;
}

/**
 * 判断一条饮食记录是否包含指定食材大类（同时兼容老数据按三级词典归类）
 */
function hasDietCategory(payload, catKey) {
  const tokens = extractDietClassifiedItems(payload);
  if (tokens.some((it) => it.majorKey === catKey)) {
    return true;
  }
  const g = payload && payload.foodGroups && payload.foodGroups[catKey];
  if (g && !String(g.food || '').trim() && String(g.amount || '').trim()) {
    return true;
  }
  return false;
}

/**
 * 从单条饮食记录提取所有带三级分类与进食量的标准食材条目
 */
function extractDietClassifiedItems(payload) {
  const p = payload || {};
  const fg = p.foodGroups || {};
  const out = [];

  config.FOOD_CATEGORIES.forEach((cat) => {
    const g = fg[cat.key];
    if (!g) return;
    const foodStr = String(g.food || '').trim();
    const amt = String(g.amount || '').trim() || p.appetite || '';
    if (!foodStr) return;
    const items = classifyFoodItems(foodStr, cat.key);
    items.forEach((it) => {
      out.push({ ...it, amount: amt });
    });
  });

  if (p.extraFood) {
    classifyFoodItems(p.extraFood, '').forEach((it) => {
      out.push({ ...it, amount: p.appetite || '' });
    });
  } else if (out.length === 0 && (p.dishName || (!p.foodGroups && p.food))) {
    classifyFoodItems(p.dishName || p.food, '').forEach((it) => {
      out.push({ ...it, amount: p.appetite || '' });
    });
  }

  return out;
}

/**
 * 汇总全部过敏食材档案（聚合辅食过敏备注 + 水果过敏观察 + 宝宝档案已知过敏）
 */
function buildAllergySummary(records, babyAllergies, nowTs) {
  const now = nowTs || Date.now();
  const map = new Map();
  const sorted = (records || [])
    .slice()
    .sort((a, b) => (Number(b.recordTime) || 0) - (Number(a.recordTime) || 0));

  const upsert = (rawName, ts, note, source, recordId) => {
    const name = String(rawName || '')
      .replace(/（[^）]*）|\([^)]*\)/g, '')
      .trim();
    if (!name) return;
    if (!map.has(name)) {
      map.set(name, {
        name,
        count: 0,
        latestTs: ts || 0,
        latestDate: ts ? formatDate(ts) : '',
        latestNote: note || '',
        source,
        recordIds: []
      });
    }
    const entry = map.get(name);
    if (recordId) {
      entry.count += 1;
      entry.recordIds.push(recordId);
    }
    if (ts && ts >= entry.latestTs) {
      entry.latestTs = ts;
      entry.latestDate = formatDate(ts);
      if (note) entry.latestNote = note;
    } else if (!entry.latestNote && note) {
      entry.latestNote = note;
    }
  };

  sorted.forEach((r) => {
    if (!r || !r.payload) return;
    const p = r.payload;
    if (r.type === 'diet' && isRealAllergyNote(p.allergyNote)) {
      const note = String(p.allergyNote).trim();
      const classified = extractDietClassifiedItems(p);
      if (classified.length > 0 && classified.length <= 3) {
        classified.forEach((it) => upsert(it.canonical, r.recordTime, note, 'diet', r._id));
      } else {
        const label = p.dishName || p.extraFood || p.food || '辅食食材';
        upsert(label.slice(0, 18), r.recordTime, note, 'diet', r._id);
      }
    } else if (
      r.type === 'fruit' &&
      (p.reaction === '需观察过敏' ||
        (isRealAllergyNote(p.note) && /过敏|红疹|泛红|起疹|嘴角红|风团/.test(String(p.note || ''))))
    ) {
      const name = String(p.fruitName || '水果').trim();
      const note = String(p.note || '').trim() || '需观察过敏';
      upsert(name, r.recordTime, note, 'fruit', r._id);
    }
  });

  // 合并宝宝档案里的已知过敏/忌口
  const profileStr = String(babyAllergies || '').trim();
  if (profileStr && isRealAllergyNote(profileStr)) {
    profileStr
      .split(/[、,，;；/]+/)
      .map((s) => s.trim())
      .filter(Boolean)
      .forEach((seg) => {
        const noteMatch = seg.match(/[（(]([^）)]+)[）)]/);
        const cleanName = seg.replace(/[（(][^）)]+[）)]/g, '').trim();
        if (cleanName && isRealAllergyNote(cleanName)) {
          upsert(cleanName, 0, (noteMatch && noteMatch[1]) || '档案已知过敏/忌口', 'profile', '');
        }
      });
  }

  const items = Array.from(map.values())
    .map((entry) => ({
      ...entry,
      isRecent2Days: Boolean(entry.latestTs > 0 && now - entry.latestTs <= 48 * 3600000)
    }))
    .sort((a, b) => {
      if (a.isRecent2Days !== b.isRecent2Days) return a.isRecent2Days ? -1 : 1;
      if (b.latestTs !== a.latestTs) return b.latestTs - a.latestTs;
      return b.count - a.count;
    });

  const recent2DaysItems = items.filter((it) => it.isRecent2Days);
  return {
    items,
    recent2DaysItems,
    totalCount: items.length,
    recent2DaysCount: recent2DaysItems.length,
    summaryNamesText: items.map((it) => it.name).join('、')
  };
}

/**
 * 将过敏汇总条目格式化为便于详情弹窗展示的列表数据
 */
function formatAllergyDetailItems(summary) {
  const list = Array.isArray(summary && summary.items) ? summary.items : Array.isArray(summary) ? summary : [];
  const sourceLabelMap = {
    diet: '辅食记录',
    fruit: '水果记录',
    profile: '档案填写'
  };
  return list.map((it, idx) => {
    const source = (it && it.source) || 'profile';
    const count = Number(it && it.count) || 0;
    const latestDate = String((it && it.latestDate) || '').trim();
    const canJumpRecord = source === 'diet' || source === 'fruit';
    return {
      key: `${it.name || 'item'}_${source}_${idx}`,
      name: String((it && it.name) || '').trim(),
      count,
      countText: count > 0 ? `记录 ${count} 次` : '',
      latestDate,
      dateLabel: latestDate ? `最近记录：${latestDate}` : '来源于宝宝档案',
      latestNote: String((it && it.latestNote) || '').trim() || '请密切观察并注意规避',
      source,
      sourceLabel: sourceLabelMap[source] || '宝宝档案',
      isRecent2Days: Boolean(it && it.isRecent2Days),
      canJumpRecord
    };
  });
}

/**
 * 统计今日五大类食材进食概览
 */
function summarizeTodayDietGroups(dietRecords, nowTs) {
  const refNow = nowTs || Date.now();
  const todayList = (dietRecords || [])
    .filter((r) => isSameDay(r.recordTime, refNow))
    .slice()
    .sort((a, b) => (b.recordTime || 0) - (a.recordTime || 0));

  const categories = config.FOOD_CATEGORIES.map((cat) => {
    let count = 0;
    let latestAmount = '';
    const foodNames = [];
    const seen = new Set();

    todayList.forEach((r) => {
      const p = r.payload || {};
      const g = p.foodGroups && p.foodGroups[cat.key];
      const matchedItems = extractDietClassifiedItems(p).filter((it) => it.majorKey === cat.key);
      let matchedHere = false;

      if (matchedItems.length > 0) {
        matchedHere = true;
        matchedItems.forEach((it) => {
          const amt = it.amount || (g && String(g.amount || '').trim()) || '';
          if (!latestAmount && amt) latestAmount = amt;
          if (!seen.has(it.canonical)) {
            seen.add(it.canonical);
            foodNames.push(it.canonical);
          }
        });
      } else if (g && !String(g.food || '').trim() && String(g.amount || '').trim()) {
        // 仅勾选了该大类进食量、未填写具体食材名
        matchedHere = true;
        if (!latestAmount) latestAmount = String(g.amount).trim();
      }

      if (matchedHere) {
        count += 1;
      }
    });

    const foodsText =
      foodNames.length > 0
        ? foodNames.join('、')
        : count > 0
          ? `已记录 ${count} 顿`
          : '今日暂未记录';

    const statusText = count === 0 ? '未记录' : latestAmount || '已吃';
    const badgeClass = count === 0 ? 'pill-gray' : getAmountBadgeClass(latestAmount);

    return {
      key: cat.key,
      label: cat.label,
      icon: cat.icon,
      count,
      latestAmount,
      statusText,
      badgeClass,
      foodsText
    };
  });

  return {
    todayMealCount: todayList.length,
    categories
  };
}

module.exports = {
  APPETITE_RATIO,
  isNegativeAllergyNote,
  isRealAllergyNote,
  getAppetiteRatio,
  isGoodAppetite,
  isPoorAppetite,
  createEmptyDietForm,
  deriveOverallAppetite,
  getAmountBadgeClass,
  buildDietPayload,
  extractDietGroupItems,
  extractDietClassifiedItems,
  hasDietCategory,
  summarizeTodayDietGroups,
  buildAllergySummary,
  formatAllergyDetailItems
};
