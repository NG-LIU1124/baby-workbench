/**
 * 同一核心能力的多样化居家替补玩法库（促进儿童“迁移与泛化”）
 *
 * 设计原则：
 * 1. 核心发展目标不变，但为每个月龄段的五大能区提供 2 套额外居家玩法（连同标准库主玩法共 3 套）；
 * 2. 全部选用家里随手可得的日常物品（纸杯、保鲜盒、毛巾、勺子、袜子、抱枕等），老人一看就懂、照着就能玩；
 * 3. 提供大白话能区标签，降低老人带娃的理解门槛。
 */

const PLAIN_DOMAIN_MAP = {
  大运动: { icon: '🏃', plain: '🏃 动一动', short: '动一动' },
  精细运动: { icon: '✋', plain: '✋ 练小手', short: '练小手' },
  适应能力: { icon: '🧩', plain: '🧩 动脑筋', short: '动脑筋' },
  语言: { icon: '🗣️', plain: '🗣️ 学说话', short: '学说话' },
  社会行为: { icon: '🤝', plain: '🤝 爱自己做', short: '爱自己做' }
};

function getPlainDomainInfo(domain) {
  return PLAIN_DOMAIN_MAP[domain] || { icon: '✨', plain: `✨ ${domain || '亲子玩'}`, short: domain || '亲子玩' };
}

function getAgeBandKey(month) {
  const m = Number(month) || 18;
  if (m <= 18) return '12_18';
  if (m <= 27) return '21_27';
  if (m <= 36) return '30_36';
  if (m <= 54) return '42_54';
  return '60_72';
}

// 每个月龄段 × 五大能区 各配 2 套额外居家玩法（与标准库主玩法合为 3 套轮换）
const EXTRA_VARIANTS = {
  '12_18': {
    大运动: [
      {
        activityTitle: '抱枕小山坡跨步走',
        durationMin: 10,
        methodTag: '居家平衡练习',
        props: '沙发抱枕 2 个、宝宝最爱的毛绒玩具',
        steps: [
          '把两个抱枕平铺在客厅软垫上当“小山坡”，家长站在另一头举着玩具吸引宝宝。',
          '鼓励宝宝自己迈开腿跨过或爬过抱枕来拿玩具，走稳了就大声拍手夸奖。'
        ],
        parentScript: '“小熊在山坡那边等你呢，抬起小脚丫迈过来呀，哇好稳！”'
      },
      {
        activityTitle: '推小板凳送“快递”',
        durationMin: 10,
        methodTag: '下肢力量练习',
        props: '稳固小矮凳（或装了书的纸箱）、1 个小皮球',
        steps: [
          '把小皮球放在小凳子上，让宝宝双手扶着凳子往前推，把球“送”到客厅另一头。',
          '推到终点后引导宝宝弯腰蹲下把球拿给大人，再推回去。'
        ],
        parentScript: '“小快递员出发咯！稳稳推过去，送到奶奶手里啦，谢谢宝宝！”'
      }
    ],
    精细运动: [
      {
        activityTitle: '吸管插进塑料瓶',
        durationMin: 10,
        methodTag: '手指精准对准',
        props: '干净空矿泉水瓶 1 个、粗吸管或棉签 5 根',
        steps: [
          '示范用大拇指和食指捏住吸管，对准矿泉水瓶口插进去，听“啪嗒”掉到底的声音。',
          '把吸管递给宝宝一根一根往里塞，塞完一起倒出来再玩一遍。'
        ],
        parentScript: '“捏住小吸管，对准瓶子小嘴巴，进去啦！再来一根！”'
      },
      {
        activityTitle: '揭胶带解救小动物',
        durationMin: 10,
        methodTag: '拇食指捏拉',
        props: '纸胶带（或易撕美纹纸）、塑料小动物/积木 3 个',
        steps: [
          '用纸胶带把小玩具轻轻粘在餐椅桌面或茶几上，故意留一个小边角方便抓捏。',
          '让宝宝用小手指抠起胶带边、把胶带撕下来“救出”小玩具。'
        ],
        parentScript: '“小鸭子被粘住啦！宝宝用小手指捏住边边，用力一撕，救出来啦！”'
      }
    ],
    适应能力: [
      {
        activityTitle: '保鲜盒盖子配配对',
        durationMin: 10,
        methodTag: '大小匹配认知',
        props: '家里 2~3 个不同大小的干净保鲜盒与盖子',
        steps: [
          '把盒子和盖子分开摆在桌子上，让宝宝试着把大盖子盖到大盒子上、小盖子盖到小盒子上。',
          '盖错了不急着纠正，让宝宝自己发现“盖不上呀，换一个试试”。'
        ],
        parentScript: '“大盒子戴大帽子，小盒子戴小帽子，看看这个合不合适呀？”'
      },
      {
        activityTitle: '三个纸杯猜小饼干',
        durationMin: 10,
        methodTag: '专注与记忆',
        props: '2~3 个不透明纸杯、1 颗小溶豆或小积木',
        steps: [
          '当着宝宝的面把小积木盖在其中一个纸杯底下，先不动杯子，让宝宝立刻掀开找。',
          '熟练后轻轻左右换一下位置，引导宝宝盯着杯子掀开找出来。'
        ],
        parentScript: '“小积木躲进杯子房子里啦，宝宝猜猜在哪一个下面？掀开看看！”'
      }
    ],
    语言: [
      {
        activityTitle: '照镜子指认五官',
        durationMin: 10,
        methodTag: '生活听指互动',
        props: '家里镜子（或面对面坐着）',
        steps: [
          '抱着宝宝照镜子，指着宝宝鼻子说“这是鼻子”，再问“宝宝的眼睛在哪里？”。',
          '宝宝指对了立刻亲亲脸颊夸奖，再轮流指大人脸上的嘴巴、耳朵。'
        ],
        parentScript: '“宝宝的小鼻子在哪里呀？指对了！那奶奶的大眼睛在哪里呢？”'
      },
      {
        activityTitle: '水果篮子听名递东西',
        durationMin: 10,
        methodTag: '词汇听懂回应',
        props: '家里现成的苹果、香蕉、勺子、水杯等 3~4 样物品',
        steps: [
          '把 3 样常见东西摆在宝宝面前，慢速清晰地说“把苹果给爷爷”。',
          '宝宝递过来后重复说出名称“对啦，红苹果”，鼓励宝宝跟着发单音。'
        ],
        parentScript: '“苹果、香蕉、小勺子，宝宝能把香蕉递给我吗？哇真能干！”'
      }
    ],
    社会行为: [
      {
        activityTitle: '给小熊喂饭擦嘴巴',
        durationMin: 10,
        methodTag: '模仿与关爱',
        props: '毛绒小熊（或娃娃）、塑料小勺、干净纸巾',
        steps: [
          '抱着小熊说“小熊肚子饿啦”，示范拿小勺舀空气喂小熊吃一口。',
          '把小勺和纸巾交给宝宝，让宝宝模仿喂饭、给小熊擦擦嘴。'
        ],
        parentScript: '“小熊饿啦，宝宝拿小勺喂它吃一口吧！吃完拿纸巾擦擦小嘴巴！”'
      },
      {
        activityTitle: '唱着歌一起收玩具',
        durationMin: 10,
        methodTag: '规则与合作',
        props: '宝宝常玩的积木/玩具、收纳筐',
        steps: [
          '玩完玩具准备吃饭或出门前，大人先捡一块放进筐里，唱“玩具回家咯”。',
          '递一块给宝宝，拉着他一起把剩下的玩具逐个放进筐，每放一个就击掌。'
        ],
        parentScript: '“小积木困了要回箱子睡觉啦，我们一起送它们回家，击个掌！”'
      }
    ]
  },

  '21_27': {
    大运动: [
      {
        activityTitle: '客厅胶带走独木桥',
        durationMin: 15,
        methodTag: '平衡与步态',
        props: '美纹纸胶带（或地垫拼缝）',
        steps: [
          '在地上贴一条约 2 米长的直线当“独木桥”，示范张开双臂沿着线稳稳走过去。',
          '让宝宝跟着走，走完一次就假装掉进“小河”逗笑他，再重新挑战。'
        ],
        parentScript: '“张开小翅膀保持平衡，踩着这条独木桥慢慢走，千万别掉进水里哦！”'
      },
      {
        activityTitle: '追拍慢悠悠大气球',
        durationMin: 15,
        methodTag: '跑跳手眼协调',
        props: '充好气的气球 1 个（注意防破损误吞）',
        steps: [
          '把气球轻轻拍向空中，气球落得很慢，鼓励宝宝跑过去伸手把气球拍起来。',
          '也可以轮流你拍一下、我拍一下，边拍边数“1、2、3”。'
        ],
        parentScript: '“气球飞起来啦！快跑过去轻轻拍它一下，别让它落地哦！”'
      }
    ],
    精细运动: [
      {
        activityTitle: '小夹子夹袜子晾衣服',
        durationMin: 10,
        methodTag: '指尖捏力训练',
        props: '弹力较松的塑料衣夹 4 个、宝宝小袜子或纸板',
        steps: [
          '示范用拇指和食指捏开衣夹，夹在硬纸板边缘或小袜子上。',
          '让宝宝自己试着把夹子夹上去再逐个拔下来，锻炼手指力量。'
        ],
        parentScript: '“小夹子像小鳄鱼嘴巴，用力捏一下就张开啦，咬住小袜子！”'
      },
      {
        activityTitle: '剥橘子/剥煮鸡蛋小帮手',
        durationMin: 10,
        methodTag: '生活精细自理',
        props: '熟鸡蛋 1 个 或 皮松的砂糖橘 1 个',
        steps: [
          '大人先帮忙敲裂蛋壳或抠开橘子皮一角，把剩下的交给宝宝自己一点点剥干净。',
          '剥完后一起品尝自己剥好的食物，成就感满满。'
        ],
        parentScript: '“今天请宝宝当小帮手剥橘子皮，慢慢撕下来，哇自己剥的真甜！”'
      }
    ],
    适应能力: [
      {
        activityTitle: '水果袜子按颜色分家',
        durationMin: 10,
        methodTag: '颜色分类配对',
        props: '红黄蓝积木（或不同颜色的袜子/瓶盖）、2~3 个小碗',
        steps: [
          '在每个小碗里先放 1 个不同颜色的积木当“样板”。',
          '把剩下的混在一起，请宝宝把同颜色的送进同一个小碗里。'
        ],
        parentScript: '“红色小积木住红碗，蓝色住蓝碗，看看这块该送回哪个家呀？”'
      },
      {
        activityTitle: '袜子配对找双胞胎',
        durationMin: 10,
        methodTag: '视觉配对观察',
        props: '洗干净的 3~4 双花色明显的家庭袜子',
        steps: [
          '把几双袜子打乱铺在床上，拿起其中一只问宝宝“它的好朋友在哪里？”。',
          '宝宝找出一模一样的另一只后，一起把两只袜子叠成一团放进抽屉。'
        ],
        parentScript: '“这只小熊袜子孤单啦，帮它找一只长得一模一样的好朋友吧！”'
      }
    ],
    语言: [
      {
        activityTitle: '看家门口/窗外说完整短句',
        durationMin: 10,
        methodTag: '短句扩充表达',
        props: '无道具，窗边或小区散步时随时玩',
        steps: [
          '指着窗外或路上的事物问“你看，谁在干什么呀？”。',
          '如果宝宝只说“车车”，大人微笑扩充：“对，白色的汽车在马路上跑！”'
        ],
        parentScript: '“你看那只小狗在干什么呀？对啦，小狗在草地上跑呢！”'
      },
      {
        activityTitle: '家庭相册讲讲照片故事',
        durationMin: 10,
        methodTag: '回忆与表达',
        props: '手机里宝宝近期玩耍/吃饭的照片 3~4 张',
        steps: [
          '翻出前两天带娃去公园或吃水果的照片，问宝宝“这是谁？你在吃什么呀？”。',
          '顺着宝宝的话多问一句“好吃吗？还有谁在一起？”，鼓励多说几个词。'
        ],
        parentScript: '“哇，照片里宝宝在吃大西瓜呢！甜不甜呀？是谁陪你一起去的？”'
      }
    ],
    社会行为: [
      {
        activityTitle: '自己穿脱松紧裤小挑战',
        durationMin: 10,
        methodTag: '生活自理独立',
        props: '宽松松紧带裤子 1 条、小矮凳',
        steps: [
          '让宝宝坐在小凳子上，大人先帮着把裤脚套进脚踝，鼓励宝宝双手抓着裤腰自己往上拉。',
          '拉上去后立刻夸奖，不包办代替，慢慢建立“我能自己做”的自信。'
        ],
        parentScript: '“小脚丫钻进裤筒咯！两只小手抓紧裤腰，一二三往上提，太棒啦！”'
      },
      {
        activityTitle: '轮流搭积木学等待',
        durationMin: 10,
        methodTag: '轮流与规则感',
        props: '积木 8~10 块',
        steps: [
          '明确约定“宝宝放一块，然后轮到外婆放一块”，每次放之前大声说“现在轮到谁啦？”。',
          '帮宝宝在愉快的游戏里习惯“等别人一下”的社交规则。'
        ],
        parentScript: '“你放一块，我放一块，现在轮到宝宝咯！谢谢宝宝耐心等我！”'
      }
    ]
  },

  '30_36': {
    大运动: [
      {
        activityTitle: '垫子青蛙跳格子',
        durationMin: 15,
        methodTag: '双脚起跳落地',
        props: '客厅拼接地垫（或地上贴 4 个方框）',
        steps: [
          '把每块地垫当成一片荷叶，示范双脚并拢屈膝，像小青蛙一样“呱”一声跳到下一片。',
          '鼓励宝宝连续跳完 4 格，落地时稳稳站住不摔倒。'
        ],
        parentScript: '“小青蛙准备起跳！双脚并拢，呱——跳到下一片荷叶上啦！”'
      },
      {
        activityTitle: '滚球撞倒纸杯保龄球',
        durationMin: 15,
        methodTag: '瞄准与发力控制',
        props: '一次性纸杯 6 个、皮球 1 个',
        steps: [
          '把 6 个纸杯摆成三角形当保龄球瓶，让宝宝站在 1~2 米外把球滚出去撞倒纸杯。',
          '撞倒后让宝宝自己跑过去数数倒了几个，再重新摆好。'
        ],
        parentScript: '“瞄准前面的纸杯城堡，双手用力把球滚过去！哇撞倒了 4 个！”'
      }
    ],
    精细运动: [
      {
        activityTitle: '彩纸撕贴太阳与小树',
        durationMin: 15,
        methodTag: '双手协调撕贴',
        props: '废彩纸/传单、儿童固体胶、白纸 1 张',
        steps: [
          '教宝宝两只手捏住彩纸相反方向撕成小碎片，再在白纸上涂固体胶把碎纸贴成大树或花朵。',
          '撕纸非常锻炼指尖控制力，安全又好玩。'
        ],
        parentScript: '“左手往这边拉、右手往那边拉，嘶啦！涂点胶水贴成大树叶吧！”'
      },
      {
        activityTitle: '吸管串项链送妈妈',
        durationMin: 15,
        methodTag: '穿线手眼配合',
        props: '剪成小段的粗吸管（或大孔珠子）、鞋带 1 根',
        steps: [
          '在鞋带一端打个大结防止滑脱，让宝宝一手拿吸管段、一手拿硬鞋带头往里穿。',
          '穿满一串系起来当项链或手链，挂在大人脖子上拍照留念。'
        ],
        parentScript: '“小火车钻山洞咯！穿过一个红色、再穿一个蓝色，好漂亮的项链！”'
      }
    ],
    适应能力: [
      {
        activityTitle: '红蓝积木接龙排规律',
        durationMin: 10,
        methodTag: 'ABAB 逻辑推理',
        props: '两种颜色的积木/瓶盖各 5 个',
        steps: [
          '大人先按“红-蓝-红-蓝”排好 4 个，停下来问宝宝“下一个应该放什么颜色呀？”。',
          '熟练后升级成“大-小-大-小”或“筷子-勺子-筷子-勺子”继续玩。'
        ],
        parentScript: '“红、蓝、红、蓝……小侦探猜猜看，下一个轮到哪个颜色排队啦？”'
      },
      {
        activityTitle: '厨房小餐具 1~5 点数',
        durationMin: 10,
        methodTag: '一一对应数感',
        props: '小碗 3 个、小勺子或大红枣/水果块 5 个',
        steps: [
          '让宝宝一边用手指点着水果一边慢速数“1、2、3”，做到手口一致。',
          '再给宝宝下任务：“请给爸爸碗里拿 2 块苹果，给妈妈拿 3 块”。'
        ],
        parentScript: '“点一个数一个：1、2、3！真准！现在请帮我数 2 块苹果放进碗里吧！”'
      }
    ],
    语言: [
      {
        activityTitle: '睡前“今天最开心的一件事”',
        durationMin: 10,
        methodTag: '连贯叙事表达',
        props: '无道具，睡前或晚饭后聊天',
        steps: [
          '大人先示范说一件自己今天开心的事，再问宝宝“你今天最开心的是什么呀？”。',
          '用“然后呢？”“你当时心里怎么想的？”轻柔引导，不打断宝宝组织语言。'
        ],
        parentScript: '“我今天最开心的是和你一起滑滑梯，你呢？滑下去的时候感觉怎么样呀？”'
      },
      {
        activityTitle: '猜谜语：描述特征猜物品',
        durationMin: 10,
        methodTag: '理解与抽象表达',
        props: '家里常见物品（牙刷、雨伞、香蕉等）',
        steps: [
          '大人用 2~3 句话描述一个日常物品但不说名字，比如“黄黄的、弯弯的、剥皮才能吃”，让宝宝猜。',
          '猜对后换宝宝出题描述，大人故意猜错逗宝宝开心纠正。'
        ],
        parentScript: '“每天早上起床都要拿它刷刷牙齿，白白的泡沫香喷喷，猜猜是什么？”'
      }
    ],
    社会行为: [
      {
        activityTitle: '家里“小超市”买菜付钱',
        durationMin: 15,
        methodTag: '角色扮演社交',
        props: '几样水果/零食、几张小纸片当“钱”',
        steps: [
          '轮流当售货员和顾客，练习说“你好，请问苹果怎么卖？”“给你钱”“谢谢，欢迎下次再来”。',
          '在过家家里自然学会礼貌用语和与人交流。'
        ],
        parentScript: '“老板你好，我想买两个橘子，请问多少钱呀？谢谢老板，再见！”'
      },
      {
        activityTitle: '餐前小帮手摆筷子擦桌子',
        durationMin: 10,
        methodTag: '家庭责任感',
        props: '小抹布、家里人的筷子/勺子',
        steps: [
          '开饭前请宝宝负责给每位家人发一双筷子或一张纸巾，并把小桌子擦一擦。',
          '全家坐下时特意感谢宝宝的帮忙，强化归属感与主动做事的习惯。'
        ],
        parentScript: '“今天的小值日生真利落，帮爷爷奶奶都摆好勺子了，全家都谢谢你！”'
      }
    ]
  },

  '42_54': {
    大运动: [
      {
        activityTitle: '单脚金鸡独立大比拼',
        durationMin: 10,
        methodTag: '核心稳定控制',
        props: '无道具，客厅空地即可',
        steps: [
          '大人和宝宝面对面抬起一只脚站立，一起大声数数看谁坚持的时间更长。',
          '左右脚轮流练习，熟练后可以试着闭眼 2 秒增加趣味。'
        ],
        parentScript: '“一、二、三、四、五！哇宝宝单脚站了 5 秒钟还没晃，换另一只脚试试！”'
      },
      {
        activityTitle: '原地拍球数数挑战',
        durationMin: 15,
        methodTag: '手眼节奏拍球',
        props: '弹性适中的小皮球 1 个',
        steps: [
          '教宝宝五指自然张开、用手腕轻压拍球，先从拍 1 下接住开始，再逐步连拍 3~5 下。',
          '每次破自己的记录就记下来，给宝宝满满的成就感。'
        ],
        parentScript: '“手掌像小碗一样轻轻往下压，1、2、3！哇今天连续拍了 3 下！”'
      }
    ],
    精细运动: [
      {
        activityTitle: '安全剪刀沿线剪小纸条',
        durationMin: 15,
        methodTag: '握剪控线训练',
        props: '圆头儿童安全剪刀、画好粗直线/波浪线的废纸',
        steps: [
          '提醒大拇指朝上握剪刀，先剪短直线（一刀剪断），熟练后再沿波浪线慢慢拐弯剪。',
          '剪下来的纸条可以折成小蛇或贴成面条画。'
        ],
        parentScript: '“大拇指朝上看天花板，顺着这条粗黑线慢慢往前剪，稳稳的真好看！”'
      },
      {
        activityTitle: '筷子夹花生/棉球大搬家',
        durationMin: 15,
        methodTag: '握笔前手部肌力',
        props: '儿童练习筷、两个小碗、小纸团或大块水果/棉球',
        steps: [
          '把 8~10 个揉好的小纸团放在左碗，请宝宝用筷子一个个夹到右碗里。',
          '比一比 1 分钟能搬运几个，既练用筷子又为以后握笔写字打基础。'
        ],
        parentScript: '“小筷子夹紧纸团，稳稳送到右边小碗里，哇一下就夹起来啦！”'
      }
    ],
    适应能力: [
      {
        activityTitle: '扑克牌比大小与凑 5',
        durationMin: 15,
        methodTag: '数感与逻辑',
        props: '扑克牌 1~5（挑出 A~5 共 20 张）',
        steps: [
          '每人翻一张牌，让宝宝数牌上的花色图案，说出哪张大、大几个。',
          '熟练后一起找“哪两张牌加起来正好是 5”，在游戏中建立加减概念。'
        ],
        parentScript: '“你翻的是 4，我翻的是 2，谁的比较多呀？4 和 1 凑一起正好是 5！”'
      },
      {
        activityTitle: '找不同：家里物品记忆挑战',
        durationMin: 10,
        methodTag: '观察力与工作记忆',
        props: '茶几上任意 4~5 件小物品（钥匙、杯子、积木、笔等）',
        steps: [
          '让宝宝仔细看 10 秒钟记住桌上的东西，然后闭上眼睛，大人悄悄拿走 1 件。',
          '宝宝睁眼立刻说出“少了什么”，熟练后可以加到 6 件轮流出题。'
        ],
        parentScript: '“睁开眼睛看看，小侦探发现桌子上哪件东西偷偷溜走啦？”'
      }
    ],
    语言: [
      {
        activityTitle: '四格故事接龙：接下来发生什么',
        durationMin: 15,
        methodTag: '想象与逻辑讲述',
        props: '任意绘本或口头编故事',
        steps: [
          '大人先开个头：“有一天，一只小猫捡到一把神奇的雨伞……”，请宝宝接下一句。',
          '你一句我一句把故事编完，多肯定宝宝天马行空的想法。'
        ],
        parentScript: '“小猫撑开神奇雨伞竟然飞上天啦！然后它在云朵上遇到了谁呢？”'
      },
      {
        activityTitle: '反义词快问快答',
        durationMin: 10,
        methodTag: '词汇拓展思维',
        props: '无道具，走路或坐车时随时玩',
        steps: [
          '大人说一个词（大、高、快、热、开心），宝宝快速说出相反的词（小、矮、慢、冷、难过）。',
          '也可以轮流换宝宝出题考大人，玩起来笑声不断。'
        ],
        parentScript: '“我说大象大，你说蚂蚁——小！我说冬天冷，你说夏天——热！”'
      }
    ],
    社会行为: [
      {
        activityTitle: '情绪天气预报：说说今天的心情',
        durationMin: 10,
        methodTag: '情绪识别表达',
        props: '纸笔（可画太阳/乌云/小雨表情）',
        steps: [
          '聊一聊今天什么时候心里是“大太阳”（开心），什么时候有点“小乌云”（生气或委屈）。',
          '教宝宝用语言说出感受，而不是靠哭闹表达，大人也分享自己的心情。'
        ],
        parentScript: '“刚才积木倒了你心里有点小乌云对不对？深呼吸两下，我们想想怎么解决。”'
      },
      {
        activityTitle: '自己整理小书包/明日衣物',
        durationMin: 10,
        methodTag: '计划与独立性',
        props: '宝宝小背包或明天要穿的衣裤袜子',
        steps: [
          '睡前一起核对明天要带的水杯、纸巾或要穿的衣服，由宝宝自己叠好放床边。',
          '完成后给宝宝一个大拥抱，肯定他越来越像大哥哥/大姐姐。'
        ],
        parentScript: '“明天出门要带水杯、帽子和小手帕，小管家自己检查一下装进包里吧！”'
      }
    ]
  },

  '60_72': {
    大运动: [
      {
        activityTitle: '客厅跳绳入门：甩绳跨跳练习',
        durationMin: 15,
        methodTag: '手脚协同节拍',
        props: '儿童软跳绳（或长毛巾）',
        steps: [
          '先不急着连跳，让宝宝双手摇绳把绳甩到脚前停住，再双脚轻轻跨跳过去。',
          '节奏稳了再尝试连续跳 3~5 个，注意保护膝盖在软垫或户外平地跳。'
        ],
        parentScript: '“手腕轻轻往前甩，绳子碰到地面立刻双脚起跳，节奏越来越稳啦！”'
      },
      {
        activityTitle: '左右手交替接抛小沙包',
        durationMin: 15,
        methodTag: '双侧协调反应',
        props: '小沙包（或揉成团的干净厚袜子）',
        steps: [
          '站在 2 米外互相抛接袜子球，熟练后尝试抛起来拍一下手再稳稳接住。',
          '也可以挑战单手接球，提升反应速度与专注力。'
        ],
        parentScript: '“眼睛盯紧小沙包，抛起来拍一下手再接住！哇接得真稳！”'
      }
    ],
    精细运动: [
      {
        activityTitle: '折一架会飞的纸飞机比赛',
        durationMin: 15,
        methodTag: '对称折叠控手',
        props: 'A4 废纸 2 张',
        steps: [
          '一步步示范对折、角对齐、用手指甲压平折痕，让宝宝自己跟着折出一架纸飞机。',
          '折好后一起站在客厅一头试飞，比比谁的飞机飞得更直更远。'
        ],
        parentScript: '“两个尖角对齐中线，用小手指把折痕压得平平的，准备试飞咯！”'
      },
      {
        activityTitle: '看图画迷宫走通小路线',
        durationMin: 15,
        methodTag: '控笔与空间规划',
        props: '白纸、彩笔',
        steps: [
          '大人随手在纸上画一条弯弯曲曲的小路（从“小兔”通到“胡萝卜”），让宝宝用彩笔沿着路中间画线不碰边。',
          '既锻炼控笔稳定性，又培养专注耐心。'
        ],
        parentScript: '“帮小兔子顺着小路走回家吃胡萝卜，笔尖稳稳的尽量别碰到路边哦！”'
      }
    ],
    适应能力: [
      {
        activityTitle: '家庭购物小账本（10以内加减）',
        durationMin: 15,
        methodTag: '生活数学应用',
        props: '家里的水果零食、便利贴写上 1~5 元价格',
        steps: [
          '给宝宝 10 个“硬币”（可用积木或扑克牌代替），请他挑选两样东西并算出总共花了几元、还剩几元。',
          '把数学融进真实生活，孩子理解得最快。'
        ],
        parentScript: '“苹果 3 元、酸奶 4 元，一共要付几元呀？给你 10 元应该找回几元呢？”'
      },
      {
        activityTitle: '看家里时钟认整点与半点',
        durationMin: 10,
        methodTag: '时间观念建立',
        props: '家里挂钟或画个简易纸钟面',
        steps: [
          '指着钟面告诉宝宝“短针指着数字就是几点”，结合晚饭 6 点、睡觉 9 点建立时间感。',
          '每天晚饭前请宝宝当“报时员”大声播报现在几点啦。'
        ],
        parentScript: '“小小报时员，看看短针指着几、长针指着 12？对啦，现在正好 7 点！”'
      }
    ],
    语言: [
      {
        activityTitle: '绘本复述小主播',
        durationMin: 15,
        methodTag: '结构化表达',
        props: '宝宝读熟的一本绘本',
        steps: [
          '读完一本熟绘本后，合上书或只看图，请宝宝当“小老师”把故事从头到尾讲给爷爷奶奶听。',
          '重点夸奖他讲清了“谁、去了哪儿、发生了什么、最后怎么解决的”。'
        ],
        parentScript: '“今天换宝宝当小主播给我讲故事吧，我坐好认真听咯！”'
      },
      {
        activityTitle: '词语接龙大闯关',
        durationMin: 10,
        methodTag: '词汇量与反应',
        props: '无道具，散步或饭后全家一起玩',
        steps: [
          '大人说“苹果”，宝宝用“果”接“果汁”，大人再用“汁”或同音字接下去（允许谐音降低难度）。',
          '全家轮流接龙，孩子为了赢会主动调动大量词汇。'
        ],
        parentScript: '“苹果——果汁——纸巾——金色！哇你想的这个词太厉害啦！”'
      }
    ],
    社会行为: [
      {
        activityTitle: '制定周末小计划表',
        durationMin: 10,
        methodTag: '时间规划与自律',
        props: '白纸、彩笔',
        steps: [
          '和宝宝一起商量明天上午、下午想做的 3 件事（如踢球、画画、帮洗水果），用画图写下来。',
          '每完成一件让宝宝自己打勾，体验守约和自我管理的快乐。'
        ],
        parentScript: '“明天上午你想先玩积木还是先去公园？咱们画下来，做完一个打一个勾！”'
      },
      {
        activityTitle: '桌面小游戏学输赢心态',
        durationMin: 15,
        methodTag: '抗挫折与规则意识',
        props: '飞行棋 / 五子棋 / 猜拳石头剪刀布',
        steps: [
          '不故意放水，认真按规则玩几局，大人输了时示范大度说“你真棒，我下局再来！”。',
          '宝宝输了不开心时先共情再鼓励，帮他建立输得起、不放弃的好心态。'
        ],
        parentScript: '“这局你差一点就赢了！输了有点难过很正常，我们击个掌再来一局！”'
      }
    ]
  }
};

/**
 * 获取某项标准能力对应的全部居家玩法（主玩法 + 2套替补玩法 = 3套）
 */
function getPracticeVariants(stdItem, stageMonth) {
  if (!stdItem) return [];
  const primary = {
    variantIdx: 0,
    variantTotal: 3,
    activityTitle: stdItem.activityTitle,
    durationMin: stdItem.durationMin || 10,
    methodTag: stdItem.methodTag || '居家早教',
    props: stdItem.props || '',
    steps: stdItem.steps || [],
    parentScript: stdItem.parentScript || ''
  };
  const band = getAgeBandKey(stageMonth);
  const extras = (EXTRA_VARIANTS[band] && EXTRA_VARIANTS[band][stdItem.domain]) || [];
  const all = [primary].concat(
    extras.map((ex, i) => ({
      variantIdx: i + 1,
      variantTotal: 1 + extras.length,
      ...ex
    }))
  );
  return all.map((v) => ({ ...v, variantTotal: all.length }));
}

/**
 * 按种子选择一个玩法，并将玩法字段合并到能力项上
 */
function applyPracticeVariant(stdItem, stageMonth, seed) {
  const variants = getPracticeVariants(stdItem, stageMonth);
  if (variants.length === 0) return stdItem;
  const idx = Math.abs(Number(seed) || 0) % variants.length;
  const chosen = variants[idx];
  const plainInfo = getPlainDomainInfo(stdItem.domain);
  return {
    ...stdItem,
    activityTitle: chosen.activityTitle,
    durationMin: chosen.durationMin,
    methodTag: chosen.methodTag,
    props: chosen.props,
    steps: chosen.steps,
    parentScript: chosen.parentScript,
    variantIdx: chosen.variantIdx,
    variantTotal: chosen.variantTotal,
    variantLabel: `玩法 ${chosen.variantIdx + 1}/${chosen.variantTotal}`,
    allVariantTitles: variants.map((v) => v.activityTitle),
    plainDomain: plainInfo.plain,
    plainDomainShort: plainInfo.short
  };
}

module.exports = {
  PLAIN_DOMAIN_MAP,
  getPlainDomainInfo,
  getPracticeVariants,
  applyPracticeVariant
};
