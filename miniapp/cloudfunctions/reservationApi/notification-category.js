function category(type){
 type=String(type||'')
 if(['dance_group_reserved','dance_group_released'].includes(type))return 'reminder'
 if(type.includes('noshow'))return 'noshow_warning'
 if(type.startsWith('credit'))return 'credit'
 if(type.startsWith('poster'))return 'poster'
 if(type.startsWith('group'))return 'group'
 if(type.startsWith('feedback'))return 'feedback'
 if(type.includes('waitlist'))return 'waitlist'
 if(type.includes('violation'))return 'violation'
 if(type.includes('reminder')||type==='reservation_ending')return 'reminder'
 if(type.startsWith('reservation')||type.startsWith('audit'))return 'audit'
 if(type.startsWith('system')||type.includes('announcement'))return 'system'
 return 'other'
}
module.exports=category
