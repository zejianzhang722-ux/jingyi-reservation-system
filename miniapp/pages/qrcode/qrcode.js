var request = require('../../utils/request')
var util = require('../../utils/util')
var checkinWindow = require('../../utils/checkin-window')

Page({
  data: {
    reservation: null,
    qrCodeUrl: '',
    loading: true,
    countdown: '',
    credentialCountdown: '',
    credentialReference: '',
    credentialError: '',
    refreshing: false,
    isExpired: false,
    checkedIn: false
  },

  onLoad: function (options) {
    this._reservationId=options.id
  },
  onShow: function(){
    this._pageVisible=true
    if(this._reservationId)this.loadReservation(this._reservationId)
    clearInterval(this._statusTimer)
    var self=this;this._statusTimer=setInterval(function(){self.syncCheckinStatus()},5000)
  },
  onHide: function(){this._pageVisible=false;this._loadVersion=(this._loadVersion||0)+1;this.clearCredentialTimers();clearInterval(this._timer);clearInterval(this._statusTimer);this.setData({qrCodeUrl:'',checkinReady:false})},
  syncCheckinStatus: function () {
    if (!this._pageVisible || !this.data.reservation || this._statusBusy) return
    var self = this
    this._statusBusy = true
    request.get('/verification/status/' + this.data.reservation.id, {}, { silent: true }).then(function (r) {
      if (!self._pageVisible) return
      if (r.checkedIn) {
        self.clearCredentialTimers()
        self.setData({ checkedIn: true, isExpired: true, qrCodeUrl: '', credentialError: '', 'reservation.status': r.reservationStatus })
      }
    }).catch(function () {}).finally(function () { self._statusBusy = false })
  },

  normalizeSeatName: function (data) {
    var value = data.seat_name || data.seatName || ''
    var roomName = data.room_name || data.roomName || ''
    var roomCode = ''
    var match = String(roomName).match(/[A-Z]\d{3}/)
    if (match) roomCode = match[0]
    if (/^[A-Z]\d{3}$/.test(String(value)) && value !== roomCode) return ''
    return value
  },

  transformReservation: function (data) {
    if (!data) return data
    return {
      id: data.id,
      roomId: data.room_id || data.roomId || '',
      roomName: data.room_name || data.roomName || '',
      roomNumber: '',
      date: data.date || '',
      startTime: data.start_time || data.startTime || '',
      endTime: data.end_time || data.endTime || '',
      seatName: this.normalizeSeatName(data),
      status: data.status || '',
      effectiveRules: data.effectiveRules || (data.room || {}).effectiveRules,
      userName: data.real_name || data.userName || data.nickname || '',
      qrCodeUrl: '',
      voucherCode: ''
    }
  },

  clearCredentialTimers: function () {
    if (this._credentialTimer) {
      clearInterval(this._credentialTimer)
      this._credentialTimer = null
    }
    if (this._refreshTimer) {
      clearTimeout(this._refreshTimer)
      this._refreshTimer = null
    }
  },

  scheduleCredentialRefresh: function (expiresAt, refreshAfter) {
    var that = this
    this.clearCredentialTimers()
    var expiry = new Date(expiresAt).getTime()

    function updateCountdown() {
      var diff = expiry - Date.now()
      if (diff <= 0) {
        that.setData({ credentialCountdown: '正在刷新' })
        return
      }
      that.setData({ credentialCountdown: Math.max(1, Math.ceil(diff / 1000)) + '秒' })
    }

    updateCountdown()
    this._credentialTimer = setInterval(updateCountdown, 1000)
    this._refreshTimer = setTimeout(function () {
      if (that._pageVisible && that.data.reservation && !that.data.isExpired) {
        that.loadVoucherCode(that.data.reservation.id)
      }
    }, Math.max(5, Number(refreshAfter) || 45) * 1000)
  },

  loadVoucherCode: function (id) {
    var that = this
    if (this._refreshing || !id || !this._pageVisible || !this.data.reservation) return
    var state=checkinWindow.getCheckinWindow(this.data.reservation)
    if(!state.canSubmit || state.methods.indexOf('qrcode')<0)return
    var version=this._loadVersion
    this._refreshing = true
    this.setData({ refreshing: true, credentialError: '' })

    request.get('/reservation/' + id + '/qrcode', {}, { silent: true }).then(function (data) {
      if(that._pageVisible===false||version!==that._loadVersion||!checkinWindow.getCheckinWindow(that.data.reservation).canSubmit)return
      var expiresAt = data.expiresAt || new Date(Date.now() + (Number(data.expiresIn) || 60) * 1000).toISOString()
      that.setData({
        qrCodeUrl: data.qrcode || data.qrCodeUrl || '',
        'reservation.qrCodeUrl': data.qrcode || data.qrCodeUrl || '',
        'reservation.voucherCode': data.code || data.voucherCode || '',
        credentialReference: data.code || data.voucherCode || '',
        credentialError: '',
        refreshing: false
      })
      that.scheduleCredentialRefresh(expiresAt, data.refreshAfter)
    }).catch(function (err) {
      if(that._pageVisible===false||version!==that._loadVersion)return
      var message = err && err.message ? err.message : '动态凭证加载失败'
      that.setData({
        qrCodeUrl: '',
        credentialError: message,
        refreshing: false,
        credentialCountdown: ''
      })
      that.clearCredentialTimers()
      that._refreshTimer = setTimeout(function () {
        if (that._pageVisible && that.data.reservation && !that.data.isExpired) {
          that.loadVoucherCode(that.data.reservation.id)
        }
      }, 5000)
    }).then(function () {
      that._refreshing = false
    })
  },

  loadReservation: function (id, options) {
    var that=this,version=this._loadVersion=(this._loadVersion||0)+1
    this.clearCredentialTimers();clearInterval(this._timer)
    this.setData({loading:true,loadError:'',qrCodeUrl:'',refreshing:false,checkinReady:false})
    return request.get('/reservation/'+id).then(function(data){
      if(that._pageVisible===false||version!==that._loadVersion)return
      var reservation=that.transformReservation(data)
      that.setData({reservation:reservation,checkedIn:['checked_in','using','completed'].indexOf(reservation.status)>=0,loading:false})
      that.startCountdown(reservation)
      that.syncCheckinStatus()
    }).catch(function(){if(that._pageVisible===false||version!==that._loadVersion)return;that.setData({reservation:null,loading:false,loadError:'无法读取预约信息，请返回后重试'})})
  },
  startCountdown: function(){
    var that=this
    clearInterval(this._timer)
    function update(){
      var state=checkinWindow.getCheckinWindow(that.data.reservation), allowed=state.methods.indexOf('qrcode')>=0
      var ready=state.canSubmit&&allowed&&!that.data.checkedIn
      that.setData({checkinReady:ready,isExpired:state.expired||!state.canEnter&&!state.early,checkinMessage:allowed?state.message:'此预约不支持二维码签到',countdown:state.countdown})
      if(!ready){that.clearCredentialTimers();that.setData({qrCodeUrl:'',credentialReference:'',credentialCountdown:''})}
      else if(!that.data.qrCodeUrl&&!that._refreshing)that.loadVoucherCode(that.data.reservation.id)
    }
    update()
    if(this._pageVisible)this._timer=setInterval(update,1000)
  },
  onUnload: function(){this.onHide()},

  onRefreshQRCode: function () {
    if (this.data.reservation && !this.data.isExpired) {
      this.loadVoucherCode(this.data.reservation.id)
    }
  }
})
