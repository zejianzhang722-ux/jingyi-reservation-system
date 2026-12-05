const {assert,memory,services}=require('../scripts/cloud-operations-fixture')
;(async()=>{
const store=memory({rooms:[{id:1,name:'测试',building_id:1,type:'seminar_room'}],users:[{id:2,name:'测试用户'}],reservations:Array.from({length:121},(_,i)=>({id:i+1,user_id:2,room_id:1,building_id:1,status:'pending',date:i===120?'2099-01-01':'2099-12-01',start_time:'08:00',end_time:'09:00',created_at:String(i)}))})
const s=services(store);s.paginate=(rows,q)=>({list:rows.slice(0,Number(q.pageSize)),total:rows.length})
const result=await require('../miniapp/cloudfunctions/reservationApi/reservations').handle({method:'GET',path:'/audit/pending',query:{sort:'start_asc',pageSize:10},user:{id:1,role:'super_admin'}},s)
assert.equal(result.list.length,10);assert.equal(result.list[0].id,121);assert.equal(result.total,121)
console.log('urgent pending sorted before pagination passed')
})().catch(e=>{console.error(e);process.exitCode=1})
