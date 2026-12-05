var policy = require('./admin-policy')
var roles = require('./role-model')
var STORAGE_KEY = 'admin-notice-return'
var CAPABILITIES = { home: 'ordinaryApproval', reservation: 'reservationView', group: 'reservationView', poster: 'posterReview', feedback: 'feedbackManage' }
var LABELS = { home: '管理员待办', reservation: '预约详情', group: '组团预约', poster: '海报申请', feedback: '意见反馈' }
function clean(input) {
  input = input || {}
  if (!Object.prototype.hasOwnProperty.call(CAPABILITIES, input.kind)) return null
  var id = String(input.id || ''), recipient = String(input.recipient || '')
  if ((input.kind !== 'home' && !/^[1-9]\d{0,15}$/.test(id)) || (recipient && !/^[1-9]\d{0,15}$/.test(recipient))) return null
  return { kind: input.kind, id: input.kind === 'home' ? '' : id, recipient: recipient }
}
function remember(input) {
  var intent = clean(input)
  if (!intent) return null
  intent.key = Date.now().toString(36) + '-' + Math.random().toString(36).slice(2)
  intent.createdAt = Date.now()
  wx.setStorageSync(STORAGE_KEY, intent)
  return intent
}
function read(key) {
  var item = wx.getStorageSync(STORAGE_KEY)
  if (!key || !item || item.key !== key || !clean(item)) return null
  if (!item.createdAt || Date.now() - item.createdAt > 30 * 60000 || item.createdAt > Date.now() + 60000) { cancel(); return null }
  return item
}
function loginUrl(intent) { return '/pages/login/login?notice=' + encodeURIComponent(intent.key) }
function loginError(intent, person) {
  if (!person || !roles.isAdminRole(person.role)) return '请验证管理员身份'
  if (intent.recipient && String(person.id) !== intent.recipient) return '请使用接收此通知的管理员账号登录'
  if (!policy.can(person.role, CAPABILITIES[intent.kind])) return '此管理员账号暂无该事项的处理权限'
  return ''
}
function destination(intent, reservationId) {
  var path = '/pages/admin-home/admin-home', id = encodeURIComponent(intent.id)
  if (intent.kind === 'reservation') path = '/pages/admin-reservation-detail/admin-reservation-detail?id=' + id
  if (intent.kind === 'group') {
    if (!/^[1-9]\d{0,15}$/.test(String(reservationId || ''))) return ''
    path = '/pages/admin-reservation-detail/admin-reservation-detail?id=' + encodeURIComponent(reservationId)
  }
  if (intent.kind === 'poster') path = '/pages/admin-poster/admin-poster?posterId=' + id
  if (intent.kind === 'feedback') path = '/pages/admin-feedback/admin-feedback?feedbackId=' + id
  return path + (path.indexOf('?') < 0 ? '?' : '&') + 'notice=' + encodeURIComponent(intent.key)
}
function gatewayUrl(intent) { return '/pages/admin-notification/admin-notification?notice=' + encodeURIComponent(intent.key) }
function currentLoginUrl() {
  var pages = typeof getCurrentPages === 'function' ? getCurrentPages() : []
  var page = pages[pages.length - 1], intent = read(page && page.options && page.options.notice)
  return intent ? loginUrl(intent) : '/pages/login/login'
}
function cancel() { wx.removeStorageSync(STORAGE_KEY) }
module.exports = { remember: remember, read: read, loginUrl: loginUrl, loginError: loginError, destination: destination, gatewayUrl: gatewayUrl, currentLoginUrl: currentLoginUrl, cancel: cancel, label: function(intent) { return LABELS[intent.kind] || '通知事项' } }
