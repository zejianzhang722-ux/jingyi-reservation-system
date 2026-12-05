const assert=require('node:assert/strict')
let version='develop',mode='',oldEnabled=''
global.wx={getStorageSync:key=>key==='reservationTransport'?mode:oldEnabled,getAccountInfoSync:()=>({miniProgram:{envVersion:version}})}
const transport=require('../miniapp/utils/cloud-api')
assert.equal(transport.isEnabled(),true,'fresh development installs must use cloud')
oldEnabled=false;assert.equal(transport.isEnabled(),true,'obsolete flags must not send login to localhost')
mode='http';assert.equal(transport.isEnabled(),false,'explicit local development is still available')
version='release';assert.equal(transport.isEnabled(),true)
version='trial';assert.equal(transport.isEnabled(),true)
console.log('cloud-transport-check passed')
