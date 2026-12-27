const { formatDate, formatTime, formatDurationMin, calcBabyAge } = require('./date');
const { evaluateGrowth } = require('./who');
const { identifyAntipyretic } = require('./reminders');

/**
 * 获取宝宝最新体重（优先取最近一次生长测量，兜底取出生体重）
 */
function getLatestWeightKg(records, baby, nowTs) {
  const now = nowTs || Date.now();
  const list = (records || [])
    .filter((r) => r && r.type === 'growth' && r.payload && Number(r.payload.weightKg) > 0)
    .slice()
    .sort((a, b) => (Number(b.recordTime) || 0) - (Number(a.recordTime) || 0));
  if (list.length > 0) {
    const latest = list[0];
    const ts = Number(latest.recordTime) || 0;
    const ageDays = ts > 0 ? Math.max(0, Math.floor((now - ts) / 86400000)) : 0;
    return {
      weightKg: Number(latest.payload.weightKg),
      dateStr: formatDate(latest.recordTime),
      recordTime: ts,
      ageDays,
      isStale: ageDays > 60,
      source: '测量记录'
    };
  }
  const birthW = Number(baby && baby.birthWeightKg);
  if (birthW > 0) {
    const bDate = (baby && baby.birthDate) || '';
    let ageDays = 999;
    if (bDate) {
      const parts = String(bDate).split('-').map(Number);
      if (parts.length === 3 && !parts.some(isNaN)) {
        const bTs = new Date(parts[0], parts[1] - 1, parts[2]).getTime();
        ageDays = Math.max(0, Math.floor((now - bTs) / 86400000));
      }
    }
    return {
      weightKg: birthW,
      dateStr: bDate,
      recordTime: 0,
      ageDays,
      isStale: true,
      source: '出生体重'
    };
  }
  return null;
}

/**
 * 获取宝宝最新体格摘要（身高/体重/头围）
 */
function getLatestGrowthSnapshot(records, baby) {
  const list = (records || [])
    .filter((r) => r && r.type === 'growth' && r.payload)
    .slice()
    .sort((a, b) => (Number(b.recordTime) || 0) - (Number(a.recordTime) || 0));
  let height = null;
  let weight = null;
  let head = null;
  list.forEach((r) => {
    const p = r.payload || {};
    if (!height && Number(p.heightCm) > 0) {
      height = { val: Number(p.heightCm), ts: r.recordTime };
    }
    if (!weight && Number(p.weightKg) > 0) {
      weight = { val: Number(p.weightKg), ts: r.recordTime };
    }
    if (!head && Number(p.headCm) > 0) {
      head = { val: Number(p.headCm), ts: r.recordTime };
    }
  });
  return { height, weight, head };
}

/**
 * 常见儿童退烧药按体重参考换算与浓度防呆核对（仅供核对参考，不替代医嘱）
 */
function buildAntipyreticDosageHint(medicineName, records, baby, nowTs) {
  const med = String(medicineName || '').trim();
  if (!med) return null;
  const drug = identifyAntipyretic(med);
  if (!drug) return null;
  const isIbuprofen = drug.key === 'ibuprofen';

  const weightInfo = getLatestWeightKg(records, baby, nowTs);
  const ageInfo = calcBabyAge(baby && baby.birthDate, nowTs);
  const w = weightInfo ? weightInfo.weightKg : 0;
  const isWeightStale = Boolean(weightInfo && weightInfo.isStale);
  const staleWeightTip = !isWeightStale
    ? ''
    : weightInfo.source === '出生体重'
      ? '⚠️ 当前仅按出生体重估算，请重新称重后再核对退烧药剂量！'
      : `⚠️ 该体重已超过 ${weightInfo.ageDays} 天未更新，建议重新称重核对后再用药！`;

  if (isIbuprofen) {
    const lines = [];
    if (w > 0) {
      const minMg = w * 5;
      const maxMg = w * 10;
      const dropMin = (minMg / 40).toFixed(1);
      const dropMax = (maxMg / 40).toFixed(1);
      const suspMin = (minMg / 20).toFixed(1);
      const suspMax = (maxMg / 20).toFixed(1);
      lines.push(`按 5~10mg/kg/次（约 ${Math.round(minMg)}~${Math.round(maxMg)}mg）：`);
      lines.push(`• 混悬滴剂（40mg/ml，高浓度）：约 ${dropMin}~${dropMax} ml`);
      lines.push(`• 混悬液（20mg/ml，普通浓度）：约 ${suspMin}~${suspMax} ml`);
    } else {
      lines.push('暂未记录宝宝体重（可在「喂养→生长曲线」录入后自动换算）。');
      lines.push('常规按 5~10mg/kg/次，间隔 ≥6 小时，24h 不超过 4 次。');
    }
    if (ageInfo && ageInfo.totalMonths != null && ageInfo.totalMonths < 6) {
      lines.push('⚠️ 当前月龄不足 6 个月，使用布洛芬前务必先咨询儿科医生！');
    }
    return {
      drugLabel: '布洛芬（美林等）剂量与浓度核对',
      weightText: weightInfo
        ? `参考体重 ${w}kg（${weightInfo.dateStr || weightInfo.source}）`
        : '暂无近期体重',
      isWeightStale,
      staleWeightTip,
      lines,
      warning: '⚠️ 滴剂(40mg/ml)与混悬液(20mg/ml)浓度差 2 倍，请务必核对瓶身标注与医嘱！'
    };
  }

  const lines = [];
  if (w > 0) {
    const minMg = w * 10;
    const maxMg = w * 15;
    const dropMin = (minMg / 100).toFixed(2);
    const dropMax = (maxMg / 100).toFixed(2);
    const suspMin = (minMg / 32).toFixed(1);
    const suspMax = (maxMg / 32).toFixed(1);
    lines.push(`按 10~15mg/kg/次（约 ${Math.round(minMg)}~${Math.round(maxMg)}mg）：`);
    lines.push(`• 混悬滴剂（100mg/ml，高浓度）：约 ${dropMin}~${dropMax} ml`);
    lines.push(`• 混悬液（32mg/ml，普通浓度）：约 ${suspMin}~${suspMax} ml`);
  } else {
    lines.push('暂未记录宝宝体重（可在「喂养→生长曲线」录入后自动换算）。');
    lines.push('常规按 10~15mg/kg/次，间隔 ≥4~6 小时，24h 不超过 4 次。');
  }
  if (ageInfo && ageInfo.totalMonths != null && ageInfo.totalMonths < 3) {
    lines.push('⚠️ 当前月龄不足 3 个月，发热请先就医，切勿自行喂退烧药！');
  }
  return {
    drugLabel: '对乙酰氨基酚（泰诺林等）剂量与浓度核对',
    weightText: weightInfo
      ? `参考体重 ${w}kg（${weightInfo.dateStr || weightInfo.source}）`
      : '暂无近期体重',
    isWeightStale,
    staleWeightTip,
    lines,
    warning: '⚠️ 滴剂(100mg/ml)与混悬液(32mg/ml)浓度差 3 倍以上，请务必核对瓶身标注与医嘱！'
  };
}

/**
 * 合并宝宝档案过敏与过敏记录汇总
 */
function buildAllergyText(baby, allergySummary) {
  const parts = [];
  if (baby && baby.allergies && String(baby.allergies).trim()) {
    parts.push(`档案标注：${String(baby.allergies).trim()}`);
  }
  if (allergySummary && allergySummary.summaryNamesText) {
    parts.push(`记录汇总：${allergySummary.summaryNamesText}`);
  }
  return parts.length > 0 ? parts.join('；') : '暂无已知过敏/忌口';
}

/**
 * 构建「AI 定制下周辅食食谱与采购清单」结构化上下文提示词
 */
function buildDietAiPrompt({ baby, records, dietWeekStats, allergySummary, nowTs }) {
  const now = nowTs || Date.now();
  const safeBaby = baby || {};
  const age = calcBabyAge(safeBaby.birthDate, now);
  const weightInfo = getLatestWeightKg(records, safeBaby);
  const dw = dietWeekStats || {};

  const catDays = [
    { label: '肉禽', days: Number(dw.meatDays) || 0 },
    { label: '海鲜', days: Number(dw.seafoodDays) || 0 },
    { label: '蛋类', days: Number(dw.eggDays) || 0 },
    { label: '蔬菜', days: Number(dw.vegDays) || 0 },
    { label: '主食', days: Number(dw.stapleDays) || 0 }
  ];
  const lowCats = catDays.filter((c) => c.days < 3).map((c) => `${c.label}(仅${c.days}天)`);

  // 近7天奶量、水果与排便简况（辅助制定食谱，比如便秘多加高纤维）
  const recent7 = (records || []).filter((r) => now - (Number(r.recordTime) || 0) <= 7 * 86400000);
  const milkRecs7 = recent7.filter((r) => r.type === 'milk');
  const milkCount7 = milkRecs7.length;
  const milkTotalMl7 = milkRecs7.reduce((s, r) => s + (Number(r.payload && r.payload.amountMl) || 0), 0);
  const milkDesc =
    milkTotalMl7 > 0
      ? `日均奶量约 ${(milkCount7 / 7).toFixed(1)} 次（已记约 ${Math.round(milkTotalMl7 / 7)}ml/天）`
      : `日均奶量约 ${(milkCount7 / 7).toFixed(1)} 次`;
  const fruitNames = Array.from(
    new Set(
      recent7
        .filter((r) => r.type === 'fruit' && r.payload && r.payload.fruitName)
        .map((r) => String(r.payload.fruitName).trim())
    )
  ).slice(0, 10);
  const poopDryCount = recent7.filter(
    (r) => r.type === 'poop' && r.payload && r.payload.consistency === '偏干硬'
  ).length;
  const poopWateryCount = recent7.filter(
    (r) => r.type === 'poop' && r.payload && r.payload.consistency === '水样稀便'
  ).length;

  const lines = [
    '你是一位熟悉中国家庭饮食习惯的科学婴幼儿营养师与辅食规划师。请根据以下宝宝近 7 天真实饮食记录，为我家定制【下周 7 天宝宝三餐辅食食谱 + 一周买菜清单】。',
    '',
    '## 一、宝宝档案',
    `- 昵称与性别：${safeBaby.name || '宝宝'}（${safeBaby.gender === 'girl' ? '女宝' : '男宝'}）`,
    `- 当前月龄：${age.text}`,
    `- 最新体重：${weightInfo ? `${weightInfo.weightKg}kg（${weightInfo.dateStr || weightInfo.source}）` : '暂未记录'}`,
    `- 过敏/忌口：${buildAllergyText(safeBaby, allergySummary)}`,
    '',
    '## 二、近 7 天饮食与消化概况',
    `- 五大类覆盖天数：肉禽 ${dw.meatDays || 0}天 / 海鲜 ${dw.seafoodDays || 0}天 / 蛋 ${dw.eggDays || 0}天 / 蔬菜 ${dw.vegDays || 0}天 / 主食 ${dw.stapleDays || 0}天`,
    `- 食材多样性：共吃过 ${dw.uniqueFoodsCount || 0} 种标准食材${dw.uniqueFoodsPreview ? `（${dw.uniqueFoodsPreview} 等）` : ''}`,
    `- 本周偏少/待补齐品类：${lowCats.length > 0 ? lowCats.join('、') : '五大类较均衡，可继续轮换新食材'}`,
    `- 宝宝偏好：${dw.favoriteFoodsText ? `爱吃【${dw.favoriteFoodsText}】` : '暂无明显偏好'}${dw.lessEatenFoodsText ? `；常剩/少吃【${dw.lessEatenFoodsText}】` : ''}`,
    `- 近 7 天奶量与水果：${milkDesc}${fruitNames.length > 0 ? `；吃过水果：${fruitNames.join('、')}` : ''}`,
    `- 消化备注：${poopWateryCount > 0 ? `近期有 ${poopWateryCount} 次水样稀便，需清淡易消化` : poopDryCount > 0 ? `近期有 ${poopDryCount} 次大便偏干硬，可适当增加蔬果膳食纤维与水分` : '近期排便总体正常'}`
  ];

  lines.push(
    '',
    '## 三、输出要求',
    '1. 严格避开过敏与忌口食材，食材性状（软烂度/大小块）匹配当前月龄的咀嚼能力。',
    '2. 重点补齐本周偏少的食材大类，对“常剩/少吃”的食材给出 1~2 个换做法的小技巧。',
    '3. 按「周一至周日」表格或清单给出 早餐 / 午餐 / 晚餐 / 加餐 建议，尽量家常、少油少盐、适合家里长辈快速上手且可与大人饭菜同步。',
    '4. 文末附一份按品类归类的【一周采买清单】（肉禽/海鲜/蛋奶/蔬果/主食）。'
  );

  return lines.join('\n');
}

/**
 * 构建「AI 周期育儿深度复盘 / 作息调优 / 问诊辅助」结构化上下文提示词
 */
function buildSummaryAiPrompt({ baby, records, summary, nowTs }) {
  const now = nowTs || Date.now();
  const safeBaby = baby || {};
  const s = summary || {};
  const age = calcBabyAge(safeBaby.birthDate, now);
  const growth = getLatestGrowthSnapshot(records, safeBaby);

  const growthParts = [];
  if (growth.height) {
    const ev = evaluateGrowth(safeBaby.gender, 'height', calcBabyAge(safeBaby.birthDate, growth.height.ts).totalMonths, growth.height.val);
    growthParts.push(`身高 ${growth.height.val}cm${ev ? `(${ev.status})` : ''}`);
  }
  if (growth.weight) {
    const ev = evaluateGrowth(safeBaby.gender, 'weight', calcBabyAge(safeBaby.birthDate, growth.weight.ts).totalMonths, growth.weight.val);
    growthParts.push(`体重 ${growth.weight.val}kg${ev ? `(${ev.status})` : ''}`);
  }
  if (growth.head) {
    growthParts.push(`头围 ${growth.head.val}cm`);
  }

  const lines = [
    '你是一位温和、务实、遵循循证医学与儿童发展心理学的科学育儿顾问。请基于以下宝宝真实记录，为我家做一次深度复盘与温和建议。',
    '',
    '## 一、家庭与宝宝背景卡',
    `- 宝宝：${safeBaby.name || '宝宝'}（${safeBaby.gender === 'girl' ? '女宝' : '男宝'}，${age.text}）`,
    `- 最新体格：${growthParts.length > 0 ? growthParts.join(' · ') : '暂未记录'}`,
    `- 过敏/忌口：${safeBaby.allergies && String(safeBaby.allergies).trim() ? String(safeBaby.allergies).trim() : '暂无标注'}`,
    `- 复盘周期：${s.periodLabel || '近期小结'}（${s.rangeText || ''}，活跃打卡 ${s.activeDays || 0}/${s.totalDays || 0} 天，共 ${s.totalRecords || 0} 条记录）`
  ];

  if (s.contributors && s.contributors.length > 0) {
    lines.push(
      `- 家庭照护协同：${s.contributors.map((c) => `${c.role}(${c.count}条)`).join('、')}`
    );
  }

  lines.push(
    '',
    '## 二、喂养、作息与健康数据',
    `- 奶量/饮水/水果：奶量 ${s.milk ? s.milk.count : 0}次${s.milk && s.milk.totalMl > 0 ? `(${s.milk.totalMl}ml)` : ''}；饮水 ${s.water ? s.water.count : 0}次；水果 ${s.fruit ? s.fruit.count : 0}次`,
    `- 辅食结构：共 ${s.diet ? s.diet.mealCount : 0} 顿（进食 2/3 以上占比 ${s.diet ? s.diet.goodAppetiteRate : 0}%），覆盖 肉禽${s.diet ? s.diet.meatCount : 0} / 海鲜${s.diet ? s.diet.seafoodCount : 0} / 蛋${s.diet ? s.diet.eggCount : 0} / 菜${s.diet ? s.diet.vegCount : 0} / 主食${s.diet ? s.diet.stapleCount : 0}，食材 ${s.diet ? s.diet.uniqueFoodCount : 0} 种`,
    `- 睡眠节律：日均 ${s.sleep ? s.sleep.avgDailyText : '暂无'}，平均夜觉 ${s.sleep ? s.sleep.avgNightText : '暂无'}，日均小睡 ${s.sleep ? s.sleep.avgNapDurationText : '暂无'}（累计：上午觉 ${s.sleep ? s.sleep.morningText : '0分'} / 下午觉 ${s.sleep ? s.sleep.afternoonText : '0分'} / 夜觉 ${s.sleep ? s.sleep.nightText : '0分'}）${s.routineInsight && s.routineInsight.hasData ? `；自动节律初判：${s.routineInsight.statusLabel}（${s.routineInsight.headline}）` : ''}`,
    `- 户外自然光：日均 ${s.outdoor ? s.outdoor.avgDailyMin : 0}/${s.outdoor ? s.outdoor.goalMin : 120} 分钟（达标 ${s.outdoor ? s.outdoor.goalDays : 0} 天）`,
    `- 排便与尿量：排便 ${s.poop ? s.poop.count : 0}次${s.poop && s.poop.alertCount > 0 ? `（异常 ${s.poop.alertCount}次）` : ''}；尿量 ${s.urine ? s.urine.count : 0}次${s.urine && s.urine.alertCount > 0 ? `（异常 ${s.urine.alertCount}次）` : ''}`,
    `- 健康与就医：发热 ${s.health ? s.health.feverCount : 0}次、用药 ${s.health ? s.health.medCount : 0}次、就诊 ${s.health ? s.health.visitCount : 0}次、补剂 ${s.health ? s.health.suppCount : 0}次`
  );

  // 若近48小时有发热或用药，附上关键时间线便于问诊辅助
  const recent48Health = (records || [])
    .filter(
      (r) =>
        r &&
        r.type === 'health' &&
        now - (Number(r.recordTime) || 0) <= 48 * 3600000 &&
        r.payload &&
        (Number(r.payload.temperature) >= 37.3 || r.payload.medicine)
    )
    .sort((a, b) => (Number(a.recordTime) || 0) - (Number(b.recordTime) || 0))
    .slice(-8);

  if (recent48Health.length > 0) {
    lines.push('', '### 近 48 小时体温与用药时间线');
    recent48Health.forEach((r) => {
      const p = r.payload || {};
      const segs = [];
      if (Number(p.temperature) > 0) segs.push(`${Number(p.temperature).toFixed(1)}℃`);
      if (p.medicine) segs.push(`用药:${p.medicine}${p.dosage ? `(${p.dosage})` : ''}`);
      if (Array.isArray(p.symptoms) && p.symptoms.length > 0) segs.push(`症状:${p.symptoms.join('、')}`);
      lines.push(`- ${formatDate(r.recordTime).slice(5)} ${formatTime(r.recordTime)}：${segs.join(' · ')}`);
    });
  }

  if (s.allergies && s.allergies.length > 0) {
    lines.push('', '### 本期过敏观察');
    s.allergies.slice(0, 5).forEach((al) => {
      lines.push(`- ${al.dateText} ${al.food}：${al.note}`);
    });
  }

  lines.push(
    '',
    '## 三、早教与启蒙进度',
    `- 早教陪玩：共 ${s.earlyEd ? s.earlyEd.count : 0} 次（${(s.earlyEd && s.earlyEd.domains ? s.earlyEd.domains : []).map((d) => `${d.name}${d.count}次`).join(' / ')}）`,
    `- 绘本与英语：共读 ${s.reading ? s.reading.totalBooks : 0} 本（${s.reading ? s.reading.uniqueBooks : 0} 书目）${s.reading && s.reading.topBookText ? `，最爱：${s.reading.topBookText}` : ''}；英语磨耳朵 ${s.english ? s.english.totalMin : 0} 分钟（日均 ${s.english ? s.english.avgDailyMin : 0} 分）`
  );

  if (s.specials && s.specials.length > 0) {
    lines.push('', '### 本期里程碑与特殊事项');
    s.specials.slice(0, 5).forEach((sp) => {
      lines.push(`- ${sp.dateText} [${sp.category}] ${sp.title}${sp.note ? `：${sp.note}` : ''}`);
    });
  }

  lines.push(
    '',
    '## 四、请帮我分析（请先托举家长，语气温暖务实、避免制造焦虑）',
    '1. 肯定本期做得好的 2~3 个亮点。',
    '2. 结合当前月龄发展特点，指出最值得优先微调的 2~3 个具体小动作（涵盖作息/营养/早教平衡）。',
    '3. 如果以上记录包含发热、用药或排便异常，请优先列出需要立即就医的红旗指征与居家护理观察重点（明确说明不能替代医生诊断）。',
    '4. 我还可以补充当前最困扰的具体问题：'
  );

  return lines.join('\n');
}

module.exports = {
  getLatestWeightKg,
  getLatestGrowthSnapshot,
  buildAntipyreticDosageHint,
  buildDietAiPrompt,
  buildSummaryAiPrompt
};
