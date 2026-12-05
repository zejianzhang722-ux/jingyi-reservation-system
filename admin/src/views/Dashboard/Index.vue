<template>
 <PageShell :title="dashboardCopy.title" eyebrow="今日概览" :description="dashboardCopy.description">
  <template #actions><el-button v-for="item in shortcuts" :key="item.name" @click="router.push(item.destination)">{{item.title}}</el-button><DisplayOptions v-model="selected" :groups="displayGroups" :defaults="defaultPanels"/><el-button type="primary" :icon="Refresh" :loading="loading" @click="loadData">刷新数据</el-button></template>
  <section v-if="visible('stage')" class="dashboard-stage" aria-label="空间展示"><div class="dashboard-stage__intro"><span class="dashboard-stage__eyebrow">JINGYI / SPACE NETWORK</span><h2>一座书院<br><em>无限可能</em></h2><p>从阅览到研讨，预约流转中的每一个空间都在被点亮。</p><div class="dashboard-stage__chips"><span>实时预约流转</span><span>空间状态可视</span></div></div><SpaceScene variant="compact" class="dashboard-space-scene"/></section>
  <div class="dashboard-toolbar"><div><span class="dashboard-kicker">数据观察</span><strong>看见每一次空间流转</strong><p>统计周期 {{analytics?.startDate||'—'}} 至 {{analytics?.endDate||'—'}} · 实时状态以当前时刻为准</p></div><el-radio-group v-model="days" @change="loadData"><el-radio-button :value="7">近7天</el-radio-button><el-radio-button :value="30">近30天</el-radio-button><el-radio-button :value="90">近90天</el-radio-button></el-radio-group></div>
  <el-alert v-if="loadError || Object.values(regionErrors).some(Boolean)" title="部分数据暂未更新，已保留上次结果" type="error" :closable="false" show-icon><el-button link @click="loadData">重试</el-button></el-alert>
  <div class="metric-grid"><MetricCard v-for="item in statCards.filter(x=>visible(x.key))" :key="item.key" :label="item.label" :value="item.value" :caption="item.caption" :icon="item.icon" :tone="item.tone"/></div>
  <el-card v-if="visible('pending')" shadow="never" class="pending-panel"><template #header><div class="panel-header"><strong>待处理事项</strong><el-tag size="small" type="warning">{{pendingItems.length}}条待办</el-tag></div></template><div v-if="pendingItems.length" class="pending-list"><button v-for="item in pendingItems" :key="item.id" class="pending-item" @click="router.push(item.destination)"><span><el-tag size="small" type="warning">{{item.tag||'待处理'}}</el-tag><span class="pending-text">{{item.text}}</span></span><time>{{item.time}}</time></button></div><el-empty v-else description="暂无待处理事项" :image-size="48"/></el-card>
  <div class="chart-grid"><ChartPanel v-for="chart in charts.filter(x=>visible(x.key))" :key="chart.key" :title="chart.title" :eyebrow="chart.eyebrow" :description="chart.description" :badge="chart.key==='spaces'||chart.key==='roomTypes'?'当前范围':`近${days}天`" :option="chart.option" :loading="loading&&!loaded" :error="loadError&&!loaded" :empty="chart.empty"/></div>
  <el-empty v-if="!selected.length" description="面板已全部隐藏，可在“自定义展示”中重新勾选"/>
 </PageShell>
</template>
<script setup>
import {ref,computed,watch,onMounted,onBeforeUnmount} from 'vue'
import {useRouter} from 'vue-router'
import {Refresh} from '@element-plus/icons-vue'
import {getDashboard} from '@/api/stats'
import PageShell from '@/components/admin/PageShell.vue'
import MetricCard from '@/components/admin/MetricCard.vue'
import DisplayOptions from '@/components/admin/DisplayOptions.vue'
import ChartPanel from '@/components/admin/ChartPanel.vue'
import SpaceScene from '@/components/space/SpaceScene.vue'
import {useUserStore} from '@/store/user'
import {ROLE_DASHBOARD_COPY,ROLE_SHORTCUTS,mergeDashboardPayload} from '@/utils/adminRolePolicy'
import {createLatestRequest} from '@/utils/latestRequest'
import {createPanelPreferences} from '@/utils/panelPreferences'
import {buildDashboardCharts} from '@/utils/dashboardCharts'
const router=useRouter(),userStore=useUserStore(),days=ref(30),loading=ref(false),loaded=ref(false),loadError=ref(false)
const role=computed(()=>userStore.userInfo?.role||'admin'),dashboardCopy=computed(()=>ROLE_DASHBOARD_COPY[role.value]||ROLE_DASHBOARD_COPY.admin),shortcuts=computed(()=>ROLE_SHORTCUTS[role.value]||ROLE_SHORTCUTS.admin)
const metricDefinitions=[{key:'today',label:'今日预约',caption:'按今日使用日期统计',icon:'Calendar',tone:'primary'},{key:'review',label:'待审核',caption:'当前角色可处理的订单',icon:'Clock',tone:'warning'},{key:'using',label:'使用中空间',caption:'当前实际使用的房间数',icon:'VideoPlay',tone:'success'},{key:'noshow',label:'今日爽约',caption:'今日使用日期的爽约订单',icon:'WarningFilled',tone:'danger'},{key:'reservations',label:'周期预约量',caption:'所选周期全部订单',icon:'Tickets',tone:'primary'},{key:'completed',label:'已完成预约',caption:'所选周期已完成订单',icon:'CircleCheck',tone:'success'},{key:'activeUsers',label:'活跃人数',caption:'所选周期去重参与人数',icon:'User',tone:'primary'},{key:'usedHours',label:'实际使用时长',caption:'已签到并结束使用的记录',icon:'Timer',tone:'warning'},{key:'checkinRate',label:'到场签到率',caption:'开始时间已到的有效订单',icon:'Checked',tone:'success'},{key:'cancelled',label:'已取消预约',caption:'所选周期取消订单',icon:'CircleClose',tone:'danger'}]
const chartDefinitions=[{key:'trend',label:'预约与使用趋势'},{key:'ranking',label:'预约占用率排行'},{key:'roomTypes',label:'空间类型分布'},{key:'status',label:'预约状态分布'},{key:'spaces',label:'空间实时状态'},{key:'checkin',label:'签到方式分布'},{key:'peak',label:'预约高峰时段'},{key:'activity',label:'每日活跃人数'}]
const displayGroups=[{label:'展示与待办',items:[{key:'stage',label:'空间展示'},{key:'pending',label:'待处理事项'}]},{label:'统计卡片',items:metricDefinitions},{label:'统计图表',items:chartDefinitions}]
const allowed=displayGroups.flatMap(g=>g.items.map(i=>i.key)),defaultPanels=['stage','pending','today','review','using','noshow','reservations','completed','activeUsers','usedHours',...chartDefinitions.map(x=>x.key)]
const preference=computed(()=>createPanelPreferences(window.localStorage,`jingyi.panels.dashboard.v1.${userStore.userInfo?.id||userStore.userInfo?.username||role.value}`,allowed,defaultPanels))
const selected=ref(preference.value.load());watch(preference,()=>{selected.value=preference.value.load()});watch(selected,value=>preference.value.save(value),{deep:true});const visible=key=>selected.value.includes(key)
const payload=ref({}),analytics=ref(null),metricValues=ref([0,0,0,0]),pendingItems=ref([])
const previous=ref({metrics:[0,0,0,0],pending:[],trend:{dates:[],reservations:[],used:[],noshow:[]},roomTypes:[],ranking:{rooms:[],rates:[]}})
const charts=computed(()=>buildDashboardCharts(payload.value,analytics.value))
const statCards=computed(()=>metricDefinitions.map((item,index)=>({...item,label:index<4?dashboardCopy.value.metrics[index]:item.label,value:index<4?metricValues.value[index]:item.key==='checkinRate'?(analytics.value?.totals?.checkinRate==null?'—':analytics.value.totals.checkinRate+'%'):item.key==='usedHours'?(analytics.value?.totals?.usedHours==null?'—':analytics.value.totals.usedHours+' 小时'):analytics.value?.totals?.[item.key]??'—'})))
const regionErrors=ref({metrics:false,pending:false,trend:false,roomTypes:false,ranking:false})
const dashboardRequest=createLatestRequest()
function loadData(){loading.value=true;loadError.value=false;return dashboardRequest.run(getDashboard({days:days.value}),res=>{const data=res.data||res||{},merged=mergeDashboardPayload(previous.value,data,role.value);for(const key of Object.keys(merged)){previous.value[key]=merged[key].value;regionErrors.value[key]=merged[key].status==='error'}metricValues.value=merged.metrics.value;pendingItems.value=merged.pending.value;payload.value={...data,trend:merged.trend.value,roomTypeStats:merged.roomTypes.value,usageRanking:merged.ranking.value};analytics.value=data.analytics||null;loaded.value=true;loading.value=false},()=>{loadError.value=true;loading.value=false})}
onMounted(loadData)
onBeforeUnmount(()=>{dashboardRequest.invalidate()})
</script>

<style scoped>
.dashboard-stage {
  display: grid;
  grid-template-columns: minmax(280px, .85fr) minmax(0, 1.75fr);
  min-height: 330px;
  margin-bottom: 18px;
  overflow: hidden;
  border-radius: 18px;
  background: linear-gradient(115deg, #092846, #082641 52%, #123e66);
  box-shadow: 0 14px 38px rgba(10, 42, 74, .16);
}
.dashboard-stage__intro {
  z-index: 1;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  justify-content: center;
  padding: 30px 14px 30px 38px;
  color: #fff;
}
.dashboard-stage__eyebrow { font-size: 11px; color: #e8b866; font-weight: 800; letter-spacing: .18em; }
.dashboard-stage__intro h2 { margin: 16px 0 10px; font-size: clamp(28px, 3vw, 42px); line-height: 1.18; letter-spacing: .04em; }
.dashboard-stage__intro h2 em { color: #f1c477; font-style: normal; }
.dashboard-stage__intro p { max-width: 270px; margin: 0; color: rgba(227,244,255,.76); font-size: 13px; line-height: 1.85; }
.dashboard-stage__chips { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 24px; }
.dashboard-stage__chips span { padding: 6px 10px; border: 1px solid rgba(117,207,246,.32); border-radius: 999px; color: #caedff; background: rgba(50,145,194,.12); font-size: 11px; }
.dashboard-space-scene {
  border: 0;
  border-radius: 0;
  box-shadow: none;
  background: transparent;
}
@media (max-width: 800px) {
  .dashboard-stage { grid-template-columns: 1fr; }
  .dashboard-stage__intro { padding: 24px 26px 0; }
  .dashboard-stage__intro h2 { margin: 8px 0; }
  .dashboard-stage__intro h2 br { display: none; }
  .dashboard-stage__intro p, .dashboard-stage__chips { display: none; }
}

.stat-cards,
.content-row {
  margin-bottom: 16px;
}

.panel-card {
  border-radius: 10px;
}

.panel-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  font-weight: 700;
}

.chart-container {
  height: 360px;
}

.pending-list {
  max-height: 320px;
  overflow-y: auto;
}

.pending-item {
  width: 100%;
  background: transparent;
  cursor: pointer;
  text-align: left;
  display: flex;
  justify-content: space-between;
  gap: 16px;
  padding: 12px 0;
  border: 0;
  border-bottom: 1px solid var(--jy-border-light, #F0F0F5);
}

.pending-item:last-child {
  border-bottom: none;
}

.pending-text {
  margin-left: 8px;
  font-size: 14px;
  color: var(--jy-text-primary, #1A1A2E);
}

.pending-time {
  flex-shrink: 0;
  font-size: 12px;
  color: var(--jy-text-secondary, #8C8C9A);
}
.dashboard-toolbar{display:flex;align-items:center;justify-content:space-between;gap:20px;margin:20px 0}.dashboard-toolbar strong{display:block;font-size:22px;margin:5px 0}.dashboard-toolbar p{font-size:12px;color:#738598;margin:8px 0}.dashboard-kicker{font-size:11px;letter-spacing:.12em;color:#a17b40}.metric-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:16px;margin-bottom:20px}.chart-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:20px}.pending-panel{margin-bottom:20px;border-radius:20px}.pending-list{display:grid;grid-template-columns:1fr 1fr;gap:0 20px;max-height:260px;overflow:auto}.pending-item time{font-size:12px;color:#738598;flex-shrink:0}.pending-item{align-items:center}.panel-header{display:flex;justify-content:space-between}@media(max-width:1000px){.metric-grid{grid-template-columns:repeat(2,minmax(0,1fr))}.dashboard-toolbar{align-items:flex-start;flex-direction:column}}@media(max-width:650px){.chart-grid,.pending-list{grid-template-columns:1fr}.metric-grid{gap:10px}}
</style>


