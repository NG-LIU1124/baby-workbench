/**
 * 基于当日天气生成 1岁+ 宝宝分层穿衣建议（洋葱穿衣法）
 */

function getTempTier(effTemp) {
  if (effTemp >= 30) {
    return {
      levelTag: '单层透气 · 酷暑防晒',
      levelColor: '#D64545',
      levelBg: '#FDECEC',
      brief: '纯棉无袖/短袖连体或短袖T恤 + 透气短裤，户外戴遮阳帽多补水。',
      top: '纯棉吸汗短袖 T 恤或无袖背心（首选浅色竹纤维/纯棉）',
      bottom: '轻薄透气短裤或薄裙裤，优先吸汗不闷热',
      outerAndGear: '户外备宽松防晒衣 + 宽檐遮阳帽 + 透气温凉凉鞋',
      indoorSleep: '室内空调 26~27℃ 穿短袖配薄纱布肚兜/小毯护肚，别直吹冷风'
    };
  }
  if (effTemp >= 26) {
    return {
      levelTag: '短袖清凉 · 空调薄搭',
      levelColor: '#D96B38',
      levelBg: '#FFF1E8',
      brief: '短袖上衣 + 薄长裤或七分裤，进出空调房随身备一件薄开衫。',
      top: '纯棉短袖 T 恤（容易出汗建议多带 1 件换洗）',
      bottom: '薄款防蚊七分裤或轻薄短裤（膝盖易磕碰优先选七分防蚊裤）',
      outerAndGear: '随身备 1 件轻薄开衫/空调防晒衫，配遮阳帽与透气运动鞋',
      indoorSleep: '午睡盖 2 层纱布巾或 0.5 tog 超薄睡袋，露手露脚防捂热'
    };
  }
  if (effTemp >= 22) {
    return {
      levelTag: '两层灵动 · 长短易脱',
      levelColor: '#2E8857',
      levelBg: '#EAF8F0',
      brief: '薄款长袖（或短袖+薄防晒开衫）+ 单层棉长裤，跑跳出汗随时脱。',
      top: '单层纯棉长袖 T 恤，或“短袖内搭 + 轻薄纯棉小开衫”',
      bottom: '单层纯棉长裤或宽松运动卫裤（勿选紧身难穿脱款）',
      outerAndGear: '户外大运动跑跳备纯棉吸汗巾 + 透气网面运动鞋',
      indoorSleep: '可穿薄款长袖家居服，盖 2~4 层纱布被或 0.8~1.0 tog 分腿睡袋'
    };
  }
  if (effTemp >= 17) {
    return {
      levelTag: '洋葱两层 · 早晚加马甲',
      levelColor: '#2E8857',
      levelBg: '#EAF8F0',
      brief: '纯棉长袖打底 + 卫衣/薄针织外套 + 单层长裤，早晚可叠小马甲。',
      top: '纯棉长袖打底衫 + 中等厚度卫衣 / 针织开衫（或抓绒背心）',
      bottom: '常规厚度纯棉长裤或单层牛仔/斜纹休闲裤 + 棉袜',
      outerAndGear: '早晚外出叠穿轻薄夹克或薄马甲，中午太阳下可脱下外套',
      indoorSleep: '室内穿长袖睡衣配 1.0~1.5 tog 分腿睡袋（夜间脚易露可穿睡袋袜）'
    };
  }
  if (effTemp >= 12) {
    return {
      levelTag: '三层洋葱 · 护腹防风',
      levelColor: '#417DB8',
      levelBg: '#EDF4FC',
      brief: '贴身纯棉打底 + 卫衣/薄毛衣 + 防风夹克（或轻羽绒），下身单裤/薄夹棉裤。',
      top: '贴身纯棉秋衣 + 保暖卫衣/羊绒混纺薄毛衣（高领需选宽松棉领防摩擦）',
      bottom: '加厚纯棉裤或薄一体绒长裤（勿过早穿太厚，跑跳易出汗闷湿）',
      outerAndGear: '外出加穿防风风衣、夹棉背心或轻薄羽绒服 + 中筒纯棉袜 + 包头鞋',
      indoorSleep: '纯棉长袖秋衣秋裤 + 1.5~2.0 tog 分腿睡袋，不盖过重棉被'
    };
  }
  if (effTemp >= 6) {
    return {
      levelTag: '三层保暖 · 防风护头颈',
      levelColor: '#417DB8',
      levelBg: '#EDF4FC',
      brief: '保暖内衣 + 抓绒/毛衣 + 羽绒服/厚棉服，加绒裤并配针织帽护好头部。',
      top: '吸湿排汗保暖内衣 + 抓绒衣或中厚毛衣（注意护住后腰与小肚腩）',
      bottom: '保暖秋裤外搭加绒/夹棉长裤，裤脚不易灌风',
      outerAndGear: '防风羽绒服或厚棉服 + 纯棉护耳帽 + 保暖袜 + 防滑运动鞋',
      indoorSleep: '室温低于 20℃ 可穿薄夹棉家居服 + 2.0~2.5 tog 睡袋，露背不捂热'
    };
  }
  return {
    levelTag: '严寒防护 · 轻暖防湿冷',
    levelColor: '#8B5AC2',
    levelBg: '#F4EDFC',
    brief: '德绒保暖内衣 + 毛衣/抓绒中层 + 长款防风羽绒服，戴帽手套鞋袜做足防冻。',
    top: '贴身保暖内衣 + 厚摇粒绒/羊绒衫中层 + 轻盈防风充绒羽绒服',
    bottom: '保暖打底裤 + 厚夹棉防风外裤（进暖气房及时脱下外层防上火出汗）',
    outerAndGear: '护耳毛线帽 + 小围脖（不用系带防勒）+ 分指/连指小手套 + 防滑保暖靴',
    indoorSleep: '北方暖气房按室温选薄棉睡衣 + 1.0~1.5 tog 睡袋；无暖气选 2.5 tog 睡袋'
  };
}

function adaptTierForAge(tier, totalMonths, effTemp) {
  if (totalMonths == null || isNaN(Number(totalMonths)) || Number(totalMonths) >= 12) {
    return tier;
  }
  const m = Number(totalMonths);
  if (m < 6) {
    // 0~6月龄小月龄/新生儿：不推荐凉鞋/运动鞋/跑跳装备，强调连体衣/包屁衣护肚与防风抱被
    if (effTemp >= 26) {
      return {
        ...tier,
        brief: '纯棉短袖/无袖包屁衣或薄纱布哈衣护住小肚子，外出遮阳防直吹空调。',
        top: '纯棉无骨薄款短袖包屁衣或竹纤维连体哈衣',
        bottom: '护肚薄款纱布短裤/长裤（护住腹部即可，不勒腰）',
        outerAndGear: '外出推车配透气遮阳篷 + 1条薄纱布盖毯防空调/微风直吹',
        indoorSleep: '室内空调 26℃ 左右穿薄包屁衣 + 0.5 tog 纱布投降式/防惊跳睡袋'
      };
    }
    if (effTemp >= 17) {
      return {
        ...tier,
        brief: '纯棉长袖连体衣打底，外出叠穿薄马甲/小外套并备薄包被护脚。',
        top: '纯棉无骨长袖连体哈衣（换尿布方便且不露肚）',
        bottom: '连体衣配薄棉袜（室内温暖可光脚促进触觉发育）',
        outerAndGear: '外出加穿纯棉小马甲或薄夹棉外套，推车备防风薄盖毯',
        indoorSleep: '纯棉长袖连体衣 + 1.0~1.5 tog 睡袋，不盖松散厚被防捂口鼻'
      };
    }
    return {
      ...tier,
      brief: '纯棉打底连体衣 + 夹棉连体服/保暖抱被，戴柔软无系带棉帽护头颈。',
      top: '贴身纯棉长袖打底哈衣 + 保暖夹棉连体衣（勿穿套头厚毛衣防勒脖）',
      bottom: '连脚款或配宽松纯棉保暖袜，减少脚踝漏风',
      outerAndGear: '外出使用防风保暖抱被或防风推车罩 + 柔软护耳棉帽（无系带）',
      indoorSleep: '室温偏低穿纯棉打底 + 2.0~2.5 tog 婴儿睡袋，随时摸后颈防捂热综合征'
    };
  }
  // 6~12月龄学坐学爬期
  return {
    ...tier,
    outerAndGear: tier.outerAndGear
      .replace(/透气温凉凉鞋|透气运动鞋|透气网面运动鞋|包头鞋|防滑运动鞋|防滑保暖靴/g, '学步软底防滑袜/机能学步鞋')
      .replace(/户外大运动跑跳备纯棉吸汗巾/g, '户外推车或爬行备吸汗巾与防风薄盖毯')
  };
}

function generateDressingAdvice(weather, babyAgeText, totalMonths) {
  const w = weather || {
    currentTemp: 20,
    minTemp: 16,
    maxTemp: 24,
    apparentTemp: 20,
    windSpeed: 8,
    precipProb: 10,
    condition: 'cloudy'
  };

  const minT = Number.isFinite(Number(w.minTemp)) ? Number(w.minTemp) : Number(w.currentTemp) || 20;
  const maxT = Number.isFinite(Number(w.maxTemp)) ? Number(w.maxTemp) : minT + 6;
  const curT = Number.isFinite(Number(w.currentTemp)) ? Number(w.currentTemp) : Math.round((minT + maxT) / 2);
  const appT = Number.isFinite(Number(w.apparentTemp)) ? Number(w.apparentTemp) : curT;
  // 综合实时温度、体感温度（风寒/湿冷）及全日最高/最低温
  const effTemp = Math.round(appT * 0.35 + curT * 0.25 + maxT * 0.25 + minT * 0.15);

  const rawTier = getTempTier(effTemp);
  const tier = adaptTierForAge(rawTier, totalMonths, effTemp);
  const alerts = [];

  const spread = maxT - minT;
  if (spread >= 8) {
    alerts.push({
      icon: '🌡️',
      title: `今日昼夜温差 ${spread}℃（${minT}~${maxT}℃）`,
      text: '建议“洋葱式分层穿衣”，早晚加穿防风外衣/马甲，午后太阳暖和时及时脱外层防出汗受凉。'
    });
  }

  if (w.condition === 'rain' || Number(w.precipProb) >= 40) {
    const isInfant = totalMonths != null && Number(totalMonths) < 12;
    alerts.push({
      icon: '☔',
      title: '今日有降水或降雨概率较高',
      text: isInfant
        ? '外出请给婴儿车装好防雨罩，包里多备 1 双干爽纯棉袜与替换贴身衣，避免受潮着凉。'
        : '外出请穿防滑雨靴或防水运动鞋，备好儿童雨衣，包里多装 1 双替换纯棉袜以防打湿。'
    });
  }

  if (w.condition === 'wind' || Number(w.windSpeed) >= 20) {
    alerts.push({
      icon: '💨',
      title: '今日风力较大',
      text: '外层请优先选防风面料并拉好拉链，给宝宝戴好护耳帽；避免纯穿毛衣外露导致透风着凉。'
    });
  }

  if (w.condition === 'snow') {
    const isInfant = totalMonths != null && Number(totalMonths) < 12;
    alerts.push({
      icon: '❄️',
      title: '今日雨雪湿冷注意防滑保暖',
      text: isInfant
        ? '尽量减少湿冷室外停留，外出用防风保暖抱被护住头颈和手脚，进室内及时减衣。'
        : '优先防滑保暖鞋与防水外裤，单次户外玩雪控制在 20~30 分钟并注意保暖手套护耳。'
    });
  }

  if (w.condition === 'sunny' && maxT >= 24) {
    alerts.push({
      icon: '🧢',
      title: '晴天紫外线与体感偏暖',
      text: '户外自然光活动请戴好宽檐遮阳帽，避开正午暴晒，及时补充温水或奶液。'
    });
  }

  const ageLabel = babyAgeText ? `${babyAgeText}宝宝` : '宝宝';
  let ageHint = `${ageLabel}活动量大、新陈代谢快，建议比静坐成人少穿半件（或同厚度更透气的面料）。`;
  if (totalMonths != null && !isNaN(Number(totalMonths))) {
    const m = Number(totalMonths);
    if (m < 3) {
      ageHint = `${ageLabel}体温调节中枢仍在发育中，通常建议比静坐成人多穿一层薄纯棉贴身衣，同时切忌捂热出汗。`;
    } else if (m < 12) {
      ageHint = `${ageLabel}处于翻身/学坐爬阶段，建议与静坐成人穿衣厚度基本一致（护好腹部与脚踝，按后颈温热微调）。`;
    }
  }

  return {
    effTemp,
    levelTag: tier.levelTag,
    levelColor: tier.levelColor,
    levelBg: tier.levelBg,
    brief: tier.brief,
    top: tier.top,
    bottom: tier.bottom,
    outerAndGear: tier.outerAndGear,
    indoorSleep: tier.indoorSleep,
    ageHint,
    alerts,
    checkRule: '冷暖判断口诀：摸宝宝“后颈和上背”温热无汗刚刚好；手脚略凉属正常，若后背发黏出汗说明穿多了，需立刻减衣并擦干。'
  };
}

module.exports = {
  generateDressingAdvice
};
