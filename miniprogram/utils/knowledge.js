/**
 * 家庭随身三合一知识库：
 * 1. 母婴知识库：常见问题 Q&A + 一步步实操建议
 * 2. 早教知识库：每日早教互动引导（今天玩什么、怎么玩、家长怎么说）
 * 3. 英语启蒙知识库：每日英语 3 步微互动引导（儿歌律动 + 生活口语 + 亲子游戏）
 */

const MATERNAL_QA_TOPICS = ['全部', '发烧生病', '饮食营养', '睡眠排便', '护理急救'];

const MATERNAL_QUICK_QUESTIONS = [
  '发烧38.5℃',
  '几天没拉便便',
  '挑食不吃饭',
  'D3漏吃',
  '半夜哭醒',
  '卡喉急救'
];

const MATERNAL_QA = [
  {
    id: 'qa_1',
    topic: '发烧生病',
    ageRange: '1岁以上',
    question: '宝宝发烧到 38.5℃ 必须马上吃退烧药吗？布洛芬和泰诺林能交替吃吗？',
    quickAnswer: '不唯体温数字论，看精神状态：≥38.5℃ 且明显难受可吃药；单用一种退烧药即可，不建议自行交替混吃。',
    steps: [
      '先看精神：如果烧到 38.5℃ 但还能玩能喝水，可先减少衣物、空调保持 24~26℃、多喝温水观察；若烦躁、哭闹、昏昏沉沉则按体重给退烧药。',
      '选一种常用单一成分药：布洛芬（美林，间隔≥6小时）或对乙酰氨基酚（泰诺林，间隔≥4~6小时），24小时内均不超过4次。',
      '在工作台首页“记体温”记下体温与服药时间，系统会自动帮全家人倒计时。'
    ],
    avoid: [
      '不要用酒精擦身、冰敷或盖厚被捂汗。',
      '不要把退烧药和含同类成分的小儿复方感冒药叠加吃，谨防药物过量。'
    ],
    redFlag: '持续高热超过 3 天、退烧后仍精神萎靡或嗜睡、呼吸急促、抽搐、超过 6~8 小时无尿，请立即就医。',
    keywords: '发烧 38.5 退烧药 布洛芬 美林 泰诺林 对乙酰氨基酚 交替 捂汗'
  },
  {
    id: 'qa_2',
    topic: '发烧生病',
    ageRange: '1~6岁',
    question: '宝宝突然拉稀水便/腹泻，家里第一步该做什么？能吃止泻药吗？',
    quickAnswer: '第一步不是止泻，而是防脱水：每次拉完及时补充口服补液盐 III，千万别自行吃成人或强力止泻药。',
    steps: [
      '药店买“口服补液盐 III（ORS）”，严格按说明书比例用温水冲兑，少量多次像喝水一样喂给宝宝。',
      '不用禁食或只喝白粥：继续吃平时耐受的软烂主食、瘦肉末、苹果泥，暂停高糖果汁、冷饮和油腻食物。',
      '每次拉完用温水冲洗屁股并用柔软棉柔巾轻轻蘸干，涂厚厚的护臀膏预防红屁股。'
    ],
    avoid: [
      '不要用果汁、运动饮料或浓糖水替代补液盐，高渗糖水反而加重腹泻。',
      '不要自己喂蒙脱石散以外的强力止泻药或消炎药。'
    ],
    redFlag: '大便带血丝/粘液脓血、蛋花汤样伴频繁呕吐喝不进水、眼窝凹陷、哭无眼泪或 6 小时无尿，立即就医。',
    keywords: '腹泻 拉肚子 稀水便 脱水 补液盐 红屁股 止泻药'
  },
  {
    id: 'qa_3',
    topic: '发烧生病',
    ageRange: '1~6岁',
    question: '宝宝咳嗽流鼻涕，要不要喂感冒药或止咳糖浆？',
    quickAnswer: '不建议给 4 岁以下幼儿自行吃复方感冒药或镇咳药；鼻塞可用海盐水喷鼻，咳嗽重点是湿化气道和排痰。',
    steps: [
      '鼻塞流涕：用生理性海盐水喷鼻器软化鼻涕后，用吸鼻器或纸巾轻轻清理，睡觉时可稍微垫高上半身床垫（不要直接给小娃垫高枕头）。',
      '喉咙有痰或干咳：室内开加湿器保持湿度 50%~60%，1 岁以上宝宝睡前可喝半勺纯蜂蜜温水舒缓咽喉（1岁以下禁用蜂蜜）。',
      '带宝宝去浴室放几分钟热水，吸一吸温热蒸汽也能明显缓解夜咳。'
    ],
    avoid: [
      '不要一咳嗽就吃强效止咳药，咳嗽是保护性反射，强行止咳反而让痰液堵在气管里。'
    ],
    redFlag: '出现像小狗叫一样的“空空”犬吠样咳嗽、呼吸时锁骨/肋骨明显凹陷、喘息带哨音或嘴唇发紫，立即急诊！',
    keywords: '咳嗽 流鼻涕 鼻塞 感冒药 止咳 海盐水 蜂蜜 喘息'
  },
  {
    id: 'qa_4',
    topic: '饮食营养',
    ageRange: '1~3岁',
    question: '宝宝 1 岁后不爱吃饭、只爱喝奶或挑食怎么办？',
    quickAnswer: '把奶量降到每天 300~500ml，两餐之间停掉零食，用“家长管菜色、宝宝管吃多少”的无压力餐桌法。',
    steps: [
      '核对奶量与零食：很多“不爱吃饭”是因为奶喝太多（超过600ml）或饭前吃饼干水果占了肚子。',
      '让宝宝自己抓手指食物或拿小勺参与进食，就算吃得满脸都是也别立刻擦嘴或批评。',
      '某种菜不吃时，过几天换个切法或做法再端上桌（通常需露面 8~15 次才肯尝试）。'
    ],
    avoid: [
      '不要追着喂、哄着喂，也不要打开动画片/手机让宝宝边看边张嘴。',
      '不要因为正餐没吃饱，半小时后马上塞蛋糕或零食兜底。'
    ],
    redFlag: '如果身高体重曲线连续下滑跨越两条主百分位线，或伴随面色苍白乏力，需就医检查是否缺铁或消化吸收问题。',
    keywords: '挑食 不吃饭 厌食 奶量 喝奶 追喂 零食'
  },
  {
    id: 'qa_5',
    topic: '饮食营养',
    ageRange: '1~6岁',
    question: '维生素 D3 和 AD 到底吃哪个？漏吃一天需要补吃两粒吗？',
    quickAnswer: '1 岁后常规推荐继续每天补 400IU 维生素 D3；如饮食中胡萝卜/蛋黄/动物肝脏很少可间断搭配 AD；漏吃不用补双倍。',
    steps: [
      '固定每天早餐后同一时间喂服，喂完直接在工作台首页「今日补剂打卡」点一下，避免家人重复喂。',
      '如果家里既有 AD 又有 D3，可按单日 D3、双日 AD 或遵当地儿保医生建议搭配，总维D控制在每天 400~800IU 之间。',
      '偶尔漏吃 1 天完全没关系，第二天照常吃 1 粒即可。'
    ],
    avoid: [
      '不要同一天既吃 1 粒 AD 又吃 1 粒 D3，长期叠加可能造成维生素 D 或 A 过量。',
      '漏吃后第二天不要一次性喂两粒。'
    ],
    redFlag: '',
    keywords: 'D3 维生素D3 AD 漏吃 补剂 打卡 过量 缺钙'
  },
  {
    id: 'qa_6',
    topic: '饮食营养',
    ageRange: '1~3岁',
    question: '宝宝吃新食物（如芒果/鸡蛋）嘴角发红，是过敏了吗？怎么排查？',
    quickAnswer: '只有嘴周接触处轻微泛红且半小时消退，多是汁液刺激而非真过敏；若起风团荨麻疹或呕吐腹泻则属于过敏。',
    steps: [
      '立刻用温水洗净嘴周皮肤，涂抹厚实无香精的婴儿保湿霜，观察 1~2 小时红斑是否消退。',
      '在工作台“记饮食”勾选「新食材」并写明反应，先暂停该食物几天；下次吃芒果、猕猴桃等切成小块直接喂进口中不沾嘴唇。',
      '每次只试 1 种新食材，安排在白天上午，方便观察。'
    ],
    avoid: [
      '不要一看到嘴边有点红就永久拉黑几十种有营养的食物。'
    ],
    redFlag: '进食后短时间内出现眼皮/嘴唇肿胀、全身大片风团、剧烈呕吐、声音嘶哑或呼吸急促，属于急性过敏，立即送急诊！',
    keywords: '过敏 嘴角发红 湿疹 荨麻疹 新食材 芒果 鸡蛋 海鲜'
  },
  {
    id: 'qa_7',
    topic: '睡眠排便',
    ageRange: '1~6岁',
    question: '宝宝 2~3 天没拉大便、拉羊屎蛋，算便秘吗？能用开塞露吗？',
    quickAnswer: '重点看性状不看天数：拉软便就不算便秘；如果干硬费力、像羊屎蛋才算便秘。开塞露只能偶尔应急，调理靠喝水+高纤维+蹲便习惯。',
    steps: [
      '饮食加纤维：每天吃西梅（或西梅泥）、火龙果、梨、西兰花、豌豆、燕麦，同时保证白天分多次喝够温水。',
      '每天固定早饭或晚饭后引导坐小马桶 5 分钟（双脚踩实小凳子更好发力）。',
      '连续几天排便困难哭闹时，可在医生指导下短期使用乳果糖软化大便。'
    ],
    avoid: [
      '不要稍微两天没拉就频繁插开塞露，容易让宝宝产生排便依赖或恐惧。',
      '未成熟发涩的香蕉反而加重便秘，火龙果和西梅更有效。'
    ],
    redFlag: '大便表面反复大量鲜血、宝宝拒食腹胀剧烈哭闹、或出生起就长期顽固便秘，需排查肛裂或肠道问题。',
    keywords: '几天没拉 便便 便秘 大便 羊屎蛋 开塞露 乳果糖 西梅'
  },
  {
    id: 'qa_8',
    topic: '睡眠排便',
    ageRange: '1~3岁',
    question: '1~2 岁晚上睡得晚、半夜频繁哭醒要抱怎么调整？',
    quickAnswer: '排查是否该“两觉并一觉”或午睡过晚，同时建立固定 20 分钟睡前仪式，夜醒轻哼先等 1 分钟再安抚。',
    steps: [
      '检查白天作息：下午 4 点半以后不要再睡小觉，14~18 个月若上午睡完下午不肯睡，可逐步合并为中午 12:30~14:30 的一次午睡。',
      '固定每晚睡前流程：洗澡 → 穿睡袋 → 关大灯开小夜灯 → 读 2 本安静绘本 → 抱抱说晚安放床。',
      '半夜若出现闭眼哭喊（可能是夜惊），先轻拍安抚别急着摇晃或开亮灯喂奶。'
    ],
    avoid: [
      '不要以为“晚上熬到 11 点累极了就能睡整觉”，过度疲劳反而更容易频繁夜醒。',
      '睡前 1 小时不要看手机动画或玩追逐打闹游戏。'
    ],
    redFlag: '',
    keywords: '半夜哭醒 夜醒 夜惊 睡得晚 哄睡 并觉 午睡 睡前仪式'
  },
  {
    id: 'qa_9',
    topic: '睡眠排便',
    ageRange: '1.5~3.5岁',
    question: '什么时候给宝宝戒尿不湿（如厕训练）最合适？怎么开始？',
    quickAnswer: '通常在 18~30 个月看信号启动，而不是卡死年龄：纸尿裤能干爽 2 小时、会表达尿意、稳坐小马桶即可在暖和季节开始。',
    steps: [
      '准备阶段：带宝宝一起挑一个小马桶放在卫生间，绘本共读《小马桶》建立好感。',
      '白天训练：穿纯棉小内裤（让宝宝感受湿了不舒服），刚醒、喝水半小时后和饭后引导坐 3~5 分钟；尿裤子了平静换掉绝不责骂。',
      '先白天稳固 2~3 个月、早晨纸尿裤也常是干的，再逐步撤掉夜间尿不湿。'
    ],
    avoid: [
      '不要刚生病、刚搬家或刚入园时强行戒尿不湿，也不要频繁“嘘嘘把尿”。'
    ],
    redFlag: '',
    keywords: '戒尿不湿 如厕训练 小马桶 把尿 尿裤子 纸尿裤'
  },
  {
    id: 'qa_10',
    topic: '护理急救',
    ageRange: '1~6岁',
    question: '宝宝抗拒刷牙、死活不张嘴怎么办？含氟牙膏吞下去安全吗？',
    quickAnswer: '米粒大小（3岁内）/豌豆大小（3~6岁）的含氟牙膏即使吞咽也在安全范围内；用“游戏+躺刷法”让家长看得清、刷得净。',
    steps: [
      '换个姿势：让宝宝头枕在家长双腿之间躺着刷，视野最清楚；大人一边刷一边编“捉牙齿小怪兽”故事或唱刷牙歌。',
      '双牙刷法：给宝宝手里拿一支软毛牙刷自己咬着玩，家长拿另一支快速把上下牙内外侧和咬合面刷干净。',
      '每半年去口腔科涂氟一次，预防蛀牙。'
    ],
    avoid: [
      '不要因怕吞咽而换成无氟牙膏，防龋效果会大打折扣。',
      '6 岁前不要完全放手让宝宝自己刷完就结束。'
    ],
    redFlag: '发现牙齿表面有白垩色脱矿斑或黑洞，尽早挂儿童口腔科处理。',
    keywords: '刷牙 含氟牙膏 蛀牙 龋齿 涂氟 不张嘴'
  },
  {
    id: 'qa_11',
    topic: '护理急救',
    ageRange: '1岁以上',
    question: '宝宝吃东西卡喉咙、喘不上气怎么立刻急救？（海姆立克）',
    quickAnswer: '如果宝宝还能用力咳嗽，鼓励他继续咳、别拍背；如果不能发声、面色发紫，立即用站/跪姿腹部冲击法（海姆立克急救法）！',
    steps: [
      '1 岁以上操作：立刻站在或跪在孩子身后，双臂环抱孩子腰部，让孩子身体微微前倾。',
      '一手握成空心拳，把拇指侧（拳眼）顶在孩子肚脐上方两横指处；另一手紧紧包住这只拳头。',
      '快速、有力地向内、向上连续冲击腹部，直到卡住的食物吐出或孩子能呼吸哭出声。'
    ],
    avoid: [
      '不要盲目用手指伸进喉咙去抠，容易把异物捅进气管更深处。',
      '不要在孩子还能有效咳嗽时猛拍后背或喂水吞咽。'
    ],
    redFlag: '若孩子失去意识倒地，立刻拨打 120 并立即开始心肺复苏（CPR）！',
    keywords: '卡喉 急救 海姆立克 异物 呛噎 窒息'
  },
  {
    id: 'qa_12',
    topic: '护理急救',
    ageRange: '1~6岁',
    question: '宝宝摔到头起大包，或不小心被热水烫伤，第一步怎么做？',
    quickAnswer: '摔头先冷静观察 48 小时精神状态（冷敷消肿不揉）；烫伤立刻用流动冷水冲 15~20 分钟（冲脱泡盖送）。',
    steps: [
      '摔头起包：立刻用毛巾包冰袋冷敷 15 分钟消肿止痛；接下来 48 小时密切观察精神、胃口和走路是否和平时一样。',
      '烫伤五步：① 流动自来水冷水冲洗 15~20 分钟降温；② 在水里小心脱掉衣物（粘住就剪开）；③ 冷水泡 15 分钟；④ 干净纱布轻轻盖住；⑤ 面积大或起大水泡送医院。'
    ],
    avoid: [
      '摔头起包千万不要用手去大力揉搓，会越揉出血肿越大！',
      '烫伤绝对不要抹牙膏、酱油、香油、面粉或紫药水！'
    ],
    redFlag: '摔头后出现喷射性呕吐、嗜睡叫不醒、眼神呆滞、两侧瞳孔大小不一或耳鼻流血水，立即送急诊！',
    keywords: '摔头 撞头 起包 烫伤 烧伤 冷敷 冲脱泡盖送'
  }
];

const EARLY_ED_SCENES = ['全部', '客厅玩', '绘本共读', '生活自理', '户外公园', '睡前安抚'];

const EARLY_ED_GUIDES = [
  {
    id: 'ee_1',
    ageGroup: '1~2岁',
    minMonth: 12,
    maxMonth: 24,
    scene: '客厅玩',
    domain: '精细动作',
    durationMin: 10,
    title: '纸杯叠高高 & 一键推倒',
    props: '一次性纸杯 6 个（或软积木）',
    steps: [
      '家长先示范把 2 个纸杯叠在一起，说“高高！”，让宝宝伸手去搭第 3 个。',
      '叠起来后一起倒数“3、2、1，哗啦！”让宝宝推倒感受因果乐趣。',
      '换着玩把小玩具藏在其中一个纸杯底下，让宝宝翻开找出来。'
    ],
    parentScript: '“我们把杯子叠高高呀，1、2、3！哇，倒下来啦！”',
    goal: '锻炼手眼协调、双指精细控制与初步空间感',
    keywords: '纸杯 叠高高 精细动作 藏猫猫'
  },
  {
    id: 'ee_2',
    ageGroup: '1~2岁',
    minMonth: 12,
    maxMonth: 24,
    scene: '绘本共读',
    domain: '语言表达',
    durationMin: 10,
    title: '指认绘本小动物 + 学叫声',
    props: '任意带动物图片的硬纸板绘本',
    steps: [
      '翻开有常见动物的一页，用手指着画面问宝宝“小狗在哪里呀？”。',
      '等宝宝用手一指或发出声音，立刻夸张夸奖并一起学“汪汪汪！”。',
      '如果宝宝说“狗”，家长帮他拉长成完整短句：“对，黄色的小狗在摇尾巴！”。'
    ],
    parentScript: '“看，这是小鸭子！小鸭子怎么叫？嘎嘎嘎～你来指一指鸭子！”',
    goal: '激发指物沟通意愿，积累拟声词和名词',
    keywords: '绘本 动物 叫声 说话 语言'
  },
  {
    id: 'ee_3',
    ageGroup: '1~2岁',
    minMonth: 12,
    maxMonth: 24,
    scene: '户外公园',
    domain: '大运动',
    durationMin: 15,
    title: '小斜坡上下走 & 追滚彩球',
    props: '公园缓坡草地、轻软皮球 1 个',
    steps: [
      '牵着宝宝一只手（或放手在旁保护）走过草地小缓坡，感受重心变化。',
      '家长把球轻轻滚出 2 米远，鼓励宝宝迈步走过去捡回来。',
      '鼓励宝宝试着用脚去踢静止的大皮球。'
    ],
    parentScript: '“球滚跑啦！我们一起去把红球追回来，踢一脚试试看！”',
    goal: '提升下肢核心力量、独走平衡感与方向控制',
    keywords: '斜坡 踢球 走路 大运动 户外'
  },
  {
    id: 'ee_4',
    ageGroup: '1~2岁',
    minMonth: 12,
    maxMonth: 24,
    scene: '客厅玩',
    domain: '认知思维',
    durationMin: 10,
    title: '大小瓶盖配对盖盖子',
    props: '大、中、小 3 个干净塑料瓶或保鲜盒',
    steps: [
      '把 3 个盖子拧开打乱放在地垫上。',
      '拿着小盖子试着往大瓶子上放，故意做“哎呀太大/太小盖不上”的表情。',
      '让宝宝自己摸索配对并试着往下按或拧转。'
    ],
    parentScript: '“哎呀，这个盖子太大啦戴不上去，找找哪个是它的帽子呀？”',
    goal: '建立大小配对概念，训练手腕旋转灵活性',
    keywords: '瓶盖 配对 大小 认知'
  },
  {
    id: 'ee_5',
    ageGroup: '1~2岁',
    minMonth: 12,
    maxMonth: 24,
    scene: '生活自理',
    domain: '社交自理',
    durationMin: 10,
    title: '唱着歌一起收玩具回家',
    props: '玩具收纳筐 1 个、散落的积木 5~8 块',
    steps: [
      '玩完游戏后拿过收纳筐，说“玩具累了要回家睡觉啦”。',
      '家长拿一块放进筐里做示范，另一块递给宝宝手里。',
      '每放进去一块就击掌一次并夸张表扬：“谢谢宝宝帮积木找到家！”。'
    ],
    parentScript: '“收玩具咯，小积木回家睡觉啦！宝宝拿这一块送它进去，耶！”',
    goal: '培养早期秩序感、合作意识与听懂指令能力',
    keywords: '收玩具 自理 秩序感 合作'
  },
  {
    id: 'ee_6',
    ageGroup: '2~3岁',
    minMonth: 24,
    maxMonth: 36,
    scene: '客厅玩',
    domain: '精细动作',
    durationMin: 15,
    title: '彩纸撕贴大太阳 / 彩虹画',
    props: '彩色折纸、白纸、儿童安全固体胶',
    steps: [
      '先让宝宝用两只手拇指和食指把彩纸撕成一片片小碎纸（锻炼指尖力）。',
      '家长在白纸上画个大圆圈并涂上固体胶。',
      '让宝宝把撕好的彩色纸片按到圆圈里，拼成一幅“太阳或花朵画”。'
    ],
    parentScript: '“我们先把红纸撕成小雪花，再一块一块贴到太阳公公身上吧！”',
    goal: '强化双手协调与手指捏力，为以后拿笔剪纸做准备',
    keywords: '撕纸 贴画 手工 精细动作'
  },
  {
    id: 'ee_7',
    ageGroup: '2~3岁',
    minMonth: 24,
    maxMonth: 36,
    scene: '客厅玩',
    domain: '认知思维',
    durationMin: 15,
    title: '红黄蓝分类 & 点数 1-3',
    props: '红黄蓝三色积木或海洋球、3 个小碗',
    steps: [
      '每个碗里先放 1 个对应颜色的积木做标记。',
      '让宝宝把混在一起的积木按颜色送回各自的碗里。',
      '放完后指着其中一碗，带着宝宝用食指点着数：“1、2、3，一共有 3 块！”。'
    ],
    parentScript: '“红积木找红房子，蓝积木找蓝房子，我们来数数里面有几个宝宝？”',
    goal: '掌握基础颜色分类与手口一致点数能力',
    keywords: '颜色 分类 数数 1-3 积木'
  },
  {
    id: 'ee_8',
    ageGroup: '2~3岁',
    minMonth: 24,
    maxMonth: 36,
    scene: '户外公园',
    domain: '大运动',
    durationMin: 15,
    title: '双脚并拢跳方格 & 抓泡泡',
    props: '地砖方格（或纸胶带贴格子）、泡泡水',
    steps: [
      '指着地上的方格线，和宝宝拉着手一起双脚同时离地往前跳一格。',
      '吹出一串泡泡，让宝宝跳起来拍破或者用两只手指去“捏泡泡”。',
      '最后试试沿着马路牙子或一条直线走“独木桥”。'
    ],
    parentScript: '“预备——像小青蛙一样双脚蹦！哇，好高！去拍破那个大泡泡！”',
    goal: '练习双脚起跳落地协调性与视觉追踪能力',
    keywords: '跳格子 泡泡 青蛙跳 平衡木'
  },
  {
    id: 'ee_9',
    ageGroup: '2~3岁',
    minMonth: 24,
    maxMonth: 36,
    scene: '绘本共读',
    domain: '语言表达',
    durationMin: 15,
    title: '看图讲“谁在干什么”小故事',
    props: '生活故事绘本 1 本',
    steps: [
      '翻开画面丰富的一页，不要急着念字，先问宝宝“你看小熊在干嘛呀？”。',
      '鼓励宝宝说出主谓宾短句（如“小熊在吃苹果”）。',
      '接着追问一句开放问题：“猜猜小熊等一下要去哪里玩？”。'
    ],
    parentScript: '“咦，你看小熊手里拿着什么？它在干嘛呀？如果是你会怎么选？”',
    goal: '从单词蹦跳过渡到完整句子表达与想象力发展',
    keywords: '讲故事 完整句子 绘本 想象力'
  },
  {
    id: 'ee_10',
    ageGroup: '2~3岁',
    minMonth: 24,
    maxMonth: 36,
    scene: '睡前安抚',
    domain: '社交自理',
    durationMin: 10,
    title: '给小熊玩偶看病 & 盖被子哄睡',
    props: '毛绒玩偶 1 个、小手帕/小被子',
    steps: [
      '让宝宝当“小医生”或“小家长”，给生病/困了的小熊听心跳、盖被子。',
      '家长假装问：“小熊打针有点害怕怎么办呀？”，引导宝宝拍拍它安慰情绪。',
      '说完晚安后，把玩偶放到枕边，顺势过渡到宝宝自己躺下睡觉。'
    ],
    parentScript: '“小熊有点困啦，我们帮它盖好小被子，轻轻拍拍说‘别怕，晚安’。”',
    goal: '发展同理心、情绪安抚能力与睡前平静过渡',
    keywords: '过家家 睡前 哄睡 同理心 安抚'
  },
  {
    id: 'ee_11',
    ageGroup: '3~6岁',
    minMonth: 36,
    maxMonth: 72,
    scene: '客厅玩',
    domain: '认知思维',
    durationMin: 15,
    title: '规律排排队（ABAB / AABB）',
    props: '两种颜色的乐高/积木或扑克牌',
    steps: [
      '先在桌上摆出“红—蓝—红—蓝—？”，问宝宝下一个该放什么颜色。',
      '宝宝答对后，升级难度成“红—红—蓝—红—红—？”。',
      '最后角色互换，让宝宝出题摆一排来“考考爸爸妈妈”。'
    ],
    parentScript: '“这是密码火车哦：红、蓝、红、蓝……下一个车厢该接谁呀？你来当小老师出题考我！”',
    goal: '培养早期数学模式推理（Pattern）与逻辑观察力',
    keywords: '规律 排序 逻辑 数学启蒙'
  },
  {
    id: 'ee_12',
    ageGroup: '3~6岁',
    minMonth: 36,
    maxMonth: 72,
    scene: '客厅玩',
    domain: '精细动作',
    durationMin: 15,
    title: '儿童安全剪刀剪直线 & 折纸飞机',
    props: '圆头儿童安全剪刀、A4 彩纸、水彩笔',
    steps: [
      '在纸条上画几条粗直线和波浪线，教宝宝拇指朝上握剪刀沿着线剪。',
      '把剪下的纸条当成“面条”或贴成“小刺猬的刺”。',
      '一起折一架纸飞机，比一比谁飞得更远。'
    ],
    parentScript: '“大拇指朝天握住剪刀，顺着这条小路慢慢往前剪，注意别剪到小手指哦！”',
    goal: '强化手部小肌肉群与双侧协调，为写字打基础',
    keywords: '剪刀 剪纸 折纸 精细动作'
  },
  {
    id: 'ee_13',
    ageGroup: '3~6岁',
    minMonth: 36,
    maxMonth: 72,
    scene: '户外公园',
    domain: '大运动',
    durationMin: 20,
    title: '单脚站立挑战 & 拍球走直线',
    props: '小篮球/皮球 1 个',
    steps: [
      '比一比谁能像小火烈鸟一样单脚站立数到 5（慢慢加到 10 秒）。',
      '原地双手或单手连续拍球 5 下以上，再试着边拍边沿地上直线走。',
      '在树荫下玩“123 木头人”急停定格游戏。'
    ],
    parentScript: '“我们来挑战金鸡独立！1、2、3、4、5！再玩一局 123 木头人谁先动！”',
    goal: '提升身体控制力、反应速度与手眼球感',
    keywords: '单脚站 拍球 木头人 户外'
  },
  {
    id: 'ee_14',
    ageGroup: '3~6岁',
    minMonth: 36,
    maxMonth: 72,
    scene: '生活自理',
    domain: '社交自理',
    durationMin: 15,
    title: '超市小小采购员任务',
    props: '去超市前画的 3 件物品简易图文清单',
    steps: [
      '出门前和宝宝一起在纸上画好今天要买的 3 样东西（如：苹果、酸奶、牙膏）。',
      '到了超市让宝宝拿着清单当领队，自己找到货架并把物品放进推车。',
      '结账时鼓励宝宝自己对收银员阿姨说“谢谢”。'
    ],
    parentScript: '“今天你是家庭小采购员，看看清单上第一样是什么？带妈妈去找到它！”',
    goal: '培养任务感、独立解决问题的能力与礼貌社交',
    keywords: '超市 采购 清单 独立 社交'
  },
  {
    id: 'ee_15',
    ageGroup: '3~6岁',
    minMonth: 36,
    maxMonth: 72,
    scene: '睡前安抚',
    domain: '语言表达',
    durationMin: 10,
    title: '睡前“今天最开心的三件事”小记者',
    props: '关灯躺好后的温馨聊天',
    steps: [
      '家长先分享一件自己今天开心的小事做示范（如“今天吃到很好吃的红烧肉”）。',
      '拿着假装的小话筒采访宝宝：“今天在公园/幼儿园最开心的是什么呀？”。',
      '顺着宝宝的回答多问一句“然后呢？你当时是什么心情？”。'
    ],
    parentScript: '“睡前小记者采访开始啦！今天最让你开心的一件事是什么？讲给妈妈听听！”',
    goal: '锻炼时间顺序回忆、连贯叙事能力与亲子情感联结',
    keywords: '睡前 聊天 叙事 表达 开心'
  }
];

const ENGLISH_SCENES = ['全部', '起床洗漱', '吃饭喝水', '玩耍绘本', '户外散步', '洗澡睡前'];

const ENGLISH_GUIDES = [
  // 5 项：儿歌律动
  {
    id: 'en_song_1',
    sssSongId: 'sss_2_4',
    kind: '儿歌律动',
    mode: '磨耳朵音频',
    scene: '起床洗漱',
    ageRange: '1~4岁',
    durationMin: 5,
    title: '早安穿衣刷牙律动《This Is the Way》',
    resource: '英文儿歌 - This Is the Way',
    lines: [
      { en: 'This is the way we wash our face.', zh: '我们就这样洗洗脸。', action: '双手在脸上画圈做洗脸动作' },
      { en: 'This is the way we brush our teeth.', zh: '我们就这样刷刷牙。', action: '食指左右比划刷牙并配音 shhh' },
      { en: 'So early in the morning!', zh: '在清晨一大早！', action: '伸个大懒腰微笑拥抱' }
    ],
    tip: '不用放视频，手机播音频边洗漱边带宝宝一起做动作，听一周宝宝就会主动跟着比划。',
    targetWords: 'wash face, brush teeth, morning',
    keywords: '儿歌 起床 洗脸 刷牙'
  },
  {
    id: 'en_song_2',
    sssSongId: 'sss_2_3',
    kind: '儿歌律动',
    mode: '磨耳朵音频',
    scene: '玩耍绘本',
    ageRange: '1~4岁',
    durationMin: 5,
    title: '收玩具神曲《Clean Up Song》',
    resource: '英文儿歌 - Clean Up Song',
    lines: [
      { en: 'Time to tidy up, toys away!', zh: '收玩具时间到啦，把玩具放回原位！', action: '拍手打节拍准备收玩具' },
      { en: 'Put your toys back in the box!', zh: '把玩具放回盒子里！', action: '拿起积木夸张地放进收纳箱' }
    ],
    tip: '每天玩完玩具固定播放这首 1 分钟童谣，把英文直接绑定成“收玩具信号”。',
    targetWords: 'clean up, toys away',
    keywords: '收玩具 儿歌 Clean Up'
  },
  {
    id: 'en_song_3',
    sssSongId: 'sss_2_2',
    kind: '儿歌律动',
    mode: '磨耳朵音频',
    scene: '户外散步',
    ageRange: '1~5岁',
    durationMin: 5,
    title: '坐车/推车必唱《Wheels on the Bus》',
    resource: '英文儿歌 - Wheels on the Bus',
    lines: [
      { en: 'The wheels on the bus go round and round.', zh: '巴士的轮子转呀转。', action: '两只手腕互相绕圈转圈' },
      { en: 'The horn on the bus goes beep, beep, beep!', zh: '巴士的喇叭嘀嘀响！', action: '用手指轻轻按按宝宝小鼻子叫 beep' }
    ],
    tip: '坐安全座椅哭闹时神器！一边唱一边按宝宝鼻头说 beep beep，瞬间转移注意力。',
    targetWords: 'bus, round, beep',
    keywords: '巴士 坐车 儿歌 Wheels on the Bus'
  },
  {
    id: 'en_song_4',
    sssSongId: 'sss_1_5',
    kind: '儿歌律动',
    mode: '磨耳朵音频',
    scene: '玩耍绘本',
    ageRange: '1~4岁',
    durationMin: 5,
    title: '指认五官身体游戏《Head Shoulders Knees and Toes》',
    resource: 'Head Shoulders Knees and Toes',
    lines: [
      { en: 'Head, shoulders, knees and toes!', zh: '头、肩膀、膝盖和脚趾！', action: '双手依次拍头、拍肩、拍膝盖、摸脚丫' },
      { en: 'Eyes and ears and mouth and nose!', zh: '眼睛、耳朵、嘴巴和鼻子！', action: '依次指自己或宝宝的小脸五官' }
    ],
    tip: '第一遍慢速指认，第二遍加快节奏笑成一团，身体部位词记得飞快。',
    targetWords: 'head, knees, eyes, nose',
    keywords: '身体部位 五官 儿歌 律动'
  },
  {
    id: 'en_song_5',
    sssSongId: 'sss_1_1',
    kind: '儿歌律动',
    mode: '磨耳朵音频',
    scene: '洗澡睡前',
    ageRange: '1~5岁',
    durationMin: 5,
    title: '睡前安静摇篮曲《Twinkle Twinkle Little Star》',
    resource: 'Twinkle Twinkle Little Star',
    lines: [
      { en: 'Twinkle, twinkle, little star.', zh: '一闪一闪亮晶晶。', action: '双手高举一张一合学星星闪烁' },
      { en: 'Up above the world so high.', zh: '高高挂在夜空上。', action: '闭上眼睛轻轻拍宝宝后背入睡' }
    ],
    tip: '关灯后固定作为睡前背景音乐或家长轻哼，帮孩子大脑建立“听到这首歌就该睡觉”的条件反射。',
    targetWords: 'star, high, sky',
    keywords: '小星星 睡前 摇篮曲 磨耳朵'
  },

  // 5 项：生活口语
  {
    id: 'en_talk_1',
    kind: '生活口语',
    mode: '亲子口语',
    scene: '起床洗漱',
    ageRange: '1~4岁',
    durationMin: 5,
    title: '早起穿衣 & 穿鞋 3 句实操口语',
    resource: '早起穿衣生活场景口语',
    lines: [
      { en: 'Good morning! Time to get dressed.', zh: '早安！该穿衣服啦。', action: '笑着拉开窗帘递上上衣' },
      { en: 'One arm in, two arms in!', zh: '伸进一只胳膊，再伸进一只！', action: '帮宝宝套袖子时配合数数动作' },
      { en: 'Put on your shoes, please.', zh: '请把小鞋子穿上。', action: '拿起小鞋拍拍鞋底' }
    ],
    tip: '说英文时不要马上翻译成中文，直接配合穿衣服动作，宝宝秒懂意思。',
    targetWords: 'good morning, arm, shoes',
    keywords: '起床 穿衣服 穿鞋 口语'
  },
  {
    id: 'en_talk_2',
    kind: '生活口语',
    mode: '亲子口语',
    scene: '吃饭喝水',
    ageRange: '1~5岁',
    durationMin: 5,
    title: '餐桌喝水 & 吃光光 3 句高频口语',
    resource: '餐桌吃饭喝水日常口语',
    lines: [
      { en: 'Have some water, please.', zh: '来，喝点水吧。', action: '双手递出宝宝水杯' },
      { en: 'Yummy! Do you want more?', zh: '真好吃！还要一点吗？', action: '摸摸肚子微笑询问' },
      { en: 'All done! Good job!', zh: '全部吃完啦！真棒！', action: '张开双手晃一晃示意碗空了' }
    ],
    tip: '每顿饭都固定用这 3 句，不出两周宝宝就会自己伸手说 more 或张手说 all done！',
    targetWords: 'water, more, all done',
    keywords: '吃饭 喝水 餐桌 口语'
  },
  {
    id: 'en_talk_3',
    kind: '生活口语',
    mode: '亲子口语',
    scene: '户外散步',
    ageRange: '1~5岁',
    durationMin: 10,
    title: '散步指物认动物/交通工具 3 句',
    resource: '下楼散步看世界口语',
    lines: [
      { en: 'Look! What is that? A big dog!', zh: '看！那是什么？一只大狗狗！', action: '顺着宝宝手指的方向指过去' },
      { en: 'Here comes a red car! Vroom!', zh: '开过来一辆红汽车！呜——', action: '模仿汽车发动的声音' },
      { en: 'Bye-bye, little bird!', zh: '拜拜，小鸟！', action: '和小动物/汽车挥挥手' }
    ],
    tip: '在小区里看到真狗、真车、真树叶时顺嘴说出英文，记忆效果胜过 100 张单词卡。',
    targetWords: 'look, dog, car, bird',
    keywords: '户外 散步 小狗 汽车 口语'
  },
  {
    id: 'en_talk_4',
    kind: '生活口语',
    mode: '亲子口语',
    scene: '洗澡睡前',
    ageRange: '1~4岁',
    durationMin: 5,
    title: '洗澡玩水 & 擦干睡觉 3 句',
    resource: '晚间洗澡与睡前口语',
    lines: [
      { en: 'Time for a bath! Splash, splash!', zh: '洗澡时间到！哗啦哗啦！', action: '用手轻轻拍打浴盆水花' },
      { en: 'Wash your tummy and toes.', zh: '洗洗小肚皮和小脚丫。', action: '打上泡泡轻柔搓洗肚子和脚趾' },
      { en: 'Turn off the light. Good night!', zh: '关灯啦，晚安好梦！', action: '抱着宝宝按灭开关挥手告别灯光' }
    ],
    tip: '拟声词 splash（溅水花）和关灯动作 turn off 是幼儿最容易理解模仿的表达。',
    targetWords: 'bath, splash, good night',
    keywords: '洗澡 睡前 关灯 晚安 口语'
  },
  {
    id: 'en_talk_5',
    kind: '生活口语',
    mode: '亲子口语',
    scene: '玩耍绘本',
    ageRange: '1~5岁',
    durationMin: 5,
    title: '搭积木 & 滚球互动 3 句口语',
    resource: '客厅玩玩具常用口语',
    lines: [
      { en: 'Let us stack it up! One, two, three!', zh: '我们把它叠起来！1、2、3！', action: '和宝宝轮流往高处放积木' },
      { en: 'Uh-oh! It fell down!', zh: '哎呀！倒下来啦！', action: '做出夸张惊讶表情双手捂脸' },
      { en: 'Roll the ball to Mommy!', zh: '把球滚给妈妈！', action: '张开双臂坐在对面等接球' }
    ],
    tip: '夸张的感叹词 Uh-oh! 几乎所有 1 岁半宝宝听几次就会自己脱口而出。',
    targetWords: 'one, two, three, uh-oh, ball',
    keywords: '积木 球 游戏 口语'
  },

  // 5 项：亲子游戏 / 绘本共读
  {
    id: 'en_game_1',
    kind: '亲子游戏',
    mode: '英文绘本',
    scene: '玩耍绘本',
    ageRange: '1~3岁',
    durationMin: 10,
    title: '经典绘本指读《Brown Bear》颜色动物猜猜看',
    resource: '绘本《Brown Bear, Brown Bear, What Do You See?》',
    lines: [
      { en: 'Brown bear, brown bear, what do you see?', zh: '棕熊棕熊，你看到了什么？', action: '用手掌挡住下一页制造神秘感' },
      { en: 'I see a red bird looking at me!', zh: '我看到一只小红鸟在看着我！', action: '翻开页面露出红鸟，用手指着一起看' }
    ],
    tip: '韵律极强！读完后可以在家里找真正的红色物体玩“I see something red”寻宝游戏。',
    targetWords: 'bear, red bird, yellow duck, blue horse',
    keywords: 'Brown Bear 棕熊 绘本 颜色 动物'
  },
  {
    id: 'en_game_2',
    kind: '亲子游戏',
    mode: '亲子口语',
    scene: '玩耍绘本',
    ageRange: '1~4岁',
    durationMin: 10,
    title: '布巾躲猫猫《Peek-a-boo! Where is Baby?》',
    resource: '家庭互动游戏 Peek-a-boo',
    lines: [
      { en: 'Where is baby? Is baby under the blanket?', zh: '宝宝去哪儿了？在毯子下面吗？', action: '用轻薄小纱巾盖住自己或宝宝的头' },
      { en: 'Peek-a-boo! Here you are!', zh: '躲猫猫！找到你啦！', action: '猛地掀开纱巾微笑抱住宝宝' }
    ],
    tip: '1~2 岁百玩不厌！轮流当躲的人和找的人，轻松习得 where / here / under。',
    targetWords: 'peek-a-boo, where, here',
    keywords: '躲猫猫 Peek-a-boo 游戏'
  },
  {
    id: 'en_game_3',
    kind: '亲子游戏',
    mode: '亲子口语',
    scene: '吃饭喝水',
    ageRange: '1.5~4岁',
    durationMin: 10,
    title: '水果篮点名《Yummy Fruit Shop》',
    resource: '水果实物或玩具过家家',
    lines: [
      { en: 'Apple, banana, orange! Which one do you want?', zh: '苹果、香蕉、橘子！你想要哪一个？', action: '拿出 2~3 种真实水果摆在面前' },
      { en: 'Give me the yellow banana, please. Thank you!', zh: '请把黄色的香蕉给我。谢谢！', action: '伸手接过宝宝递来的水果' }
    ],
    tip: '用真实水果当教具，宝宝选完还可以顺便洗洗切片当下午加餐吃掉。',
    targetWords: 'apple, banana, orange, thank you',
    keywords: '水果 苹果 香蕉 过家家'
  },
  {
    id: 'en_game_4',
    kind: '亲子游戏',
    mode: '英文绘本',
    scene: '洗澡睡前',
    ageRange: '2~5岁',
    durationMin: 10,
    title: '动物盒子猜谜《Dear Zoo》翻翻乐',
    resource: '绘本《Dear Zoo》或自制纸盒藏玩偶',
    lines: [
      { en: 'They sent me an elephant. He was too big!', zh: '他们寄来一头大象，它太大啦！', action: '翻开绘本翻页（或打开纸盒拿出大象玩偶）张开双臂比“很大”' },
      { en: 'So I sent him back!', zh: '所以我把它退回去啦！', action: '装作把玩偶放回盒子合上盖子' }
    ],
    tip: '学会 big（大）、tall（高）、scary（吓人）等反义形容词的最佳启蒙书。',
    targetWords: 'big, tall, elephant, lion',
    keywords: 'Dear Zoo 动物园 翻翻书 形容词'
  },
  {
    id: 'en_game_5',
    kind: '亲子游戏',
    mode: '亲子口语',
    scene: '户外散步',
    ageRange: '2~6岁',
    durationMin: 10,
    title: '指令动作挑战《Simon Says / Jump & Freeze》',
    resource: '户外空地指令游戏',
    lines: [
      { en: 'Jump, jump, jump! Freeze!', zh: '跳、跳、跳！定住不动！', action: '带着宝宝原地蹦跳，喊 Freeze 时立刻定格像雕塑' },
      { en: 'Clap your hands! Turn around!', zh: '拍拍手！转个圈！', action: '边说动词边带头做夸张动作' }
    ],
    tip: '全身反应法（TPR）精髓：用身体把动词 jump、run、clap、turn 演出来，无需死记硬背。',
    targetWords: 'jump, freeze, clap, turn around',
    keywords: '动作 指令 TPR 户外 游戏'
  }
];

function searchMaternalQA({ topic, keyword, onlyFavorites, favoriteIds }) {
  const favSet = new Set(Array.isArray(favoriteIds) ? favoriteIds : []);
  const kw = String(keyword || '').trim().toLowerCase();

  return MATERNAL_QA.filter((qa) => {
    if (onlyFavorites && !favSet.has(qa.id)) return false;
    if (topic && topic !== '全部' && qa.topic !== topic) return false;
    if (kw) {
      const hay = [
        qa.question,
        qa.quickAnswer,
        qa.topic,
        qa.keywords,
        (qa.steps || []).join(' '),
        (qa.avoid || []).join(' '),
        qa.redFlag || ''
      ]
        .join(' ')
        .toLowerCase();
      if (!hay.includes(kw)) return false;
    }
    return true;
  });
}

function getDailyEarlyEdPlan(totalMonths, daySeed) {
  const m = Number(totalMonths) || 18;
  let pool = EARLY_ED_GUIDES.filter((g) => m >= g.minMonth && m <= g.maxMonth);
  if (pool.length < 3) {
    pool = m < 12
      ? EARLY_ED_GUIDES.filter((g) => g.ageGroup === '1~2岁')
      : EARLY_ED_GUIDES.filter((g) => g.ageGroup === '3~6岁');
  }
  const seed = Math.abs(Number(daySeed) || 0);
  const picked = [];
  for (let i = 0; i < Math.min(3, pool.length); i++) {
    picked.push(pool[(seed + i * 2) % pool.length]);
  }
  // 保证去重且满3个
  const unique = [];
  const used = new Set();
  picked.forEach((item) => {
    if (!used.has(item.id)) {
      used.add(item.id);
      unique.push(item);
    }
  });
  pool.forEach((item) => {
    if (unique.length < 3 && !used.has(item.id)) {
      used.add(item.id);
      unique.push(item);
    }
  });
  return unique;
}

function filterEarlyEdGuides({ totalMonths, ageFilter, scene, keyword }) {
  const kw = String(keyword || '').trim().toLowerCase();
  const m = Number(totalMonths) || 18;

  return EARLY_ED_GUIDES.filter((g) => {
    if (ageFilter === 'auto') {
      const targetGroup = m < 24 ? '1~2岁' : m < 36 ? '2~3岁' : '3~6岁';
      if (g.ageGroup !== targetGroup) return false;
    } else if (ageFilter && ageFilter !== '全部') {
      if (g.ageGroup !== ageFilter) return false;
    }
    if (scene && scene !== '全部' && g.scene !== scene) return false;
    if (kw) {
      const hay = [g.title, g.domain, g.scene, g.props, g.parentScript, g.keywords]
        .join(' ')
        .toLowerCase();
      if (!hay.includes(kw)) return false;
    }
    return true;
  });
}

function getGuideAgeBounds(ageRange) {
  const m = String(ageRange || '').match(/(\d+(?:\.\d+)?)\s*~\s*(\d+(?:\.\d+)?)/);
  if (!m) return { minMonths: 0, maxMonths: 72 };
  return { minMonths: Number(m[1]) * 12, maxMonths: Number(m[2]) * 12 };
}

function getDailyEnglishPlan(daySeed, totalMonths) {
  const seed = Math.abs(Number(daySeed) || 0);
  const hasAge = totalMonths != null && !isNaN(Number(totalMonths));
  const m = hasAge ? Number(totalMonths) : 24;
  const pickPool = (kind) => {
    const all = ENGLISH_GUIDES.filter((g) => g.kind === kind);
    if (!hasAge) return all;
    const fit = all.filter((g) => {
      const b = getGuideAgeBounds(g.ageRange);
      return m >= b.minMonths - 3 && m <= b.maxMonths + 6;
    });
    return fit.length > 0 ? fit : all;
  };
  const songs = pickPool('儿歌律动');
  const talks = pickPool('生活口语');
  const games = pickPool('亲子游戏');

  const out = [];
  if (songs.length > 0) out.push({ stepLabel: '第1步 · 听歌动一动', ...songs[seed % songs.length] });
  if (talks.length > 0) out.push({ stepLabel: '第2步 · 生活说 3 句', ...talks[seed % talks.length] });
  if (games.length > 0) out.push({ stepLabel: '第3步 · 绘本/游戏玩一遍', ...games[seed % games.length] });
  return out;
}

function filterEnglishGuides({ scene, kind, keyword }) {
  const kw = String(keyword || '').trim().toLowerCase();
  return ENGLISH_GUIDES.filter((g) => {
    if (scene && scene !== '全部' && g.scene !== scene) return false;
    if (kind && kind !== '全部' && g.kind !== kind) return false;
    if (kw) {
      const hay = [
        g.title,
        g.resource,
        g.scene,
        g.kind,
        g.tip,
        g.targetWords,
        g.keywords,
        (g.lines || []).map((l) => `${l.en} ${l.zh}`).join(' ')
      ]
        .join(' ')
        .toLowerCase();
      if (!hay.includes(kw)) return false;
    }
    return true;
  });
}

function getQAById(id) {
  return MATERNAL_QA.find((q) => q.id === id) || null;
}

function formatQAForShare(qa) {
  if (!qa) return '';
  const lines = [
    `【${qa.question}】`,
    `💡 直接结论：${qa.quickAnswer}`,
    '',
    '📌 实操建议：',
    ...(qa.steps || []).map((s, i) => `${i + 1}. ${s}`)
  ];
  if (qa.avoid && qa.avoid.length > 0) {
    lines.push('', '⚠️ 不要这样做：', ...qa.avoid.map((a) => `- ${a}`));
  }
  if (qa.redFlag) {
    lines.push('', `🚨 就医提醒：${qa.redFlag}`);
  }
  return lines.join('\n');
}

module.exports = {
  MATERNAL_QA_TOPICS,
  MATERNAL_QUICK_QUESTIONS,
  MATERNAL_QA,
  EARLY_ED_SCENES,
  EARLY_ED_GUIDES,
  ENGLISH_SCENES,
  ENGLISH_GUIDES,
  searchMaternalQA,
  getDailyEarlyEdPlan,
  filterEarlyEdGuides,
  getDailyEnglishPlan,
  filterEnglishGuides,
  getQAById,
  formatQAForShare
};
