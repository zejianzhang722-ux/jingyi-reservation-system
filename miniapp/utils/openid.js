var cloudConfig = require('./wechat-cloud-config')
var request = require('./request')

var initialized = false

// HTTP 网关拿不到 openid，必须走 wx.cloud.callFunction 取一次再上报给服务端
function fetchOpenid() {
  return new Promise(function (resolve) {
    if (!wx.cloud || typeof wx.cloud.callFunction !== 'function' || !cloudConfig.envId) { resolve(''); return }
    try {
      if (!initialized) { wx.cloud.init({ env: cloudConfig.envId, traceUser: false }); initialized = true }
      wx.cloud.callFunction({ name: 'reservationApi', config: { env: cloudConfig.envId }, data: { action: 'openid' } })
        .then(function (res) { resolve((res && res.result && res.result.data && res.result.data.openid) || '') })
        .catch(function () { resolve('') })
    } catch (error) { resolve('') }
  })
}

// 登录后调用：把 openid 绑到当前账号，供订阅消息下发使用
function bind() {
  var identity = function() { var user=wx.getStorageSync('userInfo')||{};return user.id&&wx.getStorageSync('token')?((user.role||'student')==='student'?'student:':'admin:')+user.id:'' }
  var account = identity()
  if (!account) return Promise.resolve(false)
  return fetchOpenid().then(function (openid) {
    if (!openid || identity() !== account) return false
    if (wx.getStorageSync('boundOpenid') === openid && wx.getStorageSync('boundOpenidAccount') === account) return true
    return request.post('/push/openid', { openid: openid }, { silent: true }).then(function () {
      if (identity() !== account) return false
      wx.setStorageSync('boundOpenid', openid)
      wx.setStorageSync('boundOpenidAccount', account)
      return true
    }).catch(function () { return false })
  })
}

module.exports = { fetchOpenid: fetchOpenid, bind: bind }
