/**
 * 就诊照片 OCR 医疗文本结构化提炼引擎
 * 仅提取「诊断 / 主要症状」与「用药说明 / 医嘱要点」，自动过滤医院抬头、条码、金额、页眉页脚等无关信息
 */

const NOISE_LINE_RE =
  /^(?:门[诊急]病历|处方笺|普通处方|儿科处方|收费|发票|收据|合计|总计|自费|医保|统筹|余额|打印时间|打单|条形码|二维码|就诊卡|病历号|门诊号|住院号|流水号|单据号|处方号|身份证|手机号|联系电话|地址|邮编|传真|温馨提示|本报告仅对|如有疑问|核对|发药|调配|审核|收费员|医师签名|医生签名|复核|第\s*\d+\s*页|共\s*\d+\s*页|性别|年龄|科别|费别|临床科室|体重|身高|体表面积|过敏史|No\.|NO\.|ID[:：]?|\d{8,}|[￥¥]\s*\d|金额[:：]?)/i;

const DIAGNOSIS_LABEL_RE =
  /^(?:初步诊断|临床诊断|门诊诊断|出院诊断|中医诊断|西医诊断|主要诊断|诊断意见|诊断结果|诊断|印象|检查结论|结论|主诉)\s*[:：]?\s*(.*)$/;

const ADVICE_LABEL_RE =
  /^(?:医嘱|处理意见|处理|治疗意见|建议|注意事项|健康指导|复诊提示|嘱)\s*[:：]?\s*(.*)$/;

const RX_START_RE = /^(?:Rp|R[pP]?\.?|处方内容|用药清单|药品名称|西药|中成药|成药)\s*[:：.]?\s*(.*)$/i;

const KNOWN_DIAGNOSIS_RE =
  /(急性上呼吸道感染|上呼吸道感染|急性支气管炎|支气管肺炎|肺炎|毛细支气管炎|急性喉炎|急性扁桃体炎|化脓性扁桃体炎|急性咽炎|急性鼻窦炎|过敏性鼻炎|急性中耳炎|急性肠胃炎|急性胃肠炎|消化不良|轮状病毒感染|诺如病毒|手足口病|疱疹性咽峡炎|幼儿急疹|流行性感冒|甲型流感|乙型流感|支原体感染|细菌感染|病毒感染|发热待查|湿疹|特应性皮炎|荨麻疹|过敏性皮炎|结膜炎|鹅口疮|口腔溃疡|肠系膜淋巴结炎|便秘|腹泻病)/g;

const DRUG_FORM_RE =
  /(混悬液|干混悬剂|混悬滴剂|口服溶液|口服液|糖浆|颗粒|散剂|散|滴剂|片|咀嚼片|分散片|胶囊|喷雾剂|喷雾|鼻喷剂|洗鼻液|生理海盐水|海盐水|软膏|乳膏|凝胶|洗剂|搽剂|溶液|栓剂|栓|滴眼液|滴耳液|滴鼻液|雾化|吸入用|补液盐|布洛芬|美林|对乙酰氨基酚|泰诺林|豉翘|蒙脱石|益生菌|阿莫西林|头孢|阿奇霉素|奥司他韦|西替利嗪|氯雷他定|孟鲁司特|易坦静|氨溴索|肺力咳|开喉剑|炉甘石|莫匹罗星|地奈德|丁酸氢化可的松)/;

const USAGE_RE =
  /(每次|一次|每日|一日|每\d+小时|q\d+h|tid|bid|qid|qd|qn|prn|po|口服|外涂|外用|雾化|滴鼻|喷鼻|冲服|温水|饭前|饭后|睡前|连用|疗程|\d+(?:\.\d+)?\s*(?:ml|mL|毫升|mg|g|克|袋|包|粒|片|滴|喷|支|揿|次))/i;

const CARE_ADVICE_RE =
  /(多[喝饮]温?水|清淡饮食|物理降温|海盐水洗鼻|注意观察|如持续高热|及时复诊|随诊|复查|退热|避光|忌口|停药|隔离|通风|少食多餐|防脱水)/;

const FOLLOWUP_RE = /(\d+\s*[天日周]后\s*(?:复诊|复查|随诊)|复诊日期\s*[:：]?\s*\d{4}[-/年]\d{1,2}[-/月]\d{1,2})/;

function normalizeLine(line) {
  return String(line || '')
    .replace(/\u3000/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function translateRxShorthand(text) {
  return String(text || '')
    .replace(/\bqid\b/gi, '每日4次')
    .replace(/\btid\b/gi, '每日3次')
    .replace(/\bbid\b/gi, '每日2次')
    .replace(/\bqd\b/gi, '每日1次')
    .replace(/\bqn\b/gi, '每晚1次')
    .replace(/\bprn\b/gi, '必要时')
    .replace(/\bpo\b/gi, '口服')
    .replace(/\bih\b/gi, '雾化吸入')
    .replace(/\bq(\d+)h\b/gi, '每$1小时1次')
    .replace(/\bSig\.?\s*[:：]?/gi, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

function cleanDrugName(raw) {
  return String(raw || '')
    .replace(/^\d+[\.、\)）]\s*/, '')
    .replace(/^(?:Rp|R\.?)\s*[:：]?\s*/i, '')
    .replace(/\s*[x×\*]\s*\d+\s*(?:盒|瓶|支|袋|板).*$/i, '')
    .replace(/[￥¥]\s*\d+(?:\.\d+)?/g, '')
    .trim();
}

function isPureNoise(line) {
  if (!line || line.length <= 1) return true;
  if (/^[\d\s\-/.:：¥￥*#]+$/.test(line)) return true;
  if (NOISE_LINE_RE.test(line)) return true;
  if (/医院$|卫生服务中心$|妇幼保健院$|门诊部$/.test(line) && line.length <= 24) return true;
  if (/^\d+(?:\.\d+)?\s*元$/.test(line)) return true;
  return false;
}

/**
 * 从 OCR 文本或行数组中提炼结构化的诊断与用药说明
 */
function extractMedicalInfo(input) {
  const rawLines = Array.isArray(input)
    ? input.map(normalizeLine).filter(Boolean)
    : String(input || '')
        .split(/\r?\n/)
        .map(normalizeLine)
        .filter(Boolean);

  let hospitalHint = '';
  let departmentHint = '';
  const diagnoses = [];
  const medications = []; // { name, usage }
  const advices = [];

  const pushUnique = (arr, val) => {
    const clean = String(val || '').trim();
    if (!clean) return;
    if (!arr.some((x) => x === clean || x.includes(clean))) {
      arr.push(clean);
    }
  };

  // 先尝试提取医院与科室提示（不进入医嘱正文）
  rawLines.forEach((line) => {
    if (!hospitalHint) {
      const hm = line.match(/([\u4e00-\u9fa5]{2,20}(?:儿童医院|妇幼保健院|人民医院|中心医院|中医院|医院|卫生服务中心|门诊部))/);
      if (hm) hospitalHint = hm[1];
    }
    if (!departmentHint) {
      const dm = line.match(/(儿内科|儿保科|小儿内科|皮肤科|耳鼻喉科|眼科|口腔科|急诊科|急诊|儿科)/);
      if (dm) {
        departmentHint = dm[1] === '小儿内科' || dm[1] === '儿科' ? '儿内科' : dm[1] === '急诊科' ? '急诊' : dm[1];
      }
    }
  });

  let inRxSection = false;
  let currentDrug = null;

  const flushDrug = () => {
    if (!currentDrug) return;
    const name = cleanDrugName(currentDrug.name);
    const usage = translateRxShorthand(currentDrug.usage || '');
    if (name && name.length >= 2) {
      const existing = medications.find((m) => m.name === name);
      if (existing) {
        if (usage && !existing.usage.includes(usage)) {
          existing.usage = existing.usage ? `${existing.usage}，${usage}` : usage;
        }
      } else {
        medications.push({ name, usage });
      }
    }
    currentDrug = null;
  };

  for (let i = 0; i < rawLines.length; i++) {
    const line = rawLines[i];

    // 1. 显式诊断标签
    const diagMatch = line.match(DIAGNOSIS_LABEL_RE);
    if (diagMatch) {
      flushDrug();
      inRxSection = false;
      let val = (diagMatch[1] || '').trim();
      if (!val && i + 1 < rawLines.length && !isPureNoise(rawLines[i + 1])) {
        val = rawLines[i + 1];
        i += 1;
      }
      val = val.replace(/^(?:[:：\s]+)|[；;。]+$/g, '').trim();
      if (val && val.length >= 2 && !/^(无|暂无|待查)$/.test(val)) {
        pushUnique(diagnoses, val);
      }
      continue;
    }

    // 2. 处方/用药区起始标记
    const rxMatch = line.match(RX_START_RE);
    if (rxMatch) {
      flushDrug();
      inRxSection = true;
      const tail = (rxMatch[1] || '').trim();
      if (tail && !isPureNoise(tail) && DRUG_FORM_RE.test(tail)) {
        currentDrug = { name: tail, usage: '' };
      }
      continue;
    }

    // 3. 医嘱/注意事项标签
    const advMatch = line.match(ADVICE_LABEL_RE);
    if (advMatch) {
      flushDrug();
      inRxSection = false;
      let val = (advMatch[1] || '').trim();
      if (!val && i + 1 < rawLines.length && !isPureNoise(rawLines[i + 1])) {
        val = rawLines[i + 1];
        i += 1;
      }
      if (val && val.length >= 2) {
        pushUnique(advices, translateRxShorthand(val));
      }
      continue;
    }

    if (isPureNoise(line)) {
      continue;
    }

    // 4. 常见儿科诊断关键词兜底识别（排除明确在药品名中的情况）
    if (!inRxSection && !DRUG_FORM_RE.test(line)) {
      const knownHits = line.match(KNOWN_DIAGNOSIS_RE);
      if (knownHits && knownHits.length > 0) {
        knownHits.forEach((hit) => pushUnique(diagnoses, hit));
      }
    }

    // 5. 药品与用法用量配对识别
    const looksLikeDrug = DRUG_FORM_RE.test(line) && !/^(?:用法|用量|每次|一次|每日|一日|Sig)/i.test(line);
    const looksLikeUsage = USAGE_RE.test(line);

    if (looksLikeDrug) {
      flushDrug();
      inRxSection = true;
      // 检查是否同一行里既包含药名又包含用法（如 "布洛芬混悬液 每次4ml 口服"）
      const inlineSplit = line.match(/^(.+?)\s+((?:用法|用量|Sig\.?|每次|一次|每日|一日|每\d+小时|口服|外涂|雾化|必要时|tid|bid|qd|prn|po).*)$/i);
      if (inlineSplit && DRUG_FORM_RE.test(inlineSplit[1])) {
        currentDrug = {
          name: inlineSplit[1].trim(),
          usage: inlineSplit[2].replace(/^(?:用法用量|用法|用量)\s*[:：]?\s*/, '').trim()
        };
      } else {
        currentDrug = { name: line, usage: '' };
      }
      continue;
    }

    if (looksLikeUsage) {
      const cleanUsage = line.replace(/^(?:用法用量|用法|用量|Sig\.?)\s*[:：]?\s*/i, '').trim();
      if (currentDrug) {
        currentDrug.usage = currentDrug.usage ? `${currentDrug.usage}，${cleanUsage}` : cleanUsage;
      } else {
        pushUnique(advices, translateRxShorthand(cleanUsage));
      }
      continue;
    }

    // 6. 护理医嘱与复诊提示
    if (CARE_ADVICE_RE.test(line) || FOLLOWUP_RE.test(line)) {
      flushDrug();
      pushUnique(advices, translateRxShorthand(line));
      continue;
    }
  }

  flushDrug();

  const diagnosisText = diagnoses.slice(0, 4).join('；');

  const noteSections = [];
  if (medications.length > 0) {
    noteSections.push('【用药说明】');
    medications.slice(0, 8).forEach((m, idx) => {
      noteSections.push(m.usage ? `${idx + 1}. ${m.name}：${m.usage}` : `${idx + 1}. ${m.name}`);
    });
  }
  if (advices.length > 0) {
    noteSections.push('【医嘱要点】');
    advices.slice(0, 5).forEach((a) => {
      noteSections.push(`• ${a}`);
    });
  }

  const medicationSummaryText = noteSections.join('\n');
  const hasUsefulInfo = Boolean(diagnosisText || medicationSummaryText);

  return {
    hasUsefulInfo,
    hospitalHint,
    departmentHint,
    diagnoses,
    medications,
    advices,
    diagnosisText,
    medicationSummaryText
  };
}

module.exports = {
  extractMedicalInfo,
  translateRxShorthand
};
