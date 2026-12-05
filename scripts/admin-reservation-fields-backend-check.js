const {assert,memory,services}=require('./cloud-operations-fixture')
const handle=require('../miniapp/cloudfunctions/reservationApi/reservations').handle
;(async()=>{
 const store=memory({users:[{id:1,real_name:'申请人',student_no:'990001',credit_score:0,status:'active',building_id:88}],rooms:[{id:2,name:'C110',building_id:10,floor:1,type:'study_room'}],buildings:[{id:10,name:'实际预约楼栋'},{id:88,name:'宿生所属楼栋'}],reservations:[{id:3,user_id:1,room_id:2,building_id:10,date:'2026-12-03',start_time:'10:00',end_time:'11:00',status:'pending'}]})
 const s=services(store),call=user=>handle({method:'GET',path:'/reservation/3',user,query:{}},s)
 const admin=await call({id:9,role:'super_admin'});assert.equal(admin.credit_score,0);assert.equal(admin.user_status,'active');assert.equal(admin.building_name,'实际预约楼栋');assert.equal(admin.room_building_id,10)
 const student=await call({id:1,role:'student'});assert.equal(student.building_name,'实际预约楼栋');assert.equal(student.credit_score,undefined);assert.equal(student.user_status,undefined)
 await assert.rejects(call({id:7,role:'admin',building_id:88}),e=>e.status===403)
 await store.put('users',{id:1,student_no:'990001',status:'disabled'})
 const missing=await call({id:9,role:'super_admin'});assert.equal(missing.credit_score,null);assert.equal(missing.user_status,'disabled')
 console.log('reservation admin fields: zero credit, actual status, real room building and scoped access passed')
})().catch(e=>{console.error(e);process.exitCode=1})
