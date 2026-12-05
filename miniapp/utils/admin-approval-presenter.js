var ROOM_TYPE_LABELS = {
  study_room: '自习室',
  seminar_room: '共享空间',
  media_room: '影音室',
  competition_room: '备赛间',
  roadshow_space: '路演空间',
  dance_room: '舞蹈室',
  reading_room: '阅览室',
  multi_purpose_hall: '多功能厅',
  party_room: '活动室'
}

var BUILDING_LABELS = {
  1: 'B座',
  2: 'C座',
  3: 'D座'
}

function valueOf(row, keys) {
  for (var i = 0; i < keys.length; i += 1) {
    if (row && row[keys[i]] !== undefined && row[keys[i]] !== null) return row[keys[i]]
  }
  return ''
}

var USER_STATUS_LABELS = { active:'正常', restricted:'受限', disabled:'停用', banned:'已封禁', blocked:'冻结' }

function toCard(row) {
  var status = valueOf(row, ['status'])
  var startTime = valueOf(row, ['startTime', 'start_time'])
  var endTime = valueOf(row, ['endTime', 'end_time'])
  var buildingId = Number(valueOf(row, ['roomBuildingId', 'room_building_id', 'buildingId', 'building_id']))
  var buildingName = valueOf(row, ['roomBuildingName', 'room_building_name', 'buildingName', 'building_name'])
  var creditScore = valueOf(row, ['credit_score', 'creditScore'])
  var hasCredit = (typeof creditScore === 'number' || (typeof creditScore === 'string' && creditScore.trim() !== '')) && isFinite(Number(creditScore))
  var userStatus = valueOf(row, ['user_status', 'userStatus'])

  return Object.assign({}, row, {
    id: Number(valueOf(row, ['id'])),
    userName: valueOf(row, ['userName', 'user_name', 'real_name', 'nickname']) || '姓名未提供',
    studentId: valueOf(row, ['studentId', 'student_id', 'student_no']) || '学号未提供',
    roomName: valueOf(row, ['roomName', 'room_name']) || '房间未提供',
    roomTypeLabel: ROOM_TYPE_LABELS[valueOf(row, ['roomType', 'room_type'])] || '其他空间',
    buildingLabel: buildingName || BUILDING_LABELS[buildingId] || '楼栋信息暂缺',
    credit_score: hasCredit ? Number(creditScore) : null,
    creditScoreText: hasCredit ? String(Number(creditScore)) : '暂未获取',
    user_status: userStatus,
    userStatusLabel: USER_STATUS_LABELS[userStatus] || (userStatus ? '状态未知' : '暂未获取'),
    date: valueOf(row, ['date']),
    timeSlot: startTime && endTime ? startTime + '-' + endTime : valueOf(row, ['timeSlot', 'time_slot']),
    purpose: valueOf(row, ['purpose']) || '用途未填写',
    participants: Number(valueOf(row, ['participants', 'participantCount', 'participant_count'])) || 0,
    createdAt: valueOf(row, ['createdAt', 'created_at']),
    rejectReason: valueOf(row, ['rejectReason', 'reject_reason']),
    cancelReason: valueOf(row, ['cancelReason', 'cancel_reason']),
    status: status,
    isPriority: status === 'counselor_pending',
    queueLabel: status === 'counselor_pending' ? '重点预约复核' : '预约审核'
  })
}

module.exports = {
  ROOM_TYPE_LABELS: ROOM_TYPE_LABELS,
  toCard: toCard
}
