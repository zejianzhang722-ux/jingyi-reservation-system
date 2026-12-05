var dialog = require('../../utils/dialog')
var auth = require('../../utils/auth')
var roleModel = require('../../utils/role-model')
var pageMotion = require('../../utils/page-motion')
var appInfo = require('../../config/app-info')

var BASE_MENU = [
  { key: 'account', name: '账号信息', desc: '查看当前协助者身份', icon: 'user', tone: 'blue' },
  { key: 'notify', name: '消息提醒', desc: '开启待办与审核提醒，免授权登录也能补授权', icon: 'bell', tone: 'gold' },
  { key: 'password', name: '账号安全', desc: '', icon: 'shield', tone: 'gold' },
  { key: 'about', name: '关于应用', desc: '查看使用说明和版本', icon: 'info', tone: 'cyan' },
  { key: 'logout', name: '退出登录', desc: '退出当前协助者账号', icon: 'logout', tone: 'red' }
]

function securityDescription(role) {
  return roleModel.normalizeRole(role) === 'super_admin' ? '请在电脑后台管理协助者账号与安全设置' : '如需修改账号或密码，请联系预约负责人'
}

Page({
  data: {
    adminInfo: {},
    avatarInitial: '管',
    roleMap: { admin: roleModel.label('admin'), super_admin: roleModel.label('super_admin'), counselor: roleModel.label('counselor'), dorm_manager: roleModel.label('dorm_manager') },
    menuList: BASE_MENU.map(function (item) {
      var next = Object.assign({}, item)
      if (item.key === 'password') next.desc = securityDescription('admin')
      return next
    })
  },

  onMotionChange: function (e) {
    wx.setStorageSync('reducedMotion', e.detail.value ? 'on' : 'off')
    pageMotion.replayPageMotion(this)
  },
  onHide: function () { this._hidden = true },
  onUnload: function () { this._hidden = true },
  onLoad: function () {
    if (!this.ensureAdmin()) return
    this.loadAdminInfo()
  },

  onShow: function () {
    this._hidden = false
    if (!this.ensureAdmin()) return
    pageMotion.replayPageMotion(this)
    if (typeof this.getTabBar === 'function' && this.getTabBar()) {
      this.getTabBar().switchTabList()
      this.getTabBar().setData({ selected: 2 })
    }
    this.loadAdminInfo()
  },

  ensureAdmin: function () {
    if (!auth.isLoggedIn() || !auth.isAdmin()) {
      wx.reLaunch({ url: '/pages/login/login' })
      return false
    }
    if (!roleModel.isGuideRole(auth.getUserRole())) {
      wx.reLaunch({ url: auth.getAdminHome() })
      return false
    }
    return true
  },

  loadAdminInfo: function () {
    var userInfo = auth.getUserInfo() || {}
    var name = userInfo.name || userInfo.realName || userInfo.real_name || userInfo.username || '协助者'
    var menuList = BASE_MENU.map(function (item) {
      var next = Object.assign({}, item)
      if (item.key === 'password') next.desc = securityDescription(userInfo.role)
      return next
    })
    var role = roleModel.normalizeRole(userInfo.role)
    this.setData({ adminInfo: userInfo, roleLabel: roleModel.isAdminRole(role) ? roleModel.label(role) : '协助者', avatarInitial: String(name).slice(0, 1) || '管', menuList: menuList })
  },

  onMenuTap: function (e) {
    var key = e.currentTarget.dataset.key
    switch (key) {
      case 'account': this.showAccountInfo(); break
      case 'notify': wx.navigateTo({ url: '/pages/subscribe-settings/subscribe-settings' }); break
      case 'password':
        wx.showToast({ title: securityDescription(auth.getUserRole()), icon: 'none' })
        break
      case 'about':
        dialog.show(this, {
          title: '关于应用',
          content: appInfo.name + '，用于预约审核、空间管理和服务通知。',
          showCancel: false
        })
        break
      case 'logout': this.onLogout(); break
    }
  },

  showAccountInfo: function () {
    var info = this.data.adminInfo || {}
    dialog.show(this, {
      title: '账号信息',
      content: '姓名：' + (info.name || info.realName || info.real_name || info.username || '协助者') +
        '\n角色：' + (this.data.roleMap[roleModel.normalizeRole(info.role)] || '协助者') +
        '\n账号：' + (info.username || '-'),
      showCancel: false
    })
  },

  onLogout: function () {
    dialog.show(this, {
      title: '确认退出',
      content: '确定要退出当前协助者账号吗？',
      success: function (res) {
        if (res.confirm) {
          auth.logout()
          wx.reLaunch({ url: '/pages/login/login' })
        }
      }
    })
  }
})
