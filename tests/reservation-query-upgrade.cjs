const {assert,memory,services}=require('../scripts/cloud-operations-fixture')
;(async()=>{
 const store=memory({rooms:[{id:1,name:'C110自习室',type:'study_room',building_id:1},{id:2,name:'D519研讨室',type:'seminar_room',building_id:2}],users:[{id:2,name:'小林'}],reservations:[{id:1,user_id:2,room_id:1,building_id:1,status:'pending',date:'2099-01-01',start_time:'08:00',end_time:'09:00'},{id:2,user_id:2,room_id:1,building_id:1,status:'approved',date:'2099-01-01',start_time:'10:00',end_time:'11:00'}]})
 const s=services(store),handle=require('../miniapp/cloudfunctions/reservationApi/reservations').handle
 const req={user:{id:1,role:'super_admin'},method:'GET',path:'/reservation',query:{actionable:1}}
 assert.deepEqual((await handle(req,s)).list.map(r=>r.id),[1])
 assert.equal((await handle({...req,query:{keyword:'C110'}},s)).total,2)
 assert.equal((await handle({...req,query:{keyword:'D519'}},s)).total,0)
 await assert.rejects(()=>handle({...req,user:{id:2,role:'student'}},s),/forbidden/)
 console.log('actionable queue and room keyword filtering before pagination passed')
})().catch(e=>{console.error(e);process.exitCode=1})
