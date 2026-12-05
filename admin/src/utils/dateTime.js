export function formatAdminTime(value){
 if(value===null||value===undefined||value==='')return '—'
 if(typeof value!=='string')return value
 if(!/^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}/.test(value))return value
 const input=/(?:Z|[+-]\d{2}:?\d{2})$/i.test(value)?value:value.replace(' ','T')+'+08:00'
 const date=new Date(input);if(!Number.isFinite(date.getTime()))return '—'
 return new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false}).format(date)
}
export const formatAdminCell=(row,column,value)=>formatAdminTime(value)
