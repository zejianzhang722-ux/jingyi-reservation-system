const fs=require('fs'),vm=require('vm'),assert=require('node:assert/strict');let callbackResult
const box={exports:{}},templates={ADMIN_PENDING:{templateId:'t',name:'待办'}}
vm.runInNewContext(fs.readFileSync('miniapp/services/subscribeMessage.js','utf8'),{module:box,require:id=>id.includes('/request')?{post:()=>Promise.reject(new Error('offline'))}:{templates},wx:{requestSubscribeMessage:o=>o.success({t:'accept',errMsg:'requestSubscribeMessage:ok'})},console:{log(){}}})
;(async()=>{box.exports.requestSubscribe(['ADMIN_PENDING'],r=>callbackResult=r);await new Promise(r=>setImmediate(r));assert(callbackResult.quotaSyncFailed);console.log('accepted WeChat authorization does not pretend failed quota synchronization succeeded')})().catch(e=>{console.error(e);process.exitCode=1})
