const matchesKeyword=(values,keyword)=>!keyword||values.some(value=>String(value??'').toLowerCase().includes(String(keyword).trim().toLowerCase()))
const crypto = require('node:crypto')
const same = (a,b) => String(a) === String(b)
const now = () => new Date().toISOString()
function text(value, max, s, required=false) {
  const v = String(value || '').trim()
  if ((required && !v) || v.length > max) s.fail('填写内容为空或过长',400)
  return v
}
function reviewer(req,s) {
  const user=s.requireUser(req)
  if(!['super_admin','counselor'].includes(user.role)) s.fail('无权处理',403)
  return user
}
function scoped(user,row) {return user.role==='super_admin'||user.scope_type==='global'||!!user.building_id&&same(user.building_id,row.building_id)}
function date(value,s) {const v=String(value||'');if(!/^\d{4}-\d{2}-\d{2}$/.test(v)||!Number.isFinite(Date.parse(v))||new Date(v).toISOString().slice(0,10)!==v)s.fail('日期无效',400);return v}
async function posterView(row,store) {
  const user=await store.get('users',row.user_id)
  let imageUrl=''
  if(row.image_url){const cloud=require('wx-server-sdk');const r=await cloud.getTempFileURL({fileList:[row.image_url]});imageUrl=r.fileList?.[0]?.tempFileURL||''}
  const applicant=user?.real_name||user?.name||row.applicant_name||''
  return {...row,image_url:imageUrl,imageUrl,userName:applicant,real_name:applicant,applicantName:applicant,studentId:user?.student_no||user?.student_id||'',startDate:row.start_date,endDate:row.end_date,createdAt:row.created_at,contactName:row.contact_name,contactPhone:row.contact_phone}
}
const today=()=>new Date(Date.now()+8*3600000).toISOString().slice(0,10)
function validPoster(row,day=today()){return ['pending','approved'].includes(row.status)&&(!row.end_date||String(row.end_date).slice(0,10)>=day)}
const MAX_IMAGE_PIXELS = 16000000
const MAX_IMAGE_EDGE = 1600

// sharp 首选（快、带 EXIF 旋转）；云函数运行时为 Node 16 时 sharp 无法加载，
// 退回纯 JS 的 jimp，保证图片仍能解码、去元数据并压缩成 JPEG。
let imageToolkit
function loadImageToolkit() {
  if (process.env.MINIAPP_FORCE_JIMP !== '1') {
    try { return { kind: 'sharp', sharp: require('sharp') } } catch (error) { console.error('sharp_unavailable', error.message) }
  }
  try { return { kind: 'jimp', Jimp: require('jimp') } } catch (error) { console.error('jimp_unavailable', error.message) }
  return null
}

async function normalizeImage(buffer, s) {
  if (imageToolkit === undefined) imageToolkit = loadImageToolkit()
  if (!imageToolkit) s.fail('云端图片处理尚未配置完成', 503)
  if (imageToolkit.kind === 'sharp') {
    return imageToolkit.sharp(buffer, { limitInputPixels: MAX_IMAGE_PIXELS, animated: false })
      .rotate()
      .resize({ width: MAX_IMAGE_EDGE, height: MAX_IMAGE_EDGE, fit: 'inside', withoutEnlargement: true })
      .jpeg({ quality: 85 })
      .toBuffer()
  }
  const image = await imageToolkit.Jimp.read(buffer)
  const { width, height } = image.bitmap
  if (!width || !height || width * height > MAX_IMAGE_PIXELS) throw new Error('image too large')
  if (width > MAX_IMAGE_EDGE || height > MAX_IMAGE_EDGE) image.scaleToFit(MAX_IMAGE_EDGE, MAX_IMAGE_EDGE)
  image.quality(85)
  return image.getBufferAsync(imageToolkit.Jimp.MIME_JPEG)
}

async function upload(req,s) {
  const user=s.requireUser(req), encoded=req.body.base64
  if(typeof encoded!=='string'||!encoded.length||encoded.length>1400000||! /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(encoded))s.fail('图片最大支持1MB',400)
  const buffer=Buffer.from(encoded,'base64')
  if(buffer.length>1024*1024||!(buffer.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))||buffer[0]===255&&buffer[1]===216&&buffer[2]===255||buffer.toString('ascii',0,4)==='RIFF'&&buffer.toString('ascii',8,12)==='WEBP'))s.fail('仅支持PNG、JPEG或WebP图片',400)
  const rateId='upload:'+user.id+':'+new Date().toISOString().slice(0,13)
  await s.store.transaction(async tx=>{const rate=await tx.get('settings',rateId);if(Number(rate?.count||0)>=20)s.fail('上传次数过多，请稍后再试',429);await tx.put('settings',{id:rateId,count:Number(rate?.count||0)+1})})
  let clean
  try { clean=await normalizeImage(buffer,s) } catch (error) { if (error.status) throw error; console.error('image_normalize_failed', error.message); s.fail('图片无法解析',400) }
  const cloud=require('wx-server-sdk'),path='jingyi-images/'+user.id+'/'+crypto.randomUUID()+'.jpg'
  const result=await cloud.uploadFile({cloudPath:path,fileContent:clean})
  try{await s.store.insert('uploads',{user_id:user.id,file_id:result.fileID,created_at:now(),size:clean.length})}catch(error){await cloud.deleteFile({fileList:[result.fileID]}).catch(()=>{});throw error}
  const urls=await cloud.getTempFileURL({fileList:[result.fileID]})
  if(req.path==='/user/avatar') {
    const table=user.role==='student'?'users':'admins', row=await s.store.get(table,user.id)
    if(!row)s.fail('账号不存在',404)
    await s.store.put(table,{...row,avatar:result.fileID})
    return {avatar:result.fileID}
  }
  return {url:result.fileID,previewUrl:urls.fileList?.[0]?.tempFileURL||'',fileID:result.fileID}
}
async function handle(req,s) {
  const {method,path}=req,body=req.body||{},query=req.query||{}
  if(['/upload','/user/avatar'].includes(path)&&method==='POST')return upload(req,s)
  if(path==='/feedback'&&method==='POST'){
    const u=s.requireUser(req)
    return s.store.transaction(async tx=>{const feedback=await tx.insert('feedbacks',{userId:u.id,user_id:u.id,building_id:u.building_id||null,userName:u.name||u.real_name||u.username||'',type:text(body.type||'suggestion',30,s),content:text(body.content,2000,s,true),contact:text(body.contact,150,s),status:'pending',reply:'',createdAt:now(),updatedAt:now()});await require('./push').notifyAdmins(tx,{kind:'feedback_pending',short:'反馈',applicant:u.real_name||u.name,buildingId:u.building_id,data:{feedbackId:feedback.id}});return feedback})
  }
  if(path==='/feedback'&&method==='GET'){
    const u=reviewer(req,s);let rows=(await s.store.list('feedbacks')).filter(x=>scoped(u,x)&&(!query.status||x.status===query.status)&&matchesKeyword([x.userName,x.content],query.keyword));return s.paginate(rows.sort((a,b)=>b.createdAt.localeCompare(a.createdAt)),query)
  }
  let match=path.match(/^\/feedback\/([^/]+)\/resolve$/)
  if(match&&method==='PUT'){
    const u=reviewer(req,s);return s.store.transaction(async tx=>{const row=await tx.get('feedbacks',match[1]);if(!row)s.fail('反馈不存在',404);if(!scoped(u,row))s.fail('无权访问',403);const reply=text(body.reply,2000,s);const next=await tx.put('feedbacks',{...row,status:'resolved',reply,handled_by:u.id,updatedAt:now()});await tx.insert('notifications',{user_id:row.user_id,type:'feedback_resolved',title:'反馈已回复',content:String(reply||'').slice(0,100),data:{feedbackId:row.id},is_read:0,created_at:now(),...require('./push').attach('FEEDBACK',{type:row.type,content:row.content,reply})});return next})
  }
  const feedbackDetail=path.match(/^\/feedback\/([^/]+)$/)
  if(feedbackDetail&&method==='GET'){
    const u=s.requireUser(req),row=await s.store.get('feedbacks',feedbackDetail[1]);if(!row)s.fail('该反馈已不存在',404);if(u.role==='student'){if(!same(row.user_id??row.userId,u.id))s.fail('无权访问该反馈',403)}else{reviewer(req,s);if(!scoped(u,row))s.fail('无权访问该反馈',403)}return row
  }
  const posterDetail=path.match(/^\/poster\/([^/]+)$/)
  if(posterDetail&&method==='GET'&&!['positions','locations'].includes(posterDetail[1])){
    const u=s.requireUser(req),row=await s.store.get('posters',posterDetail[1]);if(!row)s.fail('该海报申请已不存在',404)
    if(u.role==='student'){if(!same(row.user_id,u.id))s.fail('无权访问该海报',403)}else{reviewer(req,s);if(!scoped(u,row))s.fail('无权访问该海报',403)}
    return posterView(row,s.store)
  }
  const position=path.match(/^\/poster\/positions(?:\/([^/]+))?$/)
  if(path==='/poster/locations'&&method==='GET'){s.requireUser(req);return (await s.store.list('poster_positions',{status:'active'})).map(x=>({...x,location:x.description||x.name}))}
  if(position){
    s.requireSuper(req);const id=position[1]
    if(method==='GET'&&!id){const rows=await s.store.list('poster_positions'), buildings=await s.store.list('buildings'),posters=await s.store.list('posters'),day=today();return s.paginate(rows.filter(x=>(!query.status||x.status===query.status)&&matchesKeyword([x.name],query.keyword)).map(x=>({...x,buildingId:x.building_id,maxPosters:Number(x.max_posters??x.maxPosters??5),currentPosters:posters.filter(p=>same(p.position_id,x.id)&&p.status==='approved'&&validPoster(p,day)&&(!p.start_date||String(p.start_date).slice(0,10)<=day)).length,building:buildings.find(b=>same(b.id,x.building_id))?.name||''})),query)}
    if(method==='DELETE'&&id)return s.store.transaction(async tx=>{const row=await tx.get('poster_positions',id);if(!row)s.fail('位置不存在',404);if((await tx.list('posters')).some(p=>same(p.position_id,id)&&validPoster(p)))s.fail('位置仍有待审批或有效海报，请先处理海报或停用位置',409);await tx.remove('poster_positions',id);return {id}})
    if(method==='POST'&&!id||method==='PUT'&&id)return s.store.transaction(async tx=>{
      const row=id?await tx.get('poster_positions',id):{};if(!row)s.fail('位置不存在',404)
      const buildingId=body.buildingId??body.building_id??row.building_id
      if(!buildingId||!await tx.get('buildings',buildingId))s.fail('请选择有效楼栋',400)
      const max=Number(body.maxPosters??body.max_posters??row.max_posters??5),status=body.status??row.status??'active'
      if(!Number.isInteger(max)||max<1||max>100||!['active','inactive'].includes(status))s.fail('位置设置无效',400)
      const data={...row,name:text(body.name??row.name,100,s,true),building_id:Number(buildingId),buildingId:Number(buildingId),floor:text(body.floor??row.floor,30,s),max_posters:max,maxPosters:max,status,description:text(body.description??row.description,500,s),updated_at:now()}
      return id?tx.put('poster_positions',data):tx.insert('poster_positions',{...data,created_at:now()})
    })
  }
  if(path==='/poster'&&method==='POST'){
    const user=s.requireUser(req);if(user.role!=='student')s.fail('仅学生可申请',403)
    const start=date(body.startDate,s),end=date(body.endDate,s);if(start>end)s.fail('结束日期早于开始日期',400)
    const image=text(body.imageUrl||body.posterImage,500,s)
    if(image&&!(await s.store.list('uploads',{user_id:user.id})).some(x=>x.file_id===image))s.fail('请先上传本人海报图片',400)
    const phone=text(body.contactPhone,30,s,true);if(!/^\d{11}$/.test(phone))s.fail('联系电话须为11位数字',400)
    const input={user_id:user.id,applicant_name:user.real_name||user.name||'',title:text(body.title,100,s,true),organization:text(body.organization,100,s,true),description:text(body.description||body.content,2000,s),contact_name:text(body.contactName||body.contactPerson,100,s,true),contact_phone:phone,image_url:image,start_date:start,end_date:end,status:'pending'}
    const requestId=body.requestId;if(requestId!==undefined&&(typeof requestId!=='string'||! /^[A-Za-z0-9_-]{8,100}$/.test(requestId)))s.fail('提交标识无效，请重新打开申请页',400)
    const key=requestId?'poster-apply:'+user.id+':'+requestId:null,digest=crypto.createHash('sha256').update(JSON.stringify({...input,positionId:body.positionId})).digest('hex')
    return s.store.transaction(async tx=>{
      const cached=key?await tx.get('settings',key):null
      if(cached){if(cached.digest!==digest)s.fail('申请内容已变化，请重新提交',409);const existing=await tx.get('posters',cached.poster_id);if(!existing)s.fail('申请已调整，请刷新后重试',409);return existing}
      const requested=await tx.get('poster_positions',body.positionId)
      if(!requested||requested.status!=='active')s.fail('请选择有效张贴位置',400)
      const poster=await tx.insert('posters',{...input,position_id:requested.id,position:requested.name,building_id:requested.building_id,created_at:now()})
      await require('./push').notifyAdmins(tx,{kind:'poster_pending',short:'海报',applicant:input.applicant_name,buildingId:requested.building_id,date:start,data:{posterId:poster.id}})
      if(key)await tx.put('settings',{id:key,poster_id:poster.id,digest,created_at:now()})
      return poster
    })
  }
  if(path==='/poster'&&method==='GET'){
    const u=s.requireUser(req);if(u.role!=='student')reviewer(req,s)
    const scopedRows=(await s.store.list('posters')).filter(x=>(u.role==='student'?same(x.user_id,u.id):scoped(u,x))&&(!query.status||x.status===query.status));const rows=[];for(const row of scopedRows){const owner=query.keyword||['userName','studentId'].includes(query.sortBy)?await s.store.get('users',row.user_id):null;if(matchesKeyword([row.title,row.position,owner?.name||owner?.real_name,owner?.student_no||owner?.student_id],query.keyword))rows.push(owner?{...row,userName:owner.name||owner.real_name||'',studentId:owner.student_no||''}:row)}rows.sort((a,b)=>b.created_at.localeCompare(a.created_at));const page=s.paginate(rows,query);return {...page,list:await Promise.all(page.list.map(x=>posterView(x,s.store)))}
  }
  match=path.match(/^\/poster\/([^/]+)\/(approve|reject|clean|violation)$/)
  if(match&&method==='POST'){
    const u=reviewer(req,s);return s.store.transaction(async tx=>{
      const row=await tx.get('posters',match[1]);if(!row)s.fail('海报不存在',404);if(!scoped(u,row))s.fail('无权访问',403)
      const action=match[2];if((['approve','reject'].includes(action)&&row.status!=='pending')||(['clean','violation'].includes(action)&&row.status!=='approved'))s.fail('海报状态已变更',409)
      let position
      if(action==='approve'){
        position=await tx.get('poster_positions',body.positionId||body.position||row.position_id)
        if(!position||position.status!=='active'||!scoped(u,position))s.fail('张贴位置无效',400)
        await tx.put('poster_positions',{...position,version:Number(position.version||0)+1})
        const occupied=(await tx.list('posters')).filter(x=>same(x.position_id,position.id)&&x.status==='approved'&&x.start_date<=row.end_date&&x.end_date>=row.start_date)
        if(occupied.length>=Number(position.max_posters??position.maxPosters??5))s.fail('张贴位置已满',409)
      }
      const reason=action==='reject'?text(body.reason,500,s,true):''
      const next={...row,status:{approve:'approved',reject:'rejected',clean:'cleaned',violation:'violation'}[action],approved_by:u.id,updated_at:now(),...(position?{position_id:position.id,position:position.name,position_index:Number(body.positionIndex)||0}:{}),reject_reason:reason}
      if(action==='violation'){
        const student=await tx.get('users',row.user_id);if(!student)s.fail('申请人不存在',404)
        const cfg=(await tx.get('system_config','credit'))?.value||{},penalty=-Math.abs(Number(cfg.violationPenalty)||10)
        await require('./operations').changeCredit(tx,student,penalty,'poster_violation','海报栏违规',{relatedId:row.id,key:'poster-violation:'+row.id})
      }
      await tx.put('posters',next)
      const posterOwner=await tx.get('users',row.user_id)
      await tx.insert('notifications',{user_id:row.user_id,type:'poster_'+next.status,title:'海报申请状态更新',content:row.title+'：'+next.status,data:{posterId:row.id},is_read:0,created_at:now(),...(['approved','rejected'].includes(next.status)?require('./push').attach('POSTER',{applicant:posterOwner&&(posterOwner.name||posterOwner.real_name),title:row.title,start:next.start_date||row.start_date,end:next.end_date||row.end_date,result:next.status,remark:reason||''}):{})})
      return next
    })
  }
}
module.exports={handle}
