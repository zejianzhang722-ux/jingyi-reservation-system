var request = require('../../utils/request')
var util = require('../../utils/util')
var checkinWindow = require('../../utils/checkin-window')

Page({
  data: {
    checkinPage: false,
    checkinMethod: '',
    reservation: null,
    statusText: '',
    statusClass: '',
    canCancel: false,
    canCheckIn: false,
    photoBusy: false,
    photoProof: null,
    photoDraft: null,
    confirmBusy: false,
    loading: true
  },

  onLoad: function (options) {
    this.setData({checkinPage: options.mode === 'checkin'})
    if(options.mode === 'checkin')wx.setNavigationBarTitle({title:'现场签到'})
    this._reservationId = options.id
  },
  onShow: function(){this._pageVisible=true;if(this._reservationId)this.loadReservation(this._reservationId)},
  onHide: function(){this._pageVisible=false;clearInterval(this._windowTimer);this._loadVersion=(this._loadVersion||0)+1},
  onUnload: function(){this.onHide()},
  updateCheckinWindow: function(){
    var state=checkinWindow.getCheckinWindow(this.data.reservation)
    this.setData({canCheckIn:state.canEnter,checkinReady:state.canSubmit,checkinMessage:state.message,allowQr:state.methods.indexOf('qrcode')>=0,allowPhoto:state.methods.indexOf('photo')>=0})
    return state
  },
  startCheckinClock: function(){clearInterval(this._windowTimer);this.updateCheckinWindow();if(!this._pageVisible)return;var that=this;this._windowTimer=setInterval(function(){that.updateCheckinWindow()},1000)},

  calcDurationHours: function (startTime, endTime) {
    if (!startTime || !endTime) return ''
    var sp = startTime.split(':')
    var ep = endTime.split(':')
    var startMin = parseInt(sp[0]) * 60 + (parseInt(sp[1]) || 0)
    var endMin = parseInt(ep[0]) * 60 + (parseInt(ep[1]) || 0)
    var diff = endMin - startMin
    if (diff <= 0) return ''
    var hours = diff / 60
    return hours === Math.floor(hours) ? String(hours) : hours.toFixed(1)
  },

  normalizeSeatName: function (data) {
    var value = data.seat_name || data.seatName || (data.seat_info ? data.seat_info.name : '') || ''
    var roomName = data.room_name || data.roomName || ''
    var roomCode = ''
    var match = String(roomName).match(/[A-Z]\d{3}/)
    if (match) roomCode = match[0]
    if (/^[A-Z]\d{3}$/.test(String(value)) && value !== roomCode) return ''
    return value
  },

  transformReservation: function (data) {
    if (!data) return data
    var st = data.start_time || data.startTime || ''
    var et = data.end_time || data.endTime || ''
    return {
      id: data.id,
      roomId: data.room_id || data.roomId || '',
      roomName: data.room_name || data.roomName || '',
      roomNumber: '',
      date: data.date || '',
      startTime: st,
      endTime: et,
      seatName: this.normalizeSeatName(data),
      duration: data.duration || this.calcDurationHours(st, et),
      status: data.status || '',
      rejectReason: data.reject_reason || data.rejectReason || data.audit_remark || data.auditRemark || '',
      cancelReason: data.cancel_reason || data.cancelReason || (data.status === 'cancelled' ? data.audit_remark || data.auditRemark : '') || '',
      userName: data.real_name || data.userName || data.nickname || '',
      studentId: data.student_id || data.studentId || data.student_no || '',
      phone: data.phone || '',
      purpose: data.purpose || '',
      purposeCategory: data.purpose_category || data.purposeCategory || '',
      participantCount: data.participants || data.participant_count || data.participantCount || 0,
      effectiveRules: data.effectiveRules || (data.room || {}).effectiveRules,
      reservationCode: data.reservation_code || data.reservationCode || ''
    }
  },

  loadReservation: function (id, options) {
    var that=this,version=this._loadVersion=(this._loadVersion||0)+1
    this.setData({checkinReady:false})
    return request.get('/reservation/'+id).then(function(data){
      if(that._pageVisible===false||version!==that._loadVersion)return
      var reservation=that.transformReservation(data)
      that.setData({reservation:reservation,loadError:'',statusText:util.getStatusText(reservation.status),statusClass:util.getStatusClass(reservation.status),canCancel:util.canCancel(reservation),loading:false})
      that.startCheckinClock()
      request.get('/checkin/status/'+id,{}, {silent:true}).then(function(proof){if(that._pageVisible===false||version!==that._loadVersion)return;proof.displayTime=that.formatProofTime(proof.photoTime);that.setData({photoProof:proof})}).catch(function(){})
    }).catch(function(){if(that._pageVisible===false||version!==that._loadVersion)return;that.setData({reservation:null,loadError:'预约详情加载失败，请返回预约列表后重试',canCancel:false,canCheckIn:false,checkinReady:false,loading:false})})
  },

  onCancel: function () {
    var that = this
    wx.showModal({
      title: '确认取消',
      content: '确定要取消此预约吗？',
      success: function (res) {
        if (res.confirm) {
          request.del('/reservation/' + that.data.reservation.id, {}, { silent: true }).then(function () {
            wx.showToast({ title: '已取消', icon: 'success' })
            that.loadReservation(that.data.reservation.id)
          }).catch(function () {
            wx.showToast({ title: '取消失败', icon: 'none' })
          })
        }
      }
    })
  },

  onCheckIn: function () {
    wx.navigateTo({url:'/pages/reservation-detail/reservation-detail?id='+this.data.reservation.id+'&mode=checkin'})
  },

  onChoosePhoto: function(){if(this.updateCheckinWindow().canSubmit&&this.data.allowPhoto)this.setData({checkinMethod:'photo'})},
  onPhotoCheckIn: function () {
    if(this.data.photoBusy||!this.updateCheckinWindow().canSubmit||!this.data.allowPhoto)return
    var that=this, id=this.data.reservation.id, session, location
    this.setData({photoBusy:true})
    request.post('/checkin/photo/session',{reservationId:id}).then(function(data){
      session=data
      return new Promise(function(resolve,reject){wx.getLocation({type:'wgs84',isHighAccuracy:true,success:resolve,fail:reject})})
    }).then(function(data){
      location=data
      return new Promise(function(resolve,reject){wx.chooseMedia({count:1,mediaType:['image'],sourceType:['camera'],camera:'back',sizeType:['compressed'],success:resolve,fail:reject})})
    }).then(function(data){
      var photo=data.tempFiles[0].tempFilePath
      return new Promise(function(resolve,reject){wx.compressImage({src:photo,quality:65,compressedWidth:1200,success:function(r){resolve(r.tempFilePath)},fail:reject})})
    }).then(function(file){
      return new Promise(function(resolve,reject){wx.getFileSystemManager().readFile({filePath:file,encoding:'base64',success:function(r){resolve(r.data)},fail:reject})})
    }).then(function(base64){
      return new Promise(function(resolve,reject){wx.getLocation({type:'wgs84',isHighAccuracy:true,success:function(current){resolve({base64:base64,location:current})},fail:reject})})
    }).then(function(capture){
      location=capture.location
      var base64=capture.base64
      return request.post('/checkin/photo/preview',{reservationId:id,sessionId:session.sessionId,base64:base64,latitude:location.latitude,longitude:location.longitude,accuracy:location.accuracy})
    }).then(function(draft){
      draft.displayTime=that.formatProofTime(draft.photoTime)
      that.setData({photoDraft:draft})
    }).catch(function(error){
      if(!/cancel/.test(error.errMsg||''))wx.showToast({title:error.message||'请允许相机和定位，并重新拍摄',icon:'none'})
    }).then(function(){that.setData({photoBusy:false})})
  },

  preventPhotoScroll: function(){},
  formatProofTime: function(value){if(!value)return '';var d=new Date(value);if(!isFinite(d.getTime()))return '';return new Date(d.getTime()+8*3600000).toISOString().slice(0,19).replace('T',' ')},
  onRetakePhoto: function(){if(this.data.confirmBusy)return;this.setData({photoDraft:null});this.onPhotoCheckIn()},
  onCancelPhoto: function(){if(!this.data.confirmBusy)this.setData({photoDraft:null})},
  onZoomDraft: function(){var url=this.data.photoDraft&&this.data.photoDraft.photoUrl;if(url)wx.previewImage({urls:[url],current:url})},
  onConfirmPhoto: function(){
    if(this.data.confirmBusy||!this.data.photoDraft||!this.updateCheckinWindow().canSubmit||!this.data.allowPhoto)return
    var that=this;this.setData({confirmBusy:true})
    request.post('/checkin/photo/confirm',{previewId:this.data.photoDraft.previewId}).then(function(){
      that.setData({photoDraft:null});wx.showToast({title:'签到成功',icon:'success'});that.loadReservation(that.data.reservation.id)
    }).catch(function(error){wx.showToast({title:error.message||'签到失败，请重试',icon:'none'})}).then(function(){that.setData({confirmBusy:false})})
  },

  onPreviewProof: function(){
    var proof=this.data.photoProof
    if(proof&&proof.photoUrl)wx.previewImage({urls:[proof.photoUrl],current:proof.photoUrl})
  },

  onViewQRCode: function () {
    if(!this.updateCheckinWindow().canSubmit||!this.data.allowQr)return
    wx.navigateTo({
      url: '/pages/qrcode/qrcode?id=' + this.data.reservation.id
    })
  },

  onGoHome: function () {
    wx.switchTab({ url: '/pages/index/index' })
  },

  onGoMyReservations: function () {
    wx.switchTab({ url: '/pages/my-reservations/my-reservations' })
  }
})
