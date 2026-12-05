import {localizeRoomTypes} from './roomLabels.js'
const colors=['#236dc2','#2b9f93','#dfac55','#7e90bd','#e07c65','#75b9d1','#a3b765','#b18aaf']
const base={color:colors,textStyle:{fontFamily:'Microsoft YaHei, sans-serif',fontSize:12,color:'#677c91'},tooltip:{renderMode:'richText',confine:true},aria:{enabled:true},animationDuration:350}
function donut(data){return {...base,tooltip:{...base.tooltip,trigger:'item',formatter:'{b}\n{c} · {d}%'},legend:{type:'scroll',bottom:0,icon:'roundRect',textStyle:{color:'#677c91'}},series:[{type:'pie',radius:['44%','68%'],center:['50%','43%'],padAngle:3,itemStyle:{borderRadius:5},label:{formatter:'{b}\n{c}',fontSize:11},labelLayout:{hideOverlap:true},data}]}}
function bars(labels,values,unit='',horizontal=false){return {...base,tooltip:{...base.tooltip,trigger:'axis'},grid:{left:14,right:38,top:20,bottom:18,containLabel:true},xAxis:horizontal?{type:'value',max:unit==='%'?100:undefined,axisLabel:{formatter:'{value}'+unit}}:{type:'category',data:labels,axisLabel:{hideOverlap:true}},yAxis:horizontal?{type:'category',data:labels,axisLabel:{width:120,overflow:'truncate'}}:{type:'value',minInterval:1},series:[{type:'bar',data:values,barMaxWidth:22,itemStyle:{borderRadius:horizontal?[0,6,6,0]:[5,5,0,0]},label:{show:horizontal,position:'right',formatter:'{c}'+unit}}]}}
function line(labels,series){return {...base,tooltip:{...base.tooltip,trigger:'axis'},legend:{top:0},grid:{left:12,right:20,top:42,bottom:18,containLabel:true},xAxis:{type:'category',boundaryGap:false,data:labels,axisLabel:{hideOverlap:true}},yAxis:{type:'value',minInterval:1},series:series.map((s,i)=>({...s,type:'line',smooth:false,symbolSize:5,showSymbol:labels.length<32,areaStyle:i===0?{opacity:.08}:undefined}))}}
export function buildDashboardCharts(payload,analytics){
 const p=payload||{},a=analytics||{},trend=p.trend||{},rank=a.usageRanking||p.usageRanking||{}
 return [
  {key:'trend',title:'预约与使用趋势',eyebrow:'RESERVATION TRENDS',description:'按预约使用日期统计；已使用仅包含使用中与已完成订单。',empty:!(trend.dates?.length)&&!trend.reservations?.length,option:line(trend.dates||[],[{name:'预约',data:trend.reservations||[]},{name:'已使用',data:trend.used||[]},{name:'爽约',data:trend.noshow||[]}])},
  {key:'ranking',title:'功能房预约占用率',eyebrow:'SPACE OCCUPANCY',description:'有效预约占用量 ÷ 开放时段容量；按当前开放规则估算，不代表实际到场率。',empty:!rank.rooms?.length,option:bars(rank.rooms||[],rank.rates||[],'%',true)},
  {key:'roomTypes',title:'空间类型分布',eyebrow:'SPACE COLLECTION',description:'当前管理范围内的空间类型与数量。',empty:!(p.roomTypeStats||[]).some(x=>x.value>0),option:donut(localizeRoomTypes(p.roomTypeStats||[]))},
  {key:'status',title:'预约状态分布',eyebrow:'BOOKING LIFECYCLE',description:'所选周期内各预约状态的订单数量。',empty:!(a.statusDistribution||[]).some(x=>x.value>0),option:donut(a.statusDistribution||[])},
  {key:'spaces',title:'空间实时状态',eyebrow:'LIVE SPACE STATUS',description:'显示此刻的空间状态，包含定时维护或关闭。',empty:!(a.spaceStates||[]).some(x=>x.value>0),option:donut(a.spaceStates||[])},
  {key:'checkin',title:'签到方式分布',eyebrow:'ARRIVAL METHODS',description:'所选周期的签到记录，按二维码、现场拍照等方式统计。',empty:!(a.checkinMethods||[]).some(x=>x.value>0),option:donut(a.checkinMethods||[])},
  {key:'peak',title:'预约高峰时段',eyebrow:'POPULAR HOURS',description:'按有效预约覆盖的小时统计；跨小时订单在各小时分别计一次。',empty:!(a.peakHours?.counts||[]).some(x=>x>0),option:bars(a.peakHours?.hours||[],a.peakHours?.counts||[])},
  {key:'activity',title:'每日活跃人数',eyebrow:'DAILY PARTICIPATION',description:'每日去重，包含有效预约的发起人及已确认团队成员。',empty:!(a.activity?.counts||[]).some(x=>x>0),option:line(a.activity?.dates||[],[{name:'活跃人数',data:a.activity?.counts||[]}])}
 ]
}
