const assert = require('assert/strict')
const fs = require('fs'), vm = require('vm'), path = require('path')
let page, calls=[]
const viewer={student_no:'2026001',name:'本人'}
const context={Page:p=>page=p,require:id=>id.includes('request')?{post:(url,data)=>{calls.push({url,data});return Promise.resolve({id:3,status:'inviting',members:[]})},get:()=>Promise.resolve({})}:id.includes('subscribeMessage')?{requestSubscribe(){}}:id.includes('booking-policy')?Object.assign({},require('../miniapp/utils/room-booking-policy'),{blockReason:()=>'',presentRoom:x=>x}):id.includes('time-format')?require('../miniapp/utils/time-format'): {},wx:{getStorageSync:()=>viewer,showToast(){},navigateTo:x=>calls.push(x)},getApp:()=>({globalData:{userInfo:viewer}}),setTimeout}
vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../miniapp/pages/group-reserve/group-reserve.js'),'utf8'),context)
page.data=JSON.parse(JSON.stringify(page.data));page.setData=function(p){Object.keys(p).forEach(k=>{const parts=k.split('.');let obj=this.data;while(parts.length>1)obj=obj[parts.shift()];obj[parts[0]]=p[k]})}
page.data.room={capacity:10};page.data.form={title:'讨论',date:'2027-01-01',startHour:'10:00',endHour:'11:00',maxMembers:2};page.data.viewer=viewer;page.data.participants=[]
assert.match(page.validateGroupForm(),/名单|参与人/)
page.data.participants=[{studentId:'2026001',name:'本人'}]
assert.match(page.validateGroupForm(),/重复/)
page.data.participants=[{studentId:'2026002',name:'同学'}]
assert.equal(page.validateGroupForm(),'')
page.onCreateGroup()
assert.equal(calls[0].data.participantList.length,2)
assert.equal(calls[0].data.startTime,'10:00')
page.applyGroup({id:3,status:'inviting',myStatus:'invited',members:[]})
assert.equal(page.data.canRespond,true)
page.applyGroup({id:3,status:'inviting',myStatus:'confirmed',members:[]})
assert.equal(page.data.canRespond,false)
page.applyGroup({id:3,status:'formed',myStatus:'confirmed',reservationStatus:'approved',reservationId:8,members:[]})
assert.equal(page.data.canCheckin,true)
console.log('组团名单校验、本人固定、邀请权限和成员签到入口检查通过')
;(async function(){
  await new Promise(resolve=>setImmediate(resolve))
  page.applyGroup({id:3,status:'inviting',myStatus:'invited',members:[]});page.data.groupId=3
  calls=[];await page.onDeclineInvitation();assert.equal(calls.length,0,'空拒绝原因不得提交')
  page.data.declineReason='临时有课';await page.onDeclineInvitation();assert.equal(calls[0].url,'/groups/3/decline');assert.equal(calls[0].data.reason,'临时有课')
  calls=[];page.applyGroup({id:3,status:'inviting',myStatus:'invited',members:[]});await page.onAcceptInvitation();assert.equal(calls[0].url,'/groups/3/accept')
  calls=[];page.applyGroup({id:3,status:'inviting',myStatus:'confirmed',members:[]});await page.onAcceptInvitation();assert.equal(calls.length,0,'非待确认者不得提交')
  const presenter=require('../miniapp/utils/notification-presenter')
  const notice=presenter.present({type:'group_invitation',data:JSON.stringify({groupId:3,reservationId:8})},'student')
  assert.match(notice.targetUrl,/groupId=3/)
  console.log('接受、拒绝原因、非邀请者限制和通知入口检查通过')
})().catch(e=>{console.error(e);process.exitCode=1})
