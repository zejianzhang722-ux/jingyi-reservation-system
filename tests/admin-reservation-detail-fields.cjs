const assert=require('node:assert/strict'),{toCard}=require('../miniapp/utils/admin-approval-presenter')
const zero=toCard({credit_score:0,user_status:'active',building_name:'东楼',building_id:99})
assert.equal(zero.creditScoreText,'0');assert.equal(zero.userStatusLabel,'正常');assert.equal(zero.buildingLabel,'东楼')
assert.equal(toCard({creditScore:85,userStatus:'disabled',room_building_id:2,building_id:1}).buildingLabel,'C座')
assert.equal(toCard({creditScore:85,userStatus:'disabled'}).creditScoreText,'85')
assert.equal(toCard({userStatus:'disabled'}).userStatusLabel,'停用')
for(const value of [undefined,null,'',false,'wrong'])assert.equal(toCard({credit_score:value}).creditScoreText,'暂未获取')
assert.equal(toCard({}).buildingLabel,'楼栋信息暂缺');assert.equal(toCard({building_id:999}).buildingLabel,'楼栋信息暂缺')
assert.equal(toCard({}).userStatusLabel,'暂未获取');assert.equal(toCard({user_status:'new-unknown'}).userStatusLabel,'状态未知')
console.log('admin applicant zero/missing credit, account status, actual building passed')
const fs=require('node:fs'),vm=require('node:vm')
let definition,answer={id:7,status:'pending',credit_score:0,user_status:'active',building_name:'B座',room_building_id:1},fail=false
vm.runInNewContext(fs.readFileSync('miniapp/pages/admin-reservation-detail/admin-reservation-detail.js','utf8'),{
 Page:v=>definition=v,wx:{},Number,Promise,
 require:p=>p.endsWith('admin-approval-presenter')?{toCard}:p.endsWith('request')?{get:async()=>{if(fail)throw Error('详情暂不可用');return answer}}:p.endsWith('auth')?{getUserRole:()=> 'admin',isLoggedIn:()=>true,isAdmin:()=>true}:p.endsWith('admin-policy')?{can:()=>true}:p.endsWith('time-format')?{datetime:()=>''}:{}
})
;(async()=>{
 const page={...definition,_reservationId:7,data:{...definition.data},setData(v){Object.assign(this.data,v)}}
 await page.loadDetail();assert.equal(page.data.reservation.creditScoreText,'0');assert.equal(page.data.reservation.userStatusLabel,'正常');assert.equal(page.data.reservation.buildingLabel,'B座')
 fail=true;await page.loadDetail();assert.equal(page.data.reservation,null);assert.equal(page.data.pageStatus,'error');assert.equal(page.data.errorMessage,'详情暂不可用');assert.equal(page.data.canApprove,false)
 console.log('admin detail page trusted field rendering and failure state passed')
})().catch(e=>{console.error(e);process.exitCode=1})
