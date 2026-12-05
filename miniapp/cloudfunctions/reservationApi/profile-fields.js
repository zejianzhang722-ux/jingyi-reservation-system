const FIELDS=['gender','dorm_room','grade','major','email','college','phone']
const ALIASES={dormRoom:'dorm_room'}
function normalize(body,fail){
 const input={...body},result={}
 for(const [camel,snake] of Object.entries(ALIASES))if(input[camel]!==undefined)input[snake]=input[camel]
 for(const field of FIELDS)if(input[field]!==undefined){
  const value=input[field],limit=({phone:30,dorm_room:20,dorm_building:30,grade:30,major:100})[field]||150
  if(typeof value!=='string'||value.length>limit)fail('个人资料格式无效',400)
  result[field]=value.trim()
 }
 if(result.gender!==undefined&&!['','male','female'].includes(result.gender))fail('性别须为男、女或未填写',400)
 if(result.phone&&!/^\+?[0-9 -]{6,30}$/.test(result.phone))fail('手机号码格式无效',400)
 if(result.email&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(result.email))fail('邮箱格式无效',400)
 return result
}
function present(row){return Object.fromEntries(FIELDS.map(key=>[key,row[key]||'']))}
module.exports={FIELDS,ALIASES,normalize,present}
