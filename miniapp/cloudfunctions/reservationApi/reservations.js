const crypto = require('node:crypto')
const ACTIVE = ['invitation_pending', 'pending', 'counselor_pending', 'approved', 'checked_in']
const QUOTA = [...ACTIVE, 'completed', 'noshow']
const ALIASES = { study: 'study_room', seminar: 'seminar_room', discussion: 'seminar_room', shared_space: 'seminar_room', competition: 'competition_room', media: 'media_room', roadshow: 'roadshow_space', dance: 'dance_room', multi_purpose: 'multi_purpose_hall' }
const canonical = type => ALIASES[type] || type
const same = (a, b) => String(a) === String(b)
const overlap = (a, b) => a.start_time < b.end_time && b.start_time < a.end_time
const hash = value => crypto.createHash('sha256').update(value).digest('hex')
const clock = () => new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 16).replace('T', ' ')
const minutes = value => Number(value.slice(0, 2)) * 60 + Number(value.slice(3, 5))

async function presentReservation(row, store, viewer) {
  const [user, room, seat] = await Promise.all([
    store.get('users', row.user_id), store.get('rooms', row.room_id),
    row.seat_id ? store.get('seats', row.seat_id) : null
  ])
  const building = room?.building_id ? await store.get('buildings',room.building_id) : null
  const admin = ['admin','counselor','super_admin'].includes(viewer?.role)
  const credit = user?.credit_score
  const applicant = admin ? {credit_score:credit!==undefined && credit!==null && credit!=='' && Number.isFinite(Number(credit)) ? Number(credit) : null,user_status:user?.status||null} : {}
  return { ...row, ...applicant, effectiveRules: await require('./room-rules').effective(store,room||{}), userName: user?.real_name || user?.name || '', studentId: user?.student_no || user?.student_id || '',
    room_building_id:room?.building_id??null,building_name:building?.name||'',room_building_name:building?.name||'',floor:room?.floor??null,
    roomId: row.room_id, roomName: room?.name || row.room_name || '', roomType: room?.type || row.room_type,
    seatIds: row.seat_ids || (row.seat_id ? [row.seat_id] : []), seatId: row.seat_id, seatNo: seat?.seat_no || '', startTime: row.start_time, endTime: row.end_time,
    timeSlot: row.start_time + ' - ' + row.end_time, createdAt: row.created_at, updatedAt: row.updated_at }
}

function scope(user, room) {
  if (user.role === 'super_admin' || user.scope_type === 'global') return true
  return !!user.building_id && same(user.building_id, room.building_id)
}

function approvalRoles(user) {
  return ['super_admin', 'counselor'].includes(user.role) || (user.capabilities || []).includes('audit')
    ? ['pending', 'counselor_pending'] : user.role === 'admin' ? ['pending'] : []
}

function inputFor(body, fail) {
  function time(prefix) {
    const value = body[prefix + 'Time'] || (body[prefix + 'Hour'] !== undefined ? String(body[prefix + 'Hour']).padStart(2, '0') + ':' + String(body[prefix + 'Min'] || 0).padStart(2, '0') : '')
    if (!/^([01]\d|2[0-3]):[0-5]\d(?::00)?$/.test(value)) fail('预约时间格式无效', 400)
    if(Number(value.slice(3,5))%5!==0)fail('预约分钟须为5的倍数',400)
    return value.slice(0, 5)
  }
  const date = String(body.date || '')
  const parsed = new Date(date + 'T00:00:00Z')
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== date) fail('预约日期无效', 400)
  const phone = String(body.phone || body.contactPhone || '').trim()
  if (phone && !/^1\d{10}$/.test(phone)) fail('手机号格式无效', 400)
  const input = { room_id: String(body.roomId || ''), seat_id: body.seatId ? String(body.seatId) : null, date, start_time: time('start'), end_time: time('end'), participants: Number(body.participants ?? body.participantCount ?? 1), purpose: String(body.purpose || body.purposeCategory || '').trim(), phone: phone || null }
  if (input.start_time >= input.end_time) fail('结束时间必须晚于开始时间', 400)
  if (!Number.isInteger(input.participants) || input.participants < 1 || input.purpose.length > 500) fail('请填写有效人数和用途', 400)
  return input
}

async function lock(tx, id) {
  const old = await tx.get('booking_locks', id)
  await tx.put('booking_locks', { id, version: (old?.version || 0) + 1 })
}

function validateRoom(room, input, fail, groupBooking = false) {
  if (!room) fail('功能房不存在', 404)
  const type = canonical(room.type)
  if (room.booking_channel === 'counselor_only' || type === 'party_room') fail('该功能房需联系专项审核人预约', 400)
  const mode = require('./room-rules').resolve(room).bookingMode
  if (groupBooking && mode === 'personal') fail('该功能房仅接受个人预约', 400)
  if (!groupBooking && mode === 'group') fail('该功能房需通过组团预约入口', 400)
  if (type === 'study_room' && !groupBooking && input.participants !== 1) fail('个人预约只能选择一个座位', 400)
  let schedules = room.status_schedules || []
  if (typeof schedules === 'string') schedules = JSON.parse(schedules)
  const start = input.date + ' ' + input.start_time
  const end = input.date + ' ' + input.end_time
  const roomSchedule=require('./room-schedule')
  if (!roomSchedule.openOn(room,input.date)) fail('该星期功能房不开放预约',400)
  const applicable = roomSchedule.matching(room,start,end)
  if (applicable.some(row => row.status !== 'open')) fail('所选时段功能房不可预约', 400)
  if ((room.baseStatus || room.status) !== 'open') fail('所选时段功能房未开放', 400)
  if (room.open_start_time && input.start_time < room.open_start_time.slice(0, 5)) fail('早于功能房开放时间', 400)
  if (room.open_end_time && input.end_time > room.open_end_time.slice(0, 5)) fail('晚于功能房关闭时间', 400)
  if (Number(room.max_duration) > 0 && minutes(input.end_time) - minutes(input.start_time) > Number(room.max_duration)) fail('超出单次预约时长', 400)
  if (Number(room.capacity) > 0 && input.participants > Number(room.capacity)) fail('人数超出功能房容量', 400)
  if (type === 'study_room' && !input.seat_id) fail('自习室必须选择座位', 400)
  if (type !== 'study_room' && input.seat_id) fail('该功能房不能选择座位', 400)
  if (['media_room', 'competition_room', 'roadshow_space'].includes(type) && !input.purpose) fail('请填写预约用途', 400)
}

function validateOccupancy(room, input, rows, fail) {
  const held = rows.filter(row => ACTIVE.includes(row.status) && overlap(row, input))
  const type = canonical(room.type)
  if (['innovation_workshop', 'innovation', 'competition_room'].includes(type)) {
    if (!(Number(room.capacity) > 0)) fail('功能房容量尚未配置', 400)
    for (let minute = minutes(input.start_time); minute < minutes(input.end_time); minute++) {
      const occupancy = held.filter(row => minutes(row.start_time) <= minute && minutes(row.end_time) > minute).reduce((sum, row) => sum + Number(row.participants || 1), 0)
      if (occupancy + input.participants > Number(room.capacity)) fail('该时段剩余容量不足', 409)
    }
  } else if (held.some(row => type !== 'study_room' || (row.seat_ids || [row.seat_id]).some(id => (input.seat_ids || [input.seat_id]).some(selected => same(id, selected))))) fail('该时段已有预约', 409)
}

async function create(req, s, mutationId, groupBooking = false) {
  const user = s.requireUser(req)
  if (user.role !== 'student') s.fail('仅学生可以提交个人预约', 403)
  const input = inputFor(req.body, s.fail)
  const key = req.headers?.['idempotency-key'] || req.headers?.['x-idempotency-key']
  if (key && (typeof key !== 'string' || key.length > 128)) s.fail('重复提交标识无效', 400)
  const requestHash = hash(JSON.stringify(input))
  return s.store.transaction(async tx => {
    const previous = mutationId ? await accessible(req, s, tx, mutationId) : null
    if (previous && (!['pending', 'counselor_pending', 'approved'].includes(previous.status) || previous.group_id)) s.fail('当前预约无法修改', 409)
    if (previous && req.body.version !== undefined && Number(req.body.version) !== Number(previous.version || 1)) s.fail('预约状态已更新，请刷新', 409)
    if (previous && (!same(previous.room_id, input.room_id) || previous.date !== input.date)) s.fail('修改预约不能更换房间或日期', 400)
    await lock(tx, hash('user:' + user.id + ':' + input.date))
    await lock(tx, hash('room:' + input.room_id + ':' + input.date))
    const requestId = key ? hash(user.id + ':' + key) : null
    const existing = requestId && await tx.get('booking_requests', requestId)
    if (existing) {
      if (existing.request_hash !== requestHash) s.fail('相同提交标识不能用于不同预约', 409)
      return { ...await tx.get('reservations', existing.reservation_id), idempotent: true }
    }
    const freshUser = await tx.get('users', user.id)
    if (!freshUser || ['disabled', 'inactive'].includes(freshUser.status) || (freshUser.status === 'banned' && !freshUser.restricted_until)) s.fail('账号已停用', 403)
    const room = await tx.get('rooms', input.room_id)
    if(room)room.effectiveRules=await require('./room-rules').effective(tx,room)
    if (canonical(room?.type) === 'study_room' && groupBooking) {
      if (!req.invitationFlow || !Array.isArray(req.body.participantList)) s.fail('请填写每位参与人的座位', 400)
      const ids = req.body.participantList.map(person => person.seatId == null ? '' : String(person.seatId))
      if (ids.length !== input.participants || ids.some(id => !id) || new Set(ids).size !== ids.length) s.fail('每人须选择不同座位', 400)
      input.seat_ids = []
      for (const id of ids) {
        const seat = await tx.get('seats', id)
        if (!seat || !same(seat.room_id, room.id) || seat.status !== 'available') s.fail('座位不可用', 400)
        input.seat_ids.push(seat.id)
      }
      input.seat_id = input.seat_ids[0]
    }
    validateRoom(room, input, s.fail, groupBooking)
    input.room_id = room.id
    if (input.seat_id) {
      const seat = await tx.get('seats', input.seat_id)
      if (!seat || !same(seat.room_id, room.id) || seat.status !== 'available') s.fail('座位不可用', 400)
      input.seat_id = seat.id
      if (!input.seat_ids) input.seat_ids = [seat.id]
    }
    const now = clock()
    const credit = Number(freshUser.credit_score ?? 100)
    const configuration = (await tx.get('system_config', 'reservation'))?.value || {}
    const configuredAdvance = require('./room-rules').resolve(room, configuration).advanceDays
    const days = Math.min(configuredAdvance, credit >= 80 ? configuredAdvance : credit >= 60 ? 2 : credit >= 30 ? 1 : 0)
    const dailyLimit = credit >= 80 ? 3 : credit >= 60 ? 2 : 1
    const today = now.slice(0, 10)
    const advance = (Date.parse(input.date) - Date.parse(today)) / 86400000
    if (advance < 0 || advance > days || Date.parse(input.date+'T'+input.start_time+':00+08:00') < Date.now()+require('./room-rules').resolve(room,configuration).checkinBeforeMinutes*60000) s.fail('所选时间不在允许预约范围内', 400)
    if (credit < 60 && (input.start_time < (credit < 30 ? '09:00' : '08:00') || input.end_time > (credit < 30 ? '17:00' : '20:00'))) s.fail('当前信用分不允许预约该时段', 403)
    const personalRows = await tx.list('reservations', { user_id: user.id, date: input.date })
    const memberships = await tx.list('reservation_group_members', { user_id: user.id })
    for (const member of memberships.filter(item => ['confirmed','invited'].includes(item.status))) {
      const group = await tx.get('reservation_groups', member.group_id)
      const reservation = group && await tx.get('reservations', group.reservation_id)
      if (reservation && reservation.date === input.date && !personalRows.some(row => same(row.id, reservation.id))) personalRows.push(reservation)
    }
    const personal = personalRows.filter(row => !previous || !same(row.id, previous.id))
    if (personal.some(row => ACTIVE.includes(row.status) && overlap(row, input))) s.fail('该时段你已有预约', 409)
    if (personal.filter(row => QUOTA.includes(row.status) && canonical(row.room_type) === canonical(room.type)).length >= dailyLimit) s.fail('超出当天同类功能房预约次数', 400)
    const rows = (await tx.list('reservations', { room_id: room.id, date: input.date })).filter(row => !previous || !same(row.id, previous.id))
    validateOccupancy(room, input, rows, s.fail)
    const effectiveRules=require('./room-rules').resolve(room,configuration)
    const next = { ...previous, ...input, user_id: user.id, room_type: room.type, room_name: room.name, building_id: room.building_id || null, status: req.invitationFlow ? 'invitation_pending' : effectiveRules.requireCounselor ? 'counselor_pending' : effectiveRules.requireApproval ? 'pending' : 'approved', reservation_code: previous?.reservation_code || crypto.randomBytes(8).toString('hex'), created_at: previous?.created_at || new Date().toISOString(), updated_at: new Date().toISOString(), version: Number(previous?.version || 0) + 1 }
    const row = previous ? await tx.put('reservations', next) : await tx.insert('reservations', next)
    if (requestId) await tx.put('booking_requests', { id: requestId, request_hash: requestHash, reservation_id: row.id })
    if (!req.invitationFlow) await notify(tx, row, '预约已提交')
    if (['pending', 'counselor_pending'].includes(row.status)) {
      const applicant = await tx.get('users', row.user_id)
      await require('./push').notifyAdmins(tx, { kind: 'reservation_pending', short: '预约', applicant: applicant && (applicant.name || applicant.real_name), date: row.date, start: row.start_time, data: { reservationId: row.id } })
    }
    return { ...row, roomId: row.room_id, startTime: row.start_time, endTime: row.end_time, idempotent: false }
  })
}

async function notify(tx, row, title, options = {}) {
  // 审核结果/取消同时挂订阅消息意图，事务提交后由 push.flush 发送
  const pushable = ['approved', 'rejected', 'cancelled'].includes(row.status) && options.push !== false
  let push = {}
  if (pushable) {
    const owner = await tx.get('users', row.user_id)
    push = require('./push').attach('APPROVED', { applicant: owner && (owner.name || owner.real_name), room: row.room_name, date: row.date, start: row.start_time, end: row.end_time, result: row.status, remark: row.audit_remark || row.reject_reason || '' })
  }
  await tx.insert('notifications', { user_id: row.user_id, type: 'reservation_' + row.status, title, content: row.room_name + ' ' + row.date + ' ' + row.start_time, data: { reservationId: row.id }, is_read: 0, created_at: new Date().toISOString(), ...push })
}

async function handle(req, s) {
  const { method, path, query = {} } = req
  if (path.startsWith('/groups')) { const result = await require('./group-invitations').handle(req,s,{create,presentGroup,lock,hash,promoteWaitlist,validateRoom,validateOccupancy}); if(result !== undefined) return result; return groupRoutes(req,s) }
  if (path === '/reservation/waitlist' && method === 'POST') return joinWaitlist(req, s)
  // 我的候补队列：返回排队位次与同队列总数，供「我的预约」页展示
  if (path === '/reservation/waitlist' && method === 'GET') {
    const user = s.requireUser(req)
    const mine = (await s.store.list('reservation_waitlist', { user_id: user.id })).filter(row => row.status === 'waiting')
    const result = []
    for (const row of mine) {
      const queue = (await s.store.list('reservation_waitlist', { room_id: row.room_id, date: row.date }))
        .filter(item => item.status === 'waiting' && overlap(item, row))
        .sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)))
      const room = await s.store.get('rooms', row.room_id)
      result.push({ ...row, room_name: room ? room.name : '', position: queue.findIndex(item => same(item.id, row.id)) + 1, total: queue.length })
    }
    return result
  }
  const leaveQueue = path.match(/^\/reservation\/([^/]+)\/waitlist$/)
  if (leaveQueue && method === 'DELETE') {
    const user = s.requireUser(req)
    return s.store.transaction(async tx => {
      const queued = await tx.get('reservation_waitlist', leaveQueue[1])
      if (!queued || !same(queued.user_id, user.id)) s.fail('候补不存在或无权操作', 404)
      if (queued.status !== 'waiting') s.fail('候补状态已变更', 409)
      return tx.put('reservation_waitlist', { ...queued, status: 'cancelled', updated_at: new Date().toISOString() })
    })
  }
  if (method === 'POST' && path === '/reservation') return create(req, s)
  if (method === 'POST' && path === '/reservation/check-conflict') {
    s.requireUser(req)
    const input = inputFor(req.body, s.fail)
    const room = await s.store.get('rooms', input.room_id)
    validateRoom(room, input, s.fail)
    const rows = await s.store.list('reservations', { room_id: room.id, date: input.date })
    try { validateOccupancy(room, input, rows, s.fail); return { conflict: false, hasConflict: false } } catch (error) { if (error.status !== 409) throw error; return { conflict: true, hasConflict: true, message: error.message } }
  }
  const pendingPath = ['/audit/pending', '/audit/counselor/pending', '/reservation/pending', '/reservation/pending-count'].includes(path)
  if (method === 'GET' && (path === '/reservation' || pendingPath)) {
    const user = s.requireUser(req)
    if (pendingPath) s.requireAdmin(req)
    let rows = await s.store.list('reservations', user.role === 'student' ? { user_id: user.id } : {})
    rows = rows.filter(row => user.role === 'student' || scope(user, row))
    if (pendingPath) rows = rows.filter(row => approvalRoles(user).includes(row.status))
    if (String(query.actionable)==='1') { s.requireAdmin(req); rows=rows.filter(row=>approvalRoles(user).includes(row.status)) }
    if (query.status) rows = rows.filter(row => row.status === query.status)
    if (query.type === 'counselor') rows = rows.filter(row => row.status === 'counselor_pending')
    if (query.type === 'admin') rows = rows.filter(row => row.status === 'pending')
    if (query.date) rows = rows.filter(row => row.date === query.date)
    if (query.startDate) rows = rows.filter(row => row.date >= query.startDate)
    if (query.endDate) rows = rows.filter(row => row.date <= query.endDate)
    if (query.buildingId || query.keyword) {
      const filtered=[]
      for(const row of rows){
        if(query.buildingId){const room=await s.store.get('rooms',row.room_id);if(!same(room?.building_id??row.building_id,query.buildingId))continue}
        if(query.keyword){const owner=await s.store.get('users',row.user_id),room=await s.store.get('rooms',row.room_id),keyword=String(query.keyword).trim().toLowerCase();if(![owner?.real_name||owner?.name,owner?.student_no||owner?.student_id,room?.name||row.room_name].some(value=>String(value??'').toLowerCase().includes(keyword)))continue}
        filtered.push(row)
      }
      rows=filtered
    }
    if (query.roomId) rows = rows.filter(row => same(row.room_id, query.roomId))
    rows.sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)))
    if(query.sort==='start_asc') rows.sort((a,b)=>(a.date+' '+a.start_time).localeCompare(b.date+' '+b.start_time)||String(a.id).localeCompare(String(b.id)))
    if (path === '/reservation/pending-count') return { count: rows.length, total: rows.length }
    if(['userName','studentId','roomName','seatNumber','seatNo'].includes(query.sortBy)){
      const [users,rooms,seats]=await Promise.all(['users','rooms','seats'].map(collection=>s.store.list(collection)))
      const owners=new Map(users.map(row=>[String(row.id),row])),spaces=new Map(rooms.map(row=>[String(row.id),row])),places=new Map(seats.map(row=>[String(row.id),row]))
      rows=rows.map(row=>{const owner=owners.get(String(row.user_id)),room=spaces.get(String(row.room_id)),seat=places.get(String(row.seat_id));return {...row,userName:owner?.real_name||owner?.name||'',studentId:owner?.student_no||owner?.student_id||'',roomName:room?.name||row.room_name||'',seatNumber:seat?.seat_number||''}})
    }
    const page = s.paginate(rows, query)
    return { ...page, list: await Promise.all(page.list.map(row => presentReservation(row, s.store, user))) }
  }
  if (method === 'POST' && path === '/audit/batch') {
    s.requireAdmin(req)
    const ids = req.body.ids
    if (!Array.isArray(ids) || !ids.length || ids.length > 50 || !['approve', 'reject'].includes(req.body.action)) s.fail('批量审核参数无效', 400)
    return s.store.transaction(async tx => {
      const items = []
      for (const id of [...new Set(ids)]) items.push(await transition({ ...req, body: { ...req.body, version: undefined } }, s, tx, id, req.body.action))
      return { successCount: items.length, failedCount: 0, items }
    })
  }
  const rebook = path.match(/^\/reservation\/([^/]+)\/rebook$/)
  if (method === 'POST' && rebook) {
    const user = s.requireUser(req)
    const old = await accessible(req, s, s.store, rebook[1])
    if (user.role !== 'student') s.fail('仅学生可再次预约', 403)
    if (old.group_id) s.fail('组团预约请从组团入口重新发起', 400)
    const date = new Date(Date.parse(old.date) + 86400000).toISOString().slice(0, 10)
    const header = { ...req.headers, 'idempotency-key': req.headers?.['idempotency-key'] || 'rebook:' + old.id + ':' + date + ':' + user.id }
    return create({ ...req, headers: header, body: { roomId: old.room_id, seatId: old.seat_id, date, startTime: old.start_time, endTime: old.end_time, purpose: old.purpose, participants: old.participants } }, s)
  }
  const matched = path.match(/^\/(reservation|audit)\/([^/]+)(?:\/(approve|reject|trail))?$/)
  if (!matched) return undefined
  const [, kind, id, action] = matched
  if ((method === 'POST' || method === 'PUT') && ['approve', 'reject'].includes(action)) {
    s.requireAdmin(req)
    return s.store.transaction(tx => transition(req, s, tx, id, action))
  }
  if (kind !== 'reservation') return undefined
  if (method === 'PUT' && !action) {
    const old = await accessible(req, s, s.store, id)
    if (req.user.role !== 'student') s.fail('请由预约申请人修改', 403)
    const body = { roomId: old.room_id, date: old.date, startTime: old.start_time, endTime: old.end_time, seatId: old.seat_id, purpose: old.purpose, participants: old.participants, ...req.body }
    return create({ ...req, headers: {}, body }, s, id)
  }
  if (method === 'GET' && !action) {
    const row = await accessible(req, s, s.store, id)
    return presentReservation(row, s.store, req.user)
  }
  if (method === 'GET' && action === 'trail') {
    const row = await accessible(req, s, s.store, id)
    return s.store.list('reservation_audit_trail', { reservation_id: row.id })
  }
  if (method === 'DELETE' && !action) return s.store.transaction(async tx => {
    const row = await accessible(req, s, tx, id)
    if (['cancelled', 'rejected'].includes(row.status)) return row
    if (!['pending', 'counselor_pending', 'approved'].includes(row.status)) s.fail('当前状态不能取消', 409)
    const config = (await tx.get('system_config', 'reservation'))?.value || {}
    const cancelHours = Number.isFinite(Number(config.cancelBeforeHours)) ? Math.max(0, Number(config.cancelBeforeHours)) : 3
    if (req.user.role === 'student' && Date.parse(row.date + 'T' + row.start_time + ':00+08:00') - Date.now() < cancelHours * 3600000) s.fail('距离预约开始时间过近，不能取消', 400)
    await lock(tx, hash('room:' + row.room_id + ':' + row.date))
    const updated = { ...row, status: 'cancelled', version: Number(row.version || 1) + 1, updated_at: new Date().toISOString() }
    await tx.put('reservations', updated)
    // 本人取消只记站内；协助者/系统取消才推送，避免自己给自己发消息
    await notify(tx, updated, '预约已取消', { push: !same(req.user.id, updated.user_id) })
    if(updated.group_id){const group=await tx.get('reservation_groups',updated.group_id);if(group?.invitation_flow)await require('./group-invitations').message(tx,group,updated,'组团预约已取消','发起人已取消预约',true)}
    await promoteWaitlist(tx, updated, s)
    return updated
  })
  return undefined
}

async function accessible(req, s, tx, id) {
  const user = s.requireUser(req)
  const row = await tx.get('reservations', id)
  if (!row) s.fail('预约不存在', 404)
  const memberRead = req.method === 'GET' && row.group_id && (await tx.list('reservation_group_members',{group_id:row.group_id,user_id:user.id})).some(m=>m.status==='confirmed')
  if (user.role === 'student' ? !same(row.user_id, user.id) && !memberRead : !['admin', 'counselor', 'super_admin'].includes(user.role) || !scope(user, row)) s.fail('无权访问该预约', 403)
  return row
}

async function transition(req, s, tx, id, action) {
  const row = await accessible(req, s, tx, id)
  if (!approvalRoles(req.user).includes(row.status)) s.fail('该预约已处理或无权审核', 409)
  if(action==='approve'){const rules=await require('./room-rules').effective(tx,await tx.get('rooms',row.room_id)||{});if(require('./approval-expiry').expired(row,rules))s.fail('已超过签到截止时间，不能再通过审核',409)}
  if (row.group_id && action === 'approve') {
    const members = await tx.list('reservation_group_members', { group_id: row.group_id })
    if (members.filter(member => member.status === 'confirmed').length < 2) s.fail('组团至少需要2位成员后才可通过审批', 400)
  }
  if (req.body.version !== undefined && Number(req.body.version) !== Number(row.version || 1)) s.fail('预约状态已更新，请刷新', 409)
  const reason = String(req.body.reason || req.body.remark || '').trim()
  if (action === 'reject' && !reason) s.fail('请填写拒绝原因', 400)
  if (reason.length > 500) s.fail('批注过长', 400)
  const updated = { ...row, status: action === 'approve' ? 'approved' : 'rejected', reject_reason: action === 'reject' ? reason : null, audit_remark: reason, audit_admin_id: req.user.id, audited_at: new Date().toISOString(), version: Number(row.version || 1) + 1 }
  await tx.put('reservations', updated)
  await tx.insert('reservation_audit_trail', { reservation_id: row.id, actor_id: req.user.id, actor_role: req.user.role, action, remark: reason, created_at: new Date().toISOString() })
  await notify(tx, updated, action === 'approve' ? '预约已通过' : '预约未通过')
  // 组团预约的审批结果同步通知成员（发起人已由 notify 处理）
  if (updated.group_id) {
    const members = (await tx.list('reservation_group_members', { group_id: updated.group_id })).filter(member => member.status === 'confirmed' && !same(member.user_id, updated.user_id))
    const groupOwner = await tx.get('users', updated.user_id)
    const pushVars = { applicant: groupOwner && (groupOwner.name || groupOwner.real_name), room: updated.room_name, date: updated.date, start: updated.start_time, end: updated.end_time, result: updated.status, remark: updated.audit_remark || updated.reject_reason || '组团预约' }
    for (const member of members) await tx.insert('notifications', { user_id: member.user_id, type: 'reservation_' + updated.status, title: action === 'approve' ? '组团预约已通过' : '组团预约未通过', content: updated.room_name + ' ' + updated.date + ' ' + updated.start_time, data: { reservationId: updated.id }, is_read: 0, created_at: new Date().toISOString(), ...require('./push').attach('APPROVED', pushVars) })
  }
  if (action === 'reject') await promoteWaitlist(tx, updated, s)
  return updated
}

module.exports = { handle }
module.exports.promoteWaitlist = promoteWaitlist

async function presentGroup(group, tx, viewerId) {
  if(group.invitation_flow) return require('./group-invitations').present(group,tx,viewerId)
  const reservation = await tx.get('reservations', group.reservation_id)
  const members = (await tx.list('reservation_group_members', { group_id: group.id })).filter(row => row.status === 'confirmed')
  const creator=await tx.get('users',group.created_by)
  return { ...group, creatorName:creator?.real_name||creator?.name||'', roomId: reservation.room_id, roomName: reservation.room_name, buildingId: reservation.building_id, date: reservation.date, startTime: reservation.start_time, endTime: reservation.end_time, maxMembers: group.max_members, memberCount: members.length, status: ACTIVE.includes(reservation.status) ? members.length >= group.max_members ? 'full' : 'open' : 'closed', reservationStatus: reservation.status, reservationId: reservation.id, createdBy: group.created_by, isCreator: same(group.created_by, viewerId), isMember: members.some(row => same(row.user_id, viewerId)), members: members.map(row => ({ id: row.id, userId: row.user_id, status: row.status })) }
}

async function groupRoutes(req, s) {
  if (!req.path.startsWith('/groups')) return undefined
  const user = s.requireUser(req)
  if (req.path === '/groups' && req.method === 'POST') {
    if (user.role !== 'student') s.fail('仅学生可发起组团', 403)
    const title = String(req.body.title || req.body.name || '').trim()
    const maximum = Number(req.body.maxMembers || req.body.max_members)
    if (!title || title.length > 100 || !Number.isInteger(maximum) || maximum < 2 || maximum > 1000) s.fail('请填写组团名称及至少2人的人数上限', 400)
    return s.store.transaction(async tx => {
      const txServices = { ...s, store: { ...tx, transaction: callback => callback(tx) } }
      const reservation = await create({ ...req, headers: {}, body: { ...req.body, participants: maximum, purpose: title } }, txServices, null, true)
      const group = await tx.insert('reservation_groups', { name: title, title, description: String(req.body.description || '').slice(0, 500), max_members: maximum, reservation_id: reservation.id, created_by: user.id, created_at: new Date().toISOString() })
      await require('./push').notifyAdmins(tx, { kind: 'group_pending', short: '组团', applicant: user.name || user.real_name, data: { groupId: group.id } })
      await tx.put('reservations', { ...reservation, group_id: group.id })
      await tx.insert('reservation_group_members', { group_id: group.id, user_id: user.id, status: 'confirmed' })
      return presentGroup(group, tx, user.id)
    })
  }
  if (req.method === 'GET' && ['/groups/mine', '/groups/pending'].includes(req.path)) {
    const admin = req.path === '/groups/pending'
    if (admin) s.requireAdmin(req)
    const memberships = await s.store.list('reservation_group_members', { user_id: user.id })
    const result = []
    for (const group of await s.store.list('reservation_groups')) {
      const row = await s.store.get('reservations', group.reservation_id)
      if (!row) continue
      const query=req.query||{}
      if(admin){
        if(query.roomId&&!same(query.roomId,row.room_id)||query.date&&query.date!==row.date||query.status&&query.status!==row.status)continue
        if(query.keyword){const creator=await s.store.get('users',group.created_by);if(![group.title,group.name,creator?.real_name||creator?.name].some(value=>String(value??'').toLowerCase().includes(String(query.keyword).trim().toLowerCase())))continue}
      }
      if (admin ? scope(user, row) && approvalRoles(user).includes(row.status) : same(group.created_by, user.id) || memberships.some(member => same(member.group_id, group.id) && ['confirmed','invited','rejected'].includes(member.status))) result.push(await presentGroup(group, s.store, user.id))
    }
    return s.paginate(result, req.query)
  }
  const match = req.path.match(/^\/groups\/([^/]+)(?:\/(join|leave|approve|reject))?$/)
  if (!match) return undefined
  const [, id, action] = match
  return s.store.transaction(async tx => {
    const group = await tx.get('reservation_groups', id)
    if (!group) s.fail('组团不存在', 404)
    const row = await tx.get('reservations', group.reservation_id)
    if (!row) s.fail('组团预约不存在', 404)
    if (req.method === 'GET' && !action) {
      const detail = await presentGroup(group, tx, user.id)
      if (!detail.isMember && !(['admin', 'counselor', 'super_admin'].includes(user.role) && scope(user, row))) s.fail('无权查看该组团', 403)
      return detail
    }
    if (['approve', 'reject'].includes(action) && req.method === 'PUT') {
      s.requireAdmin(req)
      await transition(req, s, tx, row.id, action)
      return presentGroup(group, tx, user.id)
    }
    if (user.role !== 'student') s.fail('仅学生可以加入或退出组团', 403)
    await lock(tx, hash('user:' + user.id + ':' + row.date))
    await lock(tx, hash('group:' + group.id))
    if (req.method === 'POST' && action === 'join') {
      if (!ACTIVE.includes(row.status) || row.status === 'checked_in' || row.date + ' ' + row.start_time <= clock()) s.fail('当前组团不能加入', 409)
      const person = await tx.get('users', user.id)
      if (!person || ['disabled', 'inactive', 'banned'].includes(person.status)) s.fail('账号不可参与组团', 403)
      const score = Number(person.credit_score ?? 100)
      const rules=await require('./room-rules').effective(tx,await tx.get('rooms',row.room_id))
      const days = Math.min(rules.advanceDays,score >= 80 ? rules.advanceDays : score >= 60 ? 2 : score >= 30 ? 1 : 0)
      if ((Date.parse(row.date) - Date.parse(clock().slice(0, 10))) / 86400000 > days) s.fail('当前信用分不能加入该日期的组团', 403)
      if (score < 60 && (row.start_time < (score < 30 ? '09:00' : '08:00') || row.end_time > (score < 30 ? '17:00' : '20:00'))) s.fail('当前信用分不能加入该时段的组团', 403)
      const members = await tx.list('reservation_group_members', { group_id: group.id })
      if (members.some(member => same(member.user_id, user.id) && member.status === 'confirmed')) return presentGroup(group, tx, user.id)
      if (members.filter(member => member.status === 'confirmed').length >= group.max_members) s.fail('组团人数已满', 409)
      const personal = await tx.list('reservations', { user_id: user.id, date: row.date })
      const memberships = await tx.list('reservation_group_members', { user_id: user.id })
      for (const membership of memberships.filter(member => member.status === 'confirmed')) {
        const other = await tx.get('reservation_groups', membership.group_id)
        const reserved = other && await tx.get('reservations', other.reservation_id)
        if (reserved && reserved.date === row.date && !personal.some(item => same(item.id, reserved.id))) personal.push(reserved)
      }
      if (personal.some(item => ACTIVE.includes(item.status) && overlap(item, row))) s.fail('该时段你已有预约', 409)
      const limit = score >= 80 ? 3 : score >= 60 ? 2 : 1
      if (personal.filter(item => QUOTA.includes(item.status) && canonical(item.room_type) === canonical(row.room_type)).length >= limit) s.fail('超出每日同类预约次数', 400)
      await tx.insert('reservation_group_members', { group_id: group.id, user_id: user.id, status: 'confirmed' })
      // 组团进度通知：发起人收「新成员」，满员时全员收「已成团」
      const confirmed = (await tx.list('reservation_group_members', { group_id: group.id })).filter(row => row.status === 'confirmed')
      const progress = confirmed.length + '/' + group.max_members
      const at = new Date().toISOString()
      const full = confirmed.length >= group.max_members
      const creator = await tx.get('users', group.created_by)
      const pushVars = { group: group.title || group.name, full, max: group.max_members, owner: creator && (creator.name || creator.real_name) }
      if (!same(group.created_by, user.id)) await tx.insert('notifications', { user_id: group.created_by, type: 'group_join', title: '组团有新成员加入', content: pushVars.group + '：' + progress, data: { groupId: group.id }, is_read: 0, created_at: at, ...require('./push').attach('GROUP', pushVars) })
      if (full) for (const member of confirmed.filter(row => !same(row.user_id, user.id))) await tx.insert('notifications', { user_id: member.user_id, type: 'group_full', title: '组团已满员', content: pushVars.group + ' 已成团', data: { groupId: group.id }, is_read: 0, created_at: at, ...require('./push').attach('GROUP', pushVars) })
      return presentGroup(group, tx, user.id)
    }
    if (req.method === 'POST' && action === 'leave') {
      if (same(group.created_by, user.id)) s.fail('发起人请解散组团', 400)
      if (!ACTIVE.includes(row.status) || row.status === 'checked_in') s.fail('当前组团不能退出', 409)
      for (const member of await tx.list('reservation_group_members', { group_id: group.id, user_id: user.id })) await tx.remove('reservation_group_members', member.id)
      return presentGroup(group, tx, user.id)
    }
    if (req.method === 'DELETE' && !action) {
      if (!same(group.created_by, user.id)) s.fail('仅发起人可解散组团', 403)
      await handle({ ...req, path: '/reservation/' + row.id }, { ...s, store: { ...tx, transaction: callback => callback(tx) } })
      return presentGroup(group, tx, user.id)
    }
    return undefined
  })
}

async function joinWaitlist(req, s) {
  const user = s.requireUser(req)
  if (user.role !== 'student') s.fail('仅学生可以加入候补', 403)
  const input = inputFor({ ...req.body, purpose: req.body.purpose || '候补预约' }, s.fail)
  return s.store.transaction(async tx => {
    await lock(tx, hash('user:' + user.id + ':' + input.date))
    await lock(tx, hash('room:' + input.room_id + ':' + input.date))
    const person = await tx.get('users', user.id)
    if (!person || person.status !== 'active' || Number(person.credit_score ?? 100) < 60) s.fail('当前账号或信用分不允许候补', 403)
    if (input.date < clock().slice(0, 10) || input.date + ' ' + input.start_time <= clock() || Date.parse(input.date) - Date.parse(clock().slice(0, 10)) > (await require('./room-rules').effective(tx,await tx.get('rooms',input.room_id))).advanceDays * 86400000) s.fail('候补日期超出范围', 400)
    const room = await tx.get('rooms', input.room_id)
    validateRoom(room, input, s.fail)
    input.room_id = room.id
    if (input.seat_id) {
      const seat = await tx.get('seats', input.seat_id)
      if (!seat || !same(seat.room_id, room.id) || seat.status !== 'available') s.fail('座位不可用', 400)
      input.seat_id = seat.id
      if (!input.seat_ids) input.seat_ids = [seat.id]
    }
    const held = await tx.list('reservations', { room_id: room.id, date: input.date })
    let occupied = false
    try { validateOccupancy(room, input, held, s.fail) } catch (error) { if (error.status !== 409) throw error; occupied = true }
    if (!occupied) s.fail('当前时段仍可预约，请直接提交预约', 400)
    const id = hash('waitlist:' + user.id + ':' + JSON.stringify(input))
    const existing = await tx.get('reservation_waitlist', id)
    const row = existing?.status === 'waiting'
      ? existing
      : await tx.put('reservation_waitlist', { ...input, id, user_id: user.id, status: 'waiting', created_at: new Date().toISOString() })
    const queue = (await tx.list('reservation_waitlist', { room_id: row.room_id, date: row.date }))
      .filter(item => item.status === 'waiting' && overlap(item, row))
      .sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)))
    return { ...row, position: queue.findIndex(item => same(item.id, row.id)) + 1, total: queue.length }
  })
}

async function promoteWaitlist(tx, released, s) {
  const queue = (await tx.list('reservation_waitlist', { room_id: released.room_id, date: released.date }))
    .filter(row => row.status === 'waiting' && overlap(row, released)).sort((a, b) => a.created_at.localeCompare(b.created_at))
  for (const item of queue) {
    if (item.date + ' ' + item.start_time <= clock()) {
      await tx.put('reservation_waitlist', { ...item, status: 'expired', updated_at: new Date().toISOString() })
      const expiredOwner = await tx.get('users', item.user_id)
      await tx.insert('notifications', { user_id: item.user_id, type: 'waitlist_expired', title: '候补已过期', content: released.room_name + ' ' + item.date + ' ' + item.start_time, data: { waitlistId: item.id }, is_read: 0, created_at: new Date().toISOString(), ...require('./push').attach('WAITLIST', { applicant: expiredOwner && (expiredOwner.name || expiredOwner.real_name), room: released.room_name, date: item.date, start: item.start_time, expired: true }) })
      continue
    }
    const user = await tx.get('users', item.user_id)
    if (!user) continue
    const txServices = { ...s, store: { ...tx, transaction: callback => callback(tx) } }
    let reservation
    try {
      reservation = await create({ user: { ...user, role: 'student' }, headers: { 'idempotency-key': 'waitlist:' + item.id }, body: { roomId: item.room_id, seatId: item.seat_id, date: item.date, startTime: item.start_time, endTime: item.end_time, purpose: item.purpose, participants: item.participants } }, txServices)
    } catch (error) {
      if (!error.status || error.status >= 500) throw error
      continue
    }
    await tx.put('reservation_waitlist', { ...item, status: 'promoted', reservation_id: reservation.id, updated_at: new Date().toISOString() })
    await tx.insert('notifications', { user_id: item.user_id, type: 'waitlist_promoted', title: '候补递补成功', content: released.room_name + ' ' + item.date + ' ' + item.start_time, data: { reservationId: reservation.id }, is_read: 0, created_at: new Date().toISOString(), ...require('./push').attach('WAITLIST', { applicant: user.name || user.real_name, room: released.room_name, date: item.date, start: item.start_time }) })
  }
}
