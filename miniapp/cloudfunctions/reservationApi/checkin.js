const crypto = require('node:crypto')
const same = (a, b) => String(a) === String(b)
const adminRole = user => ['admin', 'super_admin', 'counselor'].includes(user.role)
const timestamp = () => new Date().toISOString()

function withinScope(user, room) {
  return user.role === 'super_admin' || user.scope_type === 'global' ||
    (!!user.building_id && same(user.building_id, room.building_id))
}

async function accessible(req, s, store, id, adminOnly = false) {
  const user = adminOnly ? s.requireAdmin(req) : s.requireUser(req)
  if(!adminRole(user)&&user.role!=='student')s.fail('无权使用宿生签到接口',403)
  const reservation = await store.get('reservations', id)
  if (!reservation) s.fail('预约不存在', 404)
  const room = await store.get('rooms', reservation.room_id)
  if (!room) s.fail('功能房不存在', 404)
  if (adminRole(user)) {
    if (!withinScope(user, room)) s.fail('无权操作该楼栋的预约', 403)
  } else if (!same(reservation.user_id, user.id)) {
    const members=reservation.group_id ? await store.list('reservation_group_members',{group_id:reservation.group_id,user_id:user.id}) : []
    if(!members.some(m=>m.status==='confirmed'))s.fail('无权操作该预约',403)
  }
  return { reservation, room, user }
}

function assertWindow(reservation, s, rules = {}) {
  const start = Date.parse(reservation.date + 'T' + reservation.start_time.slice(0, 5) + ':00+08:00')
  if (!Number.isFinite(start)) s.fail('预约时间无效', 400)
  const end = Date.parse(reservation.date + 'T' + String(reservation.end_time || '').slice(0,5) + ':00+08:00')
  if(Number.isFinite(end) && Date.now() >= end)s.fail('预约已结束，签到已截止',400)
  const difference = Date.now() - start
  if (difference < -(rules.checkinBeforeMinutes ?? 15)*60000) s.fail('尚未到可签到时间', 400)
  if (difference > (rules.checkinAfterMinutes ?? 15)*60000) s.fail('已超过允许签到时间', 400)
}

function verifyLocation(room, body, s) {
  const configured = [room.latitude, room.longitude].some(value => value !== null && value !== undefined && value !== '')
  if (!configured) return { geo_mode: 'none', geo_verified: null }
  const nested = body.location || {}
  const latitude = body.latitude ?? body.lat ?? nested.latitude
  const longitude = body.longitude ?? body.lng ?? nested.longitude
  const accuracy = body.accuracy ?? nested.accuracy
  const valid = (lat, lng) => lat !== null && lat !== undefined && lat !== '' && lng !== null && lng !== undefined && lng !== '' &&
    Number.isFinite(Number(lat)) && Math.abs(Number(lat)) <= 90 && Number.isFinite(Number(lng)) && Math.abs(Number(lng)) <= 180
  if (!valid(room.latitude, room.longitude)) s.fail('房间定位配置无效，请联系管理员', 503)
  if (!valid(latitude, longitude) || accuracy === undefined || accuracy === null || !Number.isFinite(Number(accuracy)) || Number(accuracy) < 0 || Number(accuracy) > 100) s.fail('请提供准确的现场定位后再签到', 409)
  const rad = value => value * Math.PI / 180
  const deltaLat = rad(Number(latitude) - Number(room.latitude))
  const deltaLng = rad(Number(longitude) - Number(room.longitude))
  const a = Math.sin(deltaLat / 2) ** 2 + Math.cos(rad(Number(latitude))) * Math.cos(rad(Number(room.latitude))) * Math.sin(deltaLng / 2) ** 2
  const distance = 6371000 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(Math.max(0, 1 - a)))
  if (distance > 500) s.fail('不在签到范围内，请靠近功能房后重试', 409)
  return { geo_mode: 'verified', geo_verified: true, checkin_lat: Number(latitude), checkin_lng: Number(longitude), geo_distance_m: Math.round(distance) }
}

async function assertMethod(store,room,method,s) {
 const rules=await require('./room-rules').effective(store,room)
 if(!rules.checkinMethods.includes(method))s.fail('该房间未启用此签到方式',403)
 return rules
}
async function signingKey(store, s) {
  const settings = await store.get('settings', 'token-key')
  if (!settings?.secret) s.fail('签到签名服务未初始化', 503)
  return crypto.createHmac('sha256', settings.secret).update('jingyi-cloud-checkin-v1').digest()
}

function signed(payload, key) {
  const encoded = Buffer.from(JSON.stringify(payload)).toString('base64url')
  const signature = crypto.createHmac('sha256', key).update(encoded).digest('base64url')
  return 'JYC1.' + encoded + '.' + signature
}

function parseCredential(raw, key, reservation, s) {
  if (typeof raw !== 'string' || raw.length > 4096) s.fail('签到凭证格式无效', 400)
  if (raw.startsWith('{')) {
    try { raw = JSON.parse(raw).credential } catch { s.fail('签到凭证格式无效', 400) }
  }
  const parts = String(raw).split('.')
  if (parts.length !== 3 || parts[0] !== 'JYC1') s.fail('签到凭证格式无效', 400)
  const expected = crypto.createHmac('sha256', key).update(parts[1]).digest('base64url')
  const provided = Buffer.from(parts[2])
  if (provided.length !== expected.length || !crypto.timingSafeEqual(provided, Buffer.from(expected))) s.fail('签到凭证签名无效', 403)
  let payload
  try { payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString()) } catch { s.fail('签到凭证格式无效', 400) }
  const now = Date.now()
  if (!same(payload.reservationId, reservation.id)) s.fail('签到凭证不属于此预约', 403)
  if (!Number.isFinite(payload.expiresAt) || !Number.isFinite(payload.issuedAt) || payload.issuedAt > now + 5000 || now > payload.expiresAt || payload.expiresAt - payload.issuedAt !== 60000 || typeof payload.nonce !== 'string') s.fail('签到凭证已过期，请刷新', 409)
  return payload
}

async function issue(req, s, id) {
  const { reservation, room, user } = await accessible(req, s, s.store, id)
  await assertMethod(s.store,room,'qrcode',s)
  if (reservation.status !== 'approved') s.fail('当前预约状态不能生成签到凭证', 409)
  assertWindow(reservation, s, await require('./room-rules').effective(s.store,await s.store.get('rooms',reservation.room_id)))
  const key = await signingKey(s.store, s)
  const issuedAt = Date.now()
  const payload = { reservationId: reservation.id, userId: adminRole(user) ? reservation.user_id : user.id, issuedAt, expiresAt: issuedAt + 60000, nonce: crypto.randomBytes(20).toString('hex') }
  const credential = signed(payload, key)
  const QRCode = require('qrcode')
  const qrcode = await QRCode.toDataURL(JSON.stringify({ type: 'jingyi-checkin', version: 1, reservationId: reservation.id, credential }), { width: 420, margin: 2, errorCorrectionLevel: 'M' })
  return { qrcode, credential, code: credential, expiresAt: new Date(payload.expiresAt).toISOString(), expiresIn: 60, refreshAfter: 45 }
}

async function confirm(req, s, manual) {
  s.requireAdmin(req)
  if (manual && String(req.body.reason || '').trim().length < 2) s.fail('请填写手动签到原因', 400)
  const key = await signingKey(s.store, s)
  return s.store.transaction(async tx => {
    const { reservation, room, user } = await accessible(req, s, tx, req.body.reservationId, true)
    if (reservation.status !== 'approved') s.fail('预约已签到或状态不可签到', 409)
    if(!manual)await assertMethod(tx,room,'qrcode',s)
    assertWindow(reservation,s,await require('./room-rules').effective(tx,room))
    const location = verifyLocation(room, req.body, s)
    let payload
    if (!manual) payload = parseCredential(req.body.credential || req.body.code, key, reservation, s)
    if(payload && !same(payload.userId,reservation.user_id)){const members=reservation.group_id?await tx.list('reservation_group_members',{group_id:reservation.group_id,user_id:payload.userId}):[];if(!members.some(m=>m.status==='confirmed'))s.fail('签到人不是已确认成员',403)}
    if (payload && await tx.get('checkin_nonces', payload.nonce)) s.fail('签到凭证已使用', 409)
    const existing = await tx.get('checkins', 'reservation-' + reservation.id)
    if (existing) s.fail('已签到，请勿重复签到', 409)
    const at = timestamp()
    if (payload) await tx.put('checkin_nonces', { id: payload.nonce, reservation_id: reservation.id, expires_at: payload.expiresAt })
    await tx.put('reservations', { ...reservation, status: 'checked_in', updated_at: at })
    await tx.put('checkins', { id: 'reservation-' + reservation.id, reservation_id: reservation.id, user_id: payload?.userId || reservation.user_id, room_id: reservation.room_id, checkin_time: at, checkout_time: null, checkin_type: manual ? 'admin_manual' : 'qrcode', operator_id: user.id, reason: manual ? String(req.body.reason).trim() : null, ...location, created_at: at })
    return { checkedIn: true, geoVerified: location.geo_verified, degraded: false }
  })
}

async function photoSession(req, s) {
  const {reservation,room,user} = await accessible(req,s,s.store,req.body.reservationId)
  await assertMethod(s.store,room,'photo',s)
  if (user.role !== 'student') s.fail('仅预约本人可拍照签到',403)
  if(reservation.status !== 'approved') s.fail('当前预约不可签到',409)
  assertWindow(reservation,s,await require('./room-rules').effective(s.store,await s.store.get('rooms',reservation.room_id)))
  const id = crypto.randomBytes(24).toString('hex'), issuedAt=Date.now()
  await s.store.put('checkin_tokens',{id,kind:'photo',user_id:user.id,reservation_id:reservation.id,issued_at:issuedAt,expires_at:issuedAt+180000})
  return {sessionId:id,expiresIn:180,serverTime:new Date(issuedAt).toISOString()}
}

async function photoCheckin(req,s,preview=false) {
  const {reservation,room,user}=await accessible(req,s,s.store,req.body.reservationId)
  await assertMethod(s.store,room,'photo',s)
  if(user.role!=='student') s.fail('仅预约本人可拍照签到',403)
  if(reservation.status!=='approved') s.fail('当前预约不可签到',409)
  assertWindow(reservation,s,await require('./room-rules').effective(s.store,await s.store.get('rooms',reservation.room_id)))
  const encoded=req.body.base64
  if(typeof encoded!=='string'||!encoded.length||encoded.length>1400000||! /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(encoded))s.fail('请提交1MB以内的现场照片',400)
  const session=await s.store.get('checkin_tokens',String(req.body.sessionId||''))
  const validSession = row => row?.kind==='photo'&&!row.used&&same(row.user_id,user.id)&&same(row.reservation_id,reservation.id)&&row.expires_at>Date.now()
  if(!validSession(session))s.fail('拍摄已超时，请重新拍摄',409)
  const latitude=Number(req.body.latitude),longitude=Number(req.body.longitude),accuracy=Number(req.body.accuracy)
  if(req.body.latitude==null||req.body.longitude==null||!Number.isFinite(latitude)||Math.abs(latitude)>90||!Number.isFinite(longitude)||Math.abs(longitude)>180||req.body.accuracy==null||!Number.isFinite(accuracy)||accuracy<0||accuracy>100)s.fail('请允许准确定位后重新拍摄',409)
  const geo=verifyLocation(room,req.body,s)
  const buffer=Buffer.from(encoded,'base64')
  if(buffer.length>1024*1024||!(buffer[0]===255&&buffer[1]===216&&buffer[2]===255||buffer.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))))s.fail('照片格式无效',400)
  const Jimp=require('jimp')
  let image
  try { image=await Jimp.read(buffer) } catch { s.fail('照片无法读取，请重新拍摄',400) }
  if(image.bitmap.width*image.bitmap.height>16000000||image.bitmap.width<320||image.bitmap.height<240)s.fail('照片尺寸无效，请重新拍摄',400)
  image.scaleToFit(1200,1200)
  const at=timestamp(),timeCN=new Date(Date.now()+8*3600000).toISOString().slice(0,19).replace('T',' ')
  const owner=await s.store.get('users',user.id)
  const clean=await require('./proof-watermark')(image,{time:timeCN,roomName:room.name,location:room.location||room.name,userName:owner?.real_name||owner?.name||'',studentId:owner?.student_no||owner?.student_id||''})
  const uploaded=await s.cloud.uploadFile({cloudPath:'checkin-proofs/'+user.id+'/'+crypto.randomUUID()+'.jpg',fileContent:clean})
  if(preview){
    try {await s.store.transaction(async tx=>{const fresh=await accessible(req,s,tx,reservation.id);await assertMethod(tx,fresh.room,'photo',s);assertWindow(fresh.reservation,s,await require('./room-rules').effective(tx,fresh.room));if(fresh.reservation.status!=='approved'||!validSession(await tx.get('checkin_tokens',session.id)))s.fail('预约或拍照会话已变化',409);await tx.put('checkin_tokens',{...session,draft:{photoUrl:uploaded.fileID,photoTime:at,photoRoomName:room.name,photoLocation:room.location||room.name,checkin_lat:latitude,checkin_lng:longitude,locationAccuracy:accuracy,...geo}})})} catch(error){await s.cloud.deleteFile({fileList:[uploaded.fileID]}).catch(()=>{});throw error}
    return {previewId:session.id,photoUrl:uploaded.fileID,photoTime:at,roomName:room.name,location:room.location||room.name,expiresAt:new Date(session.expires_at).toISOString()}
  }
  try {
    return await s.store.transaction(async tx=>{
      const fresh=await accessible(req,s,tx,reservation.id)
      if(fresh.reservation.status!=='approved'||await tx.get('checkins','reservation-'+reservation.id))s.fail('已签到或预约状态已变化',409)
      await assertMethod(tx,fresh.room,'photo',s)
      assertWindow(fresh.reservation,s,await require('./room-rules').effective(tx,fresh.room))
      if(!validSession(await tx.get('checkin_tokens',session.id)))s.fail('拍摄已超时或已提交',409)
      const latestGeo=verifyLocation(fresh.room,req.body,s)
      await tx.put('checkin_tokens',{...session,used:true})
      await tx.put('reservations',{...fresh.reservation,status:'checked_in',updated_at:at})
      await tx.put('checkins',{id:'reservation-'+reservation.id,reservation_id:reservation.id,user_id:user.id,room_id:room.id,checkin_time:at,checkout_time:null,checkin_type:'photo',photoFileId:uploaded.fileID,photoUrl:uploaded.fileID,photoRoomName:room.name,photoLocation:room.location||room.name,photoTime:at,locationAccuracy:accuracy,...latestGeo,checkin_lat:latitude,checkin_lng:longitude,created_at:at})
      return {checkedIn:true,checkinType:'photo',photoUrl:uploaded.fileID,photoTime:at,roomName:room.name}
    })
  } catch(error) {await s.cloud.deleteFile({fileList:[uploaded.fileID]}).catch(()=>{});throw error}
}

async function confirmPhoto(req,s){
 const user=s.requireUser(req)
 if(user.role!=='student')s.fail('仅预约本人可确认拍照签到',403)
 return s.store.transaction(async tx=>{
  const session=await tx.get('checkin_tokens',String(req.body.previewId||''))
  if(!session||session.kind!=='photo'||!same(session.user_id,user.id)||!session.draft)s.fail('照片预览不存在，请重新拍摄',403)
  const {reservation,room}=await accessible(req,s,tx,session.reservation_id)
  await assertMethod(tx,room,'photo',s)
  const existing=await tx.get('checkins','reservation-'+reservation.id)
  if(session.used&&existing?.photoFileId===session.draft.photoUrl)return {checkedIn:true,photoUrl:existing.photoUrl}
  if(session.used||session.expires_at<Date.now())s.fail('照片已过期，请重新拍摄',409)
  if(reservation.status!=='approved'||existing)s.fail('当前预约不可签到',409)
  assertWindow(reservation,s,await require('./room-rules').effective(tx,room))
  const proof=session.draft
  const geo=verifyLocation(room,{latitude:proof.checkin_lat,longitude:proof.checkin_lng,accuracy:proof.locationAccuracy},s)
  const at=timestamp()
  await tx.put('checkin_tokens',{...session,used:true})
  await tx.put('reservations',{...reservation,status:'checked_in',updated_at:at})
  await tx.put('checkins',{id:'reservation-'+reservation.id,reservation_id:reservation.id,user_id:user.id,room_id:room.id,checkin_type:'photo',checkin_time:at,checkout_time:null,...proof,...geo,photoFileId:proof.photoUrl,created_at:at})
  return {checkedIn:true,photoUrl:proof.photoUrl}
 })
}

async function checkout(req, s) {
  return s.store.transaction(async tx => {
    const { reservation } = await accessible(req, s, tx, req.body.reservationId)
    const record = await tx.get('checkins', 'reservation-' + reservation.id)
    const end=Date.parse(reservation.date+'T'+String(reservation.end_time||'').slice(0,5)+':00+08:00')
    if(!Number.isFinite(end)||Date.now()<end)s.fail('预约尚未结束，无需签退，请继续正常使用',409)
    if(reservation.status==='completed'&&record)return {checkedOut:true,checkoutTime:record.checkout_time||null}
    if (reservation.status !== 'checked_in' || !record) s.fail('未找到可完成的签到记录',409)
    const at = timestamp()
    await tx.put('checkins', { ...record, checkout_time: at })
    await tx.put('reservations', { ...reservation, status: 'completed', updated_at: at })
    // 信用奖励由独立信用规则任务计算，签退不直接修改分数。
    return { checkedOut: true, checkoutTime: at }
  })
}

async function handle(req, s) {
  const status=req.path.match(/^\/(?:checkin|verification)\/status\/([^/]+)$/)
  if(req.method==='GET'&&status){
    const user=s.requireUser(req),reservation=await s.store.get('reservations',status[1]);if(!reservation)s.fail('预约不存在',404)
    const room=await s.store.get('rooms',reservation.room_id)||{name:reservation.room_name||'',building_id:reservation.building_id}
    if(adminRole(user)){if(!withinScope(user,room))s.fail('无权查看该预约',403)}else{if(user.role!=='student')s.fail('无权使用宿生签到接口',403);if(!same(reservation.user_id,user.id)&&!(reservation.group_id&&(await s.store.list('reservation_group_members',{group_id:reservation.group_id,user_id:user.id})).some(m=>m.status==='confirmed')))s.fail('无权查看该预约',403)}
    const record=await s.store.get('checkins','reservation-'+reservation.id)
    let photoUrl=record?.photoUrl||record?.photoFileId||''
    if(photoUrl.startsWith('cloud://')&&s.cloud?.getTempFileURL){const result=await s.cloud.getTempFileURL({fileList:[photoUrl]});photoUrl=result.fileList?.[0]?.tempFileURL||''}
    return {checkedIn:!!record||reservation.status==='checked_in',reservationStatus:reservation.status,checkinType:record?.checkin_type||'',checkinTime:record?.checkin_time||null,checkoutTime:record?.checkout_time||null,photoUrl,photoTime:record?.photoTime||null,roomName:record?.photoRoomName||room.name}
  }
  if(req.method==='POST'&&req.path==='/checkin/photo/preview')return photoCheckin(req,s,true)
  if(req.method==='POST'&&req.path==='/checkin/photo/confirm')return confirmPhoto(req,s)
  if(req.method==='POST'&&req.path==='/checkin/photo/session')return photoSession(req,s)
  if(req.method==='POST'&&req.path==='/checkin/photo')return photoCheckin(req,s)
  if(req.method==='POST'&&req.path==='/checkin/patrol') {
    s.requireAdmin(req)
    if(!['normal','absent'].includes(req.body.status))s.fail('巡查状态无效',400)
    return s.store.transaction(async tx=>{
      const {reservation:r}=await accessible(req,s,tx,req.body.reservationId,true)
      if(req.body.status==='absent'){
        if(r.status!=='approved')s.fail('仅未签到且逾时的已通过预约可标记缺席',409)
        const effectiveRules=await require('./room-rules').effective(tx,await tx.get('rooms',r.room_id)||{})
        if(Number.isFinite(Date.parse(r.audited_at))&&require('./approval-expiry').expired(r,effectiveRules,Date.parse(r.audited_at)))s.fail('该预约审核超时，不得判定为学生爽约',409)
        const start=Date.parse(r.date+'T'+r.start_time.slice(0,5)+':00+08:00')
        if(!Number.isFinite(start)||(Date.now()<Date.parse(r.date+'T'+r.end_time.slice(0,5)+':00+08:00')&&Date.now()<=start+effectiveRules.checkinAfterMinutes*60000))s.fail('仍在签到时段内',409)
        if((await tx.list('checkins',{reservation_id:r.id})).length)s.fail('该预约已有签到记录',409)
        const owner=await tx.get('users',r.user_id);if(!owner)s.fail('预约用户不存在',503)
        const key=crypto.createHash('sha256').update('room:'+r.room_id+':'+r.date).digest('hex'),old=await tx.get('booking_locks',key)
        await tx.put('booking_locks',{id:key,version:Number(old?.version||0)+1})
        const {changeCredit,creditRules}=require('./operations'),rules=await creditRules(tx)
        const penalty=-Math.abs(Number(rules.noshowPenalty))
        await changeCredit(tx,owner,penalty,'noshow','巡查确认超时缺席',{key:'noshow:'+r.id,relatedId:r.id})
        await tx.put('reservations',{...r,status:'noshow',version:Number(r.version||0)+1,updated_at:timestamp()})
        await require('./reservations').promoteWaitlist(tx,r,s)
        await tx.insert('notifications',{user_id:r.user_id,type:'noshow',title:'预约爽约提醒',content:'巡查确认超时未签到，已按规则处理',data:{reservationId:r.id},is_read:0,created_at:timestamp(),...require('./push').attach('CREDIT',{reason:'巡查确认超时缺席',delta:penalty,current:Number(owner.credit_score||0)+penalty})})
      }
      await tx.insert('operation_logs',{admin_id:req.user.id,action:'checkin_patrol',target_id:r.id,remark:req.body.status,created_at:timestamp()})
      return {recorded:true}
    })
  }

  const qr = req.path.match(/^\/reservation\/([^/]+)\/qrcode$/)
  if (req.method === 'GET' && qr) return issue(req, s, qr[1])
  if (req.method === 'POST' && req.path === '/checkin') return confirm(req, s, false)
  if (req.method === 'POST' && req.path === '/checkin/manual') return confirm(req, s, true)
  if (req.method === 'POST' && req.path === '/checkin/checkout') return checkout(req, s)
  const current = req.path.match(/^\/checkin\/current(?:\/([^/]+))?$/)
  if (req.method === 'GET' && current) {
    const user = s.requireAdmin(req)
    const all = await s.store.list('checkins')
    const rows = []
    for (const row of all) {
      if ((!req.query.includeCompleted && row.checkout_time) || (current[1] && !same(current[1], row.room_id))) continue
      const reservation = await s.store.get('reservations', row.reservation_id)
      if(!req.query.includeCompleted && reservation?.status!=='checked_in')continue
      const room = await s.store.get('rooms', row.room_id)
      if (!room || !withinScope(user, room)) continue
      const owner=await s.store.get('users',row.user_id)
      if(req.query.keyword&&![owner?.real_name||owner?.name,owner?.student_no||owner?.student_id].some(value=>String(value??'').toLowerCase().includes(String(req.query.keyword).trim().toLowerCase())))continue
      rows.push({ ...row, reservationId:row.reservation_id, userName:owner?.real_name||owner?.name||'', studentId:owner?.student_no||owner?.student_id||'', roomName:room.name, checkinTime:row.checkin_time, room_name: room.name })
    }
    return current[1] ? rows : s.paginate(rows, req.query)
  }
  return undefined
}

module.exports = { handle, signingKey, parseCredential, assertWindow, verifyLocation }
