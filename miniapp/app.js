App({
  globalData: {
    userInfo: null,
    token: null,
    refreshToken: null,
    reducedMotion: false,
    mockMode: true
  },

  onLaunch: function () {
    var token = wx.getStorageSync('token')
    if (token) {
      this.globalData.token = token
      this.globalData.refreshToken = wx.getStorageSync('refreshToken')
      this.globalData.userInfo = wx.getStorageSync('userInfo')
      // 已登录状态补绑 openid，保证订阅消息能发到这个账号
      try { require('./utils/openid').bind() } catch (error) {}
    }
  },

  onShow: function () {
    this.globalData.reducedMotion = require('./utils/page-motion').shouldReduceMotion()
    if (wx.getStorageSync('token')) {
      try { require('./utils/openid').bind() } catch (error) {}
    }
  }
})
