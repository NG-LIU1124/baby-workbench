/**
 * 分阶段英文启蒙儿歌互动库（1~6岁，共4个发展阶段 29 首启蒙主题）
 * 根据宝宝当前月龄自动匹配每日推荐互动歌单，提供亲子配合动作、核心词汇与陪玩指南
 */

const SSS_STAGES = [
  {
    key: 'stage1',
    shortLabel: '1~1.5岁',
    label: '阶段1 · 1~1.5岁（韵律感知与亲子律动）',
    minMonth: 0,
    maxMonth: 18,
    summary: '语速极慢、重复度高，配合抚触、躲猫猫和摇篮安抚建立英语语感'
  },
  {
    key: 'stage2',
    shortLabel: '1.5~2.5岁',
    label: '阶段2 · 1.5~2.5岁（身体动作与生活指令）',
    minMonth: 18,
    maxMonth: 30,
    summary: '结合洗漱、收玩具、身体部位和动物叫声，用全身动作（TPR）听懂指令'
  },
  {
    key: 'stage3',
    shortLabel: '2.5~4岁',
    label: '阶段3 · 2.5~4岁（数字颜色与趣味问答）',
    minMonth: 30,
    maxMonth: 48,
    summary: '引入数字 1~10、颜色天气和“Do you like...”句型，诱导自然开口接唱'
  },
  {
    key: 'stage4',
    shortLabel: '4~6岁',
    label: '阶段4 · 4~6岁（自然拼读、星期与方位）',
    minMonth: 48,
    maxMonth: 72,
    summary: '字母音素（Phonics）、星期表达、方位介词和复杂动作指令，衔接自主阅读'
  }
];

const SSS_SONGS = [
  // ================= 阶段1：1~1.5岁（6首） =================
  {
    id: 'sss_1_1',
    stageKey: 'stage1',
    title: 'Twinkle Twinkle Little Star',
    zhTitle: '一闪一闪亮晶晶',
    scene: '洗澡睡前',
    durationMin: 3,
    playCountHint: '睡前循环 2 遍',
    devFocus: '舒缓韵律感知、精细手指张合',
    keyLyrics: [
      { en: 'Twinkle, twinkle, little star,', zh: '一闪一闪亮晶晶，', action: '双手高举，十指一张一合学星星闪烁' },
      { en: 'How I wonder what you are!', zh: '好想知道你是什么呀！', action: '摊开双手歪头做“好奇”表情' }
    ],
    targetWords: 'star, high, sky',
    playTip: '关灯后作为固定睡前曲播放，轻拍宝宝后背打节拍，帮宝宝建立“听到这首歌就该睡觉”的条件反射。'
  },
  {
    id: 'sss_1_2',
    stageKey: 'stage1',
    title: 'Peekaboo, I Love You',
    zhTitle: '躲猫猫，我爱你',
    scene: '玩耍绘本',
    durationMin: 3,
    playCountHint: '陪玩连放 2~3 遍',
    devFocus: '客体永久性、目光对视与安全感',
    keyLyrics: [
      { en: 'Peekaboo! Where is baby? I see you!', zh: '躲猫猫！宝宝在哪里？我看到你啦！', action: '用双手或小纱巾挡住脸，说完猛地掀开微笑对视' },
      { en: 'Big hug! Mommy and Daddy love you!', zh: '大大抱抱！爸爸妈妈爱你！', action: '张开双臂轻轻抱住宝宝亲一下脸颊' }
    ],
    targetWords: 'peekaboo, see you, love you',
    playTip: '1岁左右宝宝百玩不厌！轮流用纱巾盖住家长和宝宝的小脸，在笑声中自然记住 peekaboo。'
  },
  {
    id: 'sss_1_3',
    stageKey: 'stage1',
    title: 'Open Shut Them',
    zhTitle: '张开小手合起来',
    scene: '玩耍绘本',
    durationMin: 3,
    playCountHint: '日常互动 2 遍',
    devFocus: '手部精细张合、大与小/快与慢对比',
    keyLyrics: [
      { en: 'Open, shut them! Open, shut them!', zh: '张开手，握紧拳！张开手，握紧拳！', action: '面对面带着宝宝双手用力张开再握拳' },
      { en: 'Give a little clap, clap, clap!', zh: '轻轻拍拍手，拍、拍、拍！', action: '一起拍手 3 下，再做“大和小”手势对比' },
      { en: 'Tickle up to your chin!', zh: '小手指慢慢往上爬，挠挠小下巴！', action: '手指从宝宝肚子慢慢往上爬到下巴挠痒痒' }
    ],
    targetWords: 'open, shut, clap, big, small',
    playTip: '手指谣互动好曲！不需要看视频，家长带着做手指张合和挠痒痒动作，宝宝很快自己伸手跟着握拳。'
  },
  {
    id: 'sss_1_4',
    stageKey: 'stage1',
    title: 'Row Row Row Your Boat',
    zhTitle: '划呀划呀划小船',
    scene: '玩耍绘本',
    durationMin: 3,
    playCountHint: '亲子摇摆 2 遍',
    devFocus: '前庭觉摇摆平衡、节奏感',
    keyLyrics: [
      { en: 'Row, row, row your boat, gently down the stream.', zh: '划呀划呀划小船，轻轻顺着小溪漂。', action: '和宝宝面对面坐地垫拉着双手，前后像划船一样晃动' },
      { en: 'Merrily, merrily, life is but a dream!', zh: '开开心心摇啊摇，就像美梦一样甜！', action: '加快一点摇摆节奏，最后笑着把宝宝轻轻抱倒在软垫上' }
    ],
    targetWords: 'row, boat, stream, gentle',
    playTip: '超好用的情绪切换歌，划船摇晃刺激前庭发育，还可以临时加入小动物拟声逗笑宝宝。'
  },
  {
    id: 'sss_1_5',
    stageKey: 'stage1',
    title: 'Mary Had a Little Lamb',
    zhTitle: '玛丽有只小羊羔',
    scene: '玩耍绘本',
    durationMin: 3,
    playCountHint: '磨耳朵 2~3 遍',
    devFocus: '动物认知、舒缓旋律与节奏跟拍',
    keyLyrics: [
      { en: 'Mary had a little lamb, little lamb, little lamb.', zh: '玛丽有只小羊羔，小羊羔，小羊羔。', action: '抱起小羊玩偶或指着绘本里的小羊轻轻摇晃' },
      { en: 'Its fleece was white as snow!', zh: '它的羊毛像雪一样白！', action: '摸摸宝宝柔软的小手或白毛巾感受 soft & white' }
    ],
    targetWords: 'lamb, little, white, snow, school',
    playTip: '鹅妈妈经典慢速童谣，旋律轻柔好听，非常适合早起或下午玩耍时作为英语熏听背景曲。'
  },
  {
    id: 'sss_1_6',
    stageKey: 'stage1',
    title: 'The Bath Song',
    zhTitle: '快乐洗澡歌',
    scene: '洗澡睡前',
    durationMin: 3,
    playCountHint: '洗澡时放 1~2 遍',
    devFocus: '身体部位初识、洗澡合作配合',
    keyLyrics: [
      { en: "Let's wash your hair, wash your hands and feet!", zh: '我们来洗洗头发、洗洗小手和小脚丫！', action: '打上泡泡依次轻轻揉洗宝宝头发、手掌和脚丫' },
      { en: 'Splash, splash in the warm water!', zh: '在温水里哗啦哗啦拍水花！', action: '用手掌轻轻拍水花逗宝宝开心' }
    ],
    targetWords: 'wash, hair, feet, splash',
    playTip: '如果宝宝偶尔抗拒洗头洗澡，提前打开洗澡儿歌边唱边指认身体部位，能明显减少哭闹。'
  },

  // ================= 阶段2：1.5~2.5岁（9首） =================
  {
    id: 'sss_2_1',
    stageKey: 'stage2',
    title: 'Wheels on the Bus',
    zhTitle: '巴士上的轮子转呀转',
    scene: '户外散步',
    durationMin: 4,
    playCountHint: '乘车/日常放 2~3 遍',
    devFocus: '交通工具认知、肢体大幅度模仿',
    keyLyrics: [
      { en: 'The wheels on the bus go round and round.', zh: '巴士的轮子转呀转。', action: '两只手腕握拳互相绕圈转动' },
      { en: 'The horn on the bus goes beep, beep, beep!', zh: '巴士的喇叭嘀嘀响！', action: '轻按宝宝小鼻子叫 beep, beep, beep' },
      { en: 'The doors on the bus go open and shut!', zh: '巴士的车门开了又关！', action: '双臂像自动门一样打开再合上' }
    ],
    targetWords: 'bus, round, beep, open, shut',
    playTip: '坐安全座椅或出门推车时的安抚好帮手！每段换一个动作（雨刷 swish、车门 open and shut）。'
  },
  {
    id: 'sss_2_2',
    stageKey: 'stage2',
    title: 'Head Shoulders Knees and Toes',
    zhTitle: '头、肩膀、膝盖和脚趾',
    scene: '玩耍绘本',
    durationMin: 3,
    playCountHint: '互动 2 遍（先慢后快）',
    devFocus: '身体部位指认、听指令反应速度',
    keyLyrics: [
      { en: 'Head, shoulders, knees and toes, knees and toes!', zh: '头、肩膀、膝盖和脚趾！', action: '双手依次摸头、拍肩、拍膝盖、弯腰摸脚趾' },
      { en: 'Eyes and ears and mouth and nose!', zh: '眼睛、耳朵、嘴巴和鼻子！', action: '依次用食指点点脸上对应的五官' }
    ],
    targetWords: 'head, shoulders, knees, toes, eyes, nose',
    playTip: '第一遍慢速帮宝宝摸对部位，第二遍加快节奏一起大笑做动作，身体部位词记得飞快。'
  },
  {
    id: 'sss_2_3',
    stageKey: 'stage2',
    title: 'Clean Up Song',
    zhTitle: '收玩具之歌',
    scene: '玩耍绘本',
    durationMin: 2,
    playCountHint: '每次收玩具放 1~2 遍',
    devFocus: '生活秩序感、听懂收玩具指令',
    keyLyrics: [
      { en: 'Time to tidy up! Put the toys away!', zh: '收玩具时间到啦，把玩具放回原位！', action: '拍手做准备收拾的起手势，引导宝宝一起动手' },
      { en: 'Blocks in the box, books on the shelf!', zh: '积木进盒子，绘本放回书架！', action: '和宝宝一人拿一块积木放进收纳筐，放完击掌夸奖' }
    ],
    targetWords: 'clean up, tidy up, put away',
    playTip: '把“要收玩具了”变成一首欢快的信号歌，比家长喊十遍“快收玩具”管用得多！'
  },
  {
    id: 'sss_2_4',
    stageKey: 'stage2',
    title: 'This Is the Way',
    zhTitle: '每天早晨这样做',
    scene: '起床洗漱',
    durationMin: 3,
    playCountHint: '早起洗漱放 1~2 遍',
    devFocus: '早起自理习惯（洗脸、刷牙、穿衣）',
    keyLyrics: [
      { en: 'This is the way we wash our face, wash our face.', zh: '我们就这样洗洗脸。', action: '双手捧水状在脸上画圈搓洗' },
      { en: 'This is the way we brush our teeth, so early in the morning.', zh: '我们就这样刷刷牙，在清晨一大早。', action: '拿牙刷刷牙时同步跟着节奏示范' }
    ],
    targetWords: 'wash face, comb hair, brush teeth, get dressed',
    playTip: '早起赖床或不爱刷牙时打开它，把刷牙穿衣变成跟着节奏过关的小游戏。'
  },
  {
    id: 'sss_2_5',
    stageKey: 'stage2',
    title: 'Old MacDonald Had a Farm',
    zhTitle: '老麦克唐纳有个农场',
    scene: '玩耍绘本',
    durationMin: 4,
    playCountHint: '日常磨耳朵 2 遍',
    devFocus: '动物名称与英文拟声词（moo/oink/quack）',
    keyLyrics: [
      { en: 'Old MacDonald had a farm, E-I-E-I-O!', zh: '老麦克唐纳有个农场，咿呀咿呀哦！', action: '拿着农场动物玩具或指动物绘本拍手打拍子' },
      { en: 'With a moo-moo here and a moo-moo there!', zh: '这里哞哞叫，那里哞哞叫！', action: '学小牛 moo、小猪 oink、小鸭 quack 的叫声' }
    ],
    targetWords: 'cow, pig, duck, sheep, moo, quack',
    playTip: '宝宝最喜欢模仿动物叫声！每唱到一种动物就把对应小玩偶跳出来给宝宝看。'
  },
  {
    id: 'sss_2_6',
    stageKey: 'stage2',
    title: "If You're Happy",
    zhTitle: '如果感到幸福你就拍拍手',
    scene: '玩耍绘本',
    durationMin: 3,
    playCountHint: '日常互动 2 遍',
    devFocus: '情绪认知（happy/angry/sleepy）与动作响应',
    keyLyrics: [
      { en: "If you're happy and you know it, clap your hands!", zh: '如果你很开心，就拍拍手！', action: '大笑拍手 2 下' },
      { en: 'Feel angry? Stomp! Feel sleepy? Take a nap!', zh: '生气就跺跺脚，困了就闭眼打哈欠！', action: '和宝宝一起做夸张的表情动作：鼓腮跺脚、抱紧安抚、伸懒腰' }
    ],
    targetWords: 'happy, angry, clap, stomp, sleepy',
    playTip: '除了“开心拍手”，还可以自由拓展 angry 跺脚、scared 抱抱和 sleepy 睡觉，很适合教情绪词！'
  },
  {
    id: 'sss_2_7',
    stageKey: 'stage2',
    title: 'Ocean Family Swim',
    zhTitle: '海洋家庭游游歌',
    scene: '户外散步',
    durationMin: 3,
    playCountHint: '陪玩连放 2 遍',
    devFocus: '家庭成员称呼（baby/mommy/daddy/grandma）',
    keyLyrics: [
      { en: 'Little baby, Mommy, and Daddy swim together!', zh: '小宝宝、妈妈、爸爸一起游呀游！', action: '用拇指食指做小嘴巴，再换成手掌、整条手臂比大小' },
      { en: 'Grandma, Grandpa! Swim fast and big hug!', zh: '奶奶和爷爷来啦！快游过去抱一抱！', action: '越往后动作幅度越大，最后一起跑起来拥抱大笑' }
    ],
    targetWords: 'baby, mommy, daddy, grandma, grandpa',
    playTip: '用手指→手掌→整条手臂的大小变化来演示家庭成员，结尾追逐拥抱宝宝笑翻天。'
  },
  {
    id: 'sss_2_8',
    stageKey: 'stage2',
    title: 'Brush Your Teeth',
    zhTitle: '刷刷小牙齿',
    scene: '起床洗漱',
    durationMin: 2,
    playCountHint: '早晚刷牙各放 1 遍',
    devFocus: '刷牙日常指令（up/down/left/right）与独立洗漱习惯',
    keyLyrics: [
      { en: 'Brush up and down, brush left and right!', zh: '上上下下刷一刷，左左右右刷一刷！', action: '手握牙刷左右上下轻柔示范刷牙节奏' },
      { en: 'Open wide! Clean and shiny teeth!', zh: '张大嘴巴！把小牙齿刷得亮晶晶！', action: '跟着节奏引导宝宝配合刷门牙和后槽牙' }
    ],
    targetWords: 'brush, teeth, up, down, left, right',
    playTip: '宝宝抗拒刷牙的救星！每天早晚固定打开刷牙儿歌，2 分钟刚好刷满标准时长。'
  },
  {
    id: 'sss_2_9',
    stageKey: 'stage2',
    title: 'This Is the Way We Get Dressed',
    zhTitle: '每天这样穿衣服',
    scene: '起床洗漱',
    durationMin: 2,
    playCountHint: '早起穿衣放 1 遍',
    devFocus: '穿衣词汇（shirt/pants/socks/shoes）与生活自理',
    keyLyrics: [
      { en: 'Put on your shirt, then put on your pants!', zh: '先穿上小上衣，再穿上小裤子！', action: '边说边帮宝宝把小胳膊伸进袖子，鼓励自己拉衣角' },
      { en: 'Socks on your feet, shoes ready to go!', zh: '小脚套上袜子，穿好鞋子准备出发！', action: '伸出小脚丫一起套袜子、穿小鞋' }
    ],
    targetWords: 'get dressed, shirt, pants, socks, shoes',
    playTip: '早上穿衣服拖拉或抗拒时放一遍，把穿衣分解成跟着节奏闯关的小任务，宝宝配合度大增。'
  },

  // ================= 阶段3：2.5~4岁（8首） =================
  {
    id: 'sss_3_1',
    stageKey: 'stage3',
    title: 'One Little Finger',
    zhTitle: '一根小手指',
    scene: '玩耍绘本',
    durationMin: 3,
    playCountHint: '日常互动 2 遍',
    devFocus: '指物指令（point up/down）、身体部位精准对应',
    keyLyrics: [
      { en: 'Point up high, point down low!', zh: '伸出食指指向上面，再指向下面！', action: '伸出右手食指分别指向天花板和地板' },
      { en: 'Touch your head! Touch your nose and chin!', zh: '点点你的头！点点鼻子和下巴！', action: '每次停顿半秒让宝宝抢答并点到对应部位' }
    ],
    targetWords: 'finger, up, down, nose, chin, foot',
    playTip: '互动时可以故意停顿半秒说“Touch your...”，看宝宝能不能抢先大声喊出 Head 或 Nose！'
  },
  {
    id: 'sss_3_2',
    stageKey: 'stage3',
    title: 'Do You Like Funny Foods?',
    zhTitle: '你喜欢这些食物吗？',
    scene: '吃饭喝水',
    durationMin: 3,
    playCountHint: '餐前/点心时放 2 遍',
    devFocus: '食物词汇与 Yes, I do / No, I don’t 问答句型',
    keyLyrics: [
      { en: 'Do you like broccoli? Yes, I do!', zh: '你喜欢西兰花吗？是的，我喜欢！', action: '点头比赞说 Yes, I do' },
      { en: 'What about silly food mixes? No, thank you!', zh: '那奇怪的食物混搭呢？哈哈，不要不要！', action: '摇手做夸张搞怪表情说 No, yucky!' }
    ],
    targetWords: 'like, broccoli, ice cream, donut, pizza, yucky',
    playTip: '吃饭时可以改编着问宝宝：“Do you like tomato?”，把奇怪搭配的搞笑玩法用到餐桌上！'
  },
  {
    id: 'sss_3_3',
    stageKey: 'stage3',
    title: 'Five Little Monkeys',
    zhTitle: '五只小猴子床上跳',
    scene: '洗澡睡前',
    durationMin: 3,
    playCountHint: '睡前/数字启蒙 2 遍',
    devFocus: '5 到 1 倒数减法思维、跳跃动作',
    keyLyrics: [
      { en: 'Five little monkeys jumping on the bed!', zh: '五只小猴子在床上蹦蹦跳！', action: '伸出 5 根手指在另一只手掌上蹦跳' },
      { en: 'One fell off and bumped his head!', zh: '一只摔下来撞到头啦！', action: '收起 1 根手指并摸摸自己额头说 Ouch' },
      { en: 'No more monkeys jumping on the bed!', zh: '不许再有小猴子在床上跳啦！', action: '摇着食指学医生阿姨认真说 No more!' }
    ],
    targetWords: 'five, four, three, two, one, jumping, bed',
    playTip: '边唱边收手指，是教 2.5~4 岁宝宝理解“减少 1 个”和倒数最有趣的方法。'
  },
  {
    id: 'sss_3_4',
    stageKey: 'stage3',
    title: 'Rain Rain Go Away',
    zhTitle: '雨呀雨呀快走开',
    scene: '户外散步',
    durationMin: 3,
    playCountHint: '下雨天/出门前放 2 遍',
    devFocus: '天气表达与家人称呼练习',
    keyLyrics: [
      { en: 'Rain, rain, go away. Come again another day.', zh: '雨呀雨呀快走开，改天再来下吧。', action: '十指颤动从上往下模仿下雨，再挥手赶走雨滴' },
      { en: 'Little baby wants to play!', zh: '小宝贝想出去玩呀！', action: '指指宝宝做想去玩耍的表情' }
    ],
    targetWords: 'rain, go away, play, sunny',
    playTip: '窗外下雨不能去公园时打开这首歌，顺便把 baby 换成宝宝的小名和爸爸妈妈！'
  },
  {
    id: 'sss_3_5',
    stageKey: 'stage3',
    title: 'Hello!',
    zhTitle: '你好歌（情绪与问候）',
    scene: '起床洗漱',
    durationMin: 2,
    playCountHint: '每天早起第 1 遍',
    devFocus: '日常打招呼与表达身体感受',
    keyLyrics: [
      { en: 'Good morning! Hello! How are you today?', zh: '早安！你好！今天感觉怎么样呀？', action: '早起笑着和宝宝握手挥手' },
      { en: 'I feel great! Ready to play!', zh: '我觉得超棒！准备好去玩啦！', action: '竖起大拇指或高举双手转圈，也可以演演 hungry / tired' }
    ],
    targetWords: 'hello, how are you, good, great, hungry, tired',
    playTip: '非常适合当作每天早上“开机问候仪式”，轮流对答问候与感受词。'
  },
  {
    id: 'sss_3_6',
    stageKey: 'stage3',
    title: 'Put On Your Shoes',
    zhTitle: '快把鞋子穿上',
    scene: '起床洗漱',
    durationMin: 3,
    playCountHint: '出门穿衣穿鞋放 1~2 遍',
    devFocus: '衣物名称与出门准备指令表达',
    keyLyrics: [
      { en: 'Put on your shoes and zip up your jacket!', zh: '穿上小鞋子，拉好外套拉链！', action: '拿着宝宝的鞋子和外套配合节奏穿戴好' },
      { en: "Hat on! Ready? Let's go outside!", zh: '戴好帽子！准备好了吗？我们出门吧！', action: '穿戴好装备击掌推门出发' }
    ],
    targetWords: 'put on, shoes, jacket, scarf, hat, hurry up',
    playTip: '出门穿鞋拖拖拉拉时一放这首歌，立刻变成“在音乐结束前穿好装备”的小挑战赛！'
  },
  {
    id: 'sss_3_7',
    stageKey: 'stage3',
    title: 'Walking Walking',
    zhTitle: '走呀走，跳呀跳',
    scene: '户外散步',
    durationMin: 3,
    playCountHint: '客厅/户外跑跳 2 遍',
    devFocus: '核心高频动词（walk/hop/run/stop）全身反应',
    keyLyrics: [
      { en: 'Walk slowly, then hop three times!', zh: '先慢慢走几步，再原地蹦三下！', action: '慢走几步再双脚蹦三下' },
      { en: 'Run in place... Freeze and stop!', zh: '原地小碎步快跑……定格停住！', action: '原地快跑，听到 Stop 立刻像木头人一样定格' }
    ],
    targetWords: 'walk, hop, run, stop, tiptoe, jump',
    playTip: '能量消耗神器！下雨天不能出门时在客厅地垫跟着跑跳定格，10分钟开心又练平衡。'
  },
  {
    id: 'sss_3_8',
    stageKey: 'stage3',
    title: 'Apples & Bananas',
    zhTitle: '苹果和香蕉（元音趣味变音歌）',
    scene: '吃饭喝水',
    durationMin: 3,
    playCountHint: '吃水果/点心时放 1~2 遍',
    devFocus: '水果词汇（apple/banana）与英语 5 个元音趣味辨音启蒙',
    keyLyrics: [
      { en: 'I like to eat apples and bananas!', zh: '我喜欢吃苹果和香蕉！', action: '做出大口咬苹果和剥香蕉吃的夸张动作' },
      { en: 'Try silly vowel sounds: A, E, I, O, U!', zh: '跟着玩五个元音变声小游戏！', action: '夸张拉长嘴型模仿不同元音发声，逗宝宝大笑感知语音变化' }
    ],
    targetWords: 'eat, apple, banana, like',
    playTip: '超经典的英语语感游戏！吃水果时放一遍，夸张的元音变调能让宝宝笑得停不下来。'
  },

  // ================= 阶段4：4~6岁（6首） =================
  {
    id: 'sss_4_1',
    stageKey: 'stage4',
    title: 'The Phonics Song (ABC)',
    zhTitle: '自然拼读字母歌',
    scene: '玩耍绘本',
    durationMin: 4,
    playCountHint: '每天磨耳朵 1~2 遍',
    devFocus: '26个字母音素（Letter Sounds）与代表词汇',
    keyLyrics: [
      { en: 'Letter A says /æ/, as in apple!', zh: '字母 A 发 /æ/ 音，就像 apple 苹果！', action: '比出咬苹果动作并拉长重读字母发音 /æ/' },
      { en: 'Letter B says /b/, as in ball!', zh: '字母 B 发 /b/ 音，就像 ball 皮球！', action: '拍拍球发出清晰的爆破音 /b/' }
    ],
    targetWords: 'apple, ball, cat, dog, elephant',
    playTip: '4 岁后引入自然拼读的黄金入门歌，区别于传统字母名歌，重点让孩子熟悉每个字母的发音。'
  },
  {
    id: 'sss_4_2',
    stageKey: 'stage4',
    title: 'Days of the Week',
    zhTitle: '星期歌',
    scene: '起床洗漱',
    durationMin: 2,
    playCountHint: '每天早上看日历放 1 遍',
    devFocus: '星期一到星期日英文顺序与时间认知',
    keyLyrics: [
      { en: 'Sunday, Monday, Tuesday, Wednesday, Thursday, Friday, Saturday!', zh: '星期日、星期一、星期二、星期三、星期四、星期五、星期六！', action: '用手指着家里日历逐格点数并说出今天是星期几' }
    ],
    targetWords: 'Monday, Tuesday, Friday, Sunday',
    playTip: '每天早饭后翻看日历时唱一遍，顺便问一句“Today is Wednesday!”。'
  },
  {
    id: 'sss_4_3',
    stageKey: 'stage4',
    title: "How's the Weather?",
    zhTitle: '今天天气怎么样？',
    scene: '户外散步',
    durationMin: 3,
    playCountHint: '出门前放 1~2 遍',
    devFocus: '天气句型问答与形容词（sunny/rainy/windy/snowy）',
    keyLyrics: [
      { en: "Look out the window! How's the weather today?", zh: '看看窗外！今天天气怎么样呀？', action: '一起走到窗边或阳台上往外张望' },
      { en: 'Sunny, rainy, windy, or cloudy?', zh: '是晴天、雨天、大风还是多云呢？', action: '双手在头顶画个大太阳或学风吹呼呼摇摆' }
    ],
    targetWords: 'weather, sunny, rainy, cloudy, windy, snowy',
    playTip: '每天早起拉开窗帘时的固定小仪式：先用英文问天气，再让宝宝大声回答！'
  },
  {
    id: 'sss_4_4',
    stageKey: 'stage4',
    title: 'Shapes Around Us',
    zhTitle: '生活中的形状歌（圆/方/三角）',
    scene: '玩耍绘本',
    durationMin: 4,
    playCountHint: '日常互动 2 遍',
    devFocus: '基础几何图形认知（circle/square/triangle）与手指画形',
    keyLyrics: [
      { en: "Let's draw a big circle in the air!", zh: '我们在空中画一个大圆形吧！', action: '双手举过头顶围成一个大圆圈，或用手指在空中画圆' },
      { en: 'Can you spot a square or triangle at home?', zh: '你能在家里找到正方形或三角形吗？', action: '和宝宝一起在客厅指认挂钟、绘本、积木等对应形状' }
    ],
    targetWords: 'circle, square, triangle, diamond, find',
    playTip: '边听边在客厅玩“找形状大冒险”，把抽象几何图形和家里实物立刻联系起来！'
  },
  {
    id: 'sss_4_5',
    stageKey: 'stage4',
    title: 'Left and Right Action Dance',
    zhTitle: '左右手脚律动挑战',
    scene: '户外散步',
    durationMin: 3,
    playCountHint: '亲子体能游戏 2 遍',
    devFocus: '左右侧方位分辨（right/left arm & leg）与身体控制',
    keyLyrics: [
      { en: 'Step forward, step back, and turn around!', zh: '往前一步、退后一步，原地转个圈！', action: '全家人手拉手围成圈一起前进、后退、转圈' },
      { en: 'Shake your right hand, then your left foot!', zh: '甩甩右手，再抬抬左脚！', action: '一边甩动对应手脚一边保持单腿平衡' }
    ],
    targetWords: 'in, out, turn around, right, left',
    playTip: '超欢乐的周末全家体能操，帮 4~6 岁孩子在游戏中分清左右手脚。'
  },
  {
    id: 'sss_4_6',
    stageKey: 'stage4',
    title: 'Goodbye Song (See You Later, Alligator)',
    zhTitle: '再见歌（待会儿见，小鳄鱼）',
    scene: '洗澡睡前',
    durationMin: 2,
    playCountHint: '结束英语互动/入园告别 1 遍',
    devFocus: '礼貌告别韵律与押韵语感（later/alligator）',
    keyLyrics: [
      { en: 'Bye-bye! Time to say goodbye!', zh: '拜拜，挥挥手说再见！', action: '用力挥手道别' },
      { en: 'See you later, alligator! In a while, crocodile!', zh: '待会儿见，短吻鳄！过会儿见，大鳄鱼！', action: '用双臂比出大鳄鱼嘴巴咔嚓咬一下微笑结束' }
    ],
    targetWords: 'goodbye, see you later, alligator, crocodile',
    playTip: '适合作为每天英语时间结束或送幼儿园门口告别时的专属仪式曲，地道押韵超好听。'
  }
];

function matchSssStage(totalMonths) {
  const m = Number(totalMonths);
  if (isNaN(m) || m < 18) return SSS_STAGES[0];
  if (m < 30) return SSS_STAGES[1];
  if (m < 48) return SSS_STAGES[2];
  return SSS_STAGES[3];
}

function getDailySssPlaylist(totalMonths, daySeed) {
  const stage = matchSssStage(totalMonths);
  const pool = SSS_SONGS.filter((s) => s.stageKey === stage.key);
  if (pool.length <= 3) return pool;
  const seed = Math.abs(Number(daySeed) || 0);
  const picked = [];
  const used = new Set();
  // 使用连续滑动窗口（步长1），避免 6 首曲目时步长 2 只能在两组之间死循环
  for (let i = 0; i < 3; i++) {
    const item = pool[(seed + i) % pool.length];
    if (!used.has(item.id)) {
      used.add(item.id);
      picked.push(item);
    }
  }
  pool.forEach((item) => {
    if (picked.length < 3 && !used.has(item.id)) {
      used.add(item.id);
      picked.push(item);
    }
  });
  return picked;
}

function filterSssSongs({ stageKey, scene, keyword }) {
  const kw = String(keyword || '').trim().toLowerCase();
  return SSS_SONGS.filter((s) => {
    if (!kw && stageKey && stageKey !== 'all' && s.stageKey !== stageKey) return false;
    if (scene && scene !== '全部' && s.scene !== scene) return false;
    if (kw) {
      const hay = [
        s.title,
        s.zhTitle,
        s.scene,
        s.devFocus,
        s.targetWords,
        s.playTip,
        (s.keyLyrics || []).map((l) => `${l.en} ${l.zh}`).join(' ')
      ]
        .join(' ')
        .toLowerCase();
      if (!hay.includes(kw)) return false;
    }
    return true;
  });
}

function getSssSongById(id) {
  return SSS_SONGS.find((s) => s.id === id) || null;
}

module.exports = {
  SSS_STAGES,
  SSS_SONGS,
  matchSssStage,
  getDailySssPlaylist,
  filterSssSongs,
  getSssSongById
};
