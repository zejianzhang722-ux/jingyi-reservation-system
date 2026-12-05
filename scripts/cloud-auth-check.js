const assert = require('node:assert/strict')
const crypto = require('node:crypto')
const base = '../miniapp/cloudfunctions/reservationApi/'
const bcrypt = require(base + 'node_modules/bcryptjs')
const { createAuth } = require(base + 'auth')

async function main() {
  const tables = {
    settings: new Map([['token-key', { secret: crypto.randomBytes(48).toString('hex') }]]),
    users: new Map([['12', { id: 12, student_no: '990000001', role: 'student', status: 'active', card_hash: bcrypt.hashSync('663389', 4) }]]),
    admins: new Map(),
    revocations: new Map(),
    login_attempts: new Map()
  }
  const store = {
    async get(table, id) { return tables[table].get(String(id)) },
    async put(table, row) { tables[table].set(String(row.id), row); return row },
    async insert(table, row) { assert.equal(tables[table].has(String(row.id)), false); return this.put(table, row) },
    async list(table, where) { return [...tables[table].values()].filter(row => Object.entries(where).every(([key, value]) => row[key] === value)) },
    async transaction(callback) { return callback(store) }
  }
  const fail = (message, status) => { throw Object.assign(new Error(message), { status }) }
  const auth = await createAuth(store, fail)
  const login = body => auth.handle({ method: 'POST', path: '/auth/login/student', headers: {}, body })
  await assert.rejects(login({ studentNo: '990000001', cardNo: 'bad' }), { status: 401 })
  const result = await login({ studentNo: '990000001', cardNo: '663389' })
  assert.equal(result.userInfo.id, 12)
  assert.equal(result.userInfo.card_hash, undefined)
  const request = { headers: { authorization: 'Bearer ' + result.token } }
  await auth.authenticate(request)
  assert.equal(request.user.role, 'student')
  await assert.rejects(auth.authenticate({ headers: { authorization: 'Bearer forged-token' } }), { status: 401 })
  const refresh = { method: 'POST', path: '/auth/refresh', body: { refreshToken: result.refreshToken }, headers: {} }
  assert.ok((await auth.handle(refresh)).token)
  await assert.rejects(auth.handle(refresh), { status: 401 })
  const fresh = await login({ studentNo: '990000001', cardNo: '663389' })
  const logoutRequest = { method: 'POST', path: '/auth/logout', body: {}, headers: { authorization: 'Bearer ' + fresh.token } }
  await auth.authenticate(logoutRequest)
  await auth.handle(logoutRequest)
  await assert.rejects(auth.handle({ ...refresh, body: { refreshToken: fresh.refreshToken } }), {status:401})
  tables.users.get('12').status = 'disabled'
  await assert.rejects(auth.authenticate(request), { status: 401 })
  console.log('cloud-auth-check passed')
}

main().catch(error => { console.error(error); process.exitCode = 1 })
