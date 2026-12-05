const assert = require('node:assert/strict')
const { handle } = require('../miniapp/cloudfunctions/reservationApi/checkin')

async function main() {
  const tables = new Map()
  const table = name => { if (!tables.has(name)) tables.set(name, new Map()); return tables.get(name) }
  const store = {
    async get(name, id) { return structuredClone(table(name).get(String(id)) || null) },
    async put(name, row) { table(name).set(String(row.id), structuredClone(row)); return row },
    async list(name) { return [...table(name).values()].map(row => structuredClone(row)) },
    async transaction(callback) {
      const old = structuredClone(tables)
      try { return await callback(store) } catch (error) { tables.clear(); for (const [key, value] of old) tables.set(key, value); throw error }
    }
  }
  const fail = (message, status) => { throw Object.assign(new Error(message), { status }) }
  const s = {
    store, fail,
    requireUser(req) { if (!req.user) fail('login', 401); return req.user },
    requireAdmin(req) { const user = this.requireUser(req); if (!['admin', 'counselor', 'super_admin'].includes(user.role)) fail('admin', 403); return user },
    paginate: rows => ({ list: rows })
  }
  // Arrow wrappers match the production service helpers, which are context free.
  s.requireAdmin = req => { const user = s.requireUser(req); if (!['admin', 'counselor', 'super_admin'].includes(user.role)) fail('admin', 403); return user }
  const clock = new Date(Date.now() + 8 * 3600000).toISOString()
  await store.put('settings', { id: 'token-key', secret: 'random-test-secret'.repeat(4) })
  await store.put('rooms', { id: 1, name: '测试房间', building_id: 3, latitude: 23, longitude: 116 })
  await store.put('reservations', { id: 7, user_id: 8, room_id: 1, end_time:'23:59', date: clock.slice(0, 10), start_time: clock.slice(11, 16), status: 'approved' })
  const student = { id: 8, role: 'student' }
  const admin = { id: 9, role: 'admin', scope_type: 'building', building_id: 3 }
  const request = (method, path, user, body = {}) => handle({ method, path, user, body, query: {}, headers: {} }, s)
  await assert.rejects(request('GET', '/reservation/7/qrcode', { id: 10, role: 'student' }), { status: 403 })
  const issued = await request('GET', '/reservation/7/qrcode', student)
  assert.match(issued.qrcode, /^data:image\/png;base64,/)
  const body = { reservationId: 7, credential: issued.credential, latitude: 23, longitude: 116, accuracy: 8 }
  await assert.rejects(request('POST', '/checkin', student, body), { status: 403 })
  await assert.rejects(request('POST', '/checkin', { ...admin, building_id: 4 }, body), { status: 403 })
  await assert.rejects(request('POST', '/checkin', admin, { ...body, latitude: 30 }), { status: 409 })
  assert.equal((await store.list('checkin_nonces')).length, 0)
  const accepted = await request('POST', '/checkin', admin, body)
  assert.equal(accepted.geoVerified, true)
  await assert.rejects(request('POST', '/checkin', admin, body), { status: 409 })
  assert.equal((await request('GET', '/checkin/status/7', student)).checkedIn, true)
  await assert.rejects(request('POST','/checkin/checkout',student,{reservationId:7}),{status:409})
  const savedNow=Date.now,awaitedEnd=await store.get('reservations',7)
  try {
    Date.now=()=>Date.parse(awaitedEnd.date+'T'+awaitedEnd.end_time.slice(0,5)+':00+08:00')
    await request('POST','/checkin/checkout',student,{reservationId:7})
    await request('POST','/checkin/checkout',student,{reservationId:7})
  } finally {Date.now=savedNow}
  assert.equal((await store.get('reservations', 7)).status, 'completed')
  assert.equal((await store.list('checkins')).length, 1)
  await store.put('reservations', { id: 17, user_id: 8, room_id: 1, date: clock.slice(0, 10), start_time: clock.slice(11, 16), status: 'approved' })
  const capture = await request('POST', '/checkin/photo/session', student, { reservationId: 17 })
  assert(capture.sessionId)
  await assert.rejects(request('POST', '/checkin/photo', {id:10,role:'student'}, { reservationId:17, sessionId:capture.sessionId }), {status:403})
  await assert.rejects(request('POST', '/checkin/photo', student, {reservationId:17,sessionId:capture.sessionId}), {status:400})
  const Jimp=require('../miniapp/cloudfunctions/reservationApi/node_modules/jimp')
  let savedImage
  s.cloud={uploadFile:async options=>{savedImage=options.fileContent;return {fileID:'cloud://proof-test.jpg'}},deleteFile:async()=>({})}
  const photo=await new Jimp(640,480,0x77aabbff).getBufferAsync(Jimp.MIME_JPEG)
  const proofBody={reservationId:17,sessionId:capture.sessionId,base64:photo.toString('base64'),latitude:23,longitude:116,accuracy:8}
  await assert.rejects(request('POST','/checkin/photo',student,{...proofBody,latitude:30}),{status:409})
  const result=await request('POST','/checkin/photo',student,proofBody)
  assert.equal(result.checkedIn,true)
  assert(savedImage.length>0)
  const marked=await Jimp.read(savedImage)
  assert.notEqual(marked.getPixelColor(Math.floor(marked.bitmap.width/2),marked.bitmap.height-60),marked.getPixelColor(10,10))
  assert.equal((await store.get('checkins','reservation-17')).checkin_type,'photo')
  await assert.rejects(request('POST','/checkin/photo',student,proofBody),{status:409})
  assert.equal((await request('GET','/checkin/status/17',student)).photoUrl,'cloud://proof-test.jpg')
  await store.put('reservations', { id: 18, user_id: 8, room_id: 1, date: clock.slice(0, 10), start_time: clock.slice(11, 16), status: 'approved' })
  const stale=await request('POST','/checkin/photo/session',student,{reservationId:18})
  const token=await store.get('checkin_tokens',stale.sessionId)
  await store.put('checkin_tokens',{...token,expires_at:Date.now()-1})
  await assert.rejects(request('POST','/checkin/photo',student,{...proofBody,reservationId:18,sessionId:stale.sessionId}),{status:409})
  assert.equal((await store.get('reservations',18)).status,'approved')
  await store.put('checkin_tokens',{...token,expires_at:Date.now()+180000})
  const draft=await request('POST','/checkin/photo/preview',student,{...proofBody,reservationId:18,sessionId:stale.sessionId})
  assert(draft.previewId)
  assert.equal((await store.get('reservations',18)).status,'approved')
  assert.equal(await store.get('checkins','reservation-18'),null)
  await assert.rejects(request('POST','/checkin/photo/confirm',{id:10,role:'student'},{previewId:draft.previewId}),{status:403})
  assert.equal((await request('POST','/checkin/photo/confirm',student,{previewId:draft.previewId})).checkedIn,true)
  assert.equal((await request('POST','/checkin/photo/confirm',student,{previewId:draft.previewId})).checkedIn,true)
  console.log('cloud-checkin-check passed: QR, camera proof, watermark image, ownership, location, replay and expiry')
}

main().catch(error => { console.error(error); process.exitCode = 1 })
