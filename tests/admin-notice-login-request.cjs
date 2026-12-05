const assert=require('node:assert/strict'),storage={reservationTransport:'http',token:'student-token',refreshToken:'student-refresh',userInfo:{id:9,role:'student'}}
let calls=0,redirected=false
global.wx={getStorageSync:k=>storage[k],setStorageSync:(k,v)=>storage[k]=v,removeStorageSync:k=>delete storage[k],getSystemInfoSync:()=>({platform:'devtools'}),redirectTo:()=>redirected=true,showToast(){},request:o=>{calls++;o.success({statusCode:401,data:{code:401,message:'账号或密码错误'}})}}
global.getApp=()=>({globalData:{}})
const request=require('../miniapp/utils/request')
;(async()=>{await assert.rejects(request.post('/auth/login/admin-miniapp',{username:'wrong',password:'wrong'},{silent:true}),e=>e.message==='账号或密码错误');assert.equal(calls,1);assert.equal(storage.token,'student-token');assert.equal(storage.userInfo.role,'student');assert.equal(redirected,false);console.log('incorrect admin password preserves student session without refresh or redirect')})().catch(e=>{console.error(e);process.exitCode=1})
