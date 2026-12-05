const profileFields = require('./profile-fields')
const roomSchedule = require('./room-schedule')
const roomRules = require('./room-rules')
const ROOM_TYPES = new Set(['study_room', 'seminar_room', 'media_room', 'competition_room', 'roadshow_space', 'dance_room', 'reading_room', 'multi_purpose_hall', 'study_center', 'career_center', 'job_studio', 'innovation_workshop', 'party_room', 'national_defense_studio', 'mentor_room', 'psychology_room', 'tutor', 'data_room', 'other'])
const ACTIVE = ['invitation_pending', 'pending', 'counselor_pending', 'approved', 'checked_in']
const same = (a, b) => String(a) === String(b)
const dateToday = () => new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 10)
const pick = (body, fields) => Object.fromEntries(fields.filter(key => body[key] !== undefined).map(key => [key, body[key]]))
const roomStates = ['open', 'closed', 'maintenance', 'counselor_only']
function normalizeSchedules(value, s) {
  let rows = value || []
  if (typeof rows === 'string') { try { rows = JSON.parse(rows) } catch { s.fail('定时状态格式无效', 400) } }
  if (!Array.isArray(rows) || rows.length > 50) s.fail('定时安排最多50项', 400)
  const valid = value => {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2} ([01]\d|2[0-3]):[0-5]\d$/.test(value)) return false
    const date = new Date(value.replace(' ', 'T') + ':00Z')
    return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 16).replace('T', ' ') === value
  }
  rows = rows.map(row => {
    if (!row || !roomStates.includes(row.status) || !valid(row.startAt) || !valid(row.endAt) || row.startAt >= row.endAt) s.fail('定时状态的日期时间无效', 400)
    if (row.repeat !== undefined && !['once','weekly'].includes(row.repeat)) s.fail('定时安排重复方式无效',400)
    if (row.repeat === 'weekly') {
      if (!roomSchedule.validDays(row.weekdays) || !row.weekdays.length || row.startAt.slice(11) >= row.endAt.slice(11)) s.fail('每周安排须选择星期，结束时间须晚于开始时间',400)
      return {status:row.status,startAt:row.startAt,endAt:row.endAt,repeat:'weekly',weekdays:[...row.weekdays]}
    }
    return { status: row.status, startAt: row.startAt, endAt: row.endAt }
  }).sort((a, b) => a.startAt.localeCompare(b.startAt))
  for (let i=0;i<rows.length;i++) for(let j=0;j<i;j++) if(roomSchedule.overlaps(rows[i],rows[j])) s.fail('定时状态不能重叠',400)
  return rows
}
function schedules(room) { return typeof room.status_schedules === 'string' ? JSON.parse(room.status_schedules) : room.status_schedules || [] }
function currentStatus(room) { return roomSchedule.currentStatus(room) }
function bookingAllowed(room, date, startTime, endTime) {
  const start = date + ' ' + startTime, end = date + ' ' + endTime
  if (!roomSchedule.openOn(room,date)) return false
  const rows = roomSchedule.matching(room,start,end)
  if (rows.some(row => row.status !== 'open')) return false
  if ((room.baseStatus || room.status) === 'open') return true
  return false
}

function inScope(user, room) {
  return user && ['admin', 'super_admin', 'counselor', 'dorm_manager'].includes(user.role) && (user.role === 'super_admin' || user.scope_type === 'global' || (user.building_id && same(user.building_id, room.building_id)))
}

function policy(room) {
  const effective = room.effectiveRules || roomRules.resolve(room)
  const counselorOnly = room.type === 'party_room' || room.booking_channel === 'counselor_only' || room.status === 'counselor_only'
  const sharedCapacity = ['innovation_workshop', 'competition_room'].includes(room.type)
  return { counselorOnly, groupOnly: effective.bookingMode === 'group', bookingMode: effective.bookingMode, sharedCapacity,
    mode: counselorOnly ? 'counselor_only' : sharedCapacity ? 'shared_capacity' : room.type === 'study_room' ? 'seat' : 'exclusive' }
}

function presentRoom(room, buildings) {
  return { ...room, baseStatus: room.baseStatus || room.status, status: room.baseStatus || room.status, actualStatus: currentStatus(room), statusSchedules: schedules(room).filter(row => row.endAt > new Date(Date.now()+8*3600000).toISOString().slice(0,16).replace('T',' ')), building_name: buildings.find(item => same(item.id, room.building_id))?.name || '', location: [buildings.find(item => same(item.id, room.building_id))?.name, room.floor !== undefined && room.floor !== null ? room.floor + '楼' : ''].filter(Boolean).join(' ') || '位置未设置', bookingPolicy: policy(room) }
}

function validateRoom(body, existing, s) {
  const fields = ['name', 'type', 'building_id', 'floor', 'capacity', 'description', 'status', 'open_start_time', 'open_end_time', 'require_approval', 'require_counselor', 'image', 'location', 'booking_channel', 'latitude', 'longitude', 'max_duration', 'status_schedules', 'rule_overrides', 'booking_mode', 'facilities']
  const aliases = { buildingId: 'building_id', openStartTime: 'open_start_time', openEndTime: 'open_end_time', requireApproval: 'require_approval', requireCounselor: 'require_counselor' }
  const input = { ...body }
  for (const [camel, snake] of Object.entries(aliases)) if (input[camel] !== undefined) input[snake] = input[camel]
  const typeAliases={study:'study_room',seminar:'seminar_room',discussion:'seminar_room',shared_space:'seminar_room',competition:'competition_room',media:'media_room',roadshow:'roadshow_space',dance:'dance_room',multi_purpose:'multi_purpose_hall'}
  if (input.type) input.type=typeAliases[input.type]||input.type
  if (input.statusSchedules !== undefined) input.status_schedules = input.statusSchedules
  const room = { status: 'open', capacity: 1, open_start_time: '08:00', open_end_time: '23:00', require_approval: existing?.require_approval ?? existing?.need_audit ?? ((input.type || existing?.type) !== 'study_room'), ...existing, ...pick(input, fields) }
  if (!String(room.name || '').trim() || String(room.name).length > 100) s.fail('请填写有效房间名称', 400)
  if (!ROOM_TYPES.has(room.type)) s.fail('功能房类型无效', 400)
  if (!Number.isInteger(Number(room.capacity)) || Number(room.capacity) < 1 || Number(room.capacity) > 10000) s.fail('功能房容量无效', 400)
  if (room.floor !== undefined && (!Number.isInteger(Number(room.floor)) || Number(room.floor)<1 || Number(room.floor)>30)) s.fail('楼层须为1至30的整数',400)
  if (room.floor !== undefined) room.floor=Number(room.floor)
  if (!['open', 'closed', 'maintenance', 'counselor_only'].includes(room.status)) s.fail('房间状态无效', 400)
  if (![room.open_start_time, room.open_end_time].every(value => /^([01]\d|2[0-3]):[0-5]\d(:00)?$/.test(value)) || room.open_start_time >= room.open_end_time) s.fail('开放时间无效', 400)
  if (input.require_approval !== undefined) room.need_audit = !!input.require_approval
  if (input.require_counselor !== undefined) room.need_counselor_audit = !!input.require_counselor
  if (!['personal','group','both'].includes(room.booking_mode || 'both')) s.fail('预约方式无效',400)
  if (input.rule_overrides !== undefined) {
    if (!input.rule_overrides || typeof input.rule_overrides !== 'object' || Array.isArray(input.rule_overrides)) s.fail('房间规则无效',400)
    for (const [key,value] of Object.entries(input.rule_overrides)) {
      if(key==='checkinMethods'){if(!roomRules.validCheckinMethods(value))s.fail('签到方式须选择二维码或拍照',400);continue}
      if(key==='openWeekdays'){if(!roomSchedule.validDays(value))s.fail('开放星期无效',400);continue}
      if (!Object.hasOwn(roomRules.DEFAULTS,key) || !Number.isInteger(value) || value < (key==='invitationMinutes'?1:0) || value > (key==='advanceDays'?365:1440)) s.fail('房间规则范围无效',400)
    }
  }
  if (typeof room.facilities==='string') room.facilities=room.facilities.split(',').map(x=>x.trim()).filter(Boolean)
  if (room.facilities !== undefined && (!Array.isArray(room.facilities) || room.facilities.length>30 || room.facilities.some(x=>typeof x!=='string'||!x.trim()||x.length>100))) s.fail('设施须为有效名称列表',400)
  room.capacity = Number(room.capacity)
  room.status_schedules = normalizeSchedules(room.status_schedules, s)
  if (room.max_duration !== undefined && (!Number.isInteger(Number(room.max_duration)) || Number(room.max_duration) < 30 || Number(room.max_duration) > 1440)) s.fail('预约时长无效', 400)
  return room
}

async function timeline(room, req, s) {
  const date = req.query.date
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date || '')) s.fail('请选择有效日期', 400)
  const seats = (await s.store.list('seats', { room_id: room.id })).filter(item => item.status !== 'disabled')
  const rows = (await s.store.list('reservations', { room_id: room.id, date })).filter(row => ACTIVE.includes(row.status) || row.status === 'completed')
  const minutes = time => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5))
  const clock = value => String(Math.floor(value / 60)).padStart(2, '0') + ':' + String(value % 60).padStart(2, '0')
  const slots = []
  const roomPolicy = policy(room)
  for (let minute = minutes(room.open_start_time || '08:00'); minute + 30 <= minutes(room.open_end_time || '23:00'); minute += 30) {
    const start = clock(minute), end = clock(minute + 30)
    const history = rows.filter(row => row.start_time < end && row.end_time > start)
    const conflicts = history.filter(row => row.status !== 'completed')
    const available = bookingAllowed(room, date, start, end) && !roomPolicy.counselorOnly
    const visible = row => req.user && (same(req.user.id, row.user_id) || inScope(req.user, room))
    const seatStatuses = seats.map(seat => {
      const conflict = conflicts.find(row => (row.seat_ids || [row.seat_id]).some(id => same(id, seat.id)))
      return { seatId: seat.id, seatNumber: seat.seat_number, row: seat.row_num, col: seat.col_num,
        status: !available || seat.status !== 'available' ? 'unavailable' : !conflict ? 'available' : req.user && same(req.user.id, conflict.user_id) ? 'myReservation' : conflict.status === 'checked_in' ? 'checked_in' : 'occupied' }
    })
    let peak = 0
    for (let m = minute; m < minute + 30; m++) peak = Math.max(peak, conflicts.filter(row => minutes(row.start_time) <= m && minutes(row.end_time) > m).reduce((sum, row) => sum + Number(row.participants || 1), 0))
    const count = roomPolicy.mode === 'seat' ? seatStatuses.filter(seat => seat.status === 'available').length : roomPolicy.sharedCapacity ? Math.max(0, room.capacity - peak) : conflicts.length ? 0 : room.capacity
    const mine = conflicts.find(row => visible(row) && req.user && same(req.user.id, row.user_id))
    slots.push({ time: start, endTime: end, status: !available ? 'unavailable' : conflicts.some(row=>row.status==='checked_in') ? 'checked_in' : history.length ? 'occupied' : 'available', availableCount: available ? count : 0,
      totalCount: roomPolicy.mode === 'seat' ? seats.length : room.capacity, seats: seatStatuses, reservationIds: history.filter(visible).map(row => row.id), reservationId: mine?.id || null })
  }
  return { roomId: room.id, roomName: room.name, roomType: room.type, date, timeline: slots, openStartTime: room.open_start_time, openEndTime: room.open_end_time, bookingPolicy: roomPolicy, maxDuration: room.max_duration, hasSeats: roomPolicy.mode === 'seat' && seats.length > 0 }
}

async function handle(req, s) {
  if(req.path==='/user/list'&&req.method==='GET') {
    const admin=s.requireAdmin(req),q=req.query||{}
    const rows=(await s.store.list('users')).filter(u=>inScope(admin,u)&&(!q.status||u.status===q.status)&&(!q.keyword||[u.name,u.real_name,u.student_no,u.student_id].some(v=>String(v||'').includes(String(q.keyword)))))
    await s.store.insert('operation_logs',{admin_id:admin.id,action:'user_list',remark:'查看管理范围内预约者资料',created_at:new Date().toISOString()})
    return s.paginate(rows.sort((a,b)=>String(b.created_at).localeCompare(String(a.created_at))).map(u=>({...pick(u,['id','nickname','name','real_name','student_id','student_no','phone','email','college','major','grade','credit_score','status','created_at','building_id','restricted_until']),real_name:u.real_name||u.name||'',student_no:u.student_no||u.student_id||'',student_id:u.student_id||u.student_no||''})),q)
  }
  if(['/rules','/help'].includes(req.path)&&req.method==='GET') return require('./help-content').read(req,s)

  if (/^\/admin\/managers(?:\/[^/]+)?$/.test(req.path)) {
    s.requireSuper(req)
    if(req.path.split('/')[3]?.startsWith('student-'))s.fail('协助者编号无效',400)
    return handle({ ...req, path:req.path.replace('/admin/managers','/admin/accounts'), query:{...req.query,accountType:'manager'}, body:{...req.body,accountType:'manager'} },s)
  }
  if(req.path==='/admin/operation-logs'&&req.method==='GET') {
    s.requireSuper(req)
    const q=req.query||{},admins=await s.store.list('admins')
    const rows=[]
    for(const r of (await s.store.list('operation_logs')).sort((a,b)=>String(b.created_at).localeCompare(String(a.created_at)))){
      if(q.adminId&&!same(q.adminId,r.admin_id)||q.startDate&&new Date(Date.parse(r.created_at)+8*3600000).toISOString().slice(0,10)<q.startDate||q.endDate&&new Date(Date.parse(r.created_at)+8*3600000).toISOString().slice(0,10)>q.endDate)continue
      const view=await require('./log-presenter')(r,s.store,admins)
      if(q.operator&&!view.operatorName.includes(q.operator)||q.category&&view.actionCategory!==q.category)continue
      if(q.action && view.actionCategory!==q.action && r.action!==q.action)continue
      rows.push(view)
    }
    return s.paginate(rows,q)
  }

  const { method, path, query = {}, body = {} } = req
  if (path === '/admin/seats/batch' || /^\/admin\/seats\/[^/]+$/.test(path)) {
    s.requireSuper(req)
    if (method === 'POST' && path === '/admin/seats/batch') {
      const count = Number(body.count ?? Number(body.rows)*Number(body.cols)), start = Number(body.startNumber || 1), width = Number(body.rowSize || body.cols || 10)
      if (![count, start, width].every(Number.isInteger) || count < 1 || count > 100 || start < 1 || width < 1 || width > 100) s.fail('每次最多创建100个座位，数量和编号须为正整数', 400)
      return s.store.transaction(async tx => {
        const room = await tx.get('rooms', body.roomId)
        if (!room || room.type !== 'study_room') s.fail('请选择自习室', 400)
        const old = await tx.list('seats', { room_id: room.id })
        if(!Number.isInteger(Number(room.capacity))||old.length+count>Number(room.capacity))s.fail('新增后座位总数不能超过功能房容量，请先调整容量',409)
        if (old.some(seat => Number(seat.seat_number) >= start && Number(seat.seat_number) < start + count)) s.fail('座位号已存在', 409)
        for (let i = 0; i < count; i++) await tx.insert('seats', { room_id: room.id, seat_number: String(start + i), row_num: Math.floor(i / width) + 1, col_num: i % width + 1, status: 'available', has_power: false })
        await tx.put('rooms', { ...room, seats_updated_at: new Date().toISOString() })
        return null
      })
    }
    if (!['PUT', 'DELETE'].includes(method) || path.endsWith('/batch')) return undefined
    return s.store.transaction(async tx => {
      const row = await tx.get('seats', path.split('/')[3])
      if (!row) s.fail('座位不存在', 404)
      const changes = {}
      const aliases = { seatNumber: 'seat_number', rowNum: 'row_num', colNum: 'col_num', hasPower: 'has_power', status: 'status' }
      for (const [key, column] of Object.entries(aliases)) if (body[key] !== undefined) changes[column] = body[key]
      if (changes.has_power !== undefined && typeof changes.has_power !== 'boolean') s.fail('电源状态无效',400)
      if (method === 'DELETE') changes.status = 'disabled'
      if (changes.status && !['available', 'maintenance', 'disabled'].includes(changes.status)) s.fail('座位状态无效', 400)
      for (const key of ['row_num', 'col_num']) if (changes[key] !== undefined && (!Number.isInteger(Number(changes[key])) || Number(changes[key]) < 1)) s.fail('座位行列无效', 400)
      if (changes.seat_number !== undefined && (!String(changes.seat_number).trim() || String(changes.seat_number).length > 20)) s.fail('座位号无效', 400)
      const reservations = await tx.list('reservations', { room_id: row.room_id })
      if (changes.status && changes.status !== 'available' && reservations.some(item => (item.seat_ids || [item.seat_id]).some(id => same(id, row.id)) && ACTIVE.includes(item.status))) s.fail('座位有有效预约，无法停用', 409)
      const others = await tx.list('seats', { room_id: row.room_id })
      if (changes.seat_number !== undefined && others.some(seat => !same(seat.id, row.id) && same(seat.seat_number, changes.seat_number))) s.fail('座位号已存在', 409)
      await tx.put('seats', { ...row, ...changes })
      return null
    })
  }
  if (path === '/admin/accounts/batch-action' && method === 'POST') return require('./account-bulk').handle(req,s)
  if (path === '/admin/rooms/import' && method === 'POST') return require('./room-import').handle(req,s)
  if (path === '/admin/rooms/import-preview' && method === 'POST') return require('./room-import-preview').handle(req,s)
  if (/^\/admin\/rooms\/[^/]+\/status-preview$/.test(path) && method === 'POST') {
    s.requireSuper(req)
    const previous=await s.store.get('rooms',path.split('/')[3])
    if(!previous)s.fail('功能房不存在',404)
    return require('./maintenance').preview(s.store,validateRoom(body,previous,s),previous)
  }
  if (path === '/admin/accounts' || /^\/admin\/accounts\/[^/]+(?:\/(?:archive|restore))?$/.test(path)) {
    s.requireSuper(req)
    const bcrypt = require('bcryptjs')
    const accountType = body.accountType || query.accountType || 'manager'
    const rawId = path.split('/')[3]
    const action = path.split('/')[4]
    const student = rawId ? rawId.startsWith('student-') : accountType === 'student'
    const collection = student ? 'users' : 'admins'
    const id = rawId?.replace(/^(student|admin)-/, '')
    const buildings=await s.store.list('buildings')
    const initialized=await s.store.get('settings','initialized')
    const present = row => ({ ...profileFields.present(row), dormRoom:row.dorm_room||'', buildingName:buildings.find(b=>same(b.id,row.building_id))?.name||'', scopeLabel:row.role==='super_admin'||row.scope_type==='global'?'全院':buildings.find(b=>same(b.id,row.building_id))?.name||'未分配楼栋',lastLoginAt:row.last_login_at||row.lastLoginAt||null, id: (student ? 'student-' : 'admin-') + row.id, rawId: row.id, accountType: student ? 'student' : 'manager', username: row.username || row.student_no,
      realName: row.real_name || row.name || '', name: row.name || row.real_name || '', role: row.role, buildingId: row.building_id, scopeType: row.scope_type, phone: row.phone || '', status: row.deleted_at ? 'deleted' : row.status, accountStatus: row.status, deletedAt: row.deleted_at || null, studentNo: row.student_no, studentId: row.student_id, creditScore: row.credit_score, createdAt: row.created_at || row.createdAt || ([900001,900002].includes(Number(row.id))?initialized?.initialized_at:null) || null })
    if (method === 'GET' && !rawId) {
      const rows = (await s.store.list(collection)).filter(row => (query.status === 'deleted' ? !!row.deleted_at : !row.deleted_at) && (!query.role || row.role === query.role) && (!query.status || query.status === 'deleted' || (query.status === 'inactive' ? ['disabled','banned','inactive'].includes(row.status) : row.status === query.status)) && (!query.keyword || [row.username, row.name, row.real_name, row.student_no, row.student_id].join(' ').includes(String(query.keyword))))
      return s.paginate(rows.map(present), query)
    }
    if (!['POST', 'PUT', 'DELETE'].includes(method)) return undefined
    if (!student && body.password && (String(body.password).length < 12 || String(body.password).length > 72)) s.fail('口令须为12至72个字符', 400)
    if (student && body.cardNo !== undefined && !/^\d{6}$/.test(String(body.cardNo))) s.fail('学生核验码须为6位数字', 400)
    const credential = student ? body.cardNo : body.password
    const hash = credential ? await bcrypt.hash(String(credential), 12) : null
    return s.store.transaction(async tx => {
      const existing = id ? await tx.get(collection, id) : null
      if (id && !existing) s.fail('账号不存在', 404)
      const now = new Date().toISOString()
      const audit = async (name,targetId=rawId) => tx.insert('operation_logs', {admin_id:req.user.id,action:name,target_id:targetId,created_at:now})
      const guard = async () => {
        if (!student && same(existing.id, req.user.id)) s.fail('不能停用或删除当前登录账号', 400)
        if (!student && existing.role === 'super_admin' && existing.status === 'active' && !(await tx.list('admins')).some(row => !same(row.id,id) && row.role === 'super_admin' && row.status === 'active' && !row.deleted_at)) s.fail('必须保留至少一个启用的超级管理员',409)
      }
      if (action) {
        if (action === 'archive' && method === 'DELETE') {
          await guard()
          if (student) {
            const reservations = await tx.list('reservations')
            const members = await tx.list('reservation_group_members',{user_id:existing.id})
            const groups = await tx.list('reservation_groups')
            if (reservations.some(row => ACTIVE.includes(row.status) && (same(row.user_id,existing.id) || members.some(member => ['confirmed','invited'].includes(member.status) && groups.some(group => same(group.id,member.group_id) && same(group.reservation_id,row.id)))))) s.fail('账号仍有有效预约或组团，请先处理后再删除',409)
          }
          await tx.put(collection,{...existing,status:'disabled',deleted_at:now,updated_at:now,auth_version:Number(existing.auth_version||0)+1})
          await audit('account.archive')
          return null
        }
        if (action === 'restore' && method === 'POST') {
          if (!existing.deleted_at) s.fail('账号不在回收站',409)
          const restored = await tx.put(collection,{...existing,status:'disabled',deleted_at:null,updated_at:now,auth_version:Number(existing.auth_version||0)+1})
          await audit('account.restore')
          return present(restored)
        }
        return undefined
      }
      if (existing?.deleted_at) s.fail('请先从回收站恢复账号',409)
      if (method === 'DELETE') {
        await guard()
        // Disable accounts to retain reservation and approval history.
        await tx.put(collection, { ...existing, status: student ? 'banned' : 'disabled', auth_version:Number(existing.auth_version||0)+1, updated_at: now })
        await audit('account.disable')
        return null
      }
      const role = student ? 'student' : body.role || existing?.role || 'admin'
      if (!['student', 'admin', 'super_admin', 'counselor', 'dorm_manager'].includes(role)) s.fail('角色无效', 400)
      if (role === 'student' && !student) s.fail('请选择学生账号类型', 400)
      const username = String((student ? body.studentNo ?? body.studentId ?? body.username : body.username) ?? existing?.username ?? existing?.student_no ?? '').trim()
      if (!username || username.length > 80) s.fail('账号须为1至80个字符', 400)
      if (!id && !hash) s.fail('请设置初始口令', 400)
      if ((await tx.list(collection)).some(row => !same(row.id, id) && [row.username,row.student_no,row.student_id].some(value => value != null && String(value).trim() === username))) s.fail('账号已存在', 409)
      if (!student && existing && same(existing.id,req.user.id) && username !== existing.username) s.fail('不能修改当前登录账号的登录名',400)
      if (existing && ((body.status && body.status !== 'active') || existing.role === 'super_admin' && role !== 'super_admin')) await guard()
      const buildingId = body.buildingId === undefined ? existing?.building_id || null : body.buildingId
      if (buildingId && !await tx.get('buildings', String(buildingId))) s.fail('楼栋不存在', 400)
      const scopeType = ['super_admin','counselor'].includes(role) ? 'global' : body.scopeType || existing?.scope_type || 'building'
      if (!student && !['building', 'global'].includes(scopeType)) s.fail('数据范围无效', 400)
      if (!student && scopeType === 'building' && !buildingId) s.fail('请选择负责楼栋', 400)
      const profileUpdate=profileFields.normalize(body,s.fail)
      const record = { ...existing, ...profileUpdate, username, role, real_name: String(body.realName === undefined ? existing?.real_name || '' : body.realName).slice(0, 100),
        building_id: buildingId, scope_type: student ? undefined : scopeType, phone: profileUpdate.phone ?? existing?.phone ?? '',
        status: body.status || existing?.status || 'active', updated_at: now }
      if (!['active', 'disabled', 'banned', 'restricted'].includes(record.status)) s.fail('账号状态无效', 400)
      if (hash) record[student ? 'card_hash' : 'password_hash'] = hash
      if (existing && (username !== existing.username || role !== existing.role || record.status !== existing.status || hash)) record.auth_version = Number(existing.auth_version||0)+1
      if (student) { record.student_id = username; record.student_no = username; record.name = record.real_name; record.credit_score = existing?.credit_score ?? 100; delete record.scope_type }
      const saved = id ? await tx.put(collection, record) : await tx.insert(collection, { ...record, created_at: now })
      await audit(id ? 'account.update' : 'account.create',(student?'student-':'admin-')+saved.id)
      return present(saved)
    })
  }
  if (/^\/admin\/(rooms|buildings)(\/[^/]+)?(\/seats)?$/.test(path)) {
    s.requireAdmin(req)
    const [, name, id, suffix] = path.match(/^\/admin\/(rooms|buildings)(?:\/([^/]+))?(\/(?:seats))?$/)
    const collection = name
    if (method === 'GET') {
      let rows = await s.store.list(collection)
      if (name === 'rooms') rows = rows.filter(room => inScope(req.user, room))
      else if (req.user.role !== 'super_admin' && req.user.scope_type !== 'global') rows = rows.filter(row => same(row.id, req.user.building_id))
      if (!id) {
        if (name === 'buildings') {const rooms=await s.store.list('rooms');return rows.map(row=>({...row,status:row.status||'active',room_count:rooms.filter(room=>same(room.building_id,row.id)).length}))}
        const buildings = await s.store.list('buildings')
        rows = rows.filter(row => (!query.buildingId || same(row.building_id, query.buildingId)) && (!query.type || row.type === query.type) && (!query.status || (row.baseStatus || row.status) === query.status) && (!query.keyword || [row.name,row.description].join(' ').toLowerCase().includes(String(query.keyword).trim().toLowerCase())))
        return s.paginate(await Promise.all(rows.map(async room => presentRoom({...room,effectiveRules:await roomRules.effective(s.store,room)}, buildings))), query)
      }
      const row = rows.find(item => same(item.id, id))
      if (!row) s.fail('记录不存在或无权访问', 404)
      if (suffix) return s.store.list('seats', { room_id: row.id })
      return name === 'rooms' ? presentRoom({...row,effectiveRules:await roomRules.effective(s.store,row),defaultRules:await roomRules.effective(s.store,{...row,rule_overrides:{}})}, await s.store.list('buildings')) : row
    }
    s.requireSuper(req)
    if (!['POST', 'PUT', 'DELETE'].includes(method) || suffix) return undefined
    return s.store.transaction(async tx => {
      const existing = id ? await tx.get(collection, id) : null
      if (id && !existing) s.fail('记录不存在', 404)
      if (method === 'DELETE') {
        if (name === 'rooms' && (await tx.list('reservations', { room_id: existing.id })).some(row => ACTIVE.includes(row.status))) s.fail('房间有有效预约，无法删除', 409)
        if (name === 'buildings' && (await tx.list('rooms', { building_id: existing.id })).length) s.fail('楼栋内仍有房间', 409)
        await tx.remove(collection, id)
        return null
      }
      if(name === 'rooms' && existing && body.capacity !== undefined && (await tx.list('seats',{room_id:existing.id})).length > Number(body.capacity)) s.fail('容量不能低于已有座位数，请先减少座位',409)
      const record = name === 'rooms' ? validateRoom(body, existing || {}, s) : { ...existing, ...pick(body, ['name', 'description', 'sort_order', 'code', 'floors', 'address', 'contactPhone', 'status']) }
      if(name==='rooms' && existing && body.previewToken){const current=await require('./maintenance').preview(tx,record,existing);if(current.previewToken!==body.previewToken)s.fail('预约数据已变化，请重新预览后确认',409)}
      if (name === 'rooms' && existing && (body.statusSchedules !== undefined || body.status_schedules !== undefined)) await tx.insert('operation_logs',{admin_id:req.user.id,action:'room_schedule_update',room_id:existing.id,previous_schedules:schedules(existing),next_schedules:body.statusSchedules ?? body.status_schedules,created_at:new Date().toISOString()})
      if(name==='buildings'){
        if(record.floors!==undefined&&(!Number.isInteger(record.floors)||record.floors<1||record.floors>30))s.fail('楼层数须为1至30的整数',400)
        if(record.status!==undefined&&!['active','inactive'].includes(record.status))s.fail('楼栋状态无效',400)
        record.status=record.status||'active'
      }
      if (!String(record.name || '').trim()) s.fail('名称不能为空', 400)
      if (name === 'rooms' && (await tx.list('rooms')).some(row => !same(row.id,id) && same(row.building_id,record.building_id) && String(row.name).trim() === String(record.name).trim())) s.fail('该楼栋已有同名房间',409)
      if (name === 'rooms') record.name=String(record.name).trim()
      if (name === 'rooms' && !await tx.get('buildings', String(record.building_id))) s.fail('楼栋不存在', 400)
      const initialSeats=body.initialSeats
      if (initialSeats !== undefined) {
        if (name!=='rooms' || id) s.fail('初始座位仅可在新增功能房时填写',400)
        if (!Array.isArray(initialSeats) || initialSeats.length>record.capacity || initialSeats.length>1000) s.fail('初始座位数量不能超过房间容量或1000个',400)
        const numbers=new Set(),positions=new Set()
        for(const seat of initialSeats){
          if(!seat||typeof seat!=='object'||typeof seat.seatNumber!=='string'||!seat.seatNumber.trim()||seat.seatNumber.length>30||!Number.isInteger(seat.rowNum)||seat.rowNum<1||!Number.isInteger(seat.colNum)||seat.colNum<1||typeof seat.hasPower!=='boolean')s.fail('请填写有效座位编号、行列和电源选项',400)
          const number=seat.seatNumber.trim(),position=seat.rowNum+':'+seat.colNum
          if(numbers.has(number)||positions.has(position))s.fail('座位编号和位置不能重复',400)
          numbers.add(number);positions.add(position)
        }
      }
      record.updated_at = new Date().toISOString()
      const saved=id ? await tx.put(collection, record) : await tx.insert(collection, { ...record, created_at: record.updated_at })
      if(name==='rooms' && initialSeats?.length) for(const seat of initialSeats) await tx.insert('seats',{room_id:saved.id,seat_number:seat.seatNumber.trim(),seat_no:seat.seatNumber.trim(),row_num:seat.rowNum,col_num:seat.colNum,has_power:seat.hasPower,status:'available',created_at:record.updated_at})
      if(name==='rooms')await require('./maintenance').reconcile(tx,saved,s)
      return saved
    })
  }

  if (method === 'GET' && (path === '/room' || path.startsWith('/room/'))) {
    if (path === '/room/announcements') return (await s.store.list('announcements')).filter(row => ['active','published'].includes(row.status)).sort((a,b)=>Number(b.isTop||0)-Number(a.isTop||0)||String(b.created_at).localeCompare(String(a.created_at)))
    if (path === '/room/stats') {
      const [rooms, buildings] = await Promise.all([s.store.list('rooms'),s.store.list('buildings')])
      return { total: rooms.length, open: rooms.filter(row => row.status === 'open').length, buildings: buildings.length }
    }
    if (path === '/room' || /^\/room\/(type|building)\/[^/]+$/.test(path)) {
      const [rawRooms, buildings, defaults] = await Promise.all([s.store.list('rooms'),s.store.list('buildings'),s.store.get('system_config','reservation')])
      const rooms = rawRooms.map(room=>({...room,effectiveRules:roomRules.resolve(room,defaults?.value||{})}))
      const segments = path.split('/')
      return rooms.filter(row => (!query.type || row.type === query.type) && (!query.buildingId || same(row.building_id, query.buildingId)) && (!query.status || row.status === query.status) && (!query.keyword || [row.name,row.description].join(' ').toLowerCase().includes(String(query.keyword).trim().toLowerCase())) && (segments[2] !== 'type' || row.type === segments[3]) && (segments[2] !== 'building' || same(row.building_id, segments[3]))).map(row => presentRoom(row, buildings))
    }
    const match = path.match(/^\/room\/([^/]+)(?:\/(seats|timeline))?$/)
    if (!match) return undefined
    const rawRoom = await s.store.get('rooms',match[1])
    if (!rawRoom) s.fail('功能房不存在', 404)
    const room = {...rawRoom,effectiveRules:await roomRules.effective(s.store,rawRoom)}
    if (match[2] === 'timeline') return timeline(room, req, s)
    const seats = await s.store.list('seats', { room_id: room.id })
    if (match[2] === 'seats') return seats
    return { ...presentRoom(room, await s.store.list('buildings')), seat_total: seats.length, seat_available: seats.filter(seat => seat.status === 'available').length }
  }

  // 读取账号下真实选用的订阅消息模板（先云调用，失败回退 HTTP API）
  if (path === '/admin/push/templates' && method === 'GET') {
    s.requireSuper(req)
    try {
      const result = await s.cloud.openapi.subscribeMessage.getTemplateList({ offset: 0, count: 30 })
      const list = (result && result.data) || []
      return list.map(item => {
        const content = String(item.content || '')
        const keywords = content.split('\n').map(line => {
          const m = line.match(/\{\{([^}]+)\}\}/)
          return m ? { key: m[1].replace(/\.DATA$/, ''), label: line.split(':')[0].trim() } : null
        }).filter(Boolean)
        return { templateId: item.priTmplId, title: item.title, type: item.type, keywords, channel: 'cloud' }
      })
    } catch (error) {
      try {
        const list = await require('./wechat').listTemplates()
        return list.map(item => ({ ...item, channel: 'http' }))
      } catch (fallbackError) {
        return { error: String(fallbackError.errCode || ''), message: String(fallbackError.message || '').slice(0, 200) }
      }
    }
  }

  // 关键词核对：把代码里的字段顺序与微信侧真实模板逐项比对
  if (path === '/admin/push/verify' && method === 'GET') {
    s.requireSuper(req)
    let list
    try {
      list = await require('./wechat').listTemplates()
    } catch (error) {
      return { ok: false, stage: 'listTemplates', errCode: error.errCode || null, message: String(error.message || '').slice(0, 200) }
    }
    const templates = require('./push-templates')
    const probe = { room: '房间', date: '2026-11-29', start: '10:00', end: '11:00', result: 'approved', reason: '原因', delta: -1, current: 100, title: '标题', reply: '回复', content: '内容', kind: '待办', count: 1, time: new Date().toISOString(), group: '组团', progress: '1/2', state: '已成团', tip: '提示', place: '地点' }
    const byId = new Map(list.map(item => [item.templateId, item]))
    const report = Object.keys(templates).map(key => {
      const tpl = templates[key]
      const real = byId.get(tpl.templateId)
      if (!real) return { key, templateId: tpl.templateId, found: false }
      let expected = []
      try { expected = Object.keys(tpl.build(probe)) } catch (error) { return { key, found: true, buildError: error.message } }
      const actual = real.keywords.map(item => item.key)
      const match = expected.length === actual.length && expected.every((field, index) => field === actual[index])
      return { key, title: real.title, found: true, match, expected, actual, labels: real.keywords.map(item => item.label) }
    })
    return { ok: true, channel: 'http', total: report.length, mismatched: report.filter(item => item.found && item.match === false).length, report }
  }

  // 小程序端上报 openid（HTTP 网关取不到，只能由端上通过云调用拿）
  if (path === '/push/openid' && method === 'POST') {
    const user = s.requireUser(req)
    const openid = String(req.body.openid || '').trim()
    if (!/^[A-Za-z0-9_-]{10,64}$/.test(openid)) s.fail('openid 无效', 400)
    const table = user.role === 'student' ? 'users' : 'admins'
    const row = await s.store.get(table, user.id)
    if (!row) s.fail('账号不存在', 404)
    if (row.openid !== openid) await s.store.put(table, { ...row, openid })
    return { bound: true, changed: row.openid !== openid }
  }

  // 订阅额度：授权 +1 / 发送成功 -1，供前端展示"还能收几条"
  if (path === '/push/quota' && method === 'GET') {
    const user = s.requireUser(req)
    const counts = await require('./push').readQuota(s.store, user.id, user.role)
    return { counts, max: 5 }
  }
  if (path === '/push/quota/grant' && method === 'POST') {
    const user = s.requireUser(req)
    const keys = (Array.isArray(req.body.keys) ? req.body.keys : [req.body.key]).filter(Boolean).map(String)
    const allowed = user.role==='student'?['APPROVED', 'CHECKIN', 'ENDING', 'WAITLIST', 'GROUP', 'POSTER', 'FEEDBACK']:['ADMIN_PENDING']
    const valid = keys.filter(key => allowed.includes(key))
    if (!valid.length) s.fail('未知的提醒类型', 400)
    const counts = await require('./push').grantQuota(s.store, user.id, valid, user.role)
    return { counts, max: 5 }
  }

  if (path.startsWith('/notification')) {
    s.requireUser(req)
    const detail=path.match(/^\/notification\/([^/]+)$/)
    if(method==='GET'&&detail&&!['unread-count','read-all'].includes(detail[1])){
      let id;try{id=decodeURIComponent(detail[1])}catch{s.fail('消息编号无效',400)}
      const row=await s.store.get('notifications',id)
      if(!row||!require('./push-target').matches(row,req.user))s.fail('消息不存在或已删除',404)
      return row
    }
    if (method === 'GET' && ['/notification','/notification/unread-count'].includes(path) && s.store.queryPage) return require('./notification-page')(req,s)
    const rows = (await s.store.list('notifications', { user_id: req.user.id })).filter(row => require('./push-target').matches(row,req.user))
    if (method === 'GET' && path === '/notification/unread-count') return { count: rows.filter(row => !row.is_read).length }
    if (method === 'GET' && path === '/notification') return s.paginate(rows.filter(row => (!query.type || row.type === query.type)&&(!query.category||query.category==='all'||require('./notification-category')(row.type)===query.category)).sort((a, b) => String(b.created_at).localeCompare(String(a.created_at))), query)
    const match = path.match(/^\/notification\/([^/]+)\/read$/)
    if (method === 'PUT' && (path === '/notification/read-all' || match)) {
      const selected = match ? rows.filter(row => same(row.id, match[1])) : rows
      if (match && !selected.length) s.fail('通知不存在', 404)
      for (const row of selected) await s.store.put('notifications', { ...row, is_read: 1 })
      return null
    }
    return undefined
  }

  if (path === '/user/profile') {
    s.requireUser(req)
    if (req.user.role !== 'student') s.fail('仅学生可操作个人资料', 403)
    const user = await s.store.get('users', req.user.id)
    if (!user) s.fail('用户不存在', 404)
    const presentProfile=async row=>({...((s.presentUser || require('./auth').presentUser)(row)),building_name:(await s.store.list('buildings')).find(b=>same(b.id,row.building_id))?.name||''})
    if (method === 'GET') return presentProfile(user)
    if (method === 'PUT') {
      const update = {...profileFields.normalize(body,s.fail), ...pick(body,['nickname','avatar'])}
      if(update.nickname!==undefined){if(typeof update.nickname!=='string'||update.nickname.length>150)s.fail('昵称格式无效',400);update.nickname=update.nickname.trim()}
      if (update.avatar && !(await s.store.list('uploads', { user_id: user.id })).some(row => row.file_id === update.avatar)) s.fail('头像必须是本人上传的图片', 400)
      const saved = await s.store.put('users', { ...user, ...update })
      return presentProfile(saved)
    }
  }
  if (method === 'GET' && ['/user/stats', '/user/credit'].includes(path)) return require('./resident-data').read(req,s)

  if (path === '/admin/announcements' || /^\/admin\/announcements\/[^/]+$/.test(path)) {
    s.requireAdmin(req)
    const present=row=>({...row,status:row.status==='active'?'published':row.status,type:row.type||'notice',creator_name:row.creator_name||'系统'})
    if(method==='GET' && path==='/admin/announcements') return s.paginate((await s.store.list('announcements')).map(present).filter(row=>(!query.status||row.status===(query.status==='active'?'published':query.status))&&(!query.type||row.type===query.type)&&(!query.keyword||[row.title,row.content].join(' ').toLowerCase().includes(String(query.keyword).trim().toLowerCase()))).sort((a,b)=>Number(b.isTop||0)-Number(a.isTop||0)||String(b.created_at).localeCompare(String(a.created_at))),query)
    s.requireSuper(req)
    const id=path.split('/')[3]
    if(method==='DELETE' && id){if(!await s.store.get('announcements',id))s.fail('公告不存在',404);await s.store.remove('announcements',id);return null}
    if(['POST','PUT'].includes(method)) return s.store.transaction(async tx=>{
      const old=id?await tx.get('announcements',id):null
      if(id&&!old)s.fail('公告不存在',404)
      const row={...old,...pick(body,['title','content','type','isTop','status']),created_at:old?.created_at||new Date().toISOString(),updated_at:new Date().toISOString(),creator_name:old?.creator_name||req.user.real_name||req.user.username||'管理员'}
      if(!String(row.title||'').trim()||!String(row.content||'').trim())s.fail('请填写标题和内容',400)
      row.status=row.status==='active'?'published':row.status||'published';row.type=row.type||'notice'
      if(!['draft','published','archived'].includes(row.status)||!['notice','announcement','urgent'].includes(row.type))s.fail('公告状态或类型无效',400)
      const saved=id?await tx.put('announcements',row):await tx.insert('announcements',row)
      if(row.status==='published'&&!['active','published'].includes(old?.status)){
        const recipients=[...(await tx.list('users')).map(u=>({...u,role:'student'})),...await tx.list('admins')].filter(u=>u.status==='active')
        for(const u of recipients)await tx.insert('notifications',{user_id:u.id,recipient_role:u.role||'admin',type:'system_announcement',title:row.title,content:row.content,data:{announcementId:saved.id},is_read:0,created_at:row.created_at})
      }
      return present(saved)
    })
  }

  if (method === 'GET' && ['/admin/config', '/admin/config/effective'].includes(path)) {
    s.requireSuper(req)
    return Object.fromEntries((await s.store.list('system_config')).map(row => [row.key || row.id, row.value]))
  }
  if (method === 'PUT' && path === '/admin/config') {
    s.requireSuper(req)
    const allowed = {
      reservation: { advanceDays: [0, 30], cancelBeforeHours: [0, 72], lateMinutes: [1, 120], noshowCountLimit: [1, 20], noshowPauseDays: [0, 365] },
      credit: { initialScore: [0, 200], maxScore: [50, 200], goodThreshold: [0, 200], warningThreshold: [0, 200], restrictThreshold: [0, 200], banThreshold: [0, 200], restrictDays: [0, 365], banDays: [0, 365], noshowPenalty: [0, 100], violationPenalty: [0, 100], goodReward: [0, 50], feedbackReward: [0, 50] }
    }
    const values = {}
    for (const [section, input] of Object.entries(body)) {
      if (!allowed[section] || !input || typeof input !== 'object' || Array.isArray(input)) s.fail('配置分组无效', 400)
      values[section] = {}
      for (const [key, raw] of Object.entries(input)) {
        if(section==='reservation' && key==='checkinMethods'){if(!roomRules.validCheckinMethods(raw))s.fail('签到方式须选择二维码或拍照',400);values[section][key]=raw;continue}
        if(section==='reservation' && key==='openWeekdays'){if(!roomSchedule.validDays(raw))s.fail('开放星期无效',400);values[section][key]=raw;continue}
        if (section === 'reservation' && ['advanceStartTime', 'advanceEndTime'].includes(key)) {
          if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(raw)) s.fail('预约开放时间无效', 400)
          values[section][key] = raw
          continue
        }
        const bounds = allowed[section][key], value = Number(raw)
        if (!bounds || !Number.isInteger(value) || value < bounds[0] || value > bounds[1]) s.fail('配置参数超出范围', 400)
        values[section][key] = value
      }
    }
    if (!Object.keys(values).length) s.fail('没有需要保存的配置', 400)
    await s.store.transaction(async tx => {
      for (const [key, value] of Object.entries(values)) {
        const old = await tx.get('system_config', key)
        await tx.put('system_config', { id: key, key, value: { ...(old?.value || {}), ...value }, updated_at: new Date().toISOString() })
      }
    })
    return { appliedFields: Object.keys(values) }
  }
  if (method === 'GET' && /^\/stats\/(dashboard|reservations|usage-rate|peak-hours|noshow|users|export)$/.test(path)) {
    s.requireAdmin(req)
    const rooms = await Promise.all((await s.store.list('rooms')).filter(row => inScope(req.user, row) && (!query.roomId || String(query.roomId).split(',').map(id=>id.trim()).includes(String(row.id)))).map(async room=>({...room,effectiveRules:await roomRules.effective(s.store,room)})))
    const ids = new Set(rooms.map(row => String(row.id)))
    const rows = (await s.store.list('reservations')).filter(row => ids.has(String(row.room_id)))
    const today = dateToday()
    const start = query.startDate || new Date(Date.now() - 30 * 86400000 + 8 * 3600000).toISOString().slice(0, 10), end = query.endDate || today
    if (!/^\d{4}-\d{2}-\d{2}$/.test(start) || !/^\d{4}-\d{2}-\d{2}$/.test(end) || start > end) s.fail('统计日期范围无效', 400)
    const range = rows.filter(row => row.date >= start && row.date <= end)
    const used = values => values.filter(row => ['approved', 'checked_in', 'completed'].includes(row.status))
    const group = (values, key) => [...values.reduce((map, row) => { const value = key(row); map.set(value, [...(map.get(value) || []), row]); return map }, new Map())]
    if (path === '/stats/reservations') return group(range, row => {
      if (query.groupBy === 'month') return row.date.slice(0, 7)
      if (query.groupBy === 'week') { const d = new Date(row.date + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() - (d.getUTCDay() + 6) % 7); return d.toISOString().slice(0, 10) }
      return row.date
    }).map(([period, values]) => ({ period, total: values.length, ...Object.fromEntries(['approved', 'cancelled', 'noshow', 'completed'].map(status => [status, values.filter(row => row.status === status).length])) })).sort((a, b) => a.period.localeCompare(b.period))
    if (path === '/stats/usage-rate') return rooms.map(room => {
      const values = used(range.filter(row => same(row.room_id, room.id)))
      return { room_id: room.id, room_name: room.name, room_type: room.type, reservation_count: values.length, used_days: new Set(values.map(row => row.date)).size }
    }).filter(row => row.reservation_count).sort((a, b) => b.reservation_count - a.reservation_count)
    if (path === '/stats/peak-hours') return group(used(range), row => row.start_time).map(([start_time, values]) => ({ start_time, count: values.length })).sort((a, b) => b.count - a.count)
    if (path === '/stats/noshow') return { totalNoshow: range.filter(row => row.status === 'noshow').length,
      topNoshowUsers: group(range.filter(row => row.status === 'noshow'), row => row.user_id).map(([id, values]) => ({ id, noshow_count: values.length })).sort((a, b) => b.noshow_count - a.noshow_count).slice(0, 10),
      roomNoshowStats: rooms.map(room => ({ name: room.name, reservation_count: range.filter(row => same(row.room_id, room.id)).length, noshow_count: range.filter(row => same(row.room_id, room.id) && row.status === 'noshow').length })) }
    if (path === '/stats/users') {
      const users = (await s.store.list('users')).filter(row => req.user.role === 'super_admin' || req.user.scope_type === 'global' || same(row.building_id, req.user.building_id))
      return { newUsers: group(users.filter(row => String(row.created_at).slice(0, 10) >= start && String(row.created_at).slice(0, 10) <= end), row => String(row.created_at).slice(0, 10)).map(([date, values]) => ({ date, count: values.length })), activeUsers: group(range, row => row.date).map(([date, values]) => ({ date, count: new Set(values.map(row => row.user_id)).size })), creditDistribution: group(users, row => row.credit_score >= 80 ? 'good' : row.credit_score >= 60 ? 'warning' : row.credit_score >= 30 ? 'restricted' : 'banned').map(([level, values]) => ({ level, count: values.length })) }
    }
    if (path === '/stats/export') {
      s.requireSuper(req)
      const type=query.type||'reservations'
      if(!['reservations','usage','noshow','checkin','users','violations'].includes(type))s.fail('报表类型无效',400)
      const users=(await s.store.list('users')).filter(u=>inScope(req.user,u)&&(!query.roomId||range.some(row=>same(row.user_id,u.id))))
      const identity=u=>({real_name:u?.real_name||u?.name||'',student_id:u?.student_no||u?.student_id||''})
      let result
      if(type==='users')result=users.map(u=>({...pick(u,['id','building_id','college','credit_score','status','created_at']),...identity(u)}))
      else if(type==='violations')result=(await s.store.list('violations')).filter(v=>users.some(u=>same(u.id,v.user_id))&&String(v.created_at).slice(0,10)>=start&&String(v.created_at).slice(0,10)<=end).map(v=>({...pick(v,['id','type','description','score','created_at']),...identity(users.find(u=>same(u.id,v.user_id))),building_id:users.find(u=>same(u.id,v.user_id))?.building_id}))
      else result=range.map(row=>({...pick(row,['id','date','start_time','end_time','status','purpose','created_at']),...identity(users.find(u=>same(u.id,row.user_id))),building_id:row.building_id,room_name:rooms.find(room=>same(room.id,row.room_id))?.name||''}))
      await s.store.insert('operation_logs',{admin_id:req.user.id,action:'data_export',remark:type,created_at:new Date().toISOString()})
      return {type,startDate:start,endDate:end,rows:result}
    }
    const ordinaryPendingCount = rows.filter(row => row.status === 'pending').length
    const counselorPendingCount = ['counselor', 'super_admin'].includes(req.user.role) ? rows.filter(row => row.status === 'counselor_pending').length : 0
    const days = query.days === undefined ? 30 : Number(query.days)
    if (![7, 30, 90].includes(days)) s.fail('统计天数仅支持7、30或90天', 400)
    const dates=Array.from({length:days},(_,i)=>new Date(Date.now()+(i-days+1)*86400000+8*3600000).toISOString().slice(0,10))
    const [checkins, members, seats] = await Promise.all([s.store.list('checkins'), s.store.list('reservation_group_members'), s.store.list('seats')])
    const analytics = require('./dashboard-analytics').build({ rooms, reservations: rows, checkins, members, seats, days, currentStatus })
    return { todayReservations: rows.filter(row => row.date === today).length, pendingCount: ordinaryPendingCount + counselorPendingCount, ordinaryPendingCount, counselorPendingCount, actionablePendingCount: ordinaryPendingCount + counselorPendingCount,
      analytics, usingCount: analytics.usingCount, noshowCount: rows.filter(row => row.status === 'noshow' && row.date === today).length, totalRooms: rooms.length, openRooms: rooms.filter(row => currentStatus(row) === 'open').length, activeRoomCount: rooms.filter(row => currentStatus(row) === 'open').length,
      trend: { dates: dates.map(date => date.slice(5)), reservations: dates.map(date => rows.filter(row => row.date === date).length), used: dates.map(date => rows.filter(row => row.date === date && ['checked_in','completed'].includes(row.status)).length), noshow: dates.map(date => rows.filter(row => row.date === date && row.status === 'noshow').length) },
      roomTypeStats: group(rooms, room => room.type).map(([name, values]) => ({ name, value: values.length })), usageRanking: analytics.usageRanking,
      pendingItems: rows.filter(row => row.status === 'pending' || row.status === 'counselor_pending' && ['counselor', 'super_admin'].includes(req.user.role)).slice(0, 10).map(row => ({ id: row.id, tag: row.status === 'pending' ? '待审核' : '重点预约复核', text: '预约 ' + (rooms.find(room => same(room.id, row.room_id))?.name || ''), time: row.date + ' ' + row.start_time })) }
  }
  return undefined
}

module.exports = handle
module.exports.handle = handle
module.exports.validateRoom = validateRoom
