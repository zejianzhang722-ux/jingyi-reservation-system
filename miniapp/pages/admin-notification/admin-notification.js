var notice = require('../../utils/admin-notice')
var auth = require('../../utils/auth')
var request = require('../../utils/request')
Page({
  data: { loading: true, error: '', title: '管理员通知' },
  onLoad: function(options) {
    options = options || {}
    this.intent = options.notice ? notice.read(options.notice) : notice.remember(options)
    if (!this.intent) { this.setData({ loading: false, error: '通知入口已失效，请从消息重新打开' }); return }
    this.options = Object.assign({}, options, { notice: this.intent.key })
    this.setData({ title: notice.label(this.intent) })
    this.enter()
  },
  enter: function() {
    if (!this.intent) return
    var that = this, error = notice.loginError(this.intent, auth.isLoggedIn() ? auth.getUserInfo() : null)
    if (!error) return this.openTarget()
    this.setData({ loading: false })
    wx.showModal({
      title: '切换管理员身份',
      content: '这是一条管理员通知。验证管理员账号后，将自动打开' + notice.label(this.intent) + '。',
      confirmText: '验证登录', cancelText: '暂不切换',
      success: function(result) { if (result.confirm) wx.reLaunch({ url: notice.loginUrl(that.intent) }); else that.onCancel() },
      fail: function() { that.setData({ error: '未完成身份切换，可点击重试' }) }
    })
  },
  openTarget: function() {
    var that = this
    this.setData({ loading: true, error: '' })
    var ready = this.intent.kind === 'group' ? request.get('/groups/' + this.intent.id, {}, { silent: true }) : Promise.resolve(null)
    return ready.then(function(group) {
      var target = notice.destination(that.intent, group && (group.reservation_id || group.reservationId || (group.reservation && group.reservation.id)))
      if (!target) throw new Error('未找到通知对应的预约，可能已被调整')
      wx.reLaunch({ url: target, fail: function() { that.setData({ loading: false, error: '页面暂时无法打开，请重试' }) } })
    }).catch(function(error) { that.setData({ loading: false, error: error.message || '暂时无法打开此通知，请重试' }) })
  },
  onRetry: function() { return this.enter() },
  onCancel: function() {
    notice.cancel()
    if (auth.isLoggedIn() && auth.isAdmin()) wx.reLaunch({ url: auth.getAdminHome() })
    else wx.switchTab({ url: '/pages/index/index' })
  }
})
