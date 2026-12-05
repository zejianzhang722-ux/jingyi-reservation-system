const same = (a,b) => String(a) === String(b)
const stamp = () => new Date().toISOString()
const CAPABILITIES = ['audit','checkin','data_export','rule_config']
function time(value) {
  if (typeof value !== 'string') return NaN
  return Date.parse(/[zZ]|[+-]\d{2}:?\d{2}$/.test(value) ? value : value.replace(' ','T')+'+08:00')
}
async function activeCapabilities(store,id) {
  return [...new Set((await store.list('admin_capability_grants',{admin_id:id})).filter(row=>row.status==='active'&&time(row.valid_from)<=Date.now()&&time(row.valid_to)>Date.now()).map(row=>row.capability).filter(value=>CAPABILITIES.includes(value)))]
}
async function handle(req,s) {
  const {path,method,body={},query={}}=req
  if (path==='/account-batch'&&method==='POST') {
    s.requireSuper(req)
    if (!Array.isArray(body.rows)||!body.rows.length||body.rows.length>100) s.fail('每次请导入1至100条账号',400)
    const buildings=await s.store.list('buildings'),results=[]
    const roles={'导生会会长团':'super_admin','超级管理员':'super_admin','superadmin':'super_admin','导生管理员':'admin','系统管理员':'admin','书院辅导员':'counselor','辅导员':'counselor','宿生':'student','宿管':'dorm_manager'}
    for (let i=0;i<body.rows.length;i++) {
      const row=body.rows[i]||{},rowNumber=Number.isInteger(row.rowNumber)&&row.rowNumber>=2?row.rowNumber:i+2,role=roles[row.role||row['角色']]||row.role||row['角色']||'student'
      const accountType=row.accountType||row['账号类型']||(role==='student'?'student':'manager')
      const student=['student','宿生账号'].includes(accountType)
      const username=String(row.username||row.account||row.studentNo||row['账号']||row['学号']||'').trim()
      try {
        const reference=row.buildingId||row['楼栋ID']||row.buildingName||row['楼栋']||row['楼栋名称']
        const building=reference?buildings.find(x=>same(x.id,reference)||x.name===reference):null
        if(reference&&!building)s.fail('楼栋不存在',400)
        const password=String(row.password||row.cardNo||row['密码']||row['一卡通号']||row['一卡通卡号']||'')
        const phone=String(row.phone??row['联系电话']??row['手机号']??row['电话']??'').trim()
        if(phone&&!/^\d{11}$/.test(phone))s.fail('联系电话须为11位数字',400)
        const realName=String(row.realName||row.name||row['真实姓名']||row['姓名']||'').trim()
        if(!realName||student!== (role==='student'))s.fail('姓名或账号类型无效',400)
        const scope=row.scopeType||row['管理范围']||row['数据范围']
        const data={...require('./profile-fields').normalize({...row,phone,gender:({'男':'male','女':'female','未填写':''}[row.gender||row['性别']] ?? row.gender ?? row['性别']),dormRoom:row.dormRoom??row.dorm_room??row['宿舍号'],dormBuilding:row.dormBuilding??row.dorm_building??row['宿舍楼栋'],grade:row.grade??row['年级'],major:row.major??row['专业'],email:row.email??row['邮箱'],college:row.college??row['学院']},s.fail),accountType:student?'student':'manager',role,username,realName,buildingId:building?.id||null,scopeType:['global','全院','全书院'].includes(scope)?'global':'building',phone,...(student?{cardNo:password}:{password})}
        const created=await require('./management').handle({...req,path:'/admin/accounts',body:data},s)
        results.push({rowNumber,status:'success',id:created.id,username})
      } catch(error) { if(!error.status)throw error;results.push({rowNumber,status:'failed',username,reason:error.message}) }
    }
    return {successCount:results.filter(r=>r.status==='success').length,failCount:results.filter(r=>r.status==='failed').length,results}
  }
  if (!path.startsWith('/admin/delegations/')) return undefined
  const user=s.requireAdmin(req)
  if(path==='/admin/delegations/me'&&method==='GET') {
    const capabilities=await activeCapabilities(s.store,user.id)
    return {adminId:user.id,capabilities,grants:(await s.store.list('admin_capability_grants',{admin_id:user.id})).filter(x=>x.status==='active'&&time(x.valid_from)<=Date.now()&&time(x.valid_to)>Date.now())}
  }
  if(path==='/admin/delegations/capabilities'&&method==='GET') {
    const id=query.adminId||user.id
    if(!same(id,user.id))s.requireSuper(req)
    const admin=await s.store.get('admins',id)
    if(!admin)s.fail('管理员不存在',404)
    return {adminId:admin.id,grants:await s.store.list('admin_capability_grants',{admin_id:admin.id})}
  }
  s.requireSuper(req)
  if(path==='/admin/delegations/capabilities'&&method==='POST') return s.store.transaction(async tx=>{
    const admin=await tx.get('admins',body.adminId)
    if(!admin||admin.status!=='active'||!['admin','counselor'].includes(admin.role)||!CAPABILITIES.includes(body.capability))s.fail('管理员或能力无效',400)
    const from=time(body.validFrom),to=time(body.validTo)
    if(!Number.isFinite(from)||!Number.isFinite(to)||to<=from||to<=Date.now()||to-from>90*86400000)s.fail('授权有效期须在90天以内',400)
    return tx.insert('admin_capability_grants',{admin_id:admin.id,capability:body.capability,valid_from:new Date(from).toISOString(),valid_to:new Date(to).toISOString(),status:'active',granted_by:user.id,created_at:stamp()})
  })
  const revoke=path.match(/^\/admin\/delegations\/capabilities\/([^/]+)$/)
  if(revoke&&method==='DELETE')return s.store.transaction(async tx=>{const row=await tx.get('admin_capability_grants',revoke[1]);if(!row)s.fail('授权不存在',404);return tx.put('admin_capability_grants',{...row,status:'revoked',revoked_by:user.id,revoked_at:stamp()})})
  if(path==='/admin/delegations/handovers'&&method==='GET')return {list:await s.store.list('admin_handovers')}
  if(path==='/admin/delegations/handovers'&&method==='POST') return s.store.transaction(async tx=>{
    const from=await tx.get('admins',body.fromAdminId),to=await tx.get('admins',body.toAdminId)
    if(!from||!to)s.fail('管理员不存在',404)
    if(same(from.id,to.id)||same(from.id,user.id)||from.status!=='active')s.fail('不能执行此岗位交接',409)
    if(!['super_admin','admin','counselor','dorm_manager'].includes(from.role))s.fail('岗位无效',400)
    await tx.put('admins',{...from,status:'disabled',auth_version:Number(from.auth_version||0)+1})
    await tx.put('admins',{...to,role:from.role,building_id:from.building_id||null,scope_type:from.scope_type,status:'active',auth_version:Number(to.auth_version||0)+1})
    for(const row of await tx.list('admin_capability_grants'))if(same(row.admin_id,from.id)||same(row.admin_id,to.id))await tx.put('admin_capability_grants',{...row,status:'revoked'})
    const result=await tx.insert('admin_handovers',{admin_id:from.id,from_user:from.id,to_user:to.id,status:'accepted',initiated_by:user.id,accepted_at:stamp(),created_at:stamp(),note:String(body.note||'').slice(0,500)})
    await tx.insert('operation_logs',{admin_id:user.id,action:'admin.handover',target_id:result.id,created_at:stamp()})
    return {...result,sessionRevoked:true}
  })
  return undefined
}
module.exports={handle,activeCapabilities}
