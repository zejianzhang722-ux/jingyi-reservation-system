var request = require('../../utils/request')
var auth = require('../../utils/auth')
var util = require('../../utils/util')
var localData = require('../../utils/local-data')
var pageMotion = require('../../utils/page-motion')
var appInfo = require('../../config/app-info')
var foregroundRefresh = require('../../utils/foreground-refresh')
var homeSummary = require('../../utils/home-summary')

Page({
  data: {
    appName: appInfo.name,
    userInfo: null,
    creditScore: 100,
    creditColorValue: '#52C41A',
    searchKeyword: '',
    categories: [],
    currentCategory: '',
    loading: true,
    isOffline: false,
    announcementText: '',
    nextReservation: null, maintenanceCancellation: null, homeGroups: [], groupTotal: 0, homeLoading: true, homeError: ''
  },

  onLoad: function () {
    if (!auth.isLoggedIn()) {
      wx.redirectTo({ url: '/pages/login/login' })
      return
    }
    if (auth.isAdmin()) {
      wx.reLaunch({ url: auth.getAdminHome() })
      return
    }
  },

  onShow: function () {
    this._hidden = false
    this._homeVisible = true
    this.setData({ nextReservation: null, maintenanceCancellation: null, homeGroups: [], homeLoading: true, homeError: '' })
    appInfo.applyPage(this)
    if (auth.isLoggedIn() && auth.isAdmin()) {
      wx.reLaunch({ url: auth.getAdminHome() })
      return
    }
    pageMotion.replayPageMotion(this)
    if (typeof this.getTabBar === 'function' && this.getTabBar()) {
      this.getTabBar().switchTabList()
      this.getTabBar().setData({ selected: 0 })
    }
    if (auth.isLoggedIn()) {
      return foregroundRefresh.start(this, this.refreshData)
    }
  },

  onHide: function () { this.stopHomeSummary(); foregroundRefresh.stop(this) },
  onUnload: function () { this.stopHomeSummary(); foregroundRefresh.stop(this) },
  refreshData: function () {
    return Promise.all([this.loadCategories(), this.loadUserInfo(), this.loadAnnouncements(), this.loadHomeSummary()])
  },
  onPullDownRefresh: function () {
    return this.refreshData().then(function () { wx.stopPullDownRefresh() })
  },

  stopHomeSummary: function () {
    this._hidden = true
    this._homeVisible = false
    this._homeVersion = (this._homeVersion || 0) + 1
    clearInterval(this._homeTimer)
    this._homeTimer = null
  },
  homeIdentity: function () {
    return auth.isLoggedIn() && !auth.isAdmin() ? String((auth.getUserInfo() || {}).id || '') : ''
  },
  loadHomeSummary: function () {
    var that = this, identity = this.homeIdentity()
    if (!identity || !this._homeVisible) return Promise.resolve()
    var version = this._homeVersion = (this._homeVersion || 0) + 1
    function current() { return that._homeVisible && version === that._homeVersion && identity === that.homeIdentity() }
    return request.get('/student/home-summary', {}, { silent: true }).then(function (data) {
      if (!current()) return
      data = data || {}
      that.setData({ nextReservation: homeSummary.reservationCard(data.nextReservation), maintenanceCancellation: homeSummary.reservationCard(data.maintenanceCancellation), homeGroups: (data.groups || []).map(homeSummary.groupCard), groupTotal: data.groupTotal || 0, homeLoading: false, homeError: '' })
      clearInterval(that._homeTimer)
      that._homeTimer = null
      if (that.data.nextReservation) that._homeTimer = setInterval(function () {
        if (!current()) { clearInterval(that._homeTimer); that._homeTimer = null; return }
        that.setData({ nextReservation: homeSummary.reservationCard(that.data.nextReservation) })
      }, 1000)
    }).catch(function () {
      if (!current()) return
      clearInterval(that._homeTimer)
      that._homeTimer = null
      that.setData({ nextReservation: null, maintenanceCancellation: null, homeGroups: [], homeLoading: false, homeError: '预约信息加载失败，点击重试' })
    })
  },
  onNextReservation: function () {
    if (!this.homeIdentity() || !this.data.nextReservation) return
    var card = homeSummary.reservationCard(this.data.nextReservation)
    wx.navigateTo({ url: '/pages/reservation-detail/reservation-detail?id=' + encodeURIComponent(card.id) + (card.canCheckin ? '&mode=checkin' : '') })
  },
  onRebook: function () {
    if (this.homeIdentity()) wx.navigateTo({ url: '/pages/room-list/room-list' })
  },
  onHomeGroup: function (e) {
    if (this.homeIdentity()) wx.navigateTo({ url: '/pages/group-reserve/group-reserve?mode=detail&groupId=' + encodeURIComponent(e.currentTarget.dataset.id) })
  },
  onAllGroups: function () {
    if (this.homeIdentity()) wx.navigateTo({ url: '/pages/group-list/group-list' })
  },
  loadUserInfo: function () {
    var that = this
    var expectedIdentity = this.homeIdentity()
    var userInfo = auth.getUserInfo()
    if (userInfo) {
      var score = Number(userInfo.credit_score !== undefined ? userInfo.credit_score : userInfo.creditScore)
      if (isNaN(score)) score = 100
      this.setData({
        userInfo: userInfo,
        creditScore: score,
        creditColorValue: util.getCreditColorValue(score)
      })
    }
    return request.get('/user/profile', {}, { silent: true }).then(function (data) {
      if (that._hidden || expectedIdentity !== that.homeIdentity()) return
      var freshUser = auth.setUserInfo(data)
      var freshScore = Number(freshUser.credit_score !== undefined ? freshUser.credit_score : freshUser.creditScore)
      if (isNaN(freshScore)) freshScore = 100
      that.setData({
        userInfo: freshUser,
        creditScore: freshScore,
        creditColorValue: util.getCreditColorValue(freshScore)
      })
    }).catch(function () {})
  },

  mapCategory: function (cat, key, rooms, localCategories) {
    var catRooms = rooms.filter(function (r) {
      return cat.types.indexOf(r.type) !== -1
    })
    if (catRooms.length === 0) return null
    var freeCount = catRooms.filter(function (r) {
      return r.status === 'open' || r.status === 'active'
    }).length
    var localCat = localCategories.find(function (c) { return c.key === key })
    var name = cat.name || (localCat && localCat.name) || '功能房'
    return {
      key: key,
      name: name,
      iconKey: key,
      color: cat.color,
      count: catRooms.length,
      freeCount: freeCount,
      types: cat.types
    }
  },

  loadCategories: function () {
    if (this._categoriesPromise) return this._categoriesPromise
    var that = this
    this._categoriesPromise = request.get('/room', {}, { silent: true }).then(function (data) {
      var rooms = Array.isArray(data) ? data : []

      var typeMap = localData.getTypeMap()
      var categories = []
      for (var key in typeMap) {
        var category = that.mapCategory(typeMap[key], key, rooms, [])
        if (category) categories.push(category)
      }
      var knownTypes = [].concat.apply([], Object.keys(typeMap).map(function (key) { return typeMap[key].types }))
      var otherTypes = rooms.filter(function (room) { return knownTypes.indexOf(room.type) === -1 }).map(function (room) { return room.type })
      if (otherTypes.length) categories.push(that.mapCategory({ name: '其他空间', types: otherTypes, color: '#7A79BA' }, 'other', rooms, []))

      that.setData({
        categories: categories,
        loading: false,
        isOffline: false
      })
    }).catch(function () { that.setData({ loading: false, isOffline: true }) }).then(function () { that._categoriesPromise = null })
    return this._categoriesPromise
  },

  loadAnnouncements: function () {
    var that = this
    return request.get('/room/announcements', {}, { silent: true }).then(function (data) {
      var announcements = Array.isArray(data) ? data : []
      var texts = announcements.map(function (a) { return a.title + (a.content ? '：' + a.content : '') })
      that.setData({ announcementText: texts.join('    ') })
    }).catch(function () {
      if (!that.data.announcementText) that.setData({ announcementText: '欢迎使用' + appInfo.name + '，请按需预约并准时签到。' })
    })
  },

  onSearchTap: function () {
    wx.navigateTo({ url: '/pages/room-list/room-list' })
  },

  onSearchInput: function (e) {
    this.setData({ searchKeyword: e.detail.value })
  },

  onSearch: function () {
    var keyword = this.data.searchKeyword.trim()
    if (keyword) {
      wx.navigateTo({ url: '/pages/room-list/room-list?keyword=' + encodeURIComponent(keyword) })
    }
  },

  onCategoryTap: function (e) {
    var key = e.currentTarget.dataset.key
    var category = this.data.categories.find(function (c) { return c.key === key })
    if (category) {
      wx.navigateTo({
        url: '/pages/room-list/room-list?type=' + encodeURIComponent(category.types.join(',')) + '&title=' + encodeURIComponent(category.name)
      })
    }
  },

  onPosterApply: function () {
    wx.navigateTo({ url: '/pages/poster-apply/poster-apply' })
  },

  onAvatarTap: function () {
    wx.navigateTo({ url: '/pages/profile/profile' })
  }
})
