const {changeCredit,creditRules}=require('./operations')
const timestamp=(r,field)=>Date.parse(r.date+'T'+String(r[field]).slice(0,5)+':00+08:00')
const ACTIVE_STATUSES=['pending','counselor_pending','approved','checked_in','completed']
// 北京时间的日期串（YYYY-MM-DD），与 reservations.date 的存储口径一致
const beijingDay=ms=>new Date(ms+8*3600000).toISOString().slice(0,10)
// 逐条遍历：云端用带条件的 list（避免全表扫描），测试用内存 store 时 where 为空、由调用方在回调里兜底过滤
async function each(store,name,where,visit){
 const rows=await store.list(name,where||{})
 for(const row of rows)await visit(row)
}
async function run(s,now=new Date()) {
 const counts={approvalExpired:0,completed:0,maintenanceCancelled:0,noshow:0,rewards:0,reminders:0,expiredWaitlist:0,restored:0}
 counts.expiredInvitations=await require('./group-invitations').expire(s,now)
 const at=now.toISOString(),ms=now.getTime()
 const cmd=s.store.command
 for(const room of await s.store.list('rooms')){
  if(!room.status_schedules?.length)continue
  counts.maintenanceCancelled+=await s.store.transaction(async tx=>{const current=await tx.get('rooms',room.id);return current?require('./maintenance').reconcile(tx,current,s,now):0})
 }
 // 补偿历史预约，确保任务中断后仍能完成与奖励。
 const from=beijingDay(ms-86400000),to=beijingDay(ms+86400000)
 const notify=async(tx,r,key,type,title,content,pushKind,pushVars)=>{if(await tx.get('scheduler_marks',key))return;await tx.put('scheduler_marks',{id:key,created_at:at});const push=pushKind?require('./push').attach(pushKind,pushVars||{}):{};await tx.insert('notifications',{user_id:r.user_id,type,title,content,data:{reservationId:r.id},is_read:0,created_at:at,...push});counts.reminders++}
 const pending=await s.store.list('reservations',cmd?{status:cmd.in(['pending','counselor_pending','approved','checked_in'])}:{})
 if(cmd)pending.push(...await s.store.list('reservations',{status:'completed',completion_reward_processed:cmd.neq(true)}))
 for(const candidate of pending){
  if(candidate.status==='completed'&&candidate.completion_reward_processed===true)continue
  await processCandidate(candidate)
 }
 async function processCandidate(candidate){
  if(!ACTIVE_STATUSES.includes(candidate.status))return
  if(candidate.date&&(candidate.date>to))return
  await s.store.transaction(async tx=>{
   const r=await tx.get('reservations',candidate.id);if(!r)return
   const start=timestamp(r,'start_time'),end=timestamp(r,'end_time');if(!Number.isFinite(start)||!Number.isFinite(end))throw new Error('Invalid reservation time '+r.id)
   const roomRules=await require('./room-rules').effective(tx,await tx.get('rooms',r.room_id)||{})
   const expiry=require('./approval-expiry')
   if(['pending','counselor_pending'].includes(r.status)&&expiry.expired(r,roomRules,ms)||r.status==='approved'&&Number.isFinite(Date.parse(r.audited_at))&&expiry.expired(r,roomRules,Date.parse(r.audited_at))){
    if((await tx.list('checkins',{reservation_id:r.id})).length)return
    if(await expiry.cancel(tx,r,s,at))counts.approvalExpired++
   }else if(r.status==='approved'&&(ms>=end||ms>start+roomRules.checkinAfterMinutes*60000)){
    const checkins=await tx.list('checkins',{reservation_id:r.id});if(checkins.length)return
    const user=await tx.get('users',r.user_id);if(!user)throw new Error('Reservation owner missing '+r.id)
    const lockId=require('node:crypto').createHash('sha256').update('room:'+r.room_id+':'+r.date).digest('hex'),lock=await tx.get('booking_locks',lockId);await tx.put('booking_locks',{id:lockId,version:Number(lock?.version||0)+1})
    const rules=await creditRules(tx),penalty=-Math.abs(Number(rules.noshowPenalty));if(!Number.isFinite(penalty))throw new Error('Invalid noshow penalty')
    await changeCredit(tx,user,penalty,'noshow','超时未签到，自动标记爽约',{key:'noshow:'+r.id,relatedId:r.id})
    await tx.put('reservations',{...r,status:'noshow',updated_at:at,version:Number(r.version||0)+1})
    await notify(tx,r,'noshow-notification:'+r.id,'noshow','预约爽约提醒','超过允许签到时间未签到，已按规则处理','CREDIT',{applicant:user.name||user.real_name,reason:'超时未签到',delta:penalty,current:Number(user.credit_score||0)+penalty,date:r.date})
    if(r.group_id){const group=await tx.get('reservation_groups',r.group_id);if(group)await tx.put('reservation_groups',{...group,status:'cancelled',updated_at:at})}
    // Promotion reuses the normal booking checks and transaction. Do not silently skip it.
    if(!s.promoteWaitlist)throw new Error('Scheduler waitlist service is not connected')
    await s.promoteWaitlist(tx,r,s);counts.noshow++
   }else if(['completed','checked_in'].includes(r.status)&&ms>=end){
    const checkins=await tx.list('checkins',{reservation_id:r.id});if(!checkins.some(c=>Number.isFinite(Date.parse(c.checkin_time))||c.checkout_time))return
    if(r.status==='checked_in'){await tx.put('reservations',{...r,status:'completed',updated_at:at,version:Number(r.version||0)+1});counts.completed++}
    if(await tx.get('credits_log','complete:'+r.id)){await tx.put('reservations',{...r,status:'completed',completion_reward_processed:true,updated_at:at});return}
    const user=await tx.get('users',r.user_id);if(!user)throw new Error('Reservation owner missing '+r.id)
    const rules=await creditRules(tx);const reward=Math.abs(Number(rules.goodReward));await changeCredit(tx,user,reward,'good','正常完成预约',{key:'complete:'+r.id,relatedId:r.id});
    await notify(tx,r,'reward:'+r.id,'credit_reward','信用分奖励','正常完成预约，信用分 +'+reward,'CREDIT',{applicant:user.name||user.real_name,reason:'正常完成预约',delta:reward,current:Number(user.credit_score||0)+reward,date:r.date});counts.rewards++
    await tx.put('reservations',{...r,status:'completed',completion_reward_processed:true,updated_at:at,version:Number(r.version||0)+(r.status==='checked_in'?1:0)})
   }else if(r.status==='approved'&&start>ms&&start-ms<=roomRules.checkinBeforeMinutes*60000)await notify(tx,r,'start:'+r.id,'reservation_reminder','预约即将开始','已进入签到时段，请及时签到','CHECKIN',{room:r.room_name,date:r.date,start:r.start_time})
   else if(r.status==='checked_in'&&end>ms&&end-ms<=900000)await notify(tx,r,'end:'+r.id,'reservation_ending','预约即将结束','预约将在15分钟内结束，请按时结束使用','ENDING',{room:r.room_name,date:r.date,start:r.start_time,end:r.end_time,seat:r.seat_id})
  })
 }
 await each(s.store,'reservation_waitlist',cmd?{status:'waiting'}:{},async candidate=>{
  if(candidate.status!=='waiting')return
  if(candidate.date&&candidate.date<from)return
  if(timestamp(candidate,'start_time')>ms)return
  await s.store.transaction(async tx=>{const row=await tx.get('reservation_waitlist',candidate.id);if(row?.status==='waiting'){await tx.put('reservation_waitlist',{...row,status:'expired',updated_at:at});counts.expiredWaitlist++}})
 })
 await each(s.store,'users',cmd?{status:cmd.in(['restricted','banned'])}:{},async candidate=>{
  if(!['restricted','banned'].includes(candidate.status)||!candidate.restricted_until||Date.parse(candidate.restricted_until)>ms)return
  await s.store.transaction(async tx=>{const u=await tx.get('users',candidate.id);if(u&&['restricted','banned'].includes(u.status)&&u.restricted_until&&Date.parse(u.restricted_until)<=ms){await tx.put('users',{...u,status:'active',restricted_until:null});counts.restored++}})
 })
 return counts
}
module.exports={run}
