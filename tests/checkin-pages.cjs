const assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs')
const window=require('../miniapp/utils/checkin-window')
let now=Date.parse('2026-12-03T09:44:59+08:00'),timers=new Map(),serial=0,requests=[],reservation={id:1,status:'approved',date:'2026-12-03',start_time:'10:00',end_time:'11:00',effectiveRules:{checkinMethods:['photo']}}
const realNow=Date.now;Date.now=()=>now
function load(name){let def;const context={require:p=>p.endsWith('checkin-window')?window:p.endsWith('request')?{get:async url=>{requests.push(url);return url==='/reservation/1'?structuredClone(reservation):{}},post:async()=>{throw Error('must not submit')}}:p.endsWith('util')?{getStatusText:()=>'',getStatusClass:()=>'',canCancel:()=>false}:{},Page:d=>def=d,wx:{setNavigationBarTitle(){},navigateTo(){throw Error('must not navigate')}},setInterval:f=>{timers.set(++serial,f);return serial},clearInterval:id=>timers.delete(id),setTimeout:f=>{timers.set(++serial,f);return serial},clearTimeout:id=>timers.delete(id),Date,Promise,console};vm.runInNewContext(fs.readFileSync('miniapp/pages/'+name+'/'+name+'.js','utf8'),context);return {...def,data:{...def.data},setData(v){Object.assign(this.data,v)}}}
const settle=async()=>{for(let i=0;i<15;i++)await Promise.resolve()}
;(async()=>{
for(const name of ['reservation-detail','qrcode']){
  requests=[];timers.clear();now=Date.parse('2026-12-03T09:44:59+08:00');reservation.effectiveRules.checkinMethods=['photo']
  const page=load(name);page.onLoad({id:1,mode:'checkin'});page.onShow();await settle()
  assert.equal(requests.filter(u=>u==='/reservation/1').length,1,'no duplicate lifecycle load');assert.equal(page.data.checkinReady,false)
  if(name==='reservation-detail'){page.onViewQRCode();await page.onPhotoCheckIn();assert.equal(page.data.allowQr,false)}else{page.loadVoucherCode(1);assert.equal(requests.some(u=>u.endsWith('/qrcode')),false)}
  now+=1000;for(const fn of [...timers.values()])fn();await settle();assert.equal(page.data.checkinReady,name==='reservation-detail')
  page.onHide();assert.equal(timers.size,0,'hide clears every timer')
  reservation.effectiveRules.checkinMethods=['qrcode'];page.onShow();await settle()
  assert.equal(page.data.checkinReady,true)
  if(name==='qrcode')assert(requests.some(u=>u.endsWith('/qrcode')),'opening issues QR only when allowed')
  now=Date.parse('2026-12-03T10:15:01+08:00');for(const fn of [...timers.values()])fn();await settle();assert.equal(page.data.checkinReady,false)
  page.onUnload();assert.equal(timers.size,0)
}
// A response arriving after hide must not restore reservation data or timers.
for(const name of ['reservation-detail','qrcode']){
  timers.clear();const page=load(name);page.onLoad({id:1});page.onShow();page.onHide();await settle()
  assert.equal(page.data.reservation,null);assert.equal(timers.size,0)
}
Date.now=realNow;console.log('detail and QR lifecycle, restrictions, opening boundary, expiry, hide/unload passed')
})().catch(e=>{Date.now=realNow;console.error(e);process.exitCode=1})
