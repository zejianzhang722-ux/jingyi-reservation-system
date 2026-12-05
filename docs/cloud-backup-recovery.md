# 云端加密备份的受控恢复

`scripts/cloud-backup-recovery.js` 默认只解密检查并显示集合名称、记录数和目标环境，不输出记录内容、账号口令或密钥，不写出明文备份。它没有公开 HTTP 恢复入口。

## 独立材料

管理员应通过授权的云控制台取得加密 `.jybak` 文件，并在独立受控位置保存以下 JSON。`secret` 对应备份生成时的 `jingyi_settings/token-key.secret`，不得粘贴在聊天、命令参数或版本库里。材料与备份必须分开保管；仅有加密文件而丢失材料不能恢复。密钥轮换前应保留旧版本材料。

```json
{"version":1,"sourceEnvId":"源环境 ID","secret":"由管理员离线保管的实际签名密钥"}
```

上述只是格式示意，没有创建或导出真实密钥。文件应放在项目外的受控目录，限制为管理员可读。云端图片文件不在数据库快照内，应另外通过腾讯云授权方式保留文件备份；恢复数据库不会自动复制图片。

## 默认检查

在项目根目录执行，路径替换成实际独立文件：

```powershell
node scripts/cloud-backup-recovery.js --backup D:/SecureRecovery/example.jybak --key-file D:/SecureKeys/key-material.json --target-env restore-drill-example
```

工具检查 AES-GCM 完整性、文件头、数据结构、集合清单、记录编号和重复记录。缺少当前版本要求的集合会拒绝恢复，旧版不完整备份须经过专门迁移后再使用。

## 向隔离环境恢复

先由管理员准备单独的空环境，名称中必须包含 `restore`、`recovery`、`drill` 或 `staging`。源环境和本项目正式业务环境都被拒绝作为目标。为该环境配置数据库只允许服务端访问，并确认没有应用连接它。

通过腾讯云合法授权获得只允许操作隔离环境的临时凭据，在当前终端环境变量中设置 `CLOUDBASE_SECRET_ID`、`CLOUDBASE_SECRET_KEY`、需要时的 `CLOUDBASE_SESSION_TOKEN`。不读取开发者工具、浏览器登录缓存或其他程序凭据。工具使用本项目已有 `@cloudbase/node-sdk` 依赖，需要先安装 `reservationApi` 的依赖。

```powershell
node scripts/cloud-backup-recovery.js --backup D:/SecureRecovery/example.jybak --key-file D:/SecureKeys/key-material.json --target-env restore-drill-example --apply-isolated --confirm-target restore-drill-example
```

执行前检查所有目标业务集合均为空，任何非空集合都会中止，绝不删除或覆盖旧记录。随后逐条写入，再读取所有恢复记录对比内容摘要。恢复过程不具备跨全部集合事务；网络或权限失败可能留下部分记录，工具会失败退出。此时保留失败环境用于诊断，另用新的空隔离环境重做，不要当作恢复成功。

成功输出 `verified:true` 只表示数据库记录在隔离环境中一致。还须在隔离环境逐项验证管理员登录、预约审批、核验、图片和文件访问，再由管理员制定真实生产恢复方案。工具主动禁止恢复到当前业务环境，不应改名绕过限制。

## 当前演练证据

运行 `node scripts/cloud-backup-recovery-check.js` 可验证真实备份路由生成的加密文件能被独立材料解密、错误材料和篡改文件被拒绝、目标误填被拒绝、非空目标被拒绝、写入后逐记录校验通过。该脚本使用内存隔离适配器，**不是腾讯云实际恢复演练**。实际隔离云环境恢复尚需管理员提供合法凭据和空目标环境；没有这些证据时不能宣称灾难恢复已验收。
