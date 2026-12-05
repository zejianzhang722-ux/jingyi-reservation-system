const ALIASES={name:['房间名称','名称'],type:['类型','房间类型'],buildingId:['building_id','楼栋ID'],buildingName:['楼栋','楼栋名称'],floor:['楼层'],capacity:['容量'],status:['状态'],openStartTime:['open_start_time','开放开始','开放开始时间'],openEndTime:['open_end_time','开放结束','开放结束时间'],facilities:['设施'],description:['描述'],requireApproval:['require_approval','需要审批'],requireCounselor:['require_counselor','需要辅导员'],booking_mode:['bookingMode','预约方式'],rule_overrides:['ruleOverrides','规则']}
const TYPES={'共享空间':'seminar_room','影音室':'media_room','备赛间':'competition_room','学业辅导空间':'study_center','就业创业空间':'career_center','求职工作室':'job_studio','创新工作坊':'innovation_workshop','活动室':'party_room','主题活动室':'national_defense_studio','导师交流室':'mentor_room','交流空间':'tutor','其他空间':'other','自习室':'study_room','研讨室':'seminar_room','多媒体室':'media_room','竞赛室':'competition_room','路演空间':'roadshow_space','舞蹈室':'dance_room','阅览室':'reading_room','多功能厅':'multi_purpose_hall','学业发展中心':'study_center','职业生涯规划中心':'career_center','就业工作室':'job_studio','创新工坊':'innovation_workshop','党建活动室':'party_room','国防教育工作室':'national_defense_studio','导师工作室':'mentor_room','心理咨询室':'psychology_room','导师室':'tutor','资料室':'data_room','其他':'other'}
function normalize(row,buildings,s){
 if(!row||typeof row!=='object'||Array.isArray(row))s.fail('房间资料格式无效',400)
 const data={...row}
 for(const [key,aliases]of Object.entries(ALIASES))if(data[key]===undefined){const keyAlias=aliases.find(alias=>row[alias]!==undefined);if(keyAlias)data[key]=row[keyAlias]}
 for(const key of Object.keys(data))if(data[key]===''||data[key]===null)delete data[key]
 const reference=data.buildingId??data.buildingName
 const building=buildings.find(b=>String(b.id)===String(reference)||b.name===String(reference).trim())
 if(!building)s.fail('楼栋不存在',400)
 data.buildingId=building.id
 data.type=TYPES[data.type]||data.type
 data.status=({'开放':'open','关闭':'closed','维护中':'maintenance','维护':'maintenance','仅辅导员':'counselor_only'}[data.status]||data.status)
 data.booking_mode=({'个人':'personal','组团':'group','两者均可':'both','个人和组团':'both'}[data.booking_mode]||data.booking_mode)
 for(const field of ['requireApproval','requireCounselor'])if(data[field]!==undefined){const raw=data[field];if([true,1,'1','是','true'].includes(raw))data[field]=true;else if([false,0,'0','否','false'].includes(raw))data[field]=false;else s.fail('审批选项须为是或否',400)}
 if(typeof data.facilities==='string')data.facilities=data.facilities.split(/[,，、;；\n]/).map(x=>x.trim()).filter(Boolean)
 if(typeof data.rule_overrides==='string'){try{data.rule_overrides=JSON.parse(data.rule_overrides)}catch{s.fail('房间规则格式无效',400)}}
 return data
}
async function handle(req,s){
 s.requireSuper(req)
 const rows=req.body?.rows
 if(!Array.isArray(rows)||!rows.length||rows.length>100)s.fail('每次请导入1至100个房间',400)
 const buildings=await s.store.list('buildings'),results=[]
 for(let i=0;i<rows.length;i++){
  const row=rows[i],rowNumber=Number.isInteger(row?.rowNumber)&&row.rowNumber>=2?row.rowNumber:i+2
  try{const body=normalize(row,buildings,s),saved=await require('./management').handle({...req,path:'/admin/rooms',method:'POST',body},s);results.push({rowNumber,status:'success',id:saved.id,name:saved.name})}
  catch(error){if(!error.status)throw error;results.push({rowNumber,status:'failed',reason:error.message})}
 }
 return {successCount:results.filter(r=>r.status==='success').length,failCount:results.filter(r=>r.status==='failed').length,results}
}
module.exports={handle,normalize}
