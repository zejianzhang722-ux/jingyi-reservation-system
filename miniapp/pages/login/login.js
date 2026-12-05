var app = getApp()
var auth = require('../../utils/auth')
var request = require('../../utils/request')
var openidBinder = require('../../utils/openid')
var appInfo = require('../../config/app-info')
var adminNotice = require('../../utils/admin-notice')

Page({
  data: {
    appName: appInfo.name,
    loginMode: 'student',
    studentId: '',
    cardNo: '',
    username: '',
    password: '',
    submitting: false,
    noticeLabel: '',
    showPassword: false,
    showCardNo: false,
    showServerConfig: false,
    currentServerUrl: '',
    serverOptions: [],
    customServerUrl: ''
  },

  onLoad: function (options) {
    appInfo.applyPage(this)
    this.refreshCurrentServer()
    if (options && options.notice) {
      this._notice = adminNotice.read(options.notice)
      this._noticeExpired = !this._notice
      this.setData({ loginMode: 'admin', noticeLabel: this._notice ? adminNotice.label(this._notice) : '通知入口已过期，请从消息重新打开' })
    }
  },

  onCancelNotice: function () {
    this._loginAttempt = (this._loginAttempt || 0) + 1
    adminNotice.cancel()
    this._notice = null
    if (auth.isLoggedIn() && auth.isAdmin()) wx.reLaunch({ url: auth.getAdminHome() })
    else wx.switchTab({ url: '/pages/index/index' })
  },

  refreshCurrentServer: function() {
    var current = request.getBaseUrl ? request.getBaseUrl() : ''
    this.setData({ currentServerUrl: current })
  },

  toggleServerConfig: function() {
    this.setData({ showServerConfig: !this.data.showServerConfig })
    this.refreshCurrentServer()
  },

  selectServer: function(e) {
    var url = e.currentTarget.dataset.url
    request.setBaseUrl(url)
    this.refreshCurrentServer()
    wx.showToast({ title: '服务器地址已更新', icon: 'success' })
  },

  onCustomServerInput: function(e) {
    this.setData({ customServerUrl: e.detail.value })
  },

  useCustomServer: function() {
    var url = this.data.customServerUrl.trim()
    if (!url) {
      wx.showToast({ title: '请输入服务器地址', icon: 'none' })
      return
    }
    if (!url.startsWith('http://') && !url.startsWith('https://')) {
      wx.showToast({ title: '地址需要以http://或https://开头', icon: 'none' })
      return
    }
    request.setBaseUrl(url)
    this.refreshCurrentServer()
    wx.showToast({ title: '服务器地址已更新', icon: 'success' })
  },

  switchMode: function (e) {
    if (this.data.noticeLabel && e.currentTarget.dataset.mode === 'student') { this.onCancelNotice(); return }
    this.setData({
      loginMode: e.currentTarget.dataset.mode,
      studentId: '',
      cardNo: '',
      username: '',
      password: ''
    })
  },

  onStudentIdInput: function (e) {
    this.setData({ studentId: e.detail.value })
  },

  onCardNoInput: function (e) {
    this.setData({ cardNo: e.detail.value })
  },

  onUsernameInput: function (e) {
    this.setData({ username: e.detail.value })
  },

  onPasswordInput: function (e) {
    this.setData({ password: e.detail.value })
  },

  togglePassword: function () {
    this.setData({ showPassword: !this.data.showPassword })
  },

  toggleCardNo: function () {
    this.setData({ showCardNo: !this.data.showCardNo })
  },

  onLogin: function () {
    var that = this
    if (this.data.submitting) return
    // 键盘可能正挡住按钮，先收起，避免"点了没反应"
    wx.hideKeyboard({ complete: function () {} })
    if (this.data.loginMode === 'student') {
      this.doStudentLogin()
    } else {
      this.doAdminLogin()
    }
  },

  doStudentLogin: function () {
    var that = this
    var studentId = this.data.studentId.trim()
    var cardNo = this.data.cardNo.trim()

    if (!studentId) {
      wx.showToast({ title: '请输入学号', icon: 'none' })
      return
    }
    if (!/^\d{9,10}$/.test(studentId)) {
      wx.showToast({ title: '学号应为9-10位数字', icon: 'none' })
      return
    }
    if (!cardNo) {
      wx.showToast({ title: '请输入一卡通卡号', icon: 'none' })
      return
    }
    if (!/^\d{6}$/.test(cardNo)) {
      wx.showToast({ title: '一卡通卡号应为6位数字', icon: 'none' })
      return
    }

    this.setData({ submitting: true })

    request.post('/auth/login/student', {
      studentNo: studentId,
      cardNo: cardNo
    }, { silent: true }).then(function (data) {
      that.setData({ submitting: false })
      if (data && data.token) {
        auth.setAuthData(data)
        openidBinder.bind()
      }
      wx.showToast({ title: '登录成功', icon: 'success' })
      setTimeout(function () {
        wx.switchTab({ url: '/pages/index/index' })
      }, 800)
    }).catch(function (err) {
      that.setData({ submitting: false })
      var msg = err.message || '登录失败，请重试'
      if (msg.indexOf('网络连接失败') >= 0) {
        wx.showModal({
          title: '网络连接失败',
          content: '暂时无法连接预约服务，请确认网络可用后重试。',
          showCancel: false,
          confirmText: '我知道了'
        })
      } else {
        wx.showToast({ title: msg, icon: 'none' })
      }
    })
  },

  doAdminLogin: function () {
    var that = this
    if (this._noticeExpired || (this._notice && !adminNotice.read(this._notice.key))) { wx.showToast({ title: '通知已过期，请从消息重新打开', icon: 'none' }); return Promise.resolve() }
    var username = this.data.username.trim()
    var password = this.data.password.trim()

    if (!username) {
      wx.showToast({ title: '请输入协助者账号', icon: 'none' })
      return
    }
    if (!password) {
      wx.showToast({ title: '请输入密码', icon: 'none' })
      return
    }

    this.setData({ submitting: true })
    this._loginAttempt = (this._loginAttempt || 0) + 1
    var attempt = this._loginAttempt

    return request.post('/auth/login/admin-miniapp', {
      username: username,
      password: password
    }, { silent: true }).then(function (data) {
      if (attempt !== that._loginAttempt) return
      that.setData({ submitting: false })
      if (!data || !data.token || !data.userInfo) throw new Error('登录验证未完成，请重试')
      if (that._notice) {
        var noticeError = adminNotice.loginError(that._notice, data.userInfo)
        if (noticeError) { wx.showToast({ title: noticeError, icon: 'none', duration: 3000 }); return }
      }
      if (data && data.token) {
        auth.setAuthData(data)
        openidBinder.bind()
      }
      var role = (data.userInfo && data.userInfo.role) || ''
      var roleNameMap = { super_admin: '预约负责人', admin: '预约协助者', counselor: '专项审核人' }
      var roleName = roleNameMap[role] || '协助者'
      wx.showToast({ title: roleName + '登录成功', icon: 'success' })
      // 验证身份后进入工作台，由管理员主动开启提醒
      setTimeout(function () {
        var target = that._notice ? adminNotice.gatewayUrl(that._notice) : auth.getAdminHome()
        // reLaunch 失败时兜底 redirectTo，避免停在登录页
        wx.reLaunch({ url: target, fail: function () { wx.redirectTo({ url: target }) } })
      }, 800)
    }).catch(function (err) {
      if (attempt !== that._loginAttempt) return
      that.setData({ submitting: false })
      var msg = err.message || '账号或密码错误'
      if (msg.indexOf('网络连接失败') >= 0) {
        wx.showModal({
          title: '网络连接失败',
          content: '暂时无法连接预约服务，请确认网络可用后重试。',
          showCancel: false,
          confirmText: '我知道了'
        })
      } else {
        wx.showToast({ title: msg, icon: 'none' })
      }
    })
  }
})
