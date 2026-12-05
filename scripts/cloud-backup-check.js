const assert = require('node:assert/strict')
const { handle } = require('../miniapp/cloudfunctions/reservationApi/backup')
const tables = { settings: [{ id: 'token-key', secret: 'unit-test-secret-long-enough' }], users: [{ id: 1, name: 'private' }] }
const store = {
  async get(n,id) { return (tables[n] || []).find(x => x.id === id) },
  async list(n) { return tables[n] || [] },
  async put(n,row) { tables[n] ||= []; tables[n] = tables[n].filter(x => x.id !== row.id); tables[n].push(row); return row },
  async transaction(fn) { return fn(store) }
}
let file
const s = { store, cloud: { async uploadFile(o) { file = o.fileContent; return { fileID: 'cloud://private-backup' } }, async downloadFile() { return { fileContent: file } } },
  requireSuper(req) { if (req.user?.role !== 'super_admin') throw Object.assign(new Error('denied'), {status:403}) }, fail(m,status) { throw Object.assign(new Error(m),{status}) } }
;(async () => {
  const user = {role:'super_admin',id:2}
  await assert.rejects(handle({method:'POST',path:'/admin/backup',user:{role:'student'}},s),e=>e.status===403)
  const result = await handle({method:'POST',path:'/admin/backup',user},s)
  assert(!file.includes(Buffer.from('private')))
  const verified = await handle({method:'POST',path:'/admin/backups/'+result.fileName+'/verify',user},s)
  assert.equal(verified.valid,true)
  file[40] ^= 1
  await assert.rejects(handle({method:'POST',path:'/admin/backups/'+result.fileName+'/verify',user},s),e=>e.status===422)
  assert.equal(JSON.stringify(await handle({method:'GET',path:'/admin/backups',query:{},user},s)).includes('cloud://'),false)
  console.log('cloud-backup-check passed')
})().catch(e=>{console.error(e);process.exitCode=1})
