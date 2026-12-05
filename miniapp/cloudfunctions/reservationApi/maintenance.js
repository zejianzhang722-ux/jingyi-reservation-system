const crypto=require('node:crypto')
const same=(a,b)=>String(a)===String(b)
const active=['invitation_pending','pending','counselor_pending','approved','checked_in']
function cancellationReason(slot){return '因 '+slot.startAt+'—'+slot.endAt+' 时段需进行维护，暂不对外开放，已自动取消您的预约，请重新预约其他时间段，谢谢配合。'}
async function preview(store,room,previous,now=new Date()){
 const rows=await store.list('reservations',{room_id:room.id}),list=[]
 for(const r of rows){
  if(!active.includes(r.status)||Date.parse(r.date+'T'+String(r.end_time).slice(0,5)+':00+08:00')<=now.getTime())continue
  const slot=conflict(room,r);if(!slot)continue
  const owner=await store.get('users',r.user_id)
  list.push({id:r.id,date:r.date,startTime:r.start_time,endTime:r.end_time,userName:owner?.name||owner?.real_name||'申请人',status:r.status,version:r.version||0,reason:cancellationReason(slot)})
 }
 list.sort((a,b)=>String(a.id).localeCompare(String(b.id)))
 const previewToken=crypto.createHash('sha256').update(JSON.stringify({room:room.id,previous:previous.updated_at||null,schedules:room.status_schedules,list})).digest('hex')
 return {total:list.length,list,previewToken}
}
function conflict(room,r){
 let schedules=room.status_schedules||[]
 if(typeof schedules==='string'){try{schedules=JSON.parse(schedules)}catch{return false}}
 const start=r.date+' '+r.start_time.slice(0,5),end=r.date+' '+r.end_time.slice(0,5)
 return require('./room-schedule').matching(room,start,end).find(x=>['closed','maintenance','counselor_only'].includes(x.status))
}
async function reconcile(tx,room,s,now=new Date()){
 const at=now.toISOString(),today=new Date(now.getTime()+8*3600000).toISOString().slice(0,10)
 let count=0
 for(const candidate of await tx.list('reservations',{room_id:room.id})){
  if(!active.includes(candidate.status)||candidate.date<today)continue
  const r=await tx.get('reservations',candidate.id)
  if(!r||!active.includes(r.status))continue
  const slot=conflict(room,r);if(!slot)continue
  if(Date.parse(r.date+'T'+r.end_time.slice(0,5)+':00+08:00')<=now.getTime())continue
  const key=crypto.createHash('sha256').update('room:'+r.room_id+':'+r.date).digest('hex'),old=await tx.get('booking_locks',key)
  await tx.put('booking_locks',{id:key,version:Number(old?.version||0)+1})
  const reason=cancellationReason(slot)
  await tx.put('reservations',{...r,status:'cancelled',cancel_reason:reason,audit_remark:reason,cancelled_by:'maintenance',version:Number(r.version||0)+1,updated_at:at})
  const checkin=await tx.get('checkins','reservation-'+r.id)
  if(checkin&&!checkin.checkout_time)await tx.put('checkins',{...checkin,checkout_time:at,checkout_reason:'maintenance'})
  const recipients=new Set([String(r.user_id)])
  if(r.group_id){const group=await tx.get('reservation_groups',r.group_id);if(group)await tx.put('reservation_groups',{...group,status:group.invitation_flow?'failed':'cancelled',failure_reason:reason,updated_at:at});for(const m of await tx.list('reservation_group_members',{group_id:r.group_id}))if(['confirmed','invited'].includes(m.status))recipients.add(String(m.user_id))}
  for(const id of recipients){const owner=await tx.get('users',id);await tx.insert('notifications',{user_id:owner?.id||id,type:'reservation_cancelled',title:'空间维护，预约已取消',content:reason,data:{reservationId:r.id,...(r.group_id?{groupId:r.group_id}:{})},is_read:0,created_at:at,...require('./push').attach('APPROVED',{applicant:owner?.name||owner?.real_name||'',room:room.name,date:r.date,start:r.start_time,end:r.end_time,result:'cancelled',remark:slot.startAt.slice(11,16)+'-'+slot.endAt.slice(11,16)+'维护取消'})})}
  count++
 }
 return count
}
module.exports={reconcile,conflict,preview}
