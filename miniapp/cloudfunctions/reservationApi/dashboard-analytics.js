const roomSchedule = require('./room-schedule')
const VALID = new Set(['approved', 'checked_in', 'completed'])
const STATUS = { invitation_pending: '待成员确认', pending: '待审核', counselor_pending: '待辅导员复核', approved: '已通过', checked_in: '使用中', completed: '已完成', cancelled: '已取消', rejected: '已拒绝', noshow: '未到场' }
const STATES = ['开放', '使用中', '维护中', '已关闭', '辅导员专用']
const METHODS = { qrcode: '扫码签到', photo: '拍照签到', admin_manual: '人工签到' }
const same = (a, b) => String(a) === String(b)
const minute = value => typeof value === 'string' && /^([01]\d|2[0-3]):[0-5]\d(:00)?$/.test(value) ? Number(value.slice(0, 2)) * 60 + Number(value.slice(3, 5)) : NaN
const distribution = (labels, counts) => labels.map(name => ({ name, value: counts.get(name) || 0 }))
function build({ rooms, reservations, checkins = [], members = [], seats = [], days = 30, now = Date.now(), currentStatus }) {
  if (![7, 30, 90].includes(days)) throw new Error('统计天数仅支持7、30或90天')
  const endDate = new Date(now + 8 * 3600000).toISOString().slice(0, 10)
  const dates = Array.from({ length: days }, (_, i) => new Date(Date.parse(endDate + 'T00:00:00Z') + (i - days + 1) * 86400000).toISOString().slice(0, 10))
  const startDate = dates[0], roomIds = new Set(rooms.map(room => String(room.id)))
  const seen = new Set()
  const rows = reservations.filter(row => {
    const key = row.group_id ? 'group:' + row.group_id : 'reservation:' + row.id
    if (!roomIds.has(String(row.room_id)) || row.date < startDate || row.date > endDate || seen.has(key)) return false
    seen.add(key); return true
  })
  const usable = rows.filter(row => VALID.has(row.status))
  const ids = new Set(usable.map(row => String(row.id)))
  const records = checkins.filter(row => ids.has(String(row.reservation_id)))
  const hasCheckin = new Set(records.filter(row => Number.isFinite(Date.parse(row.checkin_time))).map(row => String(row.reservation_id)))
  const people = row => [row.user_id, ...members.filter(member => row.group_id && same(member.group_id, row.group_id) && member.status === 'confirmed').map(member => member.user_id)].filter(value => value !== undefined && value !== null).map(String)
  const active = new Set(usable.flatMap(people))
  const statusCounts = new Map(), methodCounts = new Map(), stateCounts = new Map()
  rows.forEach(row => { const label = STATUS[row.status] || '其他'; statusCounts.set(label, (statusCounts.get(label) || 0) + 1) })
  records.forEach(row => { if (!hasCheckin.has(String(row.reservation_id))) return; const label = METHODS[row.checkin_type] || '其他签到'; methodCounts.set(label, (methodCounts.get(label) || 0) + 1) })
  let usedMinutes = 0
  // Use the scheduled end when checkout is absent, clipped to the calendar range.
  const rangeStart = Date.parse(startDate + 'T00:00:00+08:00'), rangeEnd = Math.min(now, Date.parse(endDate + 'T00:00:00+08:00') + 86400000)
  const measured = new Set()
  records.forEach(record => {
    if (measured.has(String(record.reservation_id))) return
    const reservation = usable.find(row=>same(row.id,record.reservation_id))
    const scheduledStart = Date.parse(reservation.date+'T'+String(reservation.start_time||'').slice(0,5)+':00+08:00')
    const scheduledEnd = Date.parse(reservation.date+'T'+String(reservation.end_time||'').slice(0,5)+':00+08:00')
    if(!Number.isFinite(scheduledStart)||!Number.isFinite(scheduledEnd)||scheduledEnd<=scheduledStart)return
    const begin = Date.parse(record.checkin_time)
    const finish = record.checkout_time ? Date.parse(record.checkout_time) : Math.min(now,scheduledEnd)
    if (Number.isFinite(begin) && Number.isFinite(finish) && finish > begin) {
      usedMinutes += Math.max(0, Math.min(finish, scheduledEnd, rangeEnd) - Math.max(begin, scheduledStart, rangeStart)) / 60000
      measured.add(String(record.reservation_id))
    }
  })
  const todayMinute = minute(new Date(now + 8 * 3600000).toISOString().slice(11, 16))
  const usingRooms = new Set(usable.filter(row => row.status === 'checked_in' && row.date === endDate && minute(row.start_time) <= todayMinute && todayMinute < minute(row.end_time) && records.some(record => same(record.reservation_id, row.id) && Number.isFinite(Date.parse(record.checkin_time)) && Date.parse(record.checkin_time) <= now && !record.checkout_time)).map(row => String(row.room_id)))
  rooms.forEach(room => { const status = currentStatus ? currentStatus(room) : roomSchedule.currentStatus(room,new Date(now)); const label = status === 'maintenance' ? '维护中' : status === 'closed' ? '已关闭' : status === 'counselor_only' ? '辅导员专用' : usingRooms.has(String(room.id)) ? '使用中' : '开放'; stateCounts.set(label, (stateCounts.get(label) || 0) + 1) })
  const counts = Array(24).fill(0)
  usable.forEach(row => { const a = minute(row.start_time), b = minute(row.end_time); if (!Number.isFinite(a) || !Number.isFinite(b) || b <= a) return; for (let hour = Math.floor(a / 60); hour < Math.ceil(b / 60); hour++) counts[hour]++ })
  const ranking = rooms.map(room => {
    const begin = minute(room.open_start_time || '08:00'), finish = minute(room.open_end_time || '23:00')
    const shared = ['study_room', 'innovation_workshop', 'competition_room'].includes(room.type)
    const roomSeats = seats.filter(seat => same(seat.room_id, room.id) && seat.status !== 'disabled')
    const capacity = shared ? (room.type === 'study_room' && roomSeats.length ? roomSeats.length : Math.max(1, Number(room.capacity) || 1)) : 1
    let capacityMinutes = 0, occupiedMinutes = 0, schedules = room.status_schedules || []
    if (typeof schedules === 'string') { try { schedules = JSON.parse(schedules) } catch { schedules = [] } }
    if (!Array.isArray(schedules)) schedules = []
    if (Number.isFinite(begin) && Number.isFinite(finish) && finish > begin) for (const date of dates) {
      if(!roomSchedule.openOn(room,date)) continue
      const daily = usable.filter(row => same(row.room_id, room.id) && row.date === date).map(row => ({ start: minute(row.start_time), end: minute(row.end_time), size: shared ? Math.max(1, Number(row.participants) || 1) : 1 })).filter(row => Number.isFinite(row.start) && Number.isFinite(row.end) && row.end > row.start)
      for (let t = begin; t < finish; t++) {
        const stamp = date + ' ' + String(Math.floor(t / 60)).padStart(2, '0') + ':' + String(t % 60).padStart(2, '0')
        const scheduled=roomSchedule.matching(room,stamp,stamp+'~')[0]?.status
        const state = scheduled && scheduled!=='open' ? scheduled : room.baseStatus || room.status
        if (!['open', 'counselor_only'].includes(state)) continue
        capacityMinutes += capacity
        occupiedMinutes += Math.min(capacity, daily.filter(row => row.start <= t && t < row.end).reduce((sum, row) => sum + row.size, 0))
      }
    }
    return { id: room.id, name: room.name, rate: capacityMinutes ? Math.round(occupiedMinutes / capacityMinutes * 1000) / 10 : 0 }
  }).sort((a, b) => b.rate - a.rate || String(a.name).localeCompare(String(b.name), 'zh-CN'))
  const eligible = rows.filter(row => (VALID.has(row.status) || row.status === 'noshow') && (row.date < endDate || row.date === endDate && minute(row.start_time) <= todayMinute))
  return { days, startDate, endDate, totals: { reservations: rows.length, completed: rows.filter(row => row.status === 'completed').length, activeUsers: active.size, cancelled: rows.filter(row => row.status === 'cancelled').length, usedHours: Math.round(usedMinutes / 60 * 100) / 100, checkinRate: eligible.length ? Math.round(eligible.filter(row => hasCheckin.has(String(row.id))).length / eligible.length * 1000) / 10 : null }, statusDistribution: distribution([...Object.values(STATUS), ...(statusCounts.has('其他') ? ['其他'] : [])], statusCounts), spaceStates: distribution(STATES, stateCounts), checkinMethods: distribution([...Object.values(METHODS), ...(methodCounts.has('其他签到') ? ['其他签到'] : [])], methodCounts), peakHours: { hours: counts.map((_, i) => String(i).padStart(2, '0') + ':00'), counts }, activity: { dates, counts: dates.map(date => new Set(usable.filter(row => row.date === date).flatMap(people)).size) }, usageRanking: { rooms: ranking.map(row => row.name), rates: ranking.map(row => row.rate) }, usageRankingLabel: '预约占用率', usedHoursLabel: '实际使用时长', usingCount: usingRooms.size }
}
module.exports = { build }
