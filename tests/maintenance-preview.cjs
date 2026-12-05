const {assert,memory,services}=require('../scripts/cloud-operations-fixture')
const management=require('../miniapp/cloudfunctions/reservationApi/management')
;(async()=>{
 const room={id:1,name:'研讨室',type:'seminar_room',building_id:1,floor:1,capacity:6,status:'open',open_start_time:'08:00',open_end_time:'22:00'}
 const store=memory({rooms:[room],buildings:[{id:1,name:'C座'}],users:[{id:2,name:'测试用户'}],reservations:[{id:9,user_id:2,room_id:1,date:'2099-12-03',start_time:'14:00',end_time:'15:00',status:'approved',version:1}]})
 const s=services(store);s.requireSuper=r=>{if(r.user.role!=='super_admin')s.fail('forbidden',403)}
 const req={user:{id:1,role:'super_admin'},path:'/admin/rooms/1/status-preview',method:'POST',query:{},body:{statusSchedules:[{status:'maintenance',startAt:'2099-12-03 14:00',endAt:'2099-12-03 16:00'}]}}
 const preview=await management.handle(req,s)
 assert.equal(preview.total,1);assert.equal(preview.list[0].id,9);assert.match(preview.list[0].reason,/已自动取消您的预约/)
 assert.equal((await store.get('reservations',9)).status,'approved');assert.equal((await store.list('notifications')).length,0)
 await store.put('reservations',{...(await store.get('reservations',9)),version:2})
 await assert.rejects(()=>management.handle({...req,path:'/admin/rooms/1',method:'PUT',body:{...req.body,previewToken:preview.previewToken}},s),/变化/)
 const fresh=await management.handle(req,s)
 await management.handle({...req,path:'/admin/rooms/1',method:'PUT',body:{...req.body,previewToken:fresh.previewToken}},s)
 assert.equal((await store.get('reservations',9)).status,'cancelled');assert.equal((await store.list('notifications')).length,1)
 await assert.rejects(()=>management.handle({...req,user:{id:1,role:'admin'}},s),/forbidden/)
 console.log('maintenance preview read-only, stale confirmation, cancellation and permissions passed')
})().catch(e=>{console.error(e);process.exitCode=1})
