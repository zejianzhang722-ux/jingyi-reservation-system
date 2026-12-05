const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict')
let submitted=[],reloads=0,resolve
const source=fs.readFileSync('admin/src/views/Room/Manage.vue','utf8').match(/<script setup>([\s\S]*?)<\/script>/)[1].replace(/^import .*$/gm,'')
const context={window:{sessionStorage:{}},watch(){},useUserStore:()=>({userInfo:{id:1}}),readListContext:(storage,key,defaults)=>defaults,saveListContext(){},ref:value=>({value}),reactive:value=>value,computed:f=>({get value(){return f()}}),onMounted(){},onBeforeUnmount(){},useRouter:()=>({}),createLatestRequestCoordinator:()=>({run:async()=>reloads++}),ElMessage:{success(){}},importRooms:rows=>{submitted.push(rows);return new Promise(r=>resolve=r)}}
vm.runInNewContext(source+';globalThis.ui={openImport,importRows,submitImport,importResults,importSaving,importSubmitted,importError}',context)
const ui=context.ui
;(async()=>{
  ui.openImport();ui.importRows.value=[{rowNumber:2,name:'001'},{rowNumber:4,name:'002'}]
  const pending=ui.submitImport();await ui.submitImport();assert.equal(submitted.length,1)
  assert.equal(submitted[0][0].name,'001');assert.equal(submitted[0][1].rowNumber,4)
  resolve({data:{successCount:1,failCount:1,results:[{rowNumber:2,status:'success',id:1},{rowNumber:4,status:'failed',reason:'重复'}]}})
  await pending;assert.equal(ui.importResults.value.length,2);assert.equal(reloads,1);await ui.submitImport();assert.equal(submitted.length,1)
  ui.openImport();ui.importRows.value=[{rowNumber:2,name:'003'}]
  const broken=ui.submitImport();resolve({data:{successCount:1,results:[]}});await broken
  assert.match(ui.importError.value,/结果不完整/);assert.equal(ui.importSaving.value,false);assert.equal(ui.importSubmitted.value,true)
  console.log('room import UI passed: exact rows, single request, partial results, no repeat, incomplete-response guard')
})().catch(error=>{console.error(error);process.exitCode=1})
