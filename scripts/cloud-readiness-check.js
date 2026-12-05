const assert = require('node:assert/strict')
const sdkPath = require.resolve('../miniapp/cloudfunctions/reservationApi/node_modules/wx-server-sdk')
let ready = true
require.cache[sdkPath] = { id: sdkPath, filename: sdkPath, loaded: true, exports: {
  init() {}, getWXContext() { return {SOURCE:'wx_client'} }, DYNAMIC_CURRENT_ENV: 'test', database() { return { collection(name) {
    assert.equal(name, 'jingyi_settings')
    return { doc(id) { assert.equal(id, 'initialized'); return { async get() {
      if (!ready) throw new Error('database unavailable')
      return { data: { initialized_at: 'test' } }
    } } } }
  } } }
} }
const api = require('../miniapp/cloudfunctions/reservationApi')
;(async () => {
  const result = await api.main({ method: 'GET', path: '/ops/ready' })
  assert.deepEqual(result, { code: 200, message: 'success', data: { status: 'ready' } })
  ready = false
  const failed = await api.main({ httpMethod: 'GET', path: '/api/v1/ops/ready' })
  assert.equal(failed.statusCode, 503)
  assert.equal(JSON.parse(failed.body).data, null)
  console.log('cloud-readiness-check passed')
})().catch(error => { console.error(error); process.exitCode = 1 })
