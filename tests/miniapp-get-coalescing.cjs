const assert=require('node:assert/strict')
const storage={reservationTransport:'http',token:'a'},pending=[]
global.wx={getStorageSync:k=>storage[k],getSystemInfoSync:()=>({platform:'devtools'}),request:o=>pending.push(o),showToast(){}}
const request=require('../miniapp/utils/request')
const ok=(i,value)=>pending[i].success({statusCode:200,data:{code:200,data:value}})
;(async()=>{
 const a=request.get('/room',{a:1,b:2}),b=request.get('/room',{b:2,a:1});assert.equal(pending.length,1,'identical pending GETs must share one request');ok(0,[]);await Promise.all([a,b])
 const c=request.get('/room',{a:1,b:2});assert.equal(pending.length,2,'completed data must not be cached');ok(1,[]);await c
 const d=request.get('/room');storage.token='b';const e=request.get('/room');assert.equal(pending.length,4,'accounts must be isolated');ok(2,[]);ok(3,[]);await Promise.all([d,e])
 const f=request.get('/room'),g=request.post('/reservation',{}),h=request.get('/room');assert.equal(pending.length,7,'writes invalidate in-flight sharing');ok(4,[]);ok(5,{});ok(6,[]);await Promise.all([f,g,h])
 const i=request.get('/room');pending[7].fail({});await assert.rejects(i);const j=request.get('/room');assert.equal(pending.length,9,'failure must allow retry');ok(8,[]);await j
 console.log('GET sharing: pending only, account isolation, write invalidation and retry passed')
})().catch(e=>{console.error(e);process.exitCode=1})
