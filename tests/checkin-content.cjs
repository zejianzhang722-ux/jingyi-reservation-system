const assert=require('node:assert/strict'),fs=require('node:fs')
for(const path of ['../miniapp/utils/reservation-rules','../miniapp/cloudfunctions/reservationApi/usage-content']){
 const make=require(path),all=make({checkinMethods:['qrcode','photo']}),qr=make({checkinMethods:['qrcode']})
 assert(all.includes('无需签退'));assert(all.includes('倒计时'))
 assert(!all.includes('完成预约并签退'));assert(!all.includes('及时签退'))
 assert(qr.includes('动态二维码'));assert(!qr.includes('选择动态二维码核验或现场相机拍照'))
}
const end=require('../miniapp/cloudfunctions/reservationApi/push-templates').ENDING.build({room:'room',date:'2026-12-03',start:'10:00',end:'11:00'})
assert(!Object.values(end).join('').includes('签退'))
assert(!fs.readFileSync('miniapp/services/subscribeMessage.js','utf8').includes('签退提醒'))
console.log('current help, rules and ending notifications no longer require checkout')
