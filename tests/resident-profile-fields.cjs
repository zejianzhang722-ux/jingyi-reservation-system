const fs=require('fs'),vm=require('vm'),assert=require('node:assert/strict')
let page,payload,saved,resolveGet,resolvePut,calls=0
const cached={name:'甲',student_no:'001',gender:'female',dorm_room:'C305',grade:'2025级',major:'机械工程',email:'a@example.com',college:'工学院',building_name:'C座',phone:'13800000000'}
vm.runInNewContext(fs.readFileSync('miniapp/pages/profile-edit/profile-edit.js','utf8'),{Page:p=>page=p,require:id=>id.endsWith('/request')?{get(){return new Promise(r=>resolveGet=r)},put(url,p){calls++;payload=p;return new Promise(r=>resolvePut=r)}}:{getUserInfo:()=>cached,setUserInfo:x=>saved=x},wx:{showToast(){},navigateBack(){}},setTimeout(){},console})
page.data=structuredClone(page.data);page.setData=function(v){for(const[k,val]of Object.entries(v)){const p=k.split('.');if(p.length===1)this.data[k]=val;else this.data[p[0]][p[1]]=val}}
;(async()=>{
 const load=page.onLoad();assert.equal(page.data.form.major,'机械工程');assert.equal(page.data.form.gender,'female');assert.equal(page.data.form.buildingName,'C座');assert(!Object.hasOwn(page.data.form,'dormBuilding'))
 page.onMajorInput({detail:{value:'人工智能'}})
 resolveGet({...cached,grade:'2026级',major:'云端旧专业'});await load;assert.equal(page.data.form.major,'人工智能','late load must not erase typed value');assert.equal(page.data.form.grade,'2026级')
 page.onGenderChange({detail:{value:'1'}});assert.equal(page.data.form.gender,'male')
 const first=page.onSave(),second=page.onSave();assert.equal(calls,1);assert.equal(payload.gender,'male');assert.equal(payload.major,'人工智能');assert.equal(payload.grade,'2026级');assert.equal(payload.dorm_room,'C305');assert(!Object.hasOwn(payload,'dorm_building'));assert(!Object.hasOwn(payload,'studentNo'));assert(!Object.hasOwn(payload,'cardNo'));resolvePut({...cached,...payload});await Promise.all([first,second]);assert.equal(saved.major,'人工智能');assert.equal(page.data.saving,false)
 console.log('resident profile new fields, remote refresh, draft retention, synchronized payload and single save passed')
})().catch(e=>{console.error(e);process.exitCode=1})
