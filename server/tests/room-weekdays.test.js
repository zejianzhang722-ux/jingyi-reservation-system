const test=require('node:test'),assert=require('node:assert/strict')
const schedule=require('../../miniapp/cloudfunctions/reservationApi/room-schedule')
const monday={status:'maintenance',repeat:'weekly',weekdays:[1],startAt:'2026-12-01 10:00',endAt:'2026-12-31 12:00'}
test('weekly applies only selected weekdays and daily clock within date bounds',()=>{
 assert.equal(schedule.occurrences(monday,'2026-12-07 09:00','2026-12-07 13:00').length,1)
 assert.equal(schedule.occurrences(monday,'2026-12-08 09:00','2026-12-08 13:00').length,0)
 assert.equal(schedule.occurrences(monday,'2026-12-07 12:00','2026-12-07 13:00').length,0)
})
test('weekly overlap uses actual weekday and time intersection',()=>{
 assert.equal(schedule.overlaps(monday,{...monday,weekdays:[2]}),false)
 assert.equal(schedule.overlaps(monday,{...monday,startAt:'2026-12-01 12:00',endAt:'2026-12-31 13:00'}),false)
 assert.equal(schedule.overlaps(monday,{...monday,startAt:'2026-12-01 11:00'}),true)
 assert.equal(schedule.overlaps(monday,{status:'closed',startAt:'2026-12-08 11:00',endAt:'2026-12-08 12:00'}),false)
})
test('open weekdays default all, explicit days limit every consumer',()=>{
 assert.equal(schedule.openOn({type:'study_room'},'2026-12-08'),true)
 assert.equal(schedule.openOn({rule_overrides:{openWeekdays:[1]}},'2026-12-08'),false)
})
test('analytics denominator follows opening weekdays and weekly closures',()=>{
 const analytics=require('../../miniapp/cloudfunctions/reservationApi/dashboard-analytics')
 const input={rooms:[{id:1,name:'空间',status:'open',open_start_time:'08:00',open_end_time:'09:00',rule_overrides:{openWeekdays:[1]}}],reservations:[{id:1,room_id:1,user_id:1,date:'2026-12-07',status:'approved',start_time:'08:00',end_time:'08:30'}],days:7,now:Date.parse('2026-12-08T04:00:00Z')}
 assert.deepEqual(analytics.build(input).usageRanking.rates,[50])
 input.rooms[0].status_schedules=[{status:'maintenance',repeat:'weekly',weekdays:[1],startAt:'2026-12-01 08:30',endAt:'2026-12-31 09:00'}]
 assert.deepEqual(analytics.build(input).usageRanking.rates,[100])
})
