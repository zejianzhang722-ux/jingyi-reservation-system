var subscribeMessage = require('../../services/subscribeMessage')
var auth = require('../../utils/auth')
var roleModel = require('../../utils/role-model')
var request = require('../../utils/request')

// 按模块授权：一次点击申请模块内的 1-3 个模板，减少点击次数
Page({
  data: { isAdmin: false, modules: [], busy: '', loading: true, quotaNote: '' },

  onLoad: function () {
    var role = auth.getUserRole()
    this.setData({ isAdmin: roleModel.isAdminRole(role) })
  },

  onShow: function () {
    this.loadQuota()
  },

  loadQuota: function () {
    var that = this
    var isAdmin = this.data.isAdmin
    var defs = subscribeMessage.modulesFor(isAdmin)
    return request.get('/push/quota', {}, { silent: true }).then(function (data) {
      var counts = (data && data.counts) || {}
      that.setData({
        modules: defs.map(function (def) {
          var list = def.keys.map(function (key) { return Number(counts[key]) || 0 })
          var remaining = list.length ? Math.min.apply(null, list) : 0
          return {
            name: def.name,
            desc: def.desc,
            keys: def.keys,
            remaining: remaining,
            empty: remaining <= 0,
            stateText: remaining > 0 ? '预计可收 ' + remaining + ' 条' : '额度已用完'
          }
        }),
        loading: false
      })
    }).catch(function () {
      that.setData({
        modules: defs.map(function (def) {
          return { name: def.name, desc: def.desc, keys: def.keys, remaining: 0, empty: true, stateText: '额度未知' }
        }),
        loading: false
      })
    })
  },

  onSubscribeModule: function (e) {
    var index = Number(e.currentTarget.dataset.index)
    var module = this.data.modules[index]
    if (!module || this.data.busy) return
    var that = this
    this.setData({ busy: module.name })
    subscribeMessage.requestSubscribe(module.keys, function (res) {
      that.setData({ busy: '' })
      if(res&&res.quotaSyncFailed){wx.showToast({title:'微信已授权，提醒额度暂未同步',icon:'none',duration:3000});that.loadQuota();return}
      var errMsg = String((res && res.errMsg) || '')
      if (errMsg.indexOf('fail') >= 0 && errMsg.indexOf('cancel') < 0) {
        wx.showModal({
          title: '暂时无法开启',
          content: '请到微信「设置 - 通知管理」把本小程序改为「接收并提醒」，再回到这里重试。',
          showCancel: false,
          confirmText: '知道了'
        })
        return
      }
      if (errMsg.indexOf('cancel') >= 0) return
      var accepted=module.keys.some(function(key){var item=subscribeMessage.templates[key];return item&&res&&res[item.templateId]==='accept'})
      if(!accepted){wx.showToast({title:'未开启提醒，请允许订阅',icon:'none'});that.loadQuota();return}
      wx.showToast({ title: '已增加额度', icon: 'success' })
      setTimeout(function () { that.loadQuota() }, 600)
    })
  },

  onViewMessages: function () {
    wx.navigateTo({ url: '/pages/notification-list/notification-list' })
  }
})
