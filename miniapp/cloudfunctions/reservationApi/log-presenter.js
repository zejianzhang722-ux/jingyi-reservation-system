const labels={user_list:'查看宿生资料',data_export:'导出数据',credit_adjust:'调整信用分',checkin_patrol:'签到巡查',student_status:'调整账号状态',account_ban:'停用账号',account_unban:'清理历史限制',account_restore:'恢复账号',account_restrict:'设置历史限制'}
Object.assign(labels,{'account.create':'创建账号','account.update':'编辑账号','account.disable':'停用账号','account.archive':'删除账号（移入回收站）','account.restore':'从回收站恢复账号'})
const category=a=>/login|logout/.test(a)?'login':/delete|disable|archive|^account_ban$/.test(a)?'delete':/export/.test(a)?'export':/create|insert/.test(a)?'create':/audit|approve|reject/.test(a)?'audit':/update|adjust|status|restore|unban/.test(a)?'update':'operate'
module.exports=async function(r,store,admins){
 const action=r.action||'',kind=category(action),operator=admins.find(a=>String(a.id)===String(r.admin_id))
 let target=r.target_id?'记录 #'+r.target_id:'管理范围内资料'
 if(r.target_id&&/credit|student|account/.test(action)){const manager=String(r.target_id).startsWith('admin-'),id=String(r.target_id).replace(/^(student|admin)-/,'');const u=await store.get(manager?'admins':'users',id);if(u)target=(u.real_name||u.name||(manager?'管理员':'宿生'))+' · '+(manager?u.username:u.student_no||u.student_id||'')}
 if(r.target_id&&/checkin|reservation|audit/.test(action)){const booking=await store.get('reservations',r.target_id);if(booking){const room=await store.get('rooms',booking.room_id),u=await store.get('users',booking.user_id);target=(room?.name||booking.room_name||'功能房')+' · '+booking.date+' '+booking.start_time.slice(0,5)+'–'+booking.end_time.slice(0,5)+(u?' · '+(u.real_name||u.name||''):'')}}
 const remark=({normal:'巡查正常，预约人在场',absent:'巡查确认缺席',active:'启用账号',disabled:'停用账号'})[r.remark]||r.remark||''
 return {...r,operatorName:operator?.real_name||operator?.name||operator?.username||'系统',actionCategory:kind,actionCategoryLabel:({login:'登录',delete:'删除或停用',create:'创建',update:'更新',audit:'审核',export:'导出',operate:'业务处理'})[kind],actionLabel:labels[action]||action||'业务操作',moduleLabel:/credit|student|account/.test(action)?'宿生与信用':/checkin/.test(action)?'签到管理':/export/.test(action)?'报表':'系统管理',targetDescription:target,detail:remark,createdAt:r.created_at,sourceRecorded:!!r.source}
}
