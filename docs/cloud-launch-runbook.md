# 云端上线 Runbook（2026-11-28）

配套文档：[cloud-launch-progress.md](./cloud-launch-progress.md)（进度与阻塞）、[wechat-cloud-setup.md](./wechat-cloud-setup.md)（环境与入口）。

环境：`reserve-a-room-d4g774yxc0f7eca31`｜函数：`reservationApi`｜AppID：`wx32664cf227b1a20f`
网关：`https://reserve-a-room-d4g774yxc0f7eca31-1543181594.ap-shanghai.app.tcloudbase.com/api/v1`

## 步骤 0｜运行时（当前可用）

实测函数运行时为 **Nodejs16.13 / 超时 60s**。`sharp` 无法在当前云端安装结果中加载，图片处理自动退到 `jimp`；实云上传和头像显示已通过。

- `content.js` 的 `normalizeImage` 优先用 sharp，加载失败自动退到纯 JS 的 `jimp`。
- 开发者工具 CLI **没有**修改运行时的命令（只有 list / info / deploy / inc-deploy / download），只能在云开发控制台 → 云函数 → 版本与配置里改。
- 后续可升级到 Nodejs20.19，但必须以 `tcb fn detail` 核验。曾执行配置更新并显示成功，函数详情仍显示 Nodejs16.13，故未将升级视为完成。
- 若控制台始终无法操作：可「删除并重建」函数，但会丢触发器与配置，需重配 `config.json` 触发器与环境变量，不建议作为首选。

## 步骤 1｜部署云函数（P0，已跑通）

日常发布用云端装依赖，不传 node_modules：

```bash
cd "D:/Program Files (x86)/Tencent/微信web开发者工具"
./cli.bat cloud functions deploy --env reserve-a-room-d4g774yxc0f7eca31 \
  --names reservationApi --project "D:/敬一书院/jingyi-reservation-system/miniapp" \
  --remote-npm-install
```

- 最近实测：19 文件 / 75.9KB，云端装依赖完成后函数为 Active
- 查看运行时与状态：`./cli.bat cloud functions info --env <envId> --names reservationApi --project <miniapp>`
- **不要**用 `--paths` 上传含 node_modules 的整包（实测 12.7MB / 2532 文件）：更新窗口会拉长，期间请求直接返回 `Function code exception`，且再部署会被拒（`当前函数处于Updating状态`）
- 兜底打包脚本（仅当云端装依赖失败）：`node scripts/cloud-pack-function.js .codex-tools/deploy/reservationApi`，产物含 `@img/sharp-linux-x64`，务必在无人使用时段上传

部署后确认：

- 环境变量 `ADMIN_ORIGIN` = 后台实际访问源（未设则浏览器跨域被拦）
- `config.json` 已声明定时触发器 `reservationMaintenance`（每5分钟）；IDE部署不会自动创建触发器，已另用 `tcb fn trigger create` 创建并验证真实触发。

## 步骤 2｜复跑云端联调

```bash
cd D:/敬一书院/jingyi-reservation-system
node scripts/cloud-check-all.js          # 期望 22/22
node scripts/cloud-live-check.js --test-accounts   # 真实网关
```

`cloud-live-check` 输出写入 `.codex-tools/cloud-launch-live-result.json`，`failures` 必须为空。已实测：

- `/upload` 返回 `fileID` 以 `cloud://` 开头
- `/user/profile` 的 `avatar` 为 `https://` 临时地址，`avatarFileId` 保留原始 fileID

## 步骤 3｜托管后台（测试入口已发布）

产物已构建并部署到 CloudBase 默认测试域名，接口地址内联为绝对网关地址：

```bash
cd admin
VITE_API_BASE_URL=https://reserve-a-room-d4g774yxc0f7eca31-1543181594.ap-shanghai.app.tcloudbase.com/api/v1 \
  npx vite build --outDir dist-cloud
```

托管两种路径：

| 路径 | 说明 | 成本/前置条件 |
|---|---|---|
| CloudBase 默认域名（当前方案） | 上传 `admin/dist-cloud/` 或 `.codex-tools/admin-dist-cloud.zip`，得到 `<环境id>.tcloudbaseapp.com` | 0 元、免备案；官方文档明确默认域名仅供测试——浏览器直访会插入「访问提示中间页」，且平台有风控，不建议正式分发 |
| 自定义域名 | 绑定已 ICP 备案的域名 | 需域名（首年 0–1 元的 .top/.icu/.xyz 可备案，续费几十元）+ 实名 + 备案 7–20 工作日；CloudBase 环境可作接入点，但免费环境是否支持备案需以控制台为准 |

备案与域名结论以 CloudBase 官方文档为准：默认域名限制见 https://docs.cloudbase.net/service/alias ，HTTP 网关/自定义域名见 https://docs.cloudbase.net/service/introduce 。

当前实际入口 `https://reserve-a-room-d4g774yxc0f7eca31-1543181594.tcloudbaseapp.com` 已返回HTTP 200；跨域预检204、带Origin的后台登录200。网页路由采用 `/#/login` 格式，刷新登录链接HTTP 200。更换正式域名后须同步更新 `ADMIN_ORIGIN` 并复测。

注意：`dist-cloud` 内 `Monitor.vue` 的 socket.io 实时通道在静态托管下不可用，页面会显示「实时更新暂不可用」，属已知降级，不阻断审批主流程；如需恢复，改为 30s 轮询场地状态。

## 步骤 4｜小程序提审（P2）

1. 客户端已按环境自动切换：`envVersion` 为 `trial`/`release` 时强制走云函数（`utils/cloud-api.js`），无需用户手动开「网络设置」开关。
2. 开发者工具上传版本 → 设为体验版 → 按 `docs/user-guide.md` 走一遍学生预约、宿管核验、管理端审批。
3. 提审前在账号后台确认：服务类目、用户隐私保护指引（位置信息 `getLocation`、相册/相机用于头像与海报、学号与姓名）、`requiredPrivateInfos` 已在 `app.json` 声明。
4. 审核规则以微信官方最新规范为准。

## 步骤 5｜安全收口与验收（P1）

- 数据库：36个 `jingyi_*` 集合已设为「仅管理端可读写」，开发者工具小程序直连读取与新增均被拒。
- 云存储：已设为「仅管理端可读写」，云函数代传图片与生成私有备份仍通过实云验证。
- 备份：调 `POST /admin/backup` 生成包 → `POST /admin/backups/:fileName/verify` 校验 → 至少在测试环境做一次真实恢复演练（当前仅本地适配器验证过）。
- 回归：`npm run check:all` 与 `node scripts/cloud-check-all.js` 双绿。

## 步骤 6｜回滚

- 云函数：控制台保留上一版本，异常时回退历史版本。
- 小程序：开发版可在网络设置中显式切回本地调试；体验版和正式版强制使用云端服务。
- 后台：静态托管保留上一份 `dist` 目录，直接替换即可。

## 验收标准

| 项 | 通过条件 |
|---|---|
| 云端联调 | `cloud-live-check` failures 为空 |
| 图片上传 | 头像与海报图上传后可显示，超 1MB 与伪装文件被拒 |
| 后台公网 | 公网地址可登录、审批、导出，无 CORS 报错 |
| 数据安全 | 客户端直连数据库/存储被拒 |
| 灾备 | 备份包可校验，恢复演练成功一次 |
| 小程序 | 体验版全流程通过，提审材料齐备 |
