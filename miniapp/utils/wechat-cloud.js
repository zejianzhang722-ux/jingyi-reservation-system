var config = require('./wechat-cloud-config')

var initialized = false

function isEnabled() {
  if (!config.envId || typeof wx.getAccountInfoSync !== 'function') return false
  var account = wx.getAccountInfoSync()
  var version = account && account.miniProgram && account.miniProgram.envVersion
  return version === 'develop' || version === 'trial'
}

async function testConnection() {
  if (!isEnabled() || !wx.cloud || typeof wx.cloud.init !== 'function' ||
      typeof wx.cloud.callFunction !== 'function') {
    throw new Error('微信云开发不可用')
  }
  if (!initialized) {
    wx.cloud.init({ env: config.envId, traceUser: false })
    initialized = true
  }
  var response = await wx.cloud.callFunction({ name: 'reservationHealth' })
  var status = response && response.result && response.result.status
  if (['ready', 'unconfigured', 'unavailable', 'unreachable'].indexOf(status) === -1) {
    throw new Error('微信云开发返回异常')
  }
  return status
}

module.exports = { isEnabled: isEnabled, testConnection: testConnection }
