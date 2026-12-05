async function handle(req,s){
 s.requireSuper(req)
 const {ids,action}=req.body||{}
 if(!Array.isArray(ids)||ids.length<1||ids.length>100||!['enable','disable','archive'].includes(action))s.fail('请选择1至100个账号和有效操作',400)
 const results=[],seen=new Set()
 for(const id of ids){
  try{
   if(typeof id!=='string'||!/^(student|admin)-[^/]+$/.test(id))s.fail('账号编号无效',400)
   if(seen.has(id))s.fail('账号重复',400)
   seen.add(id)
   const archive=action==='archive',enable=action==='enable'
   await require('./management').handle({...req,path:'/admin/accounts/'+id+(archive?'/archive':''),method:enable?'PUT':'DELETE',body:enable?{status:'active'}:{}},s)
   results.push({id,status:'success'})
  }catch(error){if(!error.status)throw error;results.push({id,status:'failed',reason:error.message})}
 }
 return {successCount:results.filter(r=>r.status==='success').length,failCount:results.filter(r=>r.status==='failed').length,results}
}
module.exports={handle}
