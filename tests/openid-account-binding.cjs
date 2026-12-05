const fs=require('fs'),vm=require('vm'),assert=require('node:assert/strict')
const store={token:'student-token',userInfo:{id:1,role:'student'},boundOpenid:'same-wechat'},posted=[];let resolveOpenid
const box={exports:{}};vm.runInNewContext(fs.readFileSync('miniapp/utils/openid.js','utf8'),{module:box,require:id=>id.includes('request')?{post:async(url,body)=>{posted.push({url,body,role:store.userInfo.role});return {bound:true}}}:{envId:'test'},wx:{getStorageSync:k=>store[k],setStorageSync:(k,v)=>store[k]=v,cloud:{init(){},callFunction:()=>new Promise(r=>resolveOpenid=r)}}})
;(async()=>{
 let pending=box.exports.bind();resolveOpenid({result:{data:{openid:'same-wechat'}}});await pending;assert.equal(posted.length,1)
 store.userInfo={id:1,role:'super_admin'};store.token='admin-token';pending=box.exports.bind();resolveOpenid({result:{data:{openid:'same-wechat'}}});await pending;assert.equal(posted.length,2);assert.equal(posted[1].role,'super_admin')
 pending=box.exports.bind();resolveOpenid({result:{data:{openid:'same-wechat'}}});await pending;assert.equal(posted.length,2)
 store.userInfo={id:2,role:'student'};pending=box.exports.bind();store.userInfo={id:3,role:'student'};resolveOpenid({result:{data:{openid:'same-wechat'}}});assert.equal(await pending,false);assert.equal(posted.length,2)
 console.log('same WeChat binds each account once; stale binding cannot apply across identity switches')
})().catch(e=>{console.error(e);process.exitCode=1})
