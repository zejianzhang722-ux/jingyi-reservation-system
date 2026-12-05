const cloud = require('wx-server-sdk')
const { createStore } = require('./store')
const { createAuth, presentUser } = require('./auth')
const {paginate}=require('./table-sort')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })

// HTTP 网关拿不到 openid，小程序端用 wx.cloud.callFunction 调这里取
function openidOf() {
  try { return cloud.getWXContext().OPENID || '' } catch { return '' }
}

function fail(message, status = 400) {
  const error = new Error(message)
  error.status = status
  throw error
}

function requireUser(req) {
  if (!req.user) fail('请先登录', 401)
  return req.user
}

function requireAdmin(req) {
  const user = requireUser(req)
  if (!['admin', 'super_admin', 'counselor'].includes(user.role)) fail('无权访问', 403)
  return user
}

function requireSuper(req) {
  if (requireAdmin(req).role !== 'super_admin') fail('无权访问', 403)
  return req.user
}

// HTTP 网关调用没有 openid，取不到时返回空串，不影响业务
function wxOpenid() {
  try { return cloud.getWXContext().OPENID || '' } catch { return '' }
}

exports.main = async event => {
  if (event?.Type === 'Timer' && event.TriggerName === 'reservationMaintenance' && !cloud.getWXContext().SOURCE) return runMaintenance()
  const http = !!event.httpMethod
  const headers = Object.fromEntries(Object.entries(event.headers || {}).map(([key, value]) => [key.toLowerCase(), value]))
  let response
  try {
    if (event.action === 'openid') {
      const openid = cloud.getWXContext().OPENID || ''
      if (!openid) throw Object.assign(new Error('未获取到 openid'), { status: 400 })
      return { code: 200, message: 'success', data: { openid } }
    }
    if (event.action === 'bootstrap') {
      const data = await require('./bootstrap')(event, cloud.database())
      return { code: 200, message: 'success', data }
    }
    const body = http ? JSON.parse(event.body ? (event.isBase64Encoded ? Buffer.from(event.body, 'base64').toString() : event.body) : '{}') : event.data || {}
    const req = {
      method: String(event.httpMethod || event.method || 'GET').toUpperCase(),
      path: String(event.path || '/').replace(/^\/api\/v1(?=\/|$)/, '') || '/',
      query: event.queryStringParameters || event.query || {},
      body,
      headers
    }
    if (req.method === 'OPTIONS') return { statusCode: 204, headers: corsHeaders(), body: '' }
    const store = createStore(cloud.database())
    if (req.method === 'GET' && req.path === '/app-info') {
      const result = { code: 200, message: 'success', data: await require('./branding').get(store) }
      return http ? { statusCode: 200, headers: { ...corsHeaders(), 'Content-Type': 'application/json; charset=utf-8' }, body: JSON.stringify(result) } : result
    }
    if (req.method === 'GET' && ['/health', '/ops/ready'].includes(req.path)) {
      let initialized
      try { initialized = await store.get('settings', 'initialized') } catch { fail('预约服务暂不可用', 503) }
      if (!initialized) fail('预约服务尚未初始化', 503)
      const result = { code: 200, message: 'success', data: { status: 'ready' } }
      return http ? { statusCode: 200, headers: { ...corsHeaders(), 'Content-Type': 'application/json; charset=utf-8' }, body: JSON.stringify(result) } : result
    }
    const auth = await createAuth(store, fail, { openid: wxOpenid() })
    const services = { store, cloud, fail, paginate, requireUser, requireAdmin, requireSuper, presentUser }
    if (!req.path.startsWith('/auth/login/') && req.path !== '/auth/refresh') await auth.authenticate(req)
    if (req.method === 'POST' && req.path === '/admin/tasks/run') {
      requireSuper(req)
      const result = { code:200, message:'success', data:await runMaintenance() }
      return http ? { statusCode:200, headers:{...corsHeaders(),'Content-Type':'application/json'}, body:JSON.stringify(result) } : result
    }
    let data = await auth.handle(req)
    if(data===undefined && req.method==='GET' && req.path==='/student/home-summary') data=await require('./home-summary').handle(req,services)
    for (const name of ['branding', 'management', 'reservations', 'checkin', 'backup', 'accounts', 'content', 'operations', 'verification']) {
      if (data !== undefined) break
      data = await require('./' + name).handle(req, services)
    }
    if (data === undefined) fail('该云端功能尚未接入', 501)
    response = { code: 200, message: 'success', data: await require('./media').present(data, cloud) }
    // 事务已提交，再补发订阅消息；只写操作后触发，避免 GET 每次多查一次
    if (['POST','PUT'].includes(req.method) && !/\/(?:status-preview|import-preview)$/.test(req.path)) {
      try { await require('./push').flush(cloud, store) } catch (error) { console.error('push_flush_failed', error.message) }
    }
  } catch (error) {
    response = { code: error.status || 500, message: error.status ? error.message : '云端服务暂不可用', data: null }
    if (!error.status) console.error('reservation_api_error', error.message)
  }
  return http ? { statusCode: response.code, headers: { ...corsHeaders(), 'Content-Type': 'application/json; charset=utf-8' }, body: JSON.stringify(response) } : response
}

async function runMaintenance() {
  const store=createStore(cloud.database())
  const result=await require('./scheduler').run({store,fail,promoteWaitlist:require('./reservations').promoteWaitlist})
  await store.put('settings',{id:'scheduler-last-run',finished_at:new Date().toISOString(),counts:result})
  // 补发上轮未成功的订阅消息（含失败重试）
  try { await require('./push').flush(cloud, store, 20) } catch (error) { console.error('push_flush_failed', error.message) }
  return result
}

function corsHeaders() {
  const origin = process.env.ADMIN_ORIGIN
  return origin ? { 'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Headers': 'Content-Type,Authorization,Idempotency-Key', 'Access-Control-Allow-Methods': 'GET,POST,PUT,DELETE,OPTIONS', Vary: 'Origin' } : {}
}
