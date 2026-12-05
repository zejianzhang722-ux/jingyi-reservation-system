const fs=require('fs'),vm=require('vm'),assert=require('node:assert/strict')
let page,result,toasts=[],reloads=0
vm.runInNewContext(fs.readFileSync('miniapp/pages/subscribe-settings/subscribe-settings.js','utf8'),{Page:p=>page=p,require:id=>id.includes('subscribeMessage')?{templates:{ADMIN_PENDING:{templateId:'test-template'}},requestSubscribe:(keys,callback)=>callback(result)}:{},wx:{showToast:x=>toasts.push(x),showModal(){}},setTimeout:fn=>fn()})
page.data={modules:[{name:'待审批提醒',keys:['ADMIN_PENDING']}],busy:''};page.setData=values=>Object.assign(page.data,values);page.loadQuota=()=>reloads++
result={'test-template':'reject'};page.onSubscribeModule({currentTarget:{dataset:{index:0}}});assert.equal(toasts[0].icon,'none');assert(!toasts[0].title.includes('增加'))
result={'test-template':'accept'};page.onSubscribeModule({currentTarget:{dataset:{index:0}}});assert.equal(toasts[1].icon,'success');assert.equal(reloads,2)
console.log('subscription rejection does not falsely report quota granted')
