// 订阅消息模板配置（单一来源）
//
// 使用步骤：
// 1. 微信小程序管理页 → 功能 → 订阅消息 → 我的模板 → 从公共模板库选用对应模板
// 2. 把每个模板的 Template ID 填到下面 templateId
// 3. 核对 keywordKeys 与选用模板的关键词顺序一致（不一致时按模板实际关键词改）
// 4. 小程序端「订阅消息管理」页会自动显示已配置状态，提交预约时会拉起授权弹窗
//
// 注意：模板 ID 不是密钥，可以入库；但仍建议只在发布前填写，避免测试环境误发。

module.exports = {
  templates: {
    APPROVED: {
      name: '预约审核结果',
      desc: '预约通过或驳回后提醒',
      templateId: 'IDUQY160HtvuOf2xyBC78xxdMmCmluRncHMNzXXUmqE',
      // 公共模板库建议选：预约结果通知 / 审核结果通知
      keywordKeys: ['thing1', 'time2', 'phrase3', 'thing4'],
      keywordLabels: ['预约项目', '预约时间', '审核结果', '备注'],
      preview: { thing1: '多功能厅', time2: '2026-11-29 14:00-16:00', phrase3: '已通过', thing4: '请提前10分钟到场' }
    },
    CHECKIN: {
      name: '签到提醒',
      desc: '预约开始前提醒及时签到',
      templateId: 'af_1Qj13ZTk_BV7UR87HZxjLAweORgw1qVXH9Njw6Ok',
      // 公共模板库建议选：预约提醒 / 日程提醒
      keywordKeys: ['thing1', 'time2', 'thing3'],
      keywordLabels: ['预约项目', '开始时间', '地点'],
      preview: { thing1: '自习室 A-12 号座', time2: '2026-11-29 14:00', thing3: 'B座 301' }
    },
    CREDIT: {
      name: '信用分变动',
      desc: '扣分、加分后提醒查看原因',
      templateId: 'hEH-xm-Z7NFLlJgRR1qtEKoo0NjJOvocxIxOTcDvg64',
      // 公共模板库建议选：积分变动通知 / 账户变动通知
      keywordKeys: ['thing1', 'number2', 'number3'],
      keywordLabels: ['变动原因', '本次变动', '当前分值'],
      preview: { thing1: '超时未签到', number2: '-20', number3: '80' }
    },
    ENDING: {
      name: '结束提醒',
      desc: '预约结束前提醒按时结束使用',
      templateId: 'iBp0BBRBQFAdPzTMfFR-MSDTDSgNw6LwsQEMH5CDwdQ',
      keywordKeys: ['thing1', 'time2'],
      keywordLabels: ['预约项目', '结束时间'],
      preview: { thing1: '共享空间 2 号', time2: '2026-11-29 16:00' }
    },
    WAITLIST: {
      name: '候补结果',
      desc: '排到候补名额或候补过期时提醒',
      templateId: 'l0m6n2i4UhHmSaqMBN_m1aLkFGwh_PrHnEFFvpIIiEs',
      keywordKeys: ['thing1', 'time2', 'thing3'],
      keywordLabels: ['预约项目', '使用时间', '提示'],
      preview: { thing1: '多功能厅', time2: '2026-11-29 14:00', thing3: '请在开始前完成签到' }
    },
    GROUP: {
      name: '组团进度',
      desc: '成员加入、组团成团、组团审核结果',
      templateId: 'EM_gP8r-vEYpswkxqqShMDJ2f9OEiTQ4ZP6zRP8FiGg',
      keywordKeys: ['thing1', 'thing2', 'phrase3'],
      keywordLabels: ['组团名称', '当前进度', '状态'],
      preview: { thing1: '周五共享空间', thing2: '3/4 人', phrase3: '已成团' }
    },
    POSTER: {
      name: '海报审核结果',
      desc: '海报申请通过或驳回后提醒（复用审核结果模板）',
      templateId: 'IDUQY160HtvuOf2xyBC78xxdMmCmluRncHMNzXXUmqE',
      keywordKeys: ['thing1', 'time2', 'phrase3', 'thing4'],
      keywordLabels: ['海报名称', '张贴起始日', '审核结果', '备注'],
      preview: { thing1: '兴趣小组活动海报', time2: '2026-11-29 00:00', phrase3: '已通过', thing4: '请张贴在 3 号位' }
    },
    FEEDBACK: {
      name: '反馈回复',
      desc: '提交的意见建议被回复时提醒',
      templateId: 'UGzOFP2MjzoalutEXZelmBwTKNDvsZ_EXzM36p43gZQ',
      keywordKeys: ['thing1', 'thing2'],
      keywordLabels: ['反馈内容', '回复内容'],
      preview: { thing1: '自习室灯光偏暗', thing2: '已联系维修，本周处理' }
    },
    ADMIN_PENDING: {
      name: '管理端待办提醒',
      desc: '有新的预约/海报/反馈/组团待处理时提醒协助者（模板待选用）',
      templateId: 'T0Lm-_0OzSPN13rGg20M4vVZnHsNkEBsRk_21OWdJrU',
      keywordKeys: ['thing1', 'number2', 'time3'],
      keywordLabels: ['待办类型', '待处理数量', '时间'],
      preview: { thing1: '预约待审核', number2: '3', time3: '2026-11-29 09:00' }
    }
  }
}
