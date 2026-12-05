var bookingTime = require('../../utils/booking-time')
var rulesPresenter = require('../../utils/rules-presenter')
var request = require('../../utils/request')
var subscribeMessage = require('../../services/subscribeMessage')
var util = require('../../utils/util')
var localData = require('../../utils/local-data')
var bookingPolicy = require('../../utils/room-booking-policy')

Page({
  data: {
    roomId: '',
    room: null,
    selectedDate: '',
    timeline: [],
    seats: [],
    myReservations: [],
    slotBlocks: [],
    slotFreeCount: 0,
    openHourText: '08:00',
    closeHourText: '23:00',
    selectedSlotKey: '',
    showTimePicker: false,
    selectedStartHour: null,
    selectedStartMin: 0,
    selectedEndHour: null,
    selectedEndMin: 0,
    openHour: 8,
    closeHour: 23,
    maxHours: 4,
    loading: true,
    startHourList: [],
    endHourList: [],
    startHourIndex: 0,
    endHourIndex: 0,
    selectedStartTimeStr: '',
    selectedEndTimeStr: '',
    durationStr: '',
    isStudyRoom: false,
    selectedSeat: null,
    isToday: true,
    showRulesModal: true,
    bookingDays: 1, rulesLoaded:false, rulesContent: '', rulesSections: [],
    rulesScrolledToBottom: false,
    rulesCountdown: 5,
    rulesAgreed: false,
    rulesTimer: null,
    reservationMode: 'personal'
  },

  onLoad: function (options) {
    var roomIdentity = options.roomId || options.roomName || options.room || options.name || options.roomCode || options.room_number || ''
    var roomId = Number(localData.resolveRoomId(roomIdentity))
    if (!Number.isInteger(roomId) || roomId <= 0) {
      this.setData({ loading: false })
      wx.showToast({ title: '请重新选择功能房', icon: 'none' })
      return
    }
    var today = util.formatDate(new Date(), 'YYYY-MM-DD')
    this.setData({ roomId: roomId, selectedDate: today, isToday: true })
    this.setData({ reservationMode: options.reservationMode === 'group' ? 'group' : 'personal' })
    var roomType = options.roomType ? decodeURIComponent(options.roomType) : ''
    var rulesContent = '正在加载房间开放规则…'
    this.setData({
      rulesContent: rulesContent, rulesSections: rulesPresenter.sections(rulesContent),
      showRulesModal: true,
      rulesScrolledToBottom: false,
      rulesCountdown: 5,
      rulesAgreed: false
    })
    this.startRulesCountdown()
    this.loadRoomInfo(roomId)
  },

  loadRoomInfo: function (roomId) {
    var that = this
    request.get('/rules', {roomId:roomId}).then(function(data){that.setData({bookingDays:Number((data.rules||{}).advanceDays ?? 3)+1,rulesLoaded:true,rulesContent:data.content || '',rulesSections:data.sections || rulesPresenter.sections(data.content || '')})}).catch(function(){that.setData({rulesLoaded:false,rulesContent:'开放规则加载失败，请返回后重试。',rulesSections:[]})})
    request.get('/room/' + roomId).then(function (data) {
      data = that.applyRoomPolicy(data)
      var openEnd = data.open_end_time || '23:00'
      var closeH = parseInt(openEnd.split(':')[0])
      var closeM = parseInt(openEnd.split(':')[1])
      if (closeM > 0) closeH = closeH + 1
      that.setData({
        room: data,

        openHour: parseInt((data.open_start_time || '08:00').split(':')[0]),
        closeHour: closeH,
        maxHours: data.max_duration ? Math.floor(data.max_duration / 60) : 4,
        isStudyRoom: data.type === 'study_room' || data.type === 'study'
      })
      wx.setNavigationBarTitle({ title: data.name || '预约' })
      that.computeHourLists()
      if (!data.bookingBlocked) that.loadTimeline()
    }).catch(function () {
      var data = localData.getRoomById(roomId)
      if (data) {
        data = that.applyRoomPolicy(data)
        var openEnd = data.open_end_time || '23:00'
        var closeH = parseInt(openEnd.split(':')[0])
        var closeM = parseInt(openEnd.split(':')[1])
        if (closeM > 0) closeH = closeH + 1
        that.setData({
          room: data,

          openHour: parseInt((data.open_start_time || '08:00').split(':')[0]),
          closeHour: closeH,
          maxHours: data.max_duration ? Math.floor(data.max_duration / 60) : 4,
          isStudyRoom: data.type === 'study_room' || data.type === 'study'
        })
        wx.setNavigationBarTitle({ title: data.name || '预约' })
        that.computeHourLists()
        if (!data.bookingBlocked) that.loadTimeline()
      } else {
        that.setData({ loading: false })
      }
    })
  },

  applyRoomPolicy: function (data) {
    var room = bookingPolicy.presentRoom(data)
    if (room.bookingPolicy.groupOnly) this.setData({ reservationMode: 'group' })
    if (room.bookingBlocked) {
      if (this.data.rulesTimer) clearInterval(this.data.rulesTimer)
      this.setData({ loading: false, showRulesModal: false, showTimePicker: false, timeline: [], seats: [] })
    }
    return room
  },

  loadTimeline: function () {
    // A child date-picker may attach before onLoad has received the room ID.
    // Room details complete the initial load; early date changes only update state.
    var roomId = Number(this.data.roomId)
    if (!Number.isInteger(roomId) || roomId <= 0 || !this.data.room || !this.data.selectedDate) return
    if (bookingPolicy.blockReason(this.data.room, this.data.reservationMode)) { this.setData({ loading: false }); return }
    var that = this
    request.get('/room/' + this.data.roomId + '/timeline', { date: this.data.selectedDate }).then(function (data) {
      var apiTimeline = data.timeline || []
      var seats = []
      var reservations = []
      // 注意：房间类接口会返回 seats: []（空数组是「真」），必须判断长度，
      // 否则会走座位分支把所有占用都丢掉，导致已预约时段仍显示为空闲。
      var hasSeats = apiTimeline.some(function (slot) { return Array.isArray(slot.seats) && slot.seats.length > 0 })
      if (apiTimeline.length > 0 && hasSeats) {
        var seatMap = {}
        apiTimeline.forEach(function (slot) {
          if (slot.seats) {
            slot.seats.forEach(function (s) {
              if (!seatMap[s.seatId]) {
                seatMap[s.seatId] = { id: s.seatId, name: String(s.seatNumber), seatId: s.seatId }
              }
              if (bookingPolicy.isBlockedSlot(s.status)) {
                var startH = parseInt(slot.time.split(':')[0])
                var startM = parseInt(slot.time.split(':')[1])
                var endH = parseInt(slot.endTime.split(':')[0])
                var endM = parseInt(slot.endTime.split(':')[1])
                reservations.push({
                  seatId: s.seatId,
                  startHour: startH + startM / 60,
                  endHour: endH + endM / 60,
                  isMine: s.status === 'myReservation'
                })
              }
            })
          }
        })
        seats = Object.values(seatMap)
      } else {
        apiTimeline.forEach(function (slot) {
          if (bookingPolicy.isBlockedSlot(slot.status)) {
            var startH = parseInt(slot.time.split(':')[0])
            var startM = parseInt(slot.time.split(':')[1])
            var endH = parseInt(slot.endTime.split(':')[0])
            var endM = parseInt(slot.endTime.split(':')[1])
            reservations.push({
              seatId: null,
              startHour: startH + startM / 60,
              endHour: endH + endM / 60,
              isMine: slot.status === 'myReservation'
            })
          }
        })
      }
      that.setData({
        timeline: reservations,
        seats: seats,
        myReservations: reservations.filter(function (r) { return r.isMine }),
        loading: false
      }, function () { that.buildSlotBlocks() })
      that.scrollToCurrentTime()
    }).catch(function () {
      var fallbackData = localData.generateLocalTimeline(that.data.roomId, that.data.selectedDate)
      var seats = fallbackData.seats || []
      var apiTimeline = fallbackData.timeline || []
      var reservations = []
      if (apiTimeline.length > 0 && apiTimeline[0].seats) {
        var seatMap = {}
        apiTimeline.forEach(function (slot) {
          if (slot.seats) {
            slot.seats.forEach(function (s) {
              if (!seatMap[s.seatId]) {
                seatMap[s.seatId] = { id: s.seatId, name: String(s.seatNumber), seatId: s.seatId }
              }
            })
          }
        })
        seats = Object.values(seatMap)
      }
      that.setData({
        timeline: reservations,
        seats: seats,
        myReservations: [],
        loading: false
      }, function () { that.buildSlotBlocks() })
      that.scrollToCurrentTime()
    })
  },

  filterPastSlots: function (timeline) {
    var today = util.formatDate(new Date(), 'YYYY-MM-DD')
    if (this.data.selectedDate !== today) return timeline
    var now = new Date()
    var currentHour = now.getHours()
    var currentMin = now.getMinutes()
    return timeline.filter(function (slot) {
      var timeStr = slot.start_time || slot.time || ''
      if (!timeStr) return true
      var parts = timeStr.split(':')
      var slotHour = parseInt(parts[0])
      var slotMin = parseInt(parts[1])
      return slotHour > currentHour || (slotHour === currentHour && slotMin >= currentMin)
    })
  },

  computeHourLists: bookingTime.compute,

  updateTimeDisplay: function () {
    var startH = this.data.selectedStartHour != null ? this.data.selectedStartHour : this.data.openHour
    var startM = this.data.selectedStartMin || 0
    var endH = this.data.selectedEndHour != null ? this.data.selectedEndHour : startH + 1
    var endM = this.data.selectedEndMin || 0
    var startStr = (startH < 10 ? '0' + startH : '' + startH) + ':' + (startM < 10 ? '0' : '') + startM
    var endStr = (endH < 10 ? '0' + endH : '' + endH) + ':' + (endM < 10 ? '0' : '') + endM
    var durationMin = (endH * 60 + endM) - (startH * 60 + startM)
    var hours = Math.floor(durationMin / 60)
    var mins = durationMin % 60
    var durationStr = ''
    if (hours > 0) durationStr += hours + '小时'
    if (mins > 0) durationStr += mins + '分钟'
    if (durationMin <= 0) durationStr = '0分钟'
    this.setData({
      selectedStartTimeStr: startStr,
      selectedEndTimeStr: endStr,
      durationStr: durationStr
    })
  },

  onDateChange: function (e) {
    var today = util.formatDate(new Date(), 'YYYY-MM-DD')
    this.setData({
      selectedDate: e.detail.date,
      isToday: e.detail.date === today,
      loading: true
    })
    this.loadTimeline()
  },

  // 无座位房间的时段卡片：把整天切成 30 分钟块并合并同状态区间
  buildSlotBlocks: function () {
    var that = this
    var openHour = Number(this.data.openHour) || 8
    var closeHour = Number(this.data.closeHour) || 23
    var timeline = this.data.timeline || []
    var now = new Date()
    var nowValue = this.data.isToday ? now.getHours() + now.getMinutes() / 60 : -1
    var pad = function (value) { return String(Math.floor(value)).padStart(2, '0') + ':' + String(Math.round((value % 1) * 60)).padStart(2, '0') }
    var raw = []
    for (var start = openHour; start < closeHour; start += 0.5) {
      var end = Math.min(start + 0.5, closeHour)
      var busy = timeline.filter(function (item) { return item.startHour < end && item.endHour > start })
      var status = (nowValue >= 0 && end <= nowValue) ? 'past' : (busy.some(function (item) { return item.isMine }) ? 'mine' : (busy.length ? 'busy' : 'free'))
      raw.push({ start: start, end: end, status: status })
    }
    var merged = []
    raw.forEach(function (item) {
      var last = merged[merged.length - 1]
      if (last && last.status === item.status && Math.abs(last.end - item.start) < 0.001) last.end = item.end
      else merged.push({ start: item.start, end: item.end, status: item.status })
    })
    var LABEL = { free: '可预约', busy: '已被预约', mine: '我的预约', past: '已过时段' }
    var BADGE = { free: '可约', busy: '占用', mine: '我的', past: '过期' }
    var blocks = merged.map(function (item) {
      return {
        key: item.start + '-' + item.end,
        startHour: Math.floor(item.start),
        startMin: Math.round((item.start % 1) * 60),
        status: item.status,
        label: pad(item.start) + ' - ' + pad(item.end),
        desc: LABEL[item.status],
        badge: BADGE[item.status]
      }
    })
    this.setData({
      slotBlocks: blocks,
      slotFreeCount: blocks.filter(function (item) { return item.status === 'free' }).length,
      openHourText: pad(openHour),
      closeHourText: pad(closeHour)
    })
  },

  // 点击空闲时段直接拉起时间选择，预填开始时间与一小时时长
  onSlotTap: function (e) {
    var blocked = bookingPolicy.blockReason(this.data.room, this.data.reservationMode)
    if (blocked) { wx.showToast({ title: blocked, icon: 'none' }); return }
    var dataset = e.currentTarget.dataset
    var key = dataset.key
    var block = (this.data.slotBlocks || []).filter(function (item) { return item.key === key })[0]
    if (!block || block.status !== 'free') {
      wx.showToast({ title: block && block.status === 'mine' ? '这是你自己的预约时段' : '该时段不可预约', icon: 'none' })
      return
    }
    var startH = Number(dataset.start) || 0
    var startM = Number(dataset.min) || 0
    var endTotal = startH * 60 + startM + 60
    this.setData({
      showTimePicker: true,
      selectedSlotKey: key,
      selectedSeatName: '',
      selectedSeat: null,
      selectedStartHour: startH,
      selectedStartMin: startM,
      selectedEndHour: Math.floor(endTotal / 60),
      selectedEndMin: endTotal % 60
    })
    this.computeHourLists()
  },

  onTimelineSelect: function (e) {
    var blocked = bookingPolicy.blockReason(this.data.room, this.data.reservationMode)
    if (blocked) { wx.showToast({ title: blocked, icon: 'none' }); return }
    var detail = e.detail
    var selectedSeat = this.data.seats.find(function (seat) { return String(seat.id) === String(detail.seatId) })
    var startH = Math.floor(detail.startHour)
    var startM = detail.startMin || 0
    var endH = Math.floor(detail.endHour)
    var endM = detail.endMin || 0
    var startTotal = startH * 60 + startM
    var endTotal = endH * 60 + endM
    var maxMin = this.data.maxHours * 60
    if (endTotal - startTotal > maxMin) {
      endTotal = startTotal + maxMin
      endH = Math.floor(endTotal / 60)
      endM = endTotal % 60
    }
    if (endTotal - startTotal > 60) {
      endTotal = startTotal + 60
      endH = Math.floor(endTotal / 60)
      endM = endTotal % 60
    }
    this.setData({
      showTimePicker: true,
      selectedSeatName: selectedSeat ? selectedSeat.name : '',
      selectedSeat: detail.seatId || null,
      selectedStartHour: startH,
      selectedStartMin: startM,
      selectedEndHour: endH,
      selectedEndMin: endM
    })
    this.computeHourLists()
  },

  onStartHourChange: function(e){bookingTime.change(this,e,true)},
  onEndHourChange: function(e){bookingTime.change(this,e,false)},


  // 时段已满时引导加入候补，转正后走正常预约与通知
  offerWaitlist: function (startTotalMin, endTotalMin) {
    // 极简环境下没有 showModal（如自动化脚本），退化回提示，避免阻断流程
    if (typeof wx.showModal !== 'function') {
      wx.showToast({ title: '所选时段不可预约，请选择空闲时段', icon: 'none' })
      return
    }
    var that = this
    var pad = function (n) { return String(n).padStart(2, '0') }
    var startTime = pad(Math.floor(startTotalMin / 60)) + ':' + pad(startTotalMin % 60)
    var endTime = pad(Math.floor(endTotalMin / 60)) + ':' + pad(endTotalMin % 60)
    subscribeMessage.requestSubscribe(['WAITLIST'])
    wx.showModal({
      title: '该时段已满',
      content: '可以加入候补，有人取消时会按排队顺序自动递补，并用订阅消息通知你。',
      confirmText: '加入候补',
      cancelText: '换个时段',
      success: function (res) {
        if (!res.confirm) return
        request.post('/reservation/waitlist', {
          roomId: that.data.roomId,
          date: that.data.selectedDate,
          startTime: startTime,
          endTime: endTime,
          participants: 1,
          purpose: '候补预约'
        }).then(function (data) {
          that.setData({ showTimePicker: false })

          wx.showModal({ title: '已加入候补', content: '当前排在第 ' + ((data && data.position) || 1) + ' 位，有人取消会自动递补。', showCancel: false })
        }).catch(function (error) {
          wx.showToast({ title: (error && error.message) || '加入候补失败', icon: 'none' })
        })
      }
    })
  },

  onConfirmTime: function () {
    var timeError=bookingTime.error(this.data)
    if(timeError){wx.showToast({title:timeError,icon:'none'});return}

    var blocked = bookingPolicy.blockReason(this.data.room, this.data.reservationMode)
    if (blocked) { wx.showToast({ title: blocked, icon: 'none' }); return }
    var startTotalMin = this.data.selectedStartHour * 60 + (this.data.selectedStartMin || 0)
    var endTotalMin = this.data.selectedEndHour * 60 + (this.data.selectedEndMin || 0)
    var durationMin = endTotalMin - startTotalMin
    var selectedSeat = this.data.selectedSeat
    var overlap = (this.data.timeline || []).some(function (slot) {
      return (!slot.seatId || String(slot.seatId) === String(selectedSeat)) && slot.startHour * 60 < endTotalMin && slot.endHour * 60 > startTotalMin
    })
    if (overlap) { this.offerWaitlist(startTotalMin, endTotalMin); return }
    if (durationMin > this.data.maxHours * 60) {
      wx.showToast({ title: '超出单次预约时长上限（' + this.data.maxHours + '小时），请重新选择', icon: 'none' })
      return
    }
    if (durationMin < 30) {
      wx.showToast({ title: '预约时长不能少于30分钟', icon: 'none' })
      return
    }
    var seatName = ''
    var that = this
    if (this.data.isStudyRoom && this.data.selectedSeat) {
      this.data.seats.forEach(function (s) {
        if (s.id === that.data.selectedSeat) {
          seatName = s.name
        }
      })
    }
    this.setData({ showTimePicker: false })
    var url = '/pages/reservation-confirm/reservation-confirm?roomId=' + this.data.roomId +
      '&date=' + this.data.selectedDate +
      '&startHour=' + this.data.selectedStartHour +
      '&startMin=' + (this.data.selectedStartMin || 0) +
      '&endHour=' + this.data.selectedEndHour +
      '&endMin=' + (this.data.selectedEndMin || 0)
    if (this.data.isStudyRoom && this.data.selectedSeat) {
      url += '&seatId=' + this.data.selectedSeat + '&seatName=' + encodeURIComponent(seatName)
    }
    if (this.data.reservationMode === 'group') url += '&reservationMode=group'
    wx.navigateTo({ url: url })
  },

  onCancelTime: function () {
    this.setData({ showTimePicker: false })
  },

  preventBackgroundScroll: function () {},

  scrollToCurrentTime: function () {
    var today = util.formatDate(new Date(), 'YYYY-MM-DD')
    if (this.data.selectedDate !== today) return
    var timeline = this.selectComponent('.timeline-section timeline')
    if (timeline && timeline.scrollToCurrentTime) {
      timeline.scrollToCurrentTime()
    }
  },

  onPullDownRefresh: function () {
    this.loadTimeline()
    wx.stopPullDownRefresh()
  },

  startRulesCountdown: function () {
    var that = this
    if (that.data.rulesTimer) clearInterval(that.data.rulesTimer)
    var timer = setInterval(function () {
      var count = that.data.rulesCountdown - 1
      if (count <= 0) {
        clearInterval(timer)
        that.setData({ rulesCountdown: 0 })
      } else {
        that.setData({ rulesCountdown: count })
      }
    }, 1000)
    that.setData({ rulesTimer: timer })
  },

  onRulesScrollToLower: function () {
    if (!this.data.rulesScrolledToBottom) {
      this.setData({ rulesScrolledToBottom: true })
    }
  },

  onRulesAgreeChange: function () {
    if (!this.data.rulesScrolledToBottom) {
      wx.showToast({ title: '请先阅读完使用须知', icon: 'none' })
      return
    }
    if (this.data.rulesCountdown > 0) {
      wx.showToast({ title: '请阅读至少5秒', icon: 'none' })
      return
    }
    this.setData({ rulesAgreed: !this.data.rulesAgreed })
  },

  onRulesConfirm: function () {
    if (!this.data.rulesLoaded) { wx.showToast({title:'请等待开放规则加载完成',icon:'none'});return }
    if (!this.data.rulesAgreed) {
      wx.showToast({ title: '请勾选确认', icon: 'none' })
      return
    }
    if (this.data.rulesTimer) clearInterval(this.data.rulesTimer)
    this.setData({ showRulesModal: false })
  },

  onRulesCancel: function () {
    if (this.data.rulesTimer) clearInterval(this.data.rulesTimer)
    wx.navigateBack()
  },

  onUnload: function () {
    if (this.data.rulesTimer) clearInterval(this.data.rulesTimer)
  }
})
