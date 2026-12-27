const config = require('../config');
const storage = require('../services/storage');
const {
  formatDate,
  formatTime,
  formatDurationMin,
  calcBabyAge,
  classifyTemp
} = require('./date');
const {
  extractDietGroupItems,
  extractDietClassifiedItems,
  hasDietCategory,
  isGoodAppetite,
  isRealAllergyNote
} = require('./diet');

const HISTORY_CATEGORIES = [
  { key: 'all', label: '全部', icon: '📋' },
  { key: 'milk', label: '奶量', icon: '🍼' },
  { key: 'diet', label: '辅食', icon: '🍚' },
  { key: 'fruit', label: '水果', icon: '🍓' },
  { key: 'water', label: '饮水', icon: '💧' },
  { key: 'sleep', label: '睡眠', icon: '😴' },
  { key: 'poop', label: '排便', icon: '💩' },
  { key: 'urine', label: '尿量', icon: '💦' },
  { key: 'bath', label: '护理', icon: '🧴' },
  { key: 'outdoor', label: '户外', icon: '🌳' },
  { key: 'visit', label: '就诊', icon: '🏥' },
  { key: 'health', label: '体温/用药', icon: '🌡️' },
  { key: 'growth', label: '生长', icon: '📏' },
  { key: 'supplement', label: '补剂', icon: '💊' },
  { key: 'special', label: '特殊事项', icon: '🌟' },
  { key: 'early_ed', label: '早教', icon: '🧩' },
  { key: 'english', label: '英语', icon: '🔤' },
  { key: 'reading', label: '绘本', icon: '📚' }
];

function extractCareItems(payload) {
  const p = payload || {};
  const list = [];
  const raw = Array.isArray(p.items) ? p.items : [];
  raw.forEach((n) => {
    const clean = String(n || '').trim();
    if (clean && !list.includes(clean)) list.push(clean);
  });
  if (p.didBath && !list.includes('洗澡')) list.push('洗澡');
  if (p.lotion && !list.includes('保湿')) list.push('保湿');
  if (p.didHair && !list.includes('洗头')) list.push('洗头');
  return list;
}

function startOfLocalDay(ts) {
  const d = new Date(ts || Date.now());
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

function getDateRangeLabel(dateKey, nowTs) {
  const todayKey = formatDate(nowTs);
  const yesterdayKey = formatDate(startOfLocalDay(nowTs) - 86400000);
  if (dateKey === todayKey) return `今天 · ${dateKey}`;
  if (dateKey === yesterdayKey) return `昨天 · ${dateKey}`;
  return dateKey;
}

function formatHistoryItem(record) {
  const r = record || {};
  const p = r.payload || {};
  const type = r.type || 'other';
  const rawTs = Number(r.recordTime) || Date.now();
  // 睡眠记录按醒来时间归属自然日，与历史时间范围筛选和首页/喂养统计保持一致
  const ts = type === 'sleep' ? Number(p.endTime || rawTs) || rawTs : rawTs;
  const dateKey = formatDate(ts);
  const timeText = formatTime(rawTs);
  const creatorRole = r.creatorRole || '家人';

  let icon = '📌';
  let categoryLabel = '记录';
  let badgeClass = 'pill-gray';
  let title = '';
  let detail = '';
  let subNote = '';

  if (type === 'milk') {
    icon = '🍼';
    categoryLabel = '奶量';
    badgeClass = 'pill-warm';
    const ml = Number(p.amountMl) || 0;
    title = p.side
      ? `${p.milkType || '母乳'} · ${p.side}`
      : ml > 0
        ? `${p.milkType || '配方奶'} · ${ml}ml`
        : `${p.milkType || '母乳'} · 1次`;
    detail = '';
    subNote = p.note || '';
  } else if (type === 'fruit') {
    icon = '🍓';
    categoryLabel = '水果';
    badgeClass = 'pill-green';
    title = `${p.fruitName || '水果'}${p.amount ? ` · ${p.amount}` : ''}`;
    detail = '';
    subNote = p.note || '';
  } else if (type === 'water') {
    icon = '💧';
    categoryLabel = '饮水';
    badgeClass = 'pill-blue';
    const ml = Number(p.amountMl) || 0;
    title = ml > 0 ? `${p.waterType || '温开水'} · ${ml}ml` : `${p.waterType || '温开水'} · 1次`;
    detail = '';
    subNote = p.note || '';
  } else if (type === 'reading') {
    icon = '📚';
    categoryLabel = '绘本';
    badgeClass = 'pill-warm';
    const cnt = Number(p.count) || 1;
    title = `${p.bookTitle || '亲子绘本共读'}${cnt > 1 ? ` · ${cnt}本` : ''}`;
    detail = '';
    subNote = p.note || '';
  } else if (type === 'visit') {
    icon = '🏥';
    categoryLabel = '就诊';
    badgeClass = 'pill-blue';
    title = `${p.hospital || '医院就诊'}${p.department ? ` · ${p.department}` : ''}`;
    detail = p.diagnosis || '';
    subNote = p.note || '';
  } else if (type === 'diet') {
    icon = '🍚';
    categoryLabel = '辅食';
    badgeClass = 'pill-warm';
    title = `${p.mealType || '饮食'}${p.appetite ? ` · ${p.appetite}` : ''}${p.isNewFood ? ' · 新食材' : ''}`;
    const groups = extractDietGroupItems(p);
    const detailParts = [];
    if (p.dishName) detailParts.push(`菜名：${p.dishName}`);
    if (groups.length > 0) {
      const segs = groups.map((g) => `${g.label}(${g.hasFood ? g.food : '已吃'}${g.amount ? '·' + g.amount : ''})`);
      if (p.extraFood) segs.push(p.extraFood);
      detailParts.push(`食材：${segs.join('、')}`);
    } else if (!p.dishName && p.food) {
      detailParts.push(p.food);
    }
    detail = detailParts.join(' | ');
    subNote = isRealAllergyNote(p.allergyNote) ? `⚠️ ${p.allergyNote}` : p.allergyNote || '';
  } else if (type === 'urine') {
    icon = '💦';
    categoryLabel = '尿量';
    const isAlert =
      p.volume === '偏少' ||
      p.volume === '明显减少/无尿' ||
      p.color === '深黄/茶色' ||
      p.color === '异常色' ||
      p.state === '排尿哭闹';
    badgeClass = isAlert ? 'pill-red' : 'pill-blue';
    title = `${p.volume || '正常'}${p.color ? ` · ${p.color}` : ''}`;
    detail = p.state && p.state !== '无异常' ? `状态：${p.state}` : '';
    subNote = p.note || '';
  } else if (type === 'special') {
    icon = '🌟';
    categoryLabel = '特殊事项';
    badgeClass = 'pill-warm';
    title = `${p.category ? `[${p.category}] ` : ''}${p.title || '特殊事项'}`;
    detail = '';
    subNote = p.note || '';
  } else if (type === 'sleep') {
    icon = '😴';
    categoryLabel = '睡眠';
    badgeClass = p.sleepType === '上午觉' ? 'pill-warm' : p.sleepType === '下午觉' ? 'pill-green' : 'pill-blue';
    title = `${p.sleepType || '睡眠'} · ${formatDurationMin(p.durationMin)}`;
    const startStr = p.startTime ? formatTime(p.startTime) : timeText;
    const endStr = p.endTime ? formatTime(p.endTime) : '';
    detail = `${endStr ? `${startStr}~${endStr}` : startStr}${p.quality ? ` · ${p.quality}` : ''}`;
    subNote = p.note || '';
  } else if (type === 'poop') {
    icon = '💩';
    categoryLabel = '排便';
    const isAlert = p.consistency === '水样稀便' || p.consistency === '偏干硬' || p.color === '异常色';
    badgeClass = isAlert ? 'pill-red' : 'pill-green';
    title = `${p.consistency || '排便'}${p.color ? ` · ${p.color}` : ''}`;
    detail = p.amount ? `排便量：${p.amount}` : '';
    subNote = p.note || '';
  } else if (type === 'bath') {
    icon = '🧴';
    categoryLabel = '护理';
    badgeClass = 'pill-blue';
    const items = extractCareItems(p);
    title = items.length > 0 ? items.join(' · ') : '日常护理';
    const segs = [];
    if (p.waterTemp) segs.push(`水温 ${p.waterTemp}`);
    detail = segs.join(' · ');
    subNote = p.note || '';
  } else if (type === 'outdoor') {
    icon = '🌳';
    categoryLabel = '户外';
    badgeClass = 'pill-green';
    title = `${p.place || '户外'} · ${formatDurationMin(p.durationMin)}`;
    detail = `${p.weather ? `${p.weather} · ` : ''}${p.activity || ''}`.replace(/ · $/, '');
    subNote = p.note || '';
  } else if (type === 'health') {
    icon = '🌡️';
    categoryLabel = '体温/护理';
    const tempNum = Number(p.temperature);
    const cls = tempNum > 0 ? classifyTemp(tempNum) : null;
    badgeClass = cls && cls.level === 'normal' ? 'pill-green' : 'pill-red';
    title = tempNum > 0 ? `${tempNum.toFixed(1)}℃ · ${cls.label}` : '护理 / 用药';
    const segs = [];
    if (Array.isArray(p.symptoms) && p.symptoms.length > 0) segs.push(`症状：${p.symptoms.join('、')}`);
    if (p.medicine) segs.push(`用药：${p.medicine}${p.dosage ? ` ${p.dosage}` : ''}`);
    detail = segs.join(' · ');
    subNote = p.note || '';
  } else if (type === 'growth') {
    icon = '📏';
    categoryLabel = '生长';
    badgeClass = 'pill-green';
    title = '身高体重测量';
    const segs = [];
    if (p.heightCm) segs.push(`身高 ${p.heightCm}cm`);
    if (p.weightKg) segs.push(`体重 ${p.weightKg}kg`);
    if (p.headCm) segs.push(`头围 ${p.headCm}cm`);
    detail = segs.join(' · ');
    subNote = p.note || '';
  } else if (type === 'supplement') {
    icon = '💊';
    categoryLabel = '补剂';
    badgeClass = 'pill-green';
    title = p.name || '每日补剂';
    detail = p.dosage || '已打卡';
  } else if (type === 'early_ed') {
    icon = '🧩';
    categoryLabel = '早教';
    badgeClass = 'pill-warm';
    title = `${p.domain || '早教'}${p.title ? ` · ${p.title}` : ''}`;
    const segs = [];
    if (p.durationMin) segs.push(`${p.durationMin}分钟`);
    if (p.reaction) segs.push(`反应：${p.reaction}`);
    detail = segs.join(' · ');
    subNote = p.note || '';
  } else if (type === 'english') {
    icon = '🔤';
    categoryLabel = '英语';
    badgeClass = 'pill-blue';
    title = `${p.mode || '英语启蒙'}${p.durationMin ? ` · ${p.durationMin}分钟` : ''}`;
    const segs = [];
    if (p.resource) segs.push(p.resource);
    if (p.spokenWords) segs.push(`开口词：${p.spokenWords}`);
    detail = segs.join(' · ');
    subNote = p.note || '';
  }

  const photos = Array.isArray(p.photos) ? p.photos.filter(Boolean) : [];
  const searchText = [categoryLabel, title, detail, subNote, creatorRole].join(' ').toLowerCase();

  return {
    _id: r._id,
    type,
    recordTime: ts,
    dateKey,
    timeText,
    icon,
    categoryLabel,
    badgeClass,
    title,
    detail,
    subNote,
    photos,
    creatorRole,
    searchText
  };
}

function buildDayStatsText(rawItems) {
  let milkCount = 0;
  let dietCount = 0;
  let fruitCount = 0;
  let waterCount = 0;
  let sleepMin = 0;
  let outdoorMin = 0;
  const careSet = new Set();
  let poopCount = 0;
  let urineCount = 0;
  let specialCount = 0;
  let earlyCount = 0;
  let engMin = 0;
  let bookCount = 0;

  rawItems.forEach((r) => {
    const p = r.payload || {};
    if (r.type === 'milk') milkCount += 1;
    else if (r.type === 'diet') dietCount += 1;
    else if (r.type === 'fruit') fruitCount += 1;
    else if (r.type === 'water') waterCount += 1;
    else if (r.type === 'sleep') sleepMin += Number(p.durationMin) || 0;
    else if (r.type === 'outdoor') outdoorMin += Number(p.durationMin) || 0;
    else if (r.type === 'poop') poopCount += 1;
    else if (r.type === 'urine') urineCount += 1;
    else if (r.type === 'special') specialCount += 1;
    else if (r.type === 'early_ed') earlyCount += 1;
    else if (r.type === 'english') engMin += Number(p.durationMin) || 0;
    else if (r.type === 'reading') bookCount += Number(p.count) || 1;
    else if (r.type === 'bath') {
      extractCareItems(p).forEach((name) => careSet.add(name));
    }
  });

  const segs = [];
  if (milkCount > 0) segs.push(`喂奶${milkCount}次`);
  if (waterCount > 0) segs.push(`饮水${waterCount}次`);
  if (dietCount > 0) segs.push(`辅食${dietCount}顿`);
  if (fruitCount > 0) segs.push(`水果${fruitCount}次`);
  if (sleepMin > 0) segs.push(`睡眠${formatDurationMin(sleepMin)}`);
  if (outdoorMin > 0) segs.push(`户外${formatDurationMin(outdoorMin)}`);
  if (poopCount > 0) segs.push(`排便${poopCount}次`);
  if (urineCount > 0) segs.push(`尿量${urineCount}次`);
  if (careSet.size > 0) {
    segs.push(`护理(${Array.from(careSet).slice(0, 3).join('·')}${careSet.size > 3 ? '等' : ''})`);
  }
  if (specialCount > 0) segs.push(`特殊事项${specialCount}条`);
  if (earlyCount > 0) segs.push(`早教${earlyCount}次`);
  if (engMin > 0) segs.push(`英语${engMin}分`);
  if (bookCount > 0) segs.push(`绘本${bookCount}本`);
  return segs.join(' · ');
}

function buildCategoryOverviews(matchedEntries, now) {
  const byType = new Map();
  matchedEntries.forEach((entry) => {
    const type = entry.raw && entry.raw.type;
    if (!type) return;
    if (!byType.has(type)) byType.set(type, []);
    byType.get(type).push(entry);
  });

  const overviews = [];
  HISTORY_CATEGORIES.forEach((cat) => {
    if (cat.key === 'all') return;
    const list = byType.get(cat.key);
    if (!list || list.length === 0) return;

    const count = list.length;
    const daySet = new Set(list.map((e) => e.item.dateKey));
    const activeDays = Math.max(1, daySet.size);
    const latest = list[0];
    const latestDayShort =
      latest.item.dateKey === formatDate(now)
        ? '今天'
        : latest.item.dateKey === formatDate(startOfLocalDay(now) - 86400000)
          ? '昨天'
          : latest.item.dateKey.slice(5);
    const latestText = `最近 ${latestDayShort} ${latest.item.timeText}`;

    let metricText = `${count}次`;
    let subMetric = '';
    let hasAlert = false;

    if (cat.key === 'milk' || cat.key === 'water') {
      const totalMl = list.reduce((s, e) => s + (Number(e.raw.payload && e.raw.payload.amountMl) || 0), 0);
      metricText = `${count}次`;
      subMetric = totalMl > 0 ? `共 ${totalMl}ml` : activeDays > 1 ? `${activeDays}天有记录` : '今日记录';
    } else if (cat.key === 'diet') {
      const newFoods = list.filter((e) => e.raw.payload && e.raw.payload.isNewFood).length;
      const allergies = list.filter((e) => e.raw.payload && isRealAllergyNote(e.raw.payload.allergyNote)).length;
      metricText = `${count}顿`;
      if (allergies > 0) {
        subMetric = `过敏观察 ${allergies}次`;
        hasAlert = true;
      } else if (newFoods > 0) {
        subMetric = `含新食材 ${newFoods}次`;
      } else {
        subMetric = activeDays > 1 ? `${activeDays}天 · 日均${(count / activeDays).toFixed(1)}顿` : latest.item.title;
      }
    } else if (cat.key === 'fruit') {
      const names = Array.from(
        new Set(list.map((e) => (e.raw.payload && e.raw.payload.fruitName) || '').filter(Boolean))
      );
      metricText = `${count}次`;
      subMetric = names.length > 0 ? names.slice(0, 3).join('、') : `${activeDays}天有记录`;
    } else if (cat.key === 'sleep') {
      const totalMin = list.reduce((s, e) => s + (Number(e.raw.payload && e.raw.payload.durationMin) || 0), 0);
      metricText = totalMin > 0 ? formatCompactDurationMin(totalMin) : `${count}段`;
      subMetric =
        activeDays > 1 && totalMin > 0
          ? `${count}段 · 日均${formatCompactDurationMin(totalMin / activeDays)}`
          : `共 ${count} 段睡眠`;
    } else if (cat.key === 'poop') {
      const alerts = list.filter((e) => {
        const p = e.raw.payload || {};
        return p.consistency === '水样稀便' || p.consistency === '偏干硬' || p.color === '异常色';
      }).length;
      metricText = `${count}次`;
      if (alerts > 0) {
        subMetric = `需观察 ${alerts}次`;
        hasAlert = true;
      } else {
        subMetric = latest.item.title || '性状正常';
      }
    } else if (cat.key === 'urine') {
      const alerts = list.filter((e) => {
        const p = e.raw.payload || {};
        return p.volume === '偏少' || p.volume === '明显减少/无尿' || p.color === '深黄/茶色' || p.color === '异常色';
      }).length;
      metricText = `${count}次`;
      if (alerts > 0) {
        subMetric = `需观察 ${alerts}次`;
        hasAlert = true;
      } else {
        subMetric = latest.item.title || '排尿正常';
      }
    } else if (cat.key === 'bath') {
      const itemSet = new Set();
      list.forEach((e) => extractCareItems(e.raw.payload).forEach((n) => itemSet.add(n)));
      metricText = `${count}次`;
      subMetric = itemSet.size > 0 ? Array.from(itemSet).slice(0, 3).join('·') : '日常护理';
    } else if (cat.key === 'outdoor') {
      const totalMin = list.reduce((s, e) => s + (Number(e.raw.payload && e.raw.payload.durationMin) || 0), 0);
      metricText = totalMin > 0 ? formatCompactDurationMin(totalMin) : `${count}次`;
      subMetric =
        activeDays > 1 && totalMin > 0
          ? `${count}次 · 日均${Math.round(totalMin / activeDays)}分`
          : `外出 ${count} 次`;
    } else if (cat.key === 'visit') {
      metricText = `${count}次`;
      subMetric = latest.item.title || '医院就诊';
    } else if (cat.key === 'health') {
      const temps = list.map((e) => Number(e.raw.payload && e.raw.payload.temperature) || 0).filter((t) => t > 0);
      const maxTemp = temps.length > 0 ? Math.max(...temps) : 0;
      const medCount = list.filter((e) => e.raw.payload && e.raw.payload.medicine).length;
      metricText = `${count}条`;
      if (maxTemp >= 37.5) {
        subMetric = `最高 ${maxTemp.toFixed(1)}℃`;
        hasAlert = true;
      } else if (medCount > 0) {
        subMetric = `用药 ${medCount}次`;
      } else {
        subMetric = maxTemp > 0 ? `最高 ${maxTemp.toFixed(1)}℃` : latest.item.title;
      }
    } else if (cat.key === 'growth') {
      const p = latest.raw.payload || {};
      const parts = [];
      if (p.heightCm) parts.push(`${p.heightCm}cm`);
      if (p.weightKg) parts.push(`${p.weightKg}kg`);
      metricText = `${count}次`;
      subMetric = parts.length > 0 ? `最新 ${parts.join(' / ')}` : '生长测量';
    } else if (cat.key === 'supplement') {
      const names = Array.from(
        new Set(list.map((e) => (e.raw.payload && e.raw.payload.name) || '').filter(Boolean))
      );
      metricText = `${count}次`;
      subMetric = names.length > 0 ? names.slice(0, 2).join('、') : '补剂打卡';
    } else if (cat.key === 'special') {
      metricText = `${count}条`;
      subMetric = latest.item.title || '特殊事项';
    } else if (cat.key === 'early_ed') {
      const totalMin = list.reduce((s, e) => s + (Number(e.raw.payload && e.raw.payload.durationMin) || 0), 0);
      metricText = `${count}次`;
      subMetric = totalMin > 0 ? `累计 ${formatCompactDurationMin(totalMin)}` : latest.item.title;
    } else if (cat.key === 'english') {
      const totalMin = list.reduce((s, e) => s + (Number(e.raw.payload && e.raw.payload.durationMin) || 0), 0);
      metricText = totalMin > 0 ? formatCompactDurationMin(totalMin) : `${count}次`;
      subMetric = `${count}次 · ${activeDays}天`;
    } else if (cat.key === 'reading') {
      const totalBooks = list.reduce((s, e) => s + Math.max(1, Number(e.raw.payload && e.raw.payload.count) || 1), 0);
      metricText = `${totalBooks}本`;
      subMetric = `共读 ${count} 次`;
    }

    overviews.push({
      key: cat.key,
      label: cat.label,
      icon: cat.icon,
      count,
      activeDays,
      metricText,
      subMetric,
      latestText,
      hasAlert
    });
  });

  return overviews;
}

function groupHistoryRecords(records, options) {
  const opts = options || {};
  const now = opts.nowTs || Date.now();
  const range = opts.range || 'all';
  const category = opts.category || 'all';
  const roleFilter = opts.role || 'all';
  const keyword = String(opts.keyword || '').trim().toLowerCase();
  const specificDate = opts.date || '';
  const startDate = opts.startDate || '';
  const endDate = opts.endDate || '';
  const limit = Number(opts.limit) > 0 ? Number(opts.limit) : 0;

  const todayStart = startOfLocalDay(now);
  const minTs =
    range === 'today'
      ? todayStart
      : range === '7d'
        ? todayStart - 6 * 86400000
        : range === '30d'
          ? todayStart - 29 * 86400000
          : 0;

  const sorted = (records || [])
    .slice()
    .sort((a, b) => (Number(b.recordTime) || 0) - (Number(a.recordTime) || 0));

  const roleSet = new Set();
  const matchedEntries = [];

  sorted.forEach((r) => {
    const rRole = (r && r.creatorRole) || '家人';
    roleSet.add(rRole);

    const ts =
      r.type === 'sleep' ? Number((r.payload && r.payload.endTime) || r.recordTime) || 0 : Number(r.recordTime) || 0;
    const dStr = formatDate(ts);
    if (range === 'date' && specificDate) {
      if (dStr !== specificDate) return;
    } else if (range === 'custom' && startDate && endDate) {
      if (dStr < startDate || dStr > endDate) return;
    } else if (minTs > 0 && ts < minTs) {
      return;
    }

    if (category !== 'all' && r.type !== category) {
      return;
    }

    if (roleFilter !== 'all' && rRole !== roleFilter) {
      return;
    }

    const item = formatHistoryItem(r);
    if (keyword && !item.searchText.includes(keyword)) {
      return;
    }

    matchedEntries.push({ raw: r, item });
  });

  const totalCount = matchedEntries.length;
  const visibleEntries = limit > 0 ? matchedEntries.slice(0, limit) : matchedEntries;
  const groupMap = new Map();

  visibleEntries.forEach(({ raw, item }) => {
    if (!groupMap.has(item.dateKey)) {
      groupMap.set(item.dateKey, {
        dateKey: item.dateKey,
        dateLabel: getDateRangeLabel(item.dateKey, now),
        rawItems: [],
        items: []
      });
    }
    const grp = groupMap.get(item.dateKey);
    grp.rawItems.push(raw);
    grp.items.push(item);
  });

  const groups = Array.from(groupMap.values()).map((g) => ({
    dateKey: g.dateKey,
    dateLabel: g.dateLabel,
    count: g.items.length,
    dayStatsText: buildDayStatsText(g.rawItems),
    items: g.items
  }));

  const categoryOverviews = category === 'all' ? buildCategoryOverviews(matchedEntries, now) : [];

  return {
    totalCount,
    visibleCount: visibleEntries.length,
    hasMore: limit > 0 && totalCount > limit,
    remaining: limit > 0 ? Math.max(0, totalCount - limit) : 0,
    availableRoles: Array.from(roleSet),
    categoryOverviews,
    groups
  };
}

function formatDeltaBadge(curVal, prevVal, unit) {
  if (prevVal <= 0 && curVal <= 0) return { text: '', trend: 'flat' };
  const diff = Math.round(curVal - prevVal);
  if (diff === 0) return { text: '与上期持平', trend: 'flat' };
  const sign = diff > 0 ? '↑ +' : '↓ ';
  return {
    text: `${sign}${diff}${unit || ''}`,
    trend: diff > 0 ? 'up' : 'down'
  };
}

function getRecordEffectiveTime(r) {
  if (!r) return 0;
  if (r.type === 'sleep') {
    return Number((r.payload && r.payload.endTime) || r.recordTime) || 0;
  }
  return Number(r.recordTime) || 0;
}

function calcQuickPeriodMetrics(records, startTs, endExclusiveTs, isSingleDay) {
  const list = (records || []).filter((r) => {
    const ts = getRecordEffectiveTime(r);
    return ts >= startTs && ts < endExclusiveTs;
  });
  const activeDays = new Set(list.map((r) => formatDate(getRecordEffectiveTime(r)))).size;
  const divisor = Math.max(1, isSingleDay ? 1 : activeDays || 1);

  const outdoorMin = list
    .filter((r) => r.type === 'outdoor')
    .reduce((s, r) => s + (Number(r.payload && r.payload.durationMin) || 0), 0);
  const englishMin = list
    .filter((r) => r.type === 'english')
    .reduce((s, r) => s + (Number(r.payload && r.payload.durationMin) || 0), 0);
  const readingBooks = list
    .filter((r) => r.type === 'reading')
    .reduce((s, r) => s + (Number(r.payload && r.payload.count) || 1), 0);

  return {
    totalRecords: list.length,
    outdoorAvgDailyMin: isSingleDay ? outdoorMin : Math.round(outdoorMin / divisor),
    englishAvgDailyMin: isSingleDay ? englishMin : Math.round(englishMin / divisor),
    readingBooks
  };
}

function buildPeriodSummary(records, baby, periodKey, nowTs, periodOffset) {
  const now = nowTs || Date.now();
  const offset = Math.max(0, Number(periodOffset) || 0);
  const key = periodKey === 'today' || periodKey === 'month' ? periodKey : 'week';
  const totalDays = key === 'today' ? 1 : key === 'week' ? 7 : 30;
  const todayStart = startOfLocalDay(now);
  const endExclusiveTs = todayStart + 86400000 - offset * totalDays * 86400000;
  const startTs = endExclusiveTs - totalDays * 86400000;
  const endDisplayTs = endExclusiveTs - 1;
  const startDate = formatDate(startTs);
  const endDate = formatDate(endDisplayTs);
  const rangeText =
    key === 'today'
      ? endDate
      : startDate.slice(0, 4) === endDate.slice(0, 4)
        ? `${startDate.replace(/-/g, '/')} ~ ${endDate.slice(5).replace(/-/g, '/')}`
        : `${startDate} ~ ${endDate}`;

  let periodLabel = '';
  let shortPeriodLabel = '';
  let periodSubLabel = '';
  if (key === 'today') {
    shortPeriodLabel = offset === 0 ? '今日小结' : offset === 1 ? '昨日小结' : `${offset}天前小结`;
    periodLabel = shortPeriodLabel;
  } else if (key === 'week') {
    shortPeriodLabel = offset === 0 ? '本周小结' : offset === 1 ? '上周小结' : `${offset}周前小结`;
    periodSubLabel = offset === 0 ? '近7天' : offset === 1 ? '前7天' : '7天';
    periodLabel = offset === 0 ? '本周小结（近7天）' : offset === 1 ? '上周小结（前7天）' : `${offset}周前小结`;
  } else {
    shortPeriodLabel = offset === 0 ? '本月小结' : offset === 1 ? '上月小结' : `${offset}月前小结`;
    periodSubLabel = offset === 0 ? '近30天' : offset === 1 ? '前30天' : '30天';
    periodLabel = offset === 0 ? '本月小结（近30天）' : offset === 1 ? '上月小结（前30天）' : `${offset}月前小结`;
  }

  const sortedAll = (records || [])
    .slice()
    .sort((a, b) => (Number(b.recordTime) || 0) - (Number(a.recordTime) || 0));

  const periodRecords = sortedAll.filter((r) => {
    const ts = getRecordEffectiveTime(r);
    return ts >= startTs && ts < endExclusiveTs;
  });
  const activeDaySet = new Set(periodRecords.map((r) => formatDate(getRecordEffectiveTime(r))));
  const activeDays = activeDaySet.size;
  const avgDivisor = Math.max(1, key === 'today' ? 1 : activeDays || 1);

  // 上一周期快速指标（用于环比对比）
  const prevMetrics = calcQuickPeriodMetrics(
    sortedAll,
    startTs - totalDays * 86400000,
    startTs,
    key === 'today'
  );

  // 全家协同贡献统计
  const roleCountMap = {};
  periodRecords.forEach((r) => {
    const role = (r && r.creatorRole) || '家人';
    roleCountMap[role] = (roleCountMap[role] || 0) + 1;
  });
  const contributors = Object.keys(roleCountMap)
    .map((role) => ({ role, count: roleCountMap[role] }))
    .sort((a, b) => b.count - a.count);

  // 1. 饮食汇总（五大类 + 量化食欲 + 三级去重归类）
  const diets = periodRecords.filter((r) => r.type === 'diet');
  let meatCount = 0;
  let seafoodCount = 0;
  let eggCount = 0;
  let vegCount = 0;
  let stapleCount = 0;
  let goodAppetiteCount = 0;
  let newFoodCount = 0;
  let allergyCount = 0;
  const subCatMap = {};
  const uniqueFoodSet = new Set();

  diets.forEach((r) => {
    const p = r.payload || {};
    if (hasDietCategory(p, 'meat')) meatCount += 1;
    if (hasDietCategory(p, 'seafood')) seafoodCount += 1;
    if (hasDietCategory(p, 'egg')) eggCount += 1;
    if (hasDietCategory(p, 'veg')) vegCount += 1;
    if (hasDietCategory(p, 'staple')) stapleCount += 1;
    if (isGoodAppetite(p.appetite)) goodAppetiteCount += 1;
    if (p.isNewFood) newFoodCount += 1;
    if (isRealAllergyNote(p.allergyNote)) allergyCount += 1;

    extractDietClassifiedItems(p).forEach((it) => {
      uniqueFoodSet.add(it.canonical);
      if (!subCatMap[it.subCat]) {
        subCatMap[it.subCat] = { subCat: it.subCat, count: 0, foods: new Set() };
      }
      subCatMap[it.subCat].count += 1;
      subCatMap[it.subCat].foods.add(it.canonical);
    });
  });
  const goodAppetiteRate = diets.length > 0 ? Math.round((goodAppetiteCount / diets.length) * 100) : 0;
  const subCategories = Object.values(subCatMap)
    .map((x) => ({
      subCat: x.subCat,
      count: x.count,
      foodsText: Array.from(x.foods).slice(0, 4).join('、')
    }))
    .sort((a, b) => b.count - a.count);

  // 2. 睡眠汇总（口径与健康页统一：使用平均夜觉 / 日均小睡替代易虚高的安稳占比）
  const sleeps = periodRecords.filter((r) => r.type === 'sleep');
  let sleepTotalMin = 0;
  let morningMin = 0;
  let afternoonMin = 0;
  let nightMin = 0;
  const sleepDaySet = new Set();
  sleeps.forEach((r) => {
    const p = r.payload || {};
    const mins = Number(p.durationMin) || 0;
    sleepTotalMin += mins;
    sleepDaySet.add(formatDate(p.endTime || r.recordTime));
    if (p.sleepType === '夜觉') nightMin += mins;
    else if (p.sleepType === '上午觉') morningMin += mins;
    else if (p.sleepType === '下午觉') afternoonMin += mins;
    else {
      const h = new Date(p.startTime || r.recordTime).getHours();
      if (h < 12) morningMin += mins;
      else afternoonMin += mins;
    }
  });
  const sleepAvgMin = sleepDaySet.size > 0 ? Math.round(sleepTotalMin / sleepDaySet.size) : 0;
  const sleepRhythm = summarizeSleepRhythm(sortedAll, {
    endTs: endDisplayTs,
    days: totalDays,
    excludeToday: key !== 'today' && formatDate(endDisplayTs) === formatDate(now)
  });

  // 3. 排便汇总
  const poops = periodRecords.filter((r) => r.type === 'poop');
  const poopAlertCount = poops.filter((r) => {
    const p = r.payload || {};
    return p.consistency === '水样稀便' || p.consistency === '偏干硬' || p.color === '异常色';
  }).length;

  // 4. 日常护理汇总
  const baths = periodRecords.filter((r) => r.type === 'bath');
  let bathCount = 0;
  let brushCount = 0;
  let nailCount = 0;
  let lotionCount = 0;
  baths.forEach((r) => {
    const items = extractCareItems(r.payload);
    if (items.includes('洗澡')) bathCount += 1;
    if (items.includes('刷牙')) brushCount += 1;
    if (items.includes('剪指甲')) nailCount += 1;
    if (items.includes('保湿')) lotionCount += 1;
  });

  // 5. 户外汇总
  const outdoors = periodRecords.filter((r) => r.type === 'outdoor');
  let outdoorTotalMin = 0;
  const outdoorDayMap = {};
  outdoors.forEach((r) => {
    const mins = Number(r.payload && r.payload.durationMin) || 0;
    outdoorTotalMin += mins;
    const dKey = formatDate(r.recordTime);
    outdoorDayMap[dKey] = (outdoorDayMap[dKey] || 0) + mins;
  });
  const outdoorGoal = config.OUTDOOR_DAILY_GOAL_MIN || 120;
  const outdoorGoalDays = Object.values(outdoorDayMap).filter((m) => m >= outdoorGoal).length;
  const outdoorAvgDailyMin = key === 'today' ? outdoorTotalMin : Math.round(outdoorTotalMin / avgDivisor);
  const outdoorPct = Math.min(100, Math.round((outdoorAvgDailyMin / outdoorGoal) * 100));

  // 6. 早教汇总（五大能区）
  const earlies = periodRecords.filter((r) => r.type === 'early_ed');
  const domainCounts = {};
  config.EARLY_ED_DOMAINS.forEach((d) => {
    domainCounts[d] = 0;
  });
  earlies.forEach((r) => {
    const dom = r.payload && r.payload.domain;
    if (dom && Object.prototype.hasOwnProperty.call(domainCounts, dom)) {
      domainCounts[dom] += 1;
    }
  });
  const maxDomainCount = Math.max(1, ...Object.values(domainCounts));
  const domains = config.EARLY_ED_DOMAINS.map((name) => ({
    name,
    count: domainCounts[name],
    pct: Math.round((domainCounts[name] / maxDomainCount) * 100)
  }));
  const weakestDomainObj = domains.slice().sort((a, b) => a.count - b.count)[0];
  const weakestDomain = weakestDomainObj ? weakestDomainObj.name : '';

  // 7. 英语启蒙汇总
  const englishes = periodRecords.filter((r) => r.type === 'english');
  let englishTotalMin = 0;
  const engDayMap = {};
  const wordSet = new Set();
  englishes.forEach((r) => {
    const p = r.payload || {};
    const mins = Number(p.durationMin) || 0;
    englishTotalMin += mins;
    const dKey = formatDate(r.recordTime);
    engDayMap[dKey] = (engDayMap[dKey] || 0) + mins;
    if (p.spokenWords) {
      String(p.spokenWords)
        .split(/[,，、/\s]+/)
        .map((w) => w.trim())
        .filter(Boolean)
        .forEach((w) => wordSet.add(w));
    }
  });
  const engGoal =
    (storage.getEnglishDailyGoalMin && storage.getEnglishDailyGoalMin()) ||
    config.ENGLISH_DAILY_GOAL_MIN ||
    20;
  const englishGoalDays = Object.values(engDayMap).filter((m) => m >= engGoal).length;
  const englishAvgDailyMin = key === 'today' ? englishTotalMin : Math.round(englishTotalMin / avgDivisor);

  // 8. 体温用药与补剂
  const healths = periodRecords.filter((r) => r.type === 'health');
  let feverCount = 0;
  let medCount = 0;
  let maxTemp = 0;
  healths.forEach((r) => {
    const p = r.payload || {};
    const t = Number(p.temperature) || 0;
    if (t >= 37.3) feverCount += 1;
    if (t > maxTemp) maxTemp = t;
    if (p.medicine) medCount += 1;
  });
  const supps = periodRecords.filter((r) => r.type === 'supplement');

  // 9. 生长最新快照（从全量记录里取最近一次）
  const allGrowths = sortedAll.filter((r) => r.type === 'growth');
  const latestGrowth = allGrowths[0];
  let growthLatestText = '暂未记录身高体重';
  if (latestGrowth && latestGrowth.payload) {
    const segs = [];
    if (latestGrowth.payload.heightCm) segs.push(`身高 ${latestGrowth.payload.heightCm}cm`);
    if (latestGrowth.payload.weightKg) segs.push(`体重 ${latestGrowth.payload.weightKg}kg`);
    if (segs.length > 0) growthLatestText = `${segs.join(' · ')}（${formatDate(latestGrowth.recordTime)}）`;
  }

  // 10. 亮点与建议生成
  const highlights = [];
  const suggestions = [];

  if (diets.length > 0 && goodAppetiteRate >= 70) {
    highlights.push(`饮食食欲很棒：共记 ${diets.length} 顿，吃过 ${uniqueFoodSet.size} 种食材，2/3以上占比 ${goodAppetiteRate}%`);
  }
  if (outdoorAvgDailyMin >= outdoorGoal) {
    highlights.push(`户外自然光达标：日均 ${outdoorAvgDailyMin} 分钟（目标 ${outdoorGoal} 分钟）`);
  } else if (outdoors.length > 0) {
    suggestions.push(`户外日均 ${outdoorAvgDailyMin} 分钟，可尽量分上下午多晒自然光凑足每日 2 小时`);
  } else {
    suggestions.push('本期暂未记录户外活动，天气合适时记得带宝宝出门晒太阳保护视力');
  }

  if (englishTotalMin > 0) {
    highlights.push(`英语磨耳朵累计 ${englishTotalMin} 分钟${wordSet.size > 0 ? `，开口新词 ${wordSet.size} 个` : ''}`);
  }
  if (earlies.length > 0) {
    highlights.push(`完成早教互动 ${earlies.length} 次`);
    if (weakestDomainObj && weakestDomainObj.count === 0) {
      suggestions.push(`早教「${weakestDomain}」本期尚未涉及，下次可优先挑选该能区小游戏`);
    }
  } else {
    suggestions.push('本期暂无早教打卡，可在“启蒙”页按月龄挑 1 个 10 分钟小游戏陪玩');
  }

  if (diets.length > 0 && (vegCount === 0 || (meatCount === 0 && seafoodCount === 0 && eggCount === 0) || stapleCount === 0)) {
    const missing = [
      meatCount === 0 && seafoodCount === 0 && eggCount === 0 ? '肉禽海鲜蛋' : '',
      vegCount === 0 ? '蔬菜' : '',
      stapleCount === 0 ? '主食' : ''
    ].filter(Boolean);
    suggestions.push(`饮食结构中${missing.join('、')}偏少，下一餐可均衡补充`);
  }

  if (poopAlertCount > 0) {
    suggestions.push(`排便中有 ${poopAlertCount} 次偏稀或偏干记录，注意观察宝宝精神状态与多补温水`);
  }
  if (feverCount > 0) {
    suggestions.push(`记录到 ${feverCount} 次发热（最高 ${maxTemp.toFixed(1)}℃），若持续高热或精神差请及时就医`);
  }

  const milks = periodRecords.filter((r) => r.type === 'milk');
  const milkTotalMl = milks.reduce((s, r) => s + (Number(r.payload && r.payload.amountMl) || 0), 0);
  const fruits = periodRecords.filter((r) => r.type === 'fruit');
  const waters = periodRecords.filter((r) => r.type === 'water');
  const waterTotalMl = waters.reduce((s, r) => s + (Number(r.payload && r.payload.amountMl) || 0), 0);
  const visits = periodRecords.filter((r) => r.type === 'visit');
  const urines = periodRecords.filter((r) => r.type === 'urine');
  const urineAlertCount = urines.filter((r) => {
    const p = r.payload || {};
    return (
      p.volume === '偏少' ||
      p.volume === '明显减少/无尿' ||
      p.color === '深黄/茶色' ||
      p.color === '异常色' ||
      p.state === '排尿哭闹'
    );
  }).length;
  const specials = periodRecords
    .filter((r) => r.type === 'special')
    .map((r) => {
      const p = r.payload || {};
      return {
        _id: r._id,
        category: p.category || '其他事项',
        title: p.title || '特殊事项',
        note: p.note || '',
        dateText: formatDate(r.recordTime).slice(5)
      };
    });
  const periodAllergies = [];
  diets.forEach((r) => {
    const p = r.payload || {};
    if (isRealAllergyNote(p.allergyNote)) {
      periodAllergies.push({
        food: p.dishName || p.food || '辅食',
        note: p.allergyNote,
        dateText: formatDate(r.recordTime).slice(5)
      });
    }
  });
  fruits.forEach((r) => {
    const p = r.payload || {};
    if (p.reaction === '需观察过敏') {
      periodAllergies.push({
        food: p.fruitName || '水果',
        note: p.note || '需观察过敏',
        dateText: formatDate(r.recordTime).slice(5)
      });
    }
  });

  // 绘本共读汇总
  const readings = periodRecords.filter((r) => r.type === 'reading');
  let readingTotalBooks = 0;
  const bookCountMap = {};
  readings.forEach((r) => {
    const p = r.payload || {};
    const cnt = Number(p.count) || 1;
    readingTotalBooks += cnt;
    const title = String(p.bookTitle || '').trim();
    if (title) {
      bookCountMap[title] = (bookCountMap[title] || 0) + cnt;
    }
  });
  const uniqueBookCount = Object.keys(bookCountMap).length;
  const topBookEntry = Object.entries(bookCountMap).sort((a, b) => b[1] - a[1])[0];
  const topBookText = topBookEntry ? `${topBookEntry[0]}（${topBookEntry[1]}次）` : '';

  if (readingTotalBooks > 0) {
    highlights.push(`亲子绘本共读 ${readingTotalBooks} 本${uniqueBookCount > 0 ? `，点亮 ${uniqueBookCount} 本书目` : ''}`);
  }

  const outdoorDelta = formatDeltaBadge(outdoorAvgDailyMin, prevMetrics.outdoorAvgDailyMin, '分');
  const englishDelta = formatDeltaBadge(englishAvgDailyMin, prevMetrics.englishAvgDailyMin, '分');
  const readingDelta = formatDeltaBadge(readingTotalBooks, prevMetrics.readingBooks, '本');
  const recordsDelta = formatDeltaBadge(periodRecords.length, prevMetrics.totalRecords, '条');

  if (highlights.length === 0) {
    highlights.push(periodRecords.length > 0 ? `本期全家协同共记 ${periodRecords.length} 条成长点滴` : '开始记录宝宝今天的饮食、睡眠和户外吧');
  }

  const babyName = (baby && baby.name) || '宝宝';
  const ageText = calcBabyAge(baby && baby.birthDate, endDisplayTs).text;
  const contribText = contributors.map((c) => `${c.role}${c.count}条`).join(' · ');

  const shareLines = [
    `【${babyName} · ${periodLabel}】(${rangeText})`,
    `年龄：${ageText} | 记录 ${periodRecords.length} 条${contribText ? `（${contribText}）` : ''}`,
    `🍼 奶量：${milks.length} 次${milkTotalMl > 0 ? `共 ${milkTotalMl}ml` : ''} | 💧 饮水：${waters.length} 次${waterTotalMl > 0 ? `(${waterTotalMl}ml)` : ''}`,
    `🍚 辅食：${diets.length} 顿（大部吃完率 ${goodAppetiteRate}%，肉禽${meatCount}/海鲜${seafoodCount}/蛋${eggCount}/菜${vegCount}/主食${stapleCount}，食材${uniqueFoodSet.size}种）${fruits.length > 0 ? ` | 🍓 水果 ${fruits.length} 次` : ''}`,
    `😴 睡眠：${sleeps.length} 次，日均 ${sleepAvgMin > 0 ? formatDurationMin(sleepAvgMin) : '暂无'}${sleepRhythm.avgNightMin > 0 || sleepRhythm.dailyActiveDays > 0 ? `（平均夜觉 ${sleepRhythm.avgNightText} · 日均小睡 ${sleepRhythm.avgNapDurationText}）` : ''}`,
    `🌳 户外：${outdoors.length} 次，日均 ${outdoorAvgDailyMin} 分钟（达标 ${outdoorGoalDays} 天）`,
    `🧴 护理：共 ${baths.length} 次（刷牙 ${brushCount}、洗澡 ${bathCount}、剪指甲 ${nailCount}）`,
    urines.length > 0 ? `💦 尿量：记录 ${urines.length} 次${urineAlertCount > 0 ? `（偏少/异常 ${urineAlertCount} 次）` : '（均正常）'}` : '',
    specials.length > 0 ? `🌟 特殊事项：${specials.slice(0, 3).map((s) => s.title).join('；')}` : '',
    `🧩 早教：${earlies.length} 次 | 📚 绘本：${readingTotalBooks} 本 | 🔤 英语：累计 ${englishTotalMin} 分钟`,
    `💡 亮点：${highlights[0]}`
  ].filter(Boolean);

  const routineInsight =
    key === 'week'
      ? analyzeRoutineRhythm(records, baby, { endTs: endDisplayTs })
      : null;

  return {
    periodKey: key,
    periodOffset: offset,
    periodLabel,
    shortPeriodLabel,
    periodSubLabel,
    rangeText,
    startDate,
    endDate,
    endDisplayTs,
    totalDays,
    activeDays,
    totalRecords: periodRecords.length,
    recordsDelta,
    contributors,
    babyName,
    ageText,
    routineInsight,
    diet: {
      mealCount: diets.length,
      meatCount,
      seafoodCount,
      eggCount,
      vegCount,
      stapleCount,
      uniqueFoodCount: uniqueFoodSet.size,
      subCategories: subCategories.slice(0, 6),
      goodAppetiteRate,
      newFoodCount,
      allergyCount
    },
    sleep: {
      count: sleeps.length,
      totalMin: sleepTotalMin,
      avgDailyText: sleepAvgMin > 0 ? formatDurationMin(sleepAvgMin) : '暂无',
      avgNightMin: sleepRhythm.avgNightMin,
      avgNightText: sleepRhythm.avgNightText,
      avgNapMinPerDay: sleepRhythm.avgNapMinPerDay,
      avgNapDurationText: sleepRhythm.avgNapDurationText,
      avgBedtimeText: sleepRhythm.avgBedtimeText,
      avgWakeText: sleepRhythm.avgWakeText,
      morningText: morningMin > 0 ? formatDurationMin(morningMin) : '0分',
      afternoonText: afternoonMin > 0 ? formatDurationMin(afternoonMin) : '0分',
      nightText: nightMin > 0 ? formatDurationMin(nightMin) : '0分'
    },
    poop: {
      count: poops.length,
      alertCount: poopAlertCount
    },
    urine: {
      count: urines.length,
      alertCount: urineAlertCount
    },
    specials,
    allergies: periodAllergies,
    bath: {
      totalCount: baths.length,
      bathCount,
      brushCount,
      nailCount,
      lotionCount
    },
    outdoor: {
      count: outdoors.length,
      totalMin: outdoorTotalMin,
      avgDailyMin: outdoorAvgDailyMin,
      goalMin: outdoorGoal,
      goalDays: outdoorGoalDays,
      pct: outdoorPct,
      delta: outdoorDelta
    },
    earlyEd: {
      count: earlies.length,
      domains,
      weakestDomain
    },
    reading: {
      count: readings.length,
      totalBooks: readingTotalBooks,
      uniqueBooks: uniqueBookCount,
      topBookText,
      delta: readingDelta
    },
    english: {
      count: englishes.length,
      totalMin: englishTotalMin,
      avgDailyMin: englishAvgDailyMin,
      goalMin: engGoal,
      goalDays: englishGoalDays,
      spokenWords: Array.from(wordSet),
      delta: englishDelta
    },
    health: {
      feverCount,
      medCount,
      visitCount: visits.length,
      maxTempText: maxTemp > 0 ? `${maxTemp.toFixed(1)}℃` : '无发热',
      suppCount: supps.length
    },
    milk: {
      count: milks.length,
      totalMl: milkTotalMl
    },
    fruit: {
      count: fruits.length
    },
    water: {
      count: waters.length,
      totalMl: waterTotalMl
    },
    growth: {
      latestText: growthLatestText,
      recordCount: periodRecords.filter((r) => r.type === 'growth').length
    },
    highlights,
    suggestions,
    shareText: shareLines.join('\n')
  };
}

function formatClockFromMins(avgMin) {
  const m = ((Math.round(avgMin) % 1440) + 1440) % 1440;
  const hh = String(Math.floor(m / 60)).padStart(2, '0');
  const mm = String(m % 60).padStart(2, '0');
  return `${hh}:${mm}`;
}

function formatCompactDurationMin(mins) {
  const total = Math.max(0, Math.round(Number(mins) || 0));
  const h = Math.floor(total / 60);
  const m = total % 60;
  if (h > 0 && m > 0) return `${h}h${m}m`;
  if (h > 0) return `${h}h`;
  return `${m}m`;
}

/**
 * 根据入睡与醒来时间推断睡眠类型（夜觉 / 上午觉 / 下午觉）
 */
function inferSleepType(startTs, endTs) {
  const st = Number(startTs) || 0;
  if (!st) return '下午觉';
  const et = Number(endTs) || 0;
  const durMin = et > st ? Math.round((et - st) / 60000) : 0;
  const sd = new Date(st);
  const startMin = sd.getHours() * 60 + sd.getMinutes();
  const ed = et > st ? new Date(et) : sd;
  const endMin = ed.getHours() * 60 + ed.getMinutes();
  const crossesMidnight = et > st && formatDate(st) !== formatDate(et);

  if (
    durMin >= 360 ||
    crossesMidnight ||
    startMin >= 20 * 60 ||
    startMin < 6 * 60 ||
    (startMin >= 19 * 60 && endMin >= 22 * 60)
  ) {
    return '夜觉';
  }
  return startMin < 12 * 60 ? '上午觉' : '下午觉';
}

function isNightSleepRecord(seg) {
  if (
    seg.durMin >= 360 ||
    seg.crossesMidnight ||
    seg.startMin >= 20 * 60 ||
    seg.startMin < 5 * 60 ||
    (seg.startMin >= 19 * 60 && seg.endMin >= 22 * 60)
  ) {
    return true;
  }
  if (seg.sleepType === '夜觉' && (seg.startMin >= 18 * 60 || seg.startMin < 8 * 60)) {
    return true;
  }
  return false;
}

/**
 * 统一计算近 N 天作息节律指标：
 * - 平均入睡 / 平均起床：按「同晚（以中午 12:00 切分）」聚合，相邻夜觉间隔 <= 2 小时合并为同一轮夜觉，
 *   每晚仅取最早入睡（限定 18:00~次日 02:00）与最晚起床（限定 04:00~12:00）
 * - 日均小睡 / 7天日均总睡眠：优先统计过去 N 个已结束完整自然日（不含未过完的今天，无历史数据时兜底含今天）；
 *   同日相邻小睡间隔 <= 30 分钟合并计为 1 次小睡
 */
function summarizeSleepRhythm(records, options) {
  const opts = options || {};
  const endTs = opts.endTs || Date.now();
  const days = Math.max(1, Number(opts.days) || 7);
  const nightMergeGapMs = (opts.nightMergeGapMin != null ? Number(opts.nightMergeGapMin) : 120) * 60000;
  const napMergeGapMs = (opts.napMergeGapMin != null ? Number(opts.napMergeGapMin) : 30) * 60000;
  const excludeToday =
    opts.excludeToday !== undefined
      ? Boolean(opts.excludeToday)
      : formatDate(endTs) === formatDate(Date.now());

  const endDayStart = startOfLocalDay(endTs);
  const windowStart = endDayStart - (days - 1) * 86400000;
  const windowEnd = endDayStart + 86400000;
  const completedStart = endDayStart - days * 86400000;
  const completedEnd = endDayStart;

  const all = Array.isArray(records) ? records : [];
  const normalized = [];
  all.forEach((r) => {
    if (!r || r.type !== 'sleep') return;
    const p = r.payload || {};
    const st = Number(p.startTime || r.recordTime) || 0;
    if (!st) return;
    const rawDur = Number(p.durationMin) || 0;
    const rawEnd = Number(p.endTime) || 0;
    const durMin = rawDur > 0 ? rawDur : rawEnd > st ? Math.round((rawEnd - st) / 60000) : 0;
    const hasEndTime = Boolean(rawEnd) || durMin > 0;
    const et = rawEnd > 0 ? rawEnd : st + durMin * 60000;
    const refTs = et || st;
    const sd = new Date(st);
    const ed = new Date(et);
    const seg = {
      startTs: st,
      endTs: et,
      refTs,
      hasEndTime,
      durMin,
      sleepType: p.sleepType || '',
      quality: p.quality || '',
      startMin: sd.getHours() * 60 + sd.getMinutes(),
      endMin: ed.getHours() * 60 + ed.getMinutes(),
      crossesMidnight: et > st && formatDate(st) !== formatDate(et)
    };
    seg.isNight = isNightSleepRecord(seg);
    // 归属自然日：夜觉统一归属到次日清晨（无论是否拆成跨午夜多段），避免睡前段 23:30 误算成前一天的记录日
    seg.nightBaseTs = seg.isNight ? startOfLocalDay(seg.startTs - 12 * 3600000) : 0;
    seg.dayStartTs = seg.isNight ? seg.nightBaseTs + 86400000 : startOfLocalDay(seg.startTs);
    seg.dayKey = formatDate(seg.dayStartTs);
    normalized.push(seg);
  });

  // 1) 近 N 个自然日（含 endTs 当天）内的睡眠记录天数与安稳占比
  const windowSleepDaySet = new Set();
  let qualityTotal = 0;
  let calmCount = 0;
  const lateNapDaysSet = new Set();

  // 2) 判断日均小睡 & 日均总睡眠使用的日期窗口（优先过去 N 个完整自然日）
  const completedDaySet = new Set();
  normalized.forEach((seg) => {
    if (seg.dayStartTs >= windowStart && seg.dayStartTs < windowEnd) {
      windowSleepDaySet.add(seg.dayKey);
      if (seg.quality) {
        qualityTotal += 1;
        if (seg.quality === '安稳') calmCount += 1;
      }
      if (!seg.isNight) {
        if (seg.endMin >= 17 * 60 + 30 || seg.startMin >= 17 * 60) {
          lateNapDaysSet.add(seg.dayKey);
        }
      }
    }
    if (excludeToday && seg.dayStartTs >= completedStart && seg.dayStartTs < completedEnd) {
      completedDaySet.add(seg.dayKey);
    }
  });

  const useCompletedWindow = excludeToday && completedDaySet.size > 0;
  const dailyWindowStart = useCompletedWindow ? completedStart : windowStart;
  const dailyWindowEnd = useCompletedWindow ? completedEnd : windowEnd;

  // 3) 夜觉按「同晚（中午 12:00 切分）」聚合，相邻间隔 <= 2 小时合并为连续夜觉段
  const nightGroups = new Map();
  normalized.forEach((seg) => {
    if (!seg.isNight) return;
    // 只取可能落在统计窗口附近的夜觉段
    if (seg.dayStartTs < windowStart || seg.dayStartTs >= windowEnd + 86400000) return;
    const nightBaseTs = seg.nightBaseTs;
    const nightKey = formatDate(nightBaseTs);
    if (!nightGroups.has(nightKey)) {
      nightGroups.set(nightKey, { nightBaseTs, wakeDayTs: seg.dayStartTs, segs: [] });
    }
    nightGroups.get(nightKey).segs.push(seg);
  });

  const bedtimeMins = [];
  const wakeMins = [];
  const completeNightMins = [];
  const fallbackNightMins = [];
  nightGroups.forEach((group) => {
    const segs = group.segs.slice().sort((a, b) => a.startTs - b.startTs);
    const clusters = [];
    segs.forEach((seg) => {
      const prev = clusters[clusters.length - 1];
      if (!prev || seg.startTs - prev.endTs > nightMergeGapMs) {
        clusters.push({
          startTs: seg.startTs,
          endTs: seg.endTs,
          hasEndTime: seg.hasEndTime,
          totalDurMin: seg.durMin
        });
      } else {
        if (seg.endTs >= prev.endTs) {
          prev.endTs = seg.endTs;
          prev.hasEndTime = prev.hasEndTime || seg.hasEndTime;
        }
        prev.totalDurMin += seg.durMin;
      }
    });

    // 过滤孤立的白天误标片段：有效夜觉段需在次日 06:00 前入睡或总时长 >= 6 小时
    const validClusters = clusters.filter((c) => {
      const normStartMin = Math.round((c.startTs - group.nightBaseTs) / 60000);
      return (normStartMin >= 18 * 60 && normStartMin < 30 * 60) || c.totalDurMin >= 360;
    });
    if (validClusters.length === 0) return;

    const first = validClusters[0];
    const last = validClusters[validClusters.length - 1];
    const inWakeWindow = group.wakeDayTs >= windowStart && group.wakeDayTs < windowEnd;
    const isTonightStarted = first.startTs >= endDayStart && first.startTs < windowEnd;
    if (!inWakeWindow && !isTonightStarted) return;

    // 入睡时间：限定 18:00 ~ 次日 02:00（排除漏记前半夜、只记凌晨接觉的情况）
    const normStartMin = Math.round((first.startTs - group.nightBaseTs) / 60000);
    if (normStartMin >= 18 * 60 && normStartMin <= 26 * 60) {
      bedtimeMins.push(normStartMin);
    }

    // 起床时间：限定次日 04:00 ~ 12:00（排除只记前半夜、半夜醒来被误算为起床的情况）
    let hasMorningWake = false;
    if (inWakeWindow && last.hasEndTime) {
      const normEndMin = Math.round((last.endTs - group.nightBaseTs) / 60000);
      if (normEndMin >= 28 * 60 && normEndMin <= 36 * 60) {
        wakeMins.push(normEndMin - 1440);
        hasMorningWake = true;
      }
    }

    // 每晚实际夜觉总时长：优先取已到早晨醒来且 >= 4 小时的完整夜晚，避免半截记录拉低均值
    if (inWakeWindow) {
      const nightTotalMin = validClusters.reduce((s, c) => s + c.totalDurMin, 0);
      if (nightTotalMin > 0) {
        fallbackNightMins.push(nightTotalMin);
        if (hasMorningWake && nightTotalMin >= 240) {
          completeNightMins.push(nightTotalMin);
        }
      }
    }
  });

  // 4) 统计日均总睡眠 & 日均小睡（方案 A：同日相邻小睡间隔 <= 30 分钟合并为 1 次）
  const dailySleepDaySet = new Set();
  let dailyTotalSleepMin = 0;
  const rawNapsByDay = new Map();

  normalized.forEach((seg) => {
    if (seg.dayStartTs >= dailyWindowStart && seg.dayStartTs < dailyWindowEnd) {
      dailySleepDaySet.add(seg.dayKey);
      dailyTotalSleepMin += seg.durMin;
      if (!seg.isNight) {
        if (!rawNapsByDay.has(seg.dayKey)) rawNapsByDay.set(seg.dayKey, []);
        rawNapsByDay.get(seg.dayKey).push(seg);
      }
    }
  });

  const napDaysMap = new Map();
  let totalNapCount = 0;
  let totalDayNapMin = 0;
  let oneNapDays = 0;
  let twoNapDays = 0;

  rawNapsByDay.forEach((list, dk) => {
    const sorted = list.slice().sort((a, b) => a.startTs - b.startTs);
    let mergedCount = 0;
    let prevEndTs = 0;
    let dayNapMin = 0;
    sorted.forEach((seg) => {
      dayNapMin += seg.durMin;
      if (mergedCount === 0 || seg.startTs - prevEndTs > napMergeGapMs) {
        mergedCount += 1;
        prevEndTs = seg.endTs;
      } else if (seg.endTs > prevEndTs) {
        prevEndTs = seg.endTs;
      }
    });
    napDaysMap.set(dk, { count: mergedCount, totalMin: dayNapMin });
    totalNapCount += mergedCount;
    totalDayNapMin += dayNapMin;
    if (mergedCount === 1) oneNapDays += 1;
    else if (mergedCount === 2) twoNapDays += 1;
  });

  const dailyActiveDays = Math.max(dailySleepDaySet.size, napDaysMap.size);
  const avgDailySleepMin = dailySleepDaySet.size > 0 ? Math.round(dailyTotalSleepMin / dailySleepDaySet.size) : 0;
  const nightDurationSamples = completeNightMins.length > 0 ? completeNightMins : fallbackNightMins;
  const avgNightMin =
    nightDurationSamples.length > 0
      ? Math.round(nightDurationSamples.reduce((s, v) => s + v, 0) / nightDurationSamples.length)
      : 0;
  const avgBedMin =
    bedtimeMins.length > 0 ? bedtimeMins.reduce((s, v) => s + v, 0) / bedtimeMins.length : 0;
  const bedSpreadMin =
    bedtimeMins.length >= 2 ? Math.max(...bedtimeMins) - Math.min(...bedtimeMins) : 0;
  const avgWakeMin =
    wakeMins.length > 0 ? wakeMins.reduce((s, v) => s + v, 0) / wakeMins.length : 0;
  const wakeSpreadMin =
    wakeMins.length >= 2 ? Math.max(...wakeMins) - Math.min(...wakeMins) : 0;
  const avgNaps = dailyActiveDays > 0 ? totalNapCount / dailyActiveDays : null;
  const avgNapMinPerDay = dailyActiveDays > 0 ? Math.round(totalDayNapMin / dailyActiveDays) : 0;
  const calmPct = qualityTotal > 0 ? Math.round((calmCount / qualityTotal) * 100) : null;

  return {
    windowSleepDays: windowSleepDaySet.size,
    dailyActiveDays,
    useCompletedWindow,
    avgDailySleepMin,
    avgNightMin,
    avgNightText: avgNightMin > 0 ? formatCompactDurationMin(avgNightMin) : '暂无',
    bedtimeMins,
    wakeMins,
    avgBedMin,
    bedSpreadMin,
    avgWakeMin,
    wakeSpreadMin,
    avgBedtimeText: avgBedMin > 0 ? formatClockFromMins(avgBedMin) : '暂无',
    avgWakeText: avgWakeMin > 0 ? formatClockFromMins(avgWakeMin) : '暂无',
    avgNaps,
    avgNapsText: avgNaps !== null ? `${avgNaps.toFixed(1)}次/天` : '暂无',
    avgNapMinPerDay,
    avgNapDurationText: dailyActiveDays > 0 ? formatCompactDurationMin(avgNapMinPerDay) : '暂无',
    oneNapDays,
    twoNapDays,
    lateNapDays: lateNapDaysSet.size,
    calmPct,
    calmPctText: calmPct !== null ? `${calmPct}%` : '暂无'
  };
}

/**
 * 基于近7天（或指定7天窗口）的睡眠、奶量、辅食记录自动生成作息节律结论与温和建议
 */
function analyzeRoutineRhythm(records, baby, options) {
  const opts = options || {};
  const endTs = opts.endTs || Date.now();
  const safeBaby = baby || {};
  const ageInfo = calcBabyAge(safeBaby.birthDate, endTs);
  const ageMonths =
    ageInfo && ageInfo.totalMonths != null && !isNaN(Number(ageInfo.totalMonths))
      ? Number(ageInfo.totalMonths)
      : 12;

  const endDayStart = startOfLocalDay(endTs);
  const windowStart = endDayStart - 6 * 86400000;
  const windowEnd = endDayStart + 86400000;

  const all = Array.isArray(records) ? records : [];
  const sleepStats = summarizeSleepRhythm(all, {
    endTs,
    days: 7,
    excludeToday: opts.excludeToday
  });

  const milks = all.filter((r) => {
    if (!r || r.type !== 'milk') return false;
    const ts = Number(r.recordTime) || 0;
    return ts >= windowStart && ts < windowEnd;
  });

  const diets = all.filter((r) => {
    if (!r || r.type !== 'diet') return false;
    const ts = Number(r.recordTime) || 0;
    return ts >= windowStart && ts < windowEnd;
  });

  if (sleepStats.windowSleepDays < 2) {
    return {
      hasData: false,
      statusLabel: '数据积累中',
      statusClass: 'pill-gray',
      headline: '连续记录 2 天以上睡眠与喂养后，自动生成作息节律结论与建议',
      tips: []
    };
  }

  const sleepDays = sleepStats.windowSleepDays;
  const {
    bedtimeMins,
    avgBedMin,
    bedSpreadMin,
    avgWakeMin,
    wakeSpreadMin,
    oneNapDays,
    twoNapDays,
    avgNapMinPerDay,
    lateNapDays
  } = sleepStats;
  const avgNaps = sleepStats.avgNaps != null ? sleepStats.avgNaps : 0;

  // 统计凌晨 0:00~6:00 夜奶
  const nightMilks = milks.filter((r) => {
    const h = new Date(r.recordTime).getHours();
    return h >= 0 && h < 6;
  });
  const milkDayCount = Math.max(1, new Set(milks.map((r) => formatDate(r.recordTime))).size, sleepDays);
  const avgNightMilks = nightMilks.length / milkDayCount;

  // 统计 20:00 后偏晚辅食
  const lateDiets = diets.filter((r) => new Date(r.recordTime).getHours() >= 20);

  let issues = 0;
  if (avgBedMin >= 22 * 60) issues += 1;
  if (bedSpreadMin >= 90) issues += 1;
  if (lateNapDays >= 2) issues += 1;
  if (ageMonths >= 12 && avgNightMilks >= 2) issues += 1;

  let statusLabel = '作息较规律';
  let statusClass = 'pill-green';
  if (issues >= 2) {
    statusLabel = '作息待微调';
    statusClass = 'pill-red';
  } else if (issues === 1) {
    statusLabel = '小幅波动';
    statusClass = 'pill-warm';
  }

  const headParts = [];
  if (avgBedMin > 0) headParts.push(`均 ${formatClockFromMins(avgBedMin)} 入睡`);
  if (avgWakeMin > 0) headParts.push(`${formatClockFromMins(avgWakeMin)} 起床`);
  headParts.push(`日均小睡 ${avgNaps.toFixed(1)} 次`);
  const headline = `本周期 ${headParts.join(' · ')}`;

  const tips = [];

  if (lateNapDays >= 1) {
    tips.push({
      type: 'warn',
      icon: '⏰',
      text: `有 ${lateNapDays} 天出现 17:30 后才结束的傍晚小睡，容易拉长睡前清醒窗并推迟入夜；可尝试略提前下午觉，黄昏犯困时用洗澡或轻互动过渡。`
    });
  }

  if (avgBedMin >= 22 * 60 || bedSpreadMin >= 90) {
    const reasons = [];
    if (avgBedMin >= 22 * 60) reasons.push(`入睡偏晚（均 ${formatClockFromMins(avgBedMin)}）`);
    if (bedSpreadMin >= 90) reasons.push(`入睡波动约 ${(bedSpreadMin / 60).toFixed(1)} 小时`);
    tips.push({
      type: 'warn',
      icon: '🌙',
      text: `${reasons.join('，')}；建议早上相对固定起床时间，睡前 30 分钟用「洗澡→绘本→调暗灯光」帮宝宝把入夜逐步稳定在 21:00~21:30。`
    });
  } else if (bedtimeMins.length >= 3 && bedSpreadMin <= 60) {
    tips.push({
      type: 'good',
      icon: '✅',
      text: `夜间入睡很规律（波动在 ${bedSpreadMin} 分钟内），继续保持当前睡前程序即可。`
    });
  }

  if (ageMonths >= 12 && avgNightMilks >= 1.8) {
    const nightHours = nightMilks.map((r) => new Date(r.recordTime).getHours()).sort((a, b) => a - b);
    const minH = nightHours[0];
    const maxH = nightHours[nightHours.length - 1];
    const peakText = minH === maxH ? `${minH}点前后` : `${minH}~${maxH + 1}点`;
    tips.push({
      type: 'tip',
      icon: '🍼',
      text: `凌晨 0~6 点夜奶日均 ${avgNightMilks.toFixed(1)} 次（集中在 ${peakText}）；1岁+ 宝宝可留意白天三餐与睡前奶是否吃足，半夜先轻拍安抚逐步拉长间隔。`
    });
  } else if (ageMonths >= 12 && milks.length >= 5 && nightMilks.length === 0) {
    tips.push({
      type: 'good',
      icon: '✅',
      text: '凌晨 0~6 点无夜奶打断，夜间连续睡眠质量很不错。'
    });
  }

  if (tips.length < 3 && ageMonths >= 11 && ageMonths <= 20 && oneNapDays >= 1 && twoNapDays >= 1) {
    tips.push({
      type: 'tip',
      icon: '💡',
      text: `白天在 1 觉（${oneNapDays}天）与 2 觉（${twoNapDays}天）间交替，符合 1~1.5 岁并觉过渡期特点；早起日睡 2 觉、晚起日睡 1 个长午觉顺其自然即可。`
    });
  } else if (tips.length < 3 && wakeSpreadMin >= 90) {
    tips.push({
      type: 'tip',
      icon: '☀️',
      text: `早晨起床时间跨度约 ${(wakeSpreadMin / 60).toFixed(1)} 小时，早晨起床越固定，白天小睡与晚上入睡也会更准时。`
    });
  } else if (tips.length < 3 && lateDiets.length >= 2) {
    tips.push({
      type: 'tip',
      icon: '🍚',
      text: `有 ${lateDiets.length} 次辅食在 20:00 后进食，尽量在睡前 1.5 小时完成晚餐，减少夜间肠胃负担。`
    });
  } else if (tips.length < 3 && avgNapMinPerDay > 0 && ageMonths >= 12 && avgNapMinPerDay > 210) {
    tips.push({
      type: 'tip',
      icon: '💡',
      text: `白天小睡日均约 ${formatDurationMin(avgNapMinPerDay)}，如果夜间入睡困难，可适当控制单次小睡不超过 2 小时。`
    });
  }

  if (tips.length === 0) {
    tips.push({
      type: 'good',
      icon: '✅',
      text: '本周期吃睡节律整体平稳，白天小睡与夜间睡眠衔接顺畅，继续保持！'
    });
  }

  return {
    hasData: true,
    statusLabel,
    statusClass,
    headline,
    tips: tips.slice(0, 3)
  };
}

function reconcileActiveSleepState({
  localSleep,
  remoteSleep,
  hasRemoteField,
  isOfflineSnapshot,
  loadStartedAt,
  familyUpdatedAt,
  clearedLocallyAt,
  clearedStartTime,
  now
}) {
  const nowTs = Number(now) || Date.now();
  const maxAgeMs = 24 * 3600000;
  const validLocal =
    localSleep &&
    Number(localSleep.startTime) > 0 &&
    nowTs - Number(localSleep.startTime) < maxAgeMs
      ? localSleep
      : null;
  const validRemote =
    remoteSleep &&
    Number(remoteSleep.startTime) > 0 &&
    nowTs - Number(remoteSleep.startTime) < maxAgeMs
      ? remoteSleep
      : null;

  if (!hasRemoteField) {
    if (validLocal) {
      return {
        action: 'keep_local',
        nextSleep: validLocal,
        shouldRetryPush: !validLocal.cloudSynced
      };
    }
    return { action: 'none', nextSleep: null, shouldRetryPush: false };
  }

  if (isOfflineSnapshot) {
    if (validLocal) {
      return {
        action: 'keep_local',
        nextSleep: validLocal,
        shouldRetryPush: !validLocal.cloudSynced
      };
    }
    if (validRemote) {
      const remoteUpdatedAt = Number(validRemote.updatedAt) || 0;
      if (clearedLocallyAt && clearedLocallyAt >= remoteUpdatedAt) {
        return { action: 'none', nextSleep: null, shouldRetryPush: false };
      }
      return {
        action: 'use_remote',
        nextSleep: {
          startTime: Number(validRemote.startTime),
          creatorRole: String(validRemote.creatorRole || '').trim(),
          cloudSynced: true,
          syncedAt: remoteUpdatedAt || nowTs
        },
        shouldRetryPush: false
      };
    }
    return { action: 'none', nextSleep: null, shouldRetryPush: false };
  }

  if (validRemote) {
    const remoteUpdatedAt = Number(validRemote.updatedAt) || Number(validRemote.startTime) || 0;
    const isDifferentFromCleared =
      Number(clearedStartTime) > 0 && Number(validRemote.startTime) !== Number(clearedStartTime);
    // 本地刚结束/取消：若该次拉取早于取消，或拉到的是同一段旧计时，禁止旧计时复活；
    // 若在本地取消后发起的新拉取拿到了家人新开启的另一段计时（startTime 不同），立即同步展示
    if (
      clearedLocallyAt &&
      ((loadStartedAt && loadStartedAt < clearedLocallyAt) ||
        (!isDifferentFromCleared && remoteUpdatedAt > 0 && remoteUpdatedAt < clearedLocallyAt))
    ) {
      return { action: 'ignore', nextSleep: validLocal, shouldRetryPush: false };
    }
    // 本地有未同步到云端且更新的开启/微调操作，保留本地并重试推送
    if (
      validLocal &&
      !validLocal.cloudSynced &&
      Number(validLocal.startedLocallyAt || 0) > remoteUpdatedAt
    ) {
      return {
        action: 'keep_local',
        nextSleep: validLocal,
        shouldRetryPush: true
      };
    }
    const sameStart = validLocal && Number(validLocal.startTime) === Number(validRemote.startTime);
    return {
      action: 'use_remote',
      nextSleep: {
        startTime: Number(validRemote.startTime),
        creatorRole: String(validRemote.creatorRole || '').trim(),
        startedLocallyAt: sameStart && validLocal.startedLocallyAt ? validLocal.startedLocallyAt : 0,
        cloudSynced: true,
        syncedAt: sameStart && validLocal.syncedAt ? validLocal.syncedAt : nowTs,
        remoteUpdatedAt: remoteUpdatedAt || (sameStart && validLocal.remoteUpdatedAt) || 0
      },
      shouldRetryPush: false
    };
  }

  // 云端明确无进行中睡眠（remoteSleep 为 null 或已超 24h）
  if (!validLocal) {
    return { action: 'none', nextSleep: null, shouldRetryPush: false };
  }

  // 未确认成功写入云端的本地计时，绝不能被云端空状态抹掉；保留本地并重试同步
  if (!validLocal.cloudSynced) {
    return {
      action: 'keep_local',
      nextSleep: validLocal,
      shouldRetryPush: true
    };
  }

  const localSyncTs = Number(validLocal.syncedAt || validLocal.startedLocallyAt || 0);
  const serverSyncRef = Number(validLocal.remoteUpdatedAt || localSyncTs || 0);
  // 若该次拉取发起早于本地同步完成，或云端 family.updatedAt 早于该次云端写入时间，说明是旧快照
  if (
    (loadStartedAt && localSyncTs && loadStartedAt < localSyncTs) ||
    (familyUpdatedAt && serverSyncRef && Number(familyUpdatedAt) < serverSyncRef - 2000)
  ) {
    return {
      action: 'keep_local',
      nextSleep: validLocal,
      shouldRetryPush: false
    };
  }

  return { action: 'clear_local', nextSleep: null, shouldRetryPush: false };
}

function formatMemberDisplayName(role, nickname) {
  const r = String(role || '家人').trim() || '家人';
  const nick = String(nickname || '').trim();
  if (!nick) return r;
  return nick.includes(r) ? nick : `${r}（${nick}）`;
}

/**
 * 计算家庭成员的累计与近 7 天记录数（优先按 openId / creatorOpenId 精确归属，无 openId 时回退按 role）
 */
function formatTotalRecordsDisplay(recordsLength, options) {
  const opts = options && typeof options === 'object' ? options : {};
  const limit = Math.max(1, Number(opts.recordsLimit) || 2000);
  const serverStats = opts.serverStats;
  if (serverStats && serverStats.exact && Number.isFinite(Number(serverStats.totalRecords))) {
    const exactCount = Math.max(0, Number(serverStats.totalRecords));
    return {
      count: exactCount,
      text: String(exactCount),
      isTruncated: false
    };
  }
  const len = Math.max(0, Number(recordsLength) || 0);
  const isTruncated = Boolean(opts.isCloudMode && len >= limit);
  return {
    count: len,
    text: isTruncated ? `${limit}+` : String(len),
    isTruncated
  };
}

function computeMemberRecordStats(members, records, options) {
  const opts = options && typeof options === 'object' ? options : {};
  const now = opts.nowTs != null ? opts.nowTs : Date.now();
  const weekAgo = now - 7 * 86400000;
  const selfId = opts.selfId || '';
  const currentRole = opts.currentRole || '妈妈';
  const creatorOpenId = String(opts.creatorOpenId || '').trim();
  const list = Array.isArray(members) ? members : [];
  const serverStats = opts.serverStats && opts.serverStats.exact ? opts.serverStats : null;
  const serverByOid =
    serverStats && serverStats.byOpenId && typeof serverStats.byOpenId === 'object'
      ? serverStats.byOpenId
      : null;
  const serverHasOidCounts = Boolean(
    serverByOid &&
      (Number(serverStats.totalRecords) === 0 ||
        Object.keys(serverByOid).some((k) => Number(serverByOid[k] && serverByOid[k].totalCount) > 0))
  );

  const openidTotalMap = {};
  const openidWeekMap = {};
  const roleTotalMap = {};
  const roleWeekMap = {};
  let hasAnyOpenid = false;

  (Array.isArray(records) ? records : []).forEach((r) => {
    const oid = (r && (r.creatorOpenId || r.creatorOpenid)) || '';
    if (oid) {
      hasAnyOpenid = true;
      openidTotalMap[oid] = (openidTotalMap[oid] || 0) + 1;
      if (Number(r.recordTime) >= weekAgo) {
        openidWeekMap[oid] = (openidWeekMap[oid] || 0) + 1;
      }
    }
    const role = (r && r.creatorRole) || '家人';
    roleTotalMap[role] = (roleTotalMap[role] || 0) + 1;
    if (Number(r && r.recordTime) >= weekAgo) {
      roleWeekMap[role] = (roleWeekMap[role] || 0) + 1;
    }
  });

  // 若云端家庭缺少 createdBy 字段（极早期数据），回退到最早加入成员
  let resolvedCreatorOid = creatorOpenId;
  if (!resolvedCreatorOid && opts.isCloudMode && list.length > 0) {
    const earliest = list[0];
    resolvedCreatorOid = (earliest && (earliest.openId || earliest.openid)) || '';
  }

  return list.map((m) => {
    const memberOid = (m && (m.openId || m.openid)) || '';
    const useServerOid = Boolean(
      serverHasOidCounts && memberOid && Object.prototype.hasOwnProperty.call(serverByOid, memberOid)
    );
    const useOid = Boolean(hasAnyOpenid && memberOid);
    const role = (m && m.role) || '家人';
    const nickname = String((m && m.nickname) || '').trim();
    const totalCount = useServerOid
      ? Math.max(0, Number(serverByOid[memberOid].totalCount) || 0)
      : useOid
        ? openidTotalMap[memberOid] || 0
        : roleTotalMap[role] || 0;
    const weekCount = useServerOid
      ? Math.max(0, Number(serverByOid[memberOid].weekCount) || 0)
      : useOid
        ? openidWeekMap[memberOid] || 0
        : roleWeekMap[role] || 0;
    return {
      ...m,
      role,
      nickname,
      displayName: formatMemberDisplayName(role, nickname),
      isMe: Boolean((selfId && m && m._id === selfId) || (!selfId && m && m.role === currentRole)),
      isCreator: Boolean(resolvedCreatorOid && memberOid && memberOid === resolvedCreatorOid),
      joinedText: m && m.joinedAt ? formatDate(m.joinedAt) : '',
      totalCount,
      weekCount
    };
  });
}

module.exports = {
  HISTORY_CATEGORIES,
  extractCareItems,
  formatHistoryItem,
  groupHistoryRecords,
  buildPeriodSummary,
  inferSleepType,
  reconcileActiveSleepState,
  formatMemberDisplayName,
  formatTotalRecordsDisplay,
  computeMemberRecordStats,
  summarizeSleepRhythm,
  analyzeRoutineRhythm
};
