const fs = require('fs'), vm = require('vm'), assert = require('node:assert/strict')
function pageAt(name) {
  let page, complete, calls = 0, stopped = 0
  const requests = { get(url) { if(url!=='/room') return Promise.resolve([]); calls++; return new Promise(resolve => { complete = resolve }) } }
  vm.runInNewContext(fs.readFileSync('miniapp/pages/'+name+'/'+name+'.js','utf8'), {
    Page(value) { page = value },
    require(id) {
      if(id.endsWith('/request')) return requests
      if(id.endsWith('/auth')) return {isLoggedIn:()=>true,isAdmin:()=>false,getUserInfo:()=>null,setUserInfo:x=>x}
      if(id.endsWith('/app-info')) return {name:'test',applyPage(){}}
      if(id.endsWith('/foreground-refresh')) return {start(p, load){return load.call(p)},stop(){}}
      return require('../miniapp/'+id.replace('../../',''))
    }, wx:{setNavigationBarTitle(){},stopPullDownRefresh(){stopped++}},console
  })
  page.data = structuredClone(page.data)
  page.setData = function(value){Object.assign(this.data,value)}
  return {page,requests,finish(value){complete(value)},calls:()=>calls,stopped:()=>stopped}
}
async function run() {
  for(const name of ['index','room-list']) {
    const x=pageAt(name),p=x.page,load=name==='index'?'loadCategories':'fetchRemoteRooms',key=name==='index'?'categories':'rooms'
    p.onLoad({});assert.equal(p.data[key].length,0,name+': must not display demonstration rooms')
    assert.equal(x.calls(),0,'onLoad must not duplicate onShow requests')
    const a=p[load](),b=p[load]();assert.equal(x.calls(),1,'coalesce overlapping refreshes')
    x.finish([]);await Promise.all([a,b]);assert.equal(p.data.isOffline,false,'empty server response is online');assert.equal(p.data.loading,false)
    p.data[key]=[{id:9,name:'real existing data'}];const c=p[load]();assert.equal(p.data[key][0].id,9,'do not replace real data while refreshing');x.finish([]);await c;assert.equal(p.data[key].length,0,'empty response clears removed rooms')
    const d=p.onPullDownRefresh();assert.equal(x.stopped(),0,'spinner must remain until response');x.finish([]);await d;assert.equal(x.stopped(),1)
  }
  const x=pageAt('room-list'),p=x.page
  p.onLoad({type:'study_room'})
  const live=p.fetchRemoteRooms()
  x.finish([
    {id:1,name:'新房间',type:'study_room',status:'open',facilities:['WiFi',' 空调 ']},
    {id:2,name:'旧房间',type:'study_room',status:'open',facilities:'WiFi, 电源'},
    {id:3,name:'无设施',type:'study_room',status:'open'},
    {id:4,name:'其他类型',type:'media_room',status:'open',facilities:[]}
  ])
  await live
  assert.equal(p.data.isOffline,false,'valid array facilities must not be reported as a network failure')
  assert.equal(p.data.rooms.length,3,'real rooms must render with category filtering')
  assert.deepEqual(Array.from(p.data.rooms[0].facilityList),['无线网络','空调'])
  assert.deepEqual(Array.from(p.data.rooms[1].facilityList),['无线网络','电源'])
  assert.deepEqual(Array.from(p.data.rooms[2].facilityList),[])
  const fixture='.codex-tools/room-list-regression-fixture.json'
  if(fs.existsSync(fixture)) {
    p.data.type='';const real=p.fetchRemoteRooms();const payload=JSON.parse(fs.readFileSync(fixture,'utf8'));x.finish(payload);await real
    assert.equal(p.data.isOffline,false,'actual cloud response must render')
    assert.equal(p.data.rooms.length,payload.length)
  }
  console.log('live pages: no demonstration data, no duplicate load, empty response and pull refresh passed')
}
run().catch(e=>{console.error(e);process.exitCode=1})
