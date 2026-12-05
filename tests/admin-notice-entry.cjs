const fs=require('fs'),vm=require('vm'),assert=require('node:assert/strict')
const storage={},moves=[],prompts=[];let person={id:9,role:'student'},definition,requests=[]
global.wx={getStorageSync:k=>storage[k],setStorageSync:(k,v)=>storage[k]=v,removeStorageSync:k=>delete storage[k]}
const notice=require('../miniapp/utils/admin-notice'),auth={isLoggedIn:()=>!!person,isAdmin:()=>person&&person.role!=='student',getUserInfo:()=>person,getAdminHome:()=>'/pages/admin-home/admin-home'}
vm.runInNewContext(fs.readFileSync('miniapp/pages/admin-notification/admin-notification.js','utf8'),{Page:p=>definition=p,require:id=>id.endsWith('/admin-notice')?notice:id.endsWith('/auth')?auth:{get:(url)=>{requests.push(url);return Promise.resolve({reservationId:888})}},wx:{showModal:o=>prompts.push(o),reLaunch:o=>moves.push(o.url),switchTab:o=>moves.push(o.url)}})
const page=()=>Object.assign({},definition,{data:structuredClone(definition.data),setData(v){Object.assign(this.data,v)}}),tick=()=>new Promise(r=>setImmediate(r))
;(async()=>{
 let p=page();p.onLoad({kind:'poster',id:'123',recipient:'42'});assert.equal(prompts.length,1);assert.equal(requests.length,0);prompts.pop().success({confirm:false});assert.equal(person.role,'student');assert.equal(moves.pop(),'/pages/index/index')
 p=page();p.onLoad({kind:'poster',id:'123',recipient:'42'});const key=p.intent.key;prompts.pop().success({confirm:true});assert.equal(moves.pop(),notice.loginUrl(p.intent));assert(notice.read(key))
 person={id:42,role:'super_admin'};p=page();p.onLoad({notice:key});await tick();assert.equal(moves.pop(),'/pages/admin-poster/admin-poster?posterId=123&notice='+key)
 p=page();p.onLoad({kind:'group',id:'456',recipient:'42'});await tick();assert.equal(requests.pop(),'/groups/456');assert(moves.pop().includes('/admin-reservation-detail/admin-reservation-detail?id=888'))
 p=page();p.onLoad({kind:'evil',id:'123'});assert(p.data.error.includes('失效'));assert.equal(moves.length,0)
 console.log('notice entry confirms switch, preserves student cancellation and opens exact poster/group target')
})().catch(e=>{console.error(e);process.exitCode=1})
