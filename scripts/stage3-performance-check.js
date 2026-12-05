const assert = require('node:assert/strict')
const fs = require('node:fs'), vm = require('node:vm')
const root = require('node:path').resolve(__dirname, '..')
async function run() {
 let calls=[], pending=[], definition
 const request={get:(url,q)=>{calls.push({url,q});return new Promise(resolve=>pending.push(resolve))}}
 vm.runInNewContext(fs.readFileSync(root+'/miniapp/pages/my-reservations/my-reservations.js','utf8'),{Page:p=>definition=p,require:p=>p.endsWith('/request')?request:p.endsWith('/auth')?{getUserInfo:()=>({id:1})}:p.endsWith('/util')?{getStatusText:()=>'',canCancel:()=>false}:p.endsWith('/checkin-window')?{getCheckinWindow:()=>({canEnter:false})}:{replayPageMotion:()=>{}},wx:{}})
 const page=Object.assign({},definition,{data:{...definition.data,currentTab:'approved'},setData(p){Object.assign(this.data,p)}})
 page.loadReservations();assert.equal(calls[0].q.pageSize,20);assert.equal(calls[0].q.page,1)
 pending.shift()({list:[{id:1}],total:21});await new Promise(r=>setImmediate(r));assert.equal(page.data.hasMore,true)
 page.onLoadMore();assert.equal(calls[1].q.page,2)
 page.onHide();pending.shift()({list:[{id:2}],total:21});await new Promise(r=>setImmediate(r));assert.equal(page.data.reservations.length,1)
 calls=[];pending=[]
 vm.runInNewContext(fs.readFileSync(root+'/miniapp/pages/group-list/group-list.js','utf8'),{Page:p=>definition=p,require:()=>request,wx:{stopPullDownRefresh:()=>{}}})
 const group=Object.assign({},definition,{data:{...definition.data},setData(p){Object.assign(this.data,p)}})
 group.loadGroups();assert.equal(calls[0].q.pageSize,20)
 pending.shift()({list:[{id:1}],total:21});await new Promise(r=>setImmediate(r));group.onLoadMore();assert.equal(calls[1].q.page,2)
 group.onHide();pending.shift()({list:[{id:2}],total:21});await new Promise(r=>setImmediate(r));assert.equal(group.data.groups.length,1)
 let storage='on';global.wx={getStorageSync:()=>storage,getDeviceInfo:()=>({benchmarkLevel:5})}
 const motion=require(root+'/miniapp/utils/page-motion');assert.equal(motion.shouldReduceMotion(),true)
 storage='off';assert.equal(motion.shouldReduceMotion(),false)
 storage='auto';assert.equal(motion.shouldReduceMotion(),true)
 console.log('Performance lifecycle checks passed')
}
run().catch(e=>{console.error(e);process.exitCode=1})
