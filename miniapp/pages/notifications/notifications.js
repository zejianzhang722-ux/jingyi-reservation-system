var request = require('../../utils/request')
var timeFormat = require('../../utils/time-format')
var pageMotion = require('../../utils/page-motion')
var notificationPresenter = require('../../utils/notification-presenter')
var auth = require('../../utils/auth')
var feed = require('../../utils/notification-feed')

Page({
  data: {
    categories: notificationPresenter.categories,
    currentCategory: 'all',
    notifications: [],
    loading: true,
    unreadCount: 0
  },

  onLoad: function () {
    // onShow performs the first load and refreshes after returning from a detail.
  },

  onShow: function () {
    pageMotion.replayPageMotion(this)
    if (typeof this.getTabBar === 'function' && this.getTabBar()) {
      this.getTabBar().switchTabList()
      this.getTabBar().setData({ selected: 2 })
    }
    this.loadNotifications()
  },

  onPullDownRefresh: function () {
    return this.loadNotifications().then(function(){wx.stopPullDownRefresh()})
  },
  onHide: function(){feed.invalidate(this)},
  onUnload: function(){feed.invalidate(this)},
  onLoadMore: function(){return feed.load(this,'notifications',true)},
  onRetry: function(){return this.loadNotifications()},

  loadNotifications: function () {
    return feed.load(this,'notifications')
  },

  onCategoryChange: function (e) {
    var key = e.currentTarget.dataset.key
    this.setData({
      currentCategory: key,
      loading: true, notifications: [], page: 0, hasMore: false
    })
    this.loadNotifications()
  },

  onNotificationTap: function (e) {
    var id = e.currentTarget.dataset.id
    var item = this.data.notifications.find(function (n) { return String(n.id) === String(id) })
    if (!item) return

    // 进详情页查看完整内容，已读在详情页标记
    if (item && item.id) { wx.navigateTo({ url: '/pages/notification-detail/notification-detail?id=' + item.id }); return }
    if (item.targetUrl) wx.navigateTo({ url: item.targetUrl })
  },

  markAsRead: function (id) {
    request.put('/notification/' + id + '/read', {}, { silent: true }).then(function () {})
    var notifications = this.data.notifications
    notifications.forEach(function (n) {
      if (n.id === id) {
        n.isRead = true
        n.is_read = true
      }
    })
    this.setData({
      notifications: notifications,
      unreadCount: Math.max(0, this.data.unreadCount - 1)
    })
    this.refreshTabBarBadge()
  },

  // 同步底部 tabBar 的未读角标
  refreshTabBarBadge: function () {
    var tabBar = typeof this.getTabBar === 'function' ? this.getTabBar() : null
    if (tabBar && tabBar.refreshUnread) tabBar.refreshUnread()
  },

  onMarkAllRead: function () {
    var that = this
    request.put('/notification/read-all', {}, { silent: true }).then(function () {
      that.loadNotifications()
      that.refreshTabBarBadge()
      wx.showToast({ title: '已全部标记为已读', icon: 'success' })
    }).catch(function(){wx.showToast({title:'未能标记已读，请重试',icon:'none'})})
  }
})
