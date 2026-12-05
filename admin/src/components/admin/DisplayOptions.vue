<template>
 <el-popover trigger="click" placement="bottom-end" :width="340">
  <template #reference><el-button>自定义展示 <el-icon class="display-icon"><Setting /></el-icon></el-button></template>
  <div class="display-head"><strong>我的数据面板</strong><el-button link type="primary" @click="$emit('update:modelValue',[...defaults])">恢复默认</el-button></div>
  <p class="display-tip">勾选需要查看的内容，本账号在当前浏览器保存。</p>
  <el-checkbox-group :model-value="modelValue" @update:model-value="value=>$emit('update:modelValue',value)">
   <section v-for="group in groups" :key="group.label" class="display-group"><h4>{{group.label}}</h4><div class="display-grid"><el-checkbox v-for="item in group.items" :key="item.key" :value="item.key" :label="item.key">{{item.label}}</el-checkbox></div></section>
  </el-checkbox-group>
 </el-popover>
</template>
<script setup>
defineProps({modelValue:{type:Array,required:true},groups:{type:Array,required:true},defaults:{type:Array,required:true}})
defineEmits(['update:modelValue'])
</script>
<style scoped>
.display-head{display:flex;align-items:center;justify-content:space-between}.display-tip{font-size:12px;color:#6c7e91;line-height:1.6}.display-group{padding-top:8px;border-top:1px solid #e9eef4;margin-top:12px}.display-group h4{margin:4px 0 8px;font-size:12px;color:#37627c}.display-grid{display:grid;grid-template-columns:1fr 1fr}.display-grid .el-checkbox{margin-right:6px;font-size:12px}.display-icon{margin-left:6px}
</style>
