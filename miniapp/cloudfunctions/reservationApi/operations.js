const creditBand=value=>Number(value??100)>=80?'normal':Number(value??100)>=60?'warning':Number(value??100)>=30?'limited':'strict'
const matchesKeyword=(values,keyword)=>!keyword||values.some(value=>String(value??'').toLowerCase().includes(String(keyword).trim().toLowerCase()))
const beijingDate=value=>{const raw=String(value||'');const timestamp=Date.parse(/[zZ]|[+-]\d{2}:?\d{2}$/.test(raw)?raw:raw.replace(' ','T')+'+08:00');return Number.isFinite(timestamp)?new Date(timestamp+8*3600000).toISOString().slice(0,10):''}
const same=(a,b)=>String(a)===String(b)
const scoped=(admin,row)=>admin.role==='super_admin'||admin.scope_type==='global'||!!admin.building_id&&same(admin.building_id,row.building_id)
const stamp=()=>new Date().toISOString()
function presentUser(u){return {id:u.id,userId:u.id,userName:u.real_name||u.name||'',real_name:u.real_name||u.name||'',studentId:u.student_no||u.student_id||'',student_id:u.student_no||u.student_id||'',creditScore:u.credit_score,credit_score:u.credit_score,status:u.status,building_id:u.building_id,restricted_until:u.restricted_until}}
async function creditRules(tx){return {maxScore:120,noshowPenalty:-20,goodReward:5,...(await tx.get('system_config','credit'))?.value}}
async function changeCredit(tx,user,delta,type,reason,options={}) {
 const rules=await creditRules(tx),before=Number(user.credit_score??100),score=Math.max(0,Math.min(rules.maxScore,options.target??before+delta)),at=stamp()
 if(!Number.isFinite(score))throw new Error('Invalid credit score')
 if(options.key&&await tx.get('credits_log',options.key))return {score:before,change:0,reused:true}
 await tx.put('users',{...user,credit_score:score})
 await tx.insert('credits_log',{...(options.key?{id:options.key}:{}),user_id:user.id,score:score-before,score_change:score-before,score_after:score,change:score-before,after_score:score,type,description:reason,related_id:options.relatedId||null,created_at:at})
 return {score,change:score-before}
}
async function handle(req,s){const {path,method,body={},query={}}=req
 if(path.startsWith('/reading-room/')) {
  const u=s.requireUser(req)
  if(['enter','leave'].some(x=>path==='/reading-room/'+x)&&method==='POST') {
   if(u.role!=='student')s.fail('仅学生可登记阅览',403)
   return s.store.transaction(async tx=>{const key='reading:'+u.id,p=await tx.get('reading_presence',key),current=p?.log_id?await tx.get('reading_room_logs',p.log_id):null
    if(path.endsWith('/enter')){if(current&&!current.leave_time)s.fail('您已在阅览室中',409);const r=await tx.insert('reading_room_logs',{user_id:u.id,enter_time:stamp(),leave_time:null,created_at:stamp()});await tx.put('reading_presence',{id:key,log_id:r.id});return {...r,enterTime:r.enter_time}}
    if(!current||current.leave_time)s.fail('未找到在馆记录',404)
    await tx.put('reading_room_logs',{...current,leave_time:stamp()});await tx.put('reading_presence',{id:key,log_id:null});return {left:true}
   })
  }
  if(method==='GET'&&['/reading-room/current','/reading-room/history'].includes(path)) {
   if(path.endsWith('/current')&&u.role==='student'){const p=await s.store.get('reading_presence','reading:'+u.id),r=p?.log_id?await s.store.get('reading_room_logs',p.log_id):null;return {status:r&&!r.leave_time?'inside':'idle',currentRecord:r&&!r.leave_time?{...r,enterTime:r.enter_time}:null}}
   const admin=u.role!=='student';if(admin)s.requireAdmin(req)
   let result=[];for(const r of await s.store.list('reading_room_logs')){const owner=await s.store.get('users',r.user_id);if(!owner||!(admin?scoped(u,owner):same(u.id,r.user_id)))continue;if(path.endsWith('/current')&&r.leave_time)continue;if(query.date&&beijingDate(r.enter_time)!==query.date)continue;if(query.status&&(r.leave_time?'left':'reading')!==query.status)continue;if(!matchesKeyword([owner.real_name||owner.name,owner.student_no||owner.student_id],query.keyword))continue;if(query.studentId&&!String(owner.student_no||owner.student_id).includes(query.studentId))continue;result.push({...r,userName:owner.real_name||owner.name||'',studentId:owner.student_no||owner.student_id||'',enterTime:r.enter_time,leaveTime:r.leave_time,status:r.leave_time?'left':'reading',duration:r.leave_time?Math.max(0,Math.floor((Date.parse(r.leave_time)-Date.parse(r.enter_time))/60000))+'分':''})}
   result.sort((a,b)=>b.enter_time.localeCompare(a.enter_time));return path.endsWith('/current')?result:s.paginate(result,query)
  }
 }
 const studentOp=path.match(/^\/student-ops\/([^/]+)\/(credit|status)$/)
 if(studentOp&&method==='PUT'){
  const a=s.requireAdmin(req);if(a.role!=='super_admin')s.fail('仅会长团可操作',403)
  return s.store.transaction(async tx=>{const u=await tx.get('users',studentOp[1]);if(!u)s.fail('预约者不存在',404)
   if(studentOp[2]==='credit'){const score=Number(body.score),rules=await creditRules(tx);if(!Number.isInteger(score)||score<0||score>rules.maxScore)s.fail('信用分超出允许范围',400);const reason=String(body.reason||'协助者调整信用分').trim();if(reason.length>500)s.fail('原因过长',400);const result=await changeCredit(tx,u,0,'manual_adjust',reason,{target:score});return {userId:u.id,...result}}
   if(!['active','restricted','banned'].includes(body.status))s.fail('预约者状态无效',400)
   await tx.put('users',{...u,status:body.status,restricted_until:null});await tx.insert('operation_logs',{admin_id:a.id,action:'student_status',target_id:u.id,status:body.status,created_at:stamp()});return null
  })
 }
 if(path==='/admin/credit/clear-legacy'&&method==='POST')return clearLegacy(req,s)
 if(!path.startsWith('/credit/'))return undefined
 const admin=s.requireAdmin(req)
 const privileged=()=>{if(!['super_admin','counselor'].includes(admin.role))s.fail('无权管理信用',403)}
 const load=async(tx,id)=>{let row=await tx.get('users',id);if(!row){const byNo=await tx.list('users',{student_no:String(id)});const byLegacy=await tx.list('users',{student_id:String(id)});const matches=[...new Map([...byNo,...byLegacy].map(u=>[String(u.id),u])).values()];if(matches.length>1)s.fail('学号匹配多个账号，请先核对账号资料',409);row=matches[0]}if(!row)s.fail('未找到该学号对应的账号，请核对后重试',404);if(!scoped(admin,row))s.fail('无权操作该预约者',403);return row}
 const matched=path.match(/^\/credit\/(students|blacklist)\/([^/]+)$/)
 if(matched){privileged();const [,kind,id]=matched
  if(method==='GET'&&kind==='students'){const u=await load(s.store,id);return {student:presentUser(u),logs:(await s.store.list('credits_log',{user_id:u.id})).sort((a,b)=>String(b.created_at).localeCompare(String(a.created_at))),rules:await creditRules(s.store)}}
  if(method==='PUT')return s.store.transaction(async tx=>{const u=await load(tx,id),reason=String(body.reason||(['unban','restore'].includes(body.action)?'清理旧限制':'')).trim();if(!reason||reason.length>500)s.fail('请填写500字以内的原因',400)
   if(kind==='students'){const rules=await creditRules(tx);if(!Number.isInteger(body.score)||body.score<0||body.score>rules.maxScore)s.fail('信用分超出允许范围',400);const result=await changeCredit(tx,u,0,'manual_adjust',reason,{target:body.score});await tx.insert('operation_logs',{admin_id:admin.id,action:'credit_adjust',target_id:u.id,remark:reason,created_at:stamp()});return result}
   if(!['ban','restrict','unban','restore'].includes(body.action))s.fail('操作无效',400)
   if(['ban','restrict'].includes(body.action)&&(!Number.isInteger(body.days)||body.days<1||body.days>365))s.fail('限制天数无效',400)
   const status=body.action==='ban'?'banned':body.action==='restrict'?'restricted':'active',until=status==='active'?null:new Date(Date.now()+body.days*86400000).toISOString();await tx.put('users',{...u,status,restricted_until:until});await tx.insert('operation_logs',{admin_id:admin.id,action:'account_'+body.action,target_id:u.id,remark:reason,created_at:stamp()});return {status,restricted_until:until}
  })
 }
 if(method==='POST'&&path==='/credit/violation')return s.store.transaction(async tx=>{const u=await load(tx,body.userId),score=body.score,reason=String(body.description||'').trim();if(!Number.isInteger(score)||score>=0||score< -100||!reason||reason.length>500)s.fail('违规扣分或说明无效',400);const result=await changeCredit(tx,u,score,String(body.type||'violation'),reason,{relatedId:body.relatedId});await tx.insert('violations',{user_id:u.id,type:body.type||'violation',description:reason,score:result.change,created_by:admin.id,created_at:stamp()});return result})
 if(method==='GET'&&['/credit/violations','/credit/blacklist'].includes(path)){
  if(path.endsWith('/blacklist')){privileged();const result=(await s.store.list('users')).filter(u=>scoped(admin,u)&&Number(u.credit_score??100)<80&&matchesKeyword([u.real_name||u.name,u.student_no||u.student_id],query.keyword)&&(!query.status||creditBand(u.credit_score)===query.status)&&(!query.range||creditBand(u.credit_score)===({restricted:'limited'}[query.range]||query.range))).map(u=>({...presentUser(u),restrictionReason:'当前信用分低于80分，自动调整预约权限',restrictionSource:'信用分自动规则'}));return s.paginate(result,query)}
  const source=await s.store.list('violations')
  for(const log of await s.store.list('credits_log')){
   if(log.type!=='noshow'||Number(log.score_change??log.score)>=0)continue
   if(source.some(v=>same(v.user_id,log.user_id)&&v.type==='noshow'&&v.related_id&&same(v.related_id,log.related_id)))continue
   source.push({...log,id:'credit-'+log.id,score:log.score_change??log.score})
  }
  const rows=[]
  for(const r of source){const u=await s.store.get('users',r.user_id);if(!u||!scoped(admin,u)||(query.userId&&!same(query.userId,u.id))||(query.type&&r.type!==query.type)||(query.keyword&&![u.name,u.real_name,u.student_no,u.student_id].some(v=>String(v||'').includes(query.keyword))))continue
   const operator=r.created_by?await s.store.get('admins',r.created_by):null
   rows.push({...r,userName:u.real_name||u.name,studentId:u.student_no||u.student_id,createdAt:r.created_at,operatorName:operator?.real_name||operator?.username||'系统记录'})
  }
  return s.paginate(rows.sort((a,b)=>String(b.created_at).localeCompare(String(a.created_at))),query)
 }
 return undefined
}
module.exports={handle,changeCredit,creditRules}

// Only documented credit-account flags are safe to clear; unknown status provenance stays for review.
async function legacyCandidate(tx,u){
 if(u.role&&u.role!=='student')return false
 if(!(u.status==='restricted'||u.status==='banned'&&u.restricted_until))return false
 const logs=(await tx.list('operation_logs',{target_id:u.id})).filter(l=>['account_ban','account_restrict','account_restore','account_unban','student_status','credit_legacy_cleanup'].includes(l.action)).sort((a,b)=>String(b.created_at||'').localeCompare(String(a.created_at||''))||String(b.id).localeCompare(String(a.id)))
 if(logs.length)return u.status==='restricted'?logs[0].action==='account_restrict':logs[0].action==='account_ban'
 return ['credit','credit_rule','legacy_credit'].includes(u.restriction_source||u.status_source)
}
async function clearLegacy(req,s){
 const admin=s.requireAdmin(req);if(admin.role!=='super_admin')s.fail('仅会长团可清理旧信用标记',403)
 if(req.body?.dryRun!==true&&req.body?.dryRun!==false)s.fail('请明确指定dryRun预览或执行',400)
 const candidates=[],skipped=[]
 for(const u of await s.store.list('users')){if(!['restricted','banned'].includes(u.status))continue;if(await legacyCandidate(s.store,u))candidates.push(presentUser(u));else skipped.push({...presentUser(u),reason:'账号停用或缺少旧信用操作来源，保留原状态'})}
 if(req.body.dryRun)return {dryRun:true,candidates,skipped,updated:0}
 let updated=0
 for(const candidate of candidates)updated+=await s.store.transaction(async tx=>{const u=await tx.get('users',candidate.id);if(!u||!await legacyCandidate(tx,u))return 0;const now=stamp();await tx.put('users',{...u,status:'active',restricted_until:null});await tx.insert('operation_logs',{admin_id:admin.id,action:'credit_legacy_cleanup',target_id:u.id,old_status:u.status,old_restricted_until:u.restricted_until||null,new_status:'active',remark:'清理有信用操作来源的旧限制标记；保留信用分及违规记录',created_at:now});return 1})
 return {dryRun:false,candidates,skipped,updated}
}
