const fs=require('fs'),vm=require('vm'),assert=require('assert/strict');let def,params,calls=0
const auth={getUserRole:()=> 'super_admin',getUserInfo:()=>({id:1,role:'super_admin'})}
vm.runInNewContext(fs.readFileSync('miniapp/pages/admin-reservation/admin-reservation.js','utf8'),{Page:x=>def=x,require:p=>p.endsWith('auth')?auth:p.endsWith('request')?{get:async(path,q)=>{params=q;return {list:[{id:++calls,status:'pending'}],total:40}}}:{canQuickApprove:()=>true},wx:{}})
;(async()=>{const p={...def,data:{...def.data,keyword:'C110'},ensureAccess:()=>true,normalizeActivePreset(){},setData(x){Object.assign(this.data,x)}}
await p.loadData();assert.equal(params.keyword,'C110');p.setData({page:2});await p.loadData();assert.deepEqual(Array.from(p.data.list,x=>x.id),[1,2]);assert.equal(p.data.hasMore,false);console.log('admin booking server search and appended pages passed')
})().catch(e=>{console.error(e);process.exitCode=1})
