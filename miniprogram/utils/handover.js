const {
  formatDate,
  formatTime,
  formatDurationMin,
  isSameDay,
  formatRelativeDuration
} = require('./date');
const { getPlanCountdown } = require('./schedule');

function isUrineAlertPayload(p) {
  const d = p || {};
  return (
    d.volume === '偏少' ||
    d.volume === '明显减少/无尿' ||
    d.color === '深黄/茶色' ||
    d.color === '异常色' ||
    d.state === '排尿哭闹'
  );
}

/**
 * 构建带娃交接卡文本（含今日总奶量与距上次喝奶间隔、饮水、辅食与水果、睡眠、排便与排尿、补剂、近24h体温用药、紧急置顶待办）
 */
function buildHandoverSummary(options) {
  const opts = options && typeof options === 'object' ? options : {};
  const b = opts.baby || {};
  const now = opts.nowTs != null ? Number(opts.nowTs) : Date.now();
  const records = (Array.isArray(opts.records) ? opts.records : [])
    .slice()
    .sort((a, c) => (Number(c.recordTime) || 0) - (Number(a.recordTime) || 0));
  const plans = Array.isArray(opts.plans) ? opts.plans : [];
  const todos = Array.isArray(opts.todos) ? opts.todos : [];
  const activeSleep = opts.activeSleep || null;

  const latestHRec = records.find((r) => r.type === 'growth' && r.payload && Number(r.payload.heightCm) > 0);
  const latestWRec = records.find((r) => r.type === 'growth' && r.payload && Number(r.payload.weightKg) > 0);

  const todayRecs = records.filter((r) => isSameDay(r.recordTime, now));
  const todayMilks = todayRecs.filter((r) => r.type === 'milk');
  const lastMilk = records.find((r) => r.type === 'milk');
  const todayWaters = todayRecs.filter((r) => r.type === 'water');
  const todayDiets = todayRecs.filter((r) => r.type === 'diet');
  const todayFruits = todayRecs.filter((r) => r.type === 'fruit');
  const todaySleeps = records.filter(
    (r) => r.type === 'sleep' && isSameDay((r.payload && r.payload.endTime) || r.recordTime, now)
  );
  const todaySleepMin = todaySleeps.reduce((s, r) => s + (Number(r.payload && r.payload.durationMin) || 0), 0);
  const lastSleep = records.find((r) => r.type === 'sleep');
  const todayPoops = todayRecs.filter((r) => r.type === 'poop');
  const todayUrines = todayRecs.filter((r) => r.type === 'urine');
  const todaySupps = todayRecs.filter((r) => r.type === 'supplement');
  const recentHealth24h = records.filter((r) => r.type === 'health' && now - Number(r.recordTime || 0) <= 24 * 3600000);

  const statusLines = [];

  // 1. 喝奶（含今日累计总奶量与距上次喝奶时长；当日无记录时仍显式提示）
  if (todayMilks.length > 0) {
    const todayMilkMl = todayMilks.reduce((s, r) => s + (Number(r.payload && r.payload.amountMl) || 0), 0);
    const mp = todayMilks[0].payload || {};
    const mDetail = mp.side
      ? `母乳·${mp.side}`
      : Number(mp.amountMl) > 0
        ? `${mp.amountMl}ml`
        : mp.milkType || '喝奶';
    const totalPart = todayMilkMl > 0 ? `今日 ${todayMilks.length} 次（累计 ${todayMilkMl}ml）` : `今日 ${todayMilks.length} 次`;
    const elapsedText = formatRelativeDuration(todayMilks[0].recordTime, now).text;
    statusLines.push(`- 喝奶：${totalPart}，最近 ${formatTime(todayMilks[0].recordTime)}（${mDetail}，${elapsedText}）`);
  } else if (lastMilk) {
    const elapsedText = formatRelativeDuration(lastMilk.recordTime, now).text;
    statusLines.push(
      `- 喝奶：今日暂无记录（上次 ${formatDate(lastMilk.recordTime)} ${formatTime(lastMilk.recordTime)}，${elapsedText}）`
    );
  } else {
    statusLines.push('- 喝奶：今日暂无记录');
  }

  // 2. 饮水
  if (todayWaters.length > 0) {
    const todayWaterMl = todayWaters.reduce((s, r) => s + (Number(r.payload && r.payload.amountMl) || 0), 0);
    statusLines.push(
      `- 饮水：今日 ${todayWaters.length} 次${todayWaterMl > 0 ? `（共 ${todayWaterMl}ml）` : ''}，最近 ${formatTime(todayWaters[0].recordTime)}`
    );
  } else {
    statusLines.push('- 饮水：今日暂无记录');
  }

  // 3. 辅食与水果
  if (todayDiets.length > 0) {
    const dp = todayDiets[0].payload || {};
    statusLines.push(
      `- 辅食：今日 ${todayDiets.length} 顿，最近 ${formatTime(todayDiets[0].recordTime)} ${dp.mealType || ''}（${dp.dishName || dp.food || '已吃'}）`
    );
  }
  if (todayFruits.length > 0) {
    const fruitNames = Array.from(
      new Set(todayFruits.map((r) => (r.payload && r.payload.fruitName) || '').filter(Boolean))
    );
    statusLines.push(
      `- 水果：今日 ${todayFruits.length} 次${fruitNames.length > 0 ? `（${fruitNames.join('、')}）` : ''}`
    );
  }

  // 4. 睡眠
  if (activeSleep && Number(activeSleep.startTime) > 0 && now - Number(activeSleep.startTime) < 24 * 3600000) {
    statusLines.push(
      `- 睡眠：🌙 正在睡（${formatTime(activeSleep.startTime)} 入睡，${formatRelativeDuration(activeSleep.startTime, now).text}）`
    );
  } else if (lastSleep) {
    const sp = lastSleep.payload || {};
    const wakeTs = Number(sp.endTime) || Number(lastSleep.recordTime) + (Number(sp.durationMin) || 0) * 60000;
    statusLines.push(
      `- 睡眠：今日累计 ${todaySleepMin > 0 ? formatDurationMin(todaySleepMin) : '暂无'}，最近醒来 ${formatTime(wakeTs)}（${formatRelativeDuration(wakeTs, now).text}）`
    );
  }

  // 5. 排便与排尿
  statusLines.push(
    todayPoops.length > 0
      ? `- 排便：今日 ${todayPoops.length} 次（最近 ${formatTime(todayPoops[0].recordTime)} ${(todayPoops[0].payload && todayPoops[0].payload.consistency) || ''}）`
      : '- 排便：今日暂无排便'
  );
  if (todayUrines.length > 0) {
    const up = todayUrines[0].payload || {};
    const alertCount = todayUrines.filter((r) => isUrineAlertPayload(r.payload)).length;
    const latestDetail = [up.volume || '正常', up.color || ''].filter(Boolean).join('·');
    statusLines.push(
      `- 排尿：今日 ${todayUrines.length} 次（最近 ${formatTime(todayUrines[0].recordTime)} ${latestDetail}${alertCount > 0 ? `，⚠️ 异常 ${alertCount} 次` : ''}）`
    );
  } else {
    statusLines.push('- 排尿：今日暂无记录');
  }

  // 6. 补剂
  if (todaySupps.length > 0) {
    const suppNames = Array.from(new Set(todaySupps.map((r) => r.payload && r.payload.name).filter(Boolean)));
    if (suppNames.length > 0) {
      statusLines.push(`- 今日补剂已吃：${suppNames.join('、')}`);
    }
  }

  // 7. 近 24h 健康与用药
  const maxTempRec = recentHealth24h
    .filter((r) => r.payload && Number(r.payload.temperature) > 0)
    .sort((a, c) => Number(c.payload.temperature) - Number(a.payload.temperature))[0];
  const lastMedRec = recentHealth24h.find((r) => r.payload && r.payload.medicine);
  if (maxTempRec || lastMedRec) {
    const hParts = [];
    if (maxTempRec) {
      hParts.push(`近24h最高 ${Number(maxTempRec.payload.temperature).toFixed(1)}℃（${formatTime(maxTempRec.recordTime)}）`);
    }
    if (lastMedRec) {
      const mp = lastMedRec.payload || {};
      hParts.push(
        `上次用药：${mp.medicine}${mp.dosage ? ' ' + mp.dosage : ''}（${formatTime(lastMedRec.recordTime)}，${formatRelativeDuration(lastMedRec.recordTime, now).text}）`
      );
      if (Number(mp.nextRemindAt) > now) {
        hParts.push(`下次提醒 ${formatTime(mp.nextRemindAt)}`);
      }
    }
    statusLines.push(`- 🩺 健康关注：${hParts.join('；')}`);
  }

  const upcomingPlans = plans
    .filter((p) => p && p.status !== 'done')
    .map((p) => ({ ...p, cd: getPlanCountdown(p.dueDate, p.status, now) }))
    .sort((a, c) => a.cd.daysDiff - c.cd.daysDiff)
    .slice(0, 2);

  // 待办按紧急度置顶，最多展示 4 条并注明剩余条数
  const allPendingTodos = todos
    .filter((t) => t && !t.done)
    .slice()
    .sort((a, c) => {
      if (Boolean(a.urgent) !== Boolean(c.urgent)) return a.urgent ? -1 : 1;
      return (Number(c.createdAt) || 0) - (Number(a.createdAt) || 0);
    });
  const shownTodos = allPendingTodos.slice(0, 4);
  const remainingTodoCount = Math.max(0, allPendingTodos.length - shownTodos.length);

  const allergyText = String(opts.allergySummaryText || '').trim();
  const lines = [
    `【${b.name || '宝宝'} · 家庭带娃交接卡（${formatDate(now)} ${formatTime(now)}）】`,
    `基本信息：${b.gender === 'girl' ? '女宝' : '男宝'} · ${opts.ageText || '未设月龄'}${b.birthDate ? '（' + b.birthDate + '）' : ''}`,
    b.bloodType ? `血型：${b.bloodType}` : '',
    b.medicalCardNo ? `医保/接种证号：${b.medicalCardNo}` : '',
    `⚠️ 过敏与忌口：${allergyText || '暂无记录'}`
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

  if (shownTodos.length > 0) {
    lines.push('');
    lines.push('【待办事项】');
    shownTodos.forEach((t) => {
      const prefix = t.urgent ? '[紧急] ' : '';
      lines.push(`- ${prefix}${t.title}${t.note ? '（' + t.note + '）' : ''}`);
    });
    if (remainingTodoCount > 0) {
      lines.push(`- ……另有 ${remainingTodoCount} 条待办（详见小程序待办清单）`);
    }
  }

  return lines.join('\n');
}

module.exports = {
  buildHandoverSummary
};
