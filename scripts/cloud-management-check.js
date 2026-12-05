const assert = require('node:assert/strict')
const handle = require('../miniapp/cloudfunctions/reservationApi/management')

const tables = {
  buildings: [{ id: 1, name: 'C座' }, { id: 2, name: 'D座' }],
  rooms: [{ id: 10, name: 'C101', building_id: 1, type: 'study_room', capacity: 1, status: 'open', open_start_time: '08:00', open_end_time: '10:00' }, { id: 20, name: 'D101', building_id: 2, type: 'media_room', capacity: 4, status: 'open' }],
  seats: [{ id: 100, room_id: 10, seat_number: '1', status: 'available' }],
  reservations: [{ id: 200, user_id: 7, room_id: 10, seat_id: 100, date: '2026-11-28', start_time: '08:00', end_time: '09:00', purpose: 'private', status: 'approved' }],
  notifications: [{ id: 300, user_id: 7, title: 'mine' }, { id: 301, user_id: 8, title: 'other' }]
}
let nextId = 1000
const store = {
  async list(name, where = {}) { return (tables[name] || []).filter(row => Object.entries(where).every(([key, value]) => row[key] === value)).map(row => structuredClone(row)) },
  async get(name, id) { return structuredClone((tables[name] || []).find(row => String(row.id) === String(id)) || null) },
  async put(name, row) { const list = tables[name] ||= []; const index = list.findIndex(item => String(item.id) === String(row.id)); if (index < 0) list.push(structuredClone(row)); else list[index] = structuredClone(row); return row },
  async insert(name, row) { return this.put(name, { ...row, id: ++nextId }) },
  async remove(name, id) { tables[name] = (tables[name] || []).filter(row => String(row.id) !== String(id)) },
  async transaction(callback) { const snapshot = structuredClone(tables); try { return await callback(this) } catch (error) { for (const key of Object.keys(tables)) delete tables[key]; Object.assign(tables, snapshot); throw error } }
}
const fail = (message, status) => { throw Object.assign(new Error(message), { status }) }
const services = {
  store, fail, paginate: rows => ({ list: rows, total: rows.length }),
  requireUser: req => { if (!req.user) fail('login', 401) },
  requireAdmin: req => { if (!['admin', 'super_admin', 'counselor'].includes(req.user?.role)) fail('admin', 403) },
  requireSuper: req => { if (req.user?.role !== 'super_admin') fail('super', 403) }
}
const admin = { id: 2, role: 'admin', building_id: 1, scope_type: 'building' }
const superadmin = { id: 3, role: 'super_admin', scope_type: 'global' }
const student = { id: 8, role: 'student' }
const call = (method, path, user = superadmin, body = {}, query = {}) => handle({ method, path, user, body, query }, services)

async function run() {
  const building=await call('POST','/admin/buildings',superadmin,{name:'测试新增楼栋',code:'TEST',floors:4,address:'测试地址',status:'active',contactPhone:'13800000000'})
  assert.equal(building.code,'TEST')
  assert.equal(building.floors,4)
  assert((await call('GET','/admin/buildings',superadmin)).some(row=>row.id===building.id))

  await store.put('users',{id:8,student_no:'990000008',role:'student',status:'active',credit_score:100})
  await call('PUT','/admin/accounts/student-8',superadmin,{buildingId:1,phone:'13800000000'})
  const studentList=await call('GET','/admin/accounts',superadmin,{}, {accountType:'student'})
  const studentView=studentList.list.find(x=>x.rawId===8)
  assert(studentView.buildingName)
  assert.equal(studentView.phone,'13800000000')
  assert.deepEqual((await call('GET', '/admin/rooms', admin)).list.map(row => row.id), [10])
  assert.equal((await call('GET', '/admin/rooms/10/seats', superadmin)).length, 1)
  await assert.rejects(call('DELETE', '/admin/rooms/10', superadmin), {status:409})
  await assert.rejects(call('DELETE', '/admin/buildings/1', superadmin), {status:409})
  await assert.rejects(call('GET', '/admin/rooms/20', admin), { status: 404 })
  await assert.rejects(call('DELETE', '/admin/rooms/10', admin), { status: 403 })
  const timeline = await call('GET', '/room/10/timeline', student, {}, { date: '2026-11-28' })
  assert.equal(timeline.timeline[0].status, 'occupied')
  assert.deepEqual(timeline.timeline[0].reservationIds, [])
  assert.equal(timeline.timeline[0].reservationId, null)
  await assert.rejects(call('PUT', '/notification/300/read', student), { status: 404 })
  assert.equal((await call('GET', '/notification', student)).total, 1)
  await assert.rejects(call('PUT', '/admin/rooms/10', superadmin, { statusSchedules: [{ status: 'closed', startAt: '2026-02-30 10:00', endAt: '2026-03-01 11:00' }] }), { status: 400 })
  await call('PUT', '/admin/rooms/10', superadmin, { statusSchedules: [{ status: 'maintenance', startAt: '2026-11-28 09:00', endAt: '2026-11-28 09:30' }], id: 999 })
  assert.equal((await store.get('rooms', 10)).id, 10)
  assert.equal((await call('GET', '/room/10/timeline', student, {}, { date: '2026-11-28' })).timeline[2].status, 'unavailable')
  await assert.rejects(call('PUT', '/admin/seats/100', superadmin, { status: 'disabled' }), { status: 409 })
  await assert.rejects(call('POST', '/admin/seats/batch', superadmin, { roomId: 10, count: 2, startNumber: 1 }), { status: 409 })
  await call('PUT', '/admin/rooms/10', superadmin, {capacity:3})
  await call('POST', '/admin/seats/batch', superadmin, { roomId: 10, rows:1, cols:2, startNumber: 2 })
  await assert.rejects(call('PUT', '/admin/rooms/10', superadmin, {capacity:2}),{status:409})
  assert.equal((await store.list('seats')).length, 3)
  await call('PUT', '/admin/config', superadmin, { reservation: { advanceDays: 7 } })
  await call('PUT', '/admin/config', superadmin, { reservation: { cancelBeforeHours: 2 } })
  assert.deepEqual((await call('GET', '/admin/config')).reservation, { advanceDays: 7, cancelBeforeHours: 2 })
  await assert.rejects(call('PUT', '/admin/config', superadmin, { reservation: { advanceDays: 100 } }), { status: 400 })
  await assert.rejects(call('PUT', '/admin/config', admin, { reservation: { advanceDays: 7 } }), { status: 403 })
  const dashboard = await call('GET', '/stats/dashboard', admin)
  assert.equal(dashboard.totalRooms, 1)
  assert.equal(dashboard.trend.dates.length, 30)
  assert.deepEqual(dashboard.roomTypeStats.map(row => row.name), ['study_room'])
  assert.equal((await call('GET', '/stats/usage-rate', admin, {}, { startDate: '2026-11-28', endDate: '2026-11-28' }))[0].reservation_count, 1)
  const created = await call('POST', '/admin/accounts', superadmin, { accountType: 'student', username: 'test-99001', cardNo: '123456', realName: '测试用户', buildingId: 1, id: 999 })
  const account = await store.get('users', created.rawId)
  assert.ok(account.card_hash)
  assert.equal(created.card_hash, undefined)
  assert.notEqual(account.id, 999)
  assert.equal(account.cardNo, undefined)
  await assert.rejects(call('POST', '/admin/accounts', admin, { username: 'escape' }), { status: 403 })
  const profile = await call('GET', '/user/profile', { id: account.id, role: 'student' })
  assert.equal(profile.card_hash, undefined)
  await call('PUT', '/user/profile', { id: account.id, role: 'student' }, { role: 'super_admin', credit_score: 999, nickname: '别名' })
  const updated = await store.get('users', account.id)
  assert.equal(updated.role, 'student')
  assert.equal(updated.credit_score, 100)
  await assert.rejects(call('PUT', '/user/profile', { id: account.id, role: 'student' }, { avatar: 'cloud://other-user/file' }), { status: 400 })
  const savedProfile = await call('PUT', '/user/profile', { id: account.id, role: 'student' }, { phone: '13800000000', email: 'student@example.com', college: '敬一书院' })
  assert.equal(savedProfile.phone, '13800000000')
  console.log('cloud-management-check passed')
}
run().catch(error => { console.error(error); process.exitCode = 1 })
