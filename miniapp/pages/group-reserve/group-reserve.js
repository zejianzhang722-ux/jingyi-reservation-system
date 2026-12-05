var request = require('../../utils/request')
var bookingPolicy = require('../../utils/room-booking-policy')
var subscribeMessage = require('../../services/subscribeMessage')
function decodeOption(value) { var text=String(value == null ? '' : value);try{return decodeURIComponent(text)}catch(e){return text} }
function normalizeTime(value) {
  var match=/^(\d{1,2}):(\d{2})$/.exec(String(value||''));
  if(!match||Number(match[1])>23||Number(match[2])>59||Number(match[2])%5!==0)return '';
  return ('0'+Number(match[1])).slice(-2)+':'+match[2];
}
function creationError(error) {
  var text=String(error&&error.message||'');
  if(/[\u4e00-\u9fff]/.test(text)&&!/(stack|Error:|SELECT |INSERT |UPDATE |DELETE |https?:|\bat \w+\.)/i.test(text))return text.slice(0,200);
  return '创建未完成，请稍后重试';
}
function formatDeadline(value) { return value ? require('../../utils/time-format').datetime(value) : '' }
var STATUS = {inviting:'待成员确认',formed:'已成团',failed:'组团失败',expired:'邀请已超时',open:'招募中',full:'已满员',cancelled:'已解散'}
Page({
  data: {roomId:'',room:null,mode:'create',groupId:'',form:{title:'',date:'',startHour:'',endHour:'',maxMembers:4,description:''},viewer:{},participants:[{studentId:'',name:''},{studentId:'',name:''},{studentId:'',name:''}],group:null,members:[],loading:true,loadError:'',submitting:false,canRespond:false,canCheckin:false,declineReason:'',confirmationMinutes:30},
  onLoad:function(options){
    options=Object.keys(options||{}).reduce(function(result,key){result[key]=decodeOption(options[key]);return result},{});
    var app=getApp(), viewer=(app&&app.globalData.userInfo)||wx.getStorageSync('userInfo')||{}
    this.setData({viewer:viewer,roomId:options.roomId||'',mode:options.mode||'create',groupId:options.groupId||''})
    if(options.date)this.setData({'form.date':options.date})
    if(options.startTime)this.setData({'form.startHour':normalizeTime(options.startTime)})
    if(options.endTime)this.setData({'form.endHour':normalizeTime(options.endTime)})
    if(options.title)this.setData({'form.title':options.title})
    if(options.description)this.setData({'form.description':options.description})
    if(options.maxMembers)this.onMaxMembersChange({detail:{value:options.maxMembers}})
    this.onRetry()
  },
  onShow:function(){if(this.data.groupId&&!this.data.loading)this.loadGroupInfo(this.data.groupId)},
  onRetry:function(){if(this.data.groupId)this.loadGroupInfo(this.data.groupId);else if(this.data.roomId)this.loadRoomInfo(this.data.roomId);else this.setData({loading:false,loadError:'缺少功能房或组团信息，请返回重新选择'})},
  loadRoomInfo:function(id){var that=this;this.setData({loading:true,loadError:''});return request.get('/room/'+id).then(function(room){that.setData({room:bookingPolicy.presentRoom(room),confirmationMinutes:Number(room.groupConfirmationMinutes||room.group_confirmation_minutes||(room.effectiveRules||{}).invitationMinutes)||30,loading:false,groupBlockedReason:bookingPolicy.blockReason(room,'group'),isStudyGroup:bookingPolicy.canonicalType(room.type)==='study_room'});return that.refreshSeats()}).catch(function(){that.setData({loading:false,loadError:'功能房加载失败，请重试'})})},
  applyGroup:function(group){
    var expired=group.status==='inviting'&&group.invitationDeadline&&new Date(group.invitationDeadline).getTime()<=Date.now()
    var invitation=['inviting','formed','failed','expired'].indexOf(group.status)>=0||!!group.invitationDeadline
    this.setData({group:Object.assign({},group,{statusText:expired ? '确认已截止，正在核实结果' : STATUS[group.status]||group.status,deadlineText:formatDeadline(group.invitationDeadline),isInvitation:invitation}),members:(group.members||[]).map(function(m){return Object.assign({},m,{statusText:{confirmed:'已接受',invited:'待确认',rejected:'已拒绝'}[m.status]||'已登记'})}),canRespond:!expired&&group.status==='inviting'&&group.myStatus==='invited',canCheckin:!!(group.reservationId&&group.myStatus==='confirmed'&&['approved','checked_in'].indexOf(group.reservationStatus)>=0),loading:false,loadError:''})
  },
  loadGroupInfo:function(id){var that=this;this.setData({loading:true,loadError:''});return request.get('/groups/'+id).then(function(g){that.applyGroup(g)}).catch(function(){that.setData({loading:false,loadError:'组团加载失败，请重试'})})},
  onTitleInput:function(e){this.setData({'form.title':e.detail.value})},
  isStudyGroup:function(){return bookingPolicy.canonicalType((this.data.room||{}).type)==='study_room'},
  refreshSeats:function(){
    var that=this,version=this._seatVersion=(this._seatVersion||0)+1,f=this.data.form;
    this.setData({availableSeats:[],creatorSeatId:'',creatorSeatLabel:'',seatsLoading:false,seatsError:'',participants:this.data.participants.map(function(p){return Object.assign({},p,{seatId:'',seatLabel:''})})});
    if(!this.isStudyGroup()||!f.date||!normalizeTime(f.startHour)||!normalizeTime(f.endHour)||f.endHour<=f.startHour)return Promise.resolve();
    var start=f.startHour,end=f.endHour;this.setData({seatsLoading:true});
    function minutes(t){var p=String(t).split(':');return Number(p[0])*60+Number(p[1]||0)}
    return request.get('/room/'+this.data.roomId+'/timeline',{date:f.date}).then(function(result){
      if(version!==that._seatVersion)return;
      var slots=(result.timeline||[]).filter(function(s){return s.time<end&&s.endTime>start}),covered=minutes(start);
      slots.sort(function(a,b){return a.time.localeCompare(b.time)}).forEach(function(s){if(minutes(s.time)<=covered)covered=Math.max(covered,minutes(s.endTime))});
      var seats=slots.length&&covered>=minutes(end)?(slots[0].seats||[]).filter(function(seat){return slots.every(function(slot){return (slot.seats||[]).some(function(s){return String(s.seatId)===String(seat.seatId)&&s.status==='available'})})}).map(function(s){return {seatId:s.seatId,label:'座位 '+s.seatNumber}}):[];
      that.setData({availableSeats:seats,seatsLoading:false,seatsError:seats.length?'':'所选时段暂无可用座位'});
    }).catch(function(){if(version===that._seatVersion)that.setData({seatsLoading:false,seatsError:'座位加载失败，请点击重试'})});
  },
  onSeatChange:function(e){var seat=(this.data.availableSeats||[])[Number(e.detail.value)],i=Number(e.currentTarget.dataset.index);if(!seat||this.data.seatsLoading)return;if(i===-1)this.setData({creatorSeatId:seat.seatId,creatorSeatLabel:seat.label});else{var rows=this.data.participants.slice();if(rows[i])rows[i]=Object.assign({},rows[i],{seatId:seat.seatId,seatLabel:seat.label});this.setData({participants:rows})}},
  onDateChange:function(e){this.setData({'form.date':e.detail.value});return this.refreshSeats()},
  onStartHourChange:function(e){this.setData({'form.startHour':normalizeTime(e.detail.value)});return this.refreshSeats()},
  onEndHourChange:function(e){this.setData({'form.endHour':normalizeTime(e.detail.value)});return this.refreshSeats()},
  onDescriptionInput:function(e){this.setData({'form.description':e.detail.value})},
  onMaxMembersChange:function(e){
    var count=Number(e.detail.value), rows=this.data.participants.slice(0,Math.max(0,count-1))
    if(Number.isInteger(count)&&count>=2&&count<=Math.min(Number((this.data.room||{}).capacity)||100,100)){while(rows.length<count-1)rows.push({studentId:'',name:''});this.setData({participants:rows})}
    this.setData({'form.maxMembers':count})
  },
  onParticipantInput:function(e){var rows=this.data.participants.map(function(row){return Object.assign({},row)}),i=Number(e.currentTarget.dataset.index),field=e.currentTarget.dataset.field;if(rows[i]&&['studentId','name'].indexOf(field)>=0){rows[i][field]=e.detail.value;this.setData({participants:rows})}},
  participantList:function(){var v=this.data.viewer;return [{studentId:String(v.student_no||v.studentId||v.student_id||v.studentNo||'').trim(),name:String(v.name||v.real_name||v.realName||'').trim(),seatId:this.data.creatorSeatId||''}].concat(this.data.participants.map(function(p){return {studentId:String(p.studentId||'').trim(),name:String(p.name||'').trim(),seatId:p.seatId||''}}))},
  validateGroupForm:function(){
    var blocked=bookingPolicy.blockReason(this.data.room,'group');if(blocked)return blocked
    var f=this.data.form,count=Number(f.maxMembers);if(!Number.isInteger(count)||count<2)return '请填写至少2人的实际参与人数（含发起人）'
    if(this.data.room.capacity&&count>Number(this.data.room.capacity))return '实际参与人数不能超过功能房容量'
    if(!String(f.title||'').trim())return '请填写标题'
    if(!f.date)return '请选择日期'
    if(!normalizeTime(f.startHour)||!normalizeTime(f.endHour)||f.startHour!==normalizeTime(f.startHour)||f.endHour!==normalizeTime(f.endHour)||f.endHour<=f.startHour)return '请选择有效的开始和结束时间（以5分钟为单位）'
    if(this.data.participants.length!==count-1)return '请完整填写其他参与人名单'
    var list=this.participantList(),seen={}
    if(this.isStudyGroup()){
      if(this.data.seatsLoading)return '座位正在加载，请稍后再试';
      if(this.data.seatsError)return this.data.seatsError;
      var seatsSeen={};for(var j=0;j<list.length;j++){var seatId=list[j].seatId;if(!seatId)return '请为每位参与人选择座位（含本人）';if(seatsSeen[seatId])return '参与人座位不能重复';if(!(this.data.availableSeats||[]).some(function(s){return String(s.seatId)===String(seatId)}))return '请选择所选时段的可用座位';seatsSeen[seatId]=true}
    }
    for(var i=0;i<list.length;i++){if(!list[i].studentId||!list[i].name)return i===0?'请先完善本人的学号和姓名':'每位参与人的学号和姓名均为必填';if(seen[list[i].studentId])return '参与人学号不能重复（含本人）';seen[list[i].studentId]=true}
    return ''
  },
  onCreateGroup:function(){if(this.data.submitting||this.data.mode!=='create'||this.data.groupId)return;var error=this.validateGroupForm();if(error){wx.showToast({title:error,icon:'none'});return}var that=this,f=this.data.form;this.setData({submitting:true,submitError:''});subscribeMessage.requestSubscribe(['GROUP']);return request.post('/groups',Object.assign({},f,{roomId:this.data.roomId,maxMembers:Number(f.maxMembers),startTime:f.startHour,endTime:f.endHour,participantList:this.participantList()}),{silent:true}).then(function(g){that.setData({mode:'detail',groupId:g.id});that.applyGroup(g);wx.showToast({title:'邀请已发出',icon:'success'})}).catch(function(error){var message=creationError(error);that.setData({submitError:message});wx.showToast({title:message,icon:'none',duration:3500})}).then(function(){that.setData({submitting:false})})},
  onDeclineReasonInput:function(e){this.setData({declineReason:e.detail.value})},
  respond:function(accept){if(this.data.submitting||!this.data.canRespond)return;var reason=String(this.data.declineReason||'').trim();if(!accept&&!reason){wx.showToast({title:'请填写拒绝原因',icon:'none'});return}var that=this;this.setData({submitting:true});if(accept)subscribeMessage.requestSubscribe(['GROUP']);return request.post('/groups/'+this.data.groupId+(accept?'/accept':'/decline'),{reason:accept?'':reason}).then(function(){return that.loadGroupInfo(that.data.groupId)}).catch(function(){wx.showToast({title:'操作未完成，请刷新后重试',icon:'none'})}).then(function(){that.setData({submitting:false})})},
  onAcceptInvitation:function(){return this.respond(true)},onDeclineInvitation:function(){return this.respond(false)},
  onJoinGroup:function(){if(this.data.group&&this.data.group.isInvitation)return this.onAcceptInvitation();var that=this;return request.post('/groups/'+this.data.groupId+'/join').then(function(){return that.loadGroupInfo(that.data.groupId)}).catch(function(){wx.showToast({title:'加入失败，请重试',icon:'none'})})},
  onLeaveGroup:function(){var that=this;return request.post('/groups/'+this.data.groupId+'/leave').then(function(){return that.loadGroupInfo(that.data.groupId)}).catch(function(){wx.showToast({title:'退出失败，请重试',icon:'none'})})},
  onDissolveGroup:function(){var that=this;wx.showModal({title:'解散组团',content:'解散后取消关联预约并释放时段，确定吗？',success:function(r){if(r.confirm)request.del('/groups/'+that.data.groupId).then(function(){return that.loadGroupInfo(that.data.groupId)}).catch(function(){wx.showToast({title:'解散失败，请重试',icon:'none'})})}})},
  onCheckin:function(){if(this.data.canCheckin)wx.navigateTo({url:'/pages/reservation-detail/reservation-detail?id='+this.data.group.reservationId+'&mode=checkin'})},
  onQrcode:function(){if(this.data.canCheckin)wx.navigateTo({url:'/pages/qrcode/qrcode?id='+this.data.group.reservationId})},
  onShareAppMessage:function(){return {title:'组团预约 - '+((this.data.group||{}).title||''),path:'/pages/group-reserve/group-reserve?mode=detail&groupId='+this.data.groupId}}
})
