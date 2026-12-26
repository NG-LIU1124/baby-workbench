/**
 * 1~6岁早教互动游戏库 + 每日亲子英语启蒙短句与资源库
 */

const EARLY_ED_GAMES = [
  {
    id: 'g_12_1',
    ageGroup: '1~2岁',
    minMonth: 12,
    maxMonth: 24,
    domain: '大运动',
    title: '客厅小障碍爬越与独走运球',
    props: '抱枕2个、软质小球',
    tip: '地上放抱枕做小山坡，引导宝宝跨过障碍去拿球，锻炼平衡和核心力量。'
  },
  {
    id: 'g_12_2',
    ageGroup: '1~2岁',
    minMonth: 12,
    maxMonth: 24,
    domain: '精细运动',
    title: '纸杯叠高高与大木珠穿线',
    props: '一次性纸杯6个 / 大孔木珠',
    tip: '让宝宝自己抓握纸杯叠起来再推倒，训练手眼协调与拇食指对捏。'
  },
  {
    id: 'g_12_3',
    ageGroup: '1~2岁',
    minMonth: 12,
    maxMonth: 24,
    domain: '语言',
    title: '指认绘本动物并学叫声',
    props: '动物认知硬纸板书',
    tip: '家长问“小狗在哪里”，等宝宝指认后夸奖并一起模仿“汪汪”，鼓励双词短语。'
  },
  {
    id: 'g_12_4',
    ageGroup: '1~2岁',
    minMonth: 12,
    maxMonth: 24,
    domain: '适应能力',
    title: '大小瓶盖配对盖盖子',
    props: '3个不同大小的干净塑料瓶/盒子',
    tip: '打乱瓶盖让宝宝试着匹配并拧上，理解大小差异和因果关系。'
  },
  {
    id: 'g_12_5',
    ageGroup: '1~2岁',
    minMonth: 12,
    maxMonth: 24,
    domain: '社会行为',
    title: '自己拿小勺舀酸奶 & 归位玩具',
    props: '防滑碗、小勺、玩具收纳箱',
    tip: '饭后或玩完后唱着“收玩具歌”和宝宝一起把积木放回箱子。'
  },
  {
    id: 'g_24_1',
    ageGroup: '2~3岁',
    minMonth: 24,
    maxMonth: 36,
    domain: '大运动',
    title: '双脚并拢跳格子 & 抛接大气球',
    props: '地垫/纸胶带、气球',
    tip: '地上贴出小方格让宝宝双脚跳，气球下落慢，最适合练习手眼接球。'
  },
  {
    id: 'g_24_2',
    ageGroup: '2~3岁',
    minMonth: 24,
    maxMonth: 36,
    domain: '精细运动',
    title: '撕贴彩纸拼贴画 & 拧瓶盖',
    props: '彩色折纸、安全固体胶、白纸',
    tip: '先让宝宝把彩纸撕成小块，再涂胶水贴成“大树或太阳”，锻炼指尖力量。'
  },
  {
    id: 'g_24_3',
    ageGroup: '2~3岁',
    minMonth: 24,
    maxMonth: 36,
    domain: '语言',
    title: '看图讲“谁在干什么”完整短句',
    props: '生活场景绘本',
    tip: '引导宝宝说出“小熊在吃苹果”这样的主谓宾句子，不打断、多复述扩展。'
  },
  {
    id: 'g_24_4',
    ageGroup: '2~3岁',
    minMonth: 24,
    maxMonth: 36,
    domain: '适应能力',
    title: '红黄蓝积木颜色分类与1-3点数',
    props: '彩色积木或彩球、3个小碗',
    tip: '按颜色放进对应小碗，顺便数一数“1、2、3”，建立一一对应数感。'
  },
  {
    id: 'g_24_5',
    ageGroup: '2~3岁',
    minMonth: 24,
    maxMonth: 36,
    domain: '社会行为',
    title: '轮流玩过家家 & 自己穿脱宽松裤子',
    props: '玩偶、过家家餐具',
    tip: '通过给小熊看病、喂饭练习“轮流、等待”和表达情绪。'
  },
  {
    id: 'g_36_1',
    ageGroup: '3~6岁',
    minMonth: 36,
    maxMonth: 72,
    domain: '大运动',
    title: '单脚金鸡独立 & 拍球走直线',
    props: '皮球、地上画直线',
    tip: '比一比单脚能站几秒，沿直线拍球前行，提升协调与专注力。'
  },
  {
    id: 'g_36_2',
    ageGroup: '3~6岁',
    minMonth: 36,
    maxMonth: 72,
    domain: '精细运动',
    title: '安全儿童剪刀剪直线与折纸飞机',
    props: '圆头儿童安全剪刀、A4纸',
    tip: '画好粗直线或波浪线让宝宝沿线剪，为以后握笔写字打好手部肌肉基础。'
  },
  {
    id: 'g_36_3',
    ageGroup: '3~6岁',
    minMonth: 36,
    maxMonth: 72,
    domain: '语言',
    title: '睡前“今天最开心的三件事”小记者',
    props: '无道具，亲子聊天',
    tip: '用“然后呢？为什么呀？”启发宝宝连贯讲述经历和想法。'
  },
  {
    id: 'g_36_4',
    ageGroup: '3~6岁',
    minMonth: 36,
    maxMonth: 72,
    domain: '适应能力',
    title: '规律排序（ABAB）与迷宫寻宝',
    props: '两种颜色积木或扑克牌',
    tip: '摆出“红-蓝-红-蓝”，让宝宝接下去摆；锻炼逻辑推理和观察力。'
  },
  {
    id: 'g_36_5',
    ageGroup: '3~6岁',
    minMonth: 36,
    maxMonth: 72,
    domain: '社会行为',
    title: '超市小帮手 & 自己整理书包/衣物',
    props: '购物清单小卡片',
    tip: '让宝宝负责找清单上的 2 件物品，培养责任感、规则意识与独立性。'
  }
];

const ENGLISH_PHRASES = [
  { id: 'p_1', scene: '起床洗漱', en: 'Good morning, sleepyhead! Time to wake up.', zh: '早安小懒虫！该起床啦。', tip: '拉开窗帘时边微笑边说，语调轻快。' },
  { id: 'p_2', scene: '起床洗漱', en: "Let's brush your teeth together.", zh: '我们一起刷牙吧。', tip: '拿牙刷做示范，重点让孩子听懂 brush teeth。' },
  { id: 'p_3', scene: '起床洗漱', en: 'Put on your shoes, please.', zh: '请把鞋子穿上。', tip: '指着鞋子并做穿鞋动作，建立音义对应。' },
  { id: 'p_4', scene: '起床洗漱', en: "Let's wash your hands before eating.", zh: '吃东西前我们先洗洗手。', tip: '每次打开水龙头搓手时固定重复这句。' },

  { id: 'p_5', scene: '吃饭喝水', en: 'Are you hungry? Time for lunch!', zh: '饿了吗？吃午饭时间到！', tip: '端上饭碗时自然带出餐名 breakfast / lunch / dinner。' },
  { id: 'p_6', scene: '吃饭喝水', en: 'Have some water, please.', zh: '请喝点水吧。', tip: '递水杯时配合动作，久了宝宝就会说 water。' },
  { id: 'p_7', scene: '吃饭喝水', en: 'Yummy! Do you want some more?', zh: '真香！还想要一点吗？', tip: '宝宝点头或伸手时引导回应 More, please。' },
  { id: 'p_8', scene: '吃饭喝水', en: 'All done! Good job!', zh: '全部吃完啦！真棒！', tip: '光盘时张开双手表示 all done，孩子极易模仿。' },

  { id: 'p_9', scene: '玩耍绘本', en: 'Look! What is this? It is a little bear.', zh: '看！这是什么？是一只小熊。', tip: '指读绘本高频句型，不要考问中文翻译。' },
  { id: 'p_10', scene: '玩耍绘本', en: "Let's stack the blocks higher!", zh: '我们把积木叠高高吧！', tip: '搭积木时边叠边数 one, two, three。' },
  { id: 'p_11', scene: '玩耍绘本', en: 'Can you pass me the red ball?', zh: '能把那个红球递给我吗？', tip: '把颜色和玩具名融入日常指令里。' },
  { id: 'p_12', scene: '玩耍绘本', en: 'Time to tidy up, toys away!', zh: '收玩具啦，把玩具放回去！', tip: '可以配合收玩具儿歌一边唱一边收拾。' },

  { id: 'p_13', scene: '洗澡睡前', en: 'Time for a warm bath! Splash, splash!', zh: '洗热水澡时间到！哗啦哗啦！', tip: '拍水花时说 splash，拟声词宝宝最爱学。' },
  { id: 'p_14', scene: '洗澡睡前', en: "Let's read a bedtime story.", zh: '我们来读一个睡前故事吧。', tip: '睡前固定10分钟英文绘本亲子共读仪式感。' },
  { id: 'p_15', scene: '洗澡睡前', en: 'Turn off the light. Time to sleep.', zh: '关灯啦，该睡觉觉了。', tip: '按开关时说 turn off，第二天早起可以说 turn on。' },
  { id: 'p_16', scene: '洗澡睡前', en: 'Good night, sweet dreams. Love you!', zh: '晚安，做个好梦。爱你！', tip: '睡前拥抱亲吻时轻声说，给孩子温暖的语言记忆。' }
];

const ENGLISH_RESOURCES = [
  { title: '经典英文启蒙儿歌', mode: '磨耳朵音频', ageHint: '1~4岁必听童谣' },
  { title: '鹅妈妈童谣 (Mother Goose)', mode: '磨耳朵音频', ageHint: '1~3岁韵律节奏' },
  { title: 'Brown Bear 棕熊绘本', mode: '英文绘本', ageHint: '1~3岁颜色动物' },
  { title: 'Maisy 小鼠波波', mode: '英文绘本', ageHint: '1.5~4岁生活认知' },
  { title: '海尼曼 GK 级', mode: '英文绘本', ageHint: '2~5岁分级启蒙' },
  { title: '牛津树 Level 1', mode: '英文绘本', ageHint: '3~6岁故事分级' },
  { title: 'Peppa Pig 粉红猪小妹', mode: '动画视频', ageHint: '2.5~6岁日常对话' },
  { title: 'Bluey 布鲁伊', mode: '动画视频', ageHint: '3~6岁亲子互动' }
];

function getRecommendedGames(totalMonths, ageFilter) {
  if (ageFilter && ageFilter !== 'auto') {
    return EARLY_ED_GAMES.filter((g) => g.ageGroup === ageFilter);
  }
  const m = Number(totalMonths) || 18;
  const matched = EARLY_ED_GAMES.filter((g) => m >= g.minMonth && m <= g.maxMonth);
  if (matched.length > 0) return matched;
  if (m < 12) return EARLY_ED_GAMES.filter((g) => g.ageGroup === '1~2岁');
  return EARLY_ED_GAMES.filter((g) => g.ageGroup === '3~6岁');
}

function getPhrasesByScene(scene) {
  if (!scene || scene === '全部') return ENGLISH_PHRASES;
  return ENGLISH_PHRASES.filter((p) => p.scene === scene);
}

function extractSpokenWords(englishRecords) {
  const set = new Set();
  (englishRecords || []).forEach((r) => {
    const raw = r && r.payload && r.payload.spokenWords;
    if (!raw) return;
    String(raw)
      .split(/[,，、;；/\n]+/)
      .map((s) => s.trim())
      .filter(Boolean)
      .forEach((w) => set.add(w));
  });
  return Array.from(set);
}

module.exports = {
  EARLY_ED_GAMES,
  ENGLISH_PHRASES,
  ENGLISH_RESOURCES,
  getRecommendedGames,
  getPhrasesByScene,
  extractSpokenWords
};
