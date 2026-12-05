const assert=require('node:assert/strict')
const {handle}=require('../miniapp/cloudfunctions/reservationApi/verification')
const tables={
  buildings:[{id:3,name:'测试楼'}],
  rooms:[{id:1,name:'使用中',building_id:3,status:'open'},{id:2,name:'空闲',building_id:3,status:'open'},{id:3,name:'其他楼',building_id:4,status:'open'}],
  users:[{id:8,real_name:'测试学生',student_no:'990000001',status:'active'}],
  reservations:[{id:7,user_id:8,room_id:1,date:'2026-11-29',start_time:'09:30',end_time:'10:30',status:'checked_in'},
    {id:9,user_id:8,room_id:'1',date:'2026-11-29',start_time:'11:00',end_time:'12:00',status:'approved'},
    {id:10,user_id:8,room_id:1,date:'2026-11-29',start_time:'10:45',end_time:'11:00',status:'cancelled'},
    {id:11,user_id:8,room_id:3,date:'2026-11-29',start_time:'09:00',end_time:'11:00',status:'checked_in'}]
}
const store={async get(n,id){return(tables[n]||[]).find(r=>String(r.id)===String(id))},async list(n,w={}){return(tables[n]||[]).filter(r=>Object.entries(w).every(([k,v])=>r[k]===v))}}
const fail=(m,status)=>{throw Object.assign(new Error(m),{status})}
const s={store,fail,requireUser:r=>r.user,paginate:list=>({list,total:list.length})}
;(async()=>{const old=Date.now;Date.now=()=>Date.parse('2026-11-29T02:00:00Z');try{
  const r=await handle({method:'GET',path:'/verification/spaces',user:{id:9,role:'dorm_manager',building_id:'3',scope_type:'building'},query:{}},s)
  assert.equal(r.list.length,2)
  const room=r.list.find(row=>row.id===1)
  assert.equal(room.state,'in_use')
  assert.equal(room.current.length,1)
  assert.equal(room.current[0].id,7)
  assert.equal(room.current[0].roomId,1)
  assert.equal(room.current[0].studentId,'99****01')
  assert.equal(room.next.id,9)
  assert.equal(room.next.startTime,'11:00')
  assert.equal(r.list.find(row=>row.id===2).current.length,0)
  assert.equal(r.list.find(row=>row.id===2).next,null)
  console.log('cloud-verification-spaces-check passed')
}finally{Date.now=old}})().catch(e=>{console.error(e);process.exitCode=1})
