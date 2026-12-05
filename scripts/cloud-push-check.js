// 订阅消息下发链路检查：模板字段类型、与微信实际模板的一致性、发送/跳过/失败回写
const fs = require('node:fs')
const path = require('node:path')
const { assert, memory } = require('./cloud-operations-fixture')
const push = require('../miniapp/cloudfunctions/reservationApi/push')
const templates = require('../miniapp/cloudfunctions/reservationApi/push-templates')

const PROBE = {
  applicant: '张三', room: '多功能厅有一个非常非常长的名称用于测试截断', date: '2026-11-29',
  start: '14:00', end: '16:00', result: 'approved', remark: '请提前到场', reason: '超时未签到',
  delta: -20, current: 80, title: '社团招新海报', reply: '已联系维修处理', content: '自习室灯光偏暗',
  type: 'repair', group: '周五共享空间', owner: '李四', max: 4, full: true,
  kind: '预约', summary: '海报待审核 1 · 反馈待处理 1', count: 3, seat: 'A12'
}

// 微信各字段类型的长度/格式约束
const LIMITS = { thing: 20, short_thing: 10, name: 10, phrase: 5 }
const typeOf = key => key.replace(/\d+$/, '')

function validateData(key, data) {
  assert.ok(data && typeof data === 'object', key + ' 无数据')
  for (const [field, value] of Object.entries(data)) {
    const type = typeOf(field)
    if (LIMITS[type]) assert.ok(String(value).length <= LIMITS[type] && String(value).length > 0, key + '.' + field + ' 长度非法：' + value)
    if (type === 'time') assert.match(String(value), /^\d{4}年\d{1,2}月\d{1,2}日 \d{2}:\d{2}$/, key + '.' + field + ' 时间格式非法：' + value)
    if (type === 'date') assert.match(String(value), /^\d{4}年\d{1,2}月\d{1,2}日$/, key + '.' + field + ' 日期格式非法：' + value)
    if (type === 'number') assert.ok(Number.isInteger(Number(value)) && Number(value) > 0, key + '.' + field + ' 必须为正整数：' + value)
    if (type === 'character_string') assert.match(String(value), /^[\x20-\x7e]{1,32}$/, key + '.' + field + ' 只能放数字与符号：' + value)
  }
}

;(async () => {
  // 1. 模板 ID 非空且唯一（POSTER 按设计复用 APPROVED）
  const ids = Object.entries(templates).filter(([key]) => key !== 'POSTER').map(([, t]) => t.templateId).filter(Boolean)
  assert.ok(ids.length >= 8, '已配置模板不足 8 个')
  assert.ok(ids.every(id => typeof id === 'string' && id.length > 10), '模板 ID 格式异常')
  assert.equal(new Set(ids).size, ids.length, '模板 ID 重复')
  assert.equal(templates.POSTER.templateId, templates.APPROVED.templateId, 'POSTER 应复用审核结果模板')

  // 2. 每个模板的字段类型合法
  for (const key of Object.keys(templates)) validateData(key, templates[key].build(PROBE))

  // 3. 与微信侧实际模板比对（存在导出文件时强制校验字段顺序）
  const verifyFile = path.join(__dirname, '..', '.codex-tools', 'push-verify.json')
  if (fs.existsSync(verifyFile)) {
    const verify = JSON.parse(fs.readFileSync(verifyFile, 'utf8'))
    for (const item of verify.report) {
      const tpl = templates[item.key]
      if (!tpl || !item.found) continue
      const expected = Object.keys(tpl.build(PROBE))
      assert.deepEqual(expected, item.actual, item.key + ' 字段与微信模板不一致：代码 ' + expected.join(',') + ' / 实际 ' + item.actual.join(','))
    }
    console.log('cloud-push-check 已按微信实际模板核对字段顺序')
  }

  // 4. attach / flush 行为
  const store = memory({ users: [{ id: 1, openid: 'o_test_123' }], notifications: [] })
  const row = await store.insert('notifications', { user_id: 1, type: 'reservation_reminder', data: { reservationId: 9 }, ...push.attach('CHECKIN', PROBE) })
  assert.equal(row.push_status, 'pending')
  const sent = []
  const cloud = { openapi: { subscribeMessage: { async send(payload) { sent.push(payload) } } } }
  const result = await push.flush(cloud, store)
  assert.equal(result.sent, 1)
  assert.equal(sent[0].templateId, templates.CHECKIN.templateId)
  assert.ok(sent[0].page.includes('id=9'))
  assert.equal((await store.get('notifications', row.id)).push_status, 'sent')

  // 5. 无 openid 跳过
  const store2 = memory({ users: [{ id: 2 }], notifications: [] })
  await store2.insert('notifications', { user_id: 2, ...push.attach('CREDIT', PROBE) })
  assert.equal((await push.flush({ openapi: { subscribeMessage: { async send() {} } } }, store2)).skipped, 1)

  // 6. 发送失败落 failed，不卡在 pending
  const store3 = memory({ users: [{ id: 3, openid: 'o_fail' }], notifications: [] })
  const failRow = await store3.insert('notifications', { user_id: 3, ...push.attach('APPROVED', PROBE) })
  await push.flush({ openapi: { subscribeMessage: { async send() { throw Object.assign(new Error('no permission'), { errCode: 43101 }) } } } }, store3)
  assert.equal((await store3.get('notifications', failRow.id)).push_status, 'failed')

  console.log('cloud-push-check passed: 字段类型、与微信模板一致性、发送/跳过/失败回写')
})().catch(error => { console.error(error); process.exitCode = 1 })
