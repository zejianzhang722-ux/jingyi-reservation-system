const assert = require('node:assert/strict')
const { build } = require('../miniapp/cloudfunctions/reservationApi/dashboard-analytics')
const now = Date.parse('2026-12-03T10:00:00+08:00')
const room = { id: 'r', name: '研讨室', type: 'seminar_room', status: 'open', open_start_time: '08:00', open_end_time: '12:00' }
const row = { id: 'a', room_id: 'r', date: '2026-12-03', start_time: '09:00', end_time: '11:00', status: 'checked_in', user_id: 'u', group_id: 'g' }
const record = { reservation_id: 'a', checkin_type: 'photo', checkin_time: '2026-12-03T09:00:00+08:00' }
const input = { rooms: [room, { ...room, id: 'zero', name: '空房' }], reservations: [row, { ...row, id: 'duplicate' }, { ...row, id: 'out', group_id: null, room_id: 'foreign' }, { ...row, id: 'old', group_id: null, date: '2026-11-26' }, { ...row, id: 'future', group_id: null, date: '2026-12-04' }], checkins: [record], members: [{ group_id: 'g', user_id: 'member', status: 'confirmed' }, { group_id: 'g', user_id: 'invited', status: 'pending' }], days: 7, now }
let result = build(input)
assert.equal(result.startDate, '2026-11-27')
assert.equal(result.totals.reservations, 1)
assert.equal(result.totals.activeUsers, 2)
assert.equal(result.usingCount, 1)
assert.equal(result.totals.checkinRate, 100)
assert.equal(result.usageRanking.rates[result.usageRanking.rooms.indexOf('研讨室')], 7.1)
assert.equal(result.usageRanking.rates[result.usageRanking.rooms.indexOf('空房')], 0)
assert.equal(result.totals.usedHours, 1)
result = build({ ...input, checkins: [{ ...record, checkout_time: '2026-12-03T09:30:00+08:00' }] })
assert.equal(result.totals.usedHours, 0.5)
assert.equal(result.usingCount, 0)
assert.equal(result.checkinMethods.find(row => row.name === '拍照签到').value, 1)
result = build({ ...input, reservations: [{ ...row, group_id: null, status: 'noshow' }, { ...row, id: 'b', group_id: null, start_time: 'bad', end_time: 'bad' }] })
assert.equal(result.totals.checkinRate, 0) // missed attendance counts; malformed start is excluded
result = build({ ...input, reservations: [row, { ...row, id: 'missed', group_id: null, status: 'noshow' }] })
assert.equal(result.totals.checkinRate, 50)
assert.ok(result.usageRanking.rates.every(Number.isFinite))
result = build({ ...input, rooms: [{ ...room, status: 'maintenance', open_end_time: 'broken' }] })
assert.deepEqual(result.usageRanking.rates, [0])
assert.equal(result.spaceStates.find(row => row.name === '维护中').value, 1)
assert.deepEqual(build({ rooms: [], reservations: [], days: 90, now }).totals, { reservations: 0, completed: 0, activeUsers: 0, cancelled: 0, usedHours: 0, checkinRate: null })
assert.throws(() => build({ ...input, days: 8 }))
result = build({ ...input, rooms: [{ ...room, type: 'competition_room', capacity: 10 }], reservations: [{ ...row, group_id: null, participants: 5 }, { ...row, id: 'b', group_id: null, participants: 8 }] })
assert.equal(result.usageRanking.rates[0], 7.1) // overlapping occupancy capped to actual capacity
// Early check-in cannot add time before the reservation begins.
result=build({...input,checkins:[{...record,checkin_time:'2026-12-03T08:45:00+08:00'}]})
assert.equal(result.totals.usedHours,1)
// Completed bookings need no checkout; elapsed use stops at the scheduled end.
result=build({...input,now:Date.parse('2026-12-03T15:00:00+08:00'),reservations:[{...row,status:'completed'}]})
assert.equal(result.totals.usedHours,2)
assert.equal(result.usingCount,0)
result=build({...input,now:Date.parse('2026-12-03T15:00:00+08:00'),checkins:[{...record,checkout_time:'2026-12-03T14:00:00+08:00'}]})
assert.equal(result.totals.usedHours,2)
for(const end_time of [undefined,null,'bad']){
 result=build({...input,reservations:[{...row,end_time}]})
 assert.equal(result.totals.usedHours,0)
}
async function endpointChecks() {
  const handle = require('../miniapp/cloudfunctions/reservationApi/management')
  const today = new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 10)
  const data = { rooms: [{ ...room, building_id: 'own' }, { ...room, id: 'foreign', building_id: 'other' }], reservations: [{ ...row, date: today }, { ...row, id: 'secret', group_id: null, room_id: 'foreign', date: today }], checkins: [], reservation_group_members: [], seats: [] }
  const services = { requireAdmin() {}, store: { async get() { return null }, async list(name) { return data[name] || [] } }, fail(message, code) { throw Object.assign(new Error(message), { code }) } }
  const request = { method: 'GET', path: '/stats/dashboard', query: { days: '7' }, user: { role: 'admin', building_id: 'own' } }
  const dashboard = await handle(request, services)
  assert.equal(dashboard.totalRooms, 1)
  assert.equal(dashboard.analytics.totals.reservations, 1)
  assert.equal(dashboard.analytics.days, 7)
  await assert.rejects(handle({ ...request, query: { days: '8' } }, services), error => error.code === 400)
  console.log('Dashboard analytics checks passed (including scoped endpoint and invalid range)')
}
endpointChecks().catch(error => { console.error(error); process.exitCode = 1 })
