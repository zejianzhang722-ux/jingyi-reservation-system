const remoteSorts=new Map()
const collator=new Intl.Collator('zh-CN',{numeric:true,sensitivity:'base'})
export function normalizeTableSettings(value,columns) {
 const configurable=columns.filter(c=>!c.fixedControl).map(c=>c.key),all=columns.map(c=>c.key)
 const unique=items=>[...new Set(items.filter(k=>configurable.includes(k)))]
 const widths=Object.fromEntries(Object.entries(value?.widths||{}).filter(([key,width])=>all.includes(key)&&Number.isFinite(width)&&width>=64&&width<=1600))
 const sort=value?.sort&&columns.some(c=>c.prop===value.sort.prop&&!c.fixedControl)&&['ascending','descending'].includes(value.sort.order)?value.sort:null
 return {order:unique([...(Array.isArray(value?.order)?value.order:[]),...configurable]),hidden:unique(Array.isArray(value?.hidden)?value.hidden:[]),widths,sort}
}
export function compareTableValues(a,b) {
 const duration=v=>{if(typeof v!=='string'||!/[小时分]/.test(v))return v;const hours=v.match(/(\d+)小时/),minutes=v.match(/(\d+)分/);return hours||minutes?Number(hours?.[1]||0)*60+Number(minutes?.[1]||0):v}
 a=duration(a);b=duration(b)
 if(typeof a==='boolean')a=Number(a)
 if(typeof b==='boolean')b=Number(b)
 const numeric=v=>typeof v==='number'||typeof v==='string'&&/^[+-]?\d+(\.\d+)?%?$/.test(v.trim())
 if(numeric(a)&&numeric(b))return parseFloat(a)-parseFloat(b)
 return collator.compare(String(a??''),String(b??''))
}
export function sortTableRows(rows,prop,order) {
 if(!prop||!['ascending','descending'].includes(order))return rows
 return rows.map((row,index)=>({row,index})).sort((a,b)=>{
  const av=a.row[prop],bv=b.row[prop],empty=v=>v===undefined||v===null||v===''
  if(empty(av)||empty(bv))return empty(av)===empty(bv)?a.index-b.index:empty(av)?1:-1
  return compareTableValues(av,bv)*(order==='ascending'?1:-1)||a.index-b.index
 }).map(item=>item.row)
}
function endpoint(url){return String(url||'').replace(/^https?:\/\/[^/]+/,'').replace(/^\/api\/v1/,'').split('?')[0]}
export function registerRemoteSort(source,owner,sort){const key=endpoint(source);remoteSorts.set(key,{owner,sort});return()=>{if(remoteSorts.get(key)?.owner===owner)remoteSorts.delete(key)}}
export function remoteSortParams(url){const sort=remoteSorts.get(endpoint(url))?.sort;return sort?.prop&&sort?.order?{sortBy:sort.prop,sortOrder:sort.order}:{}}
export function readTableSettings(storage,key,columns,legacyKey,defaultColumns) {
 try{
  let value=JSON.parse(storage.getItem(key))
  if(!value&&legacyKey){const old=JSON.parse(storage.getItem(legacyKey));if(old)value={order:old.order,hidden:columns.filter(c=>!c.fixedControl&&!old.visible?.includes(c.key)).map(c=>c.key)}}
  if(!value&&defaultColumns?.length)value={hidden:columns.filter(c=>!c.fixedControl&&!defaultColumns.includes(c.key)).map(c=>c.key)}
  return normalizeTableSettings(value,columns)
 }catch{return normalizeTableSettings(null,columns)}
}
export function saveTableSettings(storage,key,value){try{storage.setItem(key,JSON.stringify(value));return true}catch{return false}}
