<template>
  <PageShell
    title="数据备份"
    eyebrow="备份恢复"
    description="创建加密备份、查看备份运行记录，并对已完成备份执行完整性校验。"
  >
    <template #actions>
      <el-button type="primary" @click="handleCreateBackup" :loading="backupLoading">
        <el-icon><Plus /></el-icon>立即备份
      </el-button>
    </template>

    <el-row :gutter="16">
      <el-col :xs="24" :sm="8">
        <MetricCard label="备份记录" :value="backupList.length" caption="最近的备份任务" icon="FolderOpened" tone="primary" />
      </el-col>
      <el-col :xs="24" :sm="8">
        <MetricCard label="成功完成" :value="successCount" caption="本页成功备份" icon="CircleCheck" tone="success" />
      </el-col>
      <el-col :xs="24" :sm="8">
        <MetricCard label="运行/失败" :value="attentionCount" caption="需要关注的记录" icon="Warning" tone="warning" />
      </el-col>
    </el-row>

    <el-row :gutter="16">
      <el-col :xs="24" :lg="16">
        <el-card shadow="never">
          <template #header>
            <div class="panel-header">
              <span class="card-title">备份运行记录</span>
              <el-tag size="small" type="info">仅提供创建与完整性校验</el-tag>
            </div>
          </template>
          <admin-data-table table-key="system.backup.0" :data="backupList" v-loading="loading" stripe>
            <template #empty>
              <el-empty description="暂无真实备份记录；请在具备数据库和备份密钥的环境中创建备份。" />
            </template>
            <el-table-column prop="fileName" label="备份文件" min-width="220" show-overflow-tooltip>
              <template #default="{ row }">{{ row.fileName || '-' }}</template>
            </el-table-column>
            <el-table-column prop="sizeBytes" label="文件大小" width="120">
              <template #default="{ row }">{{ formatSize(row.sizeBytes) }}</template>
            </el-table-column>
            <el-table-column prop="triggerType" label="类型" width="90">
              <template #default="{ row }">
                <el-tag :type="row.triggerType === 'manual' ? '' : 'info'" size="small">{{ row.triggerType === 'manual' ? '手动' : '自动' }}</el-tag>
              </template>
            </el-table-column>
            <el-table-column prop="status" label="状态" width="100">
              <template #default="{ row }">
                <el-tag :type="statusMap[row.status]?.type || 'info'" size="small">{{ statusMap[row.status]?.label || '状态待确认' }}</el-tag>
              </template>
            </el-table-column>
            <el-table-column prop="startedAt" label="开始时间" width="180">
              <template #default="{ row }">{{ $formatAdminTime(row.startedAt) }}</template>
            </el-table-column>
            <el-table-column prop="finishedAt" label="完成时间" width="180">
              <template #default="{ row }">{{ $formatAdminTime(row.finishedAt) }}</template>
            </el-table-column>
            <el-table-column label="操作" width="130" fixed="right">
              <template #default="{ row }">
                <el-button type="primary" size="small" link @click="handleVerify(row)" :loading="actionSubmitting" :disabled="actionSubmitting || row.status !== 'success' || !row.fileName">校验</el-button>
              </template>
            </el-table-column>
          </admin-data-table>
        </el-card>
      </el-col>

      <el-col :xs="24" :lg="8">
        <el-card shadow="never">
          <template #header><span class="card-title">备份提醒</span></template>
          <el-alert title="定时备份设置暂未开放。如需保存当前数据，请点击页面右上角“立即备份”。" type="info" show-icon :closable="false" class="backup-alert" />
        </el-card>

        <el-card shadow="never" class="side-card">
          <template #header><span class="card-title">存储信息</span></template>
          <div class="storage-info">
            <div class="storage-item"><span>已用空间</span><strong>{{ storageInfo.used }}</strong></div>
            <div class="storage-item"><span>可用空间</span><strong>{{ storageInfo.available }}</strong></div>
            <div class="storage-item"><span>备份文件数</span><strong>{{ backupList.length }}</strong></div>
            <el-progress :percentage="storageInfo.percentage" :color="storageInfo.percentage > 80 ? '#FF4D4F' : '#0066CC'" :stroke-width="10" />
          </div>
        </el-card>
      </el-col>
    </el-row>
  </PageShell>
</template>

<script setup>
import { ref, reactive, computed, onMounted } from 'vue'
import { getBackupList, createBackup, verifyBackup } from '@/api/admin'
import { ElMessage } from 'element-plus'
import PageShell from '@/components/admin/PageShell.vue'
import MetricCard from '@/components/admin/MetricCard.vue'
import { createActionLock } from '@/utils/approvalState'

const loading = ref(false)
const backupLoading = ref(false)
const backupList = ref([])
const actionSubmitting = ref(false)
const actionLock = createActionLock()

const storageInfo = reactive({ used: '-', available: '-', percentage: 0 })

const statusMap = {
  success: { label: '完成', type: 'success' },
  running: { label: '进行中', type: 'warning' },
  failed: { label: '失败', type: 'danger' }
}

const successCount = computed(() => backupList.value.filter(item => item.status === 'success').length)
const attentionCount = computed(() => backupList.value.filter(item => item.status !== 'success').length)

function normalizeBackup(row) {
  return {
    id: row.id,
    fileName: row.fileName || row.file_name || row.name || '',
    sizeBytes: row.sizeBytes || row.size_bytes || 0,
    triggerType: row.triggerType || row.trigger_type || row.type || 'manual',
    status: row.status || 'running',
    startedAt: row.startedAt || row.started_at || row.createdAt || row.created_at,
    finishedAt: row.finishedAt || row.finished_at,
    checksum: row.checksum || row.checksum_sha256
  }
}

function formatSize(sizeBytes) {
  const size = Number(sizeBytes || 0)
  if (size <= 0) return '-'
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`
  return `${(size / 1024 / 1024).toFixed(1)} MB`
}

async function loadData() {
  loading.value = true
  try {
    const res = await getBackupList({ limit: 50 })
    const data = res.data || []
    backupList.value = Array.isArray(data) ? data.map(normalizeBackup) : (data.list || []).map(normalizeBackup)
    if (data.storage) Object.assign(storageInfo, data.storage)
  } catch (e) {
    // Keep the last successful snapshot visible during a transient refresh failure.
  } finally {
    loading.value = false
  }
}

async function handleCreateBackup() {
  const token = actionLock.acquire()
  if (!token) return
  actionSubmitting.value = true
  backupLoading.value = true
  try {
    await createBackup()
    ElMessage.success('备份已创建并完成校验')
    loadData()
  } catch (e) {
    // handled by interceptor
  } finally {
    backupLoading.value = false
    actionSubmitting.value = false
    actionLock.release(token)
  }
}

async function handleVerify(row) {
  const token = actionLock.acquire()
  if (!token) return
  actionSubmitting.value = true
  try {
    await verifyBackup(row.fileName)
    ElMessage.success('备份完整性校验通过')
  } catch (e) {
    // handled by interceptor
  } finally {
    actionSubmitting.value = false
    actionLock.release(token)
  }
}

onMounted(() => {
  loadData()
})
</script>

<style scoped>
.panel-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.card-title {
  font-weight: 700;
  color: var(--jy-text-primary, #1A1A2E);
}

.side-card {
  margin-top: 16px;
}

.backup-alert {
  margin-bottom: 16px;
}

.storage-info {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.storage-item {
  display: flex;
  justify-content: space-between;
  align-items: center;
  color: var(--jy-text-secondary, #8C8C9A);
}

.storage-item strong {
  color: var(--jy-text-primary, #1A1A2E);
}
</style>

