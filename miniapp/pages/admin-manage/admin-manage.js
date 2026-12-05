var auth = require('../../utils/auth')
var roleModel = require('../../utils/role-model')
var adminPolicy = require('../../utils/admin-policy')
var request = require('../../utils/request')
var pageMotion = require('../../utils/page-motion')

var CATALOG = [
  {
    title: '工作台与统计',
    items: [
      { key: 'pending', name: '预约审核', desc: '处理共享空间等预约申请', icon: 'check', tone: 'gold', capability: 'ordinaryApproval' },
      { key: 'counselorPending', name: '重点预约复核', desc: '处理需专项审核人把关的特殊空间预约', icon: 'check', tone: 'red', capability: 'counselorApproval' },
      { key: 'stats', name: '数据统计', desc: '查看预约、使用、爽约和信用概览', icon: 'chart', tone: 'blue', capability: 'statsView' }
    ]
  },
  {
    title: '预约与空间',
    items: [
      { key: 'verification', name: '扫码核验与签到', desc: '核对现场身份，办理签到并查询核验记录', icon: 'check', tone: 'green', capability: 'scanCheckin' },
      { key: 'reservation', name: '全部预约', desc: '查看、搜索和处理预约记录', icon: 'calendar', tone: 'blue', capability: 'reservationView' },
      { key: 'rooms', name: '空间状态', desc: '查看房间分类、容量和开放状态', icon: 'building', tone: 'green', capability: 'roomView' }
    ]
  },
  {
    title: '预约者与信用',
    items: [
      { key: 'users', name: '预约者查询', desc: '查看预约者资料、状态和信用分', icon: 'users', tone: 'purple', capability: 'residentView' },
      { key: 'violations', name: '违规记录', desc: '查看预约者违规记录', icon: 'warning', tone: 'red', capability: 'violationView' },
      { key: 'blacklist', name: '黑名单', desc: '管理信用黑名单', icon: 'warning', tone: 'red', capability: 'blacklistManage' }
    ]
  },
  {
    title: '日常审核',
    items: [
      { key: 'feedback', name: '反馈', desc: '处理预约者反馈和回复', icon: 'chat', tone: 'cyan', capability: 'feedbackManage' },
      { key: 'poster', name: '海报审核', desc: '审核移动端活动海报', icon: 'megaphone', tone: 'gold', capability: 'posterReview' }
    ]
  }
]

function positiveBadge(value) {
  var number = Number(value)
  return isFinite(number) && number > 0 ? Math.floor(number) : undefined
}

Page({
  data: { groups: [] },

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

  onLoad: function () {
    if (!this.ensureAdmin()) return
    this.refreshGroups()
  },

  onShow: function () {
    if (!this.ensureAdmin()) return
    pageMotion.replayPageMotion(this)
    this.refreshGroups()
    this.loadPendingCounts()
    if (typeof this.getTabBar === 'function' && this.getTabBar()) {
      this.getTabBar().switchTabList()
      this.getTabBar().setData({ selected: 1 })
    }
  },

  refreshGroups: function (counts) {
    var role = auth.getUserRole()
    var groups = CATALOG.map(function (group) {
      return {
        title: group.title,
        items: group.items.filter(function (item) {
          return adminPolicy.can(role, item.capability)
        }).map(function (item) {
          var next = Object.assign({}, item)
          if (counts && item.key === 'pending') next.badge = positiveBadge(counts.ordinaryPendingCount)
          if (counts && item.key === 'counselorPending') next.badge = positiveBadge(counts.counselorPendingCount)
          return next
        })
      }
    }).filter(function (group) { return group.items.length > 0 })
    this.setData({ groups: groups })
  },

  loadPendingCounts: function () {
    if (auth.getUserRole() === 'dorm_manager') return Promise.resolve()
    var self = this
    var role = auth.getUserRole()
    var version = (this._statsRequestVersion || 0) + 1
    this._statsRequestVersion = version
    return request.get('/stats/dashboard', {}, { silent: true }).then(function (stats) {
      if (version !== self._statsRequestVersion) return
      if (auth.getUserRole() !== role) {
        if (!self.ensureAdmin()) return
        self.refreshGroups()
        self.loadPendingCounts()
        return
      }
      self.refreshGroups(stats || {})
    }).catch(function () {
      if (version !== self._statsRequestVersion) return
      if (auth.getUserRole() !== role) {
        if (!self.ensureAdmin()) return
        self.refreshGroups()
        return
      }
      self.refreshGroups()
    })
  },

  onItemTap: function (e) {
    if (!this.ensureAdmin()) return
    var key = e.currentTarget.dataset.key
    var permitted = CATALOG.some(function (group) {
      return group.items.some(function (item) { return item.key === key && adminPolicy.can(auth.getUserRole(), item.capability) })
    })
    if (!permitted) return
    var routes = {
      verification: roleModel.scanPath(auth.getUserRole()),
      pending: '/pages/admin-home/admin-home?queueType=' + adminPolicy.queueType(auth.getUserRole(), 'admin'),
      counselorPending: '/pages/admin-home/admin-home?queueType=' + adminPolicy.queueType(auth.getUserRole(), 'counselor'),
      stats: '/pages/admin-stats/admin-stats', reservation: '/pages/admin-reservation/admin-reservation',
      rooms: '/pages/admin-rooms/admin-rooms', users: '/pages/admin-users/admin-users',
      violations: '/pages/admin-credit/admin-credit?tab=violations', blacklist: '/pages/admin-credit/admin-credit?tab=blacklist',
      feedback: '/pages/admin-feedback/admin-feedback', poster: '/pages/admin-poster/admin-poster'
    }
    if (!routes[key]) return
    if (key === 'pending' || key === 'counselorPending') {
      wx.redirectTo({ url: routes[key] })
      return
    }
    wx.navigateTo({ url: routes[key] })
  },

  goToReservationList: function () { wx.navigateTo({ url: '/pages/admin-reservation/admin-reservation' }) },
  goToPendingApprove: function () { wx.navigateTo({ url: '/pages/admin-home/admin-home' }) },
  goToRoomManage: function () { wx.navigateTo({ url: '/pages/admin-rooms/admin-rooms' }) },
  goToUserManage: function () { wx.navigateTo({ url: '/pages/admin-users/admin-users' }) },
  goToCreditManage: function () { wx.navigateTo({ url: '/pages/admin-credit/admin-credit' }) },
  goToStatsOverview: function () { wx.navigateTo({ url: '/pages/admin-stats/admin-stats' }) },
  goToFeedback: function () { wx.navigateTo({ url: '/pages/admin-feedback/admin-feedback' }) }
})
