// @vitest-environment happy-dom
import {h,nextTick} from 'vue'
import {mount,flushPromises} from '@vue/test-utils'
import {it,expect,vi,beforeEach,afterEach} from 'vitest'
import {ElTable,ElTableColumn} from 'element-plus'
import DataTable from '../DataTable.vue'
import AsyncState from '../AsyncState.vue'
import {remoteSortParams} from '@/utils/tablePreferences'
vi.mock('@/store/user',()=>({useUserStore:()=>({userInfo:{id:'table-test'}})}))
let wrapper
beforeEach(()=>{localStorage.clear();globalThis.ResizeObserver=class{observe(){}unobserve(){}disconnect(){}}})
afterEach(()=>{wrapper?.unmount();document.body.innerHTML=''})
function render(props={}){return mount(DataTable,{attachTo:document.body,props:{tableKey:'test',data:[{id:1,name:'C10',capacity:10},{id:2,name:'C2',capacity:2}],...props},slots:{default:()=>[
 h(ElTableColumn,{type:'selection',width:48}),h(ElTableColumn,{prop:'name',label:'名称',width:140},{default:({row})=>h('strong',row.name)}),h(ElTableColumn,{prop:'capacity',label:'容量',width:100}),h(ElTableColumn,{label:'操作',fixed:'right'},{default:()=>h('button','编辑')})
]}})}
it('preserves cells and controls, exposes arrows and sorts local data naturally',async()=>{
 wrapper=render();await flushPromises()
 expect(wrapper.findAll('.sort-caret.ascending').length).toBe(2)
 expect(wrapper.find('strong').text()).toBe('C10')
 const header=wrapper.findAll('th').find(th=>th.text().includes('名称'))
 await header.find('.sort-caret.ascending').trigger('click');await flushPromises()
 expect(wrapper.find('strong').text()).toBe('C2')
 expect(wrapper.text()).toContain('编辑')
 expect(typeof wrapper.vm.clearSelection).toBe('function')
})
it('persists resized widths and configurable visibility while retaining action columns',async()=>{
 wrapper=render();await flushPromises()
 wrapper.findComponent(ElTable).vm.$emit('header-dragend',260,140,{columnKey:'name'});await nextTick()
 await wrapper.find('[aria-label="自定义列"]').trigger('click');await nextTick()
 const checkbox=document.querySelector('.admin-column-list .el-checkbox')
 checkbox.click();await nextTick()
 const apply=[...document.querySelectorAll('.el-dialog button')].find(button=>button.textContent.trim()==='应用')
 apply.click();await flushPromises()
 const saved=JSON.parse(localStorage.getItem('jingyi.table.v1.table-test.test'))
 expect(saved.widths.name).toBe(260);expect(saved.hidden).toContain('name')
 expect(wrapper.findAll('th').map(th=>th.text()).join('')).not.toContain('名称')
 expect(wrapper.text()).toContain('编辑')
 wrapper.unmount();wrapper=render();await flushPromises()
 expect(wrapper.findAll('th').map(th=>th.text()).join('')).not.toContain('名称')
})
it('delegates paginated sorting, preserves props and clears registration when unmounted',async()=>{
 const reload=vi.fn();wrapper=render({remoteSource:'/admin/rooms',reload});await flushPromises()
 wrapper.findComponent(ElTable).vm.$emit('sort-change',{prop:'capacity',order:'descending'});await flushPromises()
 expect(reload).toHaveBeenCalledOnce()
 expect(remoteSortParams('/admin/rooms')).toEqual({sortBy:'capacity',sortOrder:'descending'})
 wrapper.unmount();expect(remoteSortParams('/admin/rooms')).toEqual({});wrapper=null
})
it('keeps saved remote sorting registered during initial loading and refresh',async()=>{
 localStorage.setItem('jingyi.table.v1.table-test.retained',JSON.stringify({sort:{prop:'capacity',order:'descending'}}))
 wrapper=mount({data:()=>({busy:true}),render(){return h(AsyncState,{loading:this.busy,preserveContent:true},{default:()=>h(DataTable,{tableKey:'retained',remoteSource:'/admin/rooms',data:[]},{default:()=>h(ElTableColumn,{prop:'capacity',label:'容量'})})})}},{attachTo:document.body,global:{stubs:{ElSkeleton:true,ElResult:true,ElEmpty:true,ElButton:true}}})
 await flushPromises()
 expect(remoteSortParams('/admin/rooms')).toEqual({sortBy:'capacity',sortOrder:'descending'})
 wrapper.vm.busy=false;await nextTick();wrapper.vm.busy=true;await nextTick()
 expect(remoteSortParams('/admin/rooms').sortBy).toBe('capacity')
})
