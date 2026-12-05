// 订阅消息模板（服务端下发）
// 关键词顺序已于 2026-11-28 通过 GET /admin/push/verify 实读微信侧模板确认；
// 模板在公众平台被改动后，必须重跑该接口核对，不要凭记忆改。
//
// 类型约束（微信）：
//   thing ≤20 字 / short_thing ≤10 字 / name ≤10 字 / phrase ≤5 字
//   character_string ≤32 位，只放数字与符号
//   time = yyyy年M月d日 HH:mm，date = yyyy年M月d日，number = 整数

const CUT = (value, max) => String(value == null ? '' : value).slice(0, max)
const thing = value => CUT(value, 20)
const shortThing = value => CUT(value, 10)
const nameText = value => CUT(value, 10)
const digits = value => CUT(String(value == null ? '' : value).replace(/[^\dA-Za-z-]/g, ''), 32) || '-'

function splitDate(date) {
  const m = String(date || '').match(/^(\d{4})-(\d{2})-(\d{2})$/)
  return m ? { y: m[1], m: Number(m[2]), d: Number(m[3]) } : null
}

function dateText(date) {
  const p = splitDate(date)
  return p ? `${p.y}年${p.m}月${p.d}日` : ''
}

function timeText(date, time) {
  const p = splitDate(date)
  const t = CUT(time, 5)
  if (!p || !/^\d{2}:\d{2}$/.test(t)) return ''
  return `${p.y}年${p.m}月${p.d}日 ${t}`
}

// character_string 允许数字与符号；实测 "15:00-16:00" 可正常下发
// （此前的 47003 是 data 结构问题，与这里的格式无关）
function clockRange(start, end) {
  const a = CUT(start, 5)
  const b = CUT(end, 5)
  return /^\d{2}:\d{2}$/.test(a) && /^\d{2}:\d{2}$/.test(b) ? `${a}-${b}` : '--:--'
}

function todayText() {
  const d = new Date(Date.now() + 8 * 3600000)
  return `${d.getUTCFullYear()}年${d.getUTCMonth() + 1}月${d.getUTCDate()}日 00:00`
}

const FEEDBACK_TYPES = { suggestion: '建议', complaint: '投诉', repair: '报修', other: '其他' }

module.exports = {
  // 审核结果提醒：申请人 / 预约项目 / 活动时间段 / 审核结果 / 审核说明
  APPROVED: {
    page: 'pages/reservation-detail/reservation-detail',
    templateId: 'IDUQY160HtvuOf2xyBC78xxdMmCmluRncHMNzXXUmqE',
    build: v => ({
      thing25: nameText(v.applicant || '同学'),
      thing15: thing(v.room),
      character_string14: clockRange(v.start, v.end),
      phrase5: v.result === 'approved' ? '已通过' : v.result === 'cancelled' ? '已取消' : '未通过',
      thing8: thing(v.remark || '请按预约时段使用')
    })
  },
  // 签到提醒：签到地点 / 活动日期 / 预约时间 / 签到时间 / 签到状态
  CHECKIN: {
    page: 'pages/reservation-detail/reservation-detail',
    templateId: 'af_1Qj13ZTk_BV7UR87HZxjLAweORgw1qVXH9Njw6Ok',
    build: v => ({
      thing4: thing(v.room),
      // 模板把「活动日期」定义成了 time 类型，只能传「yyyy年M月d日 HH:mm」
      time8: timeText(v.date, v.start),
      time19: timeText(v.date, v.start),
      time3: timeText(v.date, v.start),
      phrase21: '待签到'
    })
  },
  // 预约即将结束提醒：空间名称 / 座位编号 / 开始时间 / 结束时间 / 温馨提示
  ENDING: {
    page: 'pages/reservation-detail/reservation-detail',
    templateId: 'iBp0BBRBQFAdPzTMfFR-MSDTDSgNw6LwsQEMH5CDwdQ',
    build: v => ({
      thing4: thing(v.room),
      character_string7: digits(v.seat || 'ALL'),
      time8: timeText(v.date, v.start),
      time2: timeText(v.date, v.end),
      thing3: thing('请按时结束使用并整理空间')
    })
  },
  // 积分变更通知：变更原因 / 变更数量 / 当前积分 / 学员名称 / 变更时间
  CREDIT: {
    page: 'pages/credit-detail/credit-detail',
    templateId: 'hEH-xm-Z7NFLlJgRR1qtEKoo0NjJOvocxIxOTcDvg64',
    build: v => ({
      thing3: thing(v.reason),
      thing2: String(Number(v.delta) > 0 ? '+' + v.delta : v.delta) + '分',
      thing1: String(Number(v.current) || 0) + '分',
      thing12: nameText(v.applicant || '同学'),
      date4: dateText(v.date) || todayText().split(' ')[0]
    })
  },
  // 候补结果通知：候补结果 / 姓名 / 活动名称 / 活动时间 / 温馨提示
  WAITLIST: {
    page: 'pages/reservation-detail/reservation-detail',
    templateId: 'l0m6n2i4UhHmSaqMBN_m1aLkFGwh_PrHnEFFvpIIiEs',
    build: v => ({
      phrase1: v.expired ? '已过期' : '已递补',
      thing6: nameText(v.applicant || '同学'),
      thing2: thing(v.room),
      time3: timeText(v.date, v.start),
      thing5: thing(v.expired ? '候补已过期，可重新预约' : '已转为正式预约，请准时签到')
    })
  },
  // 拼团进度通知：拼团状态 / 拼团名称 / 组团人 / 成团人数 / 温馨提示
  GROUP: {
    page: 'pages/group-list/group-list',
    templateId: 'EM_gP8r-vEYpswkxqqShMDJ2f9OEiTQ4ZP6zRP8FiGg',
    build: v => ({
      phrase4: v.full ? '已成团' : '新成员',
      thing5: thing(v.group),
      thing6: nameText(v.owner || '同学'),
      number2: Number(v.max) || 2,
      thing3: thing('请按预约时段到场')
    })
  },
  // 意见反馈通知：问题类型 / 异常原因 / 反馈结果 / 备注
  FEEDBACK: {
    page: 'pages/feedback/feedback',
    templateId: 'UGzOFP2MjzoalutEXZelmBwTKNDvsZ_EXzM36p43gZQ',
    build: v => ({
      thing1: shortThing(FEEDBACK_TYPES[v.type] || '建议'),
      thing2: thing(v.content),
      thing3: thing(v.reply),
      thing4: thing('如仍有问题，可再次提交反馈')
    })
  },
  // 海报审核复用「审核结果提醒」：申请人 / 海报名称 / 张贴日期 / 结果 / 说明
  POSTER: {
    page: 'pages/poster-apply/poster-apply',
    templateId: 'IDUQY160HtvuOf2xyBC78xxdMmCmluRncHMNzXXUmqE',
    build: v => ({
      thing25: nameText(v.applicant || '同学'),
      thing15: thing(v.title),
      character_string14: digits(String(v.start || '').replace(/-/g, '') + '-' + String(v.end || '').replace(/-/g, '')),
      phrase5: v.result === 'approved' ? '已通过' : '未通过',
      thing8: thing(v.remark || '请按指定位置张贴')
    })
  },
  // 待审批通知：申请类型 / 申请人 / 预约时间 / 任务名称 / 审批人数
  ADMIN_PENDING: {
    page: 'pages/admin-home/admin-home',
    templateId: 'T0Lm-_0OzSPN13rGg20M4vVZnHsNkEBsRk_21OWdJrU',
    build: v => ({
      short_thing23: shortThing(v.kind || '待审批'),
      name1: nameText(v.applicant || '同学'),
      time16: timeText(v.date, v.start) || todayText(),
      thing7: thing(v.summary || '待处理事项'),
      number8: Number(v.count) || 1
    })
  }
}
