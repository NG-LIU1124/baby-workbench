/**
 * 家庭母婴工作台全局配置
 *
 * 【零基础开启全家多手机同步步骤】
 * 1. 在微信开发者工具顶部点击「云开发」，免费开通一个云开发环境。
 * 2. 复制你的「环境 ID」（类似 cloud1-xxxxxxxx），粘贴到下方 CLOUD_ENV_ID 的引号里。
 * 3. 右键 cloudfunctions/familyApi 文件夹 -> 点击「上传并部署：云端安装依赖」。
 * 4. 重新编译后，系统会自动从“本地演示模式”切换为“全家云同步模式”！
 */
const localEnv = require('./env');

function getEnv(key, fallback) {
  const hasVal =
    localEnv &&
    Object.prototype.hasOwnProperty.call(localEnv, key) &&
    localEnv[key] !== '' &&
    localEnv[key] != null;
  if (hasVal) return localEnv[key];
  return fallback !== undefined ? fallback : '';
}

// 留空时默认运行「本地演示模式（含样例数据）」；
// 推荐将真实配置写在根目录 `.env.local` 并运行 `node scripts/sync-env.js` 自动注入（也可直接填在下方引号里）
const CLOUD_ENV_ID = '' || getEnv('CLOUD_ENV_ID');
// 可选：云存储英文儿歌音频目录前缀（形如 cloud://环境ID.xxxx/audio，详见根目录 英文儿歌音频文件名对照表.md）
const SSS_CLOUD_BASE_ID = '' || getEnv('AUDIO_CLOUD_BASE_ID') || getEnv('SSS_CLOUD_BASE_ID');

module.exports = {
  ENV: localEnv,
  getEnv,
  CLOUD_ENV_ID,
  SSS_CLOUD_BASE_ID,
  ROLES: ['妈妈', '爸爸', '奶奶', '爷爷', '外婆', '外公', '阿姨'],
  MEAL_TYPES: ['早餐', '上午加餐', '午餐', '下午加餐', '晚餐', '水果'],
  APPETITE_LEVELS: ['全部(100%)', '3/4', '2/3', '一半(1/2)', '1/4', '几口', '未吃'],
  FOOD_CATEGORIES: [
    { key: 'meat', label: '肉禽', icon: '🍖', placeholder: '仅填食材，如：牛肉 / 鸡肉 / 猪肉 / 猪肝' },
    { key: 'seafood', label: '海鲜', icon: '🦐', placeholder: '仅填食材，如：虾仁 / 鳕鱼 / 三文鱼 / 扇贝' },
    { key: 'egg', label: '蛋', icon: '🥚', placeholder: '仅填食材，如：鸡蛋 / 鹌鹑蛋' },
    { key: 'veg', label: '菜', icon: '🥬', placeholder: '仅填食材，如：西兰花 / 番茄 / 胡萝卜 / 南瓜' },
    { key: 'staple', label: '主食', icon: '🍚', placeholder: '仅填食材，如：大米 / 小米 / 面条 / 馒头' }
  ],
  SYMPTOM_TAGS: [
    '发烧',
    '咳嗽',
    '流涕',
    '鼻塞',
    '腹泻',
    '呕吐',
    '皮疹',
    '精神差',
    '食欲差',
    '其他'
  ],
  TEMP_METHODS: ['耳温', '额温', '腋温'],
  MEDICINE_PRESETS: [
    '布洛芬(美林)',
    '对乙酰氨基酚(泰诺林)',
    '小儿豉翘',
    '口服补液盐',
    '生理海盐水',
    '蒙脱石散',
    '其他'
  ],
  SUPPLEMENT_PRESETS: ['维生素AD'],
  SLEEP_TYPES: ['上午觉', '下午觉', '夜觉'],
  SLEEP_QUALITIES: ['安稳', '一般', '易醒', '夜啼'],
  POOP_CONSISTENCIES: ['成形软便', '偏干硬', '糊状', '水样稀便'],
  POOP_COLORS: ['黄褐色', '偏绿', '深褐', '浅黄', '异常色'],
  POOP_AMOUNTS: ['少', '中', '多'],
  TODO_CATEGORIES: [
    { key: 'shopping', label: '🛒 待买物品' },
    { key: 'memo', label: '📝 家庭备忘' }
  ],
  EARLY_ED_DOMAINS: ['大运动', '精细运动', '适应能力', '语言', '社会行为'],
  EARLY_ED_REACTIONS: ['超喜欢', '一般', '没兴趣'],
  ENGLISH_MODES: ['磨耳朵音频', '英文绘本', '动画视频', '亲子口语'],
  ENGLISH_DAILY_GOAL_MIN: 20,
  OUTDOOR_PLACES: ['小区公园', '游乐场', '户外草坪', '散步骑车', '动物园/郊游', '其他'],
  OUTDOOR_WEATHERS: ['☀️ 晴天', '⛅ 多云', '☁️ 阴天'],
  OUTDOOR_DAILY_GOAL_MIN: 120,
  CARE_ITEMS: [
    { name: '洗脸', icon: '🫧' },
    { name: '洗手', icon: '🧼' },
    { name: '刷牙', icon: '🪥' },
    { name: '保湿', icon: '🧴' },
    { name: '洗澡', icon: '🛁' },
    { name: '剪指甲', icon: '✂️' }
  ],
  BATH_ITEMS: ['洗脸', '洗手', '刷牙', '保湿', '洗澡', '剪指甲'],
  BATH_WATER_TEMPS: ['37℃', '38℃', '39℃', '40℃'],
  MILK_TYPES: ['母乳', '配方奶', '鲜牛奶'],
  BREAST_SIDES: ['双边', '单边'],
  MILK_DAILY_GOAL_ML: 500,
  FRUIT_PRESETS: ['苹果', '香蕉', '蓝莓', '草莓', '牛油果', '火龙果', '梨', '橙子', '猕猴桃'],
  FRUIT_AMOUNT_PRESETS: ['1/4个', '半个', '1个', '3颗', '5颗', '8颗', '半根', '2瓣', '2片', '半小碗', '30g', '50g', '100g'],
  FRUIT_UNITS: ['个', '瓣', '颗', '片', '块', '根', '小碗', 'g'],
  FRUIT_UNIT_HINTS: {
    苹果: '参考：1/4个≈35g · 半个≈70g · 2片≈30g',
    香蕉: '参考：1/3根≈35g · 半根≈55g · 1根≈110g',
    蓝莓: '参考：5颗≈15g · 10颗≈30g · 半小碗≈50g',
    草莓: '参考：2颗≈30g · 4颗≈60g · 半小碗≈70g',
    牛油果: '参考：1/4个≈35g · 半个≈70g',
    火龙果: '参考：1/4个≈60g · 3块≈50g · 半小碗≈80g',
    梨: '参考：1/4个≈45g · 半个≈90g · 2片≈40g',
    橙子: '参考：2瓣≈35g · 半个≈70g · 1个≈140g',
    猕猴桃: '参考：半个≈40g · 1个≈80g'
  },
  FRUIT_UNIT_DEFAULT_HINT: '参考换算：1份约50g ≈ 半个小苹果 / 半根香蕉 / 8~10颗蓝莓 / 3~4颗草莓',
  WATER_TYPES: ['温开水', '汤水', '淡果汁'],
  WATER_DAILY_GOAL_ML: 400,
  VISIT_DEPARTMENTS: ['儿内科', '儿保科', '皮肤科', '耳鼻喉科', '眼科', '口腔科', '急诊'],
  URINE_VOLUMES: ['充足(湿重)', '正常', '偏少', '明显减少/无尿'],
  URINE_COLORS: ['清亮淡黄', '正常浅黄', '偏黄浓缩', '深黄/茶色', '异常色'],
  URINE_STATES: ['无异常', '异味偏重', '排尿哭闹'],
  SPECIAL_CATEGORIES: [
    { key: '成长里程碑', icon: '🌱' },
    { key: '摔碰/意外', icon: '🩹' },
    { key: '情绪/行为', icon: '💛' },
    { key: '换奶/饮食变化', icon: '🍼' },
    { key: '出行/环境变化', icon: '🧳' },
    { key: '其他事项', icon: '📝' }
  ],
  MEDICINE_REMIND_INTERVALS: [
    { label: '不提醒', hours: 0 },
    { label: '4小时后', hours: 4 },
    { label: '6小时后', hours: 6 },
    { label: '8小时后', hours: 8 },
    { label: '12小时后', hours: 12 }
  ],
  MEDICINE_SUBSCRIBE_TMPL_ID: '' || getEnv('MEDICINE_SUBSCRIBE_TMPL_ID')
};
