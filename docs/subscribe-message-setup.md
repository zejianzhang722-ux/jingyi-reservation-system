# 订阅消息配置说明

小程序端已预留订阅能力，**模板 ID 由账号在微信公众平台选用后填入**（模板库不能用代码创建），本文件说明选哪个模板、字段怎么对、代码在哪里。

## 一、配置位置

1. 微信公众平台 → 功能 → 订阅消息 → **我的模板** → 从公共模板库选用
2. 复制模板 ID，填入 `miniapp/config/subscribe-templates.js` 对应项的 `templateId`
3. 核对 `keywordKeys` 与模板实际关键词顺序（不一致时按模板页面显示的 `thing1/time2/phrase3` 改）
4. 小程序「我的 → 订阅消息管理」页会显示「已配置 N 项」

## 二、四个场景与建议模板

| 场景 | key | 建议选用模板 | 关键词顺序 | 数据来源 |
|---|---|---|---|---|
| 预约审核结果 | `APPROVED` | 预约结果通知 / 审核结果通知 | thing1 预约项目、time2 预约时间、phrase3 审核结果、thing4 备注 | `management.js` 审批动作 |
| 签到提醒 | `CHECKIN` | 预约提醒 / 日程提醒 | thing1 预约项目、time2 开始时间、thing3 地点 | `scheduler.js` 开始前 10 分钟 |
| 信用分变动 | `CREDIT` | 积分变动通知 / 账户变动通知 | thing1 变动原因、number2 本次变动、number3 当前分值 | `operations.js` changeCredit |
| 结束提醒 | `ENDING` | 预约提醒 | thing1 预约项目、time2 结束时间 | `scheduler.js` 结束前 15 分钟 |

模板关键词的具体名称以公众平台模板页面显示为准，不同模板可能叫「预约内容」「预约时间」等。

## 三、代码位置

| 文件 | 作用 |
|---|---|
| `miniapp/config/subscribe-templates.js` | 模板 ID 与字段映射的单一来源 |
| `miniapp/services/subscribeMessage.js` | 读配置、拉起 `wx.requestSubscribeMessage`、给设置页提供状态 |
| `pages/subscribe-settings/` | 订阅消息管理页（显示已配置项、更新授权） |
| `pages/reservation-confirm/reservation-confirm.js:333` | 提交预约时顺势拉起授权 |

未配置任何模板时不会弹窗，避免出现空白授权框。

## 四、尚未实现：服务端下发

现在只有「站内通知」（写入 `notifications` 集合，消息页可见），**没有真正推送订阅消息**。要推送还差两步：

1. 用户 `openid` 持久化：登录时把 `cloud.getWXContext().OPENID` 写入 `jingyi_users`（当前未存）；
2. 云函数侧调用 `cloud.openapi.subscribeMessage.send`，按上表映射填充 `data`，并在 `notifications` 写入成功后发送。

一次性订阅的规则：用户每授权一次，只能收到一条对应模板的消息。因此提交预约时授权、审批后发送，是一对一的关系；若要多条提醒（签到 + 结束），需要用户分别授权两个模板。

## 五、注意事项

- iOS/Android 一致，均可在小程序内订阅；消息到达依赖用户授权与微信模板审核状态。
- 订阅消息模板有行业限制，部分模板需要类目匹配才能选用，以公众平台可选范围为准。
- 模板 ID 不属于密钥，但建议仅在发布前填写，避免测试环境误发。
- 相关规则以微信官方「订阅消息」文档为准：https://developers.weixin.qq.com/miniprogram/dev/framework/open-ability/subscribe-message.html

## 六、已实现（2026-11-28 晚）

模板已按用户提供的顺序落库：审核结果 `IDUQY160...`、签到提醒 `af_1Qj13...`、即将结束 `iBp0BBR...`、信用分变更 `hEH-xm-Z...`。

实现方式为 **outbox**：写通知时在 `notifications` 记录上挂 `push_kind/push_status/push_vars`，事务提交后由 `push.flush()` 发送，失败不影响业务结果。

| 触发场景 | 挂载点 | 模板 |
|---|---|---|
| 审核通过 / 驳回 | `reservations.js` 的 `notify()` | APPROVED |
| 开始前 10 分钟提醒 | `scheduler.js` | CHECKIN |
| 结束前 15 分钟提醒 | `scheduler.js` | ENDING |
| 自动爽约扣分 | `scheduler.js` | CREDIT |
| 巡查确认缺席扣分 | `checkin.js` | CREDIT |

配套：
- `auth.js` 登录时把 `cloud.getWXContext().OPENID` 写入账号（HTTP 网关登录无 openid，会跳过推送并标记 `skipped`）。
- 写操作请求结束、以及每轮定时任务结束，都会 `flush` 一次（定时任务带失败重试，上限 20 条）。
- 发送状态回写 `push_status`：`sent` / `failed`（含 `push_error`，如 43101 未授权、47003 关键词不匹配）/ `skipped`（缺 openid）。
- 小程序版本状态由环境变量 `PUSH_STATE` 控制，默认 `developer`（开发版可测）；正式发布前改为 `formal`。

## 七、真机验证步骤

1. 用开发版小程序登录一次（触发 openid 落库）
2. 提交一条预约，让管理员审批通过
3. 应收到「预约审核结果」订阅消息；后台 `notifications` 里该条 `push_status` 应为 `sent`
4. 若为 `failed` 且 `push_error` 含 `47003`，说明模板关键词与代码映射不一致，需按模板实际关键词调整 `push-templates.js`

## 八、PUSH_STATE 切换步骤（暂不改，记录备查）

`PUSH_STATE` 决定 `cloud.openapi.subscribeMessage.send` 的 `miniprogramState` 字段，不匹配会导致发送失败（如正式版传 developer 报 41030/无效状态）。

| 阶段 | 取值 | 何时用 |
|---|---|---|
| 开发版（工具内预览、真机调试） | `developer` | 当前默认，未发布时用 |
| 体验版（给老师/同事试用） | `trial` | 上传体验版后 |
| 正式版（线上用户） | `formal` | 提审通过、发布上线后 |

切换命令（改环境变量并等函数更新完成）：

```bash
cd D:/敬一书院/jingyi-reservation-system/.codex-tools/tcb
# 编辑 cloudbaserc.json 的 functions[0].envVariables，增加/修改：
#   "PUSH_STATE": "formal"
printf '\n' | tcb config update fn reservationApi -e reserve-a-room-d4g774yxc0f7eca31
```

注意：
- `tcb config update` 检测到环境变量会弹交互选择，`printf '\n'` 选「Override」；执行前先确认云端没有其它环境变量（用 `tcb fn env pull` 查），否则会覆盖。
- 变量在**冷启动**时读取，改完建议等 1–2 分钟或触发一次调用再测。
- 发布顺序：先设 `formal` → 再发布版本；提前设会导致体验版测试失败。

## 九、场景遍历与待补模板（2026-11-28）

### 宿生端

| 场景 | 页面/触发 | 站内通知 | 订阅消息 | 建议 |
|---|---|---|---|---|
| 提交预约 | `reservation-confirm` | ✅ | — | 不需要推送（用户在页面上） |
| 审核通过 | `reservation-detail` | ✅ | ✅ `APPROVED` | 已覆盖 |
| 审核驳回 | 同上 | ✅ | ✅ `APPROVED`（未通过） | 已覆盖 |
| 开始前 10 分钟 | — | ✅ | ✅ `CHECKIN` | 已覆盖 |
| 结束前 15 分钟 | — | ✅ | ✅ `ENDING` | 已覆盖 |
| 爽约扣分 | `credit-detail` | ✅ | ✅ `CREDIT` | 已覆盖 |
| 完成预约加分 | `credit-detail` | ❌ | ❌ | 复用 `CREDIT`（delta 为正），P2 |
| 预约被取消（本人/管理员） | `my-reservations` | ✅ 仅站内 | ❌ | 并入 `APPROVED` 状态变更或新增 `STATUS`，P1 |
| 候补加入 / 递补成功 / 过期 | `room-detail`、`room-timeline` | ❌ | ❌ | **新增 `WAITLIST`，P0** |
| 组团：成员加入 / 成团 / 审批结果 | `group-reserve`、`group-list` | ❌ | ❌ | **新增 `GROUP`，P0** |
| 海报申请结果 | `poster-apply` | ✅ | ❌ | **新增 `POSTER`，P1** |
| 反馈被回复 | `feedback` | ❌ | ❌ | **新增 `FEEDBACK`，P1** |
| 限制/封禁解除 | `credit-detail` | ❌ | ❌ | 复用 `CREDIT` 或新增账号状态模板，P2 |
| 签到/签退成功、扫码核验、阅览室进出 | 对应页面 | 页面内反馈 | — | 不需要推送 |
| 公告、规则更新 | `index`、`rules` | 页面展示 | — | 广播类不适合订阅消息 |

### 管理端

| 场景 | 页面 | 站内 | 订阅消息 | 建议 |
|---|---|---|---|---|
| 新预约待审核 | `admin-reservation` | ✅ 列表 | ❌ | **新增 `ADMIN_TODO`，P1** |
| 辅导员待审（counselor_pending） | 同上 | ✅ | ❌ | 同上，按角色分别推送 |
| 海报待审 | `admin-poster` | ✅ | ❌ | 同上 |
| 反馈待处理 | `admin-feedback` | ✅ | ❌ | 同上 |
| 组团待审核 | `group-list` | ✅ | ❌ | 同上 |
| 巡查/核验异常 | `admin-scan`、`verification` | 页面内 | — | 不需要 |
| 统计报表 | `admin-stats` | 页面内 | — | 不需要 |

### 关键前提

一次性订阅是「授权一次 → 收一条」。目前只在提交预约时请求授权，因此候补、组团、海报、反馈这些场景**即使模板配置了也没有授权额度**，需要在对应动作时补一次 `requestSubscribe`（例如加入候补、发起组团、提交海报、提交反馈）。这一步要改客户端，待模板 ID 确定后一起做。

## 十、模板映射总表（2026-11-28 20:30 更新）

| key | 场景 | Template ID | 关键词 |
|---|---|---|---|
| `APPROVED` | 审核通过/驳回/管理员取消 | `IDUQY160…` | thing1 项目、time2 时间、phrase3 结果、thing4 备注 |
| `CHECKIN` | 开始前 10 分钟 | `af_1Qj13…` | thing1 项目、time2 开始、thing3 地点 |
| `ENDING` | 结束前 15 分钟 | `iBp0BBRB…` | thing1 项目、time2 结束 |
| `CREDIT` | 爽约扣分 / 完成加分 | `hEH-xm-Z…` | thing1 原因、number2 变动、number3 当前 |
| `WAITLIST` | 候补递补成功 / 过期 | `l0m6n2i4…` | thing1 项目、time2 时间、thing3 提示 |
| `GROUP` | 成员加入 / 成团 / 审批结果 | `EM_gP8r-…` | thing1 组团名、thing2 进度、phrase3 状态 |
| `FEEDBACK` | 反馈被回复 | `UGzOFP2M…` | thing1 反馈内容、thing2 回复 |
| `POSTER` | 海报通过/驳回（**复用 APPROVED**） | 同 `IDUQY160…` | 同上，字段按海报填 |
| `ADMIN_PENDING` | 管理端待办（模板待选） | 空 | 见下一节建议 |

### POSTER 复用审核结果模板的代价

技术上可行：`phrase3` 写「已通过/未通过」，`thing1` 填海报标题，`thing4` 填备注。但 `time2` 在预约模板里叫「预约时间」，我们填的是海报张贴起始日——**用户会看到「预约时间：2026年11月29日 00:00」这种别扭文案**。

如果在意体验，就在公众平台另选一个「内容审核结果」类模板给海报；不在意就保持复用，功能不受影响。

## 十一、管理端待办模板：选型建议

管理员需要知道「有新东西要处理」，这类模板在公共库里通常叫 **待办提醒 / 工作提醒 / 审批提醒**。

| 方案 | 关键词顺序 | 说明 |
|---|---|---|
| **方案 A（推荐）** | `thing1` 待办类型（如「预约待审核」）、`number2` 待处理数量、`time3` 提醒时间 | 与代码里 `ADMIN_PENDING` 的构造一致，填 ID 即可用 |
| 方案 B | `thing1` 待办类型、`thing2` 处理入口（如「管理端-预约审核」）、`time3` 时间 | 公共库没有 number 字段时用，需要把 `build` 的 `number2` 改成 `thing2` |
| 方案 C | 用「审核结果通知」类 | 不推荐：字段语义是「结果」，表达不了「有 N 条待办」 |

选型标准：字段里至少要有一个**文本**位和一个**数量或时间**位，否则表达不了「几条待办」这个核心信息。

两个前提：

1. 管理员必须用**小程序端**登录（`/auth/login/admin-miniapp`）才会记录 openid；网页后台登录不产生 openid，拿不到推送对象。
2. 管理员每授权一次只能收一条，建议在进入管理端首页时请求一次授权，并按「有新待办才推」控制频率，避免打扰。

## 十二、关于「没有授权也能推送」

**做不到，这是平台规则，不是配置问题。**

- 一次性订阅：用户每点一次允许，只能收一条对应模板的消息；
- 长期订阅：只对政务、医疗、交通、金融、教育等特定行业开放，个人主体基本申请不到；
- 绕过授权下发属于违规，会导致模板被封、小程序被处罚。

合规的替代手段（提高触达率，不是绕过）：

1. **在关键动作处请求授权**——已在「发起组团、提交海报、提交反馈」三处补上，加上原有的「提交预约」共 4 处；
2. **站内强提醒**——消息页未读数 + tabBar 角标（`wx.setTabBarBadge`），进入小程序即可看到；
3. **短信/邮件**——需要用户留手机号/邮箱，有成本，且只适合极关键事件；
4. **公众号模板消息**——需要另建公众号并让用户关注，链路更长。

建议组合：站内红点 + 角标做日常提醒，订阅消息只用在「审核结果、候补递补、即将开始/结束」这四个高价值节点。

## 十三、触达率组合（2026-11-28 20:50 实现）

目标：在「无法绕过授权」的前提下，尽量让用户不漏消息。

### 1. 站内未读角标（已实现）

- `custom-tab-bar/index.js`：新增 `refreshUnread()`，调 `/notification/unread-count`，把未读数写到「消息」tab 的 `badge`；页面显示时（`pageLifetimes.show`）自动刷新，未登录或失败静默清零。
- `custom-tab-bar/index.wxml`：超过 99 显示 `99+`。
- `pages/notifications/notifications.js`：单条已读与「全部已读」后立即刷新角标。
- 说明：本项目 tabBar 是 `custom: true`，`wx.setTabBarBadge` 不生效，因此走自定义组件方案。

### 2. 管理端待办推送（已实现）

模板 `ADMIN_PENDING`：`T0Lm-_0OzSPN13rGg20M4vVZnHsNkEBsRk_21OWdJrU`，字段 `thing1` 待办类型、`number2` 数量、`time3` 时间。

| 触发 | 位置 |
|---|---|
| 预约提交后进入待审 | `reservations.js` create |
| 发起组团 | `reservations.js` groupRoutes |
| 提交海报 | `content.js` POST /poster |
| 提交反馈 | `content.js` POST /feedback |

`push.notifyAdmins()` 会给所有 `status=active` 且角色为 admin / counselor / super_admin 的管理员各写一条通知（带 `recipient_role`，消息列表按角色过滤），并挂 `ADMIN_PENDING` 推送意图。

实测证据：live check 提交海报后，`jingyi_notifications` 生成 `push_kind=ADMIN_PENDING`、`push_status=skipped`、`push_error=openid-missing`（HTTP 调用无 openid，符合预期）。

### 3. 授权点（用户点击触发）

| 场景 | 位置 |
|---|---|
| 提交预约 | `reservation-confirm.js`（原有） |
| 发起组团 | `group-reserve.js` 创建成功回调 |
| 提交海报 | `poster-apply.js` 提交成功回调 |
| 提交反馈 | `feedback.js` 提交成功回调 |
| 管理员登录 | `login.js` 管理员登录成功分支（每次登录授权一次，覆盖当日待办提醒） |

### 4. 已知限制

- 一次性订阅「授权一次、收一条」。管理员每次登录授权一次，等于每天登录能收一条待办提醒；如果要连续提醒多条，需要重复授权。
- 候补场景没有客户端入口（服务端有接口、推送已通），要做触达得先补 UI。
- 若后续要给管理员做「多条待办合并成一条」的提醒，可在 `notifyAdmins` 里聚合计数，避免消耗授权额度。

## 十四、待办聚合与云调用故障处理（2026-11-28 21:05）

### 1. 待办聚合（已上线）

`push.notifyAdmins()` 改为「管理员 + 自然日」一条汇总：

- 记录 id：`admin-digest:<adminId>:<YYYY-MM-DD>`，同一天不断累加 `data.counts`
- 文案：`海报待审核 1 · 反馈待处理 1`
- 推送节流：同一天内 **30 分钟只推一次**，其余靠站内角标
- 实测：live check 提交海报 + 反馈后，数据库只产生一条 `type=admin_digest`、`content=海报待审核 1 · 反馈待处理 1`

好处：一天来 10 条待办，最多消耗 1–2 次订阅额度，而不是 10 次。

### 2. 云调用故障（重要）

实测 `cloud.openapi.subscribeMessage.getTemplateList` 与 `subscribeMessage.send` 都返回：

```
-501001 invalid wx openapi access_token
```

即**云调用通道在当前环境不可用**，与用户是否授权、openid 是否存在无关。这意味着：不修好这条链路，真机上一条订阅消息都不会到。

### 3. HTTP 回退通道（已实现，待配密钥）

新增 `wechat.js`，走官方 HTTP 接口：

| 能力 | 接口 |
|---|---|
| access_token | `cgi-bin/token`（内存缓存，提前 1 分钟过期） |
| 模板列表 | `wxaapi/newtmpl/gettemplate` |
| 发送订阅消息 | `cgi-bin/message/subscribe/send` |

`push.js` 的发送逻辑：先试云调用，遇错自动回退 HTTP；只有两条都失败才记 `failed`。

**需要配置环境变量**（在云开发控制台 → 云函数 → reservationApi → 配置 → 环境变量）：

| 变量 | 值 |
|---|---|
| `WX_APPSECRET` | 小程序 AppSecret（公众平台 → 开发 → 开发管理 → 开发设置） |
| `WX_APPID` | 可选，默认已内置 `wx32664cf227b1a20f` |

配置后无需改代码，冷启动即生效。

### 4. 模板关键词核对接口

| 接口 | 作用 |
|---|---|
| `GET /admin/push/templates` | 读取账号真实选用的模板（含关键词顺序），云调用失败自动走 HTTP |
| `GET /admin/push/verify` | 把代码里 `push-templates.js` 的字段顺序与微信侧真实关键词逐项比对，返回 `expected` / `actual` / `match` |
| `POST /admin/push/probe` | 用非法 openid 试发，区分「openid 无效（40003，通道正常）」与「access_token 无效（-501001，通道故障）」 |

配置 AppSecret 后先跑 `/admin/push/verify`，`mismatched` 必须为 0 再上真机；不为 0 就按返回的 `actual` 调整 `push-templates.js` 的 `build()` 字段顺序。

## 十五、关键词实读结果与候补功能（2026-11-28 21:20）

### 1. 实读结果（mismatched 0/9）

配置 `WX_APPSECRET` 后调用 `GET /admin/push/verify`，拿到微信侧真实模板。**此前按猜测写的字段全部不匹配**，已按实际重写：

| key | 模板标题 | 真实关键词顺序 |
|---|---|---|
| `APPROVED` / `POSTER` | 审核结果提醒 | thing25 申请人 / thing15 预约项目 / character_string14 活动时间段 / phrase5 审核结果 / thing8 审核说明 |
| `CHECKIN` | 签到提醒 | thing4 签到地点 / time8 活动日期 / time19 预约时间 / time3 签到时间 / phrase21 签到状态 |
| `ENDING` | 预约即将结束提醒 | thing4 空间名称 / character_string7 座位编号 / time8 开始时间 / time2 结束时间 / thing3 温馨提示 |
| `CREDIT` | 积分变更通知 | thing3 变更原因 / thing2 变更数量 / thing1 当前积分 / thing12 学员名称 / date4 变更时间 |
| `WAITLIST` | 候补结果通知 | phrase1 候补结果 / thing6 姓名 / thing2 活动名称 / time3 活动时间 / thing5 温馨提示 |
| `GROUP` | 拼团进度通知 | phrase4 拼团状态 / thing5 拼团名称 / thing6 组团人 / number2 成团人数 / thing3 温馨提示 |
| `FEEDBACK` | 意见反馈通知 | thing1 问题类型 / thing2 异常原因 / thing3 反馈结果 / thing4 备注 |
| `ADMIN_PENDING` | 待审批通知 | short_thing23 申请类型 / name1 申请人 / time16 预约时间 / thing7 任务名称 / number8 审批人数 |

两个坑：
- 「活动日期」在模板里是 `time` 类型，只能传 `yyyy年M月d日 HH:mm`，传纯日期会被拒；
- 「变更数量」是 `thing`，不是 `number`，要带单位写成「-20分」。

`cloud-push-check` 现在会读取 `.codex-tools/push-verify.json`，**字段与微信模板不一致就直接失败**，防止以后改错。

### 2. 候补功能（已实现）

| 层 | 内容 |
|---|---|
| 接口 | `GET /reservation/waitlist` 返回我的候补 + 同队列位次；`POST` 加入（原有限额/信用分/满员校验）；`DELETE /reservation/{id}/waitlist` 退出 |
| 入口 | `room-timeline` 选中的时段被占用时，弹「该时段已满 → 加入候补」，成功后显示排位并顺手请求订阅授权 |
| 展示 | `my-reservations` 顶部「候补中」卡片：房间/时段/日期/第 N 位共 M 人，可退出 |
| 递补 | 取消/驳回/爽约三处复用 `promoteWaitlist`，按 created_at 先进先出，逐个跑完整校验后转正并推送 `WAITLIST` |

### 3. 顺带修复

`my-reservations.js` 与 `reservation-detail.js` 里「取消预约」调用的是 `request.delete`，而 `utils/request.js` 只导出 `del` —— 学生端取消预约会直接抛 `request.delete is not a function`。已改为 `request.del(url, {}, { silent: true })`。
