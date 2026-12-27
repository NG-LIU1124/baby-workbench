const { addMonthsToDateStr, calcBabyAge, formatDate } = require('./date');

/**
 * 中国 0~6 岁（0~72月龄）国家免疫规划疫苗（2025年百白破最新调整版）与常规儿保体检参考表
 * 参考：
 * 1. 国家疾控局/国家卫健委《国家免疫规划疫苗儿童免疫程序》（含2025年百白破2/4/6/18月龄及6周岁新程序）
 * 2. 国家基本公共卫生服务规范《0~6岁儿童健康管理服务规范》
 * 注：各地接种门诊及自费二类疫苗存在差异，具体接种时间以宝宝《预防接种证》与社区医院预约为准。
 */
const STANDARD_PLANS_0_TO_6 = [
  // 0~12 月龄（婴儿期）
  { targetMonth: 0, category: '疫苗', title: '乙肝疫苗（第1剂）', note: '出生24小时内接种' },
  { targetMonth: 0, category: '疫苗', title: '卡介苗', note: '出生时医院常规接种' },
  { targetMonth: 1, category: '疫苗', title: '乙肝疫苗（第2剂）', note: '1月龄免疫规划疫苗' },
  { targetMonth: 1, category: '体检', title: '1月龄（满月）儿保体检', note: '满月体格发育/黄疸/喂养评估' },
  { targetMonth: 2, category: '疫苗', title: '脊灰灭活疫苗 IPV（第1剂）', note: '2月龄免疫规划疫苗' },
  { targetMonth: 2, category: '疫苗', title: '百白破疫苗（第1剂）', note: '2025年新程序：2月龄起接种第1剂' },
  { targetMonth: 3, category: '疫苗', title: '脊灰灭活疫苗 IPV（第2剂）', note: '3月龄免疫规划疫苗' },
  { targetMonth: 3, category: '体检', title: '3月龄儿保体检', note: '抬头/体格与神经心理发育评估' },
  { targetMonth: 4, category: '疫苗', title: '脊灰减毒活疫苗 bOPV（第3剂）', note: '4月龄免疫规划疫苗' },
  { targetMonth: 4, category: '疫苗', title: '百白破疫苗（第2剂）', note: '2025年新程序：4月龄接种第2剂' },
  { targetMonth: 6, category: '疫苗', title: '乙肝疫苗（第3剂）', note: '6月龄免疫规划疫苗' },
  { targetMonth: 6, category: '疫苗', title: '百白破疫苗（第3剂）', note: '2025年新程序：6月龄接种第3剂' },
  { targetMonth: 6, category: '疫苗', title: 'A群流脑多糖疫苗（第1剂）', note: '6月龄免疫规划疫苗' },
  { targetMonth: 6, category: '体检', title: '6月龄儿保体检（血常规/辅食指导）', note: '半岁常规体检与辅食添加评估' },
  { targetMonth: 8, category: '疫苗', title: '麻腮风疫苗（第1剂）', note: '8月龄免疫规划疫苗' },
  { targetMonth: 8, category: '疫苗', title: '乙脑减毒活疫苗（第1剂）', note: '8月龄免疫规划疫苗' },
  { targetMonth: 8, category: '体检', title: '8月龄儿保体检（听力/血红蛋白）', note: '8月龄常规体检与大运动评估' },
  { targetMonth: 9, category: '疫苗', title: 'A群流脑多糖疫苗（第2剂）', note: '9月龄免疫规划疫苗（距第1剂≥3月）' },

  // 12~72 月龄（1~6岁幼儿与学龄前期）
  { targetMonth: 12, category: '体检', title: '12月龄儿保体检（血常规/发育评估）', note: '满1周岁常规体检' },
  { targetMonth: 18, category: '疫苗', title: '百白破疫苗（第4剂）', note: '18月龄免疫规划疫苗' },
  { targetMonth: 18, category: '疫苗', title: '麻腮风疫苗（第2剂）', note: '18月龄免疫规划疫苗' },
  { targetMonth: 18, category: '疫苗', title: '甲肝减毒活疫苗', note: '18月龄免疫规划疫苗' },
  { targetMonth: 18, category: '体检', title: '1岁半儿保体检（口腔/视力筛查）', note: '18月龄常规体检' },
  { targetMonth: 24, category: '疫苗', title: '乙脑减毒活疫苗（第2剂）', note: '2周岁免疫规划疫苗' },
  { targetMonth: 24, category: '体检', title: '2周岁儿保体检（身高体重/语言评估）', note: '24月龄常规体检' },
  { targetMonth: 30, category: '体检', title: '2岁半儿保体检（视力/龋齿检查）', note: '30月龄常规体检' },
  { targetMonth: 36, category: '疫苗', title: 'A群C群流脑多糖疫苗（第1剂）', note: '3周岁免疫规划疫苗' },
  { targetMonth: 36, category: '体检', title: '3周岁入园前综合体检', note: '36月龄常规体检' },
  { targetMonth: 48, category: '疫苗', title: '脊灰减毒活疫苗 bOPV（第4剂）', note: '4周岁免疫规划疫苗' },
  { targetMonth: 48, category: '体检', title: '4周岁儿保体检（视力与体格）', note: '48月龄常规体检' },
  { targetMonth: 60, category: '体检', title: '5周岁儿保体检（视力/生长评估）', note: '60月龄常规体检' },
  { targetMonth: 72, category: '疫苗', title: '百白破疫苗（第5剂）', note: '2025年新程序：6周岁入学前加强' },
  { targetMonth: 72, category: '疫苗', title: 'A群C群流脑多糖疫苗（第2剂）', note: '6周岁免疫规划疫苗' },
  { targetMonth: 72, category: '体检', title: '6周岁入学前儿保体检', note: '72月龄入学前视力/口腔/综合评估' }
];

function generatePlansForBaby(birthDateStr, nowTs) {
  const now = nowTs != null ? nowTs : Date.now();
  const ageInfo = calcBabyAge(birthDateStr, now);
  const curMonths = ageInfo.totalMonths != null ? ageInfo.totalMonths : 0;

  return STANDARD_PLANS_0_TO_6.map((item, idx) => {
    const dueDate = addMonthsToDateStr(birthDateStr, item.targetMonth);
    const isPastAge = item.targetMonth < curMonths - 2;
    return {
      _id: `plan_std_${item.targetMonth}_${idx}`,
      category: item.category,
      title: item.title,
      targetMonth: item.targetMonth,
      dueDate,
      status: 'pending',
      doneDate: '',
      isPastAge,
      note: item.note,
      creatorRole: '系统标准',
      source: 'standard',
      createdAt: now
    };
  });
}

function parseDayStart(dateStr) {
  const parts = String(dateStr || '').split('-').map(Number);
  if (parts.length !== 3 || parts.some(isNaN)) return null;
  return new Date(parts[0], parts[1] - 1, parts[2]).getTime();
}

function getPlanCountdown(dueDateStr, status, nowTs) {
  if (status === 'done') {
    return {
      text: '已完成',
      badgeClass: 'pill-green',
      daysDiff: 9999,
      isUrgent: false
    };
  }
  const now = nowTs != null ? nowTs : Date.now();
  const d = new Date(now);
  const todayStart = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const dueStart = parseDayStart(dueDateStr);
  if (dueStart == null) {
    return {
      text: '待安排',
      badgeClass: 'pill-gray',
      daysDiff: 999,
      isUrgent: false
    };
  }
  const daysDiff = Math.round((dueStart - todayStart) / 86400000);
  if (daysDiff < 0) {
    return {
      text: `已逾期${Math.abs(daysDiff)}天`,
      badgeClass: 'pill-red',
      daysDiff,
      isUrgent: true
    };
  }
  if (daysDiff === 0) {
    return {
      text: '今天到期',
      badgeClass: 'pill-red',
      daysDiff: 0,
      isUrgent: true
    };
  }
  if (daysDiff <= 7) {
    return {
      text: `还有${daysDiff}天`,
      badgeClass: 'pill-warm',
      daysDiff,
      isUrgent: true
    };
  }
  return {
    text: `还有${daysDiff}天`,
    badgeClass: 'pill-gray',
    daysDiff,
    isUrgent: false
  };
}

/**
 * 常用自费二类疫苗推荐分组（供家长按需多选一键导入）
 */
const OPTIONAL_VACCINE_GROUPS = [
  {
    key: 'pcv13',
    name: '13价肺炎结合疫苗',
    desc: '预防肺炎链球菌引起的肺炎/中耳炎/脑膜炎（2/4/6/12月龄共4剂）',
    doses: [
      { targetMonth: 2, title: '13价肺炎疫苗（第1剂·自费）', note: '二类推荐，2月龄起接种' },
      { targetMonth: 4, title: '13价肺炎疫苗（第2剂·自费）', note: '二类推荐，距第1剂间隔1~2月' },
      { targetMonth: 6, title: '13价肺炎疫苗（第3剂·自费）', note: '二类推荐，基础免疫第3剂' },
      { targetMonth: 12, title: '13价肺炎疫苗（第4剂·自费）', note: '二类推荐，12~15月龄加强' }
    ]
  },
  {
    key: 'rv5',
    name: '五价轮状病毒疫苗',
    desc: '口服预防婴幼儿秋季腹泻（2/4/6月龄共3剂，首剂需12周龄前）',
    doses: [
      { targetMonth: 2, title: '五价轮状病毒疫苗（第1剂·自费）', note: '口服，建议6~12周龄内服第1剂' },
      { targetMonth: 4, title: '五价轮状病毒疫苗（第2剂·自费）', note: '口服，距第1剂间隔4~10周' },
      { targetMonth: 6, title: '五价轮状病毒疫苗（第3剂·自费）', note: '口服，32周龄前完成' }
    ]
  },
  {
    key: 'ev71',
    name: '手足口病 EV71 疫苗',
    desc: '预防重症手足口病（6/7月龄共2剂，间隔1个月）',
    doses: [
      { targetMonth: 6, title: '手足口 EV71 疫苗（第1剂·自费）', note: '6月龄起可接种，预防重症手足口' },
      { targetMonth: 7, title: '手足口 EV71 疫苗（第2剂·自费）', note: '距第1剂间隔1个月完成全程' }
    ]
  },
  {
    key: 'varicella',
    name: '水痘减毒活疫苗',
    desc: '预防宝宝水痘与入园交叉感染（12月龄/4周岁共2剂）',
    doses: [
      { targetMonth: 12, title: '水痘疫苗（第1剂·自费）', note: '12~18月龄接种第1剂' },
      { targetMonth: 48, title: '水痘疫苗（第2剂·自费）', note: '4周岁加强第2剂' }
    ]
  },
  {
    key: 'flu',
    name: '流感疫苗（本季）',
    desc: '6月龄以上每年秋冬季建议接种（首次接种通常需2剂，间隔4周）',
    doses: [
      { targetMonth: 0, relativeDays: 7, title: '流感疫苗（本季第1剂·自费）', note: '建议每年9~11月前完成接种' },
      { targetMonth: 0, relativeDays: 35, title: '流感疫苗（本季第2剂·自费）', note: '首次接种距第1剂间隔≥4周；往年打过可删除第2剂' }
    ]
  },
  {
    key: 'ac_conj',
    name: 'AC群流脑结合疫苗',
    desc: '可替代6/9月龄免费A群多糖流脑，保护期更长（3/4/5或6/9月龄）',
    doses: [
      { targetMonth: 6, title: 'AC流脑结合疫苗（第1剂·自费）', note: '二类替代A群流脑多糖，具体以社区门诊为准' },
      { targetMonth: 9, title: 'AC流脑结合疫苗（第2剂·自费）', note: '距第1剂间隔1~3个月' }
    ]
  }
];

function getOptionalDoseTitle(groupKey, dose, nowTs) {
  const rawTitle = String((dose && dose.title) || '').trim();
  if (groupKey === 'flu' && dose && dose.relativeDays != null) {
    const year = new Date(nowTs != null ? nowTs : Date.now()).getFullYear();
    return rawTitle.replace('本季', `${year}季`);
  }
  return rawTitle;
}

function generateOptionalVaccinePlans(birthDateStr, selectedKeys, nowTs) {
  const now = nowTs != null ? nowTs : Date.now();
  const keys = Array.isArray(selectedKeys) ? selectedKeys : [];
  const result = [];

  OPTIONAL_VACCINE_GROUPS.forEach((group) => {
    if (!keys.includes(group.key)) return;
    group.doses.forEach((dose, idx) => {
      let dueDate;
      const title = getOptionalDoseTitle(group.key, dose, now);
      if (dose.relativeDays != null) {
        dueDate = formatDate(now + dose.relativeDays * 86400000);
      } else {
        dueDate = birthDateStr
          ? addMonthsToDateStr(birthDateStr, dose.targetMonth)
          : formatDate(now + (idx + 1) * 30 * 86400000);
      }
      result.push({
        _id: `plan_opt_${group.key}_${idx}_${now}`,
        category: '疫苗',
        title,
        targetMonth: dose.targetMonth || 0,
        dueDate,
        status: 'pending',
        doneDate: '',
        note: dose.note,
        creatorRole: '二类推荐',
        source: 'optional',
        createdAt: now
      });
    });
  });

  return result;
}

/**
 * 宝宝出生日期变更时，计算待完成标准疫苗/儿保计划需要同步更新的预约日期列表
 */
function computeStandardPlanRecalcUpdates(plans, newBirthDate) {
  if (!newBirthDate || !Array.isArray(plans) || plans.length === 0) return [];
  const freshStd = generatePlansForBaby(newBirthDate);
  const stdKeyMap = {};
  const stdTitleMap = {};
  freshStd.forEach((fp) => {
    stdKeyMap[`${fp.category}_${fp.title}`] = fp.dueDate;
    if (!stdTitleMap[fp.title]) {
      stdTitleMap[fp.title] = fp.dueDate;
    }
  });

  const updates = [];
  plans.forEach((p) => {
    if (!p || p.status === 'done') return;
    const cat = String(p.category || '').trim();
    const title = String(p.title || '').trim();
    // 二类自费疫苗与按季度接种的流感疫苗不参与出生日期标准计划重算
    if (p.creatorRole === '二类推荐' || p.source === 'optional' || /流感疫苗/.test(title)) {
      return;
    }
    const keyDue = stdKeyMap[`${cat}_${title}`];
    const titleDue = stdTitleMap[title];
    const isSystemStd = p.creatorRole === '系统标准' || p.source === 'standard';
    if (!isSystemStd && !keyDue && !titleDue) return;

    let nextDue = keyDue || titleDue || '';
    if (!nextDue && isSystemStd && p.targetMonth !== '' && p.targetMonth != null) {
      const tm = Number(p.targetMonth);
      if (Number.isFinite(tm) && tm >= 0) {
        nextDue = addMonthsToDateStr(newBirthDate, tm);
      }
    }
    if (nextDue && nextDue !== p.dueDate) {
      updates.push({
        id: p._id,
        title,
        oldDueDate: p.dueDate || '',
        dueDate: nextDue
      });
    }
  });
  return updates;
}

module.exports = {
  STANDARD_PLANS_0_TO_6,
  STANDARD_PLANS_1_TO_6: STANDARD_PLANS_0_TO_6,
  OPTIONAL_VACCINE_GROUPS,
  getOptionalDoseTitle,
  generatePlansForBaby,
  generateOptionalVaccinePlans,
  getPlanCountdown,
  computeStandardPlanRecalcUpdates
};
