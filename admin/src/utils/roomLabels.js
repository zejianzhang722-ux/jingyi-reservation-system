const labels = {
 study_room:'自习室', study:'自习室', seminar_room:'共享空间',seminar:'共享空间',shared_space:'共享空间',discussion:'共享空间',
 media_room:'影音室',media:'影音室',competition_room:'备赛间',competition:'备赛间',roadshow_space:'路演空间',roadshow:'路演空间',
 dance_room:'舞蹈室',dance:'舞蹈室',reading_room:'阅览室',multi_purpose_hall:'多功能厅',multi_purpose:'多功能厅',
 study_center:'学业辅导空间',career_center:'就业创业空间',job_studio:'求职工作室',innovation_workshop:'创新工作坊',innovation:'创新工作坊',
 party_room:'活动室',national_defense_studio:'主题活动室',mentor_room:'导师交流室',psychology_room:'心理咨询室',tutor:'交流空间',data_room:'资料室',activity_room:'活动室'
}
export function roomTypeLabel(value) {
 const key=String(value||'').trim()
 return labels[key] || (/^[\u3400-\u9fff\s·（）()0-9]+$/.test(key)?key:'其他空间')
}
export function localizeRoomTypes(rows=[]) {
 const groups=new Map()
 for(const row of rows){const name=roomTypeLabel(row.name),value=Number(row.value);if(!Number.isFinite(value)||value<0)continue;groups.set(name,(groups.get(name)||0)+value)}
 return [...groups].map(([name,value])=>({name,value}))
}
