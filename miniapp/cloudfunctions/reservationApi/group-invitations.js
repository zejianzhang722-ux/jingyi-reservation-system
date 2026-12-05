const crypto=require('node:crypto')
const same=(a,b)=>String(a)===String(b)
const active=['invitation_pending','pending','counselor_pending','approved','checked_in']
const overlap=(a,b)=>a.start_time<b.end_time&&b.start_time<a.end_time
const at=()=>new Date().toISOString()
async function validate(tx,userId,row,s){
 const key=crypto.createHash('sha256').update('user:'+userId+':'+row.date).digest('hex'),old=await tx.get('booking_locks',key);await tx.put('booking_locks',{id:key,version:Number(old?.version||0)+1})
 const u=await tx.get('users',userId);if(!u||['disabled','inactive'].includes(u.status)||(u.status==='banned'&&!u.restricted_until))s.fail('参与人账号不可用',403)
 const score=Number(u.credit_score??100),room=await tx.get('rooms',row.room_id),rules=await require('./room-rules').effective(tx,room)
 const days=Math.min(rules.advanceDays,score>=80?rules.advanceDays:score>=60?2:score>=30?1:0),today=new Date(Date.now()+8*3600000).toISOString().slice(0,10)
 if((Date.parse(row.date)-Date.parse(today))/86400000>days)s.fail('参与人信用分不允许预约该日期',403)
 if(score<60&&(row.start_time<(score<30?'09:00':'08:00')||row.end_time>(score<30?'17:00':'20:00')))s.fail('参与人信用分不允许预约该时段',403)
 const rows=await tx.list('reservations',{user_id:userId,date:row.date})
 for(const m of await tx.list('reservation_group_members',{user_id:userId}))if(['confirmed','invited'].includes(m.status)){const g=await tx.get('reservation_groups',m.group_id),r=g&&await tx.get('reservations',g.reservation_id);if(r&&r.date===row.date&&!rows.some(x=>same(x.id,r.id)))rows.push(r)}
 const others=rows.filter(r=>!same(r.id,row.id));if(others.some(r=>active.includes(r.status)&&overlap(r,row)))s.fail('参与人在该时段已有预约或邀请',409)
 if(others.filter(r=>[...active,'completed','noshow'].includes(r.status)&&r.room_type===row.room_type).length>=(score>=80?3:score>=60?2:1))s.fail('参与人已达到每日预约次数',400)
}
async function message(tx,g,r,title,reason,excludeOwner=false){for(const m of await tx.list('reservation_group_members',{group_id:g.id})){if(excludeOwner&&same(m.user_id,r.user_id))continue;await tx.insert('notifications',{user_id:m.user_id,type:'group_invitation',title,content:(g.title||g.name)+'：'+reason,data:{groupId:g.id,reservationId:r.id},is_read:0,created_at:at(),...require('./push').attach('GROUP',{group:g.title||g.name,full:g.status==='formed',max:g.max_members,remark:reason})})}}
async function failGroup(tx,g,r,reason,s){if(g.status!=='inviting')return;const key=crypto.createHash('sha256').update('room:'+r.room_id+':'+r.date).digest('hex'),old=await tx.get('booking_locks',key);await tx.put('booking_locks',{id:key,version:Number(old?.version||0)+1});g={...g,status:'failed',failure_reason:reason,updated_at:at()};r={...r,status:'cancelled',audit_remark:reason,version:Number(r.version||0)+1,updated_at:at()};await tx.put('reservation_groups',g);await tx.put('reservations',r);await message(tx,g,r,'组团未成功',reason);if(s?.promoteWaitlist)await s.promoteWaitlist(tx,r,s)}
async function present(g,tx,viewer){const r=await tx.get('reservations',g.reservation_id),members=await tx.list('reservation_group_members',{group_id:g.id});return {...g,failureReason:g.failure_reason||'',roomId:r.room_id,roomName:r.room_name,date:r.date,startTime:r.start_time,endTime:r.end_time,maxMembers:g.max_members,memberCount:members.filter(m=>m.status==='confirmed').length,reservationId:r.id,reservationStatus:r.status,createdBy:g.created_by,isCreator:same(g.created_by,viewer),isMember:members.some(m=>same(m.user_id,viewer)),myStatus:members.find(m=>same(m.user_id,viewer))?.status,invitationDeadline:g.invitation_deadline,members:members.map(m=>({id:m.id,userId:m.user_id,status:m.status,name:m.name,studentId:m.student_no,seatId:m.seat_id,reason:m.reason}))}}
async function handle(req,s,h){const user=s.requireUser(req)
 if(req.path==='/groups'&&req.method==='POST'&&!Object.prototype.hasOwnProperty.call(req.body,'participantList'))s.fail('请按实际参与人数填写含本人在内的学号和姓名名单',400)
 if(req.path==='/groups'&&req.method==='POST'&&Object.prototype.hasOwnProperty.call(req.body,'participantList'))return s.store.transaction(async tx=>{
  if(user.role!=='student')s.fail('仅学生可发起组团',403)
  const list=req.body.participantList,max=Number(req.body.maxMembers),title=String(req.body.title||'').trim();if(!title||title.length>100||!Array.isArray(list)||max<2||max>1000||list.length!==max)s.fail('请填写完整参与名单，人数须含本人',400)
  const people=[],seen=new Set();for(const item of list){if(!item||typeof item!=='object'||Array.isArray(item))s.fail('参与名单格式无效',400);const student=String(item.studentId||'').trim(),name=String(item.name||'').trim();if(!student||!name||seen.has(student))s.fail('学号姓名不能为空且名单不能重复',400);seen.add(student);const matches=(await tx.list('users',{student_no:student})).filter(u=>u.role==='student');if(matches.length!==1||![matches[0].name,matches[0].real_name].includes(name))s.fail('参与人学号和姓名不匹配',400);people.push({...matches[0],invitationName:name,invitationSeatId:item.seatId})}
  if(!people.some(p=>same(p.id,user.id))||new Set(people.map(p=>String(p.id))).size!==max)s.fail('名单必须包含本人且不能重复',400)
  const nested={...s,store:{...tx,transaction:fn=>fn(tx)}};const r=await h.create({...req,headers:{},invitationFlow:true,body:{...req.body,participants:max,purpose:title}},nested,null,true)
  for(const p of people)await validate(tx,p.id,r,s)
  const rules=await require('./room-rules').effective(tx,await tx.get('rooms',r.room_id));const deadline=new Date(Math.min(Date.now()+rules.invitationMinutes*60000,Date.parse(r.date+'T'+r.start_time+':00+08:00'))).toISOString()
  const g=await tx.insert('reservation_groups',{title,name:title,max_members:max,reservation_id:r.id,created_by:user.id,invitation_flow:true,status:'inviting',invitation_deadline:deadline,created_at:at()});await tx.put('reservations',{...r,group_id:g.id})
  for(const p of people)await tx.insert('reservation_group_members',{group_id:g.id,user_id:p.id,status:same(p.id,user.id)?'confirmed':'invited',name:p.invitationName,student_no:p.student_no,seat_id:p.invitationSeatId || null})
  await message(tx,g,r,'收到组团邀请','请在确认期限前接受或拒绝');return present(g,tx,user.id)
 })
 const match=req.path.match(/^\/groups\/([^/]+)(?:\/(accept|decline|join|leave|reject))?$/);if(!match)return
 const existing=await s.store.get('reservation_groups',match[1]);if(!existing?.invitation_flow)return
 if(req.method==='GET'&&!match[2]){const members=await s.store.list('reservation_group_members',{group_id:existing.id});if(!members.some(m=>same(m.user_id,user.id))&&!(user.role==='super_admin'||(['admin','counselor'].includes(user.role)&&(user.scope_type==='global'||user.building_id&&same(user.building_id,(await s.store.get('reservations',existing.reservation_id)).building_id)))))s.fail('无权查看该组团',403);return present(existing,s.store,user.id)}
 if(req.method!=='POST'&&req.method!=='DELETE')return
 return s.store.transaction(async tx=>{await h.lock(tx,h.hash('group:'+existing.id));const g=await tx.get('reservation_groups',existing.id),r=await tx.get('reservations',g.reservation_id),m=(await tx.list('reservation_group_members',{group_id:g.id,user_id:user.id}))[0];if(!m)s.fail('仅受邀本人可回应邀请',403)
  if(req.method==='DELETE'){if(!same(g.created_by,user.id))s.fail('仅发起人可解散',403);if(g.status!=='inviting')return;await failGroup(tx,g,r,'发起人已取消组团',s);return present(await tx.get('reservation_groups',g.id),tx,user.id)}
  if(['accept','join'].includes(match[2])&&g.status==='formed'&&m.status==='confirmed')return present(g,tx,user.id)
  if(g.status!=='inviting'||r.status!=='invitation_pending')s.fail('邀请已结束',409)
  if(Date.parse(g.invitation_deadline)<=Date.now()){await failGroup(tx,g,r,'参与人未在期限内确认',s);return present(await tx.get('reservation_groups',g.id),tx,user.id)}
  if(['decline','leave','reject'].includes(match[2])){const reason=String(req.body.reason||'').trim();if(!reason||reason.length>500)s.fail('请填写拒绝原因（500字以内）',400);await tx.put('reservation_group_members',{...m,status:'rejected',reason});await failGroup(tx,g,r,m.name+'拒绝：'+reason,s);return present(await tx.get('reservation_groups',g.id),tx,user.id)}
  if(!['accept','join'].includes(match[2]))return
  if(m.status==='confirmed')return present(g,tx,user.id)
  await h.lock(tx,h.hash('room:'+r.room_id+':'+r.date))
  const currentRoom=await tx.get('rooms',r.room_id)
  if(currentRoom)currentRoom.effectiveRules=await require('./room-rules').effective(tx,currentRoom)
  h.validateRoom(currentRoom,r,s.fail,true)
  for(const seatId of r.seat_ids || (r.seat_id ? [r.seat_id] : [])) {
    const seat=await tx.get('seats',seatId)
    if(!seat||!same(seat.room_id,r.room_id)||seat.status!=='available')s.fail('座位不可用',400)
  }
  h.validateOccupancy(currentRoom,r,(await tx.list('reservations',{room_id:r.room_id,date:r.date})).filter(row=>!same(row.id,r.id)),s.fail)
  await validate(tx,user.id,r,s);await tx.put('reservation_group_members',{...m,status:'confirmed',confirmed_at:at()})
  const members=await tx.list('reservation_group_members',{group_id:g.id});if(members.every(x=>x.status==='confirmed')){for(const p of members)await validate(tx,p.user_id,r,s);const rules=await require('./room-rules').effective(tx,await tx.get('rooms',r.room_id)),status=rules.requireCounselor?'counselor_pending':rules.requireApproval?'pending':'approved';await tx.put('reservations',{...r,status,version:Number(r.version||0)+1});const formed={...g,status:'formed',formed_at:at()};await tx.put('reservation_groups',formed);await message(tx,formed,r,'组团已成立',status==='approved'?'预约已通过':'等待预约审核');if(status!=='approved')await require('./push').notifyAdmins(tx,{kind:'group_pending',short:'组团',data:{groupId:g.id}})}return present(await tx.get('reservation_groups',g.id),tx,user.id)
 })
}
async function expire(s,now){let count=0;for(const candidate of await s.store.list('reservation_groups',{status:'inviting'})){if(!candidate.invitation_flow||Date.parse(candidate.invitation_deadline)>now.getTime())continue;await s.store.transaction(async tx=>{const key=crypto.createHash('sha256').update('group:'+candidate.id).digest('hex'),old=await tx.get('booking_locks',key);await tx.put('booking_locks',{id:key,version:Number(old?.version||0)+1});const g=await tx.get('reservation_groups',candidate.id),r=await tx.get('reservations',g.reservation_id);if(g.status==='inviting'&&r.status==='invitation_pending'){await failGroup(tx,g,r,'参与人未在期限内确认',s);count++}})}return count}
module.exports={handle,present,expire,failGroup,message}
