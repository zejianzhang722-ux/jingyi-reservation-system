const {normalize}=require('./room-import')
async function handle(req,s){
 s.requireSuper(req)
 const rows=req.body?.rows
 if(!Array.isArray(rows)||!rows.length||rows.length>100)s.fail('每次请预检1至100个房间',400)
 const buildings=await s.store.list('buildings'),existing=await s.store.list('rooms'),seen=new Set(),results=[]
 for(let i=0;i<rows.length;i++){
  const row=rows[i],rowNumber=Number.isInteger(row?.rowNumber)&&row.rowNumber>=2?row.rowNumber:i+2
  try{
   const normalized=normalize(row,buildings,s)
   const room=require('./management').validateRoom(normalized,{},s)
   const name=String(room.name).trim(),key=String(room.building_id)+'\u0000'+name
   if(existing.some(r=>String(r.building_id)===String(room.building_id)&&String(r.name).trim()===name))s.fail('该楼栋已有同名房间',409)
   if(seen.has(key))s.fail('表格中同楼栋房间重复',409)
   seen.add(key)
   results.push({rowNumber,status:'valid',reason:'检查通过',row:normalized})
  }catch(error){if(!error.status)throw error;results.push({rowNumber,status:'failed',reason:error.message,row:null})}
 }
 return {results,validCount:results.filter(r=>r.status==='valid').length,failCount:results.filter(r=>r.status==='failed').length}
}
module.exports={handle}
