const assert = require('node:assert/strict')
const handle = require('../miniapp/cloudfunctions/reservationApi/management')

const tables = {
  buildings: [{ id: 1, name: 'C座' }, { id: 2, name: 'D座' }],
  rooms: [{ id: 10, name: 'C101', building_id: 1, type: 'study_room', capacity: 1, status: 'open', open_start_time: '08:00', open_end_time: '10:00' }, { id: 20, name: 'D101', building_id: 2, type: 'media_room', capacity: 4, status: 'open' }],
  seats: [{ id: 100, room_id: 10, seat_number: '1', status: 'available' }],
  reservations: [{ id: 200, user_id: 7, room_id: 10, seat_id: 100, date: '2026-11-28', start_time: '08:00', end_time: '09:00', purpose: 'private', status: 'approved' }],
  notifications: [{ id: 300, user_id: 7, title: 'mine' }, { id: 301, user_id: 8, title: 'other' }]
}
let nextId = 1000
const store = {
  async list(name, where = {}) { return (tables[name] || []).filter(row => Object.entries(where).every(([key, value]) => row[key] === value)).map(row => structuredClone(row)) },
  async get(name, id) { return structuredClone((tables[name] || []).find(row => String(row.id) === String(id)) || null) },
  async put(name, row) { const list = tables[name] ||= []; const index = list.findIndex(item => String(item.id) === String(row.id)); if (index < 0) list.push(structuredClone(row)); else list[index] = structuredClone(row); return row },
  async insert(name, row) { return this.put(name, { ...row, id: ++nextId }) },
  async remove(name, id) { tables[name] = (tables[name] || []).filter(row => String(row.id) !== String(id)) },
  async transaction(callback) { const snapshot = structuredClone(tables); try { return await callback(this) } catch (error) { for (const key of Object.keys(tables)) delete tables[key]; Object.assign(tables, snapshot); throw error } }
}
const fail = (message, status) => { throw Object.assign(new Error(message), { status }) }
const services = {
  store, fail, paginate: rows => ({ list: rows, total: rows.length }),
  requireUser: req => { if (!req.user) fail('login', 401) },
  requireAdmin: req => { if (!['admin', 'super_admin', 'counselor'].includes(req.user?.role)) fail('admin', 403) },
  requireSuper: req => { if (req.user?.role !== 'super_admin') fail('super', 403) }
}
const admin = { id: 2, role: 'admin', building_id: 1, scope_type: 'building' }
const superadmin = { id: 3, role: 'super_admin', scope_type: 'global' }
const student = { id: 8, role: 'student' }
const call = (method, path, user = superadmin, body = {}, query = {}) => handle({ method, path, user, body, query }, services)

async function run() {
 const base = '../miniapp/cloudfunctions/reservationApi/';
 const bcrypt = require(base + 'node_modules/bcryptjs');
 const {createAuth} = require(base + 'auth');
 const boundaryAccount = await call('POST','/admin/accounts',superadmin,{accountType:'student',studentNo:'x'.repeat(80),cardNo:'123456'});
 assert.equal(boundaryAccount.studentNo.length,80);
 await assert.rejects(call('POST','/admin/accounts',superadmin,{accountType:'student',studentNo:'x'.repeat(81),cardNo:'123456'}),{status:400,message:'账号须为1至80个字符'});
 await assert.rejects(call('PUT','/admin/accounts/'+boundaryAccount.id,superadmin,{studentNo:'y'.repeat(81)}),{status:400,message:'账号须为1至80个字符'});
 await call('PUT','/admin/accounts/'+boundaryAccount.id,superadmin,{studentNo:'y'.repeat(80)});
 await store.remove('users',boundaryAccount.rawId);
 await store.put('settings',{id:'token-key',secret:require('node:crypto').randomBytes(48).toString('hex')});
 await store.put('users',{id:8,username:'old',student_no:'old',student_id:'old',role:'student',status:'banned'});
 assert.equal((await call('GET','/admin/accounts',superadmin,{}, {accountType:'student',status:'inactive'})).total,1);
 await store.put('users',{...(await store.get('users',8)),status:'active',card_hash:bcrypt.hashSync('123456',4)});
 const auth = await createAuth(store,fail);
 const login = studentNo => auth.handle({method:'POST',path:'/auth/login/student',headers:{},body:{studentNo,cardNo:'123456'}});
 const before = await login('old');
 await call('PUT','/admin/accounts/student-8',superadmin,{studentNo:'new',status:'active'});
 assert.equal((await store.get('users',8)).username,'new');
 assert.equal((await store.get('users',8)).auth_version,1);
 await assert.rejects(login('old'),{status:401});
 await assert.rejects(auth.authenticate({headers:{authorization:'Bearer '+before.token}}),{status:401});
 await assert.rejects(auth.handle({method:'POST',path:'/auth/refresh',headers:{},body:{refreshToken:before.refreshToken}}),{status:401});
 assert.equal((await login('new')).userInfo.id,8);
 await store.put('users',{id:9,student_id:'taken',role:'student',status:'active'});
 await assert.rejects(call('PUT','/admin/accounts/student-8',superadmin,{studentNo:'taken'}),{status:409});
 await store.put('reservations',{id:200,user_id:8,status:'approved'});
 await assert.rejects(call('DELETE','/admin/accounts/student-8/archive'),{status:409});
 await store.put('reservations',{id:200,user_id:8,status:'completed'});
 await store.put('reservations',{id:201,user_id:9,status:'pending'});
 await store.put('reservation_groups',{id:21,reservation_id:201});
 await store.put('reservation_group_members',{id:31,group_id:21,user_id:8,status:'confirmed',student_no:'old'});
 await assert.rejects(call('DELETE','/admin/accounts/student-8/archive'),{status:409});
 await store.put('reservations',{id:201,user_id:9,status:'completed'});
 await call('DELETE','/admin/accounts/student-8/archive');
 await assert.rejects(login('new'),{status:403});
 assert.equal((await store.get('reservations',200)).user_id,8);
 assert.equal((await store.get('reservation_group_members',31)).student_no,'old');
 assert.equal((await call('GET','/admin/accounts',superadmin,{}, {accountType:'student'})).total,1);
 assert.equal((await call('GET','/admin/accounts',superadmin,{}, {accountType:'student',status:'deleted'})).total,1);
 const archivedView=(await call('GET','/admin/accounts',superadmin,{}, {accountType:'student',status:'deleted'})).list[0];
 assert.equal(archivedView.status,'deleted');
 assert.equal(archivedView.accountStatus,'disabled');
 assert(archivedView.deletedAt);
 await assert.rejects(call('PUT','/admin/accounts/student-8',superadmin,{status:'active'}),{status:409});
 const restoredView=await call('POST','/admin/accounts/student-8/restore');
 assert.equal(restoredView.status,'disabled');
 assert.equal(restoredView.deletedAt,null);
 assert.equal((await store.get('users',8)).status,'disabled');
 assert.equal((await store.get('users',8)).deleted_at,null);
 await call('PUT','/admin/accounts/student-8',superadmin,{status:'active'});
 await store.put('admins',{id:3,username:'self',role:'super_admin',status:'active',scope_type:'global'});
 await assert.rejects(call('PUT','/admin/accounts/admin-3',superadmin,{status:'disabled'}),{status:400});
 await assert.rejects(call('PUT','/admin/accounts/admin-3',superadmin,{username:'changed'}),{status:400});
 await assert.rejects(call('DELETE','/admin/accounts/admin-3/archive'),{status:400});
 await assert.rejects(call('DELETE','/admin/accounts/admin-3/archive',{id:99,role:'super_admin'}),{status:409});
 await assert.rejects(call('PUT','/admin/accounts/student-8',{id:99,role:'admin'},{studentNo:'forbidden'}),{status:403});
 assert((await store.list('operation_logs')).length>=4);
 console.log('cloud account lifecycle checks passed');
}
run().catch(error=>{console.error(error);process.exitCode=1});
