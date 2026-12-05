const same=(a,b)=>String(a)===String(b)
async function creditRules(store){
 const configured=(await store.get('system_config','credit'))?.value||{}
 const reservation=(await store.get('system_config','reservation'))?.value||{}
 const advance=Number.isInteger(reservation.advanceDays)?reservation.advanceDays:3
 return {initialScore:100,maxScore:120,noshowPenalty:-20,violationPenalty:-10,goodReward:5,feedbackReward:2,...configured,
  warningThreshold:80,restrictThreshold:60,banThreshold:30,
  rewardDescription:'已签到并正常完成预约按当前规则奖励；有效反馈奖励以实际处理结果为准。',
  bookingTiers:[{minScore:80,advanceDays:Math.min(3,advance),dailyLimit:3},{minScore:60,advanceDays:Math.min(2,advance),dailyLimit:2},{minScore:30,advanceDays:Math.min(1,advance),dailyLimit:1,startTime:'08:00',endTime:'20:00'},{minScore:0,advanceDays:0,dailyLimit:1,startTime:'09:00',endTime:'17:00'}]}
}
async function read(req,s){
 s.requireUser(req)
 if(req.user.role!=='student')s.fail('仅宿生可查看个人数据',403)
 const user=await s.store.get('users',req.user.id)
 if(!user)s.fail('用户不存在',404)
 if(req.path==='/user/credit'){
  const records=(await s.store.list('credits_log',{user_id:user.id})).sort((a,b)=>String(b.created_at||'').localeCompare(String(a.created_at||''))).map(r=>({...r,score_change:Number(r.score_change??r.change??r.score??0),score_after:r.score_after??r.after_score??null}))
  const score=Number(user.credit_score??100)
  return {score,credit_score:score,creditScore:score,rules:await creditRules(s.store),records,logs:records}
 }
 const memberships=(await s.store.list('reservation_group_members',{user_id:user.id})).filter(m=>m.status==='confirmed')
 const groupIds=new Set(memberships.map(m=>String(m.group_id)))
 const rows=(await s.store.list('reservations')).filter(r=>same(r.user_id,user.id)||r.group_id&&groupIds.has(String(r.group_id))).sort((a,b)=>String(b.date||'').localeCompare(String(a.date||''))||String(b.start_time||'').localeCompare(String(a.start_time||'')))
 const active=rows.filter(r=>['invitation_pending','pending','counselor_pending','approved','checked_in'].includes(r.status)).length
 const completed=rows.filter(r=>r.status==='completed').length,noshow=rows.filter(r=>r.status==='noshow').length
 return {totalReservations:rows.length,activeReservations:active,completedCount:completed,noshowCount:noshow,recentReservations:rows.slice(0,20),total:rows.length,completed,noshow,pending:rows.filter(r=>['invitation_pending','pending','counselor_pending'].includes(r.status)).length,updatedAt:new Date().toISOString()}
}
module.exports={read,creditRules}
