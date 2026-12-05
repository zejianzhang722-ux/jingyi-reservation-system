const {assert,memory,services}=require('./cloud-operations-fixture'),content=require('../miniapp/cloudfunctions/reservationApi/content'),push=require('../miniapp/cloudfunctions/reservationApi/push')
;(async()=>{
 const store=memory({users:[{id:7,real_name:'申请人'}],admins:[{id:42,role:'super_admin',openid:'admin-only'}],posters:[{id:123,user_id:7,building_id:1,title:'目标海报',status:'approved',created_at:'2026-12-04'}],feedbacks:[{id:124,user_id:7,building_id:1,content:'目标反馈',status:'resolved'}]})
 const s={...services(store)},call=(path,user)=>content.handle({method:'GET',path,user,query:{}},s),admin={id:42,role:'super_admin'}
 assert.equal((await call('/poster/123',admin)).title,'目标海报')
 await assert.rejects(call('/poster/123',{id:8,role:'student'}),e=>e.status===403)
 await assert.rejects(call('/poster/123',{id:9,role:'counselor',building_id:2}),e=>e.status===403)
 await assert.rejects(call('/poster/999',admin),e=>e.status===404)
 assert.equal((await call('/feedback/124',admin)).status,'resolved')
 assert.equal((await call('/feedback/124',{id:7,role:'student'})).status,'resolved')
 await assert.rejects(call('/feedback/124',{id:8,role:'student'}),e=>e.status===403)
 await assert.rejects(call('/feedback/124',{id:9,role:'counselor',building_id:2}),e=>e.status===403)
 const sent=[]
 for(const data of [{posterId:123},{reservationId:125},{feedbackId:124},{groupId:126},{}]){
   await store.insert('notifications',{user_id:42,recipient_role:'super_admin',type:'admin_digest',data:{latest:data},...push.attach('ADMIN_PENDING',{kind:'待审'})})
 }
 await push.flush({openapi:{subscribeMessage:{send:async m=>sent.push(m)}}},store,10)
 for(const [i,kind] of ['poster','reservation','feedback','group','home'].entries()){
  assert(sent[i].page.startsWith('pages/admin-notification/admin-notification?kind='+kind))
  assert(sent[i].page.includes('recipient=42'))
 }
 console.log('notification exact target, recipient routing, processed data and scoped access passed')
})().catch(e=>{console.error(e);process.exitCode=1})
