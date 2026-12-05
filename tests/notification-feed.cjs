const fs=require('fs'),vm=require('vm'),assert=require('node:assert/strict')
const pending=[],calls=[];let identity='student-1';const box={exports:{}}
vm.runInNewContext(fs.readFileSync('miniapp/utils/notification-feed.js','utf8'),{module:box,require:id=>id.endsWith('/request')?{get:(url,query)=>{calls.push({url,query});if(url.includes('unread-count'))return Promise.resolve({count:9});return new Promise((resolve,reject)=>pending.push({resolve,reject}))}}:id.endsWith('/auth')?{getToken:()=>identity,getUserInfo:()=>({id:identity}),getUserRole:()=> 'student'}:id.endsWith('/time-format')?require('../miniapp/utils/time-format'):require('../miniapp/utils/notification-presenter')})
const page={data:{notifications:[],currentCategory:'poster',page:0},setData(v){Object.assign(this.data,v)}}
;(async()=>{
 let p=box.exports.load(page,'notifications');assert.equal(calls[0].query.category,'poster');pending.shift().resolve({list:[{id:1,type:'poster_approved',created_at:'2026-12-04T02:00:00Z'}],total:2});await p;assert.equal(page.data.notifications[0].timeText,'2026-12-04 10:00');assert.equal(page.data.unreadCount,9);assert(page.data.hasMore)
 p=box.exports.load(page,'notifications',true);pending.shift().resolve({list:[{id:2,type:'poster_approved'}],total:2});await p;assert.equal(page.data.notifications.length,2);assert(!page.data.hasMore)
 p=box.exports.load(page,'notifications');pending.shift().reject(new Error('offline'));await p;assert.equal(page.data.notifications.length,2);assert(page.data.loadError)
 p=box.exports.load(page,'notifications');identity='student-2';pending.shift().resolve({list:[{id:99,type:'poster_approved'}],total:1});await p;assert(!page.data.notifications.some(x=>x.id===99))
 console.log('message pagination, category, accurate unread total, retry state and identity isolation passed')
})().catch(e=>{console.error(e);process.exitCode=1})
