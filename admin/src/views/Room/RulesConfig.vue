<template>
<div class="page-container"><el-card v-if="!embedded" shadow="never"><el-select v-model="selectedId" placeholder="请选择功能房" filterable @change="loadRules"><el-option v-for="r in rooms" :key="r.id" :value="r.id" :label="r.name" /></el-select></el-card>
<el-card v-if="selectedId" shadow="never"><el-alert v-if="loadError" :title="loadError" type="error" :closable="false"/><el-button v-if="loadError" @click="loadRules">重新加载规则</el-button><p v-if="rulesLoading">正在加载房间规则…</p><el-form :disabled="rulesLoading || !!loadError || saveLoading" label-width="170px" style="max-width:700px">
<RoomRulesFields :form="form" :values="values" v-model:inherit="inherit" :defaults="defaults" :study="study"/><el-alert title="信用分允许的预约范围与房间规则同时生效，以较严格的范围为准。定时维护请在调整状态中设置。" type="info" :closable="false" /><el-form-item><el-button type="primary" :loading="saveLoading" :disabled="rulesLoading || !!loadError || String(loadedId) !== String(selectedId)" @click="handleSave">保存配置</el-button></el-form-item></el-form></el-card><el-empty v-else description="请先选择功能房" /></div>
</template>
<script setup>
import { ref, reactive, onMounted } from 'vue'
import RoomRulesFields from './RoomRulesFields.vue'
import { useRoute } from 'vue-router'
import { getList, getDetail, updateRules } from '@/api/room'
import { ElMessage } from 'element-plus'
const props=defineProps({roomId:[String,Number],embedded:Boolean})
const route=useRoute(), rooms=ref([]), selectedId=ref(props.roomId||''), saveLoading=ref(false), study=ref(false), inherit=ref(true), defaults=ref({})
const rulesLoading=ref(false), loadError=ref(''), loadedId=ref(null)
let loadVersion=0
const fields=[{key:'advanceDays',label:'提前预约天数'},{key:'checkinBeforeMinutes',label:'签到提前分钟数'},{key:'checkinAfterMinutes',label:'签到延后分钟数'},{key:'invitationMinutes',label:'组团确认分钟数'}]
const values=reactive({advanceDays:3,checkinBeforeMinutes:15,checkinAfterMinutes:15,invitationMinutes:30,openWeekdays:[0,1,2,3,4,5,6],checkinMethods:['qrcode','photo']})
const form=reactive({open_start_time:'08:00',open_end_time:'22:00',max_duration:180,require_approval:true,require_counselor:false,booking_mode:'both'})

async function loadRules(){const roomId=selectedId.value, version=++loadVersion;rulesLoading.value=true;loadError.value='';loadedId.value=null;try{const {data}=await getDetail(roomId);if(version!==loadVersion||String(roomId)!==String(selectedId.value))return;study.value=data.type==='study_room';const rules=data.effectiveRules||{};Object.assign(form,{open_start_time:(data.open_start_time||'08:00').slice(0,5),open_end_time:(data.open_end_time||'22:00').slice(0,5),max_duration:Number(data.max_duration)||180,require_approval:rules.requireApproval??!!(data.require_approval??data.need_audit),require_counselor:rules.requireCounselor??!!(data.require_counselor??data.need_counselor_audit),booking_mode:rules.bookingMode||'both'});defaults.value={...(data.defaultRules||rules),openWeekdays:[...((data.defaultRules||rules).openWeekdays??[0,1,2,3,4,5,6])],checkinMethods:[...((data.defaultRules||rules).checkinMethods??['qrcode','photo'])]};Object.assign(values,rules,{openWeekdays:[...(rules.openWeekdays??[0,1,2,3,4,5,6])],checkinMethods:[...(rules.checkinMethods??defaults.value.checkinMethods)]});inherit.value=!Object.keys(data.rule_overrides||{}).length;loadedId.value=roomId}catch{if(version===loadVersion&&String(roomId)===String(selectedId.value))loadError.value='房间规则加载失败，请重试后保存'}finally{if(version===loadVersion)rulesLoading.value=false}}
async function handleSave(){ if(saveLoading.value)return;if(rulesLoading.value||loadError.value||String(loadedId.value)!==String(selectedId.value))return ElMessage.warning('请先成功加载当前房间规则');if(!form.open_start_time||!form.open_end_time||form.open_start_time>=form.open_end_time)return ElMessage.warning('结束时间应晚于开始时间');if(!inherit.value&&(!values.checkinMethods.length||values.checkinMethods.some(method=>!['qrcode','photo'].includes(method))))return ElMessage.warning('请至少选择一种有效的签到方式');const roomId=selectedId.value, version=loadVersion, payload={...form,rule_overrides:inherit.value?{}:{...Object.fromEntries(fields.map(field=>[field.key,values[field.key]])),openWeekdays:[...values.openWeekdays],checkinMethods:[...values.checkinMethods]}};saveLoading.value=true;try{await updateRules(roomId,payload);if(String(selectedId.value)===String(roomId)&&loadVersion===version)await loadRules();ElMessage.success('保存成功')}finally{saveLoading.value=false}}
onMounted(async()=>{if(selectedId.value)return loadRules();rooms.value=(await getList({pageSize:100})).data?.list||[];const room=rooms.value.find(r=>String(r.id)===String(route.query.roomId));if(room){selectedId.value=room.id;await loadRules()}})
</script>
<style scoped>.page-container{display:flex;flex-direction:column;gap:16px}.el-alert{margin-bottom:24px}</style>
