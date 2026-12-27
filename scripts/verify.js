#!/usr/bin/env node
/**
 * 宝宝成长工作台 - 轻量自动化回归校验脚本
 * 用法：node scripts/verify.js
 *
 * 校验内容：
 * 1. cloudfunctions/ 与 miniprogram/ 下全部 JS 文件语法检查
 * 2. 全部页面与自定义组件的 WXML 事件绑定 vs JS 方法完整性检查
 * 3. 核心业务工具模块（日期/辅食/用药/穿衣/生长/排课/音频/歌词）关键断言
 */

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '..');

function walkJsFiles(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name.startsWith('.')) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walkJsFiles(full, out);
    else if (entry.isFile() && entry.name.endsWith('.js')) out.push(full);
  }
  return out;
}

// 1. 全项目 JS 语法检查（进程内解析，耗时 < 50ms）
function checkAllJsSyntax() {
  const files = [
    ...walkJsFiles(path.join(ROOT, 'cloudfunctions')),
    ...walkJsFiles(path.join(ROOT, 'miniprogram'))
  ];
  const errors = [];
  for (const f of files) {
    try {
      const code = fs.readFileSync(f, 'utf8');
      // 包装为 CommonJS 函数体以支持顶层 return / require 等标准写法
      new vm.Script(`(function(exports,require,module,__filename,__dirname){${code}\n})`, {
        filename: path.relative(ROOT, f)
      });
    } catch (err) {
      errors.push(`${path.relative(ROOT, f)}: ${err.message}`);
    }
  }
  assert.strictEqual(errors.length, 0, `JS 语法错误:\n${errors.join('\n')}`);
  return files.length;
}

// 2. 全部页面与组件 WXML 事件绑定核对
function checkWxmlHandlers() {
  const targets = [];
  const pagesDir = path.join(ROOT, 'miniprogram/pages');
  for (const d of fs.readdirSync(pagesDir)) {
    const dir = path.join(pagesDir, d);
    if (fs.statSync(dir).isDirectory()) {
      targets.push({ name: `pages/${d}`, wxml: path.join(dir, `${d}.wxml`), js: path.join(dir, `${d}.js`) });
    }
  }
  const compDir = path.join(ROOT, 'miniprogram/components');
  if (fs.existsSync(compDir)) {
    for (const d of fs.readdirSync(compDir)) {
      const dir = path.join(compDir, d);
      if (fs.statSync(dir).isDirectory()) {
        targets.push({ name: `components/${d}`, wxml: path.join(dir, 'index.wxml'), js: path.join(dir, 'index.js') });
      }
    }
  }

  let totalHandlers = 0;
  const missingList = [];
  const re = /\b(?:bind|catch)(?:tap|input|change|changing|blur|longpress|touchmove|error)="([^"]+)"/g;

  for (const t of targets) {
    if (!fs.existsSync(t.wxml) || !fs.existsSync(t.js)) continue;
    const wxml = fs.readFileSync(t.wxml, 'utf8');
    const js = fs.readFileSync(t.js, 'utf8');
    const missing = new Set();
    let m;
    while ((m = re.exec(wxml)) !== null) {
      totalHandlers += 1;
      const fn = m[1];
      if (!new RegExp(`\\b${fn}\\s*\\(`).test(js)) missing.add(fn);
    }
    if (missing.size > 0) {
      missingList.push(`${t.name}: ${Array.from(missing).join(', ')}`);
    }
  }
  assert.strictEqual(missingList.length, 0, `WXML 存在未定义事件方法:\n${missingList.join('\n')}`);
  return { count: targets.length, totalHandlers };
}

// 3. 核心业务工具回归断言
function checkCoreUtils() {
  // 模拟小程序 wx 存储 API
  const memStore = {};
  global.wx = {
    getStorageSync: (k) => memStore[k],
    setStorageSync: (k, v) => { memStore[k] = v; },
    removeStorageSync: (k) => { delete memStore[k]; }
  };

  // 日期与月龄
  const { calcBabyAge, formatDate } = require('../miniprogram/utils/date');
  assert.strictEqual(calcBabyAge('2025-01-31', new Date(2025, 2, 1).getTime()).text, '1个月1天');
  assert.strictEqual(calcBabyAge('', Date.now()).totalMonths, null);
  assert(/^\d{4}-\d{2}-\d{2}$/.test(formatDate('2025-05-01T08:00:00Z')));

  // 辅食过敏误判防护 & 食材归类
  const { isRealAllergyNote, buildAllergySummary } = require('../miniprogram/utils/diet');
  assert.strictEqual(isRealAllergyNote('无异常'), false);
  assert.strictEqual(isRealAllergyNote('正常'), false);
  assert.strictEqual(isRealAllergyNote('嘴角微红'), true);
  assert.strictEqual(
    buildAllergySummary(
      [{ type: 'diet', recordTime: Date.now(), payload: { food: '鸡蛋', allergyNote: '无异常' } }],
      ''
    ).totalCount,
    0
  );
  const { classifyFoodItems, autoSplitDishToMajorGroups } = require('../miniprogram/utils/foodTaxonomy');
  const unknownItem = classifyFoodItems('未知奇异果干')[0];
  assert.strictEqual(unknownItem && unknownItem.majorKey, 'other');
  const eggCake = autoSplitDishToMajorGroups('鸡蛋饼');
  assert(eggCake.groupsText.egg && eggCake.groupsText.staple, '鸡蛋饼应同时拆出蛋类和主食');

  // 退烧药 6h / 4h 安全间隔、常见别名识别与编辑态/交替混用安全校验
  const {
    identifyAntipyretic,
    getAntipyreticMinHours,
    evaluateAntipyreticSafety
  } = require('../miniprogram/utils/reminders');
  const { buildAntipyreticDosageHint } = require('../miniprogram/utils/aiPrompt');
  assert.strictEqual(getAntipyreticMinHours('布洛芬(美林)'), 6);
  assert.strictEqual(getAntipyreticMinHours('对乙酰氨基酚(泰诺林)'), 4);
  assert.strictEqual(getAntipyreticMinHours('扑热息痛'), 4);
  assert.strictEqual(getAntipyreticMinHours('百服宁'), 4);
  assert.strictEqual(getAntipyreticMinHours('小儿退热栓'), 4);
  assert.strictEqual(getAntipyreticMinHours('乙酰氨基酚滴剂'), 4);
  assert.strictEqual(identifyAntipyretic('布洛芬栓').key, 'ibuprofen');
  assert(buildAntipyreticDosageHint('扑热息痛', [], { birthDate: '2024-05-01', birthWeightKg: 10 }), '别名退烧药也应支持体重剂量换算');

  const medNow = new Date(2026, 4, 10, 14, 0, 0).getTime();
  const medRecs = [
    { _id: 'rec_med_1', type: 'health', recordTime: medNow - 2 * 3600000, payload: { medicine: '扑热息痛' } },
    { _id: 'rec_med_2', type: 'health', recordTime: medNow - 5 * 3600000, payload: { medicine: '美林' } }
  ];
  // 编辑 rec_med_1 时应排除自身，但仍会发现 24h 内存在另一成分退烧药（交替混用提醒）
  const editAltCheck = evaluateAntipyreticSafety({
    medicine: '百服宁',
    recordTime: medNow - 2 * 3600000,
    records: medRecs,
    excludeRecordId: 'rec_med_1'
  });
  assert.strictEqual(editAltCheck.hasAlternateIn24h, true, '24h 内存在另一成分退烧药应触发交替提醒');
  // 编辑某条记录把时间挪近到距同成分不足 4h 应触发拦截
  const editTooSoonCheck = evaluateAntipyreticSafety({
    medicine: '小儿退热栓',
    recordTime: medNow - 1 * 3600000,
    records: medRecs,
    excludeRecordId: 'rec_med_other'
  });
  assert.strictEqual(editTooSoonCheck.hasWarning, true, '编辑态距离另一条同类退烧药不足 4h 应触发拦截');
  assert(editTooSoonCheck.minDiffHours < 4);

  // 健康页 P0 回归：标准计划不默认捏造 doneDate、二类/流感不参与生日重算、流感标题跨处一致、首页尿量入口跳对页签
  const {
    OPTIONAL_VACCINE_GROUPS,
    getOptionalDoseTitle,
    generatePlansForBaby: genPlansCheck,
    generateOptionalVaccinePlans,
    computeStandardPlanRecalcUpdates: recalcCheck
  } = require('../miniprogram/utils/schedule');
  const olderBabyPlans = genPlansCheck('2023-01-01', new Date(2026, 4, 10).getTime());
  assert(
    olderBabyPlans.every((p) => p.status === 'pending' && p.doneDate === ''),
    '0-6岁标准计划默认均应保持 pending 且不捏造 doneDate'
  );
  assert(olderBabyPlans.some((p) => p.isPastAge === true), '已过参考月龄项应标记 isPastAge');
  const fluNow = new Date(2026, 8, 10).getTime();
  const fluPlans = generateOptionalVaccinePlans('2024-05-01', ['flu'], fluNow);
  const fluGroup = OPTIONAL_VACCINE_GROUPS.find((g) => g.key === 'flu');
  assert.strictEqual(
    fluPlans[0].title,
    getOptionalDoseTitle('flu', fluGroup.doses[0], fluNow),
    '流感疫苗生成标题与已导入比对标题应一致'
  );
  assert.strictEqual(fluPlans[0].creatorRole, '二类推荐');
  const fluRecalc = recalcCheck(
    [
      ...fluPlans,
      {
        _id: 'legacy_flu',
        category: '疫苗',
        title: '流感疫苗（2026季第1剂·自费）',
        targetMonth: 0,
        dueDate: '2026-09-17',
        status: 'pending',
        creatorRole: '系统标准'
      }
    ],
    '2024-06-01'
  );
  assert.strictEqual(fluRecalc.length, 0, '二类推荐与流感疫苗不应因修改宝宝生日被错改日期');

  const homeJsSrc = fs.readFileSync(path.join(ROOT, 'miniprogram/pages/home/home.js'), 'utf8');
  assert(
    /goQuickPlanUrine\s*\(\)\s*\{[\s\S]{0,120}openPlanTab\s*=\s*'urine'/.test(homeJsSrc),
    '首页 goQuickPlanUrine 应跳转到 urine 页签'
  );
  const planJsSrc = fs.readFileSync(path.join(ROOT, 'miniprogram/pages/plan/plan.js'), 'utf8');
  const planWxmlSrc = fs.readFileSync(path.join(ROOT, 'miniprogram/pages/plan/plan.wxml'), 'utf8');
  const planWxssSrc = fs.readFileSync(path.join(ROOT, 'miniprogram/pages/plan/plan.wxss'), 'utf8');
  assert(planJsSrc.includes("tempChartImg: ''"), 'plan.js 应在初始 data 中声明 tempChartImg');
  assert(planJsSrc.includes('resolveVisitPhotoUrls'), 'plan.js 应批量解析就诊云端照片临时链接');
  assert(planWxmlSrc.includes('binderror="onVisitPhotoError"'), 'plan.wxml 就诊图片应包含 binderror 占位回退');
  assert(planWxmlSrc.includes('仅展示所选范围内最近 10 次测温'), 'plan.wxml 体温图例应注明最近 10 次测温');

  // 健康页 P1 核心回归：弹窗 scroll-view 隔离与未保存保护、医嘱多行换行、病情摘要体重/排便/过敏/截断提示、
  // 日历通知取消不报英文错与场景化文案、尿量超36h不红框误报与24h次数、旧体重过期提醒、无开发术语暴露
  assert(planWxmlSrc.includes('plan-modal-backdrop') && planWxmlSrc.includes('plan-modal-scroll'), 'plan.wxml 弹窗应使用遮罩分离 + scroll-view');
  assert(planJsSrc.includes('hasUnsavedModalChanges'), 'plan.js 弹窗关闭应检查未保存表单改动');
  assert(planWxssSrc.includes('white-space: pre-wrap'), 'plan.wxss 就诊医嘱备注应支持多行换行');
  assert(planWxmlSrc.includes('onHospitalOptionTouchStart'), 'plan.wxml 历史医院下拉选项应防止 blur 竞态');
  assert(planWxmlSrc.includes('showModal === \'medicalSummary\''), 'plan.wxml 应提供病情摘要预览弹窗');
  assert(!planJsSrc.includes("baby: { name: '小团子'"), 'plan.js 初始 data 不应硬编码小团子');
  assert(planJsSrc.includes('this._loadSeq') && planJsSrc.includes('getHomeSnapshot'), 'plan.js 应具备 _loadSeq 并发保护与 SWR 快照');
  assert(planWxmlSrc.includes('visibleDoneVaccines') && planWxmlSrc.includes('restore-link'), 'plan.wxml 已完成疫苗列表应支持折叠且分离恢复待办按钮');
  assert(planWxmlSrc.includes('checkup-growth-box') && planWxmlSrc.includes('onPlanStatus'), 'plan.wxml 应支持补录已完成计划与儿保体格同步生长曲线');
  assert(!planJsSrc.includes('开通云开发'), 'plan.js 不应向普通家长暴露开发术语');
  const storageJsSrc = fs.readFileSync(path.join(ROOT, 'miniprogram/services/storage.js'), 'utf8');
  assert(!storageJsSrc.includes('开通微信云开发后可自动提取照片文字'), 'storage.js OCR 提示不应暴露开发术语');

  // 健康页 P2 核心回归：长辈模式无内联字号与全量适配、药名管理模式与恢复默认、历史检索与就诊筛选、
  // 选择器箭头与快捷日期、二类疫苗部分进度与预览改期、空曲线紧凑条与用药页病情摘要、快捷尿量通用备注
  assert(!/font-size\s*:/.test(planWxmlSrc), 'plan.wxml 不应残留内联 font-size 覆盖长辈模式');
  assert(planWxssSrc.includes('.elder-mode .later-collapse-text') && planWxssSrc.includes('.elder-mode .nursing-temp'), 'plan.wxss 长辈模式应覆盖 later-collapse-text 与 nursing-temp');
  assert(planJsSrc.includes('toggleMedEditMode') && planJsSrc.includes('hasRemovedDefaultMeds'), 'plan.js 应支持药名管理模式与随时恢复默认药');
  assert(planWxmlSrc.includes('data-category="visit"') && planWxmlSrc.includes('data-category="health"') && planWxmlSrc.includes('data-category="urine"'), 'plan.wxml 四个记录页签应提供历史检索入口');
  assert(planJsSrc.includes('onSelectVisitDeptFilter') && planJsSrc.includes('onSelectVisitHospitalFilter'), 'plan.js 应支持就诊科室与医院筛选');
  assert(planWxmlSrc.includes('data-form="visitForm"') && planWxmlSrc.includes('data-form="urineForm"'), 'plan.wxml 就诊与尿量弹窗应提供今天/昨天快捷日期');
  assert(planWxmlSrc.includes('picker-arrow'), 'plan.wxml 选择器应显示右侧箭头提示');
  assert(planJsSrc.includes('optionalProgressMap') && planJsSrc.includes('onChangeStandardImportDate'), 'plan.js 应支持二类疫苗部分已导入进度与预览改期');
  assert(planWxmlSrc.includes('temp-chart-empty') && planJsSrc.includes('hasTempChartPoints'), 'plan.wxml 无测温点时应展示紧凑空态条替代空白画布');
  assert(!planJsSrc.includes('正常湿尿布快捷打卡'), '快捷尿量打卡不应写死湿尿布文案');

  const { buildMedicalSummary } = require('../miniprogram/utils/date');
  const sumNow = new Date(2026, 4, 10, 15, 0, 0).getTime();
  const manyHealth = Array.from({ length: 25 }, (_, idx) => ({
    type: 'health',
    recordTime: sumNow - idx * 3600000,
    payload: { temperature: 38.2, tempMethod: '耳温' }
  }));
  const medSummaryOut = buildMedicalSummary(
    { name: '小核桃', gender: 'boy', birthDate: '2025-05-01' },
    manyHealth,
    {
      rangeLabel: '近3天',
      latestWeightText: '10.2kg（2026-05-01）',
      allergyText: '鸡蛋、芒果',
      stoolRecords: [{ recordTime: sumNow - 1800000, payload: { consistency: '稀便', color: '黄色', amount: '中' } }]
    }
  );
  assert(medSummaryOut.includes('体重 10.2kg（2026-05-01）'), '病情摘要应包含宝宝最新体重');
  assert(medSummaryOut.includes('过敏史：鸡蛋、芒果'), '病情摘要应包含完整过敏汇总');
  assert(medSummaryOut.includes('近期排便：1次'), '病情摘要应包含近期排便信息');
  assert(medSummaryOut.includes('仅展示最近 20 条，共 25 条'), '病情摘要截断时应显式标注总条数');

  const { getCalendarPermissionTip, buildPlanCalendarPayload } = require('../miniprogram/utils/notify');
  assert(getCalendarPermissionTip('plan').includes('疫苗接种或儿保体检'), '疫苗/儿保日历权限提示不应写死吃药');
  assert.strictEqual(buildPlanCalendarPayload({ title: '五联疫苗', dueDate: '2026-06-01' }).scene, 'plan');

  const { evaluateUrineAlert } = require('../miniprogram/utils/reminders');
  const staleUrineEval = evaluateUrineAlert({
    latest: { recordTime: sumNow - 72 * 3600000, payload: { volume: '正常', color: '正常浅黄', state: '无异常' } },
    allRecords: [],
    nowTs: sumNow
  });
  assert.strictEqual(staleUrineEval.needAttention, false, '超过 36 小时的历史排尿不应持续弹红框预警');
  assert(staleUrineEval.staleHint.length > 0, '超过 36 小时应展示柔和的历史追踪提示');
  const nightNow = new Date(2026, 4, 10, 3, 0, 0).getTime();
  const nightHealthyUrine = evaluateUrineAlert({
    latest: { recordTime: nightNow - 7 * 3600000, payload: { volume: '正常', color: '正常浅黄', state: '无异常' } },
    allRecords: [],
    nowTs: nightNow
  });
  assert.strictEqual(nightHealthyUrine.needAttention, false, '非生病期夜间整觉超 6 小时不应误报红框');
  const nightSickUrine = evaluateUrineAlert({
    latest: { recordTime: nightNow - 7 * 3600000, payload: { volume: '正常', color: '正常浅黄', state: '无异常' } },
    allRecords: [{ type: 'health', recordTime: nightNow - 4 * 3600000, payload: { temperature: 38.6 } }],
    nowTs: nightNow
  });
  assert.strictEqual(nightSickUrine.needAttention, true, '近 48h 有发热时超 6 小时未排尿应触发预警');

  const staleWeightHint = buildAntipyreticDosageHint(
    '美林',
    [{ type: 'growth', recordTime: sumNow - 90 * 86400000, payload: { weightKg: 9.2 } }],
    { birthDate: '2025-05-01' },
    sumNow
  );
  assert.strictEqual(staleWeightHint.isWeightStale, true, '超过 60 天未更新的体重应标为过期并提醒重新称重');
  const birthOnlyHint = buildAntipyreticDosageHint(
    '泰诺林',
    [],
    { birthDate: '2025-05-01', birthWeightKg: 3.3 },
    sumNow
  );
  assert.strictEqual(birthOnlyHint.isWeightStale, true, '仅来自出生体重时应提示重新称重核对');

  // 新生儿穿衣 & WHO 5~6岁超界标记
  const { generateDressingAdvice } = require('../miniprogram/utils/dressing');
  const newbornAdv = generateDressingAdvice(
    { minTemp: 20, maxTemp: 24, curTemp: 22, condition: '晴', windKmh: 5, humidity: 50 },
    '2个月',
    2
  );
  assert(newbornAdv && newbornAdv.levelTag);
  const { evaluateGrowth } = require('../miniprogram/utils/who');
  assert.strictEqual(evaluateGrowth('weight', 'boy', 66, 20).outOfWhoRange, true);

  // 音频亚秒级计时累计
  const origNow = Date.now;
  let fakeNow = 1700000000000;
  Date.now = () => fakeNow;
  const tracker = require('../miniprogram/utils/sssAudioTracker');
  tracker.startSession({ songId: 'sss_2_1', songTitle: 'Twinkle', songZhTitle: '小星星' });
  for (let i = 0; i < 8; i++) {
    fakeNow += 250;
    tracker.getTodayPlaybackSec();
  }
  assert.strictEqual(tracker.getTodayPlaybackSec(), 2, '250ms 回调应准确累计满 2 秒');
  assert.strictEqual(tracker.getSessionPlaybackSec(), 2);
  tracker.stopSession();
  Date.now = origNow;

  // 时间轴提词扩展接口（公开仓库默认留空；若本地配置了时间轴词库则校验无乱码）
  const { SSS_TIMED_LYRICS, getTimedLyricsBySongId } = require('../miniprogram/utils/sssLyrics');
  assert(Array.isArray(getTimedLyricsBySongId('sss_4_1')));
  for (const [id, lines] of Object.entries(SSS_TIMED_LYRICS)) {
    assert(Array.isArray(lines), `时间轴提词结构异常 (${id})`);
    for (const l of lines) {
      assert(!/[|•©®]/.test(l.en), `歌词存在乱码字符 (${id}): ${l.en}`);
    }
  }
  const { matchSongTitleInRecord, buildSssSchedule } = require('../miniprogram/utils/learningPlan');
  assert.strictEqual(
    matchSongTitleInRecord(
      { payload: { resource: '英文儿歌 - This Is the Way We Brush Our Teeth' } },
      'This Is the Way'
    ),
    false
  );
  const sched = buildSssSchedule({ totalMonths: 18, stageKey: 'stage3', records: [], mastery: {}, nowTs: Date.now() });
  assert(sched.allSongs.length > 0 && sched.allSongs.every((s) => s.stageKey === 'stage3'));

  // 启蒙页 P0 核心回归：口语 ID 与知识页统一、自然日复盘窗口不超 7/7 天、首日不误报满 7 天复盘
  const { normalizeMastery, buildReviewOverview, buildPeriodReview } = require('../miniprogram/utils/learningPlan');
  const revNow = new Date(2026, 4, 10, 20, 0, 0).getTime();
  const revTodayStart = new Date(2026, 4, 10).getTime();
  const revRecords = Array.from({ length: 8 }, (_, idx) => ({
    type: 'early_ed',
    recordTime: revTodayStart - idx * 86400000 + 22 * 3600000, // 含 7 天前晚 22:00（跨 8 个自然日）
    payload: { domain: '大运动', title: '爬行游戏', durationMin: 10 }
  }));
  // 未来日期的异常记录不应计入本期复盘
  revRecords.push({
    type: 'reading',
    recordTime: revTodayStart + 2 * 86400000,
    payload: { bookTitle: '未来测试书', count: 3 }
  });
  const phraseMastery = normalizeMastery(
    {
      early_ed: { ms_18_1: { masteredAt: revNow - 86400000 } },
      sss: { sss_2_1: { masteredAt: revNow - 86400000 } },
      phrase: {
        en_talk_1: { masteredAt: revNow - 3600000 },
        p_1: { masteredAt: revNow - 86400000 }
      },
      lastReviewAt: 0,
      reviewCycleDays: 7
    },
    []
  );
  const rev7 = buildPeriodReview({
    days: 7,
    totalMonths: 18,
    babyName: '小核桃',
    babyAgeText: '1岁6个月',
    records: revRecords,
    mastery: phraseMastery,
    spokenWordEntries: [],
    bookAtlas: [],
    nowTs: revNow
  });
  assert.strictEqual(rev7.stats.activeDays, 7, '7日复盘活跃天数不应超过 7 天');
  assert.strictEqual(rev7.stats.earlyCount, 7, '7日复盘应严格按含今日7个自然日统计');
  assert.strictEqual(rev7.stats.readingBooks, 0, '未来日期记录不应计入本期复盘');
  assert(
    rev7.masteredPhrases.some((p) => p.id === 'en_talk_1'),
    '知识页标听懂的 ENGLISH_GUIDES ID 应计入启蒙页复盘已听懂口语'
  );
  assert(
    rev7.masteredPhrases.some((p) => p.id === 'p_1'),
    '历史 ENGLISH_PHRASES 已掌握项应保持兼容'
  );
  assert.strictEqual(rev7.reviewDue, true, '首条记录已满 7 个自然日时应提醒可复盘');

  const firstDayRev = buildPeriodReview({
    days: 7,
    totalMonths: 18,
    records: [
      { type: 'early_ed', recordTime: revNow - 1800000, payload: { domain: '大运动', title: '拍球', durationMin: 10 } }
    ],
    mastery: normalizeMastery({ lastReviewAt: 0, reviewCycleDays: 7 }, []),
    spokenWordEntries: [],
    bookAtlas: [],
    nowTs: revNow
  });
  assert.strictEqual(firstDayRev.reviewDue, false, '首日首次记录不应误报满7天可复盘');

  const learnWxmlSrc = fs.readFileSync(path.join(ROOT, 'miniprogram/pages/learn/learn.wxml'), 'utf8');
  assert(!/class="modal-mask[^"]*"[^>]*catchtouchmove="noop"/.test(learnWxmlSrc), 'learn.wxml 弹窗遮罩外层不应绑定 catchtouchmove');
  assert(learnWxmlSrc.includes('trend-goal-layer-7') && learnWxmlSrc.includes('trend-goal-layer-30'), '英语趋势图目标虚线应定位在柱体等高图层');
  assert(learnWxmlSrc.includes('end="{{todayStr}}"'), '启蒙页日期选择器应限制不晚于今日');
  assert(learnWxmlSrc.includes('goPracticeFromReview'), '复盘弹窗待加强提醒应提供去练习跳转');
  assert(!learnWxmlSrc.includes('今日微课'), '复盘弹窗应更新过时的「今日微课」文案');
  assert(learnWxmlSrc.includes('toggleShowAllReading'), '绘本明细应支持近7天/全部切换');
  assert(learnWxmlSrc.includes('wordForm.date'), '记新词弹窗应支持补记开口日期');
  const learnWxssSrc = fs.readFileSync(path.join(ROOT, 'miniprogram/pages/learn/learn.wxss'), 'utf8');
  assert(!learnWxssSrc.includes('.review-cycle-opt'), 'learn.wxss 应移除无效选择器 .review-cycle-opt');
  assert(learnWxssSrc.includes('.elder-mode .range-opt') && learnWxssSrc.includes('.elder-mode .review-done-btn'), '长辈模式应适配 range-opt 与 review-done-btn');
  const learnJsSrc = fs.readFileSync(path.join(ROOT, 'miniprogram/pages/learn/learn.js'), 'utf8');
  assert(learnJsSrc.includes('songTitle') && learnJsSrc.includes('todayText'), 'learn.js bgPlayback 应包含 songTitle 与 todayText');
  assert(/async\s+onStopBgAudio\s*\([\s\S]{0,450}await\s+sssTracker\.syncToRecords/.test(learnJsSrc), 'onStopBgAudio 应先 await 入库再刷新');
  assert(learnJsSrc.includes("storage.listRecords('early_ed')") && learnJsSrc.includes("storage.listRecords('reading')") && learnJsSrc.includes("storage.listRecords('english')"), 'learn.js 应按三类并行拉取启蒙记录');
  assert(learnJsSrc.includes('this._loadSeq') && learnJsSrc.includes('getHomeSnapshot'), 'learn.js 应具备 _loadSeq 并发保护与 SWR 快照');
  assert(!learnJsSrc.includes('this._totalMonths || 18'), 'learn.js 不应使用 this._totalMonths || 18 误判 0 月龄');
  assert(/submitSpokenWord[\s\S]{0,1200}durationMin:\s*0/.test(learnJsSrc), '记新词应写入 durationMin: 0 避免污染磨耳朵时长');
  assert(learnJsSrc.includes('isEnglishInputRecord'), '英语累计次数与连续打卡应排除 0 分钟纯词本记录');
  assert(learnJsSrc.includes('请勿改为默认占位书名') && learnJsSrc.includes('runInBatches'), '绘本改名应拦截默认占位书名并分批并发更新');

  // 启蒙页 P2 核心回归：轻量概览与按需复盘、未保存表单保护与 pendingEdit 消费、输入上限/箭头/30天加宽、趋势头部统一、single=1 透传与绘本一步打卡
  const rev7Overview = buildReviewOverview({
    days: 7,
    totalMonths: 18,
    records: revRecords,
    mastery: phraseMastery,
    nowTs: revNow
  });
  assert.strictEqual(rev7Overview.totalMasteredCount, rev7.totalMasteredCount, '轻量概览总掌握数应与完整复盘一致');
  assert.strictEqual(rev7Overview.stageAchievedCount, rev7.masteredEarly.length, '轻量概览本月早教掌握数应与完整复盘一致');
  assert.strictEqual(rev7Overview.reviewDue, rev7.reviewDue, '轻量概览复盘到期状态应与完整复盘一致');
  const revNoShare = buildPeriodReview({
    days: 7,
    totalMonths: 18,
    records: revRecords,
    mastery: phraseMastery,
    spokenWordEntries: [],
    bookAtlas: [],
    nowTs: revNow,
    includeShareText: false
  });
  assert.strictEqual(revNoShare.shareText, '', 'includeShareText=false 时不应生成冗余长文报告');
  assert(learnJsSrc.includes('hasUnsavedModalChanges') && learnJsSrc.includes('该记录已不存在'), 'learn.js 应具备未保存弹窗保护与 pendingEdit 未命中清理提示');
  assert(learnJsSrc.includes('buildReviewOverview') && !learnJsSrc.includes('todayEarlyPlan') && !learnJsSrc.includes('todaySssSongs'), 'learn.js 应移除未渲染排课字段并改用轻量概览');
  assert(learnJsSrc.includes('tab=${tab}&single=1') && learnJsSrc.includes('tab=english&single=1'), 'learn.js 跳知识页应透传 single=1');
  assert((learnWxmlSrc.match(/trend7-head-split/g) || []).length >= 3, '早教、绘本、英语三大趋势图头部应统一拆分副提示行');
  assert(learnWxmlSrc.includes('reading-quick-bar') && learnWxmlSrc.includes('picker-arrow'), 'learn.wxml 应包含绘本快捷打卡条与选择器箭头');
  assert((learnWxssSrc.match(/(?:^|\n)\.summary-bar\s*\{/g) || []).length === 1, 'learn.wxss 不应存在重复的 .summary-bar 定义');
  assert(/\.trend30-col\s*\{[\s\S]{0,160}width:\s*52rpx/.test(learnWxssSrc), '30天趋势图列宽应加宽以提升点击热区');
  const knowledgeJsSrc = fs.readFileSync(path.join(ROOT, 'miniprogram/pages/knowledge/knowledge.js'), 'utf8');
  assert(knowledgeJsSrc.includes('normalizeMastery(rawMastery, achievedIds)'), 'knowledge.js 应正确解构并通过 normalizeMastery 加载掌握状态');

  // 早教变体检索
  const { filterStageItems } = require('../miniprogram/utils/earlyEdStandards');
  const { getPracticeVariants } = require('../miniprogram/utils/earlyEdVariants');
  const hits = filterStageItems({ month: 18, domain: '全部', keyword: '抱枕', getVariants: getPracticeVariants });
  assert(hits.length > 0 && hits[0].matchedVariantIdx >= 1);

  // 家庭复杂邀请码格式规范化、生成与老版 6 位兼容
  const {
    normalizeInviteCode,
    isValidInviteCodeFormat,
    isComplexInviteCode,
    generateLocalDemoInviteCode
  } = require('../miniprogram/utils/inviteCode');
  assert.strictEqual(normalizeInviteCode(' k7m9x4p2q8r5 '), 'K7M9-X4P2-Q8R5');
  assert.strictEqual(normalizeInviteCode('k7m9－x4p2－q8r5'), 'K7M9-X4P2-Q8R5');
  assert.strictEqual(normalizeInviteCode(' 603533 '), '603533');
  assert.strictEqual(isValidInviteCodeFormat('K7M9-X4P2-Q8R5'), true);
  assert.strictEqual(isValidInviteCodeFormat('603533'), true);
  assert.strictEqual(isValidInviteCodeFormat('12345'), false);
  const demoCode = generateLocalDemoInviteCode();
  assert.strictEqual(isComplexInviteCode(demoCode), true, `生成的复杂邀请码应为 4-4-4 字母数字混合: ${demoCode}`);
  assert(!/[01ILO]/.test(demoCode), `邀请码不应包含易混淆字符 0/1/I/L/O: ${demoCode}`);

  // 首页进行中睡眠计时状态协调（防切换页面/退出重进/未同步/旧拉取误清计时）
  const { reconcileActiveSleepState } = require('../miniprogram/utils/analytics');
  const baseTs = 1750000000000;
  // 1) 本地开启但尚未确认写入云端：即使超过 15 秒且云端为 null，也应保留本地并重试推送
  const unsyncedDecision = reconcileActiveSleepState({
    localSleep: { startTime: baseTs - 60000, creatorRole: '妈妈', startedLocallyAt: baseTs - 60000, cloudSynced: false },
    remoteSleep: null,
    hasRemoteField: true,
    isOfflineSnapshot: false,
    loadStartedAt: baseTs,
    familyUpdatedAt: baseTs - 120000,
    now: baseTs
  });
  assert.strictEqual(unsyncedDecision.action, 'keep_local');
  assert.strictEqual(unsyncedDecision.shouldRetryPush, true);
  // 2) 本地已同步，但拉取发起早于同步时间：旧快照不能误清
  const staleFetchDecision = reconcileActiveSleepState({
    localSleep: { startTime: baseTs - 30000, creatorRole: '妈妈', startedLocallyAt: baseTs - 30000, cloudSynced: true, syncedAt: baseTs - 20000 },
    remoteSleep: null,
    hasRemoteField: true,
    isOfflineSnapshot: false,
    loadStartedAt: baseTs - 25000,
    familyUpdatedAt: baseTs - 26000,
    now: baseTs
  });
  assert.strictEqual(staleFetchDecision.action, 'keep_local');
  // 3) 离线快照不能误清本地计时
  const offlineDecision = reconcileActiveSleepState({
    localSleep: { startTime: baseTs - 30000, creatorRole: '妈妈', cloudSynced: true, syncedAt: baseTs - 25000 },
    remoteSleep: null,
    hasRemoteField: true,
    isOfflineSnapshot: true,
    loadStartedAt: baseTs,
    now: baseTs
  });
  assert.strictEqual(offlineDecision.action, 'keep_local');
  // 4) 其他家人确认在同步后结束了睡眠：应正常清理本地计时
  const remoteEndedDecision = reconcileActiveSleepState({
    localSleep: { startTime: baseTs - 600000, creatorRole: '妈妈', cloudSynced: true, syncedAt: baseTs - 590000 },
    remoteSleep: null,
    hasRemoteField: true,
    isOfflineSnapshot: false,
    loadStartedAt: baseTs - 1000,
    familyUpdatedAt: baseTs - 5000,
    now: baseTs
  });
  assert.strictEqual(remoteEndedDecision.action, 'clear_local');
  // 5) 本地刚结束睡眠，紧接着的刷新若拿到旧 remoteSleep 不应复活计时
  const noResurrectDecision = reconcileActiveSleepState({
    localSleep: null,
    remoteSleep: { startTime: baseTs - 600000, creatorRole: '妈妈', updatedAt: baseTs - 600000 },
    hasRemoteField: true,
    isOfflineSnapshot: false,
    loadStartedAt: baseTs,
    clearedLocallyAt: baseTs - 1000,
    now: baseTs
  });
  assert.strictEqual(noResurrectDecision.action, 'ignore');
  // 6) 本地结束过前一段睡眠后，即使本机时钟略快，其他家人新开启的另一段睡眠（startTime 不同）应立即同步展示
  const newRemoteAfterClearDecision = reconcileActiveSleepState({
    localSleep: null,
    remoteSleep: { startTime: baseTs - 5000, creatorRole: '妈妈', updatedAt: baseTs - 5000 },
    hasRemoteField: true,
    isOfflineSnapshot: false,
    loadStartedAt: baseTs + 1000,
    clearedLocallyAt: baseTs,
    clearedStartTime: baseTs - 3600000,
    now: baseTs + 1000
  });
  assert.strictEqual(newRemoteAfterClearDecision.action, 'use_remote');
  assert.strictEqual(newRemoteAfterClearDecision.nextSleep.startTime, baseTs - 5000);
  // 7) 使用服务端 remoteUpdatedAt 比较 familyUpdatedAt，不受本机时钟偏差影响
  const clockSkewEndedDecision = reconcileActiveSleepState({
    localSleep: {
      startTime: baseTs - 600000,
      creatorRole: '妈妈',
      cloudSynced: true,
      syncedAt: baseTs + 120000,
      remoteUpdatedAt: baseTs - 590000
    },
    remoteSleep: null,
    hasRemoteField: true,
    isOfflineSnapshot: false,
    loadStartedAt: baseTs + 180000,
    familyUpdatedAt: baseTs - 10000,
    now: baseTs + 180000
  });
  assert.strictEqual(clockSkewEndedDecision.action, 'clear_local');

  // 首页聚合读取与本地 SWR 快照回归检查（本地演示模式下直接验证）
  const storage = require('../miniprogram/services/storage');
  assert.strictEqual(typeof storage.getHomeSnapshot, 'function');
  assert.strictEqual(typeof storage.loadHomeWorkbench, 'function');
  assert.strictEqual(typeof storage.getActiveSleep, 'function');
  assert.strictEqual(typeof storage.getLastMutationTime, 'function');
  const localSnap = storage.getHomeSnapshot();
  assert(localSnap && localSnap.ctx && localSnap.ctx.family && Array.isArray(localSnap.records));

  // 家庭页 P0 核心回归：生日变更重算标准计划、成员 openId 统计、云端大备份分批与字段兼容
  const { generatePlansForBaby, computeStandardPlanRecalcUpdates } = require('../miniprogram/utils/schedule');
  const basePlans = generatePlansForBaby('2025-05-01', new Date(2025, 4, 2).getTime());
  basePlans[0].status = 'done';
  const recalcInput = [
    ...basePlans,
    {
      _id: 'plan_imported_std',
      category: '体检',
      title: '12月龄儿保体检（血常规/发育评估）',
      dueDate: '2026-05-01',
      status: 'pending',
      creatorRole: '导入备份'
    },
    {
      _id: 'plan_custom_1',
      category: '体检',
      title: '自定义眼科复查',
      dueDate: '2026-05-10',
      status: 'pending',
      creatorRole: '妈妈'
    }
  ];
  const recalcUpdates = computeStandardPlanRecalcUpdates(recalcInput, '2025-06-01');
  assert(recalcUpdates.length > 0, '修改宝宝出生日期应筛出待重算的标准计划');
  assert(!recalcUpdates.some((u) => u.id === basePlans[0]._id), '已完成的标准计划不应被重算');
  assert(!recalcUpdates.some((u) => u.id === 'plan_custom_1'), '自定义计划不应被标准重算覆盖');
  const importedRecalc = recalcUpdates.find((u) => u.id === 'plan_imported_std');
  assert.strictEqual(importedRecalc && importedRecalc.dueDate, '2026-06-01');

  const { computeMemberRecordStats } = require('../miniprogram/utils/analytics');
  const nowForStats = 1760000000000;
  const cloudStats = computeMemberRecordStats(
    [
      { _id: 'm1', openId: 'oid_a', role: '阿姨', joinedAt: nowForStats - 86400000 * 30 },
      { _id: 'm2', openId: 'oid_b', role: '阿姨', joinedAt: nowForStats - 86400000 * 10 },
      { _id: 'm3', openId: 'oid_m', role: '外婆', joinedAt: nowForStats - 86400000 * 60 }
    ],
    [
      { creatorOpenId: 'oid_a', creatorRole: '阿姨', recordTime: nowForStats - 3600000 },
      { creatorOpenId: 'oid_a', creatorRole: '阿姨', recordTime: nowForStats - 86400000 * 10 },
      { creatorOpenId: 'oid_m', creatorRole: '妈妈', recordTime: nowForStats - 7200000 }
    ],
    { selfId: 'm3', currentRole: '外婆', nowTs: nowForStats }
  );
  assert.strictEqual(cloudStats[0].totalCount, 2, '同角色成员 A 应按 openId 准确计 2 条');
  assert.strictEqual(cloudStats[0].weekCount, 1);
  assert.strictEqual(cloudStats[1].totalCount, 0, '同角色成员 B 不应串号显示成员 A 的计数');
  assert.strictEqual(cloudStats[2].totalCount, 1, '切换身份后的成员应按 openId 保留历史记录数');
  const localStats = computeMemberRecordStats(
    [{ _id: 'l1', role: '妈妈' }, { _id: 'l2', role: '爸爸' }],
    [{ creatorRole: '妈妈', recordTime: nowForStats - 1000 }],
    { selfId: 'l1', currentRole: '妈妈', nowTs: nowForStats }
  );
  assert.strictEqual(localStats[0].totalCount, 1);
  assert.strictEqual(localStats[1].totalCount, 0);

  const cloudStatA = storage.extractCloudImportStat({ recordsCount: 12, plansCount: 3, todosCount: 4 });
  assert.strictEqual(cloudStatA.recordsCount, 12);
  assert.strictEqual(cloudStatA.recordsInserted, 12);
  const cloudStatB = storage.extractCloudImportStat({ recordsInserted: 7, plansInserted: 2, todosInserted: 1 });
  assert.strictEqual(cloudStatB.recordsCount, 7);
  assert.strictEqual(cloudStatB.plansCount, 2);
  assert.strictEqual(cloudStatB.todosCount, 1);

  const bigRecords = Array.from({ length: 1250 }, (_, i) => ({ type: 'milk', recordTime: 1700000000000 + i * 1000 }));
  const bigPlans = Array.from({ length: 250 }, (_, i) => ({ title: `计划${i}` }));
  const bigTodos = Array.from({ length: 210 }, (_, i) => ({ title: `待办${i}` }));
  const batches = storage.buildCloudImportBatches({ records: bigRecords, plans: bigPlans, todos: bigTodos }, 150);
  assert.strictEqual(batches.length, 13, '1250条记录+250计划+210待办按150分批应为13批且无截断');
  assert.strictEqual(batches.reduce((s, b) => s + b.records.length, 0), 1250);
  assert.strictEqual(batches.reduce((s, b) => s + b.plans.length, 0), 250);
  assert.strictEqual(batches.reduce((s, b) => s + b.todos.length, 0), 210);
  assert(batches[0].records[0].recordTime >= batches[0].records[batches[0].records.length - 1].recordTime);
  const smallBatches = storage.buildCloudImportBatches(
    { records: [{ type: 'milk', recordTime: 1 }], plans: [{ title: 'P1' }], todos: [{ title: 'T1' }] },
    150
  );
  assert.strictEqual(smallBatches.length, 1, '小备份应合并为单次请求');

  // 家庭页 P1 核心回归：创建者标识与备注称呼、过敏“无/暂无”过滤、带娃交接卡摘要、云端权限与生日不隐式填默认值
  const { formatMemberDisplayName } = require('../miniprogram/utils/analytics');
  assert.strictEqual(formatMemberDisplayName('阿姨', '王阿姨'), '王阿姨');
  assert.strictEqual(formatMemberDisplayName('阿姨', '白班'), '阿姨（白班）');
  const creatorStats = computeMemberRecordStats(
    [
      { _id: 'm1', openId: 'oid_owner', role: '妈妈', nickname: '' },
      { _id: 'm2', openId: 'oid_a1', role: '阿姨', nickname: '王阿姨' },
      { _id: 'm3', openId: 'oid_a2', role: '阿姨', nickname: '白班' }
    ],
    [],
    { selfId: 'm1', currentRole: '妈妈', creatorOpenId: 'oid_owner', isCloudMode: true, nowTs: nowForStats }
  );
  assert.strictEqual(creatorStats[0].isCreator, true, '创建者应标记 isCreator=true');
  assert.strictEqual(creatorStats[1].isCreator, false);
  assert.strictEqual(creatorStats[1].displayName, '王阿姨');
  assert.strictEqual(creatorStats[2].displayName, '阿姨（白班）');

  for (const neg of ['无', '暂无', '无已知过敏', '无忌口', '没有']) {
    const res = buildAllergySummary([], neg);
    assert.strictEqual(res.totalCount, 0, `过敏占位词 "${neg}" 不应触发警示`);
    assert.strictEqual(res.summaryNamesText, '');
  }
  assert.strictEqual(buildAllergySummary([], '芒果、无').summaryNamesText, '芒果');

  const { buildHandoverSummary } = require('../miniprogram/utils/handover');
  const handoverNow = new Date(2026, 4, 10, 15, 0, 0).getTime();
  const handoverText = buildHandoverSummary({
    baby: { name: '小核桃', gender: 'boy', birthDate: '2025-05-01' },
    ageText: '1岁9天',
    allergySummaryText: '',
    records: [
      { type: 'milk', recordTime: handoverNow - 3600000, payload: { amountMl: 180, milkType: '配方奶' } },
      { type: 'milk', recordTime: handoverNow - 4 * 3600000, payload: { amountMl: 150, milkType: '配方奶' } },
      { type: 'water', recordTime: handoverNow - 1800000, payload: { amountMl: 60 } },
      { type: 'fruit', recordTime: handoverNow - 5400000, payload: { fruitName: '蓝莓' } },
      { type: 'urine', recordTime: handoverNow - 2400000, payload: { volume: '偏少', color: '深黄/茶色' } }
    ],
    plans: [],
    todos: [
      { title: '普通买纸尿裤', done: false, urgent: false, createdAt: handoverNow - 1000 },
      { title: '普通洗围兜', done: false, urgent: false, createdAt: handoverNow - 2000 },
      { title: '普通剪指甲', done: false, urgent: false, createdAt: handoverNow - 3000 },
      { title: '普通晒被子', done: false, urgent: false, createdAt: handoverNow - 4000 },
      { title: '紧急取体检报告', done: false, urgent: true, createdAt: handoverNow - 9000 }
    ],
    nowTs: handoverNow
  });
  assert(handoverText.includes('累计 330ml'), '交接卡应包含今日累计总奶量');
  assert(handoverText.includes('饮水：今日 1 次（共 60ml）'), '交接卡应包含今日饮水');
  assert(handoverText.includes('水果：今日 1 次（蓝莓）'), '交接卡应包含今日水果');
  assert(handoverText.includes('排尿：今日 1 次') && handoverText.includes('异常 1 次'), '交接卡应包含今日排尿及异常提醒');
  assert(handoverText.includes('- [紧急] 紧急取体检报告'), '交接卡应将紧急待办置顶');
  assert(handoverText.includes('另有 1 条待办'), '交接卡超 4 条待办应提示剩余条数');
  assert(handoverText.includes('过敏与忌口：暂无记录'));
  const emptyMilkHandover = buildHandoverSummary({
    baby: { name: '小核桃' },
    records: [],
    plans: [],
    todos: [],
    nowTs: handoverNow
  });
  assert(emptyMilkHandover.includes('- 喝奶：今日暂无记录'), '当日无喝奶时交接卡仍应显式展示喝奶行');

  const familyApiSrc = fs.readFileSync(path.join(ROOT, 'cloudfunctions/familyApi/index.js'), 'utf8');
  assert(familyApiSrc.includes('仅家庭创建者可移出成员'), '云函数 removeMember 应校验创建者权限');
  assert(familyApiSrc.includes('仅家庭创建者可重置邀请码'), '云函数 regenerateInviteCode 应校验创建者权限');
  assert(!/updateBaby[\s\S]{0,600}2025-05-01/.test(familyApiSrc), '云函数 updateBaby 不应硬编码 2025-05-01');

  // 家庭页 P2 核心回归：过敏详情格式化、2000+ 截断兜底与云端精确记录聚合、长辈模式样式适配
  const { formatAllergyDetailItems } = require('../miniprogram/utils/diet');
  const allergySumDetail = buildAllergySummary(
    [
      {
        _id: 'rec_diet_1',
        type: 'diet',
        recordTime: nowForStats - 3600000,
        payload: { food: '鸡蛋', allergyNote: '下巴起红点' }
      },
      {
        _id: 'rec_fruit_1',
        type: 'fruit',
        recordTime: nowForStats - 86400000 * 5,
        payload: { fruitName: '芒果', reaction: '需观察过敏', note: '嘴角微红' }
      }
    ],
    '花生（轻微）',
    nowForStats
  );
  const allergyDetailList = formatAllergyDetailItems(allergySumDetail);
  assert.strictEqual(allergyDetailList.length, 3, '过敏详情应汇总辅食、水果和档案 3 项');
  const eggDetail = allergyDetailList.find((it) => it.name === '鸡蛋');
  assert(eggDetail && eggDetail.source === 'diet' && eggDetail.canJumpRecord && eggDetail.isRecent2Days);
  const peanutDetail = allergyDetailList.find((it) => it.name === '花生');
  assert(peanutDetail && peanutDetail.source === 'profile' && !peanutDetail.canJumpRecord);

  const { formatTotalRecordsDisplay } = require('../miniprogram/utils/analytics');
  const cappedDisplay = formatTotalRecordsDisplay(2000, { isCloudMode: true, recordsLimit: 2000 });
  assert.strictEqual(cappedDisplay.text, '2000+', '云端未聚合且达到 2000 条上限时应展示 2000+');
  assert.strictEqual(cappedDisplay.isTruncated, true);
  const exactDisplay = formatTotalRecordsDisplay(2000, {
    isCloudMode: true,
    recordsLimit: 2000,
    serverStats: { totalRecords: 3456, byOpenId: {}, exact: true }
  });
  assert.strictEqual(exactDisplay.text, '3456', '云端返回精确聚合统计时应展示真实总数');
  assert.strictEqual(exactDisplay.isTruncated, false);
  const exactMemberStats = computeMemberRecordStats(
    [
      { _id: 'm1', openId: 'oid_a', role: '妈妈' },
      { _id: 'm2', openId: 'oid_b', role: '爸爸' }
    ],
    [],
    {
      selfId: 'm1',
      isCloudMode: true,
      serverStats: {
        totalRecords: 3456,
        byOpenId: {
          oid_a: { totalCount: 2500, weekCount: 18 },
          oid_b: { totalCount: 956, weekCount: 6 }
        },
        exact: true
      }
    }
  );
  assert.strictEqual(exactMemberStats[0].totalCount, 2500, '成员累计应优先使用云端精确统计突破 2000 上限');
  assert.strictEqual(exactMemberStats[0].weekCount, 18);
  assert.strictEqual(exactMemberStats[1].totalCount, 956);
  assert.strictEqual(typeof storage.getFamilyRecordStats, 'function');
  assert(familyApiSrc.includes("case 'getFamilyRecordStats'"), '云函数应提供 getFamilyRecordStats 精确聚合接口');

  const familyWxssSrc = fs.readFileSync(path.join(ROOT, 'miniprogram/pages/family/family.wxss'), 'utf8');
  assert(familyWxssSrc.includes('.elder-mode .modal-avatar-title'), '长辈模式应适配 modal-avatar-title');
  assert(familyWxssSrc.includes('.elder-mode .import-textarea'), '长辈模式应适配 import-textarea');
  assert(familyWxssSrc.includes('.elder-mode .empty-family-title'), '长辈模式应适配 empty-family-title');

  // Open-Meteo 署名与防误提交敏感校验逻辑回归检查
  const weatherSrc = fs.readFileSync(path.join(ROOT, 'miniprogram/utils/weather.js'), 'utf8');
  assert(weatherSrc.includes('实时天气 · Open-Meteo'), 'weather.js 应保留 Open-Meteo 数据来源署名');
  const sensitiveGuard = require('./check-sensitive-staged');
  assert.strictEqual(
    sensitiveGuard.validateEnvTemplateCode('module.exports = { CLOUD_ENV_ID: "", AUDIO_CLOUD_BASE_ID: "" };').length,
    0
  );
  assert(
    sensitiveGuard.validateEnvTemplateCode('module.exports = { CLOUD_ENV_ID: "cloud1-demo123" };').length > 0,
    '非空 CLOUD_ENV_ID 应被防误提交脚本拦截'
  );
  assert.strictEqual(
    sensitiveGuard.validateLyricsTemplateCode('const SSS_TIMED_LYRICS = {}; module.exports = { SSS_TIMED_LYRICS };').length,
    0
  );
  assert(
    sensitiveGuard.validateLyricsTemplateCode('const SSS_TIMED_LYRICS = { sss_1_1: [{ t: 1, en: "hi" }] }; module.exports = { SSS_TIMED_LYRICS };').length > 0,
    '非空歌词表应被防误提交脚本拦截'
  );
  assert.strictEqual(
    sensitiveGuard.findForbiddenStagedPaths(['.env.example', 'README.md']).length,
    0
  );
  assert.strictEqual(
    sensitiveGuard.findForbiddenStagedPaths(['.env.local', 'AGENTS.md', 'a.mp3']).length,
    3
  );
}

try {
  const t0 = Date.now();
  const jsCount = checkAllJsSyntax();
  const { count: targetCount, totalHandlers } = checkWxmlHandlers();
  checkCoreUtils();
  console.log(
    `[VERIFY PASS] ${jsCount} JS files | ${targetCount} pages/components (${totalHandlers} WXML handlers) | core assertions OK (${Date.now() - t0}ms)`
  );
} catch (err) {
  console.error('[VERIFY FAIL]', err && err.message ? err.message : err);
  process.exit(1);
}
