import { profileFields } from './accountSpreadsheet'

export const studentColumns = [
  {key:'username',header:'学号',width:150}, {key:'realName',header:'姓名',width:140},
  {key:'creditScore',header:'信用分',width:100},{key:'status',header:'状态',width:110},
  {key:'buildingName',header:'楼栋',width:150},
  ...profileFields.map(field=>({...field,width:['email','college','major'].includes(field.key)?190:140})),
  {key:'createdAt',header:'创建时间',width:185}
]
export const defaultStudentColumns=['username','realName','creditScore','status','buildingName','createdAt']
export function normalizeColumnSettings(value) {
  const keys=studentColumns.map(c=>c.key),unique=items=>[...new Set(items.filter(k=>keys.includes(k)))]
  return {order:unique([...(Array.isArray(value?.order)?value.order:[]),...keys]),visible:Array.isArray(value?.visible)?unique(value.visible):[...defaultStudentColumns]}
}
export function moveColumn(order,from,to) {
  if(from===to||!order.includes(from)||!order.includes(to))return [...order]
  const result=order.filter(k=>k!==from);result.splice(order.indexOf(to),0,from);return result
}
export function loadColumnSettings(storage,key) {try{return normalizeColumnSettings(JSON.parse(storage.getItem(key)))}catch{return normalizeColumnSettings(null)}}
export function saveColumnSettings(storage,key,value) {try{storage.setItem(key,JSON.stringify(normalizeColumnSettings(value)));return true}catch{return false}}
