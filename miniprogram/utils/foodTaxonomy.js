/**
 * 宝宝辅食三级分类词典与菜名自动归类 / 同食材性状去重引擎
 * 一级（大类，录入层 5 大类）：肉禽(meat) · 海鲜(seafood) · 蛋(egg) · 菜(veg) · 主食(staple)
 * 二级（营养子类）：畜肉类 / 家禽类 / 鱼虾贝类 / 蛋类 / 叶菜类 / 根茎瓜茄类 / 花菜菌豆类 / 谷物粥饭类 / 面点粉类
 * 三级（标准具体食材）：剥离“碎/泥/末/丁/块/条/片/丝/蓉/蒸/煮”等性状做法，如“虾仁碎”→“虾仁”
 */

const MAJOR_LABELS = {
  meat: '肉禽',
  seafood: '海鲜',
  egg: '蛋',
  veg: '菜',
  staple: '主食'
};

// [匹配词列表, 标准三级食材名, 二级子类, 一级大类key]
const TAXONOMY_RULES = [
  // 1. 蛋类 (egg)
  [['鸡蛋羹', '蒸鸡蛋', '蒸蛋', '水煮蛋', '蛋黄', '蛋白', '蛋花', '鸡蛋', '笨鸡蛋', '柴鸡蛋'], '鸡蛋', '蛋类', 'egg'],
  [['鹌鹑蛋'], '鹌鹑蛋', '蛋类', 'egg'],
  [['鸭蛋', '咸鸭蛋'], '鸭蛋', '蛋类', 'egg'],
  [['鹅蛋'], '鹅蛋', '蛋类', 'egg'],

  // 2. 海鲜水产 (seafood)
  [['虾仁', '大虾', '基围虾', '黑虎虾', '白虾', '河虾', '鲜虾', '虾滑', '虾肉', '青虾', '对虾', '明虾'], '虾仁', '海鲜水产类', 'seafood'],
  [['银鳕鱼', '真鳕鱼', '鳕鱼'], '鳕鱼', '海鲜水产类', 'seafood'],
  [['三文鱼'], '三文鱼', '海鲜水产类', 'seafood'],
  [['鲈鱼'], '鲈鱼', '海鲜水产类', 'seafood'],
  [['小黄鱼', '大黄鱼', '黄鱼', '黄花鱼'], '黄鱼', '海鲜水产类', 'seafood'],
  [['带鱼'], '带鱼', '海鲜水产类', 'seafood'],
  [['龙利鱼', '巴沙鱼'], '龙利鱼', '海鲜水产类', 'seafood'],
  [['比目鱼', '多宝鱼', '鲽鱼'], '比目鱼', '海鲜水产类', 'seafood'],
  [['银鱼'], '银鱼', '海鲜水产类', 'seafood'],
  [['鲫鱼', '鲤鱼', '草鱼', '鳜鱼', '鲳鱼', '鲅鱼', '秋刀鱼', '鱼肉', '鱼丸'], '鱼肉', '海鲜水产类', 'seafood'],
  [['扇贝', '干贝', '贝柱', '瑶柱'], '扇贝', '海鲜水产类', 'seafood'],
  [['蛤蜊', '花蛤', '牡蛎', '生蚝', '海蛎'], '贝类', '海鲜水产类', 'seafood'],
  [['鱿鱼', '墨鱼', '鲍鱼', '海参'], '海参/软体海鲜', '海鲜水产类', 'seafood'],
  [['紫菜', '海苔', '裙带菜', '海带'], '海藻类', '海鲜水产类', 'seafood'],
  [['虾皮'], '虾皮', '海鲜水产类', 'seafood'],

  // 3. 肉禽类 (meat) - 家禽类 & 畜肉类
  [['鸡胸肉', '鸡脯肉', '鸡腿肉', '鸡里脊', '乌鸡', '土鸡', '鸡肉', '鸡丝'], '鸡肉', '家禽类', 'meat'],
  [['鸭肉', '鸭腿', '鸭胸'], '鸭肉', '家禽类', 'meat'],
  [['鸽子肉', '乳鸽', '鸽肉'], '鸽肉', '家禽类', 'meat'],
  [['鹅肉'], '鹅肉', '家禽类', 'meat'],
  [['猪肝', '鸡肝', '鹅肝', '鸭肝', '动物肝脏'], '动物肝', '内脏营养类', 'meat'],
  [['牛里脊', '牛腩', '肥牛', '牛肉', '牛排', '牛肉松'], '牛肉', '畜肉类', 'meat'],
  [['猪里脊', '瘦肉', '梅花肉', '排骨', '五花肉', '猪肉', '猪肉松', '肉松', '肉馅', '肉丸'], '猪肉', '畜肉类', 'meat'],
  [['羊里脊', '羊肉'], '羊肉', '畜肉类', 'meat'],
  [['火腿', '午餐肉', '香肠'], '肉制品', '畜肉类', 'meat'],

  // 4. 蔬菜类 (veg) - 叶菜 / 根茎瓜茄 / 花菜菌豆
  [['小油菜', '上海青', '小白菜', '鸡毛菜', '油麦菜', '生菜', '娃娃菜', '大白菜', '白菜', '青菜', '奶白菜'], '青菜/白菜', '叶菜类', 'veg'],
  [['菠菜'], '菠菜', '叶菜类', 'veg'],
  [['空心菜', '通心菜'], '空心菜', '叶菜类', 'veg'],
  [['苋菜'], '苋菜', '叶菜类', 'veg'],
  [['紫甘蓝', '包菜', '卷心菜', '圆白菜', '甘蓝'], '包菜/甘蓝', '叶菜类', 'veg'],
  [['芹菜', '西芹'], '芹菜', '叶菜类', 'veg'],
  [['茼蒿'], '茼蒿', '叶菜类', 'veg'],
  [['韭菜', '蒜苗', '蒜薹', '葱'], '葱蒜类蔬菜', '叶菜类', 'veg'],
  [['油菜'], '油菜', '叶菜类', 'veg'],
  [['胡萝卜', '红萝卜'], '胡萝卜', '根茎瓜茄类', 'veg'],
  [['白萝卜', '萝卜', '青萝卜'], '白萝卜', '根茎瓜茄类', 'veg'],
  [['西红柿', '圣女果', '番茄'], '番茄', '根茎瓜茄类', 'veg'],
  [['西葫芦', '角瓜'], '西葫芦', '根茎瓜茄类', 'veg'],
  [['黄瓜', '青瓜'], '黄瓜', '根茎瓜茄类', 'veg'],
  [['冬瓜'], '冬瓜', '根茎瓜茄类', 'veg'],
  [['丝瓜'], '丝瓜', '根茎瓜茄类', 'veg'],
  [['苦瓜'], '苦瓜', '根茎瓜茄类', 'veg'],
  [['茄子'], '茄子', '根茎瓜茄类', 'veg'],
  [['洋葱'], '洋葱', '根茎瓜茄类', 'veg'],
  [['莲藕', '藕粉', '藕'], '莲藕', '根茎瓜茄类', 'veg'],
  [['芦笋'], '芦笋', '根茎瓜茄类', 'veg'],
  [['甜椒', '彩椒', '青椒'], '彩椒', '根茎瓜茄类', 'veg'],
  [['南瓜', '贝贝南瓜'], '南瓜', '根茎瓜茄类', 'veg'],
  [['山药', '铁棍山药'], '山药', '根茎瓜茄类', 'veg'],
  [['红薯', '地瓜', '蜜薯'], '红薯', '根茎瓜茄类', 'veg'],
  [['紫薯'], '紫薯', '根茎瓜茄类', 'veg'],
  [['土豆', '马铃薯'], '土豆', '根茎瓜茄类', 'veg'],
  [['芋头', '芋艿'], '芋头', '根茎瓜茄类', 'veg'],
  [['西兰花'], '西兰花', '花菜菌豆类', 'veg'],
  [['菜花', '花菜', '花椰菜', '松花菜'], '花菜', '花菜菌豆类', 'veg'],
  [['秋葵'], '秋葵', '花菜菌豆类', 'veg'],
  [['荷兰豆', '甜豆', '豌豆', '毛豆', '蚕豆', '四季豆', '豆角', '扁豆'], '豆荚类蔬菜', '花菜菌豆类', 'veg'],
  [['香菇', '平菇', '口蘑', '杏鲍菇', '金针菇', '松茸', '白玉菇', '蟹味菇', '蘑菇', '菌菇'], '菌菇类', '花菜菌豆类', 'veg'],
  [['黑木耳', '木耳', '银耳'], '木耳/银耳', '花菜菌豆类', 'veg'],
  [['嫩豆腐', '北豆腐', '内酯豆腐', '老豆腐', '豆腐', '豆皮', '千张', '腐竹'], '豆腐/豆制品', '花菜菌豆类', 'veg'],
  [['豆芽', '绿豆芽', '黄豆芽'], '豆芽', '花菜菌豆类', 'veg'],

  // 5. 主食类 (staple) - 谷物粥饭 / 面点粉类
  [['胚芽米', '软饭', '白米饭', '米饭', '炒饭', '拌饭', '焖饭', '烩饭', '泡饭', '菜饭', '稀饭', '米粥', '大米粥', '白粥', '二米饭', '大米', '粥', '米糊', '米粉'], '大米/米饭粥', '谷物粥饭类', 'staple'],
  [['小米粥', '小米饭', '小米'], '小米', '谷物粥饭类', 'staple'],
  [['黑米', '紫米', '血糯米'], '黑米/紫米', '谷物粥饭类', 'staple'],
  [['藜麦'], '藜麦', '谷物粥饭类', 'staple'],
  [['燕麦片', '燕麦'], '燕麦', '谷物粥饭类', 'staple'],
  [['玉米粒', '甜玉米', '玉米面', '玉米碴', '玉米'], '玉米', '谷物粥饭类', 'staple'],
  [['红豆', '绿豆', '黑豆', '杂豆', '杂粮'], '杂粮豆类', '谷物粥饭类', 'staple'],
  [['蝴蝶面', '碎面条', '宝宝面条', '烂面条', '挂面', '意面', '意大利面', '龙须面', '乌冬面', '面条', '碎面', '汤面', '拌面', '炒面', '焖面', '烩面', '面片', '面疙瘩', '疙瘩汤', '面'], '面条/面食', '面点粉类', 'staple'],
  [['小馄饨', '馄饨', '抄手', '云吞'], '馄饨', '面点粉类', 'staple'],
  [['小饺子', '水饺', '饺子'], '饺子', '面点粉类', 'staple'],
  [['小包子', '包子'], '包子', '面点粉类', 'staple'],
  [['小馒头', '奶香馒头', '刀切馒头', '馒头', '花卷'], '馒头/花卷', '面点粉类', 'staple'],
  [['发糕', '米糕', '蒸糕', '蛋糕'], '蒸糕/发糕', '面点粉类', 'staple'],
  [['小饼', '松饼', '烙饼', '葱油饼', '面饼', '饼'], '面饼/烙饼', '面点粉类', 'staple'],
  [['吐司', '全麦面包', '面包', '贝果'], '面包/吐司', '面点粉类', 'staple'],
  [['米线', '河粉', '粉丝'], '粉/米线', '面点粉类', 'staple']
];

const PREP_PREFIX_RE = /^(清蒸|水煮|白灼|清炒|蒜蓉|香煎|红烧|清炖|黄焖|盐水|白水|蒸|煮|炒|炖|煎|烤|焯|拌|卤|自制|鲜|嫩|小|碎)/g;
const FORM_SUFFIX_RE = /(碎末|碎丁|肉碎|肉泥|肉末|泥糊|小块|小丁|小条|小片|丝|碎|泥|末|丁|块|条|片|蓉|粒|沫|汤|汁|滑|丸|羹)$/g;

function cleanSingleToken(raw) {
  let s = String(raw || '')
    .replace(/（[^）]*）|\([^)]*\)/g, '')
    .replace(/\d+(?:\.\d+)?\s*(?:克|g|kg|毫升|ml|颗|个|只|片|块|根|段|勺|碗|份|次)/gi, '')
    .trim();
  if (!s) return '';
  for (let i = 0; i < 2; i++) {
    s = s.replace(PREP_PREFIX_RE, '').replace(FORM_SUFFIX_RE, '').trim();
  }
  return s;
}

function matchKeywordInRules(text) {
  for (let i = 0; i < TAXONOMY_RULES.length; i++) {
    const [keywords, canonical, subCat, majorKey] = TAXONOMY_RULES[i];
    for (let j = 0; j < keywords.length; j++) {
      if (text.includes(keywords[j])) {
        return {
          keyword: keywords[j],
          canonical,
          subCat,
          majorKey,
          majorLabel: MAJOR_LABELS[majorKey] || majorKey
        };
      }
    }
  }
  return null;
}

/**
 * 识别一段菜名/文本中的所有食材，并自动归并性状、输出三级分类
 * 例："清蒸虾仁碎、西红柿牛肉末" -> [虾仁(海鲜/海鲜水产类), 番茄(菜/根茎瓜茄类), 牛肉(肉禽/畜肉类)]
 */
const STARCHY_ROOT_CANONICALS = new Set(['红薯', '紫薯', '土豆', '山药', '芋头', '南瓜']);

function classifyFoodItems(rawText, fallbackMajorKey) {
  const input = String(rawText || '').trim();
  if (!input) return [];

  const segments = input
    .replace(/（[^）]*）|\([^)]*\)/g, ' ')
    .split(/[、,，/+\s·;；和与加]+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 1 && !/^(肉|肉禽|海鲜|蛋|菜|主食|补充|光盘|大半|一半|少量|拒食|几口|未吃|全部|已吃)$/.test(s));

  const results = [];
  const seenCanonical = new Set();

  segments.forEach((seg) => {
    let remaining = seg;
    let matchedAny = false;
    // 在同一复合菜名中多次扫描提取（如 "番茄牛肉碎" -> 番茄 + 牛肉；"葱花鸡蛋饼" -> 葱 + 鸡蛋 + 面饼）
    for (let guard = 0; guard < 6; guard++) {
      let bestMatch = null;
      let bestPos = Infinity;
      let bestLen = 0;

      for (let i = 0; i < TAXONOMY_RULES.length; i++) {
        const [keywords, canonical, subCat, majorKey] = TAXONOMY_RULES[i];
        for (let j = 0; j < keywords.length; j++) {
          const kw = keywords[j];
          const pos = remaining.indexOf(kw);
          if (pos >= 0 && (pos < bestPos || (pos === bestPos && kw.length > bestLen))) {
            bestPos = pos;
            bestLen = kw.length;
            // 若家长明确将红薯/土豆/山药/南瓜填在「主食」栏，尊重家长归类
            const resolvedMajorKey =
              fallbackMajorKey === 'staple' && STARCHY_ROOT_CANONICALS.has(canonical) ? 'staple' : majorKey;
            bestMatch = {
              keyword: kw,
              canonical,
              subCat: resolvedMajorKey === 'staple' && majorKey === 'veg' ? '薯类主食' : subCat,
              majorKey: resolvedMajorKey,
              majorLabel: MAJOR_LABELS[resolvedMajorKey] || resolvedMajorKey
            };
          }
        }
      }

      if (!bestMatch) break;
      matchedAny = true;
      if (!seenCanonical.has(bestMatch.canonical)) {
        seenCanonical.add(bestMatch.canonical);
        results.push(bestMatch);
      }
      remaining = remaining.slice(0, bestPos) + ' ' + remaining.slice(bestPos + bestLen);
      remaining = remaining.trim();
      if (!remaining) break;
    }

    if (!matchedAny) {
      const cleaned = cleanSingleToken(seg) || seg;
      if (cleaned && !/^(全部|一半|几口|未吃|光盘|大半|少量|拒食)$/.test(cleaned)) {
        const major = fallbackMajorKey && MAJOR_LABELS[fallbackMajorKey] ? fallbackMajorKey : '';
        const fallbackSub =
          major === 'meat'
            ? '其他肉禽'
            : major === 'seafood'
              ? '其他海鲜'
              : major === 'egg'
                ? '蛋类'
                : major === 'veg'
                  ? '其他蔬菜'
                  : major === 'staple'
                    ? '其他主食'
                    : '其他食材';
        if (!seenCanonical.has(cleaned)) {
          seenCanonical.add(cleaned);
          results.push({
            keyword: seg,
            canonical: cleaned,
            subCat: fallbackSub,
            majorKey: major || 'other',
            majorLabel: MAJOR_LABELS[major] || '其他'
          });
        }
      }
    }
  });

  return results;
}

/**
 * 将混合菜名文本按 5 大类拆分，返回 { meat: [...], seafood: [...], egg: [...], veg: [...], staple: [...] }
 */
function autoSplitDishToMajorGroups(dishText) {
  const items = classifyFoodItems(dishText, '');
  const buckets = { meat: [], seafood: [], egg: [], veg: [], staple: [] };
  items.forEach((it) => {
    if (buckets[it.majorKey] && !buckets[it.majorKey].includes(it.canonical)) {
      buckets[it.majorKey].push(it.canonical);
    }
  });
  return {
    items,
    groupsText: {
      meat: buckets.meat.join('、'),
      seafood: buckets.seafood.join('、'),
      egg: buckets.egg.join('、'),
      veg: buckets.veg.join('、'),
      staple: buckets.staple.join('、')
    }
  };
}

/**
 * 归一化单个食材名称（用于去重与喜好统计，如 "虾仁碎" -> "虾仁"）
 */
function normalizeFoodToken(raw, fallbackMajorKey) {
  const hit = matchKeywordInRules(String(raw || '').trim());
  if (hit) return hit.canonical;
  const cleaned = cleanSingleToken(raw);
  return cleaned || String(raw || '').trim();
}

module.exports = {
  MAJOR_LABELS,
  TAXONOMY_RULES,
  cleanSingleToken,
  classifyFoodItems,
  autoSplitDishToMajorGroups,
  normalizeFoodToken
};
