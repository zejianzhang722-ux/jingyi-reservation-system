const collator=new Intl.Collator('zh-CN',{numeric:true,sensitivity:'base'})
const aliases={userName:['user_name','real_name','name'],studentId:['student_id','student_no'],roomName:['room_name'],buildingName:['building_name'],seatNumber:['seat_number'],timeSlot:['startTime','start_time'],startHour:['startTime','start_time'],memberCount:['participant_count','maxMembers','max_members'],approvalStatus:['approval_status','status'],createdAt:['created_at'],checkinTime:['checkin_time'],creditScore:['credit_score'],operatorName:['operator_name','admin_name'],fileName:['file_name'],sizeBytes:['size_bytes']}
function value(row,key){
 const keys=[key,key.replace(/[A-Z]/g,c=>'_'+c.toLowerCase()),...(aliases[key]||[])]
 for(const k of keys)if(Object.hasOwn(row,k)&&row[k]!==undefined&&row[k]!==null)return row[k]
 if(key==='duration'){const time=row.checkinTime||row.checkin_time;if(time)return Date.now()-new Date(time).getTime()}
 if(key==='deduction')return Math.abs(Number(row.score??row.score_change??0))
 return null
}
function compare(a,b){
 const duration=v=>{if(typeof v!=='string'||!/[小时分]/.test(v))return v;const hours=v.match(/(\d+)小时/),minutes=v.match(/(\d+)分/);return hours||minutes?Number(hours?.[1]||0)*60+Number(minutes?.[1]||0):v}
 a=duration(a);b=duration(b)
 const number=v=>typeof v==='number'||typeof v==='boolean'||typeof v==='string'&&/^[+-]?\d+(\.\d+)?%?$/.test(v.trim())
 if(number(a)&&number(b))return Number(typeof a==='string'?a.replace('%',''):a)-Number(typeof b==='string'?b.replace('%',''):b)
 return collator.compare(String(a),String(b))
}
function sortRows(rows,query={}){
 const key=query.sortBy,order=query.sortOrder
 if(typeof key!=='string'||key.length>80||!/^\w+$/.test(key)||['__proto__','prototype','constructor'].includes(key)||!['ascending','descending'].includes(order))return rows
 return rows.map((row,index)=>({row,index})).sort((a,b)=>{
  const av=value(a.row,key),bv=value(b.row,key),empty=v=>v===null||v===undefined||v===''
  if(empty(av)||empty(bv))return empty(av)===empty(bv)?a.index-b.index:empty(av)?1:-1
  return compare(av,bv)*(order==='ascending'?1:-1)||a.index-b.index
 }).map(item=>item.row)
}
function paginate(rows,query={}){
 const sorted=sortRows(rows,query),page=Math.max(1,Number.parseInt(query.page,10)||1),pageSize=Math.min(100,Math.max(1,Number.parseInt(query.pageSize,10)||20))
 return {list:sorted.slice((page-1)*pageSize,page*pageSize),total:rows.length,page,pageSize,totalPages:Math.ceil(rows.length/pageSize)}
}
module.exports={paginate,sortRows}
