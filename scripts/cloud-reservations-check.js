const assert = require('node:assert/strict')
const { handle } = require('../miniapp/cloudfunctions/reservationApi/reservations')

function memoryStore() {
  let state = { users: [{ id: 1, status: 'active', credit_score: 100 }, { id: 2, status: 'active', credit_score: 100 }], rooms: [{ id: 10, type: 'media_room', name: '测试房间', status: 'open', building_id: 5, need_audit: true, capacity: 4, open_start_time: '08:00', open_end_time: '23:00' }] }
  let pending = Promise.resolve()
  let sequence = 100
  function methods(tables) {
    return {
      async get(name, id) { return structuredClone((tables[name] || []).find(row => String(row.id) === String(id)) || null) },
      async list(name, where = {}) { return structuredClone((tables[name] || []).filter(row => Object.entries(where).every(([key, value]) => row[key] === value))) },
      async put(name, doc) { tables[name] ||= []; const at = tables[name].findIndex(row => String(row.id) === String(doc.id)); if (at < 0) tables[name].push(structuredClone(doc)); else tables[name][at] = structuredClone(doc); return doc },
      async insert(name, doc) { const row = { ...doc, id: doc.id || ++sequence }; await this.put(name, row); return row },
      async remove(name, id) { tables[name] = (tables[name] || []).filter(row => String(row.id) !== String(id)) }
    }
  }
  const store = {}
  for (const key of ['get', 'list', 'put', 'insert', 'remove']) store[key] = (...args) => methods(state)[key](...args)
  store.transaction = callback => {
    const job = pending.then(async () => {
      const draft = structuredClone(state)
      const result = await callback(methods(draft))
      state = draft
      return result
    })
    pending = job.catch(() => {})
    return job
  }
  return store
}

async function run() {
  const store = memoryStore()
  const fail = (message, status) => { throw Object.assign(new Error(message), { status }) }
  const services = { store, fail, requireUser(req) { if (!req.user) fail('login', 401); return req.user }, requireAdmin(req) { if (!['admin', 'super_admin', 'counselor'].includes(req.user?.role)) fail('forbidden', 403); return req.user }, paginate(rows) { return { list: rows, total: rows.length } } }
  const user = { id: 1, role: 'student' }
  const tomorrow = new Date(Date.now() + 8 * 3600000 + 86400000).toISOString().slice(0, 10)
  const body = { roomId: 10, date: tomorrow, startTime: '10:00', endTime: '11:00', participants: 2, purpose: '阅读讨论' }
  const req = { method: 'POST', path: '/reservation', body, user, headers: { 'idempotency-key': 'request-one' } }
  await assert.rejects(handle({...req,headers:{},body:{...body,startTime:'10:03'}},services),error=>error.status===400)
  const created = await handle(req, services)
  assert.equal(created.status, 'pending')
  assert.equal((await handle(req, services)).id, created.id)
  assert.equal((await store.list('notifications')).length, 1)
  await assert.rejects(handle({ ...req, body: { ...body, participants: 3 } }, services), error => error.status === 409)
  const outsider = { id: 2, role: 'student' }
  await assert.rejects(handle({ method: 'GET', path: '/reservation/' + created.id, user: outsider }, services), error => error.status === 403)
  const wrongAdmin = { id: 4, role: 'admin', scope_type: 'building', building_id: 9 }
  await assert.rejects(handle({ method: 'POST', path: '/audit/' + created.id + '/approve', body: {}, user: wrongAdmin }, services), error => error.status === 403)
  const admin = { id: 3, role: 'admin', building_id: 5, scope_type: 'building' }
  await store.put('users', { ...(await store.get('users', 1)), name: '测试学生', student_no: '990000001', card_no: 'private-card' })
  const pendingView = (await handle({ method: 'GET', path: '/audit/pending', user: admin, query: {} }, services)).list[0]
  assert.equal(pendingView.userName, '测试学生')
  assert.equal(pendingView.studentId, '990000001')
  assert.equal(pendingView.roomName, '测试房间')
  assert.equal(pendingView.timeSlot, '10:00 - 11:00')
  assert.equal(pendingView.card_no, undefined)
  const approved = await handle({ method: 'POST', path: '/audit/' + created.id + '/approve', body: { version: 1 }, user: admin }, services)
  assert.equal(approved.status, 'approved')
  assert.equal((await handle({ method: 'GET', path: '/reservation/' + created.id, user }, services)).status, 'approved')
  await assert.rejects(handle({ method: 'POST', path: '/audit/' + created.id + '/reject', body: { reason: '重复' }, user: admin }, services), error => error.status === 409)
  assert.equal((await store.list('notifications')).length, 2)
  assert.equal((await handle({ method: 'GET', path: '/reservation/pending-count', user: admin }, services)).count, 0)
  const races = await Promise.allSettled([1, 2].map(id => handle({ ...req, headers: {}, user: { id, role: 'student' }, body: { ...body, startTime: '12:00', endTime: '13:00' } }, services)))
  assert.equal(races.filter(result => result.status === 'fulfilled').length, 1)
  assert.equal(races.filter(result => result.status === 'rejected' && result.reason.status === 409).length, 1)
  await assert.rejects(handle({ ...req, headers: {}, body: { ...body, date: '2026-02-30' } }, services), error => error.status === 400)
  const groupRoom = { id: 11, type: 'seminar_room', name: '团体房间', status: 'open', building_id: 5 }
  await store.put('rooms', groupRoom)
  await assert.rejects(handle({ ...req, headers: {}, body: { ...body, roomId: 11 } }, services), error => error.status === 400)
  const capacityRoom = { id: 12, type: 'innovation_workshop', name: '共享工作坊', status: 'open', require_approval: false, building_id: 5, capacity: 3 }
  await store.put('rooms', capacityRoom)
  const shared = { ...body, roomId: 12, startTime: '15:00', endTime: '16:00', participants: 2 }
  await handle({ ...req, headers: {}, body: shared }, services)
  await assert.rejects(handle({ ...req, user: outsider, headers: {}, body: shared }, services), error => error.status === 409)
  const sharedSecond = await handle({ ...req, user: outsider, headers: {}, body: { ...shared, participants: 1 } }, services)
  assert.equal(sharedSecond.status, 'approved')
  const batchFirst = await handle({ ...req, headers: {}, body: { ...body, startTime: '18:00', endTime: '19:00' } }, services)
  await assert.rejects(handle({ method: 'POST', path: '/audit/batch', body: { ids: [batchFirst.id, 'missing'], action: 'approve' }, user: admin }, services), error => error.status === 404)
  assert.equal((await store.get('reservations', batchFirst.id)).status, 'pending')
  const updated = await handle({ method: 'PUT', path: '/reservation/' + batchFirst.id, user, body: { startTime: '19:00', endTime: '20:00' } }, services)
  assert.equal(updated.start_time, '19:00')
  assert.equal(updated.version, 2)
  const bookedAgain = await handle({ method: 'POST', path: '/reservation/' + batchFirst.id + '/rebook', user, body: {}, headers: {} }, services)
  assert.equal(bookedAgain.date, new Date(Date.parse(tomorrow) + 86400000).toISOString().slice(0, 10))
  assert.equal((await handle({ method: 'POST', path: '/reservation/' + batchFirst.id + '/rebook', user, body: {}, headers: {} }, services)).id, bookedAgain.id)
  await store.put('rooms', { ...groupRoom, capacity: 4, need_audit: true })
  await store.put('users',{...(await store.get('users',1)),role:'student',student_no:'S1',name:'测试甲'})
  await store.put('users',{...(await store.get('users',2)),role:'student',student_no:'S2',name:'测试乙'})
  const group = await handle({ method: 'POST', path: '/groups', user, headers: {}, body: { ...body, roomId: 11, startTime: '21:00', endTime: '22:00', title: '测试小组', maxMembers: 2, participantList:[{studentId:'S1',name:'测试甲'},{studentId:'S2',name:'测试乙'}] } }, services)
  assert.equal(group.maxMembers, 2)
  assert.equal(group.memberCount, 1)
  const joined = await handle({ method: 'POST', path: '/groups/' + group.id + '/join', user: outsider, body: {} }, services)
  assert.equal(joined.memberCount, 2)
  assert.equal(joined.status, 'formed')
  assert.equal((await handle({ method: 'POST', path: '/groups/' + group.id + '/join', user: outsider, body: {} }, services)).memberCount, 2)
  await assert.rejects(handle({ ...req, user: outsider, headers: {}, body: { ...body, startTime: '21:00', endTime: '22:00' } }, services), error => error.status === 409)
  const approvedGroup = await handle({ method: 'PUT', path: '/groups/' + group.id + '/approve', user: admin, body: {} }, services)
  assert.equal(approvedGroup.reservationStatus, 'approved')
  const dissolved = await handle({ method: 'DELETE', path: '/groups/' + group.id, user, body: {} }, services)
  assert.equal(dissolved.reservationStatus, 'cancelled')
  await store.put('rooms', { id: 13, type: 'activity_room', name: '候补测试房间', status: 'open', building_id: 5, require_approval: 1, capacity: 5 })
  const queueBody = { ...body, roomId: 13, startTime: '08:00', endTime: '09:00' }
  const heldReservation = await handle({ ...req, headers: {}, body: queueBody }, services)
  assert.equal(heldReservation.status, 'pending')
  const waiting = await handle({ method: 'POST', path: '/reservation/waitlist', user: outsider, body: queueBody }, services)
  assert.equal(waiting.status, 'waiting')
  assert.equal((await handle({ method: 'POST', path: '/reservation/waitlist', user: outsider, body: queueBody }, services)).id, waiting.id)
  await handle({ method: 'DELETE', path: '/reservation/' + heldReservation.id, user }, services)
  const promoted = await store.get('reservation_waitlist', waiting.id)
  assert.equal(promoted.status, 'promoted')
  assert.equal((await store.get('reservations', promoted.reservation_id)).user_id, outsider.id)
  console.log('cloud-reservations-check passed: durable atomic state, retries, approval, scopes, ownership, concurrent conflict, input validation')
}
run().catch(error => { console.error(error); process.exitCode = 1 })
