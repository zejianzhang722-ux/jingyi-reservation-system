const fs=require('fs'),vm=require('vm'),assert=require('node:assert/strict')
async function check(kind){
 let definition,urls=[],detailOpened=false
 const row={id:999,title:'通知对应申请',userName:'申请人',status:kind==='poster'?'approved':'resolved',created_at:'2026-12-04T01:00:00Z'}
 const auth={isLoggedIn:()=>true,isAdmin:()=>true,getUserRole:()=> 'super_admin',getUserInfo:()=>({id:42,role:'super_admin'})}
 vm.runInNewContext(fs.readFileSync('miniapp/pages/admin-'+kind+'/admin-'+kind+'.js','utf8'),{Page:p=>definition=p,require:id=>id.endsWith('/auth')?auth:id.endsWith('/request')?{get:(url)=>{urls.push(url);return Promise.resolve(row)},getBaseUrl:()=>''}:id.endsWith('/dialog')?{show:()=>detailOpened=true}:id.endsWith('/admin-policy')?{can:()=>true}:{datetime:v=>v},wx:{showToast(){},reLaunch(){}}})
 const page=Object.assign({},definition,{data:structuredClone(definition.data),setData(v){Object.assign(this.data,v)}})
 page.onLoad({[kind+'Id']:'999',notice:'test-context'})
 await(kind==='poster'?page.loadData():page.loadFeedback())
 assert.deepEqual(urls,['/'+kind+'/999']);assert.equal(page.data.list.length,1);assert.equal(page.data.list[0].id,999);assert.equal(page.data.list[0].status,row.status)
 if(kind==='poster')assert(detailOpened)
}
;(async()=>{await check('poster');await check('feedback');console.log('poster and feedback notices open one exact processed record beyond list pagination')})().catch(e=>{console.error(e);process.exitCode=1})
