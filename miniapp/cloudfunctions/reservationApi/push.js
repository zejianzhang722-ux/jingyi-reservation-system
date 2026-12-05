// 订阅消息下发（outbox 模式）
// 站内通知写入时带上 push_* 字段，事务提交后由 flush() 统一发送，避免在事务里做网络请求。
const templates = require('./push-templates')

const MINIPROGRAM_STATE = process.env.PUSH_STATE || 'developer'

function payloadFor(kind, vars) {
  const template = templates[kind]
  if (!template || !template.templateId) return null
  try {
    return { templateId: template.templateId, page: template.page, data: template.build(vars || {}) }
  } catch (error) {
    console.error('push_build_failed', kind, error.message)
    return null
  }
}

// 在事务内调用：把推送意图挂在通知记录上
function attach(kind, vars) {
  const payload = payloadFor(kind, vars)
  if (!payload) return {}
  return { push_kind: kind, push_status: 'pending', push_vars: vars || {} }
}

async function sendOne(cloud, store, row) {
  const payload = payloadFor(row.push_kind, row.push_vars)
  if (!payload) return { status: 'failed', error: 'template-missing' }
  const person = await store.get(require('./push-target').adminNotice(row)?'admins':'users',row.user_id)
  const openid = person && person.openid
  if (!openid) return { status: 'skipped', error: 'openid-missing' }
  const page = row.push_kind==='ADMIN_PENDING'?require('./admin-notice-target').target(row):row.push_kind==='GROUP'&&row.data?.groupId ? 'pages/group-reserve/group-reserve?mode=detail&groupId='+encodeURIComponent(row.data.groupId) : payload.page + (row.data && row.data.reservationId ? '?id=' + row.data.reservationId : '')
  const message = { touser: openid, templateId: payload.templateId, page, data: payload.data, miniprogramState: MINIPROGRAM_STATE }
  try {
    await cloud.openapi.subscribeMessage.send(message)
    return { status: 'sent' }
  } catch (error) {
    // 云调用不可用（如 -501001 access_token 无效）时回退 HTTP 通道
    const cloudError = String(error.errCode || '') + ' ' + String(error.message || '')
    if([43101,47003,40003].includes(Number(error.errCode)))return {status:'failed',error:cloudError.slice(0,200)}
    try {
      await require('./wechat').sendMessage(message)
      console.log('push_sent_via_http', row.push_kind, cloudError.slice(0, 80))
      return { status: 'sent' }
    } catch (fallbackError) {
      // 常见失败：用户未授权（43101）、模板关键词不匹配（47003）、openid 无效
      console.error('push_send_failed', row.push_kind, fallbackError.errCode || '', fallbackError.message, '| cloud:', cloudError.slice(0, 80))
      return { status: 'failed', error: String(fallbackError.errCode || fallbackError.message).slice(0, 200) }
    }
  }
}

// 事务提交后调用：把待发通知逐条发出并回写状态
async function flush(cloud, store, limit = 5) {
  if (!cloud || !cloud.openapi) return { sent: 0, failed: 0, skipped: 0 }
  let rows = []
  try { rows = await store.list('notifications', { push_status: 'pending' }) } catch { return { sent: 0, failed: 0, skipped: 0 } }
  const result = { sent: 0, failed: 0, skipped: 0 }
  for (const row of rows.slice(0, Math.max(1, limit))) {
    const claimed=await store.transaction(async tx=>{
      const current=await tx.get('notifications',row.id)
      if(!current||current.push_status!=='pending')return null
      const claim={...current,push_status:'sending',push_claim_id:require('node:crypto').randomUUID(),push_claimed_at:new Date().toISOString()}
      await tx.put('notifications',claim);return claim
    })
    if(!claimed)continue
    const outcome = await sendOne(cloud, store, claimed)
    result[outcome.status] = (result[outcome.status] || 0) + 1
    try {
      await store.transaction(async tx=>{const current=await tx.get('notifications',row.id);if(current?.push_claim_id!==claimed.push_claim_id)return;const at=new Date().toISOString();await tx.put('notifications',{...current,push_status:outcome.status,push_error:outcome.error||null,push_at:at,...(outcome.status==='sent'?{last_push_sent_at:at}:{})})})
      if(outcome.status==='sent')await consumeQuota(store,claimed.user_id,claimed.push_kind,require('./push-target').adminNotice(claimed)?'admin':'student')
      if(outcome.status==='failed'&&/^43101\b/.test(outcome.error||''))await store.transaction(async tx=>{const role=require('./push-target').adminNotice(claimed)?'admin':'student',counts=await readQuota(tx,claimed.user_id,role);counts[claimed.push_kind]=0;await writeQuota(tx,claimed.user_id,counts,role)})
    } catch (error) {
      console.error('push_mark_failed', row.id, error.message)
    }
  }
  return result
}

// 管理端待办：按「管理员 + 自然日」聚合成一条汇总，避免每条待办都消耗一次订阅额度
const PENDING_LABELS = {
  reservation_pending: '预约待审核',
  group_pending: '组团待审核',
  poster_pending: '海报待审核',
  feedback_pending: '反馈待处理'
}
const DIGEST_THROTTLE_MS = 30 * 60000

function beijingDay(iso) {
  const d = new Date(new Date(iso).getTime() + 8 * 3600000)
  return d.toISOString().slice(0, 10)
}

async function notifyAdmins(tx, info) {
  let admins = []
  try { admins = await tx.list('admins') } catch { return 0 }
  const at = new Date().toISOString()
  const day = beijingDay(at)
  let sent = 0
  for (const admin of admins) {
    if (admin.status !== 'active') continue
    if (!['admin', 'counselor', 'super_admin'].includes(admin.role)) continue
    if(['poster_pending','feedback_pending'].includes(info.kind)&&!['counselor','super_admin'].includes(admin.role))continue
    if(info.buildingId&&admin.role!=='super_admin'&&admin.scope_type!=='global'&&String(admin.building_id)!==String(info.buildingId))continue
    try {
      const id = 'admin-digest:' + admin.id + ':' + day
      const existing = await tx.get('notifications', id)
      const counts = Object.assign({}, (existing && existing.data && existing.data.counts) || {})
      counts[info.kind] = (counts[info.kind] || 0) + 1
      const order = Object.keys(PENDING_LABELS).filter(key => counts[key])
      const summary = order.map(key => PENDING_LABELS[key] + ' ' + counts[key]).join(' · ')
      const total = order.reduce((sum, key) => sum + counts[key], 0)
      // 同一天内 30 分钟只推一次，其余靠站内角标
      const lastSent=existing?.last_push_sent_at||(existing?.push_status==='sent'?existing.push_at:null)
      const lastPush = lastSent ? Date.parse(lastSent) : 0
      const allowPush = existing?.push_status!=='sending'&&(!lastPush || Date.now() - lastPush > DIGEST_THROTTLE_MS)
      const push = allowPush ? attach('ADMIN_PENDING', { kind: info.short || '待审', applicant: info.applicant, date: info.date, start: info.start, summary: summary, count: total }) : {}
      await tx.put('notifications', {
        ...existing,
        id,
        user_id: admin.id,
        recipient_role: admin.role,
        type: 'admin_digest',
        title: '待办汇总',
        content: summary,
        data: { counts, total, latest: info.data || {} },
        is_read: 0,
        created_at: existing ? existing.created_at : at,
        updated_at: at,
        ...(push || {})
      })
      if (allowPush) sent++
    } catch (error) {
      console.error('admin_notify_failed', admin.id, error.message)
    }
  }
  return sent
}


// ── 额度记账 ───────────────────────────────────────────────
// 微信没有「查询剩余订阅额度」的接口，只能由服务端近似记账：
// 用户授权成功 +1，消息发送成功 -1。用于前端展示"大概还能收几条"。
const QUOTA_MAX = 5

function quotaId(userId,role) {
  return 'push-quota:' + (role?(role==='student'?'student':'admin')+':':'') + userId
}

async function readQuota(store, userId, role) {
  try {
    const row = await store.get('settings', quotaId(userId,role))
    if(row)return row.counts||{}
    const legacy=role?await store.get('settings',quotaId(userId)):null
    return Object.fromEntries(Object.entries(legacy?.counts||{}).filter(([key])=>role==='student'?key!=='ADMIN_PENDING':key==='ADMIN_PENDING'))
  } catch { return {} }
}

async function writeQuota(store, userId, counts, role) {
  const clean = {}
  for (const key of Object.keys(counts)) clean[key] = Math.max(0, Math.min(QUOTA_MAX, Number(counts[key]) || 0))
  await store.put('settings', { id: quotaId(userId,role), counts: clean, updated_at: new Date().toISOString() })
  return clean
}

async function grantQuota(store, userId, keys, role) {
 return store.transaction(async tx=>{const counts = await readQuota(tx, userId,role)
  for (const key of keys) counts[key] = (Number(counts[key]) || 0) + 1
  if(role&&role!=='student'&&keys.includes('ADMIN_PENDING')){
    const digest=await tx.get('notifications','admin-digest:'+userId+':'+beijingDay(new Date().toISOString()))
    if(digest?.push_status==='failed'&&/^43101\b/.test(digest.push_error||''))await tx.put('notifications',{...digest,push_status:'pending',push_error:null})
  }
  return writeQuota(tx, userId, counts,role)})
}

async function consumeQuota(store, userId, key, role) {
 return store.transaction(async tx=>{const counts = await readQuota(tx, userId,role)
  if (!counts[key]) return counts
  counts[key] = Number(counts[key]) - 1
  return writeQuota(tx, userId, counts,role)})
}

module.exports = { attach, flush, payloadFor, notifyAdmins, readQuota, grantQuota, consumeQuota, quotaId }
