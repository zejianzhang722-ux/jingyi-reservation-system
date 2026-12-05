var cloudConfig = require('./wechat-cloud-config')
var initialized = false

function isEnabled() {
  if (!cloudConfig.envId) return false
  if (typeof wx.getAccountInfoSync === 'function') {
    var info = wx.getAccountInfoSync()
    var version = info && info.miniProgram && info.miniProgram.envVersion
    if (version === 'release' || version === 'trial') return true
  }
  return wx.getStorageSync('reservationTransport') !== 'http'
}

function send(options) {
  if (!wx.cloud || typeof wx.cloud.callFunction !== 'function') {
    options.fail({ errMsg: '当前微信版本无法连接云开发' })
    return
  }
  try {
    if (!initialized) {
      wx.cloud.init({ env: cloudConfig.envId, traceUser: false })
      initialized = true
    }
    var path = String(options.url).replace(/^https?:\/\/[^/]+/, '').replace(/^\/api\/v1/, '')
    var method = options.method || 'GET'
    wx.cloud.callFunction({
      name: 'reservationApi',
      config: { env: cloudConfig.envId },
      data: {
        path: path,
        method: method,
        headers: options.header || {},
        query: method === 'GET' ? options.data || {} : {},
        data: method === 'GET' ? {} : options.data || {}
      }
    }).then(function (response) {
      var result = response.result
      if (!result || typeof result.code !== 'number') throw new Error('云端响应异常')
      options.success({ statusCode: result.code, data: result })
    }).catch(function (error) {
      options.fail(error)
    })
  } catch (error) {
    options.fail(error)
  }
}

module.exports = { isEnabled: isEnabled, send: send }
