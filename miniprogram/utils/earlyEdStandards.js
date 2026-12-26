/**
 * 参考国家卫生行业标准 WS/T 580-2017《0岁～6岁儿童发育行为评估量表》（儿心量表-Ⅱ）
 * 按五大能区（大运动、精细运动、适应能力、语言、社会行为）梳理 12~72 月龄（1~6岁）
 * 每阶段应达能力参考与对应的蒙氏/感统/对话式共读等每日居家早教互动引导。
 * 注：本模块用于家庭日常养育观察与陪玩引导，不能替代医院儿保科临床专业测评。
 */

const OFFICIAL_DOMAINS = [
  { key: '大运动', icon: '🏃', label: '🏃 大运动' },
  { key: '精细运动', icon: '✋', label: '✋ 精细运动' },
  { key: '适应能力', icon: '🧠', label: '🧠 适应能力' },
  { key: '语言', icon: '🗣️', label: '🗣️ 语言' },
  { key: '社会行为', icon: '🤝', label: '🤝 社会行为' }
];

const EARLY_ED_STAGES = [
  {
    month: 12,
    shortLabel: '12月',
    label: '12月龄 (1周岁)',
    warningSign: '12月龄预警征：呼唤名字无反应、不会模仿“再见/欢迎”手势、不会用拇食指捏取小物体、不能独站片刻。',
    items: [
      {
        id: 'std_12_gm',
        domain: '大运动',
        standardGoal: '能独自稳稳站立几秒，牵一只手可迈步走，扶物能蹲下并站起。',
        methodTag: '蒙氏大运动环境',
        activityTitle: '扶站矮凳取物 & 蹲起捡球',
        durationMin: 10,
        props: '稳固矮沙发/防滑学步扶栏、软球 2 个',
        steps: [
          '把宝宝喜欢的球放在稳固矮凳上，鼓励宝宝扶着站起来去拿。',
          '再把球轻轻放到脚边地上，引导宝宝扶物蹲下去捡起再站起来。'
        ],
        parentScript: '“球在上面哦，站起来够一够！哇拿到啦，蹲下来捡地上的！”'
      },
      {
        id: 'std_12_fm',
        domain: '精细运动',
        standardGoal: '能用拇指和食指对捏小颗粒食物，能把小方木放进大口容器内。',
        methodTag: '蒙氏手眼协调',
        activityTitle: '大口瓶投球 & 捏溶豆进小碗',
        durationMin: 10,
        props: '宽口透明塑料罐、乒乓球/大木珠、辅食溶豆',
        steps: [
          '示范用拇指和食指捏起一颗溶豆或大木珠，放进宽口罐中听“咚”的一声。',
          '让宝宝自己反复捏取并投进罐内（小颗粒需全程防误吞看护）。'
        ],
        parentScript: '“用两根小手指捏起来，咚！放进瓶子房子里啦！”'
      },
      {
        id: 'std_12_ad',
        domain: '适应能力',
        standardGoal: '会掀开遮盖物寻找藏起来的玩具，能顺着大人手指的方向看（共同注意）。',
        methodTag: '蒙氏客体永久性',
        activityTitle: '纱巾藏猫猫 & 找铃铛',
        durationMin: 10,
        props: '小纱巾 1 块、会响的小摇铃',
        steps: [
          '当着宝宝的面把摇铃藏到纱巾底下，只露出一角或摇响声音。',
          '引导宝宝动手掀开纱巾找出摇铃；熟练后完全盖住再让他找。'
        ],
        parentScript: '“咦，摇铃去哪儿啦？听一听它在纱巾下面吗？掀开找找！”'
      },
      {
        id: 'std_12_lg',
        domain: '语言',
        standardGoal: '能有意识地对着父母叫“爸爸”“妈妈”，能听懂“给我”“再见”等简单指令。',
        methodTag: 'SLP言语互动',
        activityTitle: '递接传球 & 听指令挥手',
        durationMin: 10,
        props: '软布球 1 个',
        steps: [
          '伸出手掌对宝宝说“把球给妈妈”，宝宝递过来时立刻击掌夸奖。',
          '家人出门或玩偶离开时示范挥手说“拜拜”，引导宝宝跟着挥手。'
        ],
        parentScript: '“把球给妈妈呀——谢谢宝宝！小熊走啦，跟小熊挥手拜拜！”'
      },
      {
        id: 'std_12_sb',
        domain: '社会行为',
        standardGoal: '会用手势表示“欢迎”“再见”，穿衣时能主动伸手或伸脚配合。',
        methodTag: '蒙氏日常生活',
        activityTitle: '穿衣伸手歌 & 照镜子打招呼',
        durationMin: 10,
        props: '宝宝上衣、安全落地镜',
        steps: [
          '穿袖子前先让宝宝看着袖口，唱“小手钻山洞”，等他主动把胳膊伸出来。',
          '抱到镜子前拍手“欢迎宝宝”，鼓励他对着镜子笑或拍手回应。'
        ],
        parentScript: '“小手钻山洞咯！钻出来啦！拍拍手欢迎小宝贝！”'
      }
    ]
  },
  {
    month: 15,
    shortLabel: '15月',
    label: '15月龄 (1岁3个月)',
    warningSign: '15月龄预警征：仍不能独立迈步走、不会主动用手指指想要的东西、完全不会模仿任何单字音。',
    items: [
      {
        id: 'std_15_gm',
        domain: '大运动',
        standardGoal: '能不用扶持独自走稳几步以上，能在行走中弯腰或蹲下捡起地上玩具。',
        methodTag: '感统平衡训练',
        activityTitle: '客厅寻宝独走 & 推小推车',
        durationMin: 15,
        props: '稳固儿童小推车（或纸箱装重物）、散落玩具 4 个',
        steps: [
          '在安全软垫上分开放 4 个玩具，鼓励宝宝自己走过去蹲下捡一个送回妈妈手里。',
          '推着有一定配重的小车走直线，练习步态稳定性与转身控制。'
        ],
        parentScript: '“哇，宝宝自己走过来捡起小鸭子啦！再推着小车去那边看看！”'
      },
      {
        id: 'std_15_fm',
        domain: '精细运动',
        standardGoal: '能把 2 块方木叠在一起不倒，能自己握住小勺试着把食物送进嘴里。',
        methodTag: '蒙氏精细教具',
        activityTitle: '叠两块大积木 & 舀豆豆游戏',
        durationMin: 10,
        props: '大块木质正方积木 4 块、小碗、儿童短勺、大红枣',
        steps: [
          '家长放第 1 块积木，递给宝宝第 2 块，引导他轻手松开叠到上面。',
          '平时练习用小勺从碗里舀大颗不易呛噎的食物（如蒸熟小块红薯/红枣）。'
        ],
        parentScript: '“轻轻放在上面，松开小手——哇叠成两层高楼啦！”'
      },
      {
        id: 'std_15_ad',
        domain: '适应能力',
        standardGoal: '能把细长物或小球投入较小的瓶口，能主动翻开厚纸板绘本看图。',
        methodTag: '蒙氏精准投放',
        activityTitle: '吸管投瓶盖 & 翻硬纸板书',
        durationMin: 10,
        props: '带圆孔盖的干净罐子、粗吸管/木棒、硬纸板书',
        steps: [
          '在塑料盒盖子上挖几个洞，让宝宝拿着木棒或粗棉签精准对准插进去。',
          '一起翻硬纸板绘本，让宝宝自己用指腹把厚书页一页页翻过去。'
        ],
        parentScript: '“找找小洞洞在哪里？对准插进去，真厉害！”'
      },
      {
        id: 'std_15_lg',
        domain: '语言',
        standardGoal: '除“爸爸妈妈”外能说出 3~5 个有意义单字，能指出 1~2 个身体部位或熟悉物品。',
        methodTag: '对话式共读',
        activityTitle: '指五官点点乐 & 常见物命名',
        durationMin: 10,
        props: '宝宝最爱的玩偶、日常用品（杯/鞋/球）',
        steps: [
          '轮流指着妈妈和宝宝的鼻子、眼睛说“鼻子”，再问“宝宝的鼻子在哪里？”。',
          '每次递水杯、穿鞋时只清晰说出核心单字“水”“鞋”，等宝宝发声再递出。'
        ],
        parentScript: '“点点鼻子！宝宝的眼睛在哪里？对，这就是眼睛！”'
      },
      {
        id: 'std_15_sb',
        domain: '社会行为',
        standardGoal: '会模仿大人做简单的家务动作（如拿抹布擦桌子、扫地），会用手指物提出要求。',
        methodTag: '蒙氏日常生活',
        activityTitle: '小小擦桌员 & 帮妈妈递纸巾',
        durationMin: 10,
        props: '湿润柔软小方巾 1 块',
        steps: [
          '餐后给宝宝一块专属小方巾，家长擦左边、宝宝擦右边。',
          '擦完一起把小方巾放到小盆里，给宝宝大大的拥抱肯定他的贡献。'
        ],
        parentScript: '“宝宝帮妈妈把小桌子擦得亮晶晶！真是个能干的小帮手！”'
      }
    ]
  },
  {
    month: 18,
    shortLabel: '18月',
    label: '18月龄 (1岁半)',
    warningSign: '18月龄预警征：仍不会独立行走、不会有意识说任何有意义单词、不会指物共享兴趣、眼神交流极少。',
    items: [
      {
        id: 'std_18_gm',
        domain: '大运动',
        standardGoal: '行走稳健不易摔倒，能拉着牵引玩具走，开始尝试扶栏杆单级迈上台阶。',
        methodTag: '感统前庭与本体觉',
        activityTitle: '客厅抱枕山坡 & 牵拉小火车',
        durationMin: 15,
        props: '沙发抱枕 2 个、带绳小车/玩偶',
        steps: [
          '地上放两个低矮抱枕，引导宝宝抬高膝盖迈过去拿到对面玩具。',
          '牵着短绳拉玩具车在客厅转弯绕行，回头看看小车有没有跟上来。'
        ],
        parentScript: '“抬起脚迈过大山坡！拉着小车转个弯回来找爸爸！”'
      },
      {
        id: 'std_18_fm',
        domain: '精细运动',
        standardGoal: '能叠高 3~4 块积木，能握笔在纸上涂鸦并模仿画竖线，会自己捧杯喝水。',
        methodTag: '蒙氏抓握与书写预备',
        activityTitle: '纸杯叠高高 & 粗蜡笔涂鸦',
        durationMin: 15,
        props: '一次性纸杯 6 个、水洗粗蜡笔、大白纸',
        steps: [
          '先用纸杯或积木叠 3~4 层高塔再推倒。',
          '把大白纸固定在桌面，家长竖着画几条“下雨线”，鼓励宝宝抓粗蜡笔跟着乱涂。'
        ],
        parentScript: '“哗啦哗啦下雨啦！你也拿蜡笔给小草画雨滴吧！”'
      },
      {
        id: 'std_18_ad',
        domain: '适应能力',
        standardGoal: '能完成简单圆形/方形嵌板配对，对日常物品用途有好奇与探索欲。',
        methodTag: '蒙氏几何嵌板',
        activityTitle: '瓶盖配对 & 简易形状投入盒',
        durationMin: 10,
        props: '大中小 3 个塑料瓶盖、自制纸盒投币孔',
        steps: [
          '把 3 个不同大小的瓶子和盖子打乱，让宝宝试着匹配并拧盖。',
          '在纸盒盖剪出圆形和长条洞口，让宝宝分别塞入瓶盖或硬纸卡。'
        ],
        parentScript: '“这个圆圆的盖子该钻进哪个门洞里呀？试一试！”'
      },
      {
        id: 'std_18_lg',
        domain: '语言',
        standardGoal: '能说出 10 个左右有意义的词汇（如“车车”“要”“没有”），能按指令指出绘本中常见物品。',
        methodTag: 'SLP扩展复述法',
        activityTitle: '动物叫声指认 & 2词接龙',
        durationMin: 10,
        props: '动物与交通工具硬纸板绘本',
        steps: [
          '翻开绘本问“小猫在哪里？怎么叫？”，宝宝指出来或说“猫”后，家长扩写：“对，白色小猫喵喵叫！”。',
          '日常拿水果或玩具时给选项：“要苹果还是香蕉？”，等宝宝说出词再递给他。'
        ],
        parentScript: '“对啦！是红色大苹果！宝宝说‘吃苹果’！”'
      },
      {
        id: 'std_18_sb',
        domain: '社会行为',
        standardGoal: '能用动作或声音表示大小便需求，开始有“我来/不要”自我主张，会与同伴平行游戏。',
        methodTag: '蒙氏独立与情绪命名',
        activityTitle: '自己勺子吃饭 & 认识小马桶',
        durationMin: 10,
        props: '防滑碗、小勺、小马桶绘本',
        steps: [
          '允许宝宝先用小勺自己舀几口软饭/酸奶，哪怕弄脏衣服也鼓励“自己吃真棒”。',
          '宝宝说“不要”拒绝时，给有限二选一（如“先穿左脚还是右脚袜子？”）。'
        ],
        parentScript: '“宝宝想自己拿着勺子舀对不对？妈妈帮你扶着碗！”'
      }
    ]
  },
  {
    month: 21,
    shortLabel: '21月',
    label: '21月龄 (1岁9个月)',
    warningSign: '21月龄预警征：仍只会极少数单字、听不懂常见日常两步小指令、不能把书一页页翻开。',
    items: [
      {
        id: 'std_21_gm',
        domain: '大运动',
        standardGoal: '开始会跑（偶有跌撞），能扶栏杆两步一个台阶上下楼梯，会向前扔球。',
        methodTag: '感统抛接与协调',
        activityTitle: '向前扔纸球进筐 & 扶走台阶',
        durationMin: 15,
        props: '废报纸揉成的轻纸球 5 个、洗衣筐',
        steps: [
          '把洗衣筐放前方 1 米，鼓励宝宝高举双手向前把球扔进筐里。',
          '上下楼时牵着宝宝一手或让其扶矮栏杆，一步一步自己抬腿上下。'
        ],
        parentScript: '“高举手，把纸球向前扔进大篮子里！耶投中啦！”'
      },
      {
        id: 'std_21_fm',
        domain: '精细运动',
        standardGoal: '能叠高 5~6 块积木，能一页一页翻阅普通书页，独立用勺进食较熟练。',
        methodTag: '蒙氏生活精细训练',
        activityTitle: '6层积木塔 & 大木珠穿粗绳',
        durationMin: 15,
        props: '正方积木 8 块、带硬头鞋带、大孔木珠',
        steps: [
          '挑战把积木一块一块叠到 5~6 块不倒塌。',
          '家长扶住木珠洞口，让宝宝两手配合把带硬头的鞋带穿过去拉出来。'
        ],
        parentScript: '“穿过去咯——从另一边把小绳子拉出来，像小火车钻山洞！”'
      },
      {
        id: 'std_21_ad',
        domain: '适应能力',
        standardGoal: '能模仿大人画近似圆圈的线条，能把同类的两件物品（如两只鞋子、两个球）配对放到一起。',
        methodTag: '蒙氏配对工作',
        activityTitle: '配对袜子鞋子 & 涂鸦画大圆',
        durationMin: 10,
        props: '3 双不同花色的干净袜子、水彩笔与白纸',
        steps: [
          '把 3 双袜子摊在床上，先拿出一只问“它的好朋友在哪里？”，让宝宝找另一只放一起。',
          '家长在纸上边画圈边唱“绕圈圈”，鼓励宝宝跟着转圈涂画。'
        ],
        parentScript: '“蓝袜子找蓝袜子好朋友！找到啦，它们住在一起！”'
      },
      {
        id: 'std_21_lg',
        domain: '语言',
        standardGoal: '能说出简单的两词或三词短句（如“妈妈抱”“去公园”），能听懂并执行连续两步指令。',
        methodTag: '听觉记忆与短句引导',
        activityTitle: '两步小跑腿任务',
        durationMin: 10,
        props: '客厅常见物品（抱枕、水杯、遥控器）',
        steps: [
          '用清晰、慢速的语气发布连贯两步指令：“先拿起小熊，再把它放到沙发上”。',
          '日常多示范主谓短语：“爸爸回来了”“小狗在睡觉”。'
        ],
        parentScript: '“宝宝小快递员！请先去拿水杯，再递给爷爷，好吗？”'
      },
      {
        id: 'std_21_sb',
        domain: '社会行为',
        standardGoal: '会自己脱掉宽松的鞋子、袜子或帽子，开始模仿成人照顾娃娃的过家家行为。',
        methodTag: '蒙氏自理与角色扮演',
        activityTitle: '脱鞋放鞋架 & 给小熊喂水',
        durationMin: 10,
        props: '魔术贴鞋子、毛绒玩偶、小杯子',
        steps: [
          '回家后撕开魔术贴，让宝宝自己把鞋蹬下来摆回低矮鞋垫上。',
          '拿小勺和小杯子，和宝宝一起轮流给小熊喂水、盖被子。'
        ],
        parentScript: '“回来脱掉小鞋子摆整齐！小熊渴啦，宝宝给它喂一口水吧！”'
      }
    ]
  },
  {
    month: 24,
    shortLabel: '24月',
    label: '24月龄 (2周岁)',
    warningSign: '24月龄预警征：不会说两个词的组合短语、不会模仿简单线条或动作、不会双脚并跳尝试、不会使用常见日常用品。',
    items: [
      {
        id: 'std_24_gm',
        domain: '大运动',
        standardGoal: '能双脚同时离地原地跳起（双足跳），能稳稳上下楼梯，能抬脚踢球向前不摔倒。',
        methodTag: '感统跳跃训练',
        activityTitle: '双脚小青蛙跳格 & 踢球射门',
        durationMin: 15,
        props: '地垫格子（或纸胶带贴方块）、皮球',
        steps: [
          '家长拉着宝宝双手示范膝盖弯曲同时起跳，“咕呱”跳进下一个方格。',
          '把椅子腿当成球门，鼓励宝宝助跑两步抬脚把球踢进门里。'
        ],
        parentScript: '“小青蛙预备——双脚蹦！哇，两只脚一起飞起来啦！”'
      },
      {
        id: 'std_24_fm',
        domain: '精细运动',
        standardGoal: '能叠高 6~7 块方木，能模仿画竖线和横线，开始尝试握钝头儿童安全剪刀剪纸边。',
        methodTag: '蒙氏工具使用',
        activityTitle: '安全剪刀剪彩条 & 画十字轨道',
        durationMin: 15,
        props: '圆头儿童剪刀（须全程看护）、细彩纸条、水彩笔',
        steps: [
          '剪宽度约 2cm 的硬彩纸条，大人扶住纸条两端，教宝宝双手/单手张合剪刀一刀剪断。',
          '在纸上画横线和竖线，让宝宝跟着画“火车轨道”和“下雨线”。'
        ],
        parentScript: '“咔嚓一下，纸条变成小雪花啦！注意小手离剪刀口远一点哦！”'
      },
      {
        id: 'std_24_ad',
        domain: '适应能力',
        standardGoal: '能按物品功能回答（如“哪个用来喝水”），能按颜色或形状分类，想象力开始萌芽。',
        methodTag: '蒙氏感官分类',
        activityTitle: '红黄蓝分碗装 & 用途猜猜看',
        durationMin: 15,
        props: '三色积木/彩球、3 个彩色小碗、日常生活用品卡片',
        steps: [
          '摆好 3 个碗，让宝宝把混在一起的红、黄、蓝积木分别放进对应颜色碗中。',
          '摆出勺子、牙刷、帽子，问：“哪一个用来刷牙呀？”。'
        ],
        parentScript: '“红积木住红房子，黄积木住黄房子！猜猜哪个是用来刷牙的？”'
      },
      {
        id: 'std_24_lg',
        domain: '语言',
        standardGoal: '词汇量明显增加，能用 3~4 个字的简单句子表达意愿，能回答“你叫什么名字”。',
        methodTag: '对话式阅读',
        activityTitle: '绘本猜一猜 & 自我介绍小游戏',
        durationMin: 10,
        props: '生活故事绘本 1 本',
        steps: [
          '共读绘本时多问“它在干什么呀？”，引导说出“小熊吃苹果”等完整短句。',
          '和玩偶演对话：“你好，我叫小熊，你叫什么名字呀？你几岁啦？”。'
        ],
        parentScript: '“小熊问你叫什么名字呢？大声告诉它：我叫小团子，今年2岁啦！”'
      },
      {
        id: 'std_24_sb',
        domain: '社会行为',
        standardGoal: '在提醒下能控制大小便、会自己洗手并擦手，情绪和同伴社交意愿更加丰富。',
        methodTag: '蒙氏日常自理',
        activityTitle: '小踩凳自己洗手 & 轮流玩滑梯',
        durationMin: 10,
        props: '防滑踩脚凳、小毛巾、按压式洗手液',
        steps: [
          '洗手池前放防滑踩凳，带宝宝按 1 下洗手液、搓出泡泡冲干净并擦手。',
          '在游乐场引导等待和轮流：“前面小朋友滑完就轮到你啦”。'
        ],
        parentScript: '“搓一搓手心手背，冲掉小泡泡，擦擦干——小手香喷喷！”'
      }
    ]
  },
  {
    month: 27,
    shortLabel: '27月',
    label: '27月龄 (2岁3个月)',
    warningSign: '27月龄预警征：不与人眼神交流、说话极少且多为无意义仿说、完全不会双脚离地跳。',
    items: [
      {
        id: 'std_27_gm',
        domain: '大运动',
        standardGoal: '双脚连续向前跳更自如，能尝试交替迈步（扶扶手）走楼梯，会单手过肩抛球。',
        methodTag: '感统跳越训练',
        activityTitle: '跳过小绳子 & 过肩投大球',
        durationMin: 15,
        props: '跳绳拉直放地上、充气沙滩球',
        steps: [
          '把一条长绳铺在地上当“小河”，鼓励宝宝双脚并拢一跳越过小河。',
          '面对面站立 1.5 米，练习双手或单手把球朝妈妈怀里抛过来。'
        ],
        parentScript: '“小河在这里，不要踩进水里哦，一二三跳过去！”'
      },
      {
        id: 'std_27_fm',
        domain: '精细运动',
        standardGoal: '能串起 4~6 颗大珠子，能用手指拧开较松的小瓶盖，会使用 2~3 指握粗笔涂画。',
        methodTag: '蒙氏抓捏与旋转',
        activityTitle: '拧小瓶盖寻宝 & 撕贴彩纸太阳',
        durationMin: 15,
        props: '几个不同小瓶子（内藏贴纸）、彩色折纸、固体胶',
        steps: [
          '把小贴纸藏进半透明小瓶里拧松盖，让宝宝自己双手配合拧开取出贴纸。',
          '用拇食指把彩纸撕成小块，涂固体胶贴成太阳或小树。'
        ],
        parentScript: '“快拧开瓶盖看看里面藏了什么惊喜贴纸！”'
      },
      {
        id: 'std_27_ad',
        domain: '适应能力',
        standardGoal: '能听懂“里面/外面”“上面/下面”空间方位词，能完成 3~4 块简单大拼图。',
        methodTag: '蒙氏空间认知',
        activityTitle: '玩偶捉迷藏（方位词）& 4片拼图',
        durationMin: 15,
        props: '纸盒 1 个、玩偶 1 个、4 片大块木拼图',
        steps: [
          '把小熊分别放到盒子上面、盒子里面、桌子下面，让宝宝按指令去摆放或寻找。',
          '从 2~4 片切分的动物拼图开始，引导先找颜色/图案边缘对齐。'
        ],
        parentScript: '“请把小熊放到盒子上面！现在请它钻到盒子里面去！”'
      },
      {
        id: 'std_27_lg',
        domain: '语言',
        standardGoal: '能说出“我”“你”等人称代词，会背唱 1~2 句简单儿歌，能听懂多步关联指令。',
        methodTag: '儿歌与代词引导',
        activityTitle: '看图接歌尾 & “我的/你的”游戏',
        durationMin: 10,
        props: '家庭常唱儿歌、全家拖鞋',
        steps: [
          '唱《两只老虎》故意停在最后两字，让宝宝大声接出“跑得快！”。',
          '拿着爸爸的大拖鞋问“这是谁的鞋子呀？我的还是爸爸的？”。'
        ],
        parentScript: '“两只老虎，两只老虎，跑得——？这是我的大拖鞋还是你的小拖鞋？”'
      },
      {
        id: 'std_27_sb',
        domain: '社会行为',
        standardGoal: '开始会穿套头宽袖衣服或穿脱松紧裤，能感受并模仿基本表情（开心/生气）。',
        methodTag: '正面管教情绪认知',
        activityTitle: '表情猜猜乐 & 自己穿松紧裤',
        durationMin: 10,
        props: '宽松睡裤、开心/哭泣图片或做鬼脸',
        steps: [
          '家长做“开心、生气、惊讶”表情让宝宝猜，并聊聊什么时候会开心/生气。',
          '穿裤子时让宝宝坐稳，自己把两条腿伸进裤管并往上提拉。'
        ],
        parentScript: '“你看妈妈嘟起嘴巴是什么表情呀？一条腿钻进去，拉起来！”'
      }
    ]
  },
  {
    month: 30,
    shortLabel: '30月',
    label: '30月龄 (2岁半)',
    warningSign: '30月龄预警征：不会使用 2~3 个词以上短句、对同伴和假想游戏毫无兴趣、经常听而不闻。',
    items: [
      {
        id: 'std_30_gm',
        domain: '大运动',
        standardGoal: '能独脚短暂站立 1~2 秒，能踮起脚尖走几步，跳跃和跑动避障更灵活。',
        methodTag: '感统前庭平衡',
        activityTitle: '小火烈鸟站一站 & 垫脚摘星星',
        durationMin: 15,
        props: '墙上贴几个高出宝宝头顶一点的便利贴',
        steps: [
          '手拉手数“1、2”，试试只用一只脚站着像小火烈鸟。',
          '踮起脚尖高举手，去摘下贴在门框或墙上的彩色小星星贴纸。'
        ],
        parentScript: '“抬起一只小脚站住不动：1、2！再踮起脚尖摘一颗蓝星星！”'
      },
      {
        id: 'std_30_fm',
        domain: '精细运动',
        standardGoal: '能用积木搭出一排“小火车”或“小桥”，能比较清晰地画圆圈，会用钳子/夹子夹大物体。',
        methodTag: '蒙氏日常工作（夹夹乐）',
        activityTitle: '钝头夹夹毛球 & 搭三块小桥',
        durationMin: 15,
        props: '彩色大毛球、儿童食品夹/木夹子、2 个小碗、积木',
        steps: [
          '用钝头夹子把彩色毛球从一个碗夹到另一个碗里（不掉落）。',
          '用 2 块积木留出空隙当桥墩，上面横架第 3 块当“小桥”，让玩具小车钻过去。'
        ],
        parentScript: '“用夹子抓紧毛球送进碗里！看，我们搭了一座小桥，小车钻过去啦！”'
      },
      {
        id: 'std_30_ad',
        domain: '适应能力',
        standardGoal: '能准确辨认“大与小”“多与少”，开始理解“1 和 2”的真实数量概念。',
        methodTag: '蒙氏感官对比',
        activityTitle: '拿 1 块还是拿 2 块？',
        durationMin: 10,
        props: '小饼干/水果切块或积木 6 块',
        steps: [
          '伸出手让宝宝数着拿：“请给妈妈拿 1 块积木”，宝宝拿对后表扬；再试着说“请拿 2 块”。',
          '比较两堆水果哪边多、哪边少，大苹果和小橘子谁大谁小。'
        ],
        parentScript: '“请帮妈妈拿 2 块积木——1、2，不多不少刚刚好！”'
      },
      {
        id: 'std_30_lg',
        domain: '语言',
        standardGoal: '能说出简单完整句子，会问“这是什么”“为什么”，能复述熟悉绘本里的 1~2 句话。',
        methodTag: '高瞻开放式提问',
        activityTitle: '小电话聊天 & 绘本接龙',
        durationMin: 10,
        props: '两个空纸杯或玩具电话',
        steps: [
          '一人拿一个玩具电话假装拨号：“喂，小宝贝，你在吃什么呀？好吃吗？”。',
          '睡前或散步时聊聊刚才看到了什么车、去了哪里玩。'
        ],
        parentScript: '“叮铃铃！喂，请问是小团子吗？你今天在玩什么好玩的游戏呀？”'
      },
      {
        id: 'std_30_sb',
        domain: '社会行为',
        standardGoal: '懂得简单等待与轮流规则，会自己用小水壶倒水或帮忙端轻塑料碗。',
        methodTag: '蒙氏倒水工作',
        activityTitle: '小水壶倒水 & 沙漏轮流玩',
        durationMin: 15,
        props: '带嘴小塑料水壶、2 个刻度塑料杯、1 分钟小沙漏',
        steps: [
          '在托盘里练习把小水壶里的温水稳稳倒进两个小杯子中不洒出，洒了用海绵擦干。',
          '和家人抢同一个玩具时用小沙漏计时：“沙子漏完就轮到爸爸玩哦”。'
        ],
        parentScript: '“慢慢倾倒，眼睛盯着杯子线，停！洒出来一点没关系，擦干就好！”'
      }
    ]
  },
  {
    month: 33,
    shortLabel: '33月',
    label: '33月龄 (2岁9个月)',
    warningSign: '33月龄预警征：说话外人完全听不懂、从不主动与人对话、仍完全不会穿脱简单衣物或不会画圆。',
    items: [
      {
        id: 'std_33_gm',
        domain: '大运动',
        standardGoal: '能沿着地上画好的直线稳稳走几米不偏离，能从 15~20 厘米低矮台阶双脚跳下。',
        methodTag: '蒙氏走线训练',
        activityTitle: '走胶带平衡线 & 小台阶蹦跳',
        durationMin: 15,
        props: '彩色美纹纸胶带（地面贴 3 米直线/曲线）',
        steps: [
          '沿着贴好的彩色胶带“走钢丝”，尽量两只脚踩在线上不掉进“大海”。',
          '熟练后让宝宝双手捧着一个装着小球的塑料杯在线上慢慢走稳。'
        ],
        parentScript: '“沿着小路稳稳走，别让手里的乒乓球掉下来哦！”'
      },
      {
        id: 'std_33_fm',
        domain: '精细运动',
        standardGoal: '能模仿画“十”字交叉线，能用剪刀连续向前剪出纸条，开始学解开大纽扣。',
        methodTag: '蒙氏衣饰框启蒙',
        activityTitle: '画大十字花 & 剥橘子/剥煮鸡蛋',
        durationMin: 15,
        props: '熟鹌鹑蛋或砂糖橘、水彩笔、白纸',
        steps: [
          '先画一竖再中间横穿一笔变成“十字路口”，让宝宝模仿画出来。',
          '点心时间请宝宝自己动手剥开橘子皮或轻敲蛋壳剥鹌鹑蛋。'
        ],
        parentScript: '“一竖加一横变成十字路口啦！再来剥开这颗小橘子吧！”'
      },
      {
        id: 'std_33_ad',
        domain: '适应能力',
        standardGoal: '能指认红黄蓝绿 4 种常见颜色中的 3 种以上，能分辨“长与短”“高与矮”。',
        methodTag: '蒙氏感官高矮长短',
        activityTitle: '纸条比长短 & 积木比高矮',
        durationMin: 10,
        props: '3 根不同长度吸管/彩纸条、不同颜色积木',
        steps: [
          '把 3 根吸管一端对齐排好，请宝宝找出“最长的一根”和“最短的一根”。',
          '家里玩颜色点名：“请把绿色的东西找一件拿过来”。'
        ],
        parentScript: '“把三根吸管小脚对齐站好，哪一根最高最长？哪一根最短？”'
      },
      {
        id: 'std_33_lg',
        domain: '语言',
        standardGoal: '能用连贯语言描述正在发生的事情，能说出自己的姓名、性别，懂得“因为…所以…”简单因果。',
        methodTag: '高瞻每日回顾',
        activityTitle: '看照片讲当时的故事',
        durationMin: 10,
        props: '手机里最近出去玩的照片 3 张',
        steps: [
          '打开宝宝近期游玩照片，问：“这是在哪里呀？我们当时在干嘛？”。',
          '鼓励宝宝说出 2~3 句连贯的话并倾听不打断。'
        ],
        parentScript: '“看这张照片！那天为什么笑得这么开心呀？讲给爸爸听听！”'
      },
      {
        id: 'std_33_sb',
        domain: '社会行为',
        standardGoal: '能初步自己穿脱开衫/外套，入园前逐渐学会表达愿望并告别哭闹渐少。',
        methodTag: '蒙氏翻衣法',
        activityTitle: '蝴蝶翻衣穿外套 & 入园角色扮演',
        durationMin: 15,
        props: '宝宝前开襟小外套、玩偶',
        steps: [
          '用“蒙氏蝴蝶穿衣法”：外套敞开领口朝向自己铺在地上，弯腰双臂插进袖子往头顶一甩穿上！',
          '用玩偶模拟“去幼儿园找老师玩、下午妈妈准时来接”。'
        ],
        parentScript: '“领子对着小脚丫，两只小手钻袖子，呼——像小蝴蝶一样飞上肩膀！”'
      }
    ]
  },
  {
    month: 36,
    shortLabel: '36月',
    label: '36月龄 (3周岁)',
    warningSign: '36月龄预警征：不会说完整简单句、与他人极少目光与情感互动、仍不能独自上下楼梯或拒绝所有生活自理。',
    items: [
      {
        id: 'std_36_gm',
        domain: '大运动',
        standardGoal: '能两脚交替一步一格走上楼梯（不扶或轻扶），能用脚尖踩三轮脚踏车，能单脚站立 2~3 秒。',
        methodTag: '感统双侧协调',
        activityTitle: '双脚交替迈步走 & 小骑行车',
        durationMin: 20,
        props: '儿童三轮车/平衡车、安全楼梯',
        steps: [
          '户外骑儿童三轮车或滑步车，练习双腿交替蹬踏与刹车转弯。',
          '上楼梯时提示“左脚上、右脚再往上一步”，慢慢摆脱两步并一步。'
        ],
        parentScript: '“左脚踩、右脚踩，小车轮转起来！上下楼梯也一步一个台阶哦！”'
      },
      {
        id: 'std_36_fm',
        domain: '精细运动',
        standardGoal: '能用积木搭出 9~10 块高塔或“小门”，能模仿画“○”与“＋”，能尝试使用儿童筷或熟练用勺。',
        methodTag: '蒙氏几何与工具精细',
        activityTitle: '橡皮泥搓圆条 & 画小人头',
        durationMin: 15,
        props: '安全无毒超轻黏土/彩泥、画笔',
        steps: [
          '教宝宝双掌搓彩泥成“长面条”和“小汤圆”，再用塑料刀切成小段。',
          '在纸上画一个大圆圈当脸蛋，引导宝宝添上眼睛、嘴巴和头发。'
        ],
        parentScript: '“两只手心合起来搓一搓——变成小面条啦！再揉个圆圆小汤圆！”'
      },
      {
        id: 'std_36_ad',
        domain: '适应能力',
        standardGoal: '能点数 1~5 个物体并说出总数，能按大小顺序排列 3~4 个物品，理解白天黑夜。',
        methodTag: '蒙氏数棒与粉红塔思维',
        activityTitle: '摆碗筷一一对应 & 积木从大到小排队',
        durationMin: 15,
        props: '4 个不同大小的套碗、家里吃饭的筷子/勺子',
        steps: [
          '吃饭前数一数家里今天有几个人，请宝宝拿出对应数量的 3~4 把小勺摆好。',
          '把 4 个套碗从大到小排成一排，或一个个套叠收进最大碗里。'
        ],
        parentScript: '“爸爸、妈妈、宝宝，一共几个人？帮我们一人摆一把勺子吧！”'
      },
      {
        id: 'std_36_lg',
        domain: '语言',
        standardGoal: '能讲出小故事片段或唱完整短儿歌，能清楚回答“冷了/饿了/累了怎么办”等生活问题。',
        methodTag: '瑞吉欧生活问答',
        activityTitle: '“怎么办”生活小博士 & 睡前讲绘本',
        durationMin: 10,
        props: '日常绘本',
        steps: [
          '聊天时玩生活提问：“如果外面下雨了出门怎么办？肚子饿了怎么办？”。',
          '把熟悉的小故事反过来让宝宝用自己的话讲给妈妈或布娃娃听。'
        ],
        parentScript: '“小博士来答疑：如果衣服淋湿了怎么办呀？那手脏了呢？”'
      },
      {
        id: 'std_36_sb',
        domain: '社会行为',
        standardGoal: '能独立用勺吃饭不洒很多，会穿脱简单套头衣、扣大扣子，愿意和小伙伴一起合作玩游戏。',
        methodTag: '蒙氏生活与规则社交',
        activityTitle: '大纽扣穿脱练习 & 小小快递合作游戏',
        durationMin: 15,
        props: '大扣子开衫、毛绒玩具',
        steps: [
          '拿一件大纽扣衣服铺在腿上，示范一只手捏扣子、另一只手拉开扣眼“把扣子推钻过去”。',
          '和家长/小伙伴一人负责搬、一人负责摆，合作搭一座动物园围墙。'
        ],
        parentScript: '“小扣子钻小门洞咯，从另一边探出小脑袋啦！我们一起搭动物园！”'
      }
    ]
  },
  {
    month: 42,
    shortLabel: '42月',
    label: '42月龄 (3岁半)',
    warningSign: '42月龄预警征：仍不能双脚交替上楼梯、无法理解“1~3”的数量、拒绝任何群体互动或构音极不清晰。',
    items: [
      {
        id: 'std_42_gm',
        domain: '大运动',
        standardGoal: '能单脚站立 3~5 秒，能尝试单脚跳 1~2 下，能双手接住从近距离轻轻抛来的大球。',
        methodTag: '感统接抛与单脚平衡',
        activityTitle: '胸前双手接大球 & 单脚跳房子',
        durationMin: 15,
        props: '充气皮球、粉笔/地垫格子',
        steps: [
          '相距 1.5 米轻轻平抛大球，提示宝宝“伸出双臂像小篮子一样抱住球”。',
          '试着抬起一条腿单脚原地蹦 2 下再换脚。'
        ],
        parentScript: '“伸出双手做个大篮子接住球！再试试单脚像小兔子跳两下！”'
      },
      {
        id: 'std_42_fm',
        domain: '精细运动',
        standardGoal: '能模仿画正方形或长方形转角，能用安全剪刀沿着粗直线剪开纸张，能自己拧紧瓶盖。',
        methodTag: '蒙氏线条与剪工',
        activityTitle: '剪直线做面条 & 临摹画方块房子',
        durationMin: 15,
        props: '安全剪刀、画好粗直线的彩纸、水彩笔',
        steps: [
          '在窄纸张画 3 条粗直线，让宝宝握剪刀尽量沿线剪出纸条。',
          '画一个方形小房子，引导宝宝画“直直的线、转个弯拐角”。'
        ],
        parentScript: '“顺着这条黑线往前剪，剪成细细的面条给小熊煮面吃！”'
      },
      {
        id: 'std_42_ad',
        domain: '适应能力',
        standardGoal: '能手口一致点数 5~10 个物品并知道最后数到的数字代表总数，能做 6~9 片拼图。',
        methodTag: '蒙氏数与量对应',
        activityTitle: '数字找朋友 & 6片拼图挑战',
        durationMin: 15,
        props: '写有 1~5 的纸牌、小积木若干、6 片拼图',
        steps: [
          '翻出一张数字卡（如“4”），让宝宝边数边摆出刚好 4 块积木放在下面。',
          '独立完成 6~9 片拼图，学会先找角落平直边缘。'
        ],
        parentScript: '“这张卡上是数字 4，我们来给它找 4 块积木做朋友吧！”'
      },
      {
        id: 'std_42_lg',
        domain: '语言',
        standardGoal: '能流利清晰表达长句，会用“为什么”“怎么”提问，能复述小故事的起因和结果。',
        methodTag: '叙事复述引导',
        activityTitle: '三步绘本小主播',
        durationMin: 10,
        props: '宝宝读过 3 遍以上的绘本',
        steps: [
          '读完故事后引导用三个提示词复述：“一开始…后来…最后…”。',
          '家长故意把故事结局改错，让宝宝笑着纠正你并讲出正确版本。'
        ],
        parentScript: '“今天换你当小老师讲故事啦：一开始小猪怎么了？后来呢？”'
      },
      {
        id: 'std_42_sb',
        domain: '社会行为',
        standardGoal: '基本能独立如厕、穿脱裤子鞋袜，能遵守简单游戏规则并尝试表达情绪原因。',
        methodTag: '正面管教情绪表达',
        activityTitle: '说清楚“我不喜欢…” & 整理自己的玩具架',
        durationMin: 15,
        props: '玩具分类篮（积木篮、汽车篮、绘本架）',
        steps: [
          '给玩具篮贴上简笔画标签，让宝宝按分类把玩具各自送回家。',
          '练习社交语言：发生矛盾时不哭不打，试着说“我现在不想借，等我玩好给你”。'
        ],
        parentScript: '“积木回积木盒，小车回小车库！下次生气可以直接说出你的想法哦！”'
      }
    ]
  },
  {
    month: 48,
    shortLabel: '48月',
    label: '48月龄 (4周岁)',
    warningSign: '48月龄预警征：外人仍难以听懂其语言、不能与人眼神交流或参加规则游戏、大运动动作极度笨拙。',
    items: [
      {
        id: 'std_48_gm',
        domain: '大运动',
        standardGoal: '能单脚连续跳 3~5 次，能两脚交替平稳下楼梯，接抛球和跑跳变向动作协调。',
        methodTag: '感统综合体能',
        activityTitle: '单脚跳格子 & 两人拍球传递',
        durationMin: 20,
        props: '小篮球/弹力球、地面跳房子格',
        steps: [
          '在户外空地画简单格子，单脚跳 3 格再双脚落入休息格。',
          '家长和宝宝相距 2 米，试着先把球往地上拍弹一次弹到对方手里（击地传球）。'
        ],
        parentScript: '“球先亲一下地面，再弹到妈妈手里！准备接球！”'
      },
      {
        id: 'std_48_fm',
        domain: '精细运动',
        standardGoal: '能较端正握笔画出正方形、三角形与至少 3~4 个部位的人形（头/眼/腿等），能剪出圆形轮廓。',
        methodTag: '蒙氏几何画与剪纸',
        activityTitle: '剪圆形太阳 & 画全家福小人',
        durationMin: 15,
        props: '安全剪刀、白纸、彩笔',
        steps: [
          '在纸上画一个粗圆圈，教宝宝左手慢慢转动纸张、右手握剪刀剪出圆形。',
          '画爸爸妈妈和自己，提醒加上头发、眼睛、手和长长的腿。'
        ],
        parentScript: '“右手咔嚓剪，左手像方向盘一样慢慢转纸片，剪出大圆太阳！”'
      },
      {
        id: 'std_48_ad',
        domain: '适应能力',
        standardGoal: '能说出物品材质与反义词（如热/冷、重/轻），能按两种特征（如颜色+形状）分类并做简单规律排序。',
        methodTag: '蒙氏双维度分类',
        activityTitle: '红蓝圆方大分类 & 反义词接龙',
        durationMin: 15,
        props: '不同颜色与形状的积木/卡片',
        steps: [
          '提出双条件挑战：“请把‘红色的三角形’全部找出来！”。',
          '玩“相反国游戏”：我说大，你说——小！我说快，你说——慢！'
        ],
        parentScript: '“考验侦探眼力：只要红色的、而且必须是三角形的积木！”'
      },
      {
        id: 'std_48_lg',
        domain: '语言',
        standardGoal: '能完整讲述一件亲身经历或故事，正确使用时间词（昨天/今天/明天）和基本连词。',
        methodTag: '瑞吉欧叙事对话',
        activityTitle: '睡前“昨天-今天-明天”聊一聊',
        durationMin: 10,
        props: '无道具，睡前亲子对话',
        steps: [
          '引导宝宝用时间词聊天：“昨天我们去了哪里？今天幼儿园吃了什么？明天想去哪？”。',
          '一起给绘本编一个不一样的新结尾。'
        ],
        parentScript: '“回忆一下：昨天我们吃了饺子，今天发生了什么好玩的事呀？”'
      },
      {
        id: 'std_48_sb',
        domain: '社会行为',
        standardGoal: '能独立穿脱大部分衣物（区分鞋左右脚），懂得遵守规则和轮流合作，有明显同理心。',
        methodTag: '高瞻计划-执行-回顾',
        activityTitle: '穿鞋分左右 & 角色分工做美食',
        durationMin: 15,
        props: '鞋子、儿童安全钝刀/擀面杖、面团或水果拼盘',
        steps: [
          '教“弯腰亲亲鞋法”：两只鞋子摆在一起鞋尖微向内靠拢不会穿反。',
          '周末一起做饺子或水果沙拉，宝宝负责擀皮或摆盘，体验分工合作。'
        ],
        parentScript: '“两只小鞋头碰碰头亲一下再穿进去，就不会穿反啦！”'
      }
    ]
  },
  {
    month: 54,
    shortLabel: '54月',
    label: '54月龄 (4岁半)',
    warningSign: '54月龄预警征：完全不理解规则游戏、无法连续讲述简单事情、握笔或精细使用工具极度困难。',
    items: [
      {
        id: 'std_54_gm',
        domain: '大运动',
        standardGoal: '能单脚连续向前跳较长距离，能做连续原地拍球或开始尝试练习跳绳基础动作。',
        methodTag: '感统手眼协调',
        activityTitle: '连续拍皮球计数 & 袋鼠跳过障碍',
        durationMin: 20,
        props: '标准儿童小篮球、小障碍物',
        steps: [
          '站稳连续向下拍球，数一数一次不掉能连续拍几下（目标 5~10 下）。',
          '玩“跨栏跳”或用脚后跟接脚尖走直线保持平衡。'
        ],
        parentScript: '“手掌张开轻拍球顶部，我们来挑战连续拍 10 下不丢！”'
      },
      {
        id: 'std_54_fm',
        domain: '精细运动',
        standardGoal: '能模仿画出较为完整的三角形和菱形，熟练使用剪刀剪复杂图形，能开始熟练用儿童筷夹菜。',
        methodTag: '蒙氏夹物与写前准备',
        activityTitle: '筷子夹花生/红枣比赛 & 折纸小船',
        durationMin: 15,
        props: '儿童学习筷、大红枣/彩球、正方形折纸',
        steps: [
          '餐桌外玩“筷子搬运工”游戏，把碗里的大红枣夹到盘子里。',
          '手把手教宝宝边角对齐折出纸飞机或乌篷船。'
        ],
        parentScript: '“两根小筷子张开嘴巴夹紧红枣，稳稳送进盘子家里！”'
      },
      {
        id: 'std_54_ad',
        domain: '适应能力',
        standardGoal: '能认识常见时钟整点或星期概念，能进行 10 以内实物加减（多 1 个/少 1 个），能完成 12~20 片拼图。',
        methodTag: '蒙氏十进位启蒙',
        activityTitle: '实物“添1/拿走1”小商店游戏',
        durationMin: 15,
        props: '小饼干或积木 10 块、简易价签卡片',
        steps: [
          '摆 5 块积木，问“如果妈妈再给你 2 块，现在一共有几块呀？”。',
          '在真实纸质日历上一起圈出今天是星期几、还有几天周末。'
        ],
        parentScript: '“小商店原本有 4 颗草莓，卖掉 1 颗还剩几颗？数一数！”'
      },
      {
        id: 'std_54_lg',
        domain: '语言',
        standardGoal: '能按图片顺序编讲 4 格连环画故事，能认读一些常见生活中的汉字或标志（如出口、禁止）。',
        methodTag: '高瞻读写萌芽',
        activityTitle: '4张卡片排顺序编故事 & 认路标',
        durationMin: 15,
        props: '生活场景绘本/4格顺序卡片',
        steps: [
          '打乱 3~4 张有因果顺序的图片（如拿种子→浇水→发芽→开花），让宝宝排好再讲出来。',
          '散步时引导认识电梯“上/下”、商场“安全出口”等常见生活标志。'
        ],
        parentScript: '“这几张图顺序乱了，哪张最先发生？排好了给妈妈编个故事吧！”'
      },
      {
        id: 'std_54_sb',
        domain: '社会行为',
        standardGoal: '会主动安慰难过的同伴或家人，能自己整理书桌和次日衣物，玩桌游时能接受输赢规则。',
        methodTag: '正面管教抗挫力',
        activityTitle: '简单亲子桌游（飞行棋/记忆翻牌）',
        durationMin: 15,
        props: '儿童大富翁/记忆翻翻棋',
        steps: [
          '一起读懂简单规则：掷骰子走几步、输了不掀棋盘、赢了不嘲笑。',
          '如果宝宝输了难过，共情他的感受并示范“再来一局就能反超”。'
        ],
        parentScript: '“这局妈妈先到终点啦，我知道你有点遗憾，想再挑战一局吗？”'
      }
    ]
  },
  {
    month: 60,
    shortLabel: '60月',
    label: '60月龄 (5周岁)',
    warningSign: '60月龄预警征：情绪极度失控或完全孤僻退缩、语言逻辑混乱、无法完成任何简单规则与生活自理任务。',
    items: [
      {
        id: 'std_60_gm',
        domain: '大运动',
        standardGoal: '能较熟练地左右脚交替单脚跳，能尝试跳绳、拍球跑或骑两轮辅助轮/无辅助轮自行车。',
        methodTag: '感统体能进阶',
        activityTitle: '分解学跳绳 & 接弹跳小球',
        durationMin: 20,
        props: '儿童跳绳、网球/小弹力球',
        steps: [
          '先练“空手甩臂同时双脚轻跳”，再拿绳子甩过脚下定格迈过，最后连贯跳起来。',
          '往墙上扔网球再双手接住反弹球，提升反应速度。'
        ],
        parentScript: '“先摇一摇绳子听见‘啪’打地声，立刻双脚轻轻蹦过去！”'
      },
      {
        id: 'std_60_fm',
        domain: '精细运动',
        standardGoal: '能熟练用筷子夹菜，能画出包含 6 个以上身体细节的完整人形与场景，能尝试系活结或简单蝴蝶结。',
        methodTag: '蒙氏编织与细节书写',
        activityTitle: '学系鞋带蝴蝶结 & 对折剪对称剪纸',
        durationMin: 15,
        props: '双色粗绳（或带鞋带的鞋）、正方形彩纸、安全剪刀',
        steps: [
          '用两根不同颜色的绳子示范打交叉结、做两个“兔子耳朵”交叉打结。',
          '把彩纸对折后剪出半颗心或半棵松树，打开变成对称图案。'
        ],
        parentScript: '“先打个小交叉，竖起两只兔子耳朵抱一抱钻进去——变成蝴蝶结啦！”'
      },
      {
        id: 'std_60_ad',
        domain: '适应能力',
        standardGoal: '能理解“10 以内数的分与合”（如 5 可以分成 2 和 3），能认整点和半点，初步理解简单迷宫与对称。',
        methodTag: '蒙氏数的分合',
        activityTitle: '6颗棋子猜猜手心有几颗 & 走纸上迷宫',
        durationMin: 15,
        props: '6 颗围棋子/纽扣、迷宫图画纸',
        steps: [
          '总数 6 颗棋子，家长左手露 2 颗、右手握拳藏起来，问“右手里藏了几颗呀？”。',
          '让宝宝用手指先探路再拿水彩笔画出走出迷宫的路线。'
        ],
        parentScript: '“一共 6 颗棋子，桌上有 2 颗，猜猜妈妈握紧的手心里面藏了几颗？”'
      },
      {
        id: 'std_60_lg',
        domain: '语言',
        standardGoal: '能清楚流畅地表达想法并展开讨论，喜欢猜谜语和听长篇章故事，具备良好倾听和问答能力。',
        methodTag: '苏格拉底式对话',
        activityTitle: '猜生活谜语 & 一起编接龙故事',
        durationMin: 15,
        props: '无道具或绘本',
        steps: [
          '互相出生活特征谜语：“身上长着白毛、爱吃胡萝卜、长耳朵跳着走是谁？”。',
          '轮流每人说两句话共同编完一个奇幻小故事。'
        ],
        parentScript: '“轮到你给我出谜语啦，先说说它是什么颜色、在哪里能看到？”'
      },
      {
        id: 'std_60_sb',
        domain: '社会行为',
        standardGoal: '生活自理基本独立（洗漱穿衣、整理物品），懂礼貌与规则，能初步协商解决同伴小纠纷。',
        methodTag: '蒙氏家庭小管家',
        activityTitle: '独立睡前准备 & 每日天气小主播',
        durationMin: 10,
        props: '次日衣服、洗漱工具',
        steps: [
          '晚上由宝宝自己决定第二天穿哪套干净衣服并叠好放在床头。',
          '每天早上看看窗外天气，提醒家人今天要不要带伞或添衣。'
        ],
        parentScript: '“明天想穿哪套衣服呀？自己挑好摆在椅子上，明天起床就能直接穿！”'
      }
    ]
  },
  {
    month: 66,
    shortLabel: '66月',
    label: '66月龄 (5岁半)',
    warningSign: '66月龄预警征：注意力极度涣散难以安静听讲 5 分钟、对数字或文字毫无概念、社交退缩或攻击行为频繁。',
    items: [
      {
        id: 'std_66_gm',
        domain: '大运动',
        standardGoal: '能连续跳绳多个、接住较小弹跳球，跑步、急停、平衡与耐力达到幼小衔接前良好水平。',
        methodTag: '感统体能衔接',
        activityTitle: '连跳跳绳挑战 & 障碍接力跑',
        durationMin: 20,
        props: '跳绳、两个标志桶/矿泉水瓶',
        steps: [
          '计时 30 秒连续跳绳，记录每次进步（哪怕每次只多跳 2 个也大力鼓掌）。',
          '在空地绕矿泉水瓶“S 形”折返跑，练身体灵活变向。'
        ],
        parentScript: '“今天挑战突破昨天的 8 个，甩绳手腕小一点，跳起！”'
      },
      {
        id: 'std_66_fm',
        domain: '精细运动',
        standardGoal: '能较稳定地握笔临摹简单汉字/数字与复杂几何图形，手工折纸、串小珠等精细控制娴熟。',
        methodTag: '蒙氏控笔与折纸',
        activityTitle: '画线条迷宫 & 折纸小青蛙',
        durationMin: 15,
        props: '正方形折纸、铅笔/彩笔、迷宫图',
        steps: [
          '用正确三指握笔姿势走窄窄的线条迷宫，尽量不碰到边缘黑线。',
          '照着图示一步步把彩纸折成能按压跳起来的小青蛙。'
        ],
        parentScript: '“小铅笔沿中间窄小路开过去，尽量别撞到墙壁哦！”'
      },
      {
        id: 'std_66_ad',
        domain: '适应能力',
        standardGoal: '能理解 10 以内加减法应用、认识半点时间与常见人民币面额，有较强观察找不同与推理力。',
        methodTag: '蒙氏银行游戏生活化',
        activityTitle: '家庭小超市买东西算账 & 认半点钟',
        durationMin: 15,
        props: '几枚 1 元/5 元纸币或纸片、玩具时钟',
        steps: [
          '拿 10 元钱卡片买 3 元苹果和 4 元酸奶，让宝宝算算一共花多少、还找回几元。',
          '认识“长针指 6、短针过 3”就是 3 点半。'
        ],
        parentScript: '“牛奶 4 块钱、面包 5 块钱，你拿 10 块钱给老板，该找回几块钱呀？”'
      },
      {
        id: 'std_66_lg',
        domain: '语言',
        standardGoal: '能流畅复述较长故事并理解人物心情，能尝试自己用图画加简单符号/文字制作“小书”。',
        methodTag: '瑞吉欧自制小绘本',
        activityTitle: 'A4纸折一本自己的图画书',
        durationMin: 15,
        props: 'A4 纸 2 张、订书机、水彩笔',
        steps: [
          '把 A4 纸对折成 4 页小册子，让宝宝当小作者画一个连续冒险故事。',
          '由宝宝口述每页发生了什么，家长在空白处帮忙写上一句话配文并署上宝宝大名。'
        ],
        parentScript: '“你是今天的小作家兼插画师！告诉我第一页发生了什么，我帮你记下来！”'
      },
      {
        id: 'std_66_sb',
        domain: '社会行为',
        standardGoal: '具备初步时间观念与任务意识（如能按约定完成一项 10 分钟小任务），会友好合作与礼让。',
        methodTag: '高瞻自主规划',
        activityTitle: '自己制定周六上午小计划',
        durationMin: 10,
        props: '白纸、沙漏/小闹钟',
        steps: [
          '周六早上请宝宝在纸上画出今天想做的 3 件事（如：画画、去公园、帮洗水果）和顺序。',
          '用小闹钟设定 15 分钟，时间到自己停下并完成下一项，培养时间感。'
        ],
        parentScript: '“今天上午小管家！你想先玩哪一项、几点去公园？画出来我们照着做！”'
      }
    ]
  },
  {
    month: 72,
    shortLabel: '72月',
    label: '72月龄 (6周岁)',
    warningSign: '72月龄预警征：入学前仍不能专注完成 10~15 分钟桌面互动、无法与同龄人正常交流或存在明显运动协调障碍。',
    items: [
      {
        id: 'std_72_gm',
        domain: '大运动',
        standardGoal: '能熟练连续跳绳、单脚跳远、熟练奔跑避障和传接球，大肌肉控制与耐力接近小学入学要求。',
        methodTag: '综合体能素养',
        activityTitle: '跳绳计数赛 & 家庭羽毛球/丢沙包',
        durationMin: 20,
        props: '跳绳、软沙包或儿童短柄羽毛球拍',
        steps: [
          '练习正摇连续跳绳 20 个以上，或玩花样单脚交替跳绳。',
          '家长和宝宝一起抛接小沙包或轻打气球/软羽球，锻炼反应敏捷度。'
        ],
        parentScript: '“准备好了吗？今天我们挑战连跳 20 下！眼睛盯住前方保持节奏！”'
      },
      {
        id: 'std_72_fm',
        domain: '精细运动',
        standardGoal: '能熟练使用筷子与安全剪刀、独立系鞋带、正确三指执笔书写自己名字和数字。',
        methodTag: '幼小衔接手部准备',
        activityTitle: '写姓名卡片 & 精细折纸手工',
        durationMin: 15,
        props: '铅笔、田字格纸/小卡片、彩纸',
        steps: [
          '练习用正确握笔姿势写一写自己的名字、电话号码或倒计时日历数字。',
          '独立完成需要多步翻折的折纸（如千纸鹤或小盒子）。'
        ],
        parentScript: '“这是专属于你的书签卡片，工工整整写上你的名字送给好朋友吧！”'
      },
      {
        id: 'std_72_ad',
        domain: '适应能力',
        standardGoal: '能完成 20 以内简单实物加减或心算、看懂整点半点时钟、理解分类统计与简单图形守恒。',
        methodTag: '蒙氏趣味数学',
        activityTitle: '扑克牌“凑10点” & 家庭气象统计表',
        durationMin: 15,
        props: '1~9 的扑克牌、简易表格纸',
        steps: [
          '用 1~9 的扑克牌玩“凑 10 消消乐”：谁能找到两张加起来刚好等于 10 的牌就收走。',
          '记录这一周有几天晴天、几天阴雨天，画小柱状图比一比哪个多。'
        ],
        parentScript: '“我出 3，谁能找一张牌和我凑成 10？对啦，3 和 7 是好朋友！”'
      },
      {
        id: 'std_72_lg',
        domain: '语言',
        standardGoal: '能清楚表达完整复杂的观点并听懂长段指令，能自主指读简单绘本或根据插图创编完整故事。',
        methodTag: '自主阅读与表达',
        activityTitle: '“15分钟安静自主阅读 + 分享1句话”',
        durationMin: 15,
        props: '适龄桥梁书或科普绘本',
        steps: [
          '设好 15 分钟闹钟，家长和宝宝各自拿一本书并排安静阅读。',
          '结束后互相用 1 分钟分享：“我刚才看的那本书里最神奇的地方是…”。'
        ],
        parentScript: '“我们每人看 15 分钟书，结束后互相讲讲书里最有趣的一个发现！”'
      },
      {
        id: 'std_72_sb',
        domain: '社会行为',
        standardGoal: '能够独立整理个人书包文具、按时完成约定小任务，懂得集体规则、责任感与情绪自我调节。',
        methodTag: '幼小衔接独立管理',
        activityTitle: '自己收拾小书包 & 制定作息时间表',
        durationMin: 15,
        props: '小书包、水壶、手帕、作息图',
        steps: [
          '睡前由宝宝自己对照清单检查书包（水壶、纸巾、绘本），拉好拉链摆在门口。',
          '共同画一张图文作息表（几点起床、几点练跳绳、几点睡前阅读），自己打卡执行。'
        ],
        parentScript: '“小书包检查清单：水壶、纸巾、故事书齐了！拉好拉链明天自己背！”'
      }
    ]
  }
];

function matchStandardMonth(totalMonths) {
  const m = Number(totalMonths);
  if (isNaN(m) || m <= 12) return 12;
  if (m >= 72) return 72;
  let best = EARLY_ED_STAGES[0].month;
  let bestDiff = Math.abs(m - best);
  EARLY_ED_STAGES.forEach((st) => {
    const diff = Math.abs(m - st.month);
    if (diff < bestDiff) {
      bestDiff = diff;
      best = st.month;
    }
  });
  return best;
}

function getStageByMonth(month) {
  const target = Number(month);
  return EARLY_ED_STAGES.find((st) => st.month === target) || EARLY_ED_STAGES[0];
}

function filterStageItems({ month, domain, keyword, getVariants }) {
  const kw = String(keyword || '').trim().toLowerCase();
  if (kw) {
    const results = [];
    EARLY_ED_STAGES.forEach((st) => {
      st.items.forEach((item) => {
        if (domain && domain !== '全部' && item.domain !== domain) return;
        const extraVariants = typeof getVariants === 'function' ? getVariants(item, st.month) || [] : [];
        const variantHay = extraVariants
          .map((v) => `${v.activityTitle || ''} ${v.props || ''} ${v.parentScript || ''} ${(v.steps || []).join(' ')}`)
          .join(' ');
        const hay = [
          st.label,
          item.domain,
          item.standardGoal,
          item.methodTag,
          item.activityTitle,
          item.props,
          item.parentScript,
          (item.steps || []).join(' '),
          variantHay
        ]
          .join(' ')
          .toLowerCase();
        if (hay.includes(kw)) {
          // 若命中拓展玩法，记录对应变体索引方便直接展示命中的玩法
          let matchedVariantIdx = 0;
          for (let vi = 0; vi < extraVariants.length; vi++) {
            const v = extraVariants[vi];
            const vh = `${v.activityTitle || ''} ${v.props || ''} ${v.parentScript || ''} ${(v.steps || []).join(' ')}`.toLowerCase();
            if (vh.includes(kw)) {
              matchedVariantIdx = vi;
              break;
            }
          }
          results.push({
            ...item,
            stageMonth: st.month,
            stageLabel: st.shortLabel,
            matchedVariantIdx
          });
        }
      });
    });
    return results;
  }

  const stage = getStageByMonth(month);
  return (stage.items || [])
    .filter((item) => (!domain || domain === '全部' ? true : item.domain === domain))
    .map((item) => ({
      ...item,
      stageMonth: stage.month,
      stageLabel: stage.shortLabel
    }));
}

module.exports = {
  OFFICIAL_DOMAINS,
  EARLY_ED_STAGES,
  matchStandardMonth,
  getStageByMonth,
  filterStageItems
};
