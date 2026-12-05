const {assert,memory,services}=require('./cloud-operations-fixture')
const management=require('../miniapp/cloudfunctions/reservationApi/management'),api=require('../miniapp/cloudfunctions/reservationApi/reservations'),schedule=require('../miniapp/cloudfunctions/reservationApi/room-schedule')
async function run(){
 const store=memory({buildings:[{id:1,name:'敬一楼'}],users:[{id:1,role:'student',status:'active',credit_score:100}]});const s=services(store);s.requireSuper=s.requireAdmin
 const admin={id:9,role:'super_admin'},seat={seatNumber:'A1',rowNum:1,colNum:1,hasPower:true}
 const create=body=>management({method:'POST',path:'/admin/rooms',user:admin,body:{name:'新房',type:'study_room',buildingId:1,capacity:2,...body}},s)
 await assert.rejects(create({initialSeats:[seat,seat]}),e=>e.status===400);assert.equal((await store.list('rooms')).length,0);assert.equal((await store.list('seats')).length,0)
 await assert.rejects(create({capacity:1,initialSeats:[seat,{...seat,seatNumber:'A2',colNum:2}]}),e=>e.status===400);assert.equal((await store.list('rooms')).length,0)
 const room=await create({facilities:['电源','空调'],initialSeats:[seat]});assert.deepEqual(room.facilities,['电源','空调']);assert.equal((await store.list('seats'))[0].room_id,room.id)
 for(const type of ['media_room','other']){const roomWithSeats=await create({type,initialSeats:[seat]});assert.equal((await store.list('seats',{room_id:roomWithSeats.id})).length,1);assert.equal(roomWithSeats.type,type);const view=await management({method:'GET',path:'/room/'+roomWithSeats.id+'/timeline',query:{date:'2026-12-10'}},s);assert.equal(view.hasSeats,false);assert.equal(view.bookingPolicy.mode,'exclusive')}
 assert.equal((await create({type:'shared_space'})).type,'seminar_room');assert.equal((await create({type:'other'})).type,'other')
 const date=new Date(Date.now()+8*3600000+86400000).toISOString().slice(0,10),day=schedule.dayNumber(date)
 const weekly={status:'maintenance',repeat:'weekly',weekdays:[day],startAt:date+' 10:00',endAt:date+' 12:00'}
 const put=body=>management({method:'PUT',path:'/admin/rooms/'+room.id,user:admin,body},s)
 await put({rule_overrides:{openWeekdays:[day]},status_schedules:[weekly,{...weekly,weekdays:[(day+1)%7]}]})
 let timeline=await management({method:'GET',path:'/room/'+room.id+'/timeline',query:{date}},s);assert.equal(timeline.timeline.find(x=>x.time==='10:00').status,'unavailable');assert.equal(timeline.timeline.find(x=>x.time==='12:00').status,'available')
 const book=time=>api.handle({method:'POST',path:'/reservation',user:{id:1,role:'student'},body:{roomId:room.id,seatId:(0),date,startTime:time,endTime:'11:00'}},s)
 const seatId=(await store.list('seats',{room_id:room.id}))[0].id
 await assert.rejects(api.handle({method:'POST',path:'/reservation',user:{id:1,role:'student'},body:{roomId:room.id,seatId,date,startTime:'10:00',endTime:'11:00'}},s),e=>e.status===400)
 await assert.rejects(put({status_schedules:[weekly,{...weekly,startAt:date+' 11:00'}]}),e=>e.status===400)
 await put({status_schedules:[],rule_overrides:{openWeekdays:[(day+1)%7]}})
 timeline=await management({method:'GET',path:'/room/'+room.id+'/timeline',query:{date}},s);assert(timeline.timeline.every(x=>x.status==='unavailable'))
 await assert.rejects(api.handle({method:'POST',path:'/reservation',user:{id:1,role:'student'},body:{roomId:room.id,seatId,date,startTime:'10:00',endTime:'11:00'}},s),e=>e.status===400)
 await store.put('reservations',{id:800,room_id:room.id,user_id:1,date,start_time:'10:00',end_time:'11:00',status:'approved'})
 await put({status_schedules:[{...weekly,weekdays:[(day+1)%7]}]});assert.equal((await store.get('reservations',800)).status,'approved')
 await put({status_schedules:[weekly]});assert.equal((await store.get('reservations',800)).status,'cancelled');assert((await store.list('notifications')).at(-1).content.includes(date+' 10:00'))
 // An injected seat-write failure must leave no newly created room or seats.
 const committed={buildings:[{id:1}],rooms:[],seats:[]};let state=structuredClone(committed)
 const atomic={get:async(n,id)=>(state[n]||[]).find(x=>String(x.id)===String(id)),list:async(n)=>structuredClone(state[n]||[]),transaction:async callback=>{
   const draft=memory(state),insert=draft.insert;draft.insert=async(n,row)=>{if(n==='seats')throw Error('seat-write-failed');return insert(n,row)}
   const result=await callback(draft);for(const name of Object.keys(committed))state[name]=await draft.list(name);return result
 }}
 const atomicS=services(atomic);atomicS.requireSuper=atomicS.requireAdmin
 await assert.rejects(management({method:'POST',path:'/admin/rooms',user:admin,body:{name:'回滚',type:'study_room',buildingId:1,capacity:2,initialSeats:[seat]}},atomicS),/seat-write-failed/)
 assert.equal((await atomic.list('rooms')).length,0);assert.equal((await atomic.list('seats')).length,0)
 console.log('room creation, initial seats atomic validation, aliases, facilities, weekly schedule and booking/maintenance parity passed')
}run().catch(e=>{console.error(e);process.exitCode=1})
