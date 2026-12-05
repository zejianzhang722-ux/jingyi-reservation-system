const {assert,memory,services}=require('./cloud-operations-fixture')
const api=require('../miniapp/cloudfunctions/reservationApi/reservations'),{run}=require('../miniapp/cloudfunctions/reservationApi/scheduler')
;(async()=>{const old=Date.now,start=Date.parse('2026-12-03T10:00:00+08:00');try{
 for(const status of ['pending','counselor_pending']){
 const store=memory({rooms:[{id:1}],users:[{id:1,credit_score:100}],reservations:[{id:1,user_id:1,room_id:1,date:'2026-12-03',start_time:'10:00',end_time:'11:00',status,group_id:1}],reservation_groups:[{id:1,reservation_id:1,status:'open'}],reservation_group_members:[{id:1,group_id:1,user_id:1,status:'confirmed'},{id:2,group_id:1,user_id:2,status:'confirmed'}]});const s=services(store);let promotions=0;s.promoteWaitlist=async()=>{promotions++}
 Date.now=()=>start+16*60000
 for(const [path,body] of [['/audit/1/approve',{}],['/audit/batch',{ids:[1],action:'approve'}],['/groups/1/approve',{}]])await assert.rejects(api.handle({method:path.includes('groups')?'PUT':'POST',path,user:{id:9,role:'super_admin'},body},s),e=>e.status===409)
 await Promise.all([run(s,new Date(Date.now())),run(s,new Date(Date.now()))])
 const row=await store.get('reservations',1);assert.equal(row.status,'cancelled');assert.equal(row.cancel_reason,'审核超时');assert.equal((await store.get('users',1)).credit_score,100);assert.equal((await store.list('credits_log')).length,0);assert.equal((await store.list('notifications')).length,2);assert.equal((await store.list('notifications',{user_id:1})).length,1);assert.equal((await store.list('notifications',{user_id:2})).length,1);
 for(const id of [1,2]){
  const displayed=await require('../miniapp/cloudfunctions/reservationApi/management')({method:'GET',path:'/notification',user:{id,role:'student'},query:{}},s)
  assert.equal(displayed.list.length,1);assert.equal(displayed.list[0].data.reason,'审核超时')
 }
 assert.equal(promotions,1);assert.equal((await store.get('reservation_groups',1)).status,'cancelled')
 }
 const base={id:10,user_id:1,room_id:1,date:'2026-12-03',start_time:'10:00',end_time:'11:00',status:'approved'}
 const store=memory({rooms:[{id:1}],users:[{id:1,credit_score:100}],reservations:[{...base,audited_at:'2026-12-03T10:16:00+08:00'},{...base,id:11,audited_at:'2026-12-03T10:15:00+08:00'},{...base,id:12,status:'pending',end_time:'10:10'}]});const s=services(store);s.promoteWaitlist=async()=>{}
 Date.now=()=>start+16*60000
 await run(s,new Date(Date.now()))
 assert.equal((await store.get('reservations',10)).cancel_reason,'审核超时')
 assert.equal((await store.get('reservations',11)).status,'noshow') // Approved on time; ordinary no-show policy remains.
 assert.equal((await store.get('reservations',12)).status,'cancelled')
 assert.equal((await store.list('credits_log')).length,1)
 const boundary=memory({rooms:[{id:1}],users:[{id:1,credit_score:100}],reservations:[{...base,status:'pending'}]});const bs=services(boundary);bs.promoteWaitlist=async()=>{}
 Date.now=()=>start+15*60000;await run(bs,new Date(Date.now()));assert.equal((await boundary.get('reservations',10)).status,'pending')
 Date.now=()=>start+15*60000+1
 const race=await Promise.allSettled([run(bs,new Date(Date.now())),api.handle({method:'POST',path:'/audit/10/approve',user:{id:9,role:'super_admin'},body:{}},bs)])
 assert.equal(race[0].status,'fulfilled');assert.equal(race[1].status,'rejected');assert.equal((await boundary.get('reservations',10)).status,'cancelled');assert.equal((await boundary.get('users',1)).credit_score,100)
 console.log('approval-expiry-check passed')
 }finally{Date.now=old}})().catch(e=>{console.error(e);process.exitCode=1})