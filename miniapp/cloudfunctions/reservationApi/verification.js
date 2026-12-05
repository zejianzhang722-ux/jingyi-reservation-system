const crypto = require('node:crypto')
const checkin = require('./checkin')
const same = (a,b) => String(a) === String(b)
const roles = ['admin','super_admin','counselor','dorm_manager']
const now = () => new Date().toISOString()
const today = () => new Date(Date.now()+8*3600000).toISOString().slice(0,10)
function staff(req,s) {
  const user=s.requireUser(req)
  if (!roles.includes(user.role) || user.role==='dorm_manager' && (!user.building_id || user.scope_type==='global')) s.fail('没有现场核验权限，请检查负责楼栋',403)
  return user
}
function inScope(user,room) { return user.role==='super_admin' || user.role!=='dorm_manager' && user.scope_type==='global' || !!user.building_id && same(user.building_id,room.building_id) }
async function load(id,req,s,store) {
  const user=s.requireUser(req), row=await store.get('reservations',id)
  if(!row)s.fail('预约不存在',404)
  const room=await store.get('rooms',row.room_id)
  if(!room)s.fail('房间不存在',404)
  if(user.role==='student'){if(!same(row.user_id,user.id)&&!(row.group_id&&(await store.list('reservation_group_members',{group_id:row.group_id,user_id:user.id})).some(m=>m.status==='confirmed')))s.fail('无权访问该预约',403)}else if(!inScope(staff(req,s),room))s.fail('无权访问该预约',403)
  return {row,room,student:await store.get('users',row.user_id)}
}
function present({row,room,student}) {
  const no=String(student?.student_no||student?.student_id||'')
  return {id:row.id,name:student?.real_name||student?.name||'预约者',studentId:no.length>4?no.slice(0,2)+'****'+no.slice(-2):'****',roomName:room.name,roomId:room.id,buildingId:room.building_id,location:room.location||'',participants:row.participants||1,purpose:row.purpose||'',date:row.date,startTime:row.start_time,endTime:row.end_time,status:row.status}
}
function eligibility(data,s,rules) {
  if(!['approved','checked_in'].includes(data.row.status))return {eligible:false,message:'预约未获批准或已经结束'}
  if(!data.student || data.student.status!=='active')return {eligible:false,message:'预约者账号已停用'}
  const clock=new Date(Date.now()+8*3600000).toISOString().slice(0,16).replace('T',' ')
  const schedules=typeof data.room.status_schedules==='string'?JSON.parse(data.room.status_schedules):data.room.status_schedules||[]
  const state=schedules.find(r=>r.startAt<=clock&&r.endAt>clock)?.status||data.room.baseStatus||data.room.status
  if(state!=='open')return {eligible:false,message:'功能房当前未开放'}
  try {checkin.assertWindow(data.row,s,rules)}catch(e){return {eligible:false,message:e.message}}
  return {eligible:true,message:'请核对现场身份后确认'}
}
async function parse(raw,req,s,store) {
  let credential=raw
  if(typeof raw==='string'&&raw.startsWith('{')) {try {credential=JSON.parse(raw).credential}catch{s.fail('凭证格式无效',400)}}
  if(typeof credential!=='string'||credential.length>4096||!credential.startsWith('JYC1.'))s.fail('请扫描最新动态预约码',400)
  let payload
  try {payload=JSON.parse(Buffer.from(credential.split('.')[1],'base64url').toString())}catch{s.fail('凭证格式无效',400)}
  const data=await load(payload.reservationId,req,s,store)
  return {...data,payload:checkin.parseCredential(credential,await checkin.signingKey(store,s),data.row,s)}
}
async function process(req,s) {
  const user=staff(req,s), input=req.body||{}, mode=req.path.endsWith('/confirm')?'confirm':'preview'
  if(typeof input.requestId!=='string'||!/^[A-Za-z0-9_-]{1,100}$/.test(input.requestId))s.fail('操作标识无效',400)
  const note=String(input.note||'').trim()
  if(note.length>500)s.fail('说明最多500字',400)
  if(mode==='confirm'&&(!['pass','exception'].includes(input.decision)||input.decision==='pass'&&input.identityConfirmed!==true||input.decision==='exception'&&note.length<2))s.fail('请确认现场身份或填写异常说明',400)
  const key=crypto.createHash('sha256').update(user.id+':'+input.requestId).digest('hex')
  const fingerprint=crypto.createHash('sha256').update(JSON.stringify({mode,...input})).digest('hex')
  return s.store.transaction(async tx=>{
    const previous=await tx.get('verification_records',key)
    if(previous){const original=await load(previous.reservationId,req,s,tx);if(!(await require('./room-rules').effective(tx,original.room)).checkinMethods.includes('qrcode'))s.fail('该房间未启用二维码签到',403);if(previous.fingerprint!==fingerprint)s.fail('相同操作标识不能提交不同内容',409);if(!inScope(user,{building_id:previous.buildingId}))s.fail('无权查看原核验结果',403);return {...previous.result,replayed:true}}
    const data=await parse(input.credential,req,s,tx), verified=!!await tx.get('checkins','reservation-'+data.row.id)
    const rules=await require('./room-rules').effective(tx,data.room)
    if(!rules.checkinMethods.includes('qrcode'))s.fail('该房间未启用二维码签到',403)
    const eligible=eligibility(data,s,rules)
    let outcome=verified?'duplicate':mode==='preview'?(eligible.eligible?'ready':'rejected'):input.decision==='exception'?'exception':eligible.eligible?'passed':'rejected'
    const result={...eligible,outcome,checkedIn:verified,verified,message:verified?'该预约已签到':outcome==='exception'?'现场异常已登记':eligible.message,reservation:present(data)}
    if(outcome==='passed') {
      const location=checkin.verifyLocation(data.room,input,s)
      if(await tx.get('checkin_nonces',data.payload.nonce))s.fail('凭证已使用',409)
      await tx.put('checkin_nonces',{id:data.payload.nonce,reservation_id:data.row.id,expires_at:data.payload.expiresAt})
      const at=now()
      await tx.put('reservations',{...data.row,status:'checked_in',updated_at:at})
      await tx.put('checkins',{id:'reservation-'+data.row.id,reservation_id:data.row.id,user_id:data.row.user_id,room_id:data.row.room_id,checkin_time:at,checkout_time:null,checkin_type:'verification',operator_id:user.id,...location,created_at:at})
      Object.assign(result,{checkedIn:true,verified:true,message:'核验通过，已签到',reservation:{...result.reservation,status:'checked_in'}})
    }
    await tx.put('verification_records',{id:key,adminId:user.id,buildingId:data.room.building_id,reservationId:data.row.id,outcome:result.outcome,note,result,fingerprint,createdAt:now()})
    return result
  })
}
async function handle(req,s) {
  if(!req.path.startsWith('/verification/'))return undefined
  const user=s.requireUser(req),query=req.query||{},body=req.body||{}
  const target=req.path.match(/^\/verification\/(credential|status)\/([^/]+)$/)
  if(req.method==='GET'&&target){
    const data=await load(target[2],req,s,s.store)
    if(target[1]==='credential'){if(user.role!=='student')s.fail('仅学生可获取本人凭证',403);return checkin.handle({...req,path:'/reservation/'+data.row.id+'/qrcode'},s)}
    const record=await s.store.get('checkins','reservation-'+data.row.id)
    return {verified:!!record,checkedIn:!!record,checkinTime:record?.checkin_time||null,status:data.row.status,reservationStatus:data.row.status,reservation:present(data)}
  }
  staff(req,s)
  if(req.method==='POST'&&['/verification/preview','/verification/confirm'].includes(req.path))return process(req,s)
  if(req.method==='GET'&&req.path==='/verification/me'){
    const building=await s.store.get('buildings',user.building_id)
    return {role:user.role,buildingId:user.building_id||null,buildingName:building?.name||'全院',isGlobal:user.role==='super_admin'||user.scope_type==='global',canResolve:user.role!=='dorm_manager'}
  }
  if(req.path==='/verification/records'&&req.method==='GET'){
    const rows=(await s.store.list('verification_records')).filter(r=>inScope(user,{building_id:r.buildingId})&&(!query.outcome||r.outcome===query.outcome)&&(!query.reservationId||same(r.reservationId,query.reservationId))&&(!query.from||r.createdAt.slice(0,10)>=query.from)&&(!query.to||r.createdAt.slice(0,10)<=query.to)).sort((a,b)=>b.createdAt.localeCompare(a.createdAt))
    return s.paginate(rows.map(({fingerprint,...row})=>row),query)
  }
  const resolve=req.path.match(/^\/verification\/records\/([^/]+)\/resolve$/)
  if(resolve&&req.method==='POST'){
    if(user.role==='dorm_manager')s.fail('无权跟进异常',403)
    const note=String(body.note||'').trim();if(note.length<2||note.length>500)s.fail('请填写2至500字说明',400)
    return s.store.transaction(async tx=>{const row=await tx.get('verification_records',resolve[1]);if(!row)s.fail('记录不存在',404);if(!inScope(user,{building_id:row.buildingId}))s.fail('无权查看该楼栋',403);const updated={...row,resolvedAt:now(),resolvedBy:user.id,resolution:note};await tx.put('verification_records',updated);return {resolved:true}})
  }
  if(req.method==='POST'&&req.path==='/verification/failure'){
    if(!/^[A-Za-z0-9_-]{1,100}$/.test(body.requestId||''))s.fail('操作标识无效',400)
    const id=crypto.createHash('sha256').update(user.id+':failure:'+body.requestId).digest('hex')
    return s.store.transaction(async tx=>{if(!await tx.get('verification_records',id))await tx.put('verification_records',{id,adminId:user.id,buildingId:user.building_id||null,outcome:'rejected',reasonCode:'SCAN_FAILED',createdAt:now(),result:{outcome:'rejected',message:'扫码失败'}});return {recorded:true}})
  }
  if(req.method==='GET'&&['/verification/reservations','/verification/spaces'].includes(req.path)){
    const rooms=(await s.store.list('rooms')).filter(r=>inScope(user,r)),date=query.date||today()
    if(!/^\d{4}-\d{2}-\d{2}$/.test(date))s.fail('日期格式无效',400)
    const all=(await s.store.list('reservations',{date})).filter(r=>rooms.some(room=>same(room.id,r.room_id)))
    const summary={total:all.length,waiting:all.filter(r=>r.status==='approved').length,checkedIn:all.filter(r=>r.status==='checked_in').length,finished:all.filter(r=>r.status==='completed').length}
    const list=await Promise.all(all.map(row=>load(row.id,req,s,s.store).then(present)))
    if(req.path==='/verification/reservations')return {...s.paginate(list.filter(r=>(!query.status||r.status===query.status)&&(!query.q||[r.id,r.name,r.studentId,r.roomName].join(' ').includes(String(query.q)))),query),date,summary}
    const time=new Date(Date.now()+8*3600000).toISOString().slice(11,16)
    const spaces=rooms.map(room=>{
      const upcoming=list.filter(r=>same(room.id,r.roomId)&&['approved','checked_in'].includes(r.status)).sort((a,b)=>a.startTime.localeCompare(b.startTime))
      const current=upcoming.filter(r=>r.status==='checked_in'||r.startTime<=time&&r.endTime>time)
      const state=current.some(r=>r.status==='checked_in')?'in_use':room.status!=='open'?'closed':current.length?'awaiting':'idle'
      return {id:room.id,name:room.name,location:room.location||'',buildingId:room.building_id,state,label:{in_use:'已签到 · 使用中',closed:'当前未开放',awaiting:'待签到',idle:'当前无使用记录'}[state],current,next:upcoming.find(r=>!current.includes(r)&&r.startTime>time)||null}
    })
    return {list:spaces,updatedAt:now(),summary:{total:spaces.length,inUse:spaces.filter(r=>r.state==='in_use').length,awaiting:spaces.filter(r=>r.state==='awaiting').length,idle:spaces.filter(r=>r.state==='idle').length}}
  }
  return undefined
}
module.exports={handle}
