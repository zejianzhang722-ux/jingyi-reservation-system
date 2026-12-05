const assert=require('assert/strict'),fs=require('fs'),vm=require('vm');let page,subscribed=[]
vm.runInNewContext(fs.readFileSync('miniapp/pages/group-reserve/group-reserve.js','utf8'),{Page:p=>page=p,require:id=>id.includes('booking-policy')?require('../miniapp/utils/room-booking-policy'):id.includes('time-format')?require('../miniapp/utils/time-format'):id.includes('subscribeMessage')?{requestSubscribe:keys=>subscribed.push(keys)}:{post:()=>Promise.resolve({}),get:()=>Promise.resolve({})},wx:{showToast(){},navigateTo(){}},getApp:()=>({globalData:{}}),Date,setTimeout})
page.data=JSON.parse(JSON.stringify(page.data));page.setData=p=>Object.assign(page.data,p)
page.applyGroup({status:'inviting',myStatus:'invited',invitationDeadline:'2000-01-01T00:00:00Z',members:[]})
assert.equal(page.data.canRespond,false,'截止后不能继续接受邀请')
console.log('邀请截止显示检查通过')
