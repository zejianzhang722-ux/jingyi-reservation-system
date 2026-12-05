<script>
import { defineComponent, h, ref, computed, Fragment, Comment, cloneVNode, onBeforeUnmount, watch } from 'vue'
import { ElTable, ElButton, ElDialog, ElCheckbox, ElMessage } from 'element-plus'
import { useUserStore } from '@/store/user'
import { normalizeTableSettings, readTableSettings, saveTableSettings, registerRemoteSort, sortTableRows } from '@/utils/tablePreferences'

function flatten(nodes){return (nodes||[]).flatMap(node=>node?.type===Fragment?flatten(node.children):node?.type===Comment?[]:[node]).filter(Boolean)}
export default defineComponent({
 name:'AdminDataTable',inheritAttrs:false,
 props:{data:{type:Array,default:()=>[]},tableKey:{type:String,required:true},remoteSource:{type:String,default:''},reload:Function,defaultColumns:{type:Array,default:()=>[]}},
 setup(props,{attrs,slots,expose}){
  const user=useUserStore(),table=ref(),settings=ref({}),dialog=ref(false),draft=ref({}),dragged=ref('')
  const storageKey=computed(()=>`jingyi.table.v1.${user.userInfo?.id||user.userInfo?.username||'anonymous'}.${props.tableKey}`)
  let loadedKey='',columns=[],remoteRelease,remoteSignature='',owner=Symbol('table')
  function syncRemote(){const signature=JSON.stringify([props.remoteSource,storageKey.value,settings.value.sort]);if(signature!==remoteSignature){remoteRelease?.();remoteSignature=signature;remoteRelease=props.remoteSource?registerRemoteSort(props.remoteSource,owner,settings.value.sort):null}}
  function persist(){saveTableSettings(window.localStorage,storageKey.value,settings.value);syncRemote()}
  function openSettings(){draft.value=normalizeTableSettings(settings.value,columns);dialog.value=true}
  function move(from,to){const order=[...draft.value.order],a=order.indexOf(from),b=order.indexOf(to);if(a<0||b<0||a===b)return;order.splice(a,1);order.splice(b,0,from);draft.value={...draft.value,order}}
  function apply(){
   const next=normalizeTableSettings(draft.value,columns)
   if(next.hidden.length===next.order.length&&next.order.length)return ElMessage.warning('请至少保留一列')
   const hiddenSort=columns.some(c=>c.prop===next.sort?.prop&&next.hidden.includes(c.key))
   if(hiddenSort)next.sort=null
   const sortChanged=JSON.stringify(settings.value.sort||null)!==JSON.stringify(next.sort||null)
   settings.value=next;persist();dialog.value=false;attrs.onSelectionChange?.([])
   if(sortChanged&&props.remoteSource)props.reload?.()
  }
  function sortChanged({prop,order}){
   const sort=prop&&order?{prop,order}:null
   if(JSON.stringify(sort)===JSON.stringify(settings.value.sort||null))return
   settings.value={...settings.value,sort};persist();attrs.onSelectionChange?.([])
   attrs.onSortChange?.({prop,order})
   if(props.remoteSource)props.reload?.()
  }
  function resized(width,old,column,event){const key=column.columnKey;if(key){settings.value={...settings.value,widths:{...settings.value.widths,[key]:Math.min(1600,Math.max(64,width))}};persist()};attrs.onHeaderDragend?.(width,old,column,event)}
  expose(Object.fromEntries(['clearSelection','toggleRowSelection','getSelectionRows','setCurrentRow','doLayout','toggleAllSelection','toggleRowExpansion','clearFilter'].map(method=>[method,(...args)=>table.value?.[method]?.(...args)])))
  watch(()=>props.data,()=>{table.value?.clearSelection();attrs.onSelectionChange?.([])},{flush:'post'})
  onBeforeUnmount(()=>remoteRelease?.())
  return()=>{
   const nodes=flatten(slots.default?.()),seen=new Map()
   columns=nodes.filter(n=>n.props&&(n.props.label!==undefined||n.props.type||n.props.prop)).map((node,index)=>{
    const p=node.props,label=String(p.label||''),base=String(p.columnKey||p['column-key']||p.prop||label||p.type||index),count=seen.get(base)||0;seen.set(base,count+1)
    return {key:base+(count?'#'+count:''),label,prop:p.prop,node,fixedControl:['selection','index','expand'].includes(p.type)||!label||['操作','跟进'].includes(label),sortable:!!p.prop&&!['操作','跟进','海报图片','照片凭证'].includes(label)}
   })
   if(loadedKey!==storageKey.value){loadedKey=storageKey.value;settings.value=readTableSettings(window.localStorage,loadedKey,columns,props.tableKey==='account.student'?'jingyi.account.columns.v1.'+(user.userInfo?.id||user.userInfo?.username||'anonymous'):undefined,props.defaultColumns)}
   const state=normalizeTableSettings(settings.value,columns)
   syncRemote()
   const byKey=new Map(columns.map(c=>[c.key,c])),fixed=columns.filter(c=>c.fixedControl),before=fixed.filter(c=>c.node.props.type),after=fixed.filter(c=>!c.node.props.type)
   const shown=[...before,...state.order.filter(key=>!state.hidden.includes(key)).map(key=>byKey.get(key)).filter(Boolean),...after]
   const tableNodes=shown.map(c=>cloneVNode(c.node,{key:c.key,columnKey:c.key,resizable:true,...(state.widths[c.key]?{width:state.widths[c.key]}:{}),...(c.sortable?{sortable:'custom'}:{sortable:false})}))
   const data=props.remoteSource?props.data:sortTableRows(props.data,state.sort?.prop,state.sort?.order)
   const content=h(ElTable,{...attrs,ref:table,key:shown.map(c=>c.key).join('|')+'::'+JSON.stringify(state.sort),data,border:attrs.border??true,defaultSort:state.sort||{},onSortChange:sortChanged,onHeaderDragend:resized},{...slots,default:()=>tableNodes})
   const dialogRows=(draft.value.order||[]).filter(key=>byKey.has(key)).map((key,index)=>{
    const column=byKey.get(key)
    return h('div',{key,class:'admin-column-row','data-column-key':key,onDragover:event=>event.preventDefault(),onDrop:event=>{event.preventDefault();move(dragged.value,key);dragged.value=''}},[
     h('span',{class:'admin-column-handle',draggable:true,role:'button',tabindex:0,'aria-label':'拖动'+column.label,onDragstart:event=>{dragged.value=key;event.dataTransfer.effectAllowed='move';event.dataTransfer.setData('text/plain',key)},onDragend:()=>{dragged.value=''}},'⠿'),
     h(ElCheckbox,{modelValue:!draft.value.hidden?.includes(key),'onUpdate:modelValue':checked=>{draft.value={...draft.value,hidden:checked?draft.value.hidden.filter(k=>k!==key):[...draft.value.hidden,key]}}},()=>column.label),
     h(ElButton,{size:'small',disabled:index===0,'aria-label':'上移'+column.label,onClick:()=>move(key,draft.value.order[index-1])},()=> '上移'),
     h(ElButton,{size:'small',disabled:index===draft.value.order.length-1,'aria-label':'下移'+column.label,onClick:()=>move(key,draft.value.order[index+1])},()=> '下移')
    ])
   })
   return h('div',{class:'admin-data-table','data-table-key':props.tableKey},[
    h('div',{class:'admin-table-tools'},[h(ElButton,{size:'small',onClick:openSettings,'aria-label':'自定义列'},()=> '⚙️自定义列')]),content,
    h(ElDialog,{modelValue:dialog.value,'onUpdate:modelValue':value=>{dialog.value=value},title:'自定义列',width:'520px',appendToBody:true},{default:()=>[h('p','勾选显示列，拖动手柄或点击上下移动调整列顺序。拖动表头分隔线可调整列宽。'),h('div',{class:'admin-column-list'},dialogRows)],footer:()=>[h(ElButton,{onClick:()=>{draft.value=normalizeTableSettings(null,columns)}},()=> '恢复默认'),h(ElButton,{onClick:()=>{dialog.value=false}},()=> '取消'),h(ElButton,{type:'primary',onClick:apply},()=> '应用')]})
   ])
  }
 }
})
</script>
<style>
.admin-data-table{min-width:0;width:100%}.admin-table-tools{display:flex;justify-content:flex-end;margin:0 0 10px;gap:8px}.admin-column-list{display:grid;gap:8px;max-height:52vh;overflow:auto}.admin-column-row{display:flex;align-items:center;gap:10px;padding:8px 12px;border:1px solid #e0e8f2;border-radius:10px;background:rgba(239,245,255,.65)}.admin-column-row .el-checkbox{flex:1;min-width:0}.admin-column-handle{cursor:grab;font-size:22px;color:#37679a;user-select:none;padding:0 6px}.admin-column-handle:active{cursor:grabbing}.admin-data-table .el-table th.el-table__cell{overflow:visible}.admin-data-table .el-table .caret-wrapper{flex-shrink:0}.admin-data-table .el-table .el-table__cell .cell{word-break:break-word}.admin-data-table .el-table th .cell{display:flex;align-items:center;min-height:24px}.admin-data-table .el-table th.el-table-column--selection .cell{display:block}
.admin-data-table .el-table td.el-table-fixed-column--right,.admin-data-table .el-table td.el-table-fixed-column--left{background:rgb(248,251,253)}.admin-data-table .el-table th.el-table-fixed-column--right,.admin-data-table .el-table th.el-table-fixed-column--left{background:rgb(234,243,245)}
</style>
