const fs=require('fs'),vm=require('vm'),assert=require('node:assert/strict')
const storage={},calls=[];let pages=[]
const wx={getStorageSync:k=>storage[k],setStorageSync:(k,v)=>storage[k]=v,removeStorageSync:k=>delete storage[k],reLaunch:o=>calls.push(o.url),switchTab:o=>calls.push(o.url)}
const source=fs.readFileSync('miniapp/utils/admin-notice.js','utf8'),moduleBox={exports:{}}
vm.runInNewContext(source,{module:moduleBox,exports:moduleBox.exports,require:id=>id==='./admin-policy'?require('../miniapp/utils/admin-policy'):require('../miniapp/utils/role-model'),wx,getCurrentPages:()=>pages,Date,Math})
const notice=moduleBox.exports
const intent=notice.remember({kind:'poster',id:'123',recipient:'42'})
assert(intent.key);assert(notice.loginUrl(intent).includes('notice='))
assert.equal(notice.loginError(intent,{id:42,role:'super_admin'}),'')
assert(notice.loginError(intent,{id:43,role:'super_admin'}).includes('接收'))
assert(notice.loginError(intent,{id:42,role:'admin'}).includes('权限'))
assert(notice.loginError(intent,{id:42,role:'student'}))
assert.equal(notice.destination(intent),'/pages/admin-poster/admin-poster?posterId=123&notice='+intent.key)
assert.equal(notice.remember({kind:'https://evil',id:'1'}),null)
assert.equal(notice.remember({kind:'poster',id:'1&x=2'}),null)
assert.equal(notice.read('other-key'),null)
pages=[{options:{notice:intent.key}}];assert.equal(notice.currentLoginUrl(),notice.loginUrl(intent))
notice.cancel();assert.equal(notice.read(intent.key),null)
const expired=notice.remember({kind:'reservation',id:'456'});storage['admin-notice-return'].createdAt=Date.now()-31*60000;assert.equal(notice.read(expired.key),null)
console.log('admin notice safe target, recipient, role, cancel and expiry checks passed')
