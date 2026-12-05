var request = require('../../utils/request')
var presenter = require('../../utils/notification-presenter')
var auth = require('../../utils/auth')
var roleModel = require('../../utils/role-model')
var timeFormat = require('../../utils/time-format')

// 消息详情：进入后才标记已读，列表点击不再直接置为已读
Page({
  data: { message: null, loading: true, reservation: null, linked: null, linkedError: '', loadError: '', isAdmin: false, actionText: '' },

  onLoad: function (options) {
    this.messageId = options.id || ''
    this.setData({ isAdmin: roleModel.isAdminRole(auth.getUserRole()) })
    return this.load()
  },

  load: function () {
    var that = this
    if (!this.messageId) { this.setData({ loading: false }); return }
    this.setData({ loading: true, loadError: '', linkedError: '' })
    return request.get('/notification/' + encodeURIComponent(this.messageId), {}, { silent: true }).then(function (data) {
      var found = data || null
      if (found) found = presenter.present(found, auth.getUserRole())
      that.setData({
        message: found ? Object.assign({}, found, {
          timeText: timeFormat.datetime(found.createdAt || found.created_at)
        }) : null,
        loading: false
      })
      if (found && found.data && found.data.reservationId) that.loadReservation(found.data.reservationId)
      if (found && found.data && (found.data.posterId || found.data.feedbackId)) that.loadLinked()
      if (found && !found.is_read) {
        request.put('/notification/' + found.id + '/read', {}, { silent: true }).then(function () {
          var tabBar = typeof that.getTabBar === 'function' ? that.getTabBar() : null
          if (tabBar && tabBar.refreshUnread) tabBar.refreshUnread()
        }).catch(function () {})
      }
    }).catch(function (error) {
      that.setData({ loading: false, message: null, loadError: error.message || '消息暂时无法加载，请重试' })
    })
  },
  loadLinked: function() {
    var that=this,payload=(this.data.message||{}).data||{},kind=payload.posterId?'poster':'feedback',id=payload.posterId||payload.feedbackId
    if(!id)return Promise.resolve()
    return request.get('/'+kind+'/'+encodeURIComponent(id),{}, {silent:true}).then(function(row){
      var labels={pending:'待审批',approved:'已通过',rejected:'已拒绝',cleaned:'已清理',violation:'违规',resolved:'已回复'}
      var rows=kind==='poster'?[{label:'投放位置',value:row.position||'未分配'},{label:'投放日期',value:(row.start_date||row.startDate||'-')+' 至 '+(row.end_date||row.endDate||'-')},{label:'联系人',value:row.contactName||row.contact_name||'-'},{label:'联系电话',value:row.contactPhone||row.contact_phone||'-'},{label:'审核说明',value:row.reject_reason||row.description||'无'}]:[{label:'反馈内容',value:row.content||'-'},{label:'回复内容',value:row.reply||'暂未回复'}]
      that.setData({linked:{kind:kind,title:row.title||(kind==='poster'?'海报申请':'意见反馈'),status:labels[row.status]||'状态待确认',rows:rows,image:row.imageUrl||row.image_url||''},linkedError:''})
    }).catch(function(error){that.setData({linked:null,linkedError:error.message||'关联申请暂时无法加载，请重试'})})
  },
  onRetry: function(){return this.load()},
  onPreviewLinked: function(){var url=this.data.linked&&this.data.linked.image;if(url)wx.previewImage({current:url,urls:[url]})},

  loadReservation: function (id) {
    var that = this
    var STATUS = { pending: '待审核', counselor_pending: '待辅导员审批', approved: '已通过', rejected: '已驳回', cancelled: '已取消', checked_in: '使用中', completed: '已完成', noshow: '已爽约' }
    request.get('/reservation/' + id, {}, { silent: true }).then(function (data) {
      if (!data) return
      that.setData({
        reservation: {
          id: data.id,
          roomName: data.room_name || data.roomName || '功能房',
          userName: data.userName || data.user_name || '',
          studentId: data.studentId || data.student_no || '',
          date: data.date || '',
          period: String(data.start_time || data.startTime || '').slice(0, 5) + ' - ' + String(data.end_time || data.endTime || '').slice(0, 5),
          statusText: STATUS[data.status] || data.status || '',
          purpose: data.purpose || ''
        }
      })
    }).catch(function () {})
  },

  // 管理端去审核页，学生端去预约详情
  onGoDetail: function () {
    var reservation = this.data.reservation
    var message = this.data.message || {}
    var data = message.data || {}
    var isAdmin = this.data.isAdmin
    if(message.targetUrl){wx.navigateTo({url:message.targetUrl});return}
    if (data.groupId || data.group_id) { wx.navigateTo({url:'/pages/group-reserve/group-reserve?mode=detail&groupId='+encodeURIComponent(data.groupId || data.group_id)}); return }
    if (reservation && reservation.id) {
      wx.navigateTo({
        url: isAdmin
          ? '/pages/admin-reservation-detail/admin-reservation-detail?id=' + reservation.id
          : '/pages/reservation-detail/reservation-detail?id=' + reservation.id
      })
      return
    }
    if (data.posterId) {
      if(isAdmin)wx.navigateTo({ url: '/pages/admin-poster/admin-poster?posterId='+encodeURIComponent(data.posterId) })
      return
    }
    if (data.feedbackId) {
      if(isAdmin)wx.navigateTo({ url: '/pages/admin-feedback/admin-feedback?feedbackId='+encodeURIComponent(data.feedbackId) })
      return
    }
    if (message.targetUrl) { wx.navigateTo({ url: message.targetUrl }); return }
    wx.showToast({ title: '该消息没有可跳转的详情', icon: 'none' })
  },

  // 按钮文案随角色与消息类型变化
  actionLabel: function () {
    if (this.data.reservation) return this.data.isAdmin ? '前往审核' : '查看完整预约详情'
    return this.data.isAdmin ? '前往处理' : '查看详情'
  },
})
