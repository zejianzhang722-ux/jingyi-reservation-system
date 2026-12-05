const assert=require('node:assert/strict')
let handle;try{handle=require('../miniapp/cloudfunctions/reservationApi/room-import-preview').handle}catch(_){}
assert.equal(typeof handle,'function','需要只读导入预检')
;(async()=>{
let writes=0
const store={list:async name=>name==='buildings'?[{id:1,name:'一栋'}]:[{name:'已有',building_id:1}],put:()=>{writes++},insert:()=>{writes++},transaction:()=>{writes++}}
const fail=(m,status)=>{throw Object.assign(Error(m),{status})},s={store,fail,requireSuper:r=>{if(r.user?.role!=='super_admin')fail('无权限',403)}}
const valid={type:'study_room',buildingId:1,floor:1,capacity:10,openStartTime:'08:00',openEndTime:'22:00'}
const result=await handle({user:{role:'super_admin'},body:{rows:[{...valid,name:'新房间',rowNumber:2},{...valid,name:'坏行',capacity:0,rowNumber:3},{...valid,name:'已有',rowNumber:4},{...valid,name:'新房间',rowNumber:5},{...valid,name:'坏楼栋',buildingId:999,rowNumber:6}]}},s)
assert.deepEqual(result.results.map(r=>r.status),['valid','failed','failed','failed','failed'])
assert.match(result.results[1].reason,/容量/);assert.match(result.results[2].reason,/同名/);assert.match(result.results[3].reason,/重复/)
assert.equal(writes,0)
await assert.rejects(handle({user:{role:'admin'},body:{rows:[valid]}},s),/权限/)
assert.equal(writes,0)
console.log('room import preview: bad rows, existing/within-file duplicates, permissions and zero writes passed')
})().catch(e=>{console.error(e);process.exitCode=1})
