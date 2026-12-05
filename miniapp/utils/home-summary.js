var checkinWindow = require('./checkin-window')
var util = require('./util')
function reservationCard(row, now) {
  if (!row) return null
  var window = checkinWindow.getCheckinWindow(row, now)
  var cancelled = row.status === 'cancelled'
  var pending = ['pending', 'counselor_pending'].indexOf(row.status) >= 0
  return Object.assign({}, row, {
    location: [row.building_name || row.room_building_name, row.roomName || row.room_name].filter(Boolean).join(' · ') || '地点待确认',
    timeText: String(row.startTime || row.start_time || '').slice(0, 5) + ' — ' + String(row.endTime || row.end_time || '').slice(0, 5),
    statusText: util.getStatusText(row.status) || '待确认',
    canCheckin: window.canSubmit,
    hint: cancelled ? '请选择其他可用空间重新预约' : pending ? '审核结果将在这里更新' : window.message,
    reason: row.cancel_reason || row.cancelReason || row.audit_remark || '',
    actionText: cancelled ? '重新预约' : window.canSubmit ? '现场签到' : pending ? '查看审批进度' : '查看预约详情'
  })
}
function groupCard(row) {
  var members = row.members || []
  return Object.assign({}, row, {
    confirmedCount: members.filter(function (m) { return m.status === 'confirmed' }).length,
    pendingNames: members.filter(function (m) { return m.status === 'invited' }).map(function (m) { return m.name || '待确认成员' })
  })
}
module.exports = { reservationCard: reservationCard, groupCard: groupCard }
