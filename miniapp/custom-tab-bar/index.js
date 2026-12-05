Component({
  data: {
    selected: 0,
    unread: 0,
    nativeTabPaths: [
      '/pages/index/index',
      '/pages/my-reservations/my-reservations',
      '/pages/notifications/notifications',
      '/pages/profile/profile'
    ],
    studentList: [
      { pagePath: '/pages/index/index', text: '首页', icon: 'home', iconPath: '/images/tab-home.png', selectedIconPath: '/images/tab-home-active.png', badge: 0 },
      { pagePath: '/pages/my-reservations/my-reservations', text: '预约', icon: 'calendar', iconPath: '/images/tab-reservation.png', selectedIconPath: '/images/tab-reservation-active.png', badge: 0 },
      { pagePath: '/pages/notifications/notifications', text: '消息', icon: 'bell', iconPath: '/images/tab-message.png', selectedIconPath: '/images/tab-message-active.png', badge: 0 },
      { pagePath: '/pages/profile/profile', text: '我的', icon: 'user', iconPath: '/images/tab-profile.png', selectedIconPath: '/images/tab-profile-active.png', badge: 0 }
    ],
    list: []
  },
  lifetimes: { attached: function () { this.switchTabList(); this.refreshUnread() } },
  pageLifetimes: { show: function () { this.switchTabList(); this.refreshUnread() } },
  methods: {
    // 未读角标：每次页面显示时刷新，未登录或失败时静默清除
    refreshUnread: function () {
      var that = this
      if (!wx.getStorageSync('token')) { that.applyBadge(0); return }
      require('../utils/request').get('/notification/unread-count', {}, { silent: true }).then(function (data) {
        that.applyBadge(Number(data && data.count) || 0)
      }).catch(function () {
        that.applyBadge(0)
      })
    },
    applyBadge: function (count) {
      var source = this.data.list.length ? this.data.list : this.data.studentList
      var list = source.map(function (item, index) {
        return index === 2 ? Object.assign({}, item, { badge: count }) : item
      })
      this.setData({ list: list, unread: count })
    },
    switchTabList: function () {
      var currentPaths = this.data.list.map(function (item) { return item.pagePath }).join(',')
      var targetPaths = this.data.studentList.map(function (item) { return item.pagePath }).join(',')
      if (currentPaths !== targetPaths) this.setData({ list: this.data.studentList })
    },
    onTabTap: function (e) {
      var index = e.currentTarget.dataset.index
      var path = e.currentTarget.dataset.path
      this.switchTabList()
      this.setData({ selected: index })
      if (this.data.nativeTabPaths.indexOf(path) !== -1) wx.switchTab({ url: path })
    }
  }
})
