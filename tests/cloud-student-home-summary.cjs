const assert=require('node:assert/strict')
let handle;try{handle=require('../miniapp/cloudfunctions/reservationApi/home-summary').handle}catch(_){}
assert.equal(typeof handle,'function','需有按宿生身份查询的首页接口')
;(async()=>{
const now=Date.parse('2026-12-04T09:00:00+08:00'), rows=Array.from({length:120},(_,i)=>({id:String(i),user_id:1,status:'approved',date:'2026-12-05',start_time:'10:00',end_time:'11:00',room_id:'a'}))
rows.push({id:'next',user_id:1,status:'approved',date:'2026-12-04',start_time:'10:00',end_time:'11:00',room_id:'a'},{id:'other',user_id:2,status:'approved',date:'2026-12-04',start_time:'09:05',end_time:'11:00',room_id:'a'})
const tables={reservations:rows,reservation_group_members:[{group_id:'g',user_id:1,status:'invited'}],reservation_groups:[{id:'g',status:'inviting',reservation_id:'other'}]}
const store={list:async(n,w={})=>(tables[n]||[]).filter(r=>Object.entries(w).every(([k,v])=>String(r[k])===String(v))),get:async(n,id)=>n==='rooms'?{id:'a',name:'房间',type:'study_room'}:(tables[n]||[]).find(r=>r.id===id)}
const s={store,requireUser:r=>{if(!r.user)throw Error('login');return r.user},fail:m=>{throw Error(m)}}
let result=await handle({user:{id:1,role:'student'}},s,now)
assert.equal(result.nextReservation.id,'next');assert.ok(result.nextReservation.effectiveRules);assert.equal(result.groups.length,1)
assert.notEqual(result.nextReservation.id,'other','邀请未确认不能显示他人的签到入口')
tables.reservation_group_members[0].status='confirmed'
result=await handle({user:{id:1,role:'student'}},s,now)
assert.equal(result.nextReservation.id,'other','已确认组团成员能看到组团预约')
rows.push({id:'maintenance',user_id:1,status:'cancelled',cancelled_by:'maintenance',cancel_reason:'设备维护',date:'2026-12-04',start_time:'10:00',end_time:'11:00',room_id:'a'})
result=await handle({user:{id:1,role:'student'}},s,now)
assert.equal(result.maintenanceCancellation.cancel_reason,'设备维护')
await assert.rejects(handle({},s,now),/login/)
await assert.rejects(handle({user:{id:1,role:'admin'}},s,now),/宿生/)
console.log('cloud student home summary selection and access passed')
})().catch(e=>{console.error(e);process.exitCode=1})
