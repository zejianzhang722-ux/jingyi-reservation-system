// Writes only the explicitly initialized synthetic test accounts in the named environment.
const fs=require('node:fs'),assert=require('node:assert/strict')
const origin='https://reserve-a-room-d4g774yxc0f7eca31-1543181594.ap-shanghai.app.tcloudbase.com'
async function run(){
 if(!process.argv.includes('--test-accounts'))throw new Error('Use --test-accounts to authorize synthetic cloud checks')
 const c=JSON.parse(fs.readFileSync('.codex-tools/cloud-staging-credentials.json','utf8'))
 const evidence={checkedAt:new Date().toISOString(),checks:[],failures:[]}
 async function api(method,path,body,token,expected=200){
  const r=await fetch(origin+'/api/v1'+path,{method,headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},...(body?{body:JSON.stringify(body)}:{})})
  const j=await r.json();assert.equal(r.status,expected,path+': '+j.message);assert.equal(j.code,expected,path);return j.data
 }
 const student=await api('POST','/auth/login/student',c.student),admin=await api('POST','/auth/login/admin',c.admin)
 evidence.checks.push('student/admin login')
 await api('GET','/reservation',null,null,401)
 await api('POST','/admin/tasks/run',{},student.token,403)
 evidence.maintenance=await api('POST','/admin/tasks/run',{},admin.token)
 const page=await api('GET','/reservation',null,student.token);assert(Array.isArray(page.list));evidence.checks.push('permissions and maintenance')
 const active=await api('GET','/reading-room/current',null,student.token)
 if(active.status!=='inside')await api('POST','/reading-room/enter',{},student.token)
 assert.equal((await api('GET','/reading-room/current',null,student.token)).status,'inside')
 await api('POST','/reading-room/leave',{},student.token)
 assert.equal((await api('GET','/reading-room/current',null,student.token)).status,'idle');evidence.checks.push('reading enter/current/leave')
 const feedback=await api('POST','/feedback',{content:'云端发布准备联调 '+evidence.checkedAt,type:'suggestion'},student.token)
 await api('PUT','/feedback/'+feedback.id+'/resolve',{reply:'联调验证完成'},admin.token);evidence.checks.push('feedback resolve')
 const png=await require('../miniapp/cloudfunctions/reservationApi/node_modules/sharp')({create:{width:16,height:16,channels:3,background:'#335577'}}).png().toBuffer()
 let upload
 try {
  upload=await api('POST','/upload',{base64:png.toString('base64')},student.token);assert(upload.fileID.startsWith('cloud://'));evidence.checks.push('real cloud image upload')
  await api('PUT','/user/profile',{avatar:upload.fileID},student.token)
  const profile=await api('GET','/user/profile',null,student.token);assert(profile.avatar.startsWith('https://'));assert.equal(profile.avatarFileId,upload.fileID);evidence.checks.push('avatar authorized and visible')
 } catch(error) { evidence.failures.push('image upload/profile: '+error.message) }
 const existing=await api('GET','/poster/positions',null,admin.token)
 let position=existing.list.find(x=>x.name==='云端联调张贴位')
 if(!position)position=await api('POST','/poster/positions',{name:'云端联调张贴位',buildingId:900003,maxPosters:100},admin.token)
 const tomorrow=new Date(Date.now()+8*3600000+86400000).toISOString().slice(0,10)
 const poster=await api('POST','/poster',{positionId:position.id,title:'云端联调海报',organization:'独立测试',contactPerson:'测试',contactPhone:'13800000000',...(upload?{posterImage:upload.fileID}:{}),startDate:tomorrow,endDate:tomorrow},student.token)
 await api('POST','/poster/'+poster.id+'/approve',{},admin.token)
 assert((await api('GET','/poster',null,student.token)).list.some(x=>x.id===poster.id&&x.status==='approved'));evidence.checks.push('poster submit/approve/student visibility')
 const backup=await api('POST','/admin/backup',{},admin.token)
 const verified=await api('POST','/admin/backups/'+backup.fileName+'/verify',{},admin.token);assert.equal(verified.valid,true);evidence.checks.push('cloud encrypted backup verification')
 evidence.backup={fileName:backup.fileName,collections:verified.collections}
 fs.writeFileSync('.codex-tools/cloud-launch-live-result.json',JSON.stringify(evidence,null,2));console.log(JSON.stringify(evidence));if(evidence.failures.length)process.exitCode=1
}
run().catch(error=>{console.error(error.message);process.exitCode=1})
