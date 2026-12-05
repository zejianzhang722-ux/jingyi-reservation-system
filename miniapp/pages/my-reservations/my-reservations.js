var request = require('../../utils/request')
var checkinWindow = require('../../utils/checkin-window')
var util = require('../../utils/util')
var auth = require('../../utils/auth')
var pageMotion = require('../../utils/page-motion')

function normalizeReservations(list) {
  var userInfo = auth.getUserInfo() || {}
  var userId = Number(userInfo.id)
  return (list || []).filter(function(item) {
    if (!userId || item.user_id === undefined) return true
    return Number(item.user_id) === userId
  }).map(function(item) {
    var next = Object.assign({}, item)
    next.statusText = util.getStatusText(next.status) || '未知状态'
    next.canCheckIn = checkinWindow.getCheckinWindow(next).canEnter
    next.canCancel = util.canCancel(next)
    next.canViewVoucher = false
    return next
  })
}

Page({
  data: {
    tabs: [
      { key: 'pending', name: '待审核', color: '#FA8C16' },
      { key: 'approved', name: '已通过', color: '#1890FF' },
      { key: 'using', name: '使用中', color: '#52C41A' },
      { key: 'completed', name: '已完成', color: '#999999' },
      { key: 'cancelled', name: '已取消', color: '#BBBBBB' },
      { key: 'noshow', name: '已爽约', color: '#FF4D4F' }
    ],
    currentTab: 'pending',
    currentTabName: '待审核',
    waitlist: [],
    reservations: [],
    hasMore: false,
    loadError: '',
    loading: true
  },

  onLoad: function () {
  },

  onShow: function () {
    this._hidden = false
    pageMotion.replayPageMotion(this)
    if (typeof this.getTabBar === 'function' && this.getTabBar()) {
      this.getTabBar().switchTabList()
      this.getTabBar().setData({ selected: 1 })
    }
    this.loadReservations()
    this.loadWaitlist()
  },

  onPullDownRefresh: function () {
    this.loadReservations()
    this.loadWaitlist()
    wx.stopPullDownRefresh()
  },

  // 候补队列：显示位次，可主动退出
  loadWaitlist: function () {
    var that = this
    var version = this._listVersion
    request.get('/reservation/waitlist', {}, { silent: true }).then(function (data) {
      if (that._hidden || version !== that._listVersion) return
      that.setData({ waitlist: Array.isArray(data) ? data : [] })
    }).catch(function () {
      if (that._hidden || version !== that._listVersion) return
      that.setData({ waitlist: [] })
    })
  },

  onLeaveWaitlist: function (e) {
    var that = this
    var id = e.currentTarget.dataset.id
    wx.showModal({
      title: '退出候补',
      content: '退出后将失去该时段的排队位置，确定吗？',
      success: function (res) {
        if (!res.confirm) return
        request.del('/reservation/' + id + '/waitlist', {}, { silent: true }).then(function () {
          wx.showToast({ title: '已退出候补', icon: 'success' })
          that.loadWaitlist()
        }).catch(function (error) {
          wx.showToast({ title: (error && error.message) || '操作失败', icon: 'none' })
        })
      }
    })
  },

  onGoGroups: function () {
    wx.navigateTo({ url: '/pages/group-list/group-list' })
  },

  onHide: function () {
    this._listVersion = (this._listVersion || 0) + 1
    this._hidden = true
  },
  onUnload: function () { this.onHide() },
  onLoadMore: function () {
    if (!this.data.loading && this.data.hasMore) this.loadReservations(true)
  },
  onReachBottom: function () { this.onLoadMore() },
  loadReservations: function (append) {
    var that = this
    var status = this.data.currentTab
    var page = append === true ? (this._page || 1) + 1 : 1
    var version = this._listVersion = (this._listVersion || 0) + 1
    var statuses = status === 'pending' ? ['pending', 'counselor_pending'] : [status === 'using' ? 'checked_in' : status]
    this.setData({ loading: true, loadError: '' })
    return Promise.all(statuses.map(function (value) {
      return request.get('/reservation', { status: value, page: page, pageSize: 20 }, { silent: true })
    })).then(function (responses) {
      if (version !== that._listVersion || that._hidden) return
      var list = [], hasMore = false
      responses.forEach(function (data) {
        var rows = data && data.list ? data.list : (Array.isArray(data) ? data : [])
        list = list.concat(rows)
        hasMore = hasMore || (data && typeof data.total === 'number' ? page * 20 < data.total : rows.length === 20)
      })
      that._page = page
      that.setData({ reservations: (append === true ? that.data.reservations : []).concat(normalizeReservations(list)), hasMore: hasMore, loading: false })
    }).catch(function () {
      if (version !== that._listVersion || that._hidden) return
      that.setData({ loading: false, loadError: '加载失败，请重试' })
    })
  },

  onTabChange: function (e) {
    var key = e.currentTarget.dataset.key
    var tab = this.data.tabs.find(function (t) { return t.key === key })
    this.setData({
      currentTab: key,
      currentTabName: tab ? tab.name : '',
      loading: true
    })
    this.loadReservations()
  },

  onReservationTap: function (e) {
    var id = e.currentTarget.dataset.id
    if (id) {
      wx.navigateTo({
        url: '/pages/reservation-detail/reservation-detail?id=' + id
      })
    }
  },

  onCancel: function (e) {
    var that = this
    var id = e.currentTarget.dataset.id
    wx.showModal({
      title: '确认取消',
      content: '确定要取消此预约吗？',
      success: function (res) {
        if (res.confirm) {
          request.del('/reservation/' + id, {}, { silent: true }).then(function () {
            wx.showToast({ title: '已取消', icon: 'success' })
            that.loadReservations()
          })
        }
      }
    })
  },

  onCheckIn: function (e) {
    var id = e.currentTarget.dataset.id
    if (!id) return
    wx.navigateTo({
      url: '/pages/reservation-detail/reservation-detail?id=' + id + '&mode=checkin'
    })
  },

  onQRCode: function (e) {
    var id = e.currentTarget.dataset.id
    wx.navigateTo({
      url: '/pages/reservation-detail/reservation-detail?id=' + id + '&mode=checkin'
    })
  }
})
