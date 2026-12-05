<template>
<el-dialog append-to-body :model-value="modelValue" title="新增功能房" width="800px" :close-on-click-modal="false" :close-on-press-escape="!saving" :show-close="!saving" :before-close="close">
<el-steps :active="step" finish-status="success" align-center class="wizard-progress"><el-step title="基础信息"/><el-step title="座位管理（可跳过）"/><el-step title="开放规则"/></el-steps>
<fieldset :disabled="saving" class="wizard-fields">
      <el-form :disabled="saving" v-show="step === 0" ref="formRef" :model="form" :rules="rules" label-width="100px">
        <el-form-item label="名称" prop="name">
          <el-input v-model="form.name" placeholder="请输入功能房名称" />
        </el-form-item>
        <el-form-item label="类型" prop="type">
          <el-select v-model="form.type" placeholder="请选择类型" style="width: 100%">
            <el-option v-for="item in roomTypeOptions" :key="item.value" :label="item.label" :value="item.value" />
          </el-select>
        </el-form-item>
        <el-form-item label="楼栋" prop="buildingId">
          <el-select v-model="form.buildingId" placeholder="请选择楼栋" style="width: 100%">
            <el-option v-for="b in buildingOptions" :key="b.id" :label="b.name" :value="b.id" />
          </el-select>
        </el-form-item>
        <el-row :gutter="12">
          <el-col :span="12">
            <el-form-item label="楼层" prop="floor">
              <el-input-number v-model="form.floor" :min="1" :max="30" style="width: 100%" />
            </el-form-item>
          </el-col>
          <el-col :span="12">
            <el-form-item label="容量" prop="capacity">
              <el-input-number v-model="form.capacity" :min="1" :max="500" style="width: 100%" />
            </el-form-item>
          </el-col>
        </el-row>

        <el-form-item label="状态" prop="status">
          <el-select v-model="form.status" style="width: 100%">
            <el-option label="开放" value="open" />
            <el-option label="关闭" value="closed" />
            <el-option label="维护中" value="maintenance" />
            <el-option label="联系辅导员预约" value="counselor_only" />
          </el-select>
        </el-form-item>
        <el-form-item label="描述">
          <el-input v-model="form.description" type="textarea" :rows="3" placeholder="请输入描述" />
        </el-form-item>
        <el-form-item label="设施设备">
          <el-checkbox-group v-model="form.facilities">
            <el-checkbox label="projector" value="projector">投影仪</el-checkbox>
            <el-checkbox label="whiteboard" value="whiteboard">白板</el-checkbox>
            <el-checkbox label="aircon" value="aircon">空调</el-checkbox>
            <el-checkbox label="wifi" value="wifi">WiFi</el-checkbox>
            <el-checkbox label="power" value="power">电源插座</el-checkbox>
          </el-checkbox-group>
        </el-form-item>
      </el-form>

<section v-show="step === 1">
<el-alert title="座位可以暂时不添加，创建后也能补充。座位总数不能超过房间容量。" :closable="false" type="info"/>
<div class="seat-batch"><el-input-number v-model="batchCount" :min="1" :max="form.capacity"/><el-button @click="addSeats" :disabled="saving || seats.length >= form.capacity">批量添加座位</el-button><el-button :disabled="saving || !seats.length" @click="seats=[]">清空座位</el-button><span>已添加 {{seats.length}} / {{form.capacity}}</span></div>
<admin-data-table table-key="room.roomcreatewizard.0" :data="seats" max-height="330"><el-table-column prop="seatNumber" label="座位编号"><template #default="{row}"><el-input-number :disabled="saving" v-model="row.seatNumber" :min="1" :max="99999"/></template></el-table-column><el-table-column prop="rowNum" label="排"><template #default="{row}"><el-input-number :disabled="saving" v-model="row.rowNum" :min="1" :max="500"/></template></el-table-column><el-table-column prop="colNum" label="列"><template #default="{row}"><el-input-number :disabled="saving" v-model="row.colNum" :min="1" :max="500"/></template></el-table-column><el-table-column prop="hasPower" label="电源" width="80"><template #default="{row}"><el-switch :disabled="saving" v-model="row.hasPower"/></template></el-table-column><el-table-column width="70"><template #default="{ row }"><el-button :disabled="saving" link type="danger" @click="seats.splice(seats.indexOf(row),1)">移除</el-button></template></el-table-column></admin-data-table><el-empty v-if="!seats.length" description="暂无座位，可以直接下一步"/>
</section>
<el-form :disabled="saving" v-show="step === 2" label-width="170px"><el-alert v-if="defaultsError" :title="defaultsError" type="error" :closable="false"/><el-button v-if="defaultsError" @click="loadDefaults">重新加载规则</el-button><p v-if="defaultsLoading">正在加载统一规则…</p><RoomRulesFields v-if="defaultsLoaded" :form="roomRules" :values="values" v-model:inherit="inherit" :defaults="defaults" :study="form.type==='study_room'"/></el-form>
</fieldset>
<template #footer><el-button :disabled="saving" @click="close">取消</el-button><el-button v-if="step > 0" :disabled="saving" @click="step--">上一步</el-button><el-button v-if="step < 2" type="primary" :disabled="saving" @click="next">{{step===1&&!seats.length?'跳过座位，下一步':'下一步'}}</el-button><el-button v-else type="primary" :loading="saving" :disabled="saving || !defaultsLoaded" @click="submit">创建功能房</el-button></template>
</el-dialog>
</template>
<script setup>
import {ref,reactive,watch} from 'vue'
import {ElMessage,ElMessageBox} from 'element-plus'
import {create,getCreateDefaults} from '@/api/room'
import RoomRulesFields from './RoomRulesFields.vue'
const props=defineProps({modelValue:Boolean,roomTypeOptions:Array,buildingOptions:Array}),emit=defineEmits(['update:modelValue','created'])
const step=ref(0),saving=ref(false),formRef=ref(),seats=ref([]),batchCount=ref(6),inherit=ref(true)
const defaults=reactive({advanceDays:null,checkinBeforeMinutes:null,checkinAfterMinutes:null,invitationMinutes:null,openWeekdays:[0,1,2,3,4,5,6],checkinMethods:['qrcode','photo']})
const defaultsLoaded=ref(false),defaultsLoading=ref(false),defaultsError=ref('')
let defaultsVersion=0
const overrideKeys=['advanceDays','checkinBeforeMinutes','checkinAfterMinutes','invitationMinutes']
async function loadDefaults(){const version=++defaultsVersion;defaultsLoaded.value=false;defaultsLoading.value=true;defaultsError.value='';try{const {data}=await getCreateDefaults();if(version!==defaultsVersion)return;let r=data?.reservation||{};if(typeof r==='string')r=JSON.parse(r);Object.assign(defaults,{advanceDays:Number(r.advanceDays??3),checkinBeforeMinutes:Number(r.checkinBeforeMinutes??15),checkinAfterMinutes:Number(r.checkinAfterMinutes??15),invitationMinutes:Number(r.invitationMinutes??30),openWeekdays:[...(r.openWeekdays??[0,1,2,3,4,5,6])],checkinMethods:[...(r.checkinMethods??['qrcode','photo'])]});if(inherit.value)Object.assign(values,{...defaults,openWeekdays:[...defaults.openWeekdays],checkinMethods:[...defaults.checkinMethods]});defaultsLoaded.value=true}catch{if(version===defaultsVersion)defaultsError.value='统一规则加载失败，请重试后创建'}finally{if(version===defaultsVersion)defaultsLoading.value=false}}
const values=reactive({...defaults,openWeekdays:[...defaults.openWeekdays],checkinMethods:[...defaults.checkinMethods]})
const roomRules=reactive({open_start_time:'08:00',open_end_time:'22:00',max_duration:180,booking_mode:'personal',require_approval:false,require_counselor:false})
const form=reactive({name:'',type:'',buildingId:'',floor:1,capacity:10,status:'open',description:'',facilities:[]})
const rules={name:[{required:true,message:'请输入名称',trigger:'blur'}],type:[{required:true,message:'请选择类型',trigger:'change'}],buildingId:[{required:true,message:'请选择楼栋',trigger:'change'}],capacity:[{required:true,message:'请输入容量'}]}
watch(()=>form.type,type=>{roomRules.booking_mode=type==='study_room'?'personal':['seminar_room','shared_space','dance_room','multi_purpose_hall'].includes(type)?'group':'both';roomRules.require_approval=type!=='study_room'})
watch(()=>props.modelValue,open=>{if(open){step.value=0;seats.value=[];inherit.value=true;Object.assign(form,{name:'',type:'',buildingId:'',floor:1,capacity:10,status:'open',description:'',facilities:[]});Object.assign(roomRules,{open_start_time:'08:00',open_end_time:'22:00',max_duration:180,booking_mode:'personal',require_approval:false,require_counselor:false});Object.assign(values,{...defaults,openWeekdays:[...defaults.openWeekdays],checkinMethods:[...defaults.checkinMethods]});formRef.value?.clearValidate();loadDefaults()}})
function addSeats(){const count=Math.min(Number(batchCount.value)||1,form.capacity-seats.value.length);let number=Math.max(0,...seats.value.map(s=>Number(s.seatNumber)||0));for(let i=0;i<count;i++){number++;seats.value.push({seatNumber:number,rowNum:Math.ceil(number/6),colNum:(number-1)%6+1,hasPower:true})}}
function seatError(){if(seats.value.length>form.capacity)return '座位数量不能超过房间容量';const numbers=new Set(),positions=new Set();for(const s of seats.value){if(![s.seatNumber,s.rowNum,s.colNum].every(n=>Number.isInteger(n)&&n>0))return '座位编号、排和列须填写正整数';if(numbers.has(s.seatNumber))return '座位编号不能重复';const p=s.rowNum+','+s.colNum;if(positions.has(p))return '座位排和列不能重复';numbers.add(s.seatNumber);positions.add(p)}return ''}
async function next(){if(step.value===0&&!await formRef.value.validate().catch(()=>false))return;if(step.value===1){const error=seatError();if(error)return ElMessage.warning(error)}step.value++}
async function close(done){if(saving.value)return;try{await ElMessageBox.confirm('关闭后将丢弃尚未创建的内容。','放弃新增功能房？',{type:'warning'});emit('update:modelValue',false);if(typeof done==='function')done()}catch{}}
let submitting=false
async function submit(){if(saving.value||submitting)return;if(!defaultsLoaded.value)return ElMessage.warning('请先加载统一规则');submitting=true;try{if(!await formRef.value.validate().catch(()=>false)){step.value=0;return}const error=seatError();if(error){step.value=1;return ElMessage.warning(error)}if(!roomRules.open_start_time||!roomRules.open_end_time||roomRules.open_start_time>=roomRules.open_end_time)return ElMessage.warning('结束时间应晚于开始时间');if(!inherit.value&&(!values.checkinMethods.length||values.checkinMethods.some(method=>!['qrcode','photo'].includes(method))))return ElMessage.warning('请至少选择一种有效的签到方式');saving.value=true;try{await create({...form,...roomRules,openStartTime:roomRules.open_start_time,openEndTime:roomRules.open_end_time,initialSeats:seats.value.map(s=>({seatNumber:String(s.seatNumber),rowNum:Number(s.rowNum),colNum:Number(s.colNum),hasPower:!!s.hasPower})),rule_overrides:inherit.value?{}:{...Object.fromEntries(overrideKeys.map(key=>[key,values[key]])),openWeekdays:[...values.openWeekdays],checkinMethods:[...values.checkinMethods]}});ElMessage.success('功能房已创建');emit('update:modelValue',false);emit('created')}finally{saving.value=false}}finally{submitting=false}}
</script>
<style scoped>.wizard-progress{margin-bottom:28px}.wizard-fields{border:0;padding:0;margin:0;min-width:0}.seat-batch{display:flex;align-items:center;gap:12px;flex-wrap:wrap;margin:20px 0}.time-range-divider{margin:0 8px}</style>
