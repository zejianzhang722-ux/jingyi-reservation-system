const crypto = require('node:crypto')
const bcrypt = require('bcryptjs')
const jwt = require('jsonwebtoken')

function presentUser(record) {
  const { password, password_hash, card_no, card_hash, openid, dorm_building, dormBuilding, ...safe } = record
  return { ...safe, ...require('./profile-fields').present(record), name: record.name || record.real_name || record.username }
}

async function createAuth(store, fail, context = {}) {
  const settings = await store.get('settings', 'token-key')
  if (!settings) fail('云端服务尚未初始化', 503)
  const key = settings.secret
  // 小程序端登录时把 openid 落到账号上，供订阅消息下发使用
  async function rememberOpenid(user, table) {
    const openid = context.openid
    if (!openid || user.openid === openid) return
    try {
      const { capabilities, ...persisted } = user
      await store.put(table, { ...persisted, openid })
      user.openid = openid
    } catch (error) {
      console.error('openid_persist_failed', user.id, error.message)
    }
  }
  function issue(user) {
    const claims = { sub: user.id, role: user.role, version: Number(user.auth_version || 0) }
    return {
      token: jwt.sign({ ...claims, type: 'access' }, key, { expiresIn: '2h', jwtid: crypto.randomUUID() }),
      refreshToken: jwt.sign({ ...claims, type: 'refresh' }, key, { expiresIn: '7d', jwtid: crypto.randomUUID() }),
      userInfo: presentUser(user)
    }
  }
  async function verify(token, type) {
    let decoded
    try { decoded = jwt.verify(token, key, { algorithms: ['HS256'] }) } catch { fail('登录状态已失效，请重新登录', 401) }
    if (decoded.type !== type || await store.get('revocations', decoded.jti)) fail('登录状态已失效，请重新登录', 401)
    const table = decoded.role === 'student' ? 'users' : 'admins'
    const user = await store.get(table, decoded.sub)
    if (!user || user.deleted_at || user.status !== 'active' || user.role !== decoded.role) fail('账号不可用', 401)
    if (Number(decoded.version || 0) !== Number(user.auth_version || 0)) fail('登录状态已失效，请重新登录', 401)
    if (['admin','counselor','super_admin'].includes(user.role)) user.capabilities = await require('./accounts').activeCapabilities(store,user.id)
    return { user, decoded }
  }
  return {
    presentUser,
    async authenticate(req) {
      const token = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '')
      if (!token) return
      req.user = (await verify(token, 'access')).user
    },
    async handle(req) {
      if (req.method !== 'POST' || !req.path.startsWith('/auth/')) return undefined
      if (req.path === '/auth/refresh') {
        const { user, decoded } = await verify(req.body.refreshToken || '', 'refresh')
        return store.transaction(async tx => {
          if (await tx.get('revocations', decoded.jti)) fail('登录状态已失效，请重新登录', 401)
          await tx.insert('revocations', { id: decoded.jti, expires_at: decoded.exp * 1000 })
          return issue(user)
        })
      }
      if (req.path === '/auth/logout') {
        if (!req.user) fail('请先登录', 401)
        const token = req.headers.authorization.replace(/^Bearer\s+/i, '')
        const decoded = jwt.verify(token, key, { algorithms: ['HS256'] })
        await store.transaction(async tx => {
          const table = req.user.role === 'student' ? 'users' : 'admins'
          const current = await tx.get(table, req.user.id)
          await tx.put(table, { ...current, auth_version: Number(current.auth_version || 0) + 1 })
          await tx.put('revocations', { id: decoded.jti, expires_at: decoded.exp * 1000 })
        })
        return {}
      }
      const student = req.path === '/auth/login/student'
      const admin = ['/auth/login/admin', '/auth/login/admin-miniapp'].includes(req.path)
      if (!student && !admin) return undefined
      const identity = String(student ? req.body.studentNo || '' : req.body.username || '').trim()
      const password = String(student ? req.body.cardNo || '' : req.body.password || '')
      if (!identity || !password || identity.length > 80 || password.length > 128) fail('账号或密码错误', 401)
      const rateId = crypto.createHash('sha256').update((student ? 'student:' : 'admin:') + identity).digest('hex')
      await store.transaction(async tx => {
        const limit = await tx.get('login_attempts', rateId)
        const now = Date.now()
        if (limit && limit.until > now && limit.count >= 10) fail('尝试次数过多，请十分钟后重试', 429)
        await tx.put('login_attempts', { id: rateId, until: limit && limit.until > now ? limit.until : now + 600000, count: limit && limit.until > now ? limit.count + 1 : 1 })
      })
      const records = await store.list(student ? 'users' : 'admins', student ? { student_no: identity } : { username: identity })
      const user = records[0]
      if (!user || !await bcrypt.compare(password, user.password_hash || user.card_hash || '')) fail('账号或密码错误', 401)
      if (user.deleted_at || user.status !== 'active') fail('账号已停用', 403)
      if (['admin','counselor','super_admin'].includes(user.role)) user.capabilities = await require('./accounts').activeCapabilities(store,user.id)
      await store.transaction(async tx=>{
        const table=student?'users':'admins',fresh=await tx.get(table,user.id)
        const updated={...fresh,last_login_at:new Date().toISOString(),...(context.openid?{openid:context.openid}:{})}
        await tx.put(table,updated)
        user.last_login_at=updated.last_login_at
        if(context.openid)user.openid=context.openid
      })
      return issue(user)
    }
  }
}

module.exports = { createAuth, presentUser }
