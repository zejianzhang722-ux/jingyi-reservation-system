const assert = require('node:assert/strict')
let definition
global.Page = value => { definition = value }
global.wx = { getStorageSync(){return ''}, getSystemInfoSync(){return {platform:'devtools'}} }
const request = require('../miniapp/utils/request')
request.get = () => Promise.reject(new Error('offline'))
require('../miniapp/pages/reservation-detail/reservation-detail')
const page = { ...definition, data: {...definition.data}, setData(value){Object.assign(this.data,value)} }
page.loadReservation('123', {status:'approved'})
setImmediate(()=>{
  assert.equal(page.data.reservation,null)
  assert.equal(page.data.canCheckIn,false)
  assert(page.data.loadError)
  console.log('cloud-page-failure-check passed')
})
