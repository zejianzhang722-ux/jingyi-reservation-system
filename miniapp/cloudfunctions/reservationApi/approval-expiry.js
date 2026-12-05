const crypto=require('node:crypto')
const time=(row,field)=>Date.parse(row.date+'T'+String(row[field]||'').slice(0,5)+':00+08:00')
function expired(row,rules,ms=Date.now()){
 const start=time(row,'start_time'),end=time(row,'end_time')
 if(!Number.isFinite(start)||!Number.isFinite(end))throw new Error('Invalid reservation time '+row.id)
 return ms>=end||ms>start+rules.checkinAfterMinutes*60000
}
async function cancel(tx,row,s,at){
 if(!['pending','counselor_pending','approved'].includes(row.status))return false
 const lockId=crypto.createHash('sha256').update('room:'+row.room_id+':'+row.date).digest('hex'),lock=await tx.get('booking_locks',lockId)
 await tx.put('booking_locks',{id:lockId,version:Number(lock?.version||0)+1})
 const updated={...row,status:'cancelled',cancel_reason:'审核超时',cancelled_at:at,updated_at:at,version:Number(row.version||0)+1}
 await tx.put('reservations',updated)
 const recipients=new Map([[String(row.user_id),row.user_id]])
 if(row.group_id){
  const group=await tx.get('reservation_groups',row.group_id)
  if(group)await tx.put('reservation_groups',{...group,status:'cancelled',updated_at:at})
  for(const member of await tx.list('reservation_group_members',{group_id:row.group_id}))if(member.status==='confirmed'){if(!recipients.has(String(member.user_id)))recipients.set(String(member.user_id),member.user_id)}
 }
 const owner=await tx.get('users',row.user_id)
 for(const userId of recipients.values())await tx.insert('notifications',{user_id:userId,type:'reservation_cancelled',title:'预约因审核超时已取消',content:'预约超过签到截止时间仍未完成审核，已自动取消，不扣信用分。',data:{reservationId:row.id,reason:'审核超时'},is_read:0,created_at:at,...require('./push').attach('APPROVED',{applicant:owner?.name||owner?.real_name,room:row.room_name,date:row.date,start:row.start_time,end:row.end_time,result:'cancelled',remark:'审核超时，不扣信用分'})})
 await tx.insert('reservation_audit_trail',{reservation_id:row.id,actor_id:'system',actor_role:'system',action:'cancel',remark:'审核超时',created_at:at})
 await (s.promoteWaitlist||require('./reservations').promoteWaitlist)(tx,updated,s)
 return true
}
module.exports={expired,cancel}
