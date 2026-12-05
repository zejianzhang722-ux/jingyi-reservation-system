const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict')
const source=fs.readFileSync('admin/src/views/Room/Manage.vue','utf8').match(/<script setup>([\s\S]*?)<\/script>/)[1].replace(/^import .*$/gm,'')
let resolveBuildings,downloaded
const context={window:{sessionStorage:{}},useUserStore:()=>({userInfo:{id:1}}),readListContext:(s,k,d)=>d,saveListContext(){},ref:value=>({value}),reactive:value=>value,computed:f=>({get value(){return f()}}),watch(){},onMounted(){},onBeforeUnmount(){},useRouter:()=>({}),createLatestRequestCoordinator:()=>({}),ElMessage:{warning(){},error(){}},getBuildings:()=>new Promise(resolve=>resolveBuildings=resolve),downloadRoomImportTemplate:options=>{downloaded=options}}
vm.runInNewContext(source+';globalThis.download=downloadImportTemplate',context)
;(async()=>{const pending=context.download();assert.equal(downloaded,undefined);resolveBuildings({data:[{id:1,name:'C座'}]});await pending;assert.equal(downloaded.buildings[0].name,'C座');console.log('template download waits for building choices passed')})().catch(error=>{console.error(error);process.exitCode=1})
