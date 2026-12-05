const {assert,memory,services}=require('./cloud-operations-fixture')
const checkin=require('../miniapp/cloudfunctions/reservationApi/checkin'),{run}=require('../miniapp/cloudfunctions/reservationApi/scheduler')
;(async()=>{
 const start=Date.parse('2026-12-03T10:00:00+08:00'),oldNow=Date.now
 const row={id:1,user_id:1,room_id:1,date:'2026-12-03',start_time:'10:00',end_time:'10:10',status:'checked_in'}
 const store=memory({rooms:[{id:1}],reservations:[row],checkins:[{id:'reservation-1',reservation_id:1,checkin_time:new Date(start).toISOString()}],users:[{id:1,credit_score:80}]});const s=services(store)
 try{
 Date.now=()=>start+10*60000
 assert.throws(()=>checkin.assertWindow(row,s),/签到|结束/)
 Date.now=()=>start+15*60000
 checkin.assertWindow({...row,end_time:'11:00'},s)
 Date.now=()=>start+5*60000
 await assert.rejects(checkin.handle({method:'POST',path:'/checkin/checkout',user:{id:1,role:'student'},body:{reservationId:1}},s),e=>e.status===409)
 Date.now=()=>start+10*60000
 await checkin.handle({method:'POST',path:'/checkin/checkout',user:{id:1,role:'student'},body:{reservationId:1}},s)
 await checkin.handle({method:'POST',path:'/checkin/checkout',user:{id:1,role:'student'},body:{reservationId:1}},s)
 await store.put('reservations',{...row,id:2,status:'approved'});s.promoteWaitlist=async()=>{}
 await run(s,new Date(Date.now()));assert.equal((await store.get('reservations',2)).status,'noshow')
 assert.equal((await store.get('reservations',1)).completion_reward_processed,true)
 let transactions=0;const tx=store.transaction;store.transaction=fn=>{transactions++;return tx(fn)}
 await run(s,new Date(Date.now()));assert.equal(transactions,0)
 await store.put('reservations',{...row,id:3,status:'approved',audited_at:'2026-12-03T10:11:00+08:00'})
 Date.now=()=>start+20*60000
 const creditBefore=(await store.get('users',1)).credit_score,logCount=(await store.list('credits_log')).length
 await assert.rejects(checkin.handle({method:'POST',path:'/checkin/patrol',user:{id:9,role:'super_admin'},body:{reservationId:3,status:'absent'}},s),e=>e.status===409)
 assert.equal((await store.get('users',1)).credit_score,creditBefore)
 assert.equal((await store.list('credits_log')).length,logCount)
 assert.equal((await store.get('reservations',3)).status,'approved')
 }finally{Date.now=oldNow}
 console.log('checkin-policy-boundaries-check passed')
})().catch(e=>{console.error(e);process.exitCode=1})