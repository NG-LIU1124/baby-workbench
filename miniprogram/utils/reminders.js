const config = require('../config');
const { formatDate, formatTime, isSameDay, formatRelativeDuration } = require('./date');
const { getPlanCountdown } = require('./schedule');
const { isMedicineRelatedText } = require('./notify');
const { hasDietCategory, isRealAllergyNote } = require('./diet');

const LEVEL_RANK = { danger: 0, warn: 1, info: 2 };
const SICK_PERIOD_WINDOW_MS = 48 * 3600000;
const SICK_FEVER_THRESHOLD = 37.3;
const ROUTINE_VISIT_DEPTS = ['儿保科', '口腔科', '眼科'];

const IBUPROFEN_RE = /布洛芬|美林|托恩|芬必得|ibuprofen/i;
const ACETAMINOPHEN_RE = /对乙酰|乙酰氨基酚|泰诺林|扑热息痛|百服宁|必理通|安佳热|退热栓|acetaminophen|paracetamol|tylenol/i;

function identifyAntipyretic(medicineName) {
  const s = String(medicineName || '').trim();
  if (!s) return null;
  if (IBUPROFEN_RE.test(s)) {
    return { key: 'ibuprofen', name: '布洛芬(美林)', minHours: 6 };
  }
  if (ACETAMINOPHEN_RE.test(s)) {
    return { key: 'acetaminophen', name: '对乙酰氨基酚(泰诺林)', minHours: 4 };
  }
  return null;
}

function getAntipyreticMinHours(medicineName) {
  const drug = identifyAntipyretic(medicineName);
  return drug ? drug.minHours : 0;
}

function evaluateAntipyreticSafety({ medicine, recordTime, records, excludeRecordId }) {
  const drug = identifyAntipyretic(medicine);
  if (!drug) {
    return {
      hasWarning: false,
      warnMsgs: [],
      drug: null,
      count24h: 0,
      minDiffHours: 99,
      hasAlternateIn24h: false
    };
  }
  const targetTs = Number(recordTime) || Date.now();
  const nearby24h = (records || []).filter((r) => {
    if (!r || r.type !== 'health' || !r.payload || !r.payload.medicine) return false;
    if (excludeRecordId && r._id === excludeRecordId) return false;
    return Math.abs(targetTs - Number(r.recordTime || 0)) <= 24 * 3600000;
  });

  const sameDrugRecs = nearby24h.filter((r) => {
    const other = identifyAntipyretic(r.payload.medicine);
    return other && other.key === drug.key;
  });
  const count24h = sameDrugRecs.length;
  let minDiffHours = 99;
  sameDrugRecs.forEach((r) => {
    const diffH = Math.abs(targetTs - Number(r.recordTime || 0)) / 3600000;
    if (diffH < minDiffHours) minDiffHours = diffH;
  });

  const otherDrugRecs = nearby24h.filter((r) => {
    const other = identifyAntipyretic(r.payload.medicine);
    return other && other.key !== drug.key;
  });

  const warnMsgs = [];
  if (minDiffHours < drug.minHours) {
    warnMsgs.push(
      `距离最近一次同类退烧药仅 ${minDiffHours.toFixed(1)} 小时（${
        drug.key === 'ibuprofen' ? '布洛芬建议间隔至少 6 小时' : '对乙酰氨基酚建议间隔至少 4~6 小时'
      }）`
    );
  }
  if (count24h >= 4) {
    warnMsgs.push(`24 小时内已记录 ${count24h} 次同类退烧药（一般不超过 4 次）`);
  }
  if (otherDrugRecs.length > 0) {
    const altName = drug.key === 'ibuprofen' ? '对乙酰氨基酚(泰诺林)' : '布洛芬(美林)';
    warnMsgs.push(`24 小时内还记录过 ${altName}，一般不建议自行交替混用两种退烧药`);
  }

  return {
    hasWarning: warnMsgs.length > 0,
    warnMsgs,
    drug,
    count24h,
    minDiffHours,
    hasAlternateIn24h: otherDrugRecs.length > 0
  };
}

function isIllnessVisit(r) {
  const p = (r && r.payload) || {};
  const dept = String(p.department || '').trim();
  const text = `${p.diagnosis || ''} ${p.note || ''}`.trim();
  const hasAcuteKeyword = /发烧|发热|感染|炎症|肺炎|支气管|肠胃炎|腹泻|呕吐|中耳炎|结膜炎|手足口|疱疹|溃疡|急性|感冒|咳嗽/.test(
    text
  );
  // 明确标注常规体检/接种/涂氟/筛查且无急性病关键词时，不视为生病
  if (/体检|儿保|疫苗|接种|涂氟|筛查|常规检查|复查正常/.test(text) && !hasAcuteKeyword) {
    return false;
  }
  // 儿保科、口腔科、眼科默认属常规保健/检查科室，仅在明确记录急性症状/诊断时触发护理期
  if (ROUTINE_VISIT_DEPTS.includes(dept)) {
    return hasAcuteKeyword;
  }
  return true;
}

/**
 * 汇聚某一天的「当日待办/到期计划」与「基于记录结果发现的需注意观察内容」
 * - 疫苗/儿保提前一周（7天）内提醒，不再过早展示
 * - 过敏与新食材观察仅在提醒处显示近 2 天（48小时）
 * - 生病期间自动切换为生病期饮食与护理提示，暂停日常五大类缺项与户外时长催促
 */
function buildTodayReminders(records, plans, todos, nowTs, options) {
  const now = nowTs || Date.now();
  const opts = options || {};
  const sickDismissedAt = Number(opts.sickDismissedAt) || 0;
  const todayStr = formatDate(now);
  const hour = new Date(now).getHours();

  // 1. 疫苗与儿保计划：仅提醒已逾期、今日到期及未来 7 天（提前一周）内的计划
  const pendingPlansSorted = (plans || [])
    .filter((p) => p && p.status !== 'done')
    .map((p) => {
      const cd = getPlanCountdown(p.dueDate, p.status, now);
      return { p, cd };
    })
    .sort((a, b) => a.cd.daysDiff - b.cd.daysDiff);

  const matchedPlans = pendingPlansSorted.filter(
    ({ p, cd }) => (p.dueDate && p.dueDate <= todayStr) || cd.daysDiff <= 7
  );

  const planItems = matchedPlans.map(({ p, cd }) => ({
    id: p._id,
    source: 'plan',
    category: p.category || '疫苗',
    icon: p.category === '体检' ? '🩺' : '💉',
    title: p.title,
    tagText: p.dueDate < todayStr ? '已逾期' : p.dueDate === todayStr ? '今日计划' : cd.text,
    tagClass: p.dueDate && p.dueDate <= todayStr ? 'pill-red' : cd.badgeClass || 'pill-warm',
    note: p.note || (p.dueDate ? `计划日期：${p.dueDate}` : ''),
    dueDate: p.dueDate || ''
  }));

  const rawTodoItems = [];
  (todos || []).forEach((t) => {
    if (!t || t.done) return;
    const due = String(t.dueDate || '').trim();
    const isOverdue = Boolean(due && due < todayStr);
    const isToday = due === todayStr;
    const isUrgentNoDate = Boolean(!due && t.urgent);
    if (!isOverdue && !isToday && !isUrgentNoDate) return;

    let rank = 2;
    let tagText = '急需';
    let tagClass = 'pill-red';
    if (isOverdue) {
      rank = 0;
      tagText = '已逾期';
      tagClass = 'pill-red';
    } else if (isToday) {
      rank = 1;
      tagText = t.urgent ? '今日·急' : '今日待办';
      tagClass = t.urgent ? 'pill-red' : 'pill-warm';
    }

    const isMedTodo =
      t.category !== 'shopping' && isMedicineRelatedText(`${t.title || ''} ${t.note || ''}`);
    rawTodoItems.push({
      id: t._id,
      source: 'todo',
      category: t.category || 'shopping',
      icon: isMedTodo ? '💊' : t.category === 'memo' ? '📝' : '🛒',
      title: t.title,
      tagText,
      tagClass,
      note: t.note || '',
      dueDate: due,
      ...(isMedTodo
        ? {
            isMedicineNotice: true,
            noticeKey: `todo_med_${t._id}`,
            medicine: t.title,
            dosage: '',
            remindAt: now + 3600000
          }
        : {}),
      _rank: rank,
      _createdAt: Number(t.createdAt) || 0
    });
  });

  rawTodoItems.sort((a, b) => {
    if (a._rank !== b._rank) return a._rank - b._rank;
    return b._createdAt - a._createdAt;
  });

  const todayTodoItems = planItems.concat(
    rawTodoItems.map(({ _rank, _createdAt, ...rest }) => rest)
  );

  // 2. 基于今日及近期关键安全记录发现需注意观察的内容
  const sorted = (records || [])
    .slice()
    .sort((a, b) => (Number(b.recordTime) || 0) - (Number(a.recordTime) || 0));
  const todayRecs = sorted.filter((r) => isSameDay(r.recordTime, now));
  const alerts = [];

  // 判断当前是否处于「生病期间」（近48小时有 >=37.3℃ 发热、症状、用药、急性生病就诊或水样稀便；
  // 若用户已手动标记「已痊愈」，仅看该时间点之后的新记录，且排除误填的未来时间戳）
  const isWithinWindow = (ts, windowMs) => {
    const t = Number(ts) || 0;
    return t > 0 && now - t >= 0 && now - t <= windowMs;
  };
  const isActiveSickTs = (ts) => {
    const t = Number(ts) || 0;
    return t > sickDismissedAt && isWithinWindow(t, SICK_PERIOD_WINDOW_MS);
  };
  const recent48HealthAll = sorted.filter(
    (r) => r.type === 'health' && isWithinWindow(r.recordTime, SICK_PERIOD_WINDOW_MS)
  );
  const recent48Health = recent48HealthAll.filter((r) => isActiveSickTs(r.recordTime));
  const recent48Visits = sorted.filter(
    (r) => r.type === 'visit' && isActiveSickTs(r.recordTime) && isIllnessVisit(r)
  );
  const recent24Health = recent48Health.filter(
    (r) => isWithinWindow(r.recordTime, 24 * 3600000)
  );
  const feverRecs = recent24Health.filter(
    (r) => r.payload && Number(r.payload.temperature) >= SICK_FEVER_THRESHOLD
  );
  const recent48Symptoms = new Set();
  let hasRecent48Fever = false;
  let hasRecent48Med = false;
  recent48Health.forEach((r) => {
    const p = r.payload || {};
    if (Number(p.temperature) >= SICK_FEVER_THRESHOLD) hasRecent48Fever = true;
    if (p.medicine && String(p.medicine).trim()) hasRecent48Med = true;
    if (Array.isArray(p.symptoms)) {
      p.symptoms.forEach((s) => recent48Symptoms.add(s));
    }
  });
  const todayPoops = todayRecs.filter((r) => r.type === 'poop');
  const hasRecent48WateryPoop = sorted.some(
    (r) =>
      r.type === 'poop' &&
      isActiveSickTs(r.recordTime) &&
      r.payload &&
      r.payload.consistency === '水样稀便'
  );
  const hasGiSymptom =
    hasRecent48WateryPoop ||
    recent48Symptoms.has('腹泻') ||
    recent48Symptoms.has('呕吐');
  const hasRespSymptom =
    hasRecent48Fever ||
    recent48Symptoms.has('发烧') ||
    recent48Symptoms.has('咳嗽') ||
    recent48Symptoms.has('流涕') ||
    recent48Symptoms.has('鼻塞');

  const isSickPeriod = Boolean(
    hasRecent48Fever ||
      hasRecent48Med ||
      recent48Symptoms.size > 0 ||
      recent48Visits.length > 0 ||
      hasRecent48WateryPoop
  );

  // 2.0 已设定下次服药时间的用药提醒（近24小时按药品名取最新一条；已标记痊愈则不再提示之前疗程）
  const seenMedNames = new Set();
  const notifiedMedRecordIds = new Set();
  sorted
    .filter(
      (r) =>
        r.type === 'health' &&
        r.payload &&
        r.payload.medicine &&
        isActiveSickTs(r.recordTime) &&
        isWithinWindow(r.recordTime, 24 * 3600000)
    )
    .forEach((r) => {
      const med = String(r.payload.medicine).trim();
      if (!med || seenMedNames.has(med)) return;
      seenMedNames.add(med);

      const nextRemindAt = Number(r.payload.nextRemindAt) || 0;
      if (nextRemindAt <= 0) return;

      notifiedMedRecordIds.add(r._id);
      const dosage = r.payload.dosage ? String(r.payload.dosage).trim() : '';
      const dosageStr = dosage ? `（剂量 ${dosage}）` : '';
      const timeStr = formatTime(nextRemindAt);
      const minHours = getAntipyreticMinHours(med);

      if (nextRemindAt <= now) {
        const overdueMin = Math.max(0, Math.round((now - nextRemindAt) / 60000));
        const overdueText =
          overdueMin >= 60
            ? `已过 ${Math.floor(overdueMin / 60)}小时${overdueMin % 60}分`
            : overdueMin > 0
              ? `已到时间（超过 ${overdueMin} 分钟）`
              : '已到服药时间';
        alerts.push({
          level: 'danger',
          icon: '⏰',
          title: '已到吃药时间',
          subTag: med,
          text: `原定 ${timeStr} 服用${dosageStr}，${overdueText}，请核对体温与症状后喂服。`,
          targetTab: 'medicine',
          isMedicineNotice: true,
          isDueNow: true,
          noticeKey: `med_due_${r._id}`,
          remindAt: nextRemindAt,
          medicine: med,
          dosage
        });
      } else {
        const remainMin = Math.max(1, Math.round((nextRemindAt - now) / 60000));
        const remainText =
          remainMin >= 60
            ? `${Math.floor(remainMin / 60)}小时${remainMin % 60 > 0 ? (remainMin % 60) + '分' : ''}`
            : `${remainMin}分钟`;
        const intervalWarn = minHours > 0 ? `（间隔需满 ${minHours} 小时，切勿提前叠加）` : '';
        alerts.push({
          level: minHours > 0 ? 'danger' : 'warn',
          icon: '💊',
          title: minHours > 0 ? '退烧药间隔与下次提醒' : '下次吃药提醒',
          subTag: med,
          text: `预计 ${timeStr} 可再服${dosageStr}（约 ${remainText}后）${intervalWarn}，可点右侧同步手机通知。`,
          targetTab: 'medicine',
          isMedicineNotice: true,
          isDueNow: false,
          noticeKey: `med_next_${r._id}`,
          remindAt: nextRemindAt,
          medicine: med,
          dosage
        });
      }
    });

  // 2.1 发热与退烧药间隔、异常症状
  if (feverRecs.length > 0) {
    const maxT = Math.max(...feverRecs.map((r) => Number(r.payload.temperature)));
    alerts.push({
      level: maxT >= 38.5 ? 'danger' : 'warn',
      icon: '🌡️',
      title: `体温偏高观察（近24小时最高 ${maxT.toFixed(1)}℃）`,
      text:
        maxT >= 38.5
          ? '注意观察宝宝精神反应与尿量，必要时按医嘱退热或及时就医。'
          : '建议少穿盖、物理降温并勤测体温，多补充温水。',
      targetTab: 'health'
    });
  }

  const recentFeverMed = sorted.find((r) => {
    if (r.type !== 'health' || !r.payload || !r.payload.medicine) return false;
    const minH = getAntipyreticMinHours(r.payload.medicine);
    if (minH <= 0) return false;
    return isWithinWindow(r.recordTime, minH * 3600000);
  });
  if (recentFeverMed && !notifiedMedRecordIds.has(recentFeverMed._id)) {
    const minH = getAntipyreticMinHours(recentFeverMed.payload.medicine);
    const rel = formatRelativeDuration(recentFeverMed.recordTime, now);
    alerts.push({
      level: 'danger',
      icon: '💊',
      title: '退烧药间隔提醒',
      subTag: recentFeverMed.payload.medicine,
      text: `距离上次用药（${rel.text}）不足 ${minH} 小时，切勿重复叠加同类退烧药。`,
      targetTab: 'medicine',
      isMedicineNotice: true,
      noticeKey: `med_interval_${recentFeverMed._id}`,
      medicine: recentFeverMed.payload.medicine,
      dosage: recentFeverMed.payload.dosage || '',
      remindAt: Number(recentFeverMed.recordTime) + minH * 3600000
    });
  }

  const symptomSet = new Set();
  todayRecs
    .filter((r) => r.type === 'health' && isActiveSickTs(r.recordTime))
    .forEach((r) => {
      const syms = (r.payload && Array.isArray(r.payload.symptoms) && r.payload.symptoms) || [];
      syms.forEach((s) => {
        if (/腹泻|呕吐|皮疹|精神差/.test(s)) symptomSet.add(s);
      });
    });
  if (symptomSet.size > 0) {
    alerts.push({
      level: 'warn',
      icon: '🩺',
      title: `今日出现重点症状：${Array.from(symptomSet).join('、')}`,
      text: '建议清淡易消化饮食并少量多次补水，如有精神萎靡或明显少尿请及时就医。',
      targetTab: 'health'
    });
  }

  // 2.15 生病期专属饮食与护理提示（与日常饮食提示区分）
  if (isSickPeriod) {
    if (hasGiSymptom) {
      alerts.push({
        level: 'warn',
        icon: '🥣',
        title: '生病期饮食提示',
        subTag: '肠胃不适 / 腹泻呕吐',
        text: '暂停油腻、生冷及高糖水果，以清淡米粥、烂面、蒸苹果等易消化食物为主，少量多餐，重点补温水或口服补液盐防脱水，暂不添加新食材。',
        targetTab: 'diet',
        isSickCareAlert: true
      });
    } else if (hasRespSymptom) {
      alerts.push({
        level: 'info',
        icon: '🥣',
        title: '生病期饮食提示',
        subTag: '发热 / 呼吸道不适',
        text: '生病期胃口下降属正常，不必强求五大类齐全，优先温热清淡流质或半流质（粥、汤面、蒸蛋）并多喝温水/奶液，暂不引入新食材。',
        targetTab: 'diet',
        isSickCareAlert: true
      });
    } else {
      alerts.push({
        level: 'info',
        icon: '🥣',
        title: '生病护理期饮食提示',
        text: '期间以清淡易消化饮食为主、少量多次补水，不必强求辅食进食量，待痊愈后再逐步恢复正常饮食与新食材尝试。',
        targetTab: 'diet',
        isSickCareAlert: true
      });
    }
  }

  // 2.18 尿量异常或生病期脱水观察
  const todayUrines = todayRecs.filter((r) => r.type === 'urine');
  const abnormalUrine = todayUrines.find((r) => {
    const p = r.payload || {};
    return (
      p.volume === '偏少' ||
      p.volume === '明显减少/无尿' ||
      p.color === '深黄/茶色' ||
      p.color === '异常色' ||
      p.state === '排尿哭闹'
    );
  });
  if (abnormalUrine) {
    const p = abnormalUrine.payload || {};
    const desc = [p.volume, p.color, p.state && p.state !== '无异常' ? p.state : '']
      .filter(Boolean)
      .join(' · ');
    alerts.push({
      level: p.volume === '明显减少/无尿' || p.color === '异常色' ? 'danger' : 'warn',
      icon: '💦',
      title: `今日排尿需观察（${desc || '尿量偏少'}）`,
      text: '建议少量多次补充温水、母乳或口服补液盐；若超6小时无尿或伴精神差请及时就医。',
      targetTab: 'urine'
    });
  } else if (isSickPeriod && (hasRecent48Fever || hasGiSymptom) && hour >= 7 && hour < 22) {
    const recentUrines = sorted.filter(
      (r) => r.type === 'urine' && isWithinWindow(r.recordTime, 48 * 3600000)
    );
    if (recentUrines.length > 0) {
      const rel = formatRelativeDuration(recentUrines[0].recordTime, now);
      if (rel.hours >= 6) {
        alerts.push({
          level: 'warn',
          icon: '💦',
          title: `生病期已 ${Math.floor(rel.hours)} 小时未记排尿`,
          text: '发热或腹泻期间需留意尿布湿度与排尿间隔，及时补水并在健康页记录尿量。',
          targetTab: 'urine'
        });
      }
    } else if (hour >= 10) {
      alerts.push({
        level: 'info',
        icon: '💦',
        title: '生病期请留意宝宝尿量与尿布湿度',
        text: '发热或腹泻期间建议记录排尿次数，若白天超过 6 小时无尿请及时补液或就医。',
        targetTab: 'urine'
      });
    }
  }

  // 2.2 饮食过敏观察与新食材观察（仅显示近 2 天 / 48 小时，且排除“无异常”等阴性备注）
  const recent48AllergyDiet = sorted.find(
    (r) =>
      r.type === 'diet' &&
      r.payload &&
      isRealAllergyNote(r.payload.allergyNote) &&
      isWithinWindow(r.recordTime, 48 * 3600000)
  );
  const recent48AllergyFruit = sorted.find(
    (r) =>
      r.type === 'fruit' &&
      r.payload &&
      (r.payload.reaction === '需观察过敏' ||
        (isRealAllergyNote(r.payload.note) && /过敏|红疹|泛红|起疹/.test(String(r.payload.note || '')))) &&
      isWithinWindow(r.recordTime, 48 * 3600000)
  );
  const latestAllergyRec =
    recent48AllergyDiet && recent48AllergyFruit
      ? recent48AllergyDiet.recordTime >= recent48AllergyFruit.recordTime
        ? recent48AllergyDiet
        : recent48AllergyFruit
      : recent48AllergyDiet || recent48AllergyFruit;

  if (latestAllergyRec) {
    const p = latestAllergyRec.payload || {};
    const foodLabel =
      latestAllergyRec.type === 'fruit'
        ? p.fruitName || '水果'
        : p.dishName || p.food || '近期食材';
    const noteText =
      latestAllergyRec.type === 'fruit'
        ? p.note || '需观察过敏反应'
        : p.allergyNote;
    alerts.push({
      level: 'danger',
      icon: '⚠️',
      title: `过敏观察（近2天）：${foodLabel}`,
      text: `${noteText}（暂缓同款食材并观察皮肤与大便，可在辅食页查看全部过敏汇总）`,
      targetTab: 'diet'
    });
  }

  const recent48NewFoods = sorted.filter(
    (r) =>
      r.type === 'diet' &&
      r.payload &&
      r.payload.isNewFood &&
      isWithinWindow(r.recordTime, 48 * 3600000)
  );
  if (recent48NewFoods.length > 0) {
    const names = Array.from(
      new Set(
        recent48NewFoods.map(
          (r) => (r.payload && (r.payload.dishName || r.payload.food)) || '新食材'
        )
      )
    )
      .slice(0, 3)
      .join('、');
    alerts.push({
      level: 'warn',
      icon: '🥗',
      title: isSickPeriod
        ? '生病期引入新食材，建议重点留意 2 天反应'
        : '近2天引入新食材，留意 48 小时反应',
      text: isSickPeriod
        ? `已记录「${names}」，生病期肠胃较敏感，留意口周皮疹、呕吐或大便变化，后续建议痊愈后再试新食材。`
        : `已记录「${names}」，注意观察口周/躯干皮疹、呕吐或大便性状变化（仅观察2天）。`,
      targetTab: 'diet'
    });
  }

  const todayDiets = todayRecs.filter((r) => r.type === 'diet');
  const refuseSet = new Set();
  todayDiets.forEach((r) => {
    const p = r.payload || {};
    if (p.appetite === '拒食' || p.appetite === '未吃') refuseSet.add(p.mealType || '饮食');
    const fg = p.foodGroups || {};
    config.FOOD_CATEGORIES.forEach((cat) => {
      if (fg[cat.key] && (fg[cat.key].amount === '拒食' || fg[cat.key].amount === '未吃')) {
        refuseSet.add(cat.label);
      }
    });
  });
  if (refuseSet.size > 0) {
    alerts.push({
      level: isSickPeriod ? 'info' : 'warn',
      icon: '🍚',
      title: `今日出现拒食/未吃（${Array.from(refuseSet).join('、')}）`,
      text: isSickPeriod
        ? '生病期间胃口偏弱很常见，无需强喂固体辅食，优先保证奶量、温水或清淡流食即可。'
        : '建议观察宝宝胃口或是否长牙/积食，避免强喂，下一顿换温和烹饪方式再试。',
      targetTab: 'diet'
    });
  }

  // 非生病期间，才做日常饮食五大类营养缺项提醒
  if (!isSickPeriod && hour >= 13 && todayDiets.length > 0) {
    const groupCounts = { meat: 0, seafood: 0, egg: 0, veg: 0, staple: 0 };
    todayDiets.forEach((r) => {
      const p = (r && r.payload) || {};
      config.FOOD_CATEGORIES.forEach((cat) => {
        if (hasDietCategory(p, cat.key)) groupCounts[cat.key] += 1;
      });
    });
    const hasProtein = groupCounts.meat > 0 || groupCounts.seafood > 0 || groupCounts.egg > 0;
    const missingLabels = [];
    if (!hasProtein) missingLabels.push('肉禽/海鲜/蛋');
    if (groupCounts.veg === 0) missingLabels.push('蔬菜');
    if (groupCounts.staple === 0) missingLabels.push('主食');
    if (missingLabels.length > 0 && missingLabels.length < 3) {
      alerts.push({
        level: 'info',
        icon: '🥦',
        title: `今日日常饮食暂缺：${missingLabels.join('、')}`,
        text: '晚餐或加餐可优先补齐对应食材，保持营养均衡。',
        targetTab: 'diet'
      });
    }
  }

  // 2.3 排便异常与超过48小时未排便
  const abnormalPoop = todayPoops.find((r) => {
    const p = r.payload || {};
    return p.consistency === '水样稀便' || p.consistency === '偏干硬' || p.color === '异常色';
  });
  if (abnormalPoop) {
    const p = abnormalPoop.payload;
    alerts.push({
      level: 'danger',
      icon: '💩',
      title: `今日排便需观察（${p.consistency || p.color}）`,
      text:
        p.consistency === '水样稀便'
          ? '注意多次少量补充温水/口服补液盐，记录后续次数、尿量与体温变化。'
          : '注意多饮温水、增加富含膳食纤维蔬果，并配合顺时针轻揉腹部。',
      targetTab: 'poop'
    });
  }

  const allPoops = sorted.filter((r) => r.type === 'poop');
  if (allPoops.length > 0) {
    const poopRel = formatRelativeDuration(allPoops[0].recordTime, now);
    if (poopRel.hours >= 48) {
      alerts.push({
        level: 'warn',
        icon: '⏳',
        title: `已超 48 小时未记录排便（${poopRel.text}）`,
        text: '留意宝宝是否肚子发硬、烦躁哭闹，可适当多喝温水与多活动。',
        targetTab: 'poop'
      });
    }
  }

  // 2.4 睡眠易醒/夜啼（按醒来时间归属今日，覆盖跨午夜夜觉）
  const roughSleep = sorted.find(
    (r) =>
      r.type === 'sleep' &&
      r.payload &&
      isSameDay(r.payload.endTime || r.recordTime, now) &&
      (r.payload.quality === '易醒' || r.payload.quality === '夜啼')
  );
  if (roughSleep) {
    alerts.push({
      level: 'warn',
      icon: '😴',
      title: `今日睡眠出现「${roughSleep.payload.quality}」`,
      text: isSickPeriod
        ? '生病期间夜间易醒属常见现象，注意监测体温与鼻塞情况，及时安抚补水。'
        : '建议核对卧室温度（20~24℃）与穿盖是否捂热，留意出牙期安抚。',
      targetTab: 'sleep'
    });
  }

  // 2.5 傍晚户外不足（仅日常健康期提醒；生病期间不催户外）与补剂提醒
  const todayOutdoorMin = todayRecs
    .filter((r) => r.type === 'outdoor')
    .reduce((sum, r) => sum + (Number(r.payload && r.payload.durationMin) || 0), 0);
  if (!isSickPeriod && hour >= 16 && todayOutdoorMin < 60) {
    alerts.push({
      level: 'info',
      icon: '🌳',
      title: `今日户外自然光仅 ${todayOutdoorMin} 分钟`,
      text: '傍晚天气允许可再带宝宝下楼散步晒会儿自然光（每日目标 120 分钟）。',
      targetTab: 'outdoor'
    });
  }

  const configuredSupps = Array.isArray(opts.supplementPresets)
    ? opts.supplementPresets.filter(Boolean)
    : config.SUPPLEMENT_PRESETS || ['维生素AD'];
  const doneSuppNames = new Set(
    todayRecs
      .filter((r) => r.type === 'supplement' && r.payload && r.payload.name)
      .map((r) => String(r.payload.name).trim())
  );
  const missingSupps = configuredSupps.filter((name) => !doneSuppNames.has(name));
  if (hour >= 18 && missingSupps.length > 0) {
    alerts.push({
      level: 'info',
      icon: '💊',
      title: `今日尚未打卡：${missingSupps.slice(0, 3).join(' / ')}`,
      text: '睡前别忘确认今天是否已喂服常规补剂，点此查看今日补剂区。',
      targetTab: 'supplement'
    });
  }

  alerts.sort((a, b) => (LEVEL_RANK[a.level] ?? 9) - (LEVEL_RANK[b.level] ?? 9));

  const urgentAlerts = alerts.filter((a) => a.level !== 'info');
  const infoAlerts = alerts.filter((a) => a.level === 'info');
  const combinedItems = [
    ...urgentAlerts.map((a, idx) => ({ ...a, kind: 'alert', uid: `alert_u_${idx}` })),
    ...todayTodoItems.map((t) => ({ ...t, kind: 'todo', uid: `todo_${t.id}` })),
    ...infoAlerts.map((a, idx) => ({ ...a, kind: 'alert', uid: `alert_i_${idx}` }))
  ];

  return {
    todayStr,
    isSickPeriod,
    todayTodoItems,
    observationAlerts: alerts,
    combinedItems,
    todoCount: todayTodoItems.length,
    alertCount: alerts.length,
    totalCount: combinedItems.length,
    hasItems: combinedItems.length > 0
  };
}

function evaluateUrineAlert({ latest, allRecords, nowTs }) {
  const now = nowTs || Date.now();
  if (!latest) {
    return {
      lastAgoText: '暂无记录',
      latestDesc: '暂无排尿记录',
      needAttention: false,
      alertText: '',
      staleHint: ''
    };
  }
  const rel = formatRelativeDuration(latest.recordTime, now);
  const lp = latest.payload || {};
  const lastAgoText = rel.text;
  const latestDesc = `${lp.volume || '正常'}${lp.color ? ' · ' + lp.color : ''}${
    lp.state && lp.state !== '无异常' ? ' · ' + lp.state : ''
  }`;
  const latestIsAbnormal =
    lp.volume === '偏少' ||
    lp.volume === '明显减少/无尿' ||
    lp.color === '深黄/茶色' ||
    lp.color === '异常色' ||
    lp.state === '排尿哭闹';

  const hasRecentIllness48h = (allRecords || []).some((r) => {
    if (!r || !r.recordTime) return false;
    const diff = now - Number(r.recordTime);
    if (diff < 0 || diff > 48 * 3600000) return false;
    const p = r.payload || {};
    if (r.type === 'health') {
      if (Number(p.temperature) >= 37.3) return true;
      if (Array.isArray(p.symptoms) && p.symptoms.some((s) => /腹泻|呕吐|发烧|发热/.test(String(s)))) {
        return true;
      }
    }
    if (r.type === 'poop') {
      if (/稀水|水样|腹泻|黏液|血丝/.test(`${p.consistency || ''} ${p.note || ''}`)) {
        return true;
      }
    }
    return false;
  });

  const curHour = new Date(now).getHours();
  const isDaytimeActive = curHour >= 7 && curHour < 22;

  let needAttention = false;
  let alertText = '';
  let staleHint = '';

  if (rel.hours > 36) {
    staleHint = '最近一次排尿记录距今较久，如宝宝近期发烧、腹泻或天热，可重新开始追踪尿量。';
  } else if (latestIsAbnormal) {
    needAttention = true;
    alertText = '最近一次排尿偏少/浓缩或伴不适，请少量多次补水，若持续少尿或精神差请及时就医。';
  } else if (rel.hours >= 6 && (isDaytimeActive || hasRecentIllness48h)) {
    needAttention = true;
    alertText = `已超过 ${Math.floor(rel.hours)} 小时未记录排尿，发热或腹泻期间需重点留意尿布湿度防脱水。`;
  }

  return {
    lastAgoText,
    latestDesc,
    needAttention,
    alertText,
    staleHint
  };
}

module.exports = {
  buildTodayReminders,
  isIllnessVisit,
  identifyAntipyretic,
  getAntipyreticMinHours,
  evaluateAntipyreticSafety,
  evaluateUrineAlert
};
