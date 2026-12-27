/**
 * 1~6岁早教与英语启蒙：习得循环排课（间隔重复）+ 7/15日阶段复盘引擎
 *
 * 核心原则：
 * 1. 按月龄锁定本月核心内容池，每日自动更新「今日微任务」，无需家长手动排课；
 * 2. 未掌握内容保持高频复现（1~3天），通过多次重复促进习得；
 * 3. 已完全掌握内容自动拉长复现间隔（7天 → 15天 → 30天回温），越熟出现越少；
 * 4. 支持 7日 / 15日 阶段复盘总结：清晰展示「已学会 / 强化中 / 待加强」。
 */

const { matchStandardMonth, getStageByMonth } = require('./earlyEdStandards');
const { applyPracticeVariant } = require('./earlyEdVariants');
const { ENGLISH_PHRASES } = require('./enlightenment');
const { ENGLISH_GUIDES } = require('./knowledge');
const { SSS_SONGS, matchSssStage } = require('./sssSongs');
const { formatDate, formatDateTime, isSameDay } = require('./date');

const DAY_MS = 86400000;
const MASTERED_INTERVALS = [7, 15, 30]; // 已掌握后的渐进衰减间隔（天）

function startOfLocalDay(ts) {
  const d = new Date(ts || Date.now());
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

function hashStr(str) {
  const s = String(str || '');
  let h = 0;
  for (let i = 0; i < s.length; i++) {
    h = (h * 31 + s.charCodeAt(i)) % 1000003;
  }
  return h;
}

function getDaySeed(nowTs) {
  const d = new Date(nowTs || Date.now());
  return Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / DAY_MS);
}

function normalizeMastery(raw, achievedIds) {
  const m = raw && typeof raw === 'object' ? raw : {};
  const earlyEd = { ...(m.early_ed || {}) };
  (achievedIds || []).forEach((id) => {
    if (id && !earlyEd[id]) {
      earlyEd[id] = { masteredAt: Date.now() - 7 * DAY_MS };
    }
  });
  return {
    early_ed: earlyEd,
    sss: { ...(m.sss || {}) },
    phrase: { ...(m.phrase || {}) },
    lastReviewAt: Number(m.lastReviewAt) || 0,
    reviewCycleDays: Number(m.reviewCycleDays) === 15 ? 15 : 7
  };
}

/**
 * 计算单个学习项的近30天频次、掌握度与下一次复现权重
 */
function evaluateItemProgress(matchTimestamps, masteryEntry, nowTs) {
  const now = nowTs || Date.now();
  const tsList = (matchTimestamps || []).slice().sort((a, b) => b - a);
  const count30d = tsList.filter((t) => now - t <= 30 * DAY_MS).length;
  const count7d = tsList.filter((t) => now - t <= 7 * DAY_MS).length;
  const isDoneToday = tsList.some((t) => isSameDay(t, now));
  const lastTs = tsList[0] || 0;
  const daysSinceLast = lastTs ? Math.floor((now - lastTs) / DAY_MS) : 999;

  const isMastered = Boolean(masteryEntry && masteryEntry.masteredAt);
  const masteredAt = isMastered ? Number(masteryEntry.masteredAt) : 0;

  let stageKey = 'new';
  let stageBadge = '🆕 待开启';
  let nextIntervalDays = 1;
  let dueForReview = false;
  let priority = 0;

  if (isMastered) {
    const postReviews = tsList.filter((t) => t > masteredAt + 3600000).length;
    const idx = Math.min(MASTERED_INTERVALS.length - 1, postReviews);
    nextIntervalDays = MASTERED_INTERVALS[idx];
    const refDays = lastTs ? daysSinceLast : Math.floor((now - masteredAt) / DAY_MS);
    dueForReview = refDays >= nextIntervalDays;
    stageKey = 'mastered';
    stageBadge = dueForReview
      ? `🌱 到期回温（每${nextIntervalDays}天）`
      : `🌟 已掌握（每${nextIntervalDays}天回温）`;
    // 已掌握项平时极低优先级，仅在到期回温时适度浮现
    priority = dueForReview ? 35 + Math.min(20, refDays - nextIntervalDays) : -60;
  } else if (count30d === 0) {
    stageKey = 'new';
    stageBadge = '🆕 本月待练';
    nextIntervalDays = 1;
    dueForReview = true;
    priority = 100;
  } else if (count30d < 5) {
    stageKey = 'reinforce';
    stageBadge = `🔁 强化中 ${count30d}/5次`;
    nextIntervalDays = 2;
    dueForReview = daysSinceLast >= 2;
    priority = 80 + Math.min(18, daysSinceLast * 5) - count7d * 4;
  } else {
    stageKey = 'ready';
    stageBadge = `✨ 已练${count30d}次 · 可标掌握`;
    nextIntervalDays = 3;
    dueForReview = daysSinceLast >= 3;
    priority = 65 + Math.min(15, daysSinceLast * 3) - count7d * 4;
  }

  if (isDoneToday) {
    priority -= 40;
  }

  return {
    count30d,
    count7d,
    isDoneToday,
    lastTs,
    daysSinceLast,
    isMastered,
    masteredAt,
    stageKey,
    stageBadge,
    nextIntervalDays,
    dueForReview,
    priority
  };
}

function matchSongTitleInRecord(payloadOrRecord, songTitle) {
  const p =
    payloadOrRecord && payloadOrRecord.payload && typeof payloadOrRecord.payload === 'object'
      ? payloadOrRecord.payload
      : payloadOrRecord || {};
  const target = String(songTitle || '').trim();
  if (!target) return false;
  const gt = String(p.guideTitle || '').trim();
  if (gt === target) return true;
  const res = String(p.resource || '').trim();
  if (!res) return false;
  if (res === target || res === `英文儿歌 - ${target}`) return true;
  // 处理自动同步拼接的多首曲目："英文儿歌 · Song A、Song B"
  const stripped = res.replace(/^英文儿歌\s*[·\-–]\s*/, '');
  const parts = stripped.split(/[、,，]+/).map((s) => s.trim()).filter(Boolean);
  return parts.includes(target);
}

/**
 * 1. 早教每日习得排课（按月龄锁定5大能区，每天推荐2项：1主攻 + 1间隔强化/回温）
 */
function buildEarlyEdSchedule({ totalMonths, records, mastery, nowTs, offset }) {
  const now = nowTs || Date.now();
  const daySeed = getDaySeed(now) + (Number(offset) || 0);
  const safeMonths = totalMonths != null && !isNaN(Number(totalMonths)) ? Number(totalMonths) : 18;
  const matchedMonth = matchStandardMonth(safeMonths);
  const stage = getStageByMonth(matchedMonth);
  const earlyRecords = (records || []).filter((r) => r.type === 'early_ed');

  const earlyMastery = (mastery && mastery.early_ed) || {};
  const annotatedItems = (stage.items || []).map((rawItem, idx) => {
    const matchedTs = earlyRecords
      .filter((r) => {
        const p = r.payload || {};
        return p.title === rawItem.activityTitle || p.domain === rawItem.domain;
      })
      .map((r) => r.recordTime);

    const prog = evaluateItemProgress(matchedTs, earlyMastery[rawItem.id], now);
    // 同一能力多次复现时自动轮换 3 套居家玩法（能力重复练、玩法不重样）
    const variantSeed = daySeed + prog.count30d + idx;
    const item = applyPracticeVariant(rawItem, matchedMonth, variantSeed);

    const exactTitleDoneToday = earlyRecords.some(
      (r) =>
        isSameDay(r.recordTime, now) &&
        r.payload &&
        ((item.allVariantTitles || []).includes(r.payload.title) || r.payload.domain === item.domain)
    );

    return {
      ...item,
      ...prog,
      isAchieved: prog.isMastered,
      isDoneToday: exactTitleDoneToday
    };
  });

  // 排序：结合优先级 + 每日稳定微扰，让每天组合自然轮换但同日稳定
  const ranked = annotatedItems
    .slice()
    .sort((a, b) => {
      const jitterA = ((hashStr(a.id) + daySeed * 7) % 13) - 6;
      const jitterB = ((hashStr(b.id) + daySeed * 7) % 13) - 6;
      return b.priority + jitterB - (a.priority + jitterA);
    });

  const todayPlan = [];
  if (ranked.length > 0) {
    const first = ranked[0];
    todayPlan.push({
      ...first,
      slotTag: first.isMastered ? '🌱 到期回温' : '🎯 今日主攻'
    });
  }

  // 第2项优先找不同能区、处于强化或到期回温的项
  const rest = ranked.slice(1);
  const second =
    rest.find((x) => !x.isMastered && x.count30d > 0) ||
    rest.find((x) => x.dueForReview) ||
    rest[0];
  if (second) {
    todayPlan.push({
      ...second,
      slotTag: second.isMastered
        ? '🌱 间隔回温'
        : second.count30d > 0
          ? '🔁 间隔强化'
          : '🎯 今日辅练'
    });
  }

  return {
    matchedMonth,
    stageLabel: stage.label,
    stageWarningSign: stage.warningSign || '',
    stageItems: annotatedItems,
    allItems: annotatedItems,
    todayPlan
  };
}

/**
 * 2. 英文儿歌每日排课（1首3天主打 + 1首间隔强化 + 1首熟歌回温）
 */
function buildSssSchedule({ totalMonths, records, mastery, nowTs, offset, stageKey }) {
  const now = nowTs || Date.now();
  const daySeed = getDaySeed(now);
  const shift = Number(offset) || 0;
  const safeMonths = totalMonths != null && !isNaN(Number(totalMonths)) ? Number(totalMonths) : 18;
  const matchedStage = matchSssStage(safeMonths);
  const targetStageKey = stageKey || matchedStage.key;
  const pool = SSS_SONGS.filter((s) => s.stageKey === targetStageKey);
  const engRecords = (records || []).filter((r) => r.type === 'english');

  const sssMastery = (mastery && mastery.sss) || {};
  const annotated = pool.map((song) => {
    const matchedTs = engRecords
      .filter((r) => matchSongTitleInRecord(r.payload, song.title))
      .map((r) => r.recordTime);

    const prog = evaluateItemProgress(matchedTs, sssMastery[song.id], now);
    return {
      ...song,
      ...prog,
      stageKey: song.stageKey,
      srsStageKey: prog.stageKey
    };
  });

  const picked = [];
  const used = new Set();

  // Slot 1: 本周主打（每3天换一首，优先从未掌握的曲目里选，连续听3天更容易记住旋律）
  const unmastered = annotated.filter((s) => !s.isMastered);
  const leadPool = unmastered.length > 0 ? unmastered : annotated;
  if (leadPool.length > 0) {
    const leadIdx = (Math.floor(daySeed / 3) + shift) % leadPool.length;
    const lead = leadPool[leadIdx];
    used.add(lead.id);
    picked.push({
      ...lead,
      roleTag: lead.isMastered ? '🌱 熟歌主打' : '🎯 3天主打'
    });
  }

  // Slot 2: 间隔强化（未掌握里优先级最高的另一首，按日轮换）
  const reinforceCandidates = annotated
    .filter((s) => !used.has(s.id) && !s.isMastered)
    .sort((a, b) => {
      const ja = (hashStr(a.id) + (daySeed + shift) * 5) % 11;
      const jb = (hashStr(b.id) + (daySeed + shift) * 5) % 11;
      return b.priority + jb - (a.priority + ja);
    });
  if (reinforceCandidates.length > 0) {
    const sec = reinforceCandidates[0];
    used.add(sec.id);
    picked.push({
      ...sec,
      roleTag: '🔁 间隔强化'
    });
  }

  // Slot 3: 熟歌回温（优先挑已掌握且到期回温的，或之前听过的曲目；若都没有再补高优未掌握）
  const reviewCandidates = annotated
    .filter((s) => !used.has(s.id))
    .sort((a, b) => {
      const score = (x) => {
        if (x.isMastered && x.dueForReview) return 120 + x.daysSinceLast;
        if (x.count30d > 0 && !x.isMastered) return 90 + x.daysSinceLast;
        if (x.isMastered) return 40 + x.daysSinceLast;
        return 60;
      };
      const ja = (hashStr(a.id) + (daySeed + shift) * 3) % 9;
      const jb = (hashStr(b.id) + (daySeed + shift) * 3) % 9;
      return score(b) + jb - (score(a) + ja);
    });

  if (reviewCandidates.length > 0) {
    const third = reviewCandidates[0];
    used.add(third.id);
    picked.push({
      ...third,
      roleTag: third.isMastered ? '🌱 熟歌回温' : '🎵 拓展磨耳'
    });
  }

  // 兜底补齐 3 首
  annotated.forEach((s) => {
    if (picked.length < 3 && !used.has(s.id)) {
      used.add(s.id);
      picked.push({ ...s, roleTag: '🎵 推荐' });
    }
  });

  return {
    stage: matchedStage,
    allStageSongs: annotated,
    allSongs: annotated,
    todaySongs: picked
  };
}

/**
 * 3. 生活亲子口语每日排课（与知识库 ENGLISH_GUIDES 统一 ID 体系，兼容历史 ENGLISH_PHRASES 掌握数据）
 */
function buildPhraseSchedule({ records, mastery, nowTs, offset }) {
  const now = nowTs || Date.now();
  const daySeed = getDaySeed(now);
  const shift = Number(offset) || 0;
  const engRecords = (records || []).filter((r) => r.type === 'english');

  const phraseMastery = (mastery && mastery.phrase) || {};
  const annotated = (ENGLISH_GUIDES || []).map((g) => {
    const guideLines = Array.isArray(g.lines) ? g.lines : [];
    const matchedTs = engRecords
      .filter((r) => {
        const rp = (r && r.payload) || {};
        const res = String(rp.resource || '').trim();
        const gt = String(rp.guideTitle || '').trim();
        if (gt && gt === g.title) return true;
        if (res && (res === g.resource || res === g.title)) return true;
        if (guideLines.some((l) => l && l.en && (res === l.en || gt === l.en))) return true;
        return false;
      })
      .map((r) => r.recordTime);
    const prog = evaluateItemProgress(matchedTs, phraseMastery[g.id], now);
    const firstLineEn = (guideLines[0] && guideLines[0].en) || '';
    return {
      id: g.id,
      scene: g.scene || '',
      kind: g.kind || '生活口语',
      title: g.title,
      en: g.title,
      zh: firstLineEn || g.resource || '',
      tip: g.tip || '',
      ...prog
    };
  });

  // 兼容旧版 ENGLISH_PHRASES (p_1~p_16) 已标记掌握的记录，避免老数据丢失且支持取消掌握
  (ENGLISH_PHRASES || []).forEach((p) => {
    if (!phraseMastery[p.id] || !phraseMastery[p.id].masteredAt) return;
    const matchedTs = engRecords
      .filter((r) => {
        const rp = (r && r.payload) || {};
        const res = String(rp.resource || '').trim();
        const gt = String(rp.guideTitle || '').trim();
        return res === p.en || gt === p.en;
      })
      .map((r) => r.recordTime);
    const prog = evaluateItemProgress(matchedTs, phraseMastery[p.id], now);
    annotated.push({
      ...p,
      title: p.zh ? `${p.en}（${p.zh}）` : p.en,
      ...prog
    });
  });

  const picked = [];
  const used = new Set();

  // 句1：3天主打（连续3天提醒说同一句，宝宝最快听懂并模仿）
  const unmastered = annotated.filter((p) => !p.isMastered);
  const leadPool = unmastered.length > 0 ? unmastered : annotated;
  if (leadPool.length > 0) {
    const idx = (Math.floor(daySeed / 3) + shift) % leadPool.length;
    const lead = leadPool[idx];
    used.add(lead.id);
    picked.push({
      ...lead,
      roleTag: lead.isMastered ? '🌱 熟句回温' : '🎯 3天主打句'
    });
  }

  // 句2：不同场景的强化/回温句
  const firstScene = picked[0] ? picked[0].scene : '';
  const candidates = annotated
    .filter((p) => !used.has(p.id))
    .sort((a, b) => {
      const sceneBonusA = a.scene !== firstScene ? 12 : 0;
      const sceneBonusB = b.scene !== firstScene ? 12 : 0;
      const ja = (hashStr(a.id) + (daySeed + shift) * 5) % 11;
      const jb = (hashStr(b.id) + (daySeed + shift) * 5) % 11;
      return b.priority + sceneBonusB + jb - (a.priority + sceneBonusA + ja);
    });

  if (candidates.length > 0) {
    const sec = candidates[0];
    used.add(sec.id);
    picked.push({
      ...sec,
      roleTag: sec.isMastered ? '🌱 间隔回温' : '🔁 间隔强化'
    });
  }

  return {
    allPhrases: annotated,
    todayPhrases: picked
  };
}

/**
 * 4a. 轻量阶段复盘概览（启蒙页主屏日常刷新用，避免重复运行全量排课引擎与生成长文报告）
 */
function buildReviewOverview({ days, totalMonths, records, mastery, nowTs }) {
  const periodDays = Number(days) === 15 ? 15 : 7;
  const now = nowTs || Date.now();
  const todayStart = startOfLocalDay(now);
  const windowStart = todayStart - (periodDays - 1) * DAY_MS;
  const windowEnd = todayStart + DAY_MS;

  const safeMonths = totalMonths != null && !isNaN(Number(totalMonths)) ? Number(totalMonths) : 18;
  const matchedMonth = matchStandardMonth(safeMonths);
  const stage = getStageByMonth(matchedMonth);
  const matchedSssStage = matchSssStage(safeMonths);

  const m = mastery && typeof mastery === 'object' ? mastery : {};
  const earlyMastery = m.early_ed || {};
  const sssMastery = m.sss || {};
  const phraseMastery = m.phrase || {};

  const stageAchievedCount = (stage.items || []).filter(
    (item) => Boolean(earlyMastery[item.id] && earlyMastery[item.id].masteredAt)
  ).length;

  const masteredSssCount = SSS_SONGS.filter(
    (s) => s.stageKey === matchedSssStage.key && Boolean(sssMastery[s.id] && sssMastery[s.id].masteredAt)
  ).length;

  const masteredGuidesCount = (ENGLISH_GUIDES || []).filter(
    (g) => Boolean(phraseMastery[g.id] && phraseMastery[g.id].masteredAt)
  ).length;
  const masteredLegacyPhrasesCount = (ENGLISH_PHRASES || []).filter(
    (p) => Boolean(phraseMastery[p.id] && phraseMastery[p.id].masteredAt)
  ).length;

  const totalMasteredCount =
    stageAchievedCount + masteredSssCount + masteredGuidesCount + masteredLegacyPhrasesCount;

  let hasAnyActivity = false;
  let earliestLearnTs = 0;
  (records || []).forEach((r) => {
    if (!r || (r.type !== 'early_ed' && r.type !== 'reading' && r.type !== 'english')) return;
    const t = Number(r.recordTime) || 0;
    if (t >= windowStart && t < windowEnd) {
      hasAnyActivity = true;
    }
    if (t > 0 && t < windowEnd && (!earliestLearnTs || t < earliestLearnTs)) {
      earliestLearnTs = t;
    }
  });

  const cycleDays = m.reviewCycleDays || 7;
  let daysSinceReview = -1;
  let reviewDue = false;
  if (m.lastReviewAt) {
    daysSinceReview = Math.max(0, Math.floor((todayStart - startOfLocalDay(m.lastReviewAt)) / DAY_MS));
    reviewDue = hasAnyActivity && daysSinceReview >= cycleDays;
  } else if (hasAnyActivity) {
    const daysSinceFirstLearn = earliestLearnTs
      ? Math.floor((todayStart - startOfLocalDay(earliestLearnTs)) / DAY_MS) + 1
      : 0;
    reviewDue = daysSinceFirstLearn >= cycleDays;
  }

  return {
    periodDays,
    cycleDays,
    daysSinceReview: m.lastReviewAt ? daysSinceReview : -1,
    lastReviewDateText: m.lastReviewAt ? formatDate(m.lastReviewAt) : '尚未复盘',
    reviewDue,
    stageAchievedCount,
    totalMasteredCount
  };
}

/**
 * 4. 7日 / 15日 阶段习得复盘与进展总结
 */
function buildPeriodReview({
  days,
  totalMonths,
  babyName,
  babyAgeText,
  records,
  mastery,
  spokenWordEntries,
  bookAtlas,
  nowTs,
  includeShareText = true
}) {
  const periodDays = Number(days) === 15 ? 15 : 7;
  const now = nowTs || Date.now();
  const todayStart = startOfLocalDay(now);
  const windowStart = todayStart - (periodDays - 1) * DAY_MS;
  const windowEnd = todayStart + DAY_MS;

  const earlySched = buildEarlyEdSchedule({ totalMonths, records, mastery, nowTs: now, offset: 0 });
  const sssSched = buildSssSchedule({ totalMonths, records, mastery, nowTs: now, offset: 0 });
  const phraseSched = buildPhraseSchedule({ records, mastery, nowTs: now, offset: 0 });

  const periodRecords = (records || []).filter((r) => {
    const t = Number(r && r.recordTime) || 0;
    return t >= windowStart && t < windowEnd;
  });
  const earlyRecs = periodRecords.filter((r) => r.type === 'early_ed');
  const readRecs = periodRecords.filter((r) => r.type === 'reading');
  const engRecs = periodRecords.filter((r) => r.type === 'english');

  const activeDaySet = new Set();
  [...earlyRecs, ...readRecs, ...engRecs].forEach((r) => {
    if (r.recordTime) activeDaySet.add(formatDate(r.recordTime));
  });

  const earlyMin = earlyRecs.reduce((s, r) => s + (Number(r.payload && r.payload.durationMin) || 0), 0);
  const readingBooks = readRecs.reduce((s, r) => s + Math.max(1, Number(r.payload && r.payload.count) || 1), 0);
  const englishMin = engRecs.reduce((s, r) => s + (Number(r.payload && r.payload.durationMin) || 0), 0);

  // 已完全掌握（自动降频巩固）
  const masteredEarly = earlySched.stageItems.filter((i) => i.isMastered);
  const masteredSss = sssSched.allStageSongs.filter((s) => s.isMastered);
  const masteredPhrases = phraseSched.allPhrases.filter((p) => p.isMastered);
  const newWordsInPeriod = (spokenWordEntries || []).filter((w) => {
    const t = Number(w && w.firstTs) || 0;
    return t >= windowStart && t < windowEnd;
  });

  // 正在强化练习中（未掌握且近30天练过）
  const reinforcingEarly = earlySched.stageItems
    .filter((i) => !i.isMastered && i.count30d > 0)
    .map((i) => ({
      kind: 'early_ed',
      id: i.id,
      tag: i.domain,
      title: i.activityTitle,
      count30d: i.count30d,
      readyToMaster: i.count30d >= 5
    }));
  const reinforcingSss = sssSched.allStageSongs
    .filter((s) => !s.isMastered && s.count30d > 0)
    .map((s) => ({
      kind: 'sss',
      id: s.id,
      tag: '英文儿歌',
      title: `${s.title}（${s.zhTitle}）`,
      count30d: s.count30d,
      readyToMaster: s.count30d >= 5
    }));
  const reinforcingPhrases = phraseSched.allPhrases
    .filter((p) => !p.isMastered && p.count30d > 0)
    .map((p) => ({
      kind: 'phrase',
      id: p.id,
      tag: p.scene || p.kind || '英语口语',
      title: p.title || (p.zh ? `${p.en}（${p.zh}）` : p.en),
      count30d: p.count30d,
      readyToMaster: p.count30d >= 5
    }));
  const reinforcingList = [...reinforcingEarly, ...reinforcingSss, ...reinforcingPhrases].sort(
    (a, b) => b.count30d - a.count30d
  );

  // 待加强提醒（未掌握且近期未练）
  const needsEarly = earlySched.stageItems
    .filter((i) => !i.isMastered && i.count30d === 0)
    .map((i) => ({
      kind: 'early_ed',
      id: i.id,
      tag: i.domain,
      title: i.activityTitle,
      sub: i.standardGoal
    }));
  const needsSss = sssSched.allStageSongs
    .filter((s) => !s.isMastered && s.count30d === 0)
    .slice(0, 3)
    .map((s) => ({
      kind: 'sss',
      id: s.id,
      tag: '英文儿歌',
      title: `${s.title}（${s.zhTitle}）`,
      sub: s.devFocus
    }));
  const needsList = [...needsEarly, ...needsSss];

  // 是否到期提醒复盘（首次未复盘时按首条启蒙记录距今满周期天数触发，避免首日误报）
  const cycleDays = mastery.reviewCycleDays || 7;
  const hasAnyActivity = earlyRecs.length + readRecs.length + engRecs.length > 0;
  let daysSinceReview = -1;
  let reviewDue = false;
  if (mastery.lastReviewAt) {
    daysSinceReview = Math.max(0, Math.floor((todayStart - startOfLocalDay(mastery.lastReviewAt)) / DAY_MS));
    reviewDue = hasAnyActivity && daysSinceReview >= cycleDays;
  } else if (hasAnyActivity) {
    let earliestLearnTs = 0;
    (records || []).forEach((r) => {
      if (!r || (r.type !== 'early_ed' && r.type !== 'reading' && r.type !== 'english')) return;
      const t = Number(r.recordTime) || 0;
      if (t > 0 && t < windowEnd && (!earliestLearnTs || t < earliestLearnTs)) {
        earliestLearnTs = t;
      }
    });
    const daysSinceFirstLearn = earliestLearnTs
      ? Math.floor((todayStart - startOfLocalDay(earliestLearnTs)) / DAY_MS) + 1
      : 0;
    reviewDue = daysSinceFirstLearn >= cycleDays;
  }

  const totalMasteredCount =
    masteredEarly.length + masteredSss.length + masteredPhrases.length;

  const topBooks = (bookAtlas || [])
    .slice(0, 3)
    .map((b) => `《${b.title}》×${b.count}`)
    .join('、');

  let shareText = '';
  if (includeShareText) {
    const lines = [
      `📊 ${babyName || '宝宝'}（${babyAgeText || ''}）近${periodDays}日早教与启蒙复盘`,
      `生成时间：${formatDateTime(now)}`,
      `活跃天数：${activeDaySet.size}/${periodDays} 天 · 早教 ${earlyRecs.length} 次(${earlyMin}分) · 绘本 ${readingBooks} 本 · 英语 ${englishMin} 分`,
      '',
      `🎉 已学会 / 完全掌握（共 ${totalMasteredCount} 项，后续自动降频回温）：`,
      masteredEarly.length > 0
        ? `  · 早教能力(${masteredEarly.length}/5)：${masteredEarly.map((i) => `${i.domain}-${i.activityTitle}`).join('；')}`
        : '  · 早教能力：持续练习积累中',
      masteredSss.length > 0
        ? `  · 听熟儿歌(${masteredSss.length}首)：${masteredSss.map((s) => s.title).join('、')}`
        : '  · 听熟儿歌：磨耳朵积累中',
      masteredPhrases.length > 0
        ? `  · 听懂口语(${masteredPhrases.length}项)：${masteredPhrases.map((p) => p.en).join('；')}`
        : '  · 听懂口语：日常渗透中',
      newWordsInPeriod.length > 0
        ? `  · 本期新开口词(${newWordsInPeriod.length}个)：${newWordsInPeriod.map((w) => w.word).join(', ')}`
        : `  · 开口小词本累计：${(spokenWordEntries || []).length} 个`,
      topBooks ? `  · 最爱重读绘本：${topBooks}` : '',
      '',
      reinforcingList.length > 0
        ? `🔁 正在强化中（${reinforcingList.length} 项，保持高频复现）：${reinforcingList
            .slice(0, 5)
            .map((i) => `${i.title}(近30天${i.count30d}次)`)
            .join('；')}`
        : '',
      needsList.length > 0
        ? `🎯 下周期建议补练：${needsList
            .slice(0, 4)
            .map((i) => `[${i.tag}]${i.title}`)
            .join('；')}`
        : '🌟 本月龄核心项均已启动练习！'
    ].filter(Boolean);
    shareText = lines.join('\n');
  }

  return {
    periodDays,
    cycleDays,
    daysSinceReview: mastery.lastReviewAt ? daysSinceReview : -1,
    lastReviewDateText: mastery.lastReviewAt ? formatDate(mastery.lastReviewAt) : '尚未复盘',
    reviewDue,
    stats: {
      activeDays: activeDaySet.size,
      earlyCount: earlyRecs.length,
      earlyMin,
      readingBooks,
      englishMin,
      newWordsCount: newWordsInPeriod.length,
      totalWordsCount: (spokenWordEntries || []).length
    },
    totalMasteredCount,
    masteredEarly,
    masteredSss,
    masteredPhrases,
    newWordsInPeriod,
    reinforcingList,
    needsList,
    shareText
  };
}

module.exports = {
  normalizeMastery,
  evaluateItemProgress,
  matchSongTitleInRecord,
  buildEarlyEdSchedule,
  buildSssSchedule,
  buildPhraseSchedule,
  buildReviewOverview,
  buildPeriodReview
};
