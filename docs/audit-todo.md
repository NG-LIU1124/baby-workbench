# 家庭页（宝宝与家庭）用户视角审计清单

> 审计范围：`miniprogram/pages/family/` 及强关联的 `storage.js`、`familyApi/index.js`、`schedule.js`、`home.js`
> 审计方式：静态代码走查 + 用户操作链路还原（只审计、未改业务代码）
> 建议修复顺序：先清 P0（每批 2~3 条），再按主题分批处理 P1 与 P2。

---

## P0（严重 Bug）

- [x] **1. 修改宝宝出生日期后「同步重算疫苗/儿保日期」完全失效，且触发即报错**
  - **文件路径**：`miniprogram/pages/family/family.js`（关联 `miniprogram/utils/schedule.js`）
  - **大致位置**：`family.js` L11、L548-L575；`schedule.js` L50、L235-L242
  - **问题**：用不存在的 `p.source === 'standard'` 筛选标准计划导致永远不会弹出重算提示；且文件顶部解构了未导出的 `generateStandardPlans`（实际导出名为 `generatePlansForBaby`），一旦命中筛选会直接抛出 `TypeError`。
  - **建议改法**：改为引入 `generatePlansForBaby` 与 `STANDARD_PLANS_0_TO_6`，按 `p.creatorRole === '系统标准'` 或标题命中标准计划表筛选待完成计划，再调用 `generatePlansForBaby(newBirthDate)` 重算并更新 `dueDate`。

- [x] **2. 「编辑宝宝资料」长弹窗在真机（尤其小屏或长辈模式）无法滚动，底部表单与保存按钮被截断**
  - **文件路径**：`miniprogram/pages/family/family.wxml`（关联 `miniprogram/pages/family/family.wxss`）
  - **大致位置**：`family.wxml` L192-L258；`family.wxss` L571-L575
  - **问题**：外层遮罩 `.modal-mask` 绑定了 `catchtouchmove="noop"`，内层 8 项表单仅用普通 `<view class="modal-sheet modal-sheet-scroll">`（`overflow-y: auto`）。微信真机下父级 `catchtouchmove` 会拦截滑动，导致内容超出视口时无法下滑、底部「过敏/忌口」和「保存修改」点不到。
  - **建议改法**：参考 `home.wxml` 的长弹窗实现，将遮罩层与内容层分离，表单主体改用 `<scroll-view scroll-y="{{true}}">` 包裹，并将「保存修改」按钮固定在底部安全区。

- [x] **3. 云端「合并导入备份」成功后弹窗永远提示新增 `0 条`**
  - **文件路径**：`miniprogram/pages/family/family.js`（关联 `cloudfunctions/familyApi/index.js`）
  - **大致位置**：`family.js` L896-L904；`familyApi/index.js` L900-L906
  - **问题**：云函数 `importFamilyBackup` 返回的统计字段是 `recordsCount / plansCount / todosCount`，但前端读取的是 `stat.recordsInserted / stat.plansInserted / stat.todosInserted`，导致实际导入成功后仍恒显示「已新增合并 0 条记录、0 项计划、0 条待办」，误导用户反复重试。
  - **建议改法**：在 `family.js` 改为读取 `stat.recordsCount ?? stat.recordsInserted ?? 0`（计划、待办同理），或统一云函数与前端返回字段名。

- [x] **4. 云同步模式下成员记录数统计字段大小写错配，导致改过身份或同角色家人数据串号**
  - **文件路径**：`miniprogram/pages/family/family.js`（关联 `cloudfunctions/familyApi/index.js`）
  - **大致位置**：`family.js` L207-L238；`familyApi/index.js` L317、L361、L585
  - **问题**：云端 `mm_members` 存的是驼峰 `openId`，而 `family.js` 判断和读取的是全小写 `m.openid`，导致按 OpenID 统计恒不生效、全部退回按 `role` 统计；一旦切换身份旧记录归属错乱，同角色成员（如两位阿姨）还会显示重复计数。
  - **建议改法**：成员映射时改为读取 `const memberOid = m.openId || m.openid;` 并以此查询 `openidTotalMap` 与 `openidWeekMap`。

- [x] **5. 云端备份缺少文件导入入口且服务端硬截断 1,000 条记录，大备份「导得出、导不回」**
  - **文件路径**：`miniprogram/pages/family/family.js`、`miniprogram/pages/family/family.wxml`（关联 `cloudfunctions/familyApi/index.js`）
  - **大致位置**：`family.js` L801-L906；`family.wxml` L275-L296；`familyApi/index.js` L801-L803、L821-L823
  - **问题**：① 导出主推「发送 `.json` 文件到微信（不限大小）」，但导入弹窗仅支持手动粘贴/剪贴板读取，手机端难以复制大文件；② 导出上限 10,000 条记录，而 `importFamilyBackup` 直接 `slice(0, 1000)`（计划/待办 200 条）静默丢弃超限数据，且单次大量写入易触发云函数超时。
  - **建议改法**：导入弹窗增加「从微信聊天选择 `.json` 文件」（`wx.chooseMessageFile` + `FileSystemManager.readFileSync`）；云端导入改为前端按每批 100~200 条分片调用并展示进度，取消服务端静默截断。

- [x] **6. 退出家庭后未清空旧页面与全局状态，右上角转发仍会发出已退出家庭的邀请码**
  - **文件路径**：`miniprogram/pages/family/family.js`
  - **大致位置**：L125-L134、L188-L191、L420-L438
  - **问题**：退出家庭后 `loadFamily` 遇到 `!ctx.family` 仅设置了 `hasFamily: false`，未清空 `data.baby`、`inviteCode`、`avatarDisplayUrl`、`members` 以及 `app.globalData.family / member / members`，导致通过右上角菜单分享仍会泄露原家庭宝宝名与邀请码，切回其他页也可能读到旧全局缓存。
  - **建议改法**：在 `!ctx || !ctx.family` 分支及 `onLeaveFamily` 成功后，同步重置页面全部家庭字段、私有缓存 `_family/_records/_plans/_todos` 及 `app.globalData` 对应字段。

---

## P1（核心体验）

- [ ] **7. 成员移除与邀请码重置缺少权限校验，且最后一位成员退出无数据失联预警**
  - **文件路径**：`cloudfunctions/familyApi/index.js`、`miniprogram/pages/family/family.js`、`miniprogram/pages/family/family.wxml`
  - **大致位置**：`familyApi/index.js` L429-L463；`family.js` L394-L438；`family.wxml` L116-L120
  - **问题**：云端未校验 `family.createdBy === OPENID`，任何已加入成员（如阿姨或误触的长辈）都能移出创建者或重置邀请码；家庭仅剩 1 人时点「退出当前家庭」也无强预警，未提前备份或记下邀请码将永久失去云端数据入口。
  - **建议改法**：服务端校验仅创建者可移除他人与重置邀请码，页面隐藏非创建者的「移出/重置」入口并标注「创建者」徽章；当 `members.length <= 1` 时退出弹窗改为强风险提示，建议先导出备份或复制邀请码。

- [ ] **8. 邀请码分享在本地模式误导用户，已加入家庭的家人点微信邀请卡片无响应**
  - **文件路径**：`miniprogram/pages/family/family.js`、`miniprogram/pages/family/family.wxml`（关联 `miniprogram/pages/home/home.js`）
  - **大致位置**：`family.js` L125-L134、L581-L596；`family.wxml` L72-L91；`home.js` L323-L332
  - **问题**：① 本地演示模式仍高亮展示样例邀请码和「复制/微信分享」按钮，发给家人后无法加入；② 云端已加入家庭的家人点开邀请卡片进首页后，`pendingInviteCode` 仅填进隐藏的引导表单，既不弹窗询问是否切换家庭，切到家庭页点「加入其他家庭」也未自动回填该邀请码。
  - **建议改法**：本地模式弱化/禁用邀请分享并提示开启云同步；云模式下首页收到不同于当前家庭的 `inviteCode` 时直接弹窗引导切换，同时在 `family.js` 的 `openJoinModal` 自动回填并消费 `app.globalData.pendingInviteCode`。

- [ ] **9. 每次 `onShow` 全量拉取 4 个云接口，首屏闪现「小团子」占位数据且无加载/离线提示**
  - **文件路径**：`miniprogram/pages/family/family.js`、`miniprogram/pages/family/family.wxml`
  - **大致位置**：`family.js` L64-L93、L110-L123、L176-L276；`family.wxml` L3-L16
  - **问题**：初始 `data` 写死 `hasFamily: true` 和 `baby.name: '小团子'`，云端未建家庭的新用户会先看到完整「小团子」卡片闪现再切空状态；每次回家庭页都无节流拉取最多 2,000 条记录，缺少请求序号 `_loadSeq` 防并发覆盖，离线快照时也无状态提示。
  - **建议改法**：云端初始化优先用 `storage.getHomeSnapshot()` 做 SWR 渲染（无快照时显示轻量骨架屏而非写死样例名）；参考 `home.js` 增加 `_loadSeq`、变更时间戳缓存复用以及离线只读提示条。

- [ ] **10. 「一键复制带娃交接卡」无预览确认，且缺少今日总奶量、饮水、排尿等交接关键项**
  - **文件路径**：`miniprogram/pages/family/family.js`
  - **大致位置**：L641-L754
  - **问题**：点击后直接写入剪贴板并仅弹短 Toast，用户看不到实际复制内容；喝奶只写次数和最近一顿，缺今日累计总奶量与距今间隔（当天未喝奶时整行消失）；缺少饮水、水果和排尿（生病照护极关键）；待办未优先置顶 `urgent` 项且超过 4 条静默截断。
  - **建议改法**：改为弹出「交接卡预览弹窗」（支持微调后一键复制）；补充今日总奶量与距上次喝奶时长、今日饮水与排尿摘要，并按紧急度排序待办、注明剩余条数。

- [ ] **11. 身份切换标签平铺无防误触保护与并发锁，无法区分同角色成员**
  - **文件路径**：`miniprogram/pages/family/family.wxml`、`miniprogram/pages/family/family.js`
  - **大致位置**：`family.wxml` L93-L104；`family.js` L440-L476
  - **问题**：7 个身份芯片暴露在主页面中部，上下滑屏极易误点直接改云端身份并弹长辈模式询问；连续点击会并发触发多次更新请求导致结果错乱；家里有两位阿姨或需要更具体称呼时无法区分。
  - **建议改法**：将身份切换收敛为单行入口（如「我的身份：妈妈 · 切换 ›」弹出选择面板）或点击后二次确认，并加防重入锁；后续可支持自定义备注称呼。

- [ ] **12. 界面暴露开发者术语、云端导入主按钮文案矛盾，且取消文件转发会误覆盖剪贴板**
  - **文件路径**：`miniprogram/pages/family/family.wxml`、`miniprogram/pages/family/family.js`
  - **大致位置**：`family.wxml` L151-L168、L284-L295；`family.js` L584-L590、L779-L826
  - **问题**：① 面向普通家长直接显示「在 `miniprogram/config.js` 填入云环境 ID」「JSON」等开发术语；② 云模式导入弹窗强调「安全合并、不覆盖」，但底部主按钮仍写「确认还原备份」令人担忧覆盖数据；③ 导出选择发微信文件时，用户主动点取消会触发 `fail: () => copyFallback()` 强行覆盖剪贴板并弹「导出成功」，且 `setClipboardData` 缺少失败提示。
  - **建议改法**：替换为通俗提示文案；云模式导入按钮改为「确认合并导入」；`shareFileMessage` 的 `fail` 先判断 `!/cancel/i.test(err && err.errMsg)` 再回退剪贴板，并为 `setClipboardData` 补上 `fail` 提示。

- [ ] **13. 过敏填「无/暂无」仍触发顶部红框警示；未设生日时点编辑会悄悄填入 `2025-05-01`**
  - **文件路径**：`miniprogram/pages/family/family.js`、`miniprogram/pages/family/family.wxml`
  - **大致位置**：`family.js` L270、L483；`family.wxml` L41-L45、L222-L226
  - **问题**：① `buildAllergySummary` 已忽略「无/暂无/无已知过敏」，但 `family.js` L270 又回退拼接 `|| baby.allergies`，导致填了「无」却在首屏挂出醒目红色过敏警报；② 宝宝未设出生日期时，`openBabyEdit` 默认写入 `'2025-05-01'`，用户只改其他信息点保存就会误存错误生日。
  - **建议改法**：过敏条直接以 `allergySum.summaryNamesText` 为准（过滤无意义占位词）；`babyForm.birthDate` 保留真实空值，未填时显示「请选择出生日期」占位，不隐式写入硬编码日期。

- [ ] **14. 云端宝宝头像加载闪烁/切换家庭残影、裂图无兜底，且无法清除已上传头像**
  - **文件路径**：`miniprogram/pages/family/family.wxml`、`miniprogram/pages/family/family.js`
  - **大致位置**：`family.wxml` L18-L22、L199-L207；`family.js` L247-L255、L300-L361
  - **问题**：切换家庭或首次加载时，在 `resolveSingleFileUrl` 完成前 `<image>` 会短暂显示旧家庭头像或直接渲染 `cloud://`（非上传成员会因云存储权限裂图），且缺 `binderror` 回退；传错头像后无法清除恢复默认；`chooseAvatarImage` 异常时存在重复调用 `wx.hideLoading()` 的问题。
  - **建议改法**：`cloud://` 头像仅在换取临时 HTTPS URL 后渲染，切换/清空前先重置 `avatarDisplayUrl`；为 `<image>` 添加 `binderror` 回退默认头像；头像操作支持「恢复默认头像」，并将 loading 覆盖完整上传与保存流程。

---

## P2（可选优化）

- [ ] **15. 部分次要按钮字号与点击热区过小，且弹窗/空状态漏配长辈超大字模式**
  - **文件路径**：`miniprogram/pages/family/family.wxss`
  - **大致位置**：L193-L202、L620-L632、L768-L807
  - **问题**：标准模式下 `mini-copy-tag`（`20rpx`）、`member-remove-btn`（`21rpx`）、`reset-code-link` 和无内边距的 `leave-family-link`（`23rpx`）偏小难按；开启长辈模式后，`modal-avatar-title`、`import-textarea`（仍 `24rpx`）、`empty-family-title` 均未放大。
  - **建议改法**：小操作标签字号提升至 `24rpx~26rpx` 并增大点击内边距（触控高度 ≥ 64rpx）；在 `.elder-mode` 下补齐上述元素的字号与行高适配。

- [ ] **16. 宝宝档案「未填写」项点击无引导，编辑弹窗输入框缺少提示与长度限制**
  - **文件路径**：`miniprogram/pages/family/family.wxml`、`miniprogram/pages/family/family.js`
  - **大致位置**：`family.wxml` L47-L62、L210-L255；`family.js` L287-L296
  - **问题**：医保/接种证号为「未填写」时整行可点却毫无反应，出生日期/血型/出生体格同样点不动；编辑弹窗日期选择器缺少 `›` 箭头提示，宝宝小名、医保号、过敏输入框缺少 `placeholder` 或 `maxlength`（超长小名易撑坏卡片头部排版）。
  - **建议改法**：未填写的档案项点击直接打开编辑弹窗（已填写医保号仍保持一键复制）；日期框右侧加 `›` 图标，为各输入框补齐提示语与合理 `maxlength`（如小名 16 字）。

- [ ] **17. 弹窗缺少未保存修改保护，误触遮罩层会直接丢失已填内容**
  - **文件路径**：`miniprogram/pages/family/family.wxml`、`miniprogram/pages/family/family.js`
  - **大致位置**：`family.wxml` L192、L261、L282；`family.js` L497-L499、L598-L600、L841-L843
  - **问题**：编辑宝宝档案或粘贴备份文本时，手指误点顶部灰蒙层会立即关闭并清空输入，无任何挽留提示。
  - **建议改法**：打开弹窗时记录初始表单快照，关闭前对比是否有改动，有改动时弹出「放弃未保存的修改？」二次确认。

- [ ] **18. 过敏警示条不可查看明细，且记录超 2,000 条后全家/成员统计会被上限截断**
  - **文件路径**：`miniprogram/pages/family/family.wxml`、`miniprogram/pages/family/family.js`（关联 `miniprogram/services/storage.js`）
  - **大致位置**：`family.wxml` L41-L45、L106-L120；`family.js` L179、L269；`storage.js` L1327
  - **问题**：顶部过敏警示仅展示食材名串，点击不能查看具体过敏日期、症状备注或跳转对应喂养记录；家庭页通过 `listRecords()` 拉取上限 2,000 条来算累计记录数，长期使用超过 2,000 条后「全家累计」与成员统计会停滞在上限值且流量开销大。
  - **建议改法**：点击过敏警示条支持展开过敏详情弹窗（列出每项的最近记录日期与备注）；当拉取数量达到 2,000 上限时显示 `2000+`，或由云函数新增轻量聚合统计接口直接返回准确总数与成员计数。
