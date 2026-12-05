# 云开发迁移状态

采用用户已确认的成长计划环境 `reserve-a-room-d4g774yxc0f7eca31`。小程序通过 wx.cloud.callFunction 调用 reservationApi，网页通过 HTTPS 网关调用相同业务处理入口，保留 `/api/v1` 路径及 `{code,message,data}` 响应结构。

## 已实施

- 文档型数据库适配和 `jingyi_` 集合。
- 独立验证登录身份、角色与管理范围；不信任客户端传入角色。
- 管理员口令加密保存，签名密钥持久化在环境内，刷新凭据单次使用。
- 房间、座位、预约、审批、组团、候补、通知、签到和基础管理接口。
- 房间日期及用户日期锁、事务、重复提交控制和状态校验。
- 业务实体使用兼容现有客户端的安全整数 ID，数据库 _id 为其字符串形式。
- 开发版和体验版提供连接切换开关，网页提供 dev:cloud 启动命令。
- 函数部署、独立测试数据初始化、小程序与网页实际预约审批联调。

当前仍采用现有账号口令登录方式，没有把微信身份自动映射为业务账号。初始化凭据仅存于忽略提交的本机文件。

## 验证

本地检查包括 cloud-auth-check、cloud-reservations-check、cloud-management-check、cloud-checkin-check、cloud-readiness-check、wechat-cloud-check、request-refresh-check、network-config-check。实际云端还验证了学生提交、网页审批和学生详情状态同步。

## 待完成

上传、海报、反馈、阅览室专项流程、自动任务及备份尚未迁移。未导入真实业务数据，未发布公网后台网站或正式小程序版本。完整正式上线需要完成这些工作及业务验收。

当前连接和验证说明见 [wechat-cloud-setup.md](./wechat-cloud-setup.md)。
