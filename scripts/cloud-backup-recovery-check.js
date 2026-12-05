const assert = require('node:assert/strict')
const { decryptSnapshot, buildPlan, restoreIsolated } = require('./cloud-backup-recovery')
const { handle, TABLES } = require('../miniapp/cloudfunctions/reservationApi/backup')
;(async () => {
  const secret = 'independent-offline-material-test-only'
  const tables = Object.fromEntries(TABLES.map(name => [name, []]))
  tables.settings = [{ id: 'token-key', secret }, { _id:'initialized', initialized_at:'test' }]
  tables.users = [{ id: 123, name: 'private-user' }]
  const sourceStore = { list: async name => tables[name], get: async () => ({secret}), put: async () => {}, transaction: fn => fn(sourceStore) }
  let encrypted
  await handle({method:'POST', path:'/admin/backup', user:{id:1}}, {store:sourceStore, requireSuper(){}, fail(m){throw new Error(m)}, cloud:{async uploadFile({fileContent}){encrypted=fileContent;return {fileID:'test-only'}}}})
  const material = { version: 1, secret, sourceEnvId: 'production-env' }
  const snapshot = decryptSnapshot(encrypted, material)
  assert.equal(snapshot.collections.users[0].name, 'private-user')
  assert.throws(() => decryptSnapshot(encrypted, {...material, secret:'wrong-key-material'}))
  const tampered = Buffer.from(encrypted); tampered[40] ^= 1
  assert.throws(() => decryptSnapshot(tampered,material))
  assert.throws(() => buildPlan(snapshot,material,'production-env'))
  assert.throws(() => buildPlan(snapshot,material,'real-user-env'))
  const target = {}
  const db = { async count(name){return (target[name]||[]).length}, async create(name){target[name]||=[]},async write(name,row){target[name].push(structuredClone(row))},async read(name){return target[name]} }
  const plan = buildPlan(snapshot,material,'restore-drill-env')
  assert(!JSON.stringify(plan).includes(secret))
  await assert.rejects(restoreIsolated(snapshot,material,'restore-drill-env','wrong',db))
  const result = await restoreIsolated(snapshot,material,'restore-drill-env','restore-drill-env',db)
  assert.equal(result.verified,true)
  assert.deepEqual(target.jingyi_users,tables.users)
  await assert.rejects(restoreIsolated(snapshot,material,'restore-drill-env','restore-drill-env',db),/非空/)
  console.log('cloud-backup-recovery-check passed (local isolated adapter; no live cloud restore)')
})().catch(e=>{console.error(e);process.exitCode=1})
