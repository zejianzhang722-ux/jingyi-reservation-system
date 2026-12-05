const same=(a,b)=>String(a)===String(b)
async function present(row,store){
 if(!row)return null
 const room=await store.get('rooms',row.room_id),building=room?.building_id?await store.get('buildings',room.building_id):null
 return {...row,roomName:room?.name||row.room_name||'',building_name:building?.name||'',startTime:row.start_time,endTime:row.end_time,effectiveRules:await require('./room-rules').effective(store,room||{})}
}
async function handle(req,s,now=Date.now()){
 const user=s.requireUser(req);if(user.role!=='student')s.fail('仅宿生可访问',403)
 const memberships=await s.store.list('reservation_group_members',{user_id:user.id})
 const today=new Date(now+8*3600000).toISOString().slice(0,10)
 const mine=await s.store.list('reservations',{user_id:user.id,...(s.store.command?{date:s.store.command.gte(today)}:{})}),groups=[]
 for(const membership of memberships){
  if(!['confirmed','invited'].includes(membership.status))continue
  const group=await s.store.get('reservation_groups',membership.group_id);if(!group)continue
  const r=await s.store.get('reservations',group.reservation_id)
  if(r&&membership.status==='confirmed'&&!mine.some(x=>same(x.id,r.id)))mine.push(r)
  if(group.status==='inviting'&&r&&(!group.invitation_deadline||Date.parse(group.invitation_deadline)>now))groups.push(group)
 }
 const end=r=>Date.parse(r.date+'T'+String(r.end_time).slice(0,5)+':00+08:00')
 const start=r=>r.date+' '+r.start_time
 const active=mine.filter(r=>['pending','counselor_pending','approved','confirmed','checked_in','using'].includes(r.status)&&end(r)>now).sort((a,b)=>start(a).localeCompare(start(b)))
 const cancelled=mine.filter(r=>r.status==='cancelled'&&r.cancelled_by==='maintenance'&&end(r)>now).sort((a,b)=>String(b.updated_at).localeCompare(String(a.updated_at)))
 groups.sort((a,b)=>String(a.invitation_deadline||'').localeCompare(String(b.invitation_deadline||'')))
 return {nextReservation:await present(active[0],s.store),maintenanceCancellation:await present(cancelled[0],s.store),groups:await Promise.all(groups.slice(0,3).map(g=>require('./group-invitations').present(g,s.store,user.id))),groupTotal:groups.length}
}
module.exports={handle}
