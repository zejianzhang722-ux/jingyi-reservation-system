<template>
  <PageShell
    title="信用与预约权限"
    eyebrow="信用管控"
    description="预约权限按当前信用分自动调整，信用变动和违规记录完整保留。"
  >


    <template #actions><el-button type="primary" @click="handleSetCredit()">设置信用</el-button></template>
    <el-alert title="按信用分区间显示当前预约权限；调整信用分后即时生效，已有预约仍可查看和签到。真正停用的账号请在账号管理中处理。" type="info" :closable="false" />
    <el-row :gutter="16">
      <el-col :xs="24" :sm="8">
        <MetricCard label="当前名单" :value="total" caption="当前信用分低于80分的记录" icon="CircleCloseFilled" tone="danger" />
      </el-col>
      <el-col :xs="24" :sm="8">
        <MetricCard label="处理方式" value="人工 + 自动" caption="按当前信用区间自动调整预约" icon="Operation" tone="warning" />
      </el-col>
      <el-col :xs="24" :sm="8">
        <MetricCard label="处理要求" value="不影响登录" caption="已有预约仍可签到，无需签退" icon="DocumentChecked" tone="primary" />
      </el-col>
    </el-row>

    <ListToolbar
      v-model:status="filters.status"
      v-model:keyword="filters.keyword"
      :status-options="statusOptions"
      status-placeholder="状态"
      keyword-placeholder="搜索学号/姓名"
      export-file-name="导出_黑名单列表"
      @search="onSearch"
      @reset="resetFilters"
      @export="handleExport"
    ><el-select v-model="filters.range" placeholder="信用区间" clearable @change="onSearch"><el-option label="60–79分" value="warning" /><el-option label="30–59分" value="restricted" /><el-option label="0–29分" value="strict" /></el-select></ListToolbar>

    <el-card shadow="never">
      <admin-data-table table-key="credit.blacklist.0" remote-source="/credit/blacklist" :reload="onSearch" :data="tableData" v-loading="loading" stripe>
        <el-table-column prop="userName" label="学生姓名" width="120" :formatter="$formatAdminCell" />
        <el-table-column prop="studentId" label="学号" width="140" :formatter="$formatAdminCell" />
        <el-table-column prop="creditScore" label="信用分" width="100">
          <template #default="{ row }">
            <span :class="['credit-score', { danger: Number(row.creditScore) < 60 }]">{{ row.creditScore ?? '-' }}</span>
          </template>
        </el-table-column>
        <el-table-column column-key="status" prop="creditScore" label="状态" width="110">
          <template #default="{ row }">
            <el-tag :type="statusMap[creditTier(row.creditScore)]?.type || 'info'" size="small">{{ statusMap[creditTier(row.creditScore)]?.label || '状态待确认' }}</el-tag>
          </template>
        </el-table-column>
        <el-table-column prop="creditScore" label="预约权限" min-width="210"><template #default="{ row }">{{ bookingLabel(row.creditScore) }}</template></el-table-column>

        <el-table-column prop="restrictionSource" label="来源" width="130" /><el-table-column prop="restrictionReason" label="设置原因" min-width="220" show-overflow-tooltip />

        <el-table-column label="操作" width="250" fixed="right">
          <template #default="{ row }">
            <el-button type="primary" size="small" link @click="handleViewCredit(row)">详情</el-button><el-button type="primary" size="small" link @click="handleSetCredit(row)">设置</el-button>
          </template>
        </el-table-column>
      </admin-data-table>

      <div class="pagination-wrap">
        <el-pagination
          v-model:current-page="pagination.page"
          v-model:page-size="pagination.pageSize"
          :total="total"
          :page-sizes="[10, 20, 50]"
          @size-change="onSearch"
          @current-change="loadData"
          layout="total, sizes, prev, pager, next, jumper"
        />
      </div>
    </el-card>


    <el-dialog append-to-body v-model="creditDialogVisible" title="设置信用与预约权限" width="520px" :close-on-click-modal="!creditSaving" :close-on-press-escape="!creditSaving" :show-close="!creditSaving"><el-alert title="信用仅调整预约权限，不限制登录" type="info" :closable="false" class="form-alert" /><el-form label-position="top"><el-form-item label="宿生学号"><el-input v-model="creditForm.studentId" placeholder="请输入学号" :disabled="creditSaving" /></el-form-item><el-form-item label="目标信用分"><el-input-number v-model="creditForm.score" :min="0" :max="120" :disabled="creditSaving" /><span class="permission-tip">{{ bookingLabel(creditForm.score) }}</span></el-form-item><el-form-item label="调整原因"><el-input v-model="creditForm.reason" type="textarea" :rows="3" maxlength="500" show-word-limit placeholder="请填写调整依据" :disabled="creditSaving" /></el-form-item></el-form><template #footer><el-button :disabled="creditSaving" @click="creditDialogVisible=false">取消</el-button><el-button type="primary" :loading="creditSaving" @click="saveCredit">保存设置</el-button></template></el-dialog>
    <el-dialog append-to-body v-model="detailVisible" title="宿生信用详情" width="640px"><template v-if="creditDetail"><el-descriptions :column="2" border><el-descriptions-item label="姓名">{{ creditDetail.student.real_name }}</el-descriptions-item><el-descriptions-item label="学号">{{ creditDetail.student.student_id }}</el-descriptions-item><el-descriptions-item label="信用分">{{ creditDetail.student.credit_score }}</el-descriptions-item><el-descriptions-item label="预约权限">{{ bookingLabel(creditDetail.student.credit_score) }}</el-descriptions-item></el-descriptions><h3>最近信用记录</h3><admin-data-table table-key="credit.blacklist.1" :data="creditDetail.logs" max-height="320"><el-table-column prop="created_at" label="时间（北京时间）" width="190"><template #default="{row}">{{ formatCreditTime(row.created_at) }}</template></el-table-column><el-table-column prop="description" label="原因" :formatter="$formatAdminCell" /><el-table-column prop="score_change" label="变动" width="80" :formatter="$formatAdminCell" /><el-table-column prop="score_after" label="变动后" width="80" :formatter="$formatAdminCell" /></admin-data-table></template></el-dialog>
  </PageShell>
</template>

<script setup>
import { ref, reactive, computed, onMounted } from 'vue'
import { getBlacklist, toggleBan, getStudentCredit, setStudentCredit } from '@/api/credit'
import { ElMessage, ElMessageBox } from 'element-plus'
import { creditRow } from '@/utils/managementPresenter'
import { createActionLock } from '@/utils/approvalState'
import PageShell from '@/components/admin/PageShell.vue'
import MetricCard from '@/components/admin/MetricCard.vue'
import ListToolbar from '@/components/admin/ListToolbar.vue'
import { exportXlsx, fetchAllPages } from '@/utils/exportXlsx'

function formatCreditTime(value) {
  if (!value) return '—'
  const text=String(value)
  const date=new Date(/(Z|[+-]\d{2}:?\d{2})$/.test(text)?text:text.replace(' ','T')+'+08:00')
  if(!Number.isFinite(date.getTime()))return '—'
  return new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false}).format(date)
}
const loading = ref(false)
const actionSubmitting = ref(false)
const actionLock = createActionLock()
const tableData = ref([])
const total = ref(0)

const filters = reactive({ status: '', keyword: '', range: '' })
const pagination = reactive({ page: 1, pageSize: 10 })

// 信用等级、区间与关键词在服务端分页前筛选。
function creditTier(value){const n=Number(value);return n>=80?'normal':n>=60?'warning':n>=30?'limited':'strict'}
const statusOptions=[{label:'正常',value:'normal'},{label:'信用提醒',value:'warning'},{label:'预约范围受限',value:'limited'},{label:'预约范围严格受限',value:'strict'}]
const statusMap={normal:{label:'正常',type:'success'},warning:{label:'信用提醒',type:'warning'},limited:{label:'预约范围受限',type:'danger'},strict:{label:'预约范围严格受限',type:'danger'}}

// 导出列：与表格展示字段一致；R-14 取的是后端经 privacyAuditService 按数据域脱敏后的值，
// 绝不解掩码或拼接 PII。
const exportColumns = [
  { header: '学生姓名', key: 'userName' },
  { header: '学号', key: 'studentId' },
  { header: '信用分', key: 'creditScore', formatter: row => (row.creditScore ?? '-') },
  { header: '状态', key: 'status', formatter: row => statusMap[creditTier(row.creditScore)]?.label || '状态待确认' },
  { header: '预约权限', formatter: row => bookingLabel(row.creditScore) },

]

function buildParams() {return {status:filters.status,keyword:filters.keyword.trim(),range:filters.range}}

async function loadData() {
  loading.value = true
  try {
    const res = await getBlacklist({...buildParams(),page:pagination.page,pageSize:pagination.pageSize}, { silentError: true })
    tableData.value = (res.data?.list || []).map(creditRow)
    total.value = res.data?.total || 0
  } catch (e) {
    // 失败时保留上一次成功快照，避免列表闪烁为空
  } finally {
    loading.value = false
  }
}

function onSearch() {
  pagination.page = 1
  loadData()
}

function resetFilters() {
  filters.range = ''
  filters.status = ''
  filters.keyword = ''
  pagination.page = 1
  loadData()
}

async function handleUnban(row) {
  const token = actionLock.acquire()
  if (!token) return
  actionSubmitting.value = true
  try {
    await ElMessageBox.confirm(`确认清理 ${row.userName || row.studentId} 的历史信用限制？预约权限仍按当前分数执行。`, '提示', { type: 'success' })
    await toggleBan({ userId: row.userId || row.id, studentId: row.studentId, action: 'unban' })
    ElMessage.success('旧限制已清理，预约权限按当前分数执行')
    loadData()
  } catch (e) {
    // cancelled
  } finally {
    actionSubmitting.value = false
    actionLock.release(token)
  }
}

// 列表与导出共用筛选条件，导出逐页获取全部匹配记录。
async function handleExport() {
  try {
    const rows = (await fetchAllPages(getBlacklist,buildParams(),{pageSize:100,maxPages:50,options:{silentError:true}})).map(creditRow)
    if (!exportXlsx(exportColumns, rows, '导出_黑名单列表')) return
    ElMessage.success(`导出成功，共 ${rows.length} 条`)
  } catch (e) {
    ElMessage.error('导出失败，请重试')
  }
}

const creditDialogVisible=ref(false),creditSaving=ref(false),detailVisible=ref(false),creditDetail=ref(null)
const creditForm=reactive({studentId:'',score:100,reason:''})
function bookingLabel(value) { const score=Number(value);return score>=80?'提前3天 · 每天同类3次 · 房间开放时段':score>=60?'提前2天 · 每天同类2次 · 房间开放时段':score>=30?'提前1天 · 每天同类1次 · 08:00–20:00':'仅当天 · 每天同类1次 · 09:00–17:00' }
function handleSetCredit(row) {Object.assign(creditForm,{studentId:row?.studentId || '',score:row?.creditScore ?? 100,reason:''});creditDialogVisible.value=true}
async function handleViewCredit(row) { try { const res=await getStudentCredit(row.userId || row.id);creditDetail.value=res.data;detailVisible.value=true } catch (_) {} }
async function saveCredit() {
  if(creditSaving.value)return
  if(!/^\d{9,10}$/.test(creditForm.studentId.trim()) || !creditForm.reason.trim() || !Number.isInteger(creditForm.score)){ElMessage.warning('请填写有效学号、信用分和调整原因');return}
  creditSaving.value=true
  try {await setStudentCredit(creditForm.studentId.trim(),{score:creditForm.score,reason:creditForm.reason.trim()});ElMessage.success('信用分及预约权限已更新');creditDialogVisible.value=false;await loadData()} catch (_) {} finally {creditSaving.value=false}
}
onMounted(() => {
  loadData()
})
</script>

<style scoped>
.pagination-wrap {
  display: flex;
  justify-content: flex-end;
  margin-top: 16px;
}

.permission-tip { display:block; margin-left:16px; font-size:13px; color:#667a91; line-height:1.8 }
.form-alert {
  margin-bottom: 16px;
}

.credit-score {
  color: var(--jy-success, #52C41A);
  font-weight: 700;
}

.credit-score.danger {
  color: var(--jy-danger, #FF4D4F);
}
</style>
