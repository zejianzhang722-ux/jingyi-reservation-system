const assert = require('node:assert/strict')
const state = require('../miniapp/utils/checkin-window').getCheckinWindow
const r={status:'approved',date:'2026-12-03',start_time:'10:00',end_time:'11:00'}
let s=state(r,Date.parse('2026-12-03T09:44:59+08:00'))
assert.equal(s.countdown,'00时00分01秒');assert.equal(s.canEnter,true);assert.equal(s.canSubmit,false);assert.deepEqual(s.methods,['qrcode','photo'])
s=state(r,Date.parse('2026-12-03T09:45:00+08:00'));assert.equal(s.canSubmit,true)
s=state({...r,effectiveRules:{checkinMethods:['photo'],checkinBeforeMinutes:0,checkinAfterMinutes:5}},Date.parse('2026-12-03T10:00:00+08:00'));assert.deepEqual(s.methods,['photo']);assert.equal(s.canSubmit,true)
assert.equal(state(r,Date.parse('2026-12-03T10:15:01+08:00')).expired,true)
assert.equal(state({...r,status:'cancelled'}).canEnter,false)
console.log('checkin window boundaries and methods passed')

assert.equal(state({...r,status:'confirmed'},Date.parse('2026-12-03T09:45:00+08:00')).canSubmit,true)
assert.equal(state({...r,end_time:'10:05'},Date.parse('2026-12-03T10:05:01+08:00')).expired,true)
assert.equal(state({...r,effectiveRules:{checkinMethods:[]}},Date.parse('2026-12-03T10:00:00+08:00')).canSubmit,false)

assert.equal(state({...r,end_time:'10:05'},Date.parse('2026-12-03T10:05:00+08:00')).canSubmit,false,'reservation end is exclusive')
assert.equal(state(r,Date.parse('2026-12-03T10:15:00+08:00')).canSubmit,true,'checkin deadline before reservation end is inclusive')
