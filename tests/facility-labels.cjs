const assert=require('node:assert/strict'),fs=require('fs'),vm=require('vm')
function page(name){let definition;vm.runInNewContext(fs.readFileSync('miniapp/pages/'+name+'/'+name+'.js','utf8'),{Page:x=>definition=x,require:id=>id.endsWith('/request')?{}:require('../miniapp/'+id.replace('../../','')),wx:{},console});return definition}
const examples=[{facilities:['aircon','power','projector','whiteboard','wifi']},{facilities:'aircon,power,projector,whiteboard,wifi'},{devices:['aircon','power','projector','whiteboard','wifi']}]
for(const name of ['room-detail','room-compare'])for(const fields of examples){const def=page(name),room=def.normalizeRoom({id:1,name:'测试共享空间',type:'seminar_room',...fields});assert.deepEqual(Array.from(room.devices),['空调','电源插座','投影仪','白板','无线网络'],name+' facilities must be localized')}
const list=page('room-list').enhanceRooms([{id:1,type:'seminar_room',facilities:['aircon','power',' 空调 ',null]}])[0];assert.deepEqual(Array.from(list.facilityList),['空调','电源插座'])
console.log('facility names across detail, comparison and list passed')
