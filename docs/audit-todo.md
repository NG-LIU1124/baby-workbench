# 启蒙页（早教与启蒙）用户视角审计清单

> 审计范围：`miniprogram/pages/learn/` 及强关联的 `learningPlan.js`、`sssAudioTracker.js`、`knowledge.js`、`storage.js`
> 审计方式：静态代码走查 + 用户操作链路还原（只审计、未改业务代码）
> 建议修复顺序：先清 P0（每批 2~3 条），再按主题分批处理 P1 与 P2。

---

## P0（严重 Bug）

- [x] **1. 后台「正在磨耳朵」悬浮条字段名错配，曲名恒显示占位、累计时长空白，点「停止」未等入库即刷新**
  - **文件路径**：`miniprogram/pages/learn/learn.js`、`miniprogram/pages/learn/learn.wxml`
  - **大致位置**：`learn.js` L297、L367-L376、L388-L397；`learn.wxml` L11-L17
  - **问题**：`learn.js` 往 `bgPlayback` 写入的是 `title / zhTitle`，缺少 `songTitle` 与 `todayText`，而 `learn.wxml` 读取的是 `bgPlayback.songTitle` 和 `bgPlayback.todayText`，导致后台播放时曲名永远回退显示「英文儿歌」、今日累计时长空白；且点击「停止」触发 `onStopBgAudio` 时未 `await sssTracker.syncToRecords({ flushStop: true })` 就调用 `loadLearnData()`，刚播完的磨耳朵分钟数不会立即计入页面统计。
  - **建议改法**：`bgPlayback` 补齐 `songTitle: meta.songTitle || meta.title || ''` 与 `todayText: meta.todayText || '00:00'`（同步更新初始 `data`）；将 `onStopBgAudio` 改为 `async`，先 `await sssTracker.syncToRecords({ flushStop: true })` 再刷新页面并提示已停止。

- [x] **2. 从「去今日陪玩 / 去今日英语」标记掌握会直接清空启蒙页全部已掌握记录与复盘周期**
  - **文件路径**：`miniprogram/pages/knowledge/knowledge.js`（关联 `miniprogram/services/storage.js`、`miniprogram/pages/learn/learn.js`）
  - **大致位置**：`knowledge.js` L223-L235、L680-L699、L889-L921；`storage.js` L1914-L1936；`learn.js` L184-L189
  - **问题**：`storage.getRawLearningMastery()` 返回的是 `{ rawMastery, achievedIds }` 包装对象，但 `knowledge.js` 的 `onShow` 直接当扁平对象读取 `rawMastery.early_ed / sss / phrase`，结果永远为空且丢弃 `lastReviewAt`、`reviewCycleDays`。家长从启蒙页进入陪玩/英语页并标记任意一项「已掌握/听熟/听懂」时，`saveLearningMastery` 会把残缺对象覆写到本地和云端，导致此前全部已掌握项与上次复盘记录瞬间丢失。
  - **建议改法**：在 `knowledge.js` 中改为解构 `{ rawMastery, achievedIds } = storage.getRawLearningMastery()`，统一通过 `normalizeMastery(rawMastery, achievedIds)` 初始化并保留 `early_ed / sss / phrase / lastReviewAt / reviewCycleDays` 全部字段后再保存。

- [x] **3. 英语口语掌握度在两页使用两套互不相交的 ID，启蒙页复盘的「已听懂口语」永远为 0**
  - **文件路径**：`miniprogram/pages/knowledge/knowledge.js`、`miniprogram/utils/learningPlan.js`（关联 `miniprogram/utils/knowledge.js`、`miniprogram/utils/enlightenment.js`）
  - **大致位置**：`knowledge.js` L869-L881、L908-L917；`learningPlan.js` L331-L353、L423；`utils/knowledge.js` L526-L565；`enlightenment.js` L158-L178
  - **问题**：启蒙页本身不提供口语单条标掌握入口，家长只能在「去今日英语」里点击「标听懂」，该操作写入 `mastery.phrase` 的是 `ENGLISH_GUIDES` 的 ID（如 `en_song_1`、`en_talk_1`）；而启蒙页阶段复盘调用的 `buildPhraseSchedule` 读取的是 `ENGLISH_PHRASES` 的 ID（`p_1`~`p_16`）。两套 ID 完全不相交，导致家长标过的口语在启蒙页「已掌握数」和「7/15日复盘」中永远看不到。
  - **建议改法**：统一两处口语的唯一 ID 体系（或让 `buildPeriodReview` 直接兼容/汇总 `ENGLISH_GUIDES` 已掌握条目并与 `ENGLISH_PHRASES` 建立映射），确保「去今日英语」与启蒙页复盘计数双向一致。

- [x] **4. 5 个底部弹窗全部在外层绑定 `catchtouchmove="noop"` 且未用 `<scroll-view>`，真机小屏或长辈模式下无法滚动、底部按钮被截断**
  - **文件路径**：`miniprogram/pages/learn/learn.wxml`（关联 `miniprogram/pages/learn/learn.wxss`、`miniprogram/app.wxss`）
  - **大致位置**：`learn.wxml` L494-L759；`learn.wxss` L1197-L1200；`app.wxss` L203-L212
  - **问题**：「7日/15日阶段复盘」以及「记早教 / 记绘本 / 记英语 / 记新词」均用 `<view class="modal-mask" catchtouchmove="noop">` 包裹普通 `<view class="modal-sheet">`。微信真机下父级 `catchtouchmove` 会拦截内层滑动，导致内容超出 82vh 时（复盘长列表、英语 7 项表单、长辈模式）无法下滑，底部「复制复盘报告 / 完成本次复盘」「保存记录」按钮完全点不到。
  - **建议改法**：参照已修复的 `family.wxml`（L219-L298），将遮罩层与内容层拆为兄弟节点，弹窗主体改用 `<scroll-view scroll-y="{{true}}">` 滚动，并把提交/复盘操作按钮固定在底部安全区。

- [x] **5. 「7日复盘」与顶部「本周启蒙概览」时间窗口打架，会算出「活跃天数 8/7 天」并在首日误报「满7天可复盘」**
  - **文件路径**：`miniprogram/utils/learningPlan.js`、`miniprogram/pages/learn/learn.js`
  - **大致位置**：`learningPlan.js` L406-L433、L503-L510、L521；`learn.js` L638-L645、L778-L786、L928-L939
  - **问题**：① 启蒙页顶部概览和 7 天趋势图按「含今日共 7 个自然日」统计（`startOfLocalDay(now) - 6 * 86400000` 至今日末），而 `buildPeriodReview` 使用滚动小时 `now - periodDays * DAY_MS` 且未截断未来时间，导致从概览条点进 7 日复盘后两处次数/时长不一致，跨越 8 个自然日时复盘报告甚至会出现「活跃天数：8/7 天」；② 从未复盘的新用户 `lastReviewAt === 0` 被直接算为 `daysSinceReview = 999 >= 7`，刚记第 1 条记录就高亮误报「满7天可复盘」。
  - **建议改法**：将 `buildPeriodReview` 统一改为自然日起止窗口 `[startOfLocalDay(now) - (periodDays - 1) * DAY_MS, startOfLocalDay(now) + DAY_MS)`；当 `lastReviewAt === 0` 时改按首条启蒙记录距今天数达到周期门槛再判定 `reviewDue`。

---

## P1（核心体验）

- [x] **6. 英语趋势图「每日目标虚线」定位基准错位，达标绿柱反画在虚线下方或虚线压住星期文字**
  - **文件路径**：`miniprogram/pages/learn/learn.wxml`、`miniprogram/pages/learn/learn.wxss`
  - **大致位置**：`learn.wxml` L363-L406；`learn.wxss` L779-L801、L825-L835、L891-L900
  - **问题**：`.trend-goal-line` 的 `bottom: {{englishTrend.goalPct}}%` 是相对整个 `.trend-chart-stage`（包含上方数值、中间柱体与下方星期栏，共约 `160rpx`）定位，而柱子实际只占中间 `84rpx`（30天为 `76rpx`）且底部被星期栏抬高约 `40rpx`。导致刚好达标（如 20/20 分钟）的绿柱顶端远低于虚线，而高时长日出现时虚线会横穿底部星期标签。
  - **建议改法**：将目标虚线改为绝对定位在与柱体容器（`.trend7-bar-wrap / .trend30-bar-wrap`）等高对齐的独立图层中，或按柱体实际底部偏移与高度换算 `bottom` 值。

- [x] **7. 每次进页全量串行拉取 2,000 条全类型记录，久用易丢历史绘本/词本且缺少 SWR、并发保护与空/离线提示**
  - **文件路径**：`miniprogram/pages/learn/learn.js`（关联 `miniprogram/services/storage.js`）
  - **大致位置**：`learn.js` L325-L378、L413-L445、L549、L669、L955；`storage.js` L1344-L1358
  - **问题**：① 每次 `onShow` 无节流串行调用 `bootstrap()` → `listRecords()` 拉取全类型 2,000 条记录（含高频喂奶/尿布/睡眠），使用数月后低频的绘本图鉴与开口小词本会被挤出上限而静默丢失；② 缺请求序号 `_loadSeq` 防并发乱序覆盖，首屏无快照秒开（加载前 `babyAgeText` 为空导致头部闪现 ` · 今日 0 分钟`）；③ 未建家庭或离线快照时无任何提示，点击「+ 记早教」直接报错；④ 0 月龄宝宝因 `this._totalMonths || 18` 误按 18 月龄排课。
  - **建议改法**：改为按 `early_ed / reading / english` 三类并行按需拉取，并优先用 `getHomeSnapshot()` 做 SWR 首屏渲染；参考 `family.js` 补齐 `_loadSeq`、未建家庭引导与离线只读条；月龄兜底改用 `this._totalMonths != null ? this._totalMonths : 18`。

- [x] **8. 表单提交、快捷重读与批量删词缺少防连点锁和数值边界校验，且允许选择未来日期**
  - **文件路径**：`miniprogram/pages/learn/learn.js`、`miniprogram/pages/learn/learn.wxml`
  - **大致位置**：`learn.js` L892-L915、L1291-L1452；`learn.wxml` L629-L639、L672-L683、L722-L733
  - **问题**：① `submitEarlyEd / submitReading / submitEnglish / submitSpokenWord / quickLogReading` 均无防重入锁和提交中 loading，弱网双击会写入重复云端记录；② 时长输入 `0` 会被 `|| 15` 静默改成 `15`，输入超大数值无上限校验会把趋势图压扁；③ 三个 `<picker mode="date">` 未设 `end="{{todayStr}}"`，误选未来日期后记录不会计入本周统计与趋势图；④ 批量删词（`onDeleteSpokenWord`）串行多条更新无 loading 提示。
  - **建议改法**：所有写入/删除方法加 `_submitting` 锁与 loading 反馈；时长（如 1~300 分钟）与本数（如 1~50 本）增加显式范围校验提示；日期选择器统一增加 `end="{{todayStr}}"`。

- [x] **9. 三大 Tab 明细默认范围与筛选语义割裂，点能区/点趋势柱子不易察觉联动结果**
  - **文件路径**：`miniprogram/pages/learn/learn.js`、`miniprogram/pages/learn/learn.wxml`
  - **大致位置**：`learn.js` L690-L700、L820-L828、L986-L995；`learn.wxml` L52-L64、L120-L128、L278-L286、L448-L456
  - **问题**：① 早教与英语明细默认「仅看今日」，而绘本明细默认「全部历史」且无切换，三个 Tab 规则不统一；早上未打卡时早教/英语明细区整片空白，容易让家长误以为历史记录丢失；② 早教五大能区卡片显示的是「本周次数」，但点击显示 `0（待补）` 的能区后下方明细却筛出「全部历史」的旧记录，口径令人困惑；③ 点击趋势图柱子筛选当日后页面不自动滚动，首屏看不到下方明细变化。
  - **建议改法**：统一三个 Tab 的明细默认范围（例如默认展示近 7 天或均支持「今日 / 全部」切换）；点击能区筛选时在筛选胶囊明确标出范围（如「大运动·全部 ×」或对齐为本周）；点击趋势柱子后平滑滚动到明细卡片或给轻提示。

- [x] **10. 「+ 记新词」强制写入 1 分钟英语记录污染磨耳朵时长与连续打卡，且缺补记日期与易按删除热区**
  - **文件路径**：`miniprogram/pages/learn/learn.js`、`miniprogram/pages/learn/learn.wxml`、`miniprogram/pages/learn/learn.wxss`
  - **大致位置**：`learn.js` L1376-L1452；`learn.wxml` L428-L444、L743-L759；`learn.wxss` L588-L601
  - **问题**：① 每点一次「+ 记新词」会生成 `durationMin: 1` 的英语记录，一天记 5 个词就虚增 5 分钟磨耳朵时长、5 次英语输入并算作连续坚持 1 天；② 记新词弹窗缺少日期选择器，无法补记宝宝前几天首次开口的日期；③ 点击「管理」进入删除态后，点击词条本体仍触发筛选，只有极小的 `32rpx × 32rpx` 红色 `×` 可删，误触率高。
  - **建议改法**：纯开口新词记录允许 `durationMin: 0`（不影响磨耳朵时长与目标进度，明细已有 `wx:if="{{rec.durationMin > 0}}"` 兼容）；记新词弹窗补充日期选择器；管理模式下点击整颗词条即可弹出删除确认并放大 `×` 尺寸。

- [x] **11. 阶段复盘弹窗内存在高误触与断链：点已掌握标签无确认即取消、「待加强提醒」点不动且文案过时**
  - **文件路径**：`miniprogram/pages/learn/learn.wxml`、`miniprogram/pages/learn/learn.js`
  - **大致位置**：`learn.wxml` L536-L586；`learn.js` L522-L600
  - **问题**：① 复盘弹窗内点击任意已掌握胶囊会直接取消掌握且无二次确认，上下滑动时极易误点；② 「待加强提醒」列表为纯静态文本，家长看到「下周期优先排课」却无法一键跳转到陪玩/英语页去练习；③ 「正在强化中」空状态提示写着“每天完成「今日微课」”，与当前入口文案「去今日陪玩 / 去今日英语」不符；④ 弹窗内切换「近 7 日 / 近 15 日」预览会立刻改写并同步云端复盘周期；⑤ `copyWeekSummary` 的 `wx.setClipboardData` 缺失败回调提示。
  - **建议改法**：取消掌握前增加轻量确认框；「待加强提醒」每项右侧提供「去练习 ›」跳转对应页面；将「今日微课」文案同步更新；切换 7/15 日仅在点击「完成本次复盘」时持久化，并补全剪贴板 `fail` 提示。

- [x] **12. 长辈超大字模式多处失效或错配：复盘页双按钮一大一小、绘本/英语趋势切换与图鉴/词本未放大**
  - **文件路径**：`miniprogram/pages/learn/learn.wxss`、`miniprogram/pages/learn/learn.wxml`
  - **大致位置**：`learn.wxss` L1540-L1620；`learn.wxml` L11-L17、L193-L197、L249-L269、L356-L362、L414-L444、L504-L508、L587-L590
  - **问题**：① `learn.wxss` L1578 给不存在的 `.review-cycle-opt` 写了长辈字号，而 `learn.wxml` L505 实际使用的是 `.range-opt`，导致复盘页「近 7 日 / 近 15 日」及绘本、英语趋势图「7天 / 30天」按钮在长辈模式下仍只有 `20rpx`；② 复盘底部只放大了 `.review-copy-btn`（`34rpx`），漏掉了 `.review-done-btn`（仍 `26rpx`），左右按钮高度字号失衡；③ 后台音频条、绘本图鉴胶囊与再读/改名按钮、开口小词本按钮、明细「查看全部 ›」与筛选胶囊均缺少 `.elder-mode` 适配。
  - **建议改法**：补齐 `.elder-mode` 下 `.range-opt`、`.review-done-btn`、`.bg-audio-*`、`.book-pill / .relog-btn / .rename-book-btn / .word-* / .scope-toggle-link / .filter-clear-pill` 的字号与内边距，移除无效选择器 `.review-cycle-opt`。

- [x] **13. 绘本「改名」改成默认书名会卡住选中条，批量改名串行较慢，且多本共读与单本计数语义易混淆**
  - **文件路径**：`miniprogram/pages/learn/learn.js`、`miniprogram/pages/learn/learn.wxml`
  - **大致位置**：`learn.js` L788-L804、L1454-L1492；`learn.wxml` L263-L270、L653-L671
  - **问题**：① 在绘本图鉴点「✎ 改名」把书名改为「绘本 / 绘本共读 / 亲子绘本共读」等 `DEFAULT_BOOK_TITLES` 时，该书会从图鉴中消失，但 `selectedBookTitle` 仍保留原值，导致底部操作条卡在已不存在的书名上；② 批量改名按顺序单条 `await storage.updateRecord`，高频重读书籍（如 20 条记录）改名等待时间长；③ 表单填 1 个书名同时选 `3本` 时，图鉴会直接计为该书重读 `×3`，但家长常误以为是「今日共读 3 本，填了其中 1 本名」。
  - **建议改法**：改名命中 `DEFAULT_BOOK_TITLES` 时提示不可改为默认占位书名或自动清空 `selectedBookTitle`；批量更新改为分组并发（如每次 5 条）加速；表单「本次共读本数」旁增加说明提示（单本重读多遍可改数量，多本不同绘本建议分开记或留空书名）。

---

## P2（可选优化）

- [ ] **14. 历史页跳转编辑未命中时脏状态残留，且表单弹窗误触灰蒙层会直接丢弃已填内容**
  - **文件路径**：`miniprogram/pages/learn/learn.js`、`miniprogram/pages/learn/learn.wxml`
  - **大致位置**：`learn.js` L436-L443、L1282-L1284；`learn.wxml` L595、L647、L693、L743
  - **问题**：① 若 `app.globalData.pendingEditRecordId` 对应记录已被家人删除或超出拉取范围，`matched` 为空时该全局变量永不清理，每次回启蒙页都会重复匹配；② 填写早教/绘本/英语/新词表单中途误点遮罩层会直接关闭弹窗并丢失输入，无任何挽留提示。
  - **建议改法**：无论是否命中均消费清空 `pendingEditRecordId`（未命中时轻提示「该记录已不存在」）；打开表单弹窗记录初始快照，关闭前若有改动弹出「放弃未保存内容？」二次确认。

- [ ] **15. 表单输入框缺少长度限制、选择器缺下拉箭头提示，30 天趋势图柱子点击热区过窄**
  - **文件路径**：`miniprogram/pages/learn/learn.wxml`、`miniprogram/pages/learn/learn.wxss`
  - **大致位置**：`learn.wxml` L607-L642、L653-L686、L706-L736、L751-L755；`learn.wxss` L878-L906
  - **问题**：① 所有活动名、书名、资源名、备注、新词 `<input>` 均未设置 `maxlength`，超长文本会撑坏列表和绘本/词本胶囊排版；日期与时间 `.picker-box` 右侧缺少 `›` 图标，看不出可点；② 30 天趋势图每根柱子列宽仅 `34rpx`（字号 `17~18rpx`），手机上手指难以精准点中目标日期。
  - **建议改法**：为各输入框补充合理 `maxlength`（如书名/活动名 40 字、备注 120 字），日期/时间框右侧增加 `›` 箭头；30 天趋势列宽增至 `48~56rpx`、字号提至 `20~22rpx`。

- [ ] **16. 趋势图头部排版不统一：绘本与英语未拆分副提示行，小屏下文字与「7天/30天」互相挤压**
  - **文件路径**：`miniprogram/pages/learn/learn.wxml`、`miniprogram/pages/learn/learn.wxss`
  - **大致位置**：`learn.wxml` L72-L79、L192-L198、L356-L362；`learn.wxss` L734-L756
  - **问题**：早教卡片趋势图已拆分 `.trend7-head-split` 与独立 `.trend7-hint`（“点击柱子筛明细”），但绘本与英语仍把括号提示塞在主标题内（“近7天每日绘本本数（点柱子筛当日）”“近7天每日英语时长（虚线 20分）”），小屏或长辈模式下易折行挤压右侧切换开关。
  - **建议改法**：绘本与英语趋势图头部统一改造为与早教一致的 `trend7-head-split` + 独立副提示行布局。

- [ ] **17. 每次刷新重复运行两遍排课引擎并向 `setData` 灌入大量未渲染数据，页面残留大量死代码与重复样式**
  - **文件路径**：`miniprogram/pages/learn/learn.js`、`miniprogram/pages/learn/learn.wxss`
  - **大致位置**：`learn.js` L14-L16、L450-L454、L546-L553、L668-L674、L954-L966、L1030-L1175；`learn.wxss` L25-L50、L141-L320、L580-L725、L1090-L1218
  - **问题**：排课卡片已迁至知识页，但 `learn.js` 每次刷新仍先计算并 `setData` 页面完全未渲染的 `todayEarlyPlan / todaySssSongs / todayPhrases`，紧接着 `processPeriodReview` 又把三套排课引擎重算一遍并全量下发长文本 `shareText`；同时残留 10 余个无入口旧方法与数百行废弃/重复样式（如 `.summary-bar`、`.review-entry-btn` 定义了两遍），拖慢切页性能并增加维护隐患。
  - **建议改法**：移除 `learn.js` 中未渲染的排课字段与废弃方法，`periodReview` 明细与 `shareText` 改为打开复盘弹窗/点复制时按需计算；清理 `learn.wxss` 中废弃及重复规则。

- [ ] **18. 跳知识页未透传 `single=1` 导致无关板块 Tab 露出，且绘本板块缺少一步快捷打卡入口**
  - **文件路径**：`miniprogram/pages/learn/learn.js`、`miniprogram/pages/learn/learn.wxml`
  - **大致位置**：`learn.js` L380-L386、L1514-L1517；`learn.wxml` L36-L40、L161-L170、L334-L337
  - **问题**：① 首页进入知识页单入口时会带 `&single=1` 隐藏无关的顶部 3 Tab（如育儿问答），而启蒙页点「去今日陪玩」「去今日英语」「点此回播放器」未传 `single=1`，跳转后会多出「育儿问答」等 Tab 造成心流中断；② 绘本板块每次记录都必须点「+ 记绘本」进弹窗，或在图鉴先选书再点「再读 +1」，缺少像常用绘本一键 `+1` 或快速打卡的极轻入口。
  - **建议改法**：为 `onOpenBgAudioPlayer` 与 `openLearnKnowledge` 透传 `&single=1` 保持聚焦体验；在绘本卡片补充「快速记 +1 本」或高频重读书的一步续读芯片。


---

# 健康页（疫苗 · 儿保 · 就诊 · 体温 · 用药 · 尿量）用户视角审计清单

> 审计范围：`miniprogram/pages/plan/`（小程序底部「健康」Tab；区分于 `pages/health/` 对应底部「喂养」Tab）及强关联的 `schedule.js`、`notify.js`、`medicalOcr.js`、`aiPrompt.js`、`date.js`、`chart.js`、`storage.js`、`familyApi/index.js`、`home.js`
> 审计方式：静态代码走查 + 用户操作链路还原（只审计、未改业务代码）
> 建议修复顺序：先清 P0（每批 2~3 条），再按主题分批处理 P1 与 P2。

---

## P0（严重 Bug）

- [x] **1. 云端就诊照片（化验单/处方）在列表缩略图与编辑弹窗直接渲染 `cloud://` FileID，非上传成员全部裂图且无兜底**
  - **文件路径**：`miniprogram/pages/plan/plan.js`、`miniprogram/pages/plan/plan.wxml`（关联 `miniprogram/services/storage.js`）
  - **大致位置**：`plan.js` L485-L537、L1285-L1303、L1626-L1670；`plan.wxml` L257-L269、L734-L740
  - **问题**：云模式下上传照片返回 `cloud://` FileID，列表与编辑弹窗直接把原值绑定到 `<image src>`，未通过 `storage.resolveTempFileUrls` 换取临时 HTTPS 链接。在云存储默认权限下，非上传家人（如爸爸或长辈查看妈妈上传的化验单）缩略图全部空白裂图，且缺少 `binderror` 占位兜底。
  - **建议改法**：在 `processVisitRecords`、选图回调与 `openEditRecord('visit')` 中批量解析临时展示 URL（维护独立展示映射，提交仍保留原始 `cloud://`），并为 `<image>` 添加 `binderror` 占位回退。

- [x] **2. 「二类自费疫苗」导入复用标准计划弹窗，标题与来源错标为「系统标准」导致改生日错改流感日期，且流感疫苗永不显示「已导入」**
  - **文件路径**：`miniprogram/pages/plan/plan.js`、`miniprogram/pages/plan/plan.wxml`（关联 `miniprogram/utils/schedule.js`）
  - **大致位置**：`plan.js` L933-L1037；`plan.wxml` L598、L607-L612；`schedule.js` L204-L205、L221-L225、L264-L271
  - **问题**：① `submitOptionalVaccines` 借用 `standardImport` 弹窗，标题错误显示「0-6 岁标准疫苗计划」，且 `submitStandardImport` 写死 `creatorRole: '系统标准'`；因流感疫苗 `targetMonth: 0`，后续在家庭页改生日时 `computeStandardPlanRecalcUpdates` 会把流感日期错改成宝宝出生日；② 宝宝未填生日时未拦截，直接捏造距今 30/60/90 天假日期；③ 流感疫苗导入时把「本季」替换为「2026季」，而 `openOptionalVaccineModal` 仍按「本季」比对，导致导入后永远不显示「已导入」徽章。
  - **建议改法**：给导入预览弹窗增加 `source: 'standard' | 'optional'` 区分标题与 `creatorRole`（二类保留 `'二类推荐'`，流感类不参与生日重算）；未设出生日期时拦截按月龄推算的二类疫苗并引导先去家庭页设置；匹配已导入状态时按当年份规范化流感标题。

- [x] **3. 「0-6岁标准计划」默认把已过月龄标为「已接种/已完成」并捏造假完成日期，漏打疫苗易被静默归档**
  - **文件路径**：`miniprogram/utils/schedule.js`、`miniprogram/pages/plan/plan.js`、`miniprogram/pages/plan/plan.wxml`
  - **大致位置**：`schedule.js` L50-L68；`plan.js` L842-L875、L933-L956；`plan.wxml` L610-L650
  - **问题**：`generatePlansForBaby` 将 `targetMonth < curMonths - 2` 的项目默认置为 `status: 'done'` 且把 `doneDate` 写成理论月龄日期。对 1~6 岁宝宝直接点确认导入时，因生病延迟或漏打的疫苗会悄悄归入「已接种」并附带虚假接种日期（与二类疫苗“绝不默认捏造已接种日期”的设计相矛盾）。
  - **建议改法**：导入预览默认全部保持「待接种/待完成」（或对已过参考月龄默认不勾选并醒目标注“已过月龄，请对照接种证勾选或切换状态”），仅由家长手动确认后再标记完成，不再自动捏造 `doneDate`。

- [x] **4. 体温趋势图 `tempChartImg` 生成后永不清空，切换时间范围/增删体温/切换长辈模式后曲线停滞旧图或导出异常**
  - **文件路径**：`miniprogram/pages/plan/plan.js`、`miniprogram/pages/plan/plan.wxml`（关联 `miniprogram/pages/plan/plan.wxss`、`miniprogram/utils/chart.js`）
  - **大致位置**：`plan.js` L152-L240、L391-L418、L794-L821、L1383-L1389；`plan.wxml` L341-L344；`plan.wxss` L465-L483；`chart.js` L41-L55
  - **问题**：`tempChartImg` 未在 `data` 中初始化，且在 `switchTempRange`、`switchTab`、`closeModal`、`loadData` 中从未重置；首次截图后 `<canvas id="tempChart">` 被永久移至离屏固定宽 `640rpx`（`left: -9999rpx; opacity: 0`），真机切「近24h/近3天/近7天/全部」或新增测温后极易停留在旧截图或导出尺寸错位；此外 `drawTempChart` 静默截断仅画最近 10 点（`.slice(-10)`），界面未向用户说明。
  - **建议改法**：在 `data` 声明 `tempChartImg: ''`，每次范围切换、数据变动或长辈模式切换重绘前先清空 `tempChartImg: ''` 并待 canvas 回到视口尺寸后再绘制导出；图例副标题补充说明「仅展示所选范围内最近 10 次测温」。

- [x] **5. 体温与用药共用同一条记录，删除时无关联提示会静默删掉另一侧数据并破坏退烧药安全计时，且删除缺少异常捕获**
  - **文件路径**：`miniprogram/pages/plan/plan.js`、`miniprogram/pages/plan/plan.wxml`
  - **大致位置**：`plan.js` L1147-L1176；`plan.wxml` L374、L448
  - **问题**：① 体温与用药同属 `type: 'health'` 记录，在体温页删除「体温+用药」记录或在用药页删除含体温/症状的记录时，弹窗仅提示“删除这条记录？”，误删会静默销毁退烧药 24h 计时或体温曲线点；② `confirmDeletePlan` 与 `confirmDeleteRecord` 均无 `try/catch`，云端删除失败直接抛出未捕获异常且无提示，`confirmDeletePlan` 成功也无 Toast。
  - **建议改法**：删除前判断记录是否同时含体温与用药，明确弹窗提示“将一并移除关联的用药/体温数据”（或提供仅清除单侧数据的选项）；为两个删除方法补齐 `try/catch`、成功与失败 Toast。

- [x] **6. 退烧药安全校验在编辑记录时完全跳过、药名正则漏覆盖常见别名，且首页「记尿量」入口跳错页签**
  - **文件路径**：`miniprogram/pages/plan/plan.js`、`miniprogram/utils/aiPrompt.js`、`miniprogram/pages/home/home.js`
  - **大致位置**：`plan.js` L91-L94、L1875-L1906；`aiPrompt.js` L58-L61；`home.js` L3178-L3182
  - **问题**：① `confirmAntipyreticSafety` 在 `editingRecordId` 存在时直接 `return true`，编辑修改用药时间或改选退烧药会完全绕过间隔与 24h 限次拦截；② 退烧药正则仅匹配 `布洛芬|美林` 与 `对乙酰|泰诺林`，手填「扑热息痛 / 百服宁 / 乙酰氨基酚 / 退热栓」时安全计时与体重剂量换算全部失效；③ 首页 `goQuickPlanUrine()` 误将 `openPlanTab` 设为 `'temp'`，家长记完尿量关闭弹窗后停在体温页，看不到刚记的尿量。
  - **建议改法**：编辑记录时排除当前 `_id` 后照常执行安全校验；抽离统一的退烧药成分识别正则覆盖常见通用名/商品名，并在 24h 内交替使用两种退烧药时给出温和防混用提示；将 `home.js` 的 `goQuickPlanUrine` 改为 `openPlanTab = 'urine'`。

---

## P1（核心体验）

- [x] **7. 长表单弹窗缺少 `<scroll-view>` 隔离与底部固定保存按钮，真机易滚动穿透且误触遮罩直接丢失未保存表单**
  - **文件路径**：`miniprogram/pages/plan/plan.wxml`、`miniprogram/pages/plan/plan.wxss`、`miniprogram/pages/plan/plan.js`
  - **大致位置**：`plan.wxml` L522-L1014；`plan.wxss` L559-L562；`plan.js` L1383-L1389
  - **问题**：7 个弹窗均直接用 `<view class="modal-sheet">`（`overflow-y: auto`）且无遮罩滚动拦截，在真机滑动「记就诊（含 textarea 与多图）」「记体温（展开联动用药与体重换算）」等长表单时易发生背景页滚动穿透或 iOS 输入框卡顿，底部保存按钮也易滚出视口；点击顶部灰蒙层无二次确认，会直接丢失已填内容与刚上传的照片。
  - **建议改法**：参考 `family.wxml` 将遮罩与内容分离，表单主体改用 `<scroll-view scroll-y="{{true}}">` 并将主按钮固定在底部安全区；打开弹窗记录表单初始快照，有未保存改动时关闭前弹窗确认。

- [x] **8. 就诊 OCR 提炼的多行医嘱在列表卡片被压成单行，医院下拉框存在失焦竞态，且编辑就诊无法补建复诊待办**
  - **文件路径**：`miniprogram/pages/plan/plan.wxml`、`miniprogram/pages/plan/plan.wxss`、`miniprogram/pages/plan/plan.js`
  - **大致位置**：`plan.wxml` L255、L670-L689、L758-L761；`plan.wxss` L314-L318；`plan.js` L1460-L1466、L1720-L1740
  - **问题**：① `medicalOcr.js` 提炼的 `【用药说明】\n1. ...\n2. ...` 带换行符，但列表 `<view class="record-note">` 未设置 `white-space: pre-wrap`，所有分条用药挤成一团难以阅读；② 医院输入框 `bindblur` 延迟 180ms 收起下拉，低端机或键盘收起慢时会抢在选项 `bindtap` 前关闭导致点选失效；③ 编辑既有就诊记录时隐藏了「同步生成复诊待办」开关，事后补填或更改复诊日期无法同步首页提醒。
  - **建议改法**：为就诊医嘱备注加上 `white-space: pre-wrap`；优化历史医院下拉交互（点击选项用 `catchtouchstart` 或取消 `blur` 定时关闭）；编辑态新增/修改复诊日期时允许勾选同步创建或更新复诊待办。

- [x] **9. 「看医生用病情摘要」一键覆盖剪贴板无预览确认，缺宝宝体重与排便信息，且当前时段无记录时静默改复制旧病史**
  - **文件路径**：`miniprogram/pages/plan/plan.js`、`miniprogram/utils/date.js`
  - **大致位置**：`plan.js` L823-L839；`date.js` L214-L270
  - **问题**：① 点击直接写入剪贴板且无 `fail` 回调，用户看不到实际复制文本；② 当前时间段（如近 3 天）无记录时，按钮仍写「复制近3天病情摘要」，点击却静默回退复制历史旧病程（且 `slice(-20)` 静默截断不提示），看诊时容易递错过时信息；③ 摘要缺少医生开药最关键的「最新体重」、伴随腹泻时的「近期排便」以及饮食记录中汇总的过敏史。
  - **建议改法**：改为弹出「病情摘要预览弹窗」（支持增删调整后再复制，补全剪贴板失败提示）；补充最新体重、近期排便与完整过敏汇总；当前时段无记录时显式询问是否改为导出全部历史。

- [x] **10. 手机日历提醒存在取消报英文原错、跨日用药漏日期、改时间后「已设提醒」假绿以及权限文案写死“吃药”**
  - **文件路径**：`miniprogram/pages/plan/plan.js`、`miniprogram/utils/notify.js`、`miniprogram/pages/plan/plan.wxml`
  - **大致位置**：`plan.js` L456、L676-L682、L1125-L1145、L1808-L1815、L2185-L2206；`notify.js` L135-L153；`plan.wxml` L426
  - **问题**：① `notify.js` 未过滤取消错误，取消系统日历弹窗会 Toast 原样英文 `addPhoneCalendar:fail cancel`；② 疫苗/儿保页拒权弹窗仍写“吃药时间一到手机就会自动弹出提醒”；③ 用药卡片 `⏰ {{item.nextRemindText}} 提醒` 仅显示 `HH:mm`，跨夜次日提醒易混淆；④ 已设提醒的疫苗/儿保或用药若修改了日期/提醒时间，`notifiedKeys` 仅按 `_id` 记录，卡片仍显示绿色「已设提醒」；⑤ 体温弹窗手填普通药再选间隔时 `syncPhoneNotice` 仍为 `false`，与用药弹窗行为不一致。
  - **建议改法**：在 `notify.js` 忽略 `/cancel/i` 错误并支持按场景定制权限引导文案；跨日提醒补上 `明天/MM-DD`；`notifiedKeys` 拼入目标日期/时间戳（改期后自动失效可重设）；体温弹窗选择非 0 提醒间隔时默认开启同步手机通知。

- [x] **11. 尿量「超 6 小时未排尿」红框预警在非生病期长期误报（如“已超过 720 小时”），且缺「近 24 小时次数」指标**
  - **文件路径**：`miniprogram/pages/plan/plan.js`、`miniprogram/pages/plan/plan.wxml`
  - **大致位置**：`plan.js` L710-L745；`plan.wxml` L467-L481
  - **问题**：① 家长多在发烧/腹泻期记录尿量，痊愈后隔多天再打开页面，`rel.hours >= 6` 会持续展示刺眼红色预警（如“已超过 300 小时未记录排尿”），夜间整觉超 6 小时也会误触发；② 顶部只看“今日 X 次”，早晨参考价值有限，儿科评估脱水核心看「近 24 小时湿尿布总数（≥6 次）」。
  - **建议改法**：仅当最近一次排尿在 24~36 小时内且处于白天活跃时段（或近 48h 有发热/腹泻记录）时展示超时未排尿红框，超 36 小时改为柔和的历史追踪提示；顶部补充「近 24 小时 X 次」统计。

- [x] **12. 每次 `onShow` 全量无节流拉取数据、首屏闪现「小团子」、缺并发锁与离线/未建家庭态，且 `pendingEditRecordId` 未命中会永久卡死**
  - **文件路径**：`miniprogram/pages/plan/plan.js`、`miniprogram/pages/plan/plan.wxml`
  - **大致位置**：`plan.js` L152-L155、L320-L389、L772-L793、L933-L956
  - **问题**：① 初始 `data` 写死 `baby.name: '小团子'`，无 SWR 快照、`_loadSeq` 防并发覆盖、离线只读提示条与云端未加入家庭空态（直接报错 Toast 留白屏）；② 从历史页跳转编辑超过 2,000 条或已删记录时，`pendingEditRecordId` 未命中就不会被清空，会持续残留并阻断后续 `pendingPlanModal`；③ `onQuickUrineNormal` 与 `submitStandardImport` 缺少 `_submitting` 防连点锁，连点会写入重复数据。
  - **建议改法**：参考 `family.js` 补齐 SWR 首屏渲染、`_loadSeq`、离线提示条与未建家庭引导；`pendingEditRecordId` 读取后即刻清空（未找到时弹出温和提示）；为快捷尿量、批量导入、日历通知补上防重入锁。

- [x] **13. 补录较早日期体温后被「近3天」筛选隐藏；体重换算条误点直接丢表单跳走，且无旧体重过期提醒**
  - **文件路径**：`miniprogram/pages/plan/plan.js`、`miniprogram/pages/plan/plan.wxml`、`miniprogram/utils/aiPrompt.js`
  - **大致位置**：`plan.js` L552-L565、L1454-L1458、L1970-L1985；`plan.wxml` L829、L908；`aiPrompt.js` L6-L29
  - **问题**：① 在默认「近3天」下补录 5 天前的体温，保存后页面列表与曲线均看不到该记录，易误判保存失败；② 退烧药参考框里 `dosage-ref-weight` 整块绑定了 `goGrowthFromDosage`，即使已有体重，误点也会无确认直接关闭弹窗跳到喂养页，清空当前输入；且参考体重若已是数月前的旧值或出生体重，无醒目过期预警。
  - **建议改法**：保存体温记录后若时间早于当前 `tempRange`，自动切换至能展示该记录的范围（如 `7d` / `all`）并提示；点击跳转去录体重前二次确认；参考体重超过 60~90 天（或仅来自出生体重）时标红提示重新称重核对。

- [x] **14. 疫苗/儿保「已完成」列表长期不折叠、撤回按钮像静态标签，且缺少直接补录已完成项与儿保→生长曲线联动**
  - **文件路径**：`miniprogram/pages/plan/plan.wxml`、`miniprogram/pages/plan/plan.js`
  - **大致位置**：`plan.wxml` L100-L118、L202-L220、L522-L579；`plan.js` L1178-L1200、L1395-L1430
  - **问题**：① `doneVaccines` / `doneCheckups` 默认全量展示，长期使用后页面拉得极长；② 右侧 `.restore-btn` 只写「已接种 / 已完成」，像不可点击的状态徽章，却实际触发恢复待办确认；③ 手动新增计划无法直接选择“已完成”补录历史接种证项目；儿保完成弹窗也没有顺手录入本次身高/体重/头围到生长曲线的快捷入口。
  - **建议改法**：已完成列表超 5 条时默认折叠并支持展开；把状态标签与「恢复待办」操作分离；新增计划弹窗支持“待办 / 已完成补录”切换，儿保完成弹窗增加「顺便记本次身高体重 ›」跳转或内联录入。

- [x] **15. 本机体验模式与 OCR 失败提示暴露「云开发 / familyApi 云函数」等开发术语，易误导普通家长**
  - **文件路径**：`miniprogram/pages/plan/plan.wxml`、`miniprogram/pages/plan/plan.js`、`miniprogram/services/storage.js`、`cloudfunctions/familyApi/index.js`
  - **大致位置**：`plan.wxml` L730-L740；`plan.js` L1591-L1595；`storage.js` L1613-L1616；`familyApi/index.js` L1043
  - **问题**：本机体验模式下就诊弹窗仍默认打开「拍照后自动提炼」开关并展示每张图的「🔍 提炼诊断/用药」按钮，点击后弹出“开通微信云开发”等开发术语；云端未开通 OCR 时直接把“重新上传 familyApi 云函数”展示给家长。
  - **建议改法**：本机体验模式隐藏或弱化照片自动 OCR 开关并引导使用「粘贴并提炼」；云端 OCR 权限异常时向用户展示通俗提示“暂未开通拍照识字，可长按原图提取文字后点‘粘贴并提炼’”。

---

## P2（可选优化）

- [ ] **16. 长辈超大字模式多处元素与内联字号漏配，药名胶囊常驻小红叉易误删且无法单独恢复默认药**
  - **文件路径**：`miniprogram/pages/plan/plan.wxss`、`miniprogram/pages/plan/plan.wxml`
  - **大致位置**：`plan.wxss` L878-L947、L1007-L1020；`plan.wxml` L598、L639-L643、L815-L824、L894-L903
  - **问题**：① `.elder-mode` 漏配了 `later-collapse-text`、`restore-btn`、`followup-tag`、`load-more-btn`、`optional-desc`、`step-btn`、`auto-ocr-label`、`photo-ocr-btn`、`hospital-option`、`nursing-temp` 等十余处样式，且导入弹窗内多处内联 `style="font-size: 20rpx/21rpx"` 覆盖了长辈模式放大；② 每个药名芯片右上角常驻 `34rpx` 红色 `×`，极易在点选“布洛芬”时误删，且「恢复默认」仅在列表删空（`length === 0`）时出现。
  - **建议改法**：去除内联字号改用 class 并补全 `.elder-mode` 适配；药名管理改为“点「管理」才显示删除叉”或长按删除，只要有已移除的默认药就展示「恢复默认药名」入口。

- [ ] **17. 就诊、体温、用药、尿量明细缺少「历史检索 ›」直达入口，且就诊记录多后无法按科室/医院筛选**
  - **文件路径**：`miniprogram/pages/plan/plan.wxml`、`miniprogram/pages/plan/plan.js`
  - **大致位置**：`plan.wxml` L224-L280、L346-L380、L405-L455、L483-L516
  - **问题**：对比「喂养」页每个子页签均有 `历史XX ›` 跳往全量历史检索页，「健康」页 4 个记录型子页签均无此入口；就诊记录累积后也无法按科室或医院快速检索往期化验单。
  - **建议改法**：在就诊、体温、用药、尿量明细头部补充 `历史检索 ›`（跳转 `/pages/history/history?category=visit|health|urine`），并为就诊列表增加轻量科室/医院筛选。

- [ ] **18. 弹窗日期/时间选择器缺少 `›` 箭头提示、文本输入框缺长度限制，且快捷日期按钮未全量覆盖**
  - **文件路径**：`miniprogram/pages/plan/plan.wxml`
  - **大致位置**：`plan.wxml` L530-L548、L670-L762、L975-L1014
  - **问题**：所有 `<picker>` `.picker-box` 右侧缺少 `›` 提示，外观与普通灰底框难以区分；计划名称、医院、诊断、药名、剂量等输入框缺少 `maxlength`；「今天 / 昨天」快捷日期仅在体温和用药弹窗存在，就诊与尿量弹窗缺失。
  - **建议改法**：统一为 `.picker-box` 补上右侧 `›` 指示符，为输入框补齐合理 `maxlength`，并在就诊/尿量弹窗同步提供「今天 / 昨天」快捷日期按钮。

- [ ] **19. 二类疫苗列表不支持显示「部分已导入」进度，导入预览也不支持直接微调单针计划日期**
  - **文件路径**：`miniprogram/pages/plan/plan.js`、`miniprogram/pages/plan/plan.wxml`
  - **大致位置**：`plan.js` L963-L975、L1005-L1025；`plan.wxml` L596-L600、L620-L650
  - **问题**：多剂次二类疫苗（如 13 价肺炎 4 剂）仅在全部剂次都存在时才显示「已导入」，部分导入时无进度提示；预览确认列表的计划日期为纯文本，若某针因生病顺延需导入后再逐条点编辑修改。
  - **建议改法**：二类疫苗分组卡片显示精确进度（如「已导入 2/4 剂」）；预览列表的 `dueDate` 支持点击 `<picker mode="date">` 微调后再确认导入。

- [ ] **20. 无测温数据时仍占位 360rpx 空白画布；用药页缺「复制病情摘要」，快捷尿量备注写死“湿尿布”**
  - **文件路径**：`miniprogram/pages/plan/plan.wxml`、`miniprogram/pages/plan/plan.js`
  - **大致位置**：`plan.wxml` L330-L345、L395-L420；`plan.js` L772-L793
  - **问题**：① 当前时段无体温数据时仍展示整块 `360rpx` 高的空白画布卡片，挤占下方症状记录空间；② 用药页顶部未提供「复制病情摘要」快捷按钮；③ 尿量「+ 正常」快捷打卡固定写入 `"正常湿尿布快捷打卡"`，对已戒尿布的 2~4 岁大宝不够自然。
  - **建议改法**：无测温点时用紧凑空态条替代 `360rpx` 画布；用药页补充「复制病情摘要」入口；快捷尿量备注改为留空或更通用的“快捷打卡”。
