const test = require('node:test')
const assert = require('node:assert/strict')
const rules = require('../../miniapp/cloudfunctions/reservationApi/room-rules')
test('inherits defaults while allowing independent overrides', () => {
 const result=rules.resolve({rule_overrides:{advanceDays:1}}, {advanceDays:7,checkinBeforeMinutes:20})
 assert.equal(result.advanceDays,1);assert.equal(result.checkinBeforeMinutes,20);assert.equal(result.invitationMinutes,30)
})
test('study defaults personal automatic while explicit settings survive',()=>{
 const result=rules.resolve({type:'study_room',booking_mode:'group',require_approval:true,require_counselor:true})
 assert.equal(result.bookingMode,'group');assert.equal(result.requireApproval,true);assert.equal(result.requireCounselor,true)
 const defaults=rules.resolve({type:'study_room'});assert.equal(defaults.bookingMode,'personal');assert.equal(defaults.requireApproval,false)
})
test('explicit false survives legacy audit true',()=>assert.equal(rules.resolve({require_approval:false,need_audit:true}).requireApproval,false))
test('effective reads current global configuration',async()=>assert.equal((await rules.effective({get:async()=>({value:{advanceDays:9}})},{})).advanceDays,9))
const handle=require('../../miniapp/cloudfunctions/reservationApi/management')
function fixture(room){return {store:{get:async()=>({value:{advanceDays:6}}),list:async name=>name==='rooms'?[room]:name==='buildings'?[{id:1,name:'敬一楼'}]:[]},fail:(message)=>{throw Error(message)}}}
test('resident preserves long term state and actual state separately',async()=>{
 const now=new Date(Date.now()+8*3600000),stamp=d=>d.toISOString().slice(0,16).replace('T',' ')
 const room={id:1,name:'测试',type:'media_room',building_id:1,floor:2,status:'open',status_schedules:[{status:'maintenance',startAt:stamp(new Date(+now-60000)),endAt:stamp(new Date(+now+60000))}]}
 const result=await handle({path:'/room/1',method:'GET'},fixture(room))
 assert.equal(result.status,'open');assert.equal(result.actualStatus,'maintenance');assert.equal(result.location,'敬一楼 2楼');assert.equal(result.effectiveRules.advanceDays,6)
})
test('closed long term room cannot reopen through a timed window',async()=>{
 const room={id:1,name:'测试',type:'media_room',status:'closed',capacity:2,open_start_time:'08:00',open_end_time:'09:00',status_schedules:[{status:'open',startAt:'2026-12-03 08:00',endAt:'2026-12-03 09:00'}]}
 const result=await handle({path:'/room/1/timeline',method:'GET',query:{date:'2026-12-03'}},fixture(room))
 assert.ok(result.timeline.every(slot=>slot.status==='unavailable'))
})
const clientPolicy=require('../../miniapp/utils/room-booking-policy')
test('room personal/group configuration controls resident entry',()=>{
 assert.equal(clientPolicy.presentRoom({type:'media_room',status:'open',booking_mode:'personal'}).canGroupReserve,false)
 assert.equal(clientPolicy.presentRoom({type:'media_room',status:'open',booking_mode:'group'}).canPersonalReserve,false)
 assert.equal(clientPolicy.presentRoom({type:'media_room',status:'open',booking_mode:'both'}).canPersonalReserve,true)
})
test('long term closed room stays blocked even with scheduled openings',()=>assert.match(clientPolicy.blockReason({type:'media_room',status:'closed',baseStatus:'closed',statusSchedules:[{status:'open',endAt:'2099-12-31 23:59'}]},'personal'),/未开放/))
const bookingTime=require('../../miniapp/utils/booking-time')
const util=require('../../miniapp/utils/util')
test('booking lead and checkin follow room override including zero',()=>{
 const now=new Date('2090-01-01T10:00:00+08:00')
 assert.equal(bookingTime.earliest(now,{checkinBeforeMinutes:40}),'10:40')
 assert.equal(bookingTime.earliest(now,{checkinBeforeMinutes:0}),'10:00')
 const reservation={status:'approved',date:'2090-01-01',startTime:'10:30',effectiveRules:{checkinBeforeMinutes:40,checkinAfterMinutes:5}}
 assert.equal(util.canCheckIn(reservation,now),true)
 assert.equal(util.canCheckIn(reservation,new Date('2090-01-01T10:36:00+08:00')),false)
})
test('pending invitations hold timeline capacity until released',async()=>{
 const room={id:1,name:'测试',type:'media_room',status:'open',capacity:2,open_start_time:'08:00',open_end_time:'09:00'}
 const s=fixture(room),list=s.store.list;s.store.list=async name=>name==='reservations'?[{id:7,status:'invitation_pending',start_time:'08:00',end_time:'08:30',participants:2}]:list(name)
 const result=await handle({path:'/room/1/timeline',method:'GET',query:{date:'2090-01-01'}},s)
 assert.equal(result.timeline[0].availableCount,0);assert.equal(result.timeline[1].availableCount,2)
})
