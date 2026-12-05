const ALL_DAYS=[0,1,2,3,4,5,6]
const dayNumber=date=>new Date(date+'T00:00:00Z').getUTCDay()
const stampDay=date=>Date.parse(date+'T00:00:00Z')
const dateOf=ms=>new Date(ms).toISOString().slice(0,10)
function rows(room){let value=room.status_schedules||[];if(typeof value==='string'){try{value=JSON.parse(value)}catch{return []}}return Array.isArray(value)?value:[]}
function validDays(value){return Array.isArray(value)&&value.every(day=>Number.isInteger(day)&&day>=0&&day<=6)&&new Set(value).size===value.length}
function openOn(room,date){const rules=room.effectiveRules||require('./room-rules').resolve(room);return (rules.openWeekdays||ALL_DAYS).includes(dayNumber(date))}
function occurrences(row,start,end){
 if(row.repeat!=='weekly')return row.startAt<end&&row.endAt>start?[row]:[]
 const first=[row.startAt.slice(0,10),start.slice(0,10)].sort().at(-1),last=[row.endAt.slice(0,10),end.slice(0,10)].sort()[0],out=[]
 for(let ms=stampDay(first);ms<=stampDay(last);ms+=86400000){const date=dateOf(ms);if(!(row.weekdays||[]).includes(dayNumber(date)))continue;const a=date+' '+row.startAt.slice(11,16),b=date+' '+row.endAt.slice(11,16);if(a<end&&b>start)out.push({...row,startAt:a,endAt:b})}
 return out
}
function matching(room,start,end){return rows(room).flatMap(row=>occurrences(row,start,end)).sort((a,b)=>a.startAt.localeCompare(b.startAt))}
function overlaps(a,b){
 if(a.repeat!=='weekly'&&b.repeat!=='weekly')return a.startAt<b.endAt&&b.startAt<a.endAt
 const first=[a.startAt.slice(0,10),b.startAt.slice(0,10)].sort().at(-1),last=[a.endAt.slice(0,10),b.endAt.slice(0,10)].sort()[0]
 const lo=stampDay(first),hi=stampDay(last);if(lo>hi)return false
 // Any interior weekly combination repeats after seven days; also inspect the last boundary day.
 const candidates=new Set([hi]);for(let ms=lo;ms<=Math.min(hi,lo+7*86400000);ms+=86400000)candidates.add(ms)
 for(const ms of candidates){const d=dateOf(ms),end=dateOf(ms+86400000)+' 00:00';for(const x of occurrences(a,d+' 00:00',end))for(const y of occurrences(b,d+' 00:00',end))if(x.startAt<y.endAt&&y.startAt<x.endAt)return true}
 return false
}
function currentStatus(room,now=new Date()) {const stamp=new Date(+now+8*3600000).toISOString().slice(0,16).replace('T',' ');const base=room.baseStatus||room.status,scheduled=matching(room,stamp,stamp+'~')[0]?.status;return scheduled&&scheduled!=='open'?scheduled:!openOn(room,stamp.slice(0,10))?'closed':base}
module.exports={ALL_DAYS,dayNumber,validDays,openOn,rows,occurrences,matching,overlaps,currentStatus}
