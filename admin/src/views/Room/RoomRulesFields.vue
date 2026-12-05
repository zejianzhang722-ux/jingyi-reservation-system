<template><el-form-item label="开放开始时间"><el-time-picker v-model="form.open_start_time" format="HH:mm" value-format="HH:mm" /></el-form-item><el-form-item label="开放结束时间"><el-time-picker v-model="form.open_end_time" format="HH:mm" value-format="HH:mm" /></el-form-item>
<el-form-item label="最长预约时长（分钟）"><el-input-number v-model="form.max_duration" :min="30" :max="1440" :step="5" /></el-form-item>
<el-form-item label="预约方式"><el-select v-model="form.booking_mode"><el-option label="个人预约" value="personal"/><el-option label="团队组团" value="group"/><el-option label="两者均可" value="both"/></el-select></el-form-item>
<el-form-item label="需要预约审核"><el-switch v-model="form.require_approval" /></el-form-item><el-form-item label="需要辅导员审批"><el-switch v-model="form.require_counselor" /></el-form-item>
<el-alert v-if="study" title="自习室默认个人选座、系统自动审批。可开启团队组团；团队成员须逐人选择不同的可用座位。" type="info" :closable="false"/>
<el-form-item label="继承统一规则"><el-switch :model-value="inherit" @change="setInherit"/><el-button v-if="!inherit" link type="primary" @click="setInherit(true)">恢复默认</el-button></el-form-item>
<el-form-item v-for="field in fields" :key="field.key" :label="field.label"><el-input-number v-model="values[field.key]" :disabled="inherit" :min="field.key==='invitationMinutes'?1:0" :max="field.key==='advanceDays'?365:1440"/></el-form-item>
<el-form-item label="签到方式"><el-checkbox-group v-model="values.checkinMethods" :disabled="inherit"><el-checkbox value="qrcode">动态二维码签到</el-checkbox><el-checkbox value="photo">拍照签到（现场拍摄）</el-checkbox></el-checkbox-group><p>至少选择一种；同时开启时，用户可任选一种完成签到。</p></el-form-item>
<el-alert title="无需签退，预约结束后系统自动完成使用记录。" type="info" :closable="false"/>
<el-form-item label="每周开放日"><el-checkbox-group v-model="values.openWeekdays" :disabled="inherit"><el-checkbox v-for="day in weekdays" :key="day.value" :value="day.value">{{day.label}}</el-checkbox></el-checkbox-group><p>全部不选表示整周不开放；继承时按统一规则执行。</p></el-form-item></template><script setup>
const props=defineProps({form:Object,values:Object,inherit:Boolean,defaults:Object,study:Boolean}),emit=defineEmits(['update:inherit'])
const fields=[{key:'advanceDays',label:'提前预约天数'},{key:'checkinBeforeMinutes',label:'签到提前分钟数'},{key:'checkinAfterMinutes',label:'签到延后分钟数'},{key:'invitationMinutes',label:'组团确认分钟数'}]
const weekdays=[{value:1,label:'周一'},{value:2,label:'周二'},{value:3,label:'周三'},{value:4,label:'周四'},{value:5,label:'周五'},{value:6,label:'周六'},{value:0,label:'周日'}]
function setInherit(value){emit('update:inherit',value);if(value)Object.assign(props.values,props.defaults,{openWeekdays:[...(props.defaults.openWeekdays??[0,1,2,3,4,5,6])],checkinMethods:[...(props.defaults.checkinMethods??['qrcode','photo'])]})}
</script>