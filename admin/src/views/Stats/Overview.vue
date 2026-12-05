<template>
  <PageShell
    title="数据概览"
    eyebrow="数据统计"
    description="按时间范围和功能房查看预约趋势、预约日覆盖率、高峰时段、爽约率和用户活跃度。"
  >
    <template #actions>
      <DisplayOptions v-model="selected" :groups="displayGroups" :defaults="defaultPanels"/>
      <el-button type="primary" @click="loadAllData">刷新统计</el-button>
    </template>

    <FilterBar @search="loadAllData" @reset="resetFilters">
      <el-date-picker v-model="filters.dateRange" type="daterange" range-separator="至" start-placeholder="开始" end-placeholder="结束" value-format="YYYY-MM-DD" style="width: 280px" />
      <el-select v-model="filters.roomId" placeholder="功能房" clearable filterable style="width: 220px">
        <el-option v-for="r in roomOptions" :key="r.id" :label="r.name" :value="r.id" />
      </el-select>
    </FilterBar>

    <el-row :gutter="16" class="summary-row">
      <el-col v-if="visible('metricBookings')" :xs="12" :lg="6"><MetricCard label="预约量" :value="summary.reservationCount ?? '不可用'" caption="当前范围" icon="Tickets" tone="primary" /></el-col>
      <el-col v-if="visible('metricUsage')" :xs="12" :lg="6"><MetricCard label="平均预约日覆盖率" :value="summary.averageUsageRate === null ? '不可用' : `${summary.averageUsageRate}%`" caption="当前范围" icon="DataAnalysis" tone="success" /></el-col>
      <el-col v-if="visible('metricPeak')" :xs="12" :lg="6"><MetricCard label="最繁忙时段" :value="summary.busiestHour" caption="预约峰值" icon="Clock" tone="warning" /></el-col>
      <el-col v-if="visible('metricNoshow')" :xs="12" :lg="6"><MetricCard label="爽约率" :value="summary.noshowRate === null ? '不可用' : `${summary.noshowRate}%`" caption="当前范围整体" icon="Warning" tone="danger" /></el-col>
    </el-row>

    <el-row :gutter="16" class="chart-row">
      <el-col v-if="visible('trend')" :xs="24" :lg="12">
        <el-card shadow="never">
          <template #header><span class="card-title">预约趋势</span></template>
          <AsyncState :loading="chartStates.trend.status === 'loading'" :error="chartStates.trend.status === 'error'" :empty="chartStates.trend.status === 'empty'" :error-message="chartStates.trend.errorMessage" @retry="loadAllData"><div ref="trendChartRef" class="chart-container"></div></AsyncState>
        </el-card>
      </el-col>
      <el-col v-if="visible('usage')" :xs="24" :lg="12">
        <el-card shadow="never">
          <template #header><span class="card-title">预约日覆盖率</span></template>
          <AsyncState :loading="chartStates.usage.status === 'loading'" :error="chartStates.usage.status === 'error'" :empty="chartStates.usage.status === 'empty'" :error-message="chartStates.usage.errorMessage" @retry="loadAllData"><div ref="usageChartRef" class="chart-container"></div></AsyncState>
        </el-card>
      </el-col>
    </el-row>

    <el-row :gutter="16" class="chart-row">
      <el-col v-if="visible('peak')" :xs="24" :lg="12">
        <el-card shadow="never">
          <template #header><span class="card-title">高峰时段分析</span></template>
          <AsyncState :loading="chartStates.peak.status === 'loading'" :error="chartStates.peak.status === 'error'" :empty="chartStates.peak.status === 'empty'" :error-message="chartStates.peak.errorMessage" @retry="loadAllData"><div ref="peakChartRef" class="chart-container"></div></AsyncState>
        </el-card>
      </el-col>
      <el-col v-if="visible('noshow')" :xs="24" :lg="12">
        <el-card shadow="never">
          <template #header><span class="card-title">爽约率统计</span></template>
          <AsyncState :loading="chartStates.noshow.status === 'loading'" :error="chartStates.noshow.status === 'error'" :empty="chartStates.noshow.status === 'empty'" :error-message="chartStates.noshow.errorMessage" @retry="loadAllData"><div ref="noshowChartRef" class="chart-container"></div></AsyncState>
        </el-card>
      </el-col>
    </el-row>

    <el-empty v-if="!selected.length" description="可在自定义展示中勾选统计内容"/>
    <el-card v-if="visible('users')" shadow="never">
      <template #header><span class="card-title">用户活跃度</span></template>
      <p class="stats-scope-note">活跃用户按所选功能房统计；新增用户按管理范围统计，不随功能房筛选变化。</p>
      <AsyncState :loading="chartStates.users.status === 'loading'" :error="chartStates.users.status === 'error'" :empty="chartStates.users.status === 'empty'" :error-message="chartStates.users.errorMessage" @retry="loadAllData"><div ref="userChartRef" class="chart-container tall"></div></AsyncState>
    </el-card>
  </PageShell>
</template>

<script setup>
import { ref, reactive, watch, nextTick, onMounted, onBeforeUnmount } from 'vue'
import DisplayOptions from '@/components/admin/DisplayOptions.vue'
import {createPanelPreferences} from '@/utils/panelPreferences'
import {useUserStore} from '@/store/user'
import * as echarts from '@/utils/chartEngine'
import { getReservations, getUsageRate, getPeakHours, getNoshow, getUsers } from '@/api/stats'
import { getList as getRoomList } from '@/api/room'
import PageShell from '@/components/admin/PageShell.vue'
import FilterBar from '@/components/admin/FilterBar.vue'
import MetricCard from '@/components/admin/MetricCard.vue'
import AsyncState from '@/components/admin/AsyncState.vue'
import { createAsyncState, beginLoad, finishLoad, failLoad } from '@/utils/asyncState'
import { createLatestRequest } from '@/utils/latestRequest'
import { createChartRenderScheduler } from '@/utils/chartRenderScheduler'
import {
  formatReservationTrend,
  formatUsageRate,
  formatPeakHours,
  formatNoshowRate,
  formatUserActivity,
  getRangeDays,
  getRecentDateRange,
  deriveStatsSummary
} from '@/utils/statsFormatters'

const userStore=useUserStore()
const displayGroups=[{label:'统计卡片',items:[{key:'metricBookings',label:'预约量'},{key:'metricUsage',label:'预约日覆盖率'},{key:'metricPeak',label:'最繁忙时段'},{key:'metricNoshow',label:'爽约率'}]},{label:'统计图表',items:[{key:'trend',label:'预约趋势'},{key:'usage',label:'预约日覆盖率'},{key:'peak',label:'高峰时段'},{key:'noshow',label:'爽约率'},{key:'users',label:'用户活跃度'}]}]
const defaultPanels=displayGroups.flatMap(g=>g.items.map(i=>i.key))
const preference=createPanelPreferences(window.localStorage,'jingyi.panels.statistics.v1.'+(userStore.userInfo?.id||userStore.userInfo?.username||'admin'),defaultPanels,defaultPanels)
const selected=ref(preference.load()),visible=key=>selected.value.includes(key)
watch(selected,async value=>{preference.save(value);chartRenderScheduler.cancelAll();disposeCharts();await nextTick();const charts=[['trend',renderTrendChart,trendChartRef],['usage',renderUsageChart,usageChartRef],['peak',renderPeakChart,peakChartRef],['noshow',renderNoshowChart,noshowChartRef],['users',renderUserChart,userChartRef]];for(const [key,render,element] of charts)if(mounted&&visible(key)&&chartStates[key].status==='success'&&element.value)render(chartStates[key].value)},{deep:true})
const trendChartRef = ref(null)
const usageChartRef = ref(null)
const peakChartRef = ref(null)
const noshowChartRef = ref(null)
const userChartRef = ref(null)

let trendChart = null
let usageChart = null
let peakChart = null
let noshowChart = null
let userChart = null

const roomOptions = ref([])
const filters = reactive({ dateRange: getRecentDateRange(), roomId: '' })
const chartStates = reactive({
  trend: createAsyncState(null), usage: createAsyncState(null), peak: createAsyncState(null),
  noshow: createAsyncState(null), users: createAsyncState(null)
})
const summary = reactive({ reservationCount: null, averageUsageRate: null, busiestHour: '暂无', noshowRate: null })
const statsRequest = createLatestRequest()
const chartRenderScheduler = createChartRenderScheduler()
let mounted = false

async function loadRooms() {
  try {
    const res = await getRoomList({ pageSize: 100 })
    roomOptions.value = res.data?.list || []
  } catch (e) {
    roomOptions.value = []
  }
}

function resetFilters() {
  filters.dateRange = getRecentDateRange()
  filters.roomId = ''
  loadAllData()
}

async function loadAllData() {
  const params = {
    startDate: filters.dateRange?.[0] || '',
    endDate: filters.dateRange?.[1] || '',
    roomId: filters.roomId
  }

  chartRenderScheduler.cancelAll()
  disposeCharts()
  Object.values(chartStates).forEach(beginLoad)
  const request = Promise.allSettled([
    getReservations(params), getUsageRate(params), getPeakHours(params), getNoshow(params), getUsers(params)
  ])
  await statsRequest.run(request, results => applyResults(results, params))
}

function applyResults(results, params) {
  const currentData = {}
  const definitions = [
    ['trend', results[0], formatReservationTrend, data => !data.dates.length, renderTrendChart, trendChartRef],
    ['usage', results[1], raw => formatUsageRate(raw, getRangeDays(params.startDate, params.endDate)), data => !data.rooms.length, renderUsageChart, usageChartRef],
    ['peak', results[2], formatPeakHours, data => !data.hours.length, renderPeakChart, peakChartRef],
    ['noshow', results[3], formatNoshowRate, data => !data.labels.length, renderNoshowChart, noshowChartRef],
    ['users', results[4], formatUserActivity, data => !data.dates.length, renderUserChart, userChartRef]
  ]
  definitions.forEach(([key, result, format, isEmpty, render, elementRef]) => {
    if (result.status === 'rejected') return failLoad(chartStates[key], result.reason)
    const data = format(result.value.data)
    currentData[key] = data
    finishLoad(chartStates[key], data, isEmpty(data))
    if (!isEmpty(data) && visible(key)) chartRenderScheduler.schedule(() => {
      if (mounted && elementRef.value) render(data)
    })
  })
  Object.assign(summary, deriveStatsSummary(currentData))
}

function renderTrendChart(data) {
  if (!trendChart) trendChart = echarts.init(trendChartRef.value)
  const empty = !data?.dates?.length
  trendChart.setOption({
    title: empty ? { text: '暂无预约趋势数据', left: 'center', top: 'middle', textStyle: { color: '#8C8C9A', fontSize: 14 } } : undefined,
    tooltip: { trigger: 'axis' },
    legend: { data: ['预约总数', '已使用', '已取消'] },
    grid: { left: 36, right: 24, bottom: 72, top: 34, containLabel: true },
    xAxis: { type: 'category', data: data?.dates || [] },
    yAxis: { type: 'value' },
    series: [
      { name: '预约总数', type: 'line', smooth: true, data: data?.total || [], itemStyle: { color: '#0066CC' } },
      { name: '已使用', type: 'line', smooth: true, data: data?.used || [], itemStyle: { color: '#52C41A' } },
      { name: '已取消', type: 'line', smooth: true, data: data?.cancelled || [], itemStyle: { color: '#FF4D4F' } }
    ]
  })
}

function renderUsageChart(data) {
  if (!usageChart) usageChart = echarts.init(usageChartRef.value)
  const empty = !data?.rooms?.length
  usageChart.setOption({
    title: empty ? { text: '暂无使用率数据', left: 'center', top: 'middle', textStyle: { color: '#8C8C9A', fontSize: 14 } } : undefined,
    tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
    grid: { left: 36, right: 24, bottom: 72, top: 34, containLabel: true },
    xAxis: { type: 'category', data: data?.rooms || [], axisLabel: { interval: 0, rotate: 28, overflow: 'truncate', width: 88 } },
    yAxis: { type: 'value', axisLabel: { formatter: '{value}%' } },
    series: [{ type: 'bar', data: data?.rates || [], barWidth: 30, label: { show: true, position: 'top', formatter: '{c}%' }, itemStyle: { color: '#0066CC' } }]
  })
}

function renderPeakChart(data) {
  if (!peakChart) peakChart = echarts.init(peakChartRef.value)
  const empty = !data?.hours?.length
  peakChart.setOption({
    title: empty ? { text: '暂无高峰时段数据', left: 'center', top: 'middle', textStyle: { color: '#8C8C9A', fontSize: 14 } } : undefined,
    tooltip: { trigger: 'axis' },
    grid: { left: 36, right: 24, bottom: 34, top: 54, containLabel: true },
    xAxis: { type: 'category', data: data?.hours || [] },
    yAxis: { type: 'value' },
    series: [{ type: 'bar', data: data?.counts || [], itemStyle: { color: '#52C41A' }, barWidth: 20 }]
  })
}

function renderNoshowChart(data) {
  if (!noshowChart) noshowChart = echarts.init(noshowChartRef.value)
  const empty = !data?.labels?.length
  noshowChart.setOption({
    title: empty ? { text: '暂无爽约数据', left: 'center', top: 'middle', textStyle: { color: '#8C8C9A', fontSize: 14 } } : undefined,
    tooltip: { trigger: 'axis', formatter: '{b}: {c}%' },
    grid: { left: 36, right: 24, bottom: 72, top: 34, containLabel: true },
    xAxis: { type: 'category', data: data?.labels || [], axisLabel: { interval: 0, rotate: 28, overflow: 'truncate', width: 88 } },
    yAxis: { type: 'value', axisLabel: { formatter: '{value}%' } },
    series: [{ type: 'bar', data: data?.rates || [], itemStyle: { color: '#FA8C16' }, label: { show: true, position: 'top', formatter: '{c}%' } }]
  })
}

function renderUserChart(data) {
  if (!userChart) userChart = echarts.init(userChartRef.value)
  const empty = !data?.dates?.length
  userChart.setOption({
    title: empty ? { text: '暂无用户活跃数据', left: 'center', top: 'middle', textStyle: { color: '#8C8C9A', fontSize: 14 } } : undefined,
    tooltip: { trigger: 'axis' },
    legend: { data: ['活跃用户', '新增用户（管理范围）'] },
    grid: { left: 36, right: 24, bottom: 72, top: 34, containLabel: true },
    xAxis: { type: 'category', data: data?.dates || [] },
    yAxis: { type: 'value' },
    series: [
      { name: '活跃用户', type: 'bar', data: data?.active || [], itemStyle: { color: '#0066CC' } },
      { name: '新增用户（管理范围）', type: 'bar', data: data?.newUsers || [], itemStyle: { color: '#52C41A' } }
    ]
  })
}

function handleResize() {
  trendChart?.resize(); usageChart?.resize(); peakChart?.resize(); noshowChart?.resize(); userChart?.resize()
}

function disposeCharts() {
  trendChart?.dispose(); usageChart?.dispose(); peakChart?.dispose(); noshowChart?.dispose(); userChart?.dispose()
  trendChart = null; usageChart = null; peakChart = null; noshowChart = null; userChart = null
}

onMounted(() => {
  mounted = true
  loadRooms()
  loadAllData()
  window.addEventListener('resize', handleResize)
})

onBeforeUnmount(() => {
  mounted = false
  statsRequest.invalidate()
  chartRenderScheduler.destroy()
  window.removeEventListener('resize', handleResize)
  disposeCharts()
})
</script>

<style scoped>
.chart-row {
  margin-bottom: 16px;
}

.summary-row { margin-bottom: 16px; }

.card-title {
  font-weight: 700;
}

.chart-container {
  height: 380px;
}

.chart-container.tall {
  height: 360px;
}
</style>




