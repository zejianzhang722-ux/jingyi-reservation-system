const assert=require('node:assert/strict')
const {createStore}=require('../miniapp/cloudfunctions/reservationApi/store')
const rows=[{_id:'1',id:1,role:'super_admin',_openid:'client-attacker'},{_id:'2',id:2,role:'student'}]
const query={where(){return this},skip(){return this},limit(){return this},orderBy(){return this},async get(){return {data:rows}},doc(id){return {async get(){return {data:rows.find(x=>x._id===id)}}}}}
const store=createStore({collection(){return query}})
;(async()=>{
 assert.equal(await store.get('admins',1),null)
 assert.deepEqual((await store.list('admins')).map(x=>x.id),[2])
 assert.deepEqual((await store.page('admins')).rows.map(x=>x.id),[2])
 console.log('cloud-store-trust-check passed')
})().catch(e=>{console.error(e);process.exitCode=1})
