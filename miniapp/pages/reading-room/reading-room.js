var request = require('../../utils/request')
var util = require('../../utils/util')
var timeFormat = require('../../utils/time-format')

Page({
  data: {
    status: 'unknown',
    currentRecord: null,
    scanning: false,
    roomInfo: null, statusError: '', statusLoading: false
  },

  onLoad: function () {
    this.checkCurrentStatus()
  },
  onShow: function(){if(this._hasShown)return this.checkCurrentStatus();this._hasShown=true},

  checkCurrentStatus: function () {
    var that = this
    this.setData({ statusLoading: true, statusError: '' })
    return request.get('/reading-room/current', {}, { silent: true }).then(function (data) {
      that.setData({
        status: data.status || 'idle',
        currentRecord: data.currentRecord ? Object.assign({},data.currentRecord,{enterTime:timeFormat.datetime(data.currentRecord.enterTime||data.currentRecord.enter_time)}) : null,
        statusLoading: false
      })
    }).catch(function () {
      that.setData({
        statusLoading: false, statusError: '暂时无法核实在馆状态，请重新加载。'
      })
    })
  },

  onScanEnter: function () {
    if(this.data.scanning||this.data.statusLoading||this.data.statusError)return
    var that = this
    this.setData({ scanning: true })
    wx.scanCode({
      success: function (res) {
        request.post('/reading-room/enter', { code: res.result }).then(function (data) {
          that.setData({
            status: 'inside',
            currentRecord: Object.assign({},data,{enterTime:timeFormat.datetime(data.enterTime||data.enter_time)}),
            scanning: false
          })
          wx.showToast({ title: '登记成功', icon: 'success' })
        }).catch(function () {
          that.setData({ scanning: false })
          wx.showToast({ title: '登记失败，请重试', icon: 'none' })
        })
      },
      fail: function () {
        that.setData({ scanning: false })
      }
    })
  },

  onScanLeave: function () {
    if(this.data.scanning||this.data.statusLoading||this.data.statusError)return
    var that = this
    this.setData({ scanning: true })
    wx.scanCode({
      success: function (res) {
        request.post('/reading-room/leave', { code: res.result }).then(function (data) {
          that.setData({
            status: 'idle',
            currentRecord: null,
            scanning: false
          })
          wx.showToast({ title: '已登记离开', icon: 'success' })
        }).catch(function () {
          that.setData({ scanning: false })
          wx.showToast({ title: '离开登记失败，请重试', icon: 'none' })
        })
      },
      fail: function () {
        that.setData({ scanning: false })
      }
    })
  }
})
