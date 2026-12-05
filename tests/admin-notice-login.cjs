const fs=require('fs'),vm=require('vm'),assert=require('node:assert/strict'),notice=require('../miniapp/utils/admin-notice')
let definition,person={id:9,role:'student'},posted=[],navigated=[],loginResult,fail=false
const storage={};global.wx={setStorageSync:(k,v)=>storage[k]=v,getStorageSync:k=>storage[k],removeStorageSync:k=>delete storage[k]}
const intent=notice.remember({kind:'poster',id:123,recipient:42})
const auth={getUserInfo:()=>person,isLoggedIn:()=>true,isAdmin:()=>person.role!=='student',setAuthData:data=>person=data.userInfo,getAdminHome:()=>'/pages/admin-home/admin-home'}
vm.runInNewContext(fs.readFileSync('miniapp/pages/login/login.js','utf8'),{Page:p=>definition=p,getApp:()=>({}),require:id=>id.endsWith('/auth')?auth:id.endsWith('/admin-notice')?notice:id.endsWith('/request')?{getBaseUrl:()=>'',post:(...args)=>{posted.push(args);return fail?Promise.reject(new Error('密码错误')):Promise.resolve(loginResult)}}:id.endsWith('/app-info')?{name:'测试',applyPage(){}}:id.endsWith('/openid')?{bind(){}}:{},wx:{showToast(){},reLaunch:o=>navigated.push(o.url),redirectTo:o=>navigated.push(o.url),switchTab:o=>navigated.push(o.url)},setTimeout:fn=>fn()})
const page=Object.assign({},definition,{data:structuredClone(definition.data),setData(v){Object.assign(this.data,v)}})
;(async()=>{
 page.onLoad({notice:intent.key});assert.equal(page.data.loginMode,'admin');assert(page.data.noticeLabel.includes('海报'))
 page.data.username='admin';page.data.password='password';fail=true;await page.doAdminLogin();assert.equal(person.role,'student');assert.equal(notice.read(intent.key).id,'123');assert.equal(navigated.length,0)
 fail=false;loginResult={token:'test',userInfo:{id:43,role:'super_admin'}};await page.doAdminLogin();assert.equal(person.role,'student');assert.equal(navigated.length,0)
 loginResult={token:'test',userInfo:{id:42,role:'super_admin'}};await page.doAdminLogin();assert.equal(person.id,42);assert.equal(navigated[0],notice.gatewayUrl(intent))
 page.onCancelNotice();assert.equal(notice.read(intent.key),null)
 person={id:9,role:'student'};const next=notice.remember({kind:'reservation',id:456,recipient:42});page.onLoad({notice:next.key});page.data.username='admin';page.data.password='password';const inFlight=page.doAdminLogin();page.onCancelNotice();await inFlight;assert.equal(person.role,'student')
 console.log('admin notice login failure, wrong account, verified return and cancellation passed')
})().catch(e=>{console.error(e);process.exitCode=1})
