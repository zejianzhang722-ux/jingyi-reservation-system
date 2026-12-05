<template>
 <el-card shadow="never" class="data-panel">
  <template #header><div class="data-heading"><div><span class="data-eyebrow">{{eyebrow}}</span><h3>{{title}}</h3></div><el-tag v-if="badge" size="small" effect="plain">{{badge}}</el-tag></div><p v-if="description" class="data-description">{{description}}</p></template>
  <div v-if="loading" class="chart-message"><el-skeleton :rows="4" animated /></div>
  <div v-else-if="error" class="chart-message"><el-empty description="数据加载失败，请刷新重试" :image-size="56" /></div>
  <el-empty v-else-if="empty" description="所选周期暂无数据" :image-size="72" />
  <div v-else ref="host" class="data-chart" role="img" :aria-label="title"></div>
 </el-card>
</template>
<script setup>
import {ref,watch,nextTick,onMounted,onBeforeUnmount} from 'vue'
import * as echarts from '@/utils/chartEngine'
const props=defineProps({title:String,eyebrow:String,description:String,badge:String,option:Object,empty:Boolean,loading:Boolean,error:Boolean})
const host=ref(null);let chart=null,observer=null,alive=true
async function render(){await nextTick();if(!alive)return;if(props.empty||props.loading||props.error||!host.value){observer?.disconnect();chart?.dispose();chart=null;return}if(!chart){chart=echarts.init(host.value);observer=new ResizeObserver(()=>chart?.resize());observer.observe(host.value)}chart.setOption(props.option||{},true)}
watch(()=>[props.option,props.empty,props.loading,props.error],render,{deep:true,flush:'post'})
onMounted(render)
onBeforeUnmount(()=>{alive=false;observer?.disconnect();chart?.dispose();chart=null})
</script>
<style scoped>
.data-panel{height:100%;border-radius:20px}.data-heading{display:flex;align-items:center;justify-content:space-between;gap:14px}.data-eyebrow{font-size:10px;letter-spacing:.14em;color:#9b7b49;font-weight:700}.data-heading h3{font-size:17px;margin:5px 0 0;line-height:1.5}.data-description{font-size:12px;color:#738598;line-height:1.7;margin:8px 0 0}.data-chart{height:310px;width:100%;min-width:0}.chart-message{min-height:260px;padding:25px}.data-panel :deep(.el-card__body){padding:14px 16px 18px}
</style>
