function pad2(n) {
  return n < 10 ? '0' + n : String(n);
}

function toDateObj(input) {
  if (input instanceof Date) return input;
  if (typeof input === 'number') return new Date(input);
  if (typeof input === 'string') {
    const raw = input.trim();
    if (!raw) return new Date();
    // 保留标准 ISO 8601（含 T 或 Z），仅对 YYYY-MM-DD[ HH:mm:ss] 做 iOS 兼容斜杠替换
    const parsed = /[T ]/.test(raw) && /Z|[+-]\d{2}:?\d{2}$/i.test(raw)
      ? new Date(raw)
      : new Date(raw.replace(/-/g, '/'));
    if (!isNaN(parsed.getTime())) return parsed;
  }
  return new Date();
}

function formatDate(ts) {
  const d = toDateObj(ts);
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

function formatTime(ts) {
  const d = toDateObj(ts);
  return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

function formatDateTime(ts) {
  const d = toDateObj(ts);
  return `${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

function formatDurationMin(minutes) {
  const total = Math.max(0, Math.round(Number(minutes) || 0));
  const h = Math.floor(total / 60);
  const m = total % 60;
  if (h > 0 && m > 0) return `${h}小时${m}分`;
  if (h > 0) return `${h}小时`;
  return `${m}分钟`;
}

function addMonthsToDateStr(dateStr, months) {
  const parts = String(dateStr || formatDate(Date.now())).split('-').map(Number);
  if (parts.length !== 3 || parts.some(isNaN)) {
    return formatDate(Date.now());
  }
  const origYear = parts[0];
  const origMonth = parts[1] - 1;
  const origDay = parts[2];
  const totalMonths = origMonth + Number(months || 0);
  const targetYear = origYear + Math.floor(totalMonths / 12);
  const targetMonth = ((totalMonths % 12) + 12) % 12;
  const lastDay = new Date(targetYear, targetMonth + 1, 0).getDate();
  const targetDay = Math.min(origDay, lastDay);
  return `${targetYear}-${pad2(targetMonth + 1)}-${pad2(targetDay)}`;
}

function isSameDay(ts1, ts2) {
  return formatDate(ts1) === formatDate(ts2);
}

function parseDateTimeInputs(dateStr, timeStr) {
  const d = (dateStr || formatDate(Date.now())).split('-').map(Number);
  const t = (timeStr || formatTime(Date.now())).split(':').map(Number);
  return new Date(d[0], (d[1] || 1) - 1, d[2] || 1, t[0] || 0, t[1] || 0, 0, 0).getTime();
}

/**
 * 计算宝宝月龄与可读年龄，例如 "1岁6个月12天"
 */
function calcBabyAge(birthDateStr, nowTs) {
  if (!birthDateStr) {
    return { text: '未设置出生日期', totalMonths: null, valid: false };
  }
  const parts = String(birthDateStr).split('-').map(Number);
  if (parts.length !== 3 || parts.some(isNaN)) {
    return { text: '出生日期格式有误', totalMonths: null, valid: false };
  }
  const birth = new Date(parts[0], parts[1] - 1, parts[2]);
  const now = toDateObj(nowTs != null ? nowTs : Date.now());
  const nowDay = new Date(now.getFullYear(), now.getMonth(), now.getDate());

  if (nowDay < birth) {
    const diffDays = Math.ceil((birth.getTime() - nowDay.getTime()) / 86400000);
    return { text: `距预产期还有${diffDays}天`, totalMonths: 0, valid: true, isUnborn: true };
  }

  let years = nowDay.getFullYear() - birth.getFullYear();
  let months = nowDay.getMonth() - birth.getMonth();
  let days = nowDay.getDate() - birth.getDate();

  if (days < 0) {
    months -= 1;
    // 以“上一个满月纪念日（若当月天数不足则钳制至月末）”计算剩余天数，避免 30/31 日出生在 3 月初算出负天数
    const prevMonthYear = nowDay.getMonth() === 0 ? nowDay.getFullYear() - 1 : nowDay.getFullYear();
    const prevMonthIdx = nowDay.getMonth() === 0 ? 11 : nowDay.getMonth() - 1;
    const prevMonthLastDay = new Date(prevMonthYear, prevMonthIdx + 1, 0).getDate();
    const prevAnnivDay = Math.min(birth.getDate(), prevMonthLastDay);
    const prevAnniv = new Date(prevMonthYear, prevMonthIdx, prevAnnivDay);
    days = Math.max(0, Math.round((nowDay.getTime() - prevAnniv.getTime()) / 86400000));
  }
  if (months < 0) {
    years -= 1;
    months += 12;
  }

  const totalMonths = Number((years * 12 + months + days / 30).toFixed(1));
  const segs = [];
  if (years > 0) segs.push(`${years}岁`);
  if (months > 0 || years > 0) segs.push(`${months}个月`);
  segs.push(`${days}天`);

  return {
    text: segs.join(''),
    totalMonths,
    valid: true,
    isUnborn: false
  };
}

/**
 * 格式化距今时长，用于退烧药冷却倒计时与上次饮食提示
 */
function formatRelativeDuration(ts, nowTs) {
  const now = nowTs != null ? nowTs : Date.now();
  const diffMs = Math.max(0, now - ts);
  const totalMinutes = Math.floor(diffMs / 60000);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  const days = Math.floor(hours / 24);
  const remHours = hours % 24;

  let text = '';
  if (days > 0) {
    text = `${days}天${remHours}小时前`;
  } else if (hours > 0) {
    text = `${hours}小时${minutes}分钟前`;
  } else if (minutes > 0) {
    text = `${minutes}分钟前`;
  } else {
    text = '刚刚';
  }

  return {
    text,
    hours: Number((diffMs / 3600000).toFixed(2)),
    minutes: totalMinutes
  };
}

/**
 * 体温分级与家庭护理建议
 */
function classifyTemp(temp) {
  const val = Number(temp);
  if (isNaN(val) || val <= 0) {
    return {
      level: 'unknown',
      label: '未测体温',
      color: '#8C857B',
      bgColor: '#F3EFE9',
      advice: '可随时记录宝宝精神状态、症状或用药情况'
    };
  }
  if (val >= 38.5) {
    return {
      level: 'high',
      label: '高烧',
      color: '#E55B5B',
      bgColor: '#FDECEC',
      advice: '体温 ≥38.5℃，注意观察精神状态，如宝宝不适可遵医嘱使用退烧药并及时补充水分'
    };
  }
  if (val >= 37.3) {
    return {
      level: 'low',
      label: '低烧',
      color: '#E6922E',
      bgColor: '#FFF5E5',
      advice: '处于低热区间，建议减少衣物、多喝温水，每隔1~2小时复测一次体温'
    };
  }
  return {
    level: 'normal',
    label: '正常',
    color: '#5DBB8A',
    bgColor: '#EAF8F0',
    advice: '体温正常，继续观察宝宝饮食和睡眠节奏即可'
  };
}

/**
 * 生成就医问诊可直接复制的病情摘要
 */
function buildMedicalSummary(baby, healthRecords, options) {
  const b = baby || {};
  const opts = options || {};
  const ageInfo = calcBabyAge(b.birthDate);
  const list = (healthRecords || [])
    .slice()
    .sort((a, c) => a.recordTime - c.recordTime);

  const maxLimit = opts.limit ? Number(opts.limit) : 20;
  const recent = list.slice(-maxLimit);
  const isTruncated = list.length > recent.length;
  let maxTemp = 0;
  let maxTempMethod = '';
  const symptomSet = new Set();
  const medSummary = [];
  recent.forEach((item) => {
    const p = item.payload || {};
    const t = Number(p.temperature);
    if (!isNaN(t) && t > maxTemp) {
      maxTemp = t;
      maxTempMethod = p.tempMethod || '';
    }
    if (Array.isArray(p.symptoms)) {
      p.symptoms.forEach((s) => symptomSet.add(s));
    }
    if (p.medicine) {
      medSummary.push(`${p.medicine}${p.dosage ? ' ' + p.dosage : ''}`);
    }
  });

  const recentUrines = Array.isArray(opts.urineRecords)
    ? opts.urineRecords.slice().sort((a, c) => a.recordTime - c.recordTime).slice(-10)
    : [];
  const recentStools = Array.isArray(opts.stoolRecords)
    ? opts.stoolRecords.slice().sort((a, c) => a.recordTime - c.recordTime).slice(-10)
    : [];

  const babyMetaParts = [b.gender === 'girl' ? '女宝' : '男宝', ageInfo.text];
  if (opts.latestWeightText) {
    babyMetaParts.push(`体重 ${opts.latestWeightText}`);
  }
  const allergyText =
    opts.allergyText !== undefined && opts.allergyText !== null
      ? String(opts.allergyText).trim() || '暂无记录'
      : b.allergies
        ? String(b.allergies).trim()
        : '暂无记录';

  const latestStool = recentStools.length > 0 ? recentStools[recentStools.length - 1] : null;
  const latestStoolPayload = (latestStool && latestStool.payload) || {};
  const latestStoolDesc = latestStool
    ? [latestStoolPayload.consistency, latestStoolPayload.color, latestStoolPayload.amount]
        .filter(Boolean)
        .join(' · ')
    : '';

  const headerLines = [
    `【宝宝就医病情摘要${opts.rangeLabel ? ' · ' + opts.rangeLabel : ''}】`,
    `宝宝信息：${b.name || '宝宝'}（${babyMetaParts.join('，')}）`,
    `过敏史：${allergyText}`,
    recent.length > 0 ? `记录范围：${formatDateTime(recent[0].recordTime)} ~ ${formatDateTime(recent[recent.length - 1].recordTime)}` : '记录范围：暂无',
    maxTemp > 0 ? `期间最高体温：${maxTemp.toFixed(1)}℃${maxTempMethod ? `(${maxTempMethod})` : ''}` : '期间最高体温：未记录',
    symptomSet.size > 0 ? `主要症状：${Array.from(symptomSet).join('、')}` : '主要症状：无',
    medSummary.length > 0 ? `期间用药：${medSummary.length}次（最近：${medSummary[medSummary.length - 1]}）` : '期间用药：无',
    recentUrines.length > 0
      ? `近期排尿：${recentUrines.length}次（最近：${(recentUrines[recentUrines.length - 1].payload && recentUrines[recentUrines.length - 1].payload.volume) || '正常'} · ${(recentUrines[recentUrines.length - 1].payload && recentUrines[recentUrines.length - 1].payload.color) || ''}）`
      : null,
    recentStools.length > 0
      ? `近期排便：${recentStools.length}次（最近：${latestStoolDesc || '已记录'}）`
      : null
  ].filter(Boolean);
  const lines = headerLines.concat([
    '',
    isTruncated ? `【时间轴明细（仅展示最近 ${recent.length} 条，共 ${list.length} 条）】` : '【时间轴明细】'
  ]);

  recent.forEach((item) => {
    const p = item.payload || {};
    const parts = [];
    if (p.temperature) {
      const methodStr = p.tempMethod ? `(${p.tempMethod})` : '';
      parts.push(`体温 ${Number(p.temperature).toFixed(1)}℃${methodStr}`);
    }
    if (Array.isArray(p.symptoms) && p.symptoms.length > 0) {
      parts.push(`症状[${p.symptoms.join('、')}]`);
    }
    if (p.medicine) {
      parts.push(`用药[${p.medicine}${p.dosage ? ' ' + p.dosage : ''}]`);
    }
    if (p.note) parts.push(p.note);
    lines.push(`- ${formatDateTime(item.recordTime)}：${parts.join('，') || '健康记录'}`);
  });

  return lines.join('\n');
}

module.exports = {
  formatDate,
  formatTime,
  formatDateTime,
  formatDurationMin,
  addMonthsToDateStr,
  isSameDay,
  parseDateTimeInputs,
  calcBabyAge,
  formatRelativeDuration,
  classifyTemp,
  buildMedicalSummary
};
