<template>
  <div class="settings-page">
    <el-card>
      <template #header><strong>小程序信息</strong></template>
      <p>这里的名称会显示在小程序首页、登录页和网页后台。微信平台上审核通过的正式名称仍需在微信公众平台维护。</p>
      <el-form label-position="top" @submit.prevent="save">
        <el-form-item label="显示名称">
          <el-input v-model="name" maxlength="20" show-word-limit placeholder="请输入小程序名称" />
        </el-form-item>
        <el-button type="primary" :loading="saving" @click="save">保存名称</el-button>
      </el-form>
    </el-card>
  </div>
</template>

<script setup>
import { ref, onMounted } from 'vue'
import { ElMessage } from 'element-plus'
import { getBranding, saveBranding } from '@/api/branding'
import { branding } from '@/state/branding'

const name = ref(branding.name)
const saving = ref(false)
onMounted(async () => {
  try { name.value = (await getBranding()).data.name } catch (_) { /* 请求层已提示 */ }
})
async function save() {
  const value = name.value.trim()
  if (!value || value.length > 20 || /[<>\r\n]/.test(value)) {
    ElMessage.warning('请填写20字以内的单行名称')
    return
  }
  saving.value = true
  try {
    const result = await saveBranding(value)
    branding.name = result.data.name
    name.value = branding.name
    document.title = `小程序信息 - ${branding.name}`
    ElMessage.success('名称已保存')
  } finally { saving.value = false }
}
</script>

<style scoped>
.settings-page { max-width: 760px; margin: 0 auto; }
p { color: #64748b; line-height: 1.8; margin: 0 0 24px; }
</style>
