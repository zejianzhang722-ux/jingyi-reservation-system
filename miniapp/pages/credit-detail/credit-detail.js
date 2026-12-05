var dialog = require('../../utils/dialog')
var request = require('../../utils/request')
var util = require('../../utils/util')
var auth = require('../../utils/auth')
var timeFormat = require('../../utils/time-format')

function toNumber(value, fallback) {
  if (value === undefined || value === null || value === '') return fallback
  var n = Number(value)
  return isNaN(n) ? fallback : n
}

function normalizeCreditRecord(item, index) {
  var change = toNumber(item.score_change !== undefined ? item.score_change : item.change, 0)
  return {
    id: item.id || index + 1,
    title: item.description || item.reason || item.title || '信用分变动',
    reason: item.description || item.reason || '暂无原因',
    type: item.type || 'credit',
    change: change,
    scoreAfter: item.score_after !== undefined && item.score_after !== null ? item.score_after : (item.after_score !== undefined && item.after_score !== null ? item.after_score : ''),
    time: timeFormat.datetime(item.created_at || item.createdAt || item.date || '', '—')
  }
}

function normalizeReservation(item, index) {
  return {
    id: item.id || index + 1,
    roomName: item.room_name || item.roomName || '功能房',
    date: item.date || '',
    time: (item.start_time || item.startTime || '') + ' - ' + (item.end_time || item.endTime || ''),
    status: util.getStatusText(item.status || '') || '未知状态'
  }
}

Page({
  data: {
    mode: 'credit',
    creditScore: 100,
    creditColorValue: '#52C41A',
    creditRules: null,
    creditProgress: 0,
    records: [],
    stats: {
      totalReservations: 0,
      activeReservations: 0,
      noshowCount: 0,
      completedCount: 0,
      recentReservations: []
    },
    loadError: '',
    loading: true
  },

  onLoad: function (options) {
    var mode = options.tab === 'stats' ? 'stats' : 'credit'
    this.setData({ mode: mode })
    wx.setNavigationBarTitle({ title: mode === 'stats' ? '使用统计' : '信用分明细' })
  },

  onShow: function () { return this.retryLoad() },
  onPullDownRefresh: function () { return this.retryLoad().then(function(){wx.stopPullDownRefresh()}) },
  retryLoad: function () {
    this.setData({loading:true,loadError:''})
    return this.data.mode === 'stats' ? this.loadUsageStats() : this.loadCreditDetail()
  },

  loadCreditDetail: function () {
    var that = this
    return request.get('/user/credit', {}, { silent: true }).then(function (data) {
      var cachedUser = auth.getUserInfo() || {}
      var score = toNumber(data.creditScore !== undefined ? data.creditScore : data.score, toNumber(cachedUser.credit_score !== undefined ? cachedUser.credit_score : cachedUser.creditScore, 100))
      var rules = data.rules || null
      var logs = data.records || data.logs || data.recentLogs || []
      auth.setUserInfo(Object.assign({}, cachedUser, { credit_score: score, creditScore: score }))
      that.setData({
        creditScore: score,
        creditColorValue: util.getCreditColorValue(score),
        creditRules: rules,
        creditProgress: Math.max(0, Math.min(100, score / ((rules && rules.maxScore) || 120) * 100)),
        records: logs.map(normalizeCreditRecord),
        loading: false
      })
    }).catch(function () {
      that.setData({loading:false,loadError:'信用分明细加载失败，已保留上次记录，请重试。'})
    })
  },

  showCreditRules: function () {
    var rules = this.data.creditRules
    if (!rules) {
      wx.showToast({ title: '规则暂未加载，请稍后重试', icon: 'none' })
      this.loadCreditDetail()
      return
    }
    dialog.show(this, {
      title: '信用分规则',
      sections: require('../../utils/credit-rules-presenter').sections(rules),
      showCancel: false,
      confirmText: '知道了'
    })
  },

  loadUsageStats: function () {
    var that = this
    return request.get('/user/stats', {}, { silent: true }).then(function (data) {
      var recent = data.recentReservations || []
      that.setData({
        stats: {
          totalReservations: data.totalReservations || 0,
          activeReservations: data.activeReservations || 0,
          noshowCount: data.noshowCount || 0,
          completedCount: data.completedCount || 0,
          recentReservations: recent.map(normalizeReservation)
        },
        loading: false
      })
    }).catch(function () {
      that.setData({ loading: false, loadError:'使用统计加载失败，已保留上次数据，请重试。' })
    })
  }
})
