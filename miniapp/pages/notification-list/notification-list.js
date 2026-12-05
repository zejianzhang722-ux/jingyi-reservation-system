var request = require('../../utils/request')
var auth = require('../../utils/auth')
var roleModel = require('../../utils/role-model')
var feed = require('../../utils/notification-feed')

// 非 tabBar 的消息页：管理端与学生端共用，避免跳回学生端 tab 导航
Page({
  data: { list: [], loading: true, unread: 0, isAdmin: false },

  onShow: function () {
    this.setData({ isAdmin: roleModel.isAdminRole(auth.getUserRole()) })
    this.load()
  },

  onPullDownRefresh: function () {
    var that = this
    this.load().then(function () { wx.stopPullDownRefresh() })
  },

  load: function () {
    return feed.load(this,'list')
  },
  onHide: function(){feed.invalidate(this)},
  onUnload: function(){feed.invalidate(this)},
  onLoadMore: function(){return feed.load(this,'list',true)},
  onRetry: function(){return this.load()},

  onReadAll: function () {
    var that = this
    request.put('/notification/read-all', {}, { silent: true }).then(function () {
      wx.showToast({ title: '已全部已读', icon: 'success' })
      that.load()
    }).catch(function () {
      wx.showToast({ title: '操作失败', icon: 'none' })
    })
  },

  onTapItem: function (e) {
    var id = e.currentTarget.dataset.id
    // 点击进入详情页查看完整内容，已读在详情页标记
    wx.navigateTo({ url: '/pages/notification-detail/notification-detail?id=' + id })
  }
})
