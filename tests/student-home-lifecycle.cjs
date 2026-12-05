const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm')
let definition, resolve, user={id:1}, admin=false, timers=new Set(), navigations=[]
const request={get:()=>new Promise(r=>{resolve=r})},auth={getUserInfo:()=>user,isLoggedIn:()=>true,isAdmin:()=>admin}
vm.runInNewContext(fs.readFileSync('miniapp/pages/index/index.js','utf8'),{require:p=>p.endsWith('/request')?request:p.endsWith('/auth')?auth:p.endsWith('/home-summary')?require('../miniapp/utils/home-summary'):p.endsWith('/foreground-refresh')?{stop(){}}:{},Page:p=>definition=p,wx:{getStorageSync:()=>'',navigateTo:x=>navigations.push(x)},setInterval:fn=>{timers.add(fn);return fn},clearInterval:id=>timers.delete(id),Date,Promise})
assert.equal(typeof definition.loadHomeSummary,'function','首页应加载自己的预约摘要')
;(async()=>{
const page=Object.assign({},definition,{data:{},setData(d){Object.assign(this.data,d)}})
page._homeVisible=true
let pending=page.loadHomeSummary();user={id:2};resolve({nextReservation:{id:'old'}});await pending;assert.equal(page.data.nextReservation,undefined,'切换身份后不显示旧响应')
pending=page.loadHomeSummary();page.onHide();resolve({nextReservation:{id:'hidden'}});await pending;assert.equal(page.data.nextReservation,undefined,'隐藏后忽略迟到响应');assert.equal(timers.size,0)
page._homeVisible=true;page.data.nextReservation={id:'r',status:'approved',date:'2026-12-04',start_time:'10:00',end_time:'11:00'};admin=true;page.onNextReservation();assert.equal(navigations.length,0)
admin=false
pending=page.loadHomeSummary();resolve({nextReservation:page.data.nextReservation});await pending
assert.equal(timers.size,1,'可见页倒计时启用')
page.onUnload();assert.equal(timers.size,0,'离开页面立即停止倒计时')
console.log('student home identity and hidden-page guards passed')
})().catch(e=>{console.error(e);process.exitCode=1})
