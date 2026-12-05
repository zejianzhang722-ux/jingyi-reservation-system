const fs=require('fs'),vm=require('vm'),assert=require('assert/strict');let options,grants=0,result,identity={id:1,role:'student'}
const box={exports:{}}
vm.runInNewContext(fs.readFileSync('miniapp/services/subscribeMessage.js','utf8'),{module:box,require:p=>p.includes('/request')?{post:()=>{grants++;return Promise.resolve()}}:{templates:{ADMIN_PENDING:{templateId:'t'}}},wx:{getStorageSync:()=>identity,requestSubscribeMessage:o=>options=o},console:{log(){}}})
box.exports.requestSubscribe(['ADMIN_PENDING'],r=>result=r);identity={id:1,role:'admin'};options.success({t:'accept'});assert.equal(grants,0);assert.equal(result.identityChanged,true);console.log('subscription cannot grant quota to a switched identity')
