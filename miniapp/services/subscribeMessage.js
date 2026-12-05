var config = require('../config/subscribe-templates')
var request = require('../utils/request')
var TEMPLATES = config.templates

// 微信硬限制：单次 requestSubscribeMessage 最多 3 个模板 ID，超了直接失败且不弹窗
var MAX_PER_REQUEST = 3

function templateId(key) {
  var item = TEMPLATES[key]
  return item && item.templateId ? item.templateId : ''
}

function entryFor(key) {
  var item = TEMPLATES[key]
  return {
    key: key,
    name: item.name,
    desc: item.desc,
    templateId: templateId(key),
    configured: !!templateId(key)
  }
}

// 面向用户的列表：只展示已配置的模板
function getTemplateStatus() {
  return Object.keys(TEMPLATES)
    .filter(function (key) { return !!templateId(key) })
    .map(entryFor)
}

// 面向开发/自查：包含全部模板位
function getAllTemplateStatus() {
  return Object.keys(TEMPLATES).map(entryFor)
}

function activeTemplateIds() {
  return Object.keys(TEMPLATES)
    .map(templateId)
    .filter(function (id) { return !!id })
}

// 按场景取模板：不同动作只申请自己那 1-3 个，避免超出微信上限导致弹窗不出现
function templateIdsFor(keys) {
  var list = (keys && keys.length ? keys : Object.keys(TEMPLATES))
    .map(templateId)
    .filter(function (id) { return !!id })
  return list.slice(0, MAX_PER_REQUEST)
}

function requestSubscribe(keys, callback) {
  if (typeof keys === 'function') {
    callback = keys
    keys = null
  }
  var tmplIds = templateIdsFor(keys)
  function identity() {
    if (typeof wx.getStorageSync !== 'function') return 'unavailable'
    var user = wx.getStorageSync('userInfo') || {}
    return String(user.role || '') + ':' + String(user.id || '')
  }
  var expectedIdentity = identity()
  if (tmplIds.length === 0) {
    if (callback) callback({ configured: false, errMsg: '订阅消息模板尚未配置' })
    return
  }

  // 必须容错：该接口要求用户点击手势，在 Promise 回调里调用会失败或抛错，
  // 抛错会中断调用方后续跳转（曾导致协助者登录后停在登录页）。
  try {
    wx.requestSubscribeMessage({
      tmplIds: tmplIds,
      success: function (res) {
        if (identity() !== expectedIdentity) { if (callback) callback({identityChanged:true,errMsg:'身份已切换，请为当前账号重新开启提醒'});return }
        console.log('订阅授权结果:', JSON.stringify(res))
        // 用户同意的那几个模板，服务端各记一条额度，供页面展示剩余条数
        var granted = Object.keys(TEMPLATES).filter(function (key) {
          var id = templateId(key)
          return id && res && res[id] === 'accept'
        })
        if (!callback) {
          if (granted.length) request.post('/push/quota/grant', { keys: granted }, { silent: true }).catch(function () {})
          return
        }
        // 先把额度写回服务端，再回调，页面拿到的就是最新额度
        var settle = function () { callback(identity() === expectedIdentity ? res : {identityChanged:true,errMsg:'身份已切换，请为当前账号重新开启提醒'}) }
        if (granted.length) {
          request.post('/push/quota/grant', { keys: granted }, { silent: true }).then(settle).catch(function(){callback(Object.assign({},res,{quotaSyncFailed:true}))})
        } else {
          settle()
        }
      },
      fail: function (err) {
        console.log('订阅消息授权失败:', JSON.stringify(err))
        if (callback) callback({ configured: true, errMsg: err && err.errMsg })
      }
    })
  } catch (error) {
    console.log('订阅消息调用被拒绝:', error && error.errMsg)
    if (callback) callback({ configured: true, errMsg: error && error.errMsg })
  }
}

// 订阅页按模块展示：一次点击同时申请模块内的 1-3 个模板
var MODULES = {
  student: [
    { name: '预约提醒', desc: '审核结果、开始前签到提醒、结束前使用提醒', keys: ['APPROVED', 'CHECKIN', 'ENDING'] },
    { name: '候补与组团', desc: '候补递补成功、组团进度与成团提醒', keys: ['WAITLIST', 'GROUP'] },
    { name: '海报与反馈', desc: '海报审核结果、意见建议被回复', keys: ['POSTER', 'FEEDBACK'] }
  ],
  admin: [
    { name: '待审批提醒', desc: '预约、海报、反馈、组团四类待办共用一条提醒（同一模板，额度共享）', keys: ['ADMIN_PENDING'] }
  ]
}

function modulesFor(isAdmin) {
  return isAdmin ? MODULES.admin : MODULES.student
}

// 提交预约：审核结果 + 签到提醒 + 结束提醒（正好 3 个）
function requestReservationSubscribe() {
  requestSubscribe(['APPROVED', 'CHECKIN', 'ENDING'])
}

module.exports = {
  requestSubscribe: requestSubscribe,
  requestReservationSubscribe: requestReservationSubscribe,
  getTemplateStatus: getTemplateStatus,
  getAllTemplateStatus: getAllTemplateStatus,
  activeTemplateIds: activeTemplateIds,
  templateIdsFor: templateIdsFor,
  modulesFor: modulesFor,
  templates: TEMPLATES
}
