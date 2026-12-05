var request = require('../../utils/request')
var auth = require('../../utils/auth')
var adminPolicy = require('../../utils/admin-policy')

function numberOrZero(value) {
  var number = Number(value)
  return Number.isFinite(number) ? number : 0
}

function arrayOrEmpty(value) {
  return Array.isArray(value) ? value : []
}

function normalizeNoshow(value) {
  value = value && typeof value === 'object' ? value : {}
  return {
    totalNoshow: numberOrZero(value.totalNoshow),
    topNoshowUsers: arrayOrEmpty(value.topNoshowUsers),
    roomNoshowStats: arrayOrEmpty(value.roomNoshowStats)
  }
}

var CREDIT_COLORS = { good: '#39b980', warning: '#f5a623', restricted: '#e5593b', banned: '#8c4a3f', blocked: '#8c4a3f' }

function buildCreditSegments(distribution) {
  return arrayOrEmpty(distribution).map(function (item) {
    return { label: creditLevelLabel(item.level), value: numberOrZero(item.count), color: CREDIT_COLORS[item.level] || '#9aa7b4' }
  })
}

function buildNoshowSegments(dashboard, noshowRaw) {
  var total = numberOrZero(dashboard && dashboard.todayReservations)
  var noshow = numberOrZero((noshowRaw || {}).totalNoshow)
  var onTime = Math.max(total - noshow, 0)
  return [
    { label: '正常使用', value: onTime, color: '#39b980' },
    { label: '爽约', value: noshow, color: '#e5593b' }
  ].filter(function (item) { return item.value > 0 })
}

function creditLevelLabel(level) {
  if (level === 'good') return '良好'
  if (level === 'warning') return '需注意'
  if (level === 'restricted') return '受限'
  if (level === 'banned' || level === 'blocked') return '预约严格受限'
  return '未知'
}

function normalizeCreditDistribution(value) {
  return arrayOrEmpty(value).map(function (item) {
    item = item && typeof item === 'object' ? item : {}
    return { level: item.level || 'unknown', levelLabel: creditLevelLabel(item.level), count: numberOrZero(item.count) }
  })
}

function emptyDashboard() {
  return {
    todayReservations: 0,
    ordinaryPendingCount: 0,
    counselorPendingCount: 0,
    usingCount: 0,
    activeRoomCount: 0
  }
}

Page({
  data: {
    pageStatus: 'loading',
    errorMessage: '',
    showCounselorPending: false,
    dashboard: emptyDashboard(),
    usageRows: [],
    noshow: normalizeNoshow(),
    creditDistribution: []
  },

  onLoad: function () {
    if (!this.ensureAdmin()) return
    this.applyRole(auth.getUserRole())
    this.loadData()
  },

  ensureAdmin: function () {
    if (!auth.isLoggedIn() || !auth.isAdmin()) {
      wx.reLaunch({ url: '/pages/login/login' })
      return false
    }
    if (!adminPolicy.can(auth.getUserRole(), 'statsView')) {
      this._requestVersion = (this._requestVersion || 0) + 1
      wx.reLaunch({ url: auth.getAdminHome() })
      return false
    }
    return true
  },

  onShow: function () {
    if (!this.ensureAdmin()) {
      this._requestVersion = (this._requestVersion || 0) + 1
      return
    }
    var role = auth.getUserRole()
    if (this._loadedRole && this._loadedRole !== role) {
      this.applyRole(role)
      this.loadData()
    }
  },

  applyRole: function (role) {
    this._loadedRole = role
    this.setData({ showCounselorPending: role !== 'admin' })
  },

  loadData: function () {
    var that = this
    var requestRole = auth.getUserRole()
    this._requestVersion = (this._requestVersion || 0) + 1
    var requestVersion = this._requestVersion
    this.setData({ pageStatus: 'loading', errorMessage: '' })
    // 单个接口失败不应让整页变成"加载失败"，逐项兜底后再合并
    var settle = function (promise) {
      return promise.then(function (data) { return { ok: true, data: data } }).catch(function (error) { return { ok: false, error: error } })
    }
    return Promise.all([
      settle(request.get('/stats/dashboard', {}, { silent: true })),
      settle(request.get('/stats/usage-rate', {}, { silent: true })),
      settle(request.get('/stats/noshow', {}, { silent: true })),
      settle(request.get('/stats/users', {}, { silent: true }))
    ]).then(function (settled) {
      if (requestVersion !== that._requestVersion) return
      if (!auth.isLoggedIn() || !auth.isAdmin()) {
        that._requestVersion += 1
        wx.reLaunch({ url: '/pages/login/login' })
        return
      }
      var currentRole = auth.getUserRole()
      if (currentRole !== requestRole) {
        that.applyRole(currentRole)
        return that.loadData()
      }
      var failed = settled.filter(function (item) { return !item.ok })
      if (failed.length) {
        var firstError = failed[0] && failed[0].error
        that.setData({
          pageStatus: 'error',
          errorMessage: '统计数据加载失败：' + ((firstError && firstError.message) || '网络异常') + '，下拉可重试'
        })
        return
      }
      var results = settled.map(function (item) { return item.ok ? item.data : null })
      var source = results[0] || {}
      var usageRows = arrayOrEmpty(results[1]).slice(0, 8).map(function (item) {
        item = item && typeof item === 'object' ? item : {}
        return {
          roomId: numberOrZero(item.room_id),
          roomName: item.room_name || '未命名房间',
          reservationCount: numberOrZero(item.reservation_count),
          usedDays: numberOrZero(item.used_days)
        }
      })
      var userStats = results[3] || {}
      var maxCount = usageRows.reduce(function (max, row) { return Math.max(max, row.reservationCount) }, 0) || 1
      that.setData({
        pageStatus: 'ready',
        errorMessage: '',
        dashboard: {
          todayReservations: numberOrZero(source.todayReservations),
          ordinaryPendingCount: numberOrZero(source.ordinaryPendingCount),
          counselorPendingCount: numberOrZero(source.counselorPendingCount),
          usingCount: numberOrZero(source.usingCount !== undefined ? source.usingCount : source.inUseCount),
          activeRoomCount: numberOrZero(source.activeRoomCount)
        },
        usageRows: usageRows.map(function (row) {
          return Object.assign({}, row, { percent: maxCount ? Math.round(row.reservationCount / maxCount * 100) : 0 })
        }),
        usageMax: maxCount,
        noshow: normalizeNoshow(results[2]),
        creditDistribution: normalizeCreditDistribution(userStats.creditDistribution),
        trendLabels: (source.trend && source.trend.dates) || [],
        trendSeries: [
          { name: '预约', color: '#2f7fd8', data: (source.trend && source.trend.reservations) || [] },
          { name: '使用', color: '#39b980', data: (source.trend && source.trend.used) || [] },
          { name: '爽约', color: '#e5593b', data: (source.trend && source.trend.noshow) || [] }
        ],
        noshowSegments: buildNoshowSegments(source, results[2]),
        creditSegments: buildCreditSegments(userStats.creditDistribution)
      })
    }).catch(function (error) {
      if (requestVersion !== that._requestVersion) return
      if (!auth.isLoggedIn() || !auth.isAdmin() || auth.getUserRole() !== requestRole) return
      that.setData({
        pageStatus: 'error',
        errorMessage: '统计数据加载失败：' + ((error && error.message) || '网络异常') + '，下拉可重试'
      })
    })
  },

  onRetry: function () {
    return this.loadData()
  },

  onRefresh: function () {
    return this.loadData()
  }
})
