# 2026-11-28 云端发布准备进度

用户已确认暂无域名，先完成发布准备，不购买域名。开发者工具已恢复显示，目标云环境控制台可读取。

## 已完成并验证

- 默认连接修复：开发版、体验版、正式版默认走云函数；旧cloudBusinessEnabled=false缓存不再误导到本地。开发版仅显式reservationTransport=http时保留本地调试。网络设置开关联动新选项。
- 真实登录页面验证：模拟旧flag=false、新模式为空，测试学生登录成功，跳转pages/index/index。证据 .codex-tools/cloud-login-transport-result.json，截图cloud-login-fixed.png。测试脚本最初2.5秒等待太短曾误判失败，之后实际会话与首页确认成功。
- 官方preview成功，包大小1593613字节，二维码及元数据在.codex-tools/login-fixed-preview.*。
- 当前22项本地检查通过：node scripts/cloud-check-all.js。含内容上传安全、用户权限、核验、自动任务、备份和本地恢复演练。
- 新增content/operations/verification/scheduler/accounts/media/collections与接线，数据库集合已初始化，保留独立测试数据。
- 2026-11-28重新部署reservationApi成功。实云重新验证图片上传、头像显示、海报审批、反馈、加密备份全部通过，见.codex-tools/cloud-launch-live-result.json。当前函数info显示Active、超时60秒、Nodejs16.13，Jimp兼容路径使图片处理可用。
- 实云HTTPS验证登录、权限拒绝、手动自动任务、阅览室进出、反馈处理、海报申请审批与学生可见、加密备份35集合及完整性验证成功。证据.codex-tools/cloud-launch-live-result.json。
- 网页后台生产构建成功：D:/CodexTools/jingyi-cloud-verify/admin-release。
- 网页后台已部署到测试用 CloudBase 默认域名，页面HTTP 200，跨域预检204、带Origin的后台登录200。正式公网分发仍需备案自有域名。
- 真实学生预约→后台待审批→管理员通过→学生查到通过状态→取消测试预约，全链路实云通过（合成测试账号、测试房间）。
- 36个业务集合权限为ADMINONLY，微信开发者工具实测直接读取与新增均被拒；云存储规则为ADMINONLY，收紧后图片上传及加密备份仍通过。
- 定时触发器已修正实际识别逻辑，18:28云函数日志返回维护计数且数据库记录更新；伪造的客户端定时事件返回501。为节省资源，触发器已改为每5分钟，18:35实触发再次更新scheduler-last-run。
- auth退出登录版本吊销，实云旧refresh401。
- store忽略含_openid的客户端来源记录，防止默认数据库规则下客户端伪造业务账号。实云创建临时伪造测试账号后登录被401拒绝，探针已清理。

## 尚未完成，不能宣称正式上线

- 函数运行时目前实查仍为Nodejs16.13。CLI曾报告升级到Nodejs20.19成功，但随后的函数详情仍显示Nodejs16.13，因此以实查为准。Node16下图片处理回退Jimp，实云正常，60秒超时已生效。
- 当前5分钟触发器已实查运行正常，正式上线仍需监控额度和业务日志。
- 未做腾讯云独立空环境恢复演练，只有本地隔离适配器真实加密恢复演练；云文件需另行备份。
- 真实账号和房间未导入；正式小程序未提交审核。网页后台仅在默认测试域名，不适合正式分发；自有备案域名、微信隐私与类目/审核仍需账号办理。个人主体与实际书院业务的备案适配还需按真实情况处理。

## 继续时

1. 保持默认域名仅用于联调；取得备案自有域名后配置正式入口。真实账号与房间需在正式发布前导入。
2. 完成微信隐私、类目、备案与体验版/正式版审核；无真实名称与业务资质时不得提交不实信息。

可用自动化端口现为9434（9432曾连接但响应挂起，重新auto9434后正常）。官方IDE HTTP端口9427。不要打印测试凭据或签名密钥。

## CloudBase CLI 实操记录

用户确认授权当前环境后，`tcb env list` 显示目标环境为个人版，Active，到期2027-05-27。不能据此认定到期后永久免费。
`tcb hosting deploy` 的 `cloudPath` 省略即上传到根；写成 `/` 会被解析成本机路径。误传目录此前已清除并重新上传。

## 19:00 前后：定时任务优化与订阅消息（补记）

- **运行时更正**：`tcb config update` 回执写「runtime=Nodejs20.19」，但 `cli cloud functions info` 实查仍为 **Nodejs16.13**、timeout 60。以实查为准：运行时未升级成功，图片处理实际走 Jimp 兜底；sharp 无论 16 还是 20 都装不上 `@img/sharp-linux-x64` 平台包。
- **定时任务改为条件查询**：`scheduler.js` 从「分页扫全表」改为按 `status in (approved, checked_in, completed)` + `date` 三天窗口（昨天/今天/明天）查询；`store.js` 增加 `command` 以便构造 `gte`/`in`。窗口内逻辑未改。
  - 验证：`cloud-scheduler-check` 通过、`cloud-check-all` 22/22、云端 `POST /admin/tasks/run` 正常返回、`cloud-live-check` failures 为空。
  - 效果：每轮数据库调用约 15–20 次降到 3–5 次，5 分钟一次的月消耗预计由约 3,660 点降到 1,000–1,200 点。
  - 权衡：函数停摆超过一天时，窗口外旧记录不再处理；5 分钟频率下无风险。
- **订阅消息**：新增 `miniapp/config/subscribe-templates.js` 作为模板单一来源，重写 `services/subscribeMessage.js`（未配置模板时不拉起空白授权框）。模板 ID 需在公众平台选用后填入，选型与字段映射见 `docs/subscribe-message-setup.md`；服务端下发尚未实现（缺 openid 持久化）。
