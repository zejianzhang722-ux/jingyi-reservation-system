<template>
  <div v-loading="loading" class="room-detail-body">
    <el-alert v-if="error" :title="error" type="error" :closable="false" show-icon />
    <el-button v-if="error" @click="loadRoom">重新加载</el-button>
    <el-tabs v-if="room" v-model="tab" @tab-change="onTabChange">
      <el-tab-pane label="基础资料" name="base">
        <el-descriptions :column="2" border>
          <el-descriptions-item label="名称">{{room.name}}</el-descriptions-item>
          <el-descriptions-item label="位置">{{room.location}}</el-descriptions-item>
          <el-descriptions-item label="容量">{{room.capacity}} 人</el-descriptions-item>
          <el-descriptions-item label="开放时间">{{room.open_start_time}}—{{room.open_end_time}}</el-descriptions-item>
          <el-descriptions-item label="说明" :span="2">{{room.description || '暂无说明'}}</el-descriptions-item>
        </el-descriptions>
        <el-button class="detail-action" @click="$emit('edit',room)">编辑基础资料</el-button>
      </el-tab-pane>
      <el-tab-pane label="座位与电源" name="seats"><SeatManage v-if="tab==='seats'" :room-id="roomId" embedded /></el-tab-pane>
      <el-tab-pane label="开放规则" name="rules"><RulesConfig v-if="tab==='rules'" :room-id="roomId" embedded /></el-tab-pane>
      <el-tab-pane label="定时状态" name="schedule">
        <p>长期状态：{{statusLabel(room.baseStatus || room.status)}}</p>
        <el-empty v-if="!room.statusSchedules?.length" description="暂无未结束的定时安排" />
        <div v-for="(schedule,index) in room.statusSchedules" :key="index" class="schedule-row">
          <el-tag :type="schedule.status==='maintenance'?'danger':'warning'">{{statusLabel(schedule.status)}}</el-tag>
          <span>{{schedule.startAt}} 至 {{schedule.endAt}}（北京时间）</span>
          <span v-if="schedule.repeat==='weekly'">每周 {{(schedule.weekdays || []).map(day=>['日','一','二','三','四','五','六'][day]).join('、')}}</span>
        </div>
        <el-button class="detail-action" @click="$emit('status',room)">新增、编辑或取消安排</el-button>
      </el-tab-pane>
      <el-tab-pane label="预约安排" name="bookings">
        <el-date-picker v-model="date" type="date" value-format="YYYY-MM-DD" :clearable="false" aria-label="预约安排日期" @change="loadTimeline" />
        <p>按所选日期展示实际预约与维护安排，时间均为北京时间。</p>
        <p v-if="timelineError" role="alert">{{timelineError}} <el-button @click="loadTimeline">重试</el-button></p>
        <div v-loading="timelineLoading" class="schedule-grid">
          <div v-for="slot in timeline.slots" :key="slot.time" :class="['time-slot',slot.status]">
            <strong>{{slot.timeRange}}</strong><span>{{slot.label}}</span><small v-if="slot.totalCount">剩余 {{slot.availableCount}} / {{slot.totalCount}} 座</small>
            <small v-if="slot.userName">{{slot.userName}}</small>
          </div>
        </div>
        <el-empty v-if="!timelineLoading&&!timelineError&&!timeline.slots.length" description="该日期暂无可用时间段" />
      </el-tab-pane>
    </el-tabs>
  </div>
</template>
<script setup>
import {ref,watch,onBeforeUnmount} from 'vue'
import {getDetail,getTimeline} from '@/api/room'
import {buildTimelineView} from '@/utils/roomTimeline'
import SeatManage from './SeatManage.vue'
import RulesConfig from './RulesConfig.vue'
const props=defineProps({roomId:{type:[Number,String],required:true},initialTab:{type:String,default:'base'}})
defineEmits(['edit','status'])
const room=ref(null),tab=ref(props.initialTab),loading=ref(false),error=ref(''),timeline=ref(buildTimelineView([])),timelineLoading=ref(false),timelineError=ref('')
const date=ref(new Date(Date.now()+8*3600000).toISOString().slice(0,10))
let roomVersion=0,timelineVersion=0,alive=true
function statusLabel(status){return {open:'开放',closed:'关闭',maintenance:'维护中',counselor_only:'联系辅导员预约'}[status]||'状态待确认'}
async function loadRoom(){
 const version=++roomVersion;loading.value=true;error.value=''
 try{const res=await getDetail(props.roomId);if(alive&&version===roomVersion)room.value=res.data}
 catch(e){if(alive&&version===roomVersion)error.value=e.response?.status===403?'没有权限查看该功能房':e.response?.status===404?'功能房已移除或不在管理范围内':'功能房暂时无法加载，请重试'}
 finally{if(alive&&version===roomVersion)loading.value=false}
}
async function loadTimeline(){
 if(!date.value)return
 const version=++timelineVersion;timelineLoading.value=true;timelineError.value='';timeline.value=buildTimelineView([])
 try{const res=await getTimeline(props.roomId,{date:date.value});if(alive&&version===timelineVersion)timeline.value=buildTimelineView(res.data)}
 catch{if(alive&&version===timelineVersion)timelineError.value='预约安排加载失败，请重新加载'}
 finally{if(alive&&version===timelineVersion)timelineLoading.value=false}
}
function onTabChange(value){if(value==='bookings')loadTimeline();if(value==='schedule'||value==='base')loadRoom()}
watch(()=>props.roomId,()=>{room.value=null;timelineVersion++;loadRoom();if(tab.value==='bookings')loadTimeline()},{immediate:true})
onBeforeUnmount(()=>{alive=false;roomVersion++;timelineVersion++})
</script>
<style scoped>
.room-detail-body{max-height:70vh;overflow:auto;padding-right:6px}
.detail-action{margin-top:16px}.schedule-row{display:flex;gap:12px;flex-wrap:wrap;margin:14px 0}.schedule-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(145px,1fr));gap:10px}.time-slot{display:flex;flex-direction:column;gap:8px;background:#eff7ef;border:1px solid #c5dbc5;padding:14px;border-radius:12px}.time-slot.reserved{background:#fff5e4;border-color:#edcb8e}.time-slot.using{background:#edf4ff;border-color:#a2c2e8}.time-slot.maintenance{background:#fff0f0;border-color:#e9b2b2}
</style>
