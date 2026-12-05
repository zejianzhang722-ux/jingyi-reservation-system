const { execSync } = require('node:child_process')
const CloudBase = require('D:/CodexTools/cloudbase-hosting-config/node_modules/@cloudbase/manager-node')

const envId = 'reserve-a-room-d4g774yxc0f7eca31'
const raw = execSync('tcb secrets get -e reserve-a-room-d4g774yxc0f7eca31 --json', {
  shell: 'powershell.exe',
  encoding: 'utf8',
  stdio: ['ignore', 'pipe', 'pipe']
})
const credentials = JSON.parse(raw).data
if (credentials.envId !== envId || !credentials.secretId || !credentials.secretKey || !credentials.token) {
  throw new Error('当前云环境授权信息不完整')
}
const client = new CloudBase({
  envId,
  region: 'ap-shanghai',
  secretId: credentials.secretId,
  secretKey: credentials.secretKey,
  token: credentials.token
})

;(async () => {
  const current = await client.hosting.getWebsiteConfig()
  const website = current?.WebsiteConfiguration || current?.Website || current?.website || current
  console.log(JSON.stringify({ beforeKeys: Object.keys(website || {}), indexDocument: website?.IndexDocument || website?.indexDocument || null, errorDocument: website?.ErrorDocument || website?.errorDocument || null, routingRules: website?.RoutingRules ? 'present' : 'absent' }))
  if (!process.argv.includes('--apply')) return
  const result = await client.hosting.setWebsiteDocument({
    indexDocument: 'index.html',
    errorDocument: 'index.html',
    routingRules: [{ httpErrorCodeReturnedEquals: '404', replaceKeyWith: 'index.html' }]
  })
  const updated = await client.hosting.getWebsiteConfig()
  const next = updated?.WebsiteConfiguration || updated?.Website || updated?.website || updated
  console.log(JSON.stringify({ applied: result?.statusCode === 200 || !!result?.RequestId, indexDocument: next?.IndexDocument || next?.indexDocument || null, errorDocument: next?.ErrorDocument || next?.errorDocument || null }))
})().catch(error => { console.error(error.code || error.message); process.exitCode = 1 })
