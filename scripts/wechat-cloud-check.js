const assert = require('node:assert/strict')
const https = require('node:https')
const { EventEmitter } = require('node:events')
const { Readable } = require('node:stream')

async function run() {
  const probe = require('../miniapp/cloudfunctions/reservationHealth')
  const originalGet = https.get
  const originalOrigin = process.env.RESERVATION_SERVICE_ORIGIN
  try {
    process.env.RESERVATION_SERVICE_ORIGIN = 'invalid'
    assert.deepEqual(await probe.main({ url: 'https://untrusted.example' }), { status: 'unconfigured' })
    process.env.RESERVATION_SERVICE_ORIGIN = 'https://user:password@example.edu.cn'
    assert.deepEqual(await probe.main(), { status: 'unconfigured' })
    process.env.RESERVATION_SERVICE_ORIGIN = 'https://reservation.example.edu.cn/'
    function mockResponse(statusCode, body, expectedOrigin = 'https://reservation.example.edu.cn') {
      return (url, callback) => {
        assert.equal(String(url), expectedOrigin + '/api/v1/ops/ready')
        const request = new EventEmitter()
        const response = Readable.from([body])
        response.statusCode = statusCode
        response.once('close', () => request.emit('close'))
        queueMicrotask(() => callback(response))
        return request
      }
    }
    https.get = mockResponse(200, JSON.stringify({ code: 200, data: { status: 'ready', details: 'private' } }))
    assert.deepEqual(await probe.main(), { status: 'ready' })
    https.get = mockResponse(503, '{"code":503}')
    assert.deepEqual(await probe.main(), { status: 'unavailable' })
    https.get = mockResponse(302, '')
    assert.deepEqual(await probe.main(), { status: 'unavailable' })
    https.get = mockResponse(200, 'x'.repeat(8193))
    assert.deepEqual(await probe.main(), { status: 'unavailable' })
    https.get = url => {
      assert.equal(String(url), 'https://reservation.example.edu.cn/api/v1/ops/ready')
      const request = new EventEmitter()
      queueMicrotask(() => {
        request.emit('error', new Error('private network error'))
        request.emit('close')
      })
      return request
    }
    assert.deepEqual(await probe.main(), { status: 'unreachable' })
    delete process.env.RESERVATION_SERVICE_ORIGIN
    https.get = mockResponse(200, JSON.stringify({ code: 200, data: { status: 'ready' } }), 'https://reserve-a-room-d4g774yxc0f7eca31-1543181594.ap-shanghai.app.tcloudbase.com')
    assert.deepEqual(await probe.main({ url: 'https://untrusted.example' }), { status: 'ready' })
  } finally {
    https.get = originalGet
    if (originalOrigin === undefined) delete process.env.RESERVATION_SERVICE_ORIGIN
    else process.env.RESERVATION_SERVICE_ORIGIN = originalOrigin
  }

  const config = require('../miniapp/utils/wechat-cloud-config')
  config.envId = ''
  let version = 'develop'
  let initializations = 0
  let calls = 0
  let cloudResult = { result: { status: 'ready' } }
  global.wx = {
    getAccountInfoSync: () => ({ miniProgram: { envVersion: version } }),
    cloud: {
      init: options => { assert.deepEqual(options, { env: 'sandbox-id', traceUser: false }); initializations++ },
      callFunction: async options => { assert.deepEqual(options, { name: 'reservationHealth' }); calls++; return cloudResult }
    }
  }
  const client = require('../miniapp/utils/wechat-cloud')
  assert.equal(client.isEnabled(), false)
  await assert.rejects(client.testConnection())
  config.envId = 'sandbox-id'
  version = 'release'
  assert.equal(client.isEnabled(), false)
  await assert.rejects(client.testConnection())
  assert.equal(calls, 0)
  version = 'trial'
  assert.equal(client.isEnabled(), true)
  assert.equal(await client.testConnection(), 'ready')
  cloudResult = { result: { status: 'unavailable' } }
  assert.equal(await client.testConnection(), 'unavailable')
  cloudResult = { result: { status: 'unexpected' } }
  await assert.rejects(client.testConnection())
  assert.equal(initializations, 1)
  assert.equal(calls, 3)

  const project = require('../miniapp/project.config.json')
  assert.equal(project.cloudfunctionRoot, 'cloudfunctions/')
  assert.ok(project.packOptions.ignore.some(item => item.type === 'folder' && item.value === '/cloudfunctions'))
  let pageDefinition
  global.Page = definition => { pageDefinition = definition }
  global.wx.getStorageSync = () => ''
  global.wx.getSystemInfoSync = () => ({ platform: 'devtools' })
  require('../miniapp/pages/network-settings/network-settings')
  const page = {
    ...pageDefinition,
    data: { ...pageDefinition.data },
    setData(values) { Object.assign(this.data, values) }
  }
  page.onLoad()
  assert.equal(page.data.showCloudCheck, true)
  cloudResult = { result: { status: 'unconfigured' } }
  await page.onTestCloud()
  assert.equal(page.data.cloudMessage, '已连接云开发，尚未配置预约服务地址')
  cloudResult = { result: { status: 'ready' } }
  const runCheck = page.onTestCloud()
  const repeatedTap = page.onTestCloud()
  await Promise.all([runCheck, repeatedTap])
  assert.equal(page.data.cloudStatus, 'success')
  assert.equal(calls, 5)
  version = 'release'
  page.onLoad()
  assert.equal(page.data.showCloudCheck, false)
  await page.onTestCloud()
  assert.equal(calls, 5)
  console.log('wechat-cloud-check passed')
}

run().catch(error => { console.error(error); process.exitCode = 1 })
