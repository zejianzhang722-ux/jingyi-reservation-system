<template>
  <PageShell
    title="账号管理"
    eyebrow="账号与权限"
    description="分别维护宿生和管理账号，查看状态、所属楼栋或管理范围。"
  >
    <template #actions>
      <el-button type="success" @click="handleImport">
        <el-icon><Upload /></el-icon>导入Excel
      </el-button>
      <el-button type="primary" @click="handleAdd">
        <el-icon><Plus /></el-icon>新增账号
      </el-button>
    </template>

    <el-card shadow="never" class="account-card">
      <el-tabs v-model="activeTab" @tab-change="handleTabChange">
        <el-tab-pane label="宿生账号" name="student" />
        <el-tab-pane label="管理账号" name="manager" />
      </el-tabs>

      <ListToolbar
        v-model:status="filters.status"
        v-model:keyword="filters.keyword"
        :status-options="statusOptions"
        status-placeholder="状态筛选"
        keyword-placeholder="搜索账号/姓名/学号"
        :export-file-name="exportFileName"
        @search="onSearch"
        @reset="resetFilters"
        @export="handleExport"
      >
        <el-select v-if="activeTab === 'manager'" v-model="filters.role" placeholder="角色筛选" clearable style="width: 180px" @change="onSearch">
          <el-option label="导生会会长团" value="super_admin" />
          <el-option label="导生管理员" value="admin" />
          <el-option label="辅导员" value="counselor" /><el-option label="宿管" value="dorm_manager" />
        </el-select>
      </ListToolbar>

      <div v-if="activeTab === 'student'" class="batch-toolbar">
        <span>已选择 {{ selectedRows.length }} 个</span>
        <el-button :disabled="!selectedRows.length || actionSubmitting || loading" @click="handleBatchAction('enable')">批量启用</el-button>
        <el-button type="warning" :disabled="!selectedRows.length || actionSubmitting || loading" @click="handleBatchAction('disable')">批量停用</el-button>
        <el-button type="danger" :disabled="!selectedRows.length || actionSubmitting || loading" @click="handleBatchAction('archive')">批量删除</el-button>
      </div>
      <el-alert v-if="batchResult" :title="`批量处理结果：成功 ${batchResult.successCount || 0} 个，失败 ${batchResult.failCount || 0} 个`" :type="batchFailures.length ? 'warning' : 'success'" show-icon @close="batchResult = null" />
      <div v-if="batchFailures.length" class="import-failures">
        <div v-for="failure in batchFailures" :key="failure.id" class="failure-row"><span>{{ failure.username }}</span><span>{{ failure.id }}</span><span>{{ failure.reason || '处理失败，请重试' }}</span></div>
      </div>
      <admin-data-table :table-key="'account.'+activeTab" :default-columns="activeTab === 'student' ? ['username','realName','creditScore','status','buildingName','createdAt'] : []" remote-source="/admin/accounts" :reload="onSearch" ref="tableRef" :data="tableData" v-loading="loading" stripe class="account-table" row-key="id" @selection-change="selectedRows = $event">
        <el-table-column v-if="activeTab === 'student'" type="selection" width="48" :selectable="canSelectAccount" />
        <template v-if="activeTab === 'student'">
          <el-table-column v-for="column in studentColumns" :key="column.key" :prop="column.key" :label="column.header" :min-width="column.width" show-overflow-tooltip>
            <template #default="{row}">
              <el-tag v-if="column.key === 'status'" :type="statusMap[row.status]?.type || 'info'" size="small">{{ statusMap[row.status]?.label || '状态待确认' }}</el-tag>
              <span v-else-if="column.key === 'creditScore'" :class="['credit-score',{danger:Number(row.creditScore)<60}]">{{ row.creditScore ?? '-' }}</span>
              <span v-else-if="column.key === 'createdAt'">{{ formatAccountTime(row.createdAt) }}</span>
              <span v-else-if="column.key === 'gender'">{{ ({male:'男',female:'女'})[row.gender] || '未填写' }}</span>
              <span v-else>{{ row[column.key] || (column.key === 'buildingName' ? '未分配' : '-') }}</span>
            </template>
          </el-table-column>
        </template>
        <el-table-column v-if="activeTab === 'manager'" prop="username" label="账号" width="150" :formatter="$formatAdminCell" />
        <el-table-column v-if="activeTab === 'manager'" prop="realName" label="姓名" width="140" :formatter="$formatAdminCell" />
        <el-table-column v-if="activeTab === 'manager'" prop="role" label="角色" width="150">
          <template #default="{ row }">
            <el-tag :type="roleMap[row.role]?.type || 'info'" size="small">{{ roleMap[row.role]?.label || '角色待确认' }}</el-tag>
          </template>
        </el-table-column>
        <el-table-column v-if="activeTab === 'manager'" prop="phone" label="联系电话" width="140">
          <template #default="{ row }">{{ row.phone || '-' }}</template>
        </el-table-column>
        <el-table-column v-if="activeTab === 'manager'" prop="status" label="状态" width="110">
          <template #default="{ row }">
            <el-tag :type="statusMap[row.status]?.type || 'info'" size="small">{{ statusMap[row.status]?.label || '状态待确认' }}</el-tag>
          </template>
        </el-table-column>
        <el-table-column prop="buildingName" v-if="activeTab === 'manager'" label="管理范围" width="140">
          <template #default="{ row }">{{ activeTab === 'student' ? (row.buildingName || '未分配') : (row.scopeLabel || '待设置') }}</template>
        </el-table-column>
        <el-table-column v-if="activeTab === 'manager'" prop="lastLoginAt" label="最近登录" min-width="170" show-overflow-tooltip>
          <template #default="{ row }">{{ formatAccountTime(row.lastLoginAt) }}</template>
        </el-table-column>
        <el-table-column v-if="activeTab === 'manager'" prop="createdAt" label="创建时间" min-width="170" show-overflow-tooltip><template #default="{row}">{{ formatAccountTime(row.createdAt) }}</template></el-table-column>
        <el-table-column label="操作" width="260" fixed="right">
          <template #default="{ row }">
            <el-button v-if="row.status === 'deleted'" type="primary" size="small" link :disabled="actionSubmitting" @click="handleAccountAction(row, 'restore')">恢复账号</el-button>
            <template v-else>
              <el-button type="primary" size="small" link :disabled="actionSubmitting" @click="handleEdit(row)">编辑</el-button>
              <el-tag v-if="isCurrentAccount(row)" type="info" size="small">当前账号</el-tag>
              <template v-else>
                <el-button v-if="['disabled', 'inactive', 'banned'].includes(row.status)" type="success" size="small" link :disabled="actionSubmitting" @click="handleAccountAction(row, 'enable')">启用</el-button>
                <el-button v-else type="warning" size="small" link :disabled="actionSubmitting || row.role === 'super_admin'" @click="handleAccountAction(row, 'disable')">停用</el-button>
                <el-button type="danger" size="small" link :disabled="actionSubmitting || row.role === 'super_admin'" @click="handleAccountAction(row, 'archive')">删除</el-button>
              </template>
            </template>
          </template>
        </el-table-column>
      </admin-data-table>

      <div class="pagination-wrap">
        <el-pagination
          v-model:current-page="pagination.page"
          v-model:page-size="pagination.pageSize"
          :total="pagination.total"
          :page-sizes="[10, 20, 50]"
          layout="total, sizes, prev, pager, next, jumper"
          @size-change="loadData"
          @current-change="loadData"
        />
      </div>
    </el-card>


    <el-dialog append-to-body v-model="dialogVisible" :title="isEdit ? '编辑账号' : '新增账号'" width="520px" @close="resetForm">
      <el-alert
        :title="activeTab === 'student' ? '请使用宿生学号和一卡通号创建账号，并确认所属楼栋。' : '请根据实际职责选择管理角色和管理范围。'"
        type="info"
        show-icon
        :closable="false"
        class="form-alert"
      />
      <el-form ref="formRef" :model="form" :rules="rules" label-width="100px">
        <el-form-item :label="activeTab === 'student' ? '学号' : '账号'" prop="username">
          <el-input v-model="form.username" maxlength="80" :placeholder="activeTab === 'student' ? '请输入宿生学号' : '请输入管理账号'" :disabled="isEditingCurrentAccount" />
        </el-form-item>
        <el-form-item label="性别"><el-select v-model="form.gender" clearable :value-on-clear="''" placeholder="未填写" style="width: 100%"><el-option label="男" value="male" /><el-option label="女" value="female" /></el-select></el-form-item>
        <el-form-item v-for="field in profileFields.filter(field => field.key !== 'gender')" :key="field.key" :label="field.header"><el-input v-model="form[field.key]" :maxlength="field.key === 'email' ? 120 : field.key === 'phone' ? 20 : 100" :placeholder="`请输入${field.header}`" /></el-form-item>
        <el-form-item label="真实姓名" prop="realName">
          <el-input v-model="form.realName" placeholder="请输入真实姓名" />
        </el-form-item>
        <el-form-item label="角色" prop="role">
          <el-select v-model="form.role" style="width: 100%" :disabled="activeTab === 'student' || isEditingCurrentAccount" @change="handleRoleChange">
            <el-option v-for="opt in roleOptions" :key="opt.value" :label="opt.label" :value="opt.value" />
          </el-select>
        </el-form-item>
        <el-form-item v-if="activeTab === 'student'" label="所属楼栋" prop="buildingId">
          <el-select v-model="form.buildingId" style="width: 100%" placeholder="请选择宿生所属楼栋">
            <el-option v-for="item in buildingOptions" :key="item.id" :label="item.name" :value="item.id" />
          </el-select>
        </el-form-item>
        <template v-if="activeTab === 'manager'">
          <el-form-item label="管理范围" prop="scopeType">
            <el-select v-model="form.scopeType" style="width: 100%" :disabled="!['admin', 'dorm_manager'].includes(form.role)" @change="handleScopeChange">
              <el-option v-if="form.role !== 'dorm_manager'" label="全院" value="global" />
              <el-option v-if="['admin', 'dorm_manager'].includes(form.role)" label="指定楼栋" value="building" />
            </el-select>
          </el-form-item>
          <el-form-item v-if="['admin', 'dorm_manager'].includes(form.role) && form.scopeType === 'building'" label="指定楼栋" prop="buildingId">
            <el-select v-model="form.buildingId" style="width: 100%" placeholder="请选择楼栋">
              <el-option v-for="item in buildingOptions" :key="item.id" :label="item.name" :value="item.id" />
            </el-select>
          </el-form-item>
        </template>
        <el-form-item :label="activeTab === 'student' ? '一卡通号' : '密码'" :prop="isEdit ? '' : 'password'">
          <el-input v-model="form.password" type="password" :placeholder="isEdit ? '留空则不修改' : (activeTab === 'student' ? '请输入一卡通卡号' : '请输入初始密码')" show-password />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="dialogVisible = false">取消</el-button>
        <el-button type="primary" :loading="submitLoading" :disabled="actionSubmitting" @click="handleSubmit">确定</el-button>
      </template>
    </el-dialog>

    <el-dialog append-to-body v-model="exportDialogVisible" title="选择导出字段" width="620px" :close-on-click-modal="!exportLoading">
      <p>导出当前筛选条件下的全部账号，请至少选择一个字段。</p>
      <el-checkbox-group v-model="selectedExportFields" class="field-picker"><el-checkbox v-for="field in exportColumns" :key="field.key" :value="field.key">{{ field.header }}</el-checkbox></el-checkbox-group>
      <template #footer><el-button :disabled="exportLoading" @click="exportDialogVisible = false">取消</el-button><el-button type="primary" :loading="exportLoading" @click="doExport">导出全部筛选结果</el-button></template>
    </el-dialog>
    <el-dialog append-to-body v-model="importDialogVisible" :title="activeTab === 'student' ? '导入宿生账号' : '导入管理账号'" width="620px">
      <p>选择需要导入的字段；必填字段不可取消。每次最多100个账号。</p>
      <el-checkbox-group v-model="selectedImportFields" class="field-picker" :disabled="importLoading || !!importResult"><el-checkbox v-for="field in importFields" :key="field.key" :value="field.key" :disabled="field.required">{{ field.header }}{{ field.required ? '（必填）' : '' }}</el-checkbox></el-checkbox-group>
      <el-button class="reselect-button" @click="downloadImportTemplate">下载所选字段模板</el-button>
      <el-upload ref="uploadRef" action="" :auto-upload="false" :on-change="handleFileChange" :on-remove="handleFileRemove" accept=".xlsx,.xls" :limit="1">
        <el-button type="primary">选择Excel文件</el-button>
        <template #tip>
          <div class="upload-tip">
            {{ activeTab === 'student'
              ? '宿生模板：账号（学号）、姓名、密码（一卡通卡号）、楼栋、电话。'
              : '管理账号模板：账号、姓名、密码、角色、管理范围（全院/指定楼栋）、楼栋、电话。辅导员和导生会会长团固定为全院。' }}
          </div>
        </template>
      </el-upload>
      <div v-if="importResult" class="import-result">
        <el-alert
          :title="`导入完成：成功 ${importResult.successCount} 个，失败 ${importResult.failCount} 个`"
          :type="importFailures.length ? 'warning' : 'success'"
          :closable="false"
          show-icon
        >
          <template #default>成功项已保存，无需重复导入。</template>
        </el-alert>
        <div v-if="importFailures.length" class="import-failures">
          <div class="failure-heading">以下账号需要修改后重新导入</div>
          <div v-for="failure in importFailures" :key="`${failure.rowNumber}-${failure.username}`" class="failure-row">
            <span>第 {{ failure.rowNumber }} 行</span>
            <span>{{ failure.username || '未填写账号' }}</span>
            <span>{{ failure.reason }}</span>
          </div>
          <el-button class="reselect-button" @click="clearImportSelection">清空并重新选择</el-button>
        </div>
      </div>
      <template #footer>
        <el-button @click="importDialogVisible = false">取消</el-button>
        <el-button type="primary" :loading="importLoading" :disabled="actionSubmitting || !!importResult" @click="doImport">确认导入</el-button>
      </template>
    </el-dialog>
  </PageShell>
</template>

<script setup>
import { ref, reactive, onMounted, onBeforeUnmount, computed, watch } from 'vue'
import { getList, create, update, remove, archive, restore, saveRows, batchAction } from '@/api/account'
import { getBuildings } from '@/api/room'
import { ElMessage, ElMessageBox } from 'element-plus'
import { useUserStore } from '@/store/user'
import PageShell from '@/components/admin/PageShell.vue'
import ListToolbar from '@/components/admin/ListToolbar.vue'
import { createActionLock, runLockedConfirmedAction } from '@/utils/approvalState'
import { createLatestRequest } from '@/utils/latestRequest'
import { exportXlsx, fetchAllPages } from '@/utils/exportXlsx'
import { profileFields, emptyProfile, accountImportFields, accountExportFields, normalizeSelectedAccountRows, createAccountTemplate, readAccountSpreadsheet } from '@/utils/accountSpreadsheet'
import { downloadImportWorkbook } from '@/utils/importTemplate'
import { studentColumns } from '@/utils/accountColumns'

function formatAccountTime(value){if(!value)return '暂无记录';const text=String(value);const date=new Date(/(Z|[+-]\d{2}:?\d{2})$/.test(text)?text:text.replace(' ','T')+'+08:00');return isFinite(date.getTime())?new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false}).format(date):'暂无记录'}
const userStore = useUserStore()
const currentRole = computed(() => userStore.userInfo?.role || 'admin')
const activeTab = ref('student')
const loading = ref(false)
const submitLoading = ref(false)
const tableData = ref([])
const dialogVisible = ref(false)
const isEdit = ref(false)
const formRef = ref(null)
const importDialogVisible = ref(false)
const importLoading = ref(false)
const uploadRef = ref(null)
const importResult = ref(null)
const actionSubmitting = ref(false)
const actionLock = createActionLock()
const accountRequest = createLatestRequest()
const buildingOptions = ref([])
let importFile = null
const importFailures = computed(() => (importResult.value?.results || []).filter(item => item.status === 'failed'))

const filters = reactive({ keyword: '', role: '', status: '' })
const pagination = reactive({ page: 1, pageSize: 10, total: 0 })
const form = reactive({ ...emptyProfile(), id: null, username: '', realName: '', password: '', phone: '', role: 'student', scopeType: 'global', buildingId: null })
const isEditingCurrentAccount = computed(() => isEdit.value && String(form.id) === `admin-${userStore.userInfo?.id}`)

const roleMap = {
  dorm_manager: { label: '宿管', type: 'warning' },
  super_admin: { label: '导生会会长团', type: 'danger' },
  admin: { label: '导生管理员', type: '' },
  counselor: { label: '辅导员', type: 'success' },
  student: { label: '宿生', type: 'info' }
}

const statusMap = {
  deleted: { label: '已删除', type: 'info' },
  active: { label: '正常', type: 'success' },
  disabled: { label: '停用', type: 'danger' },
  inactive: { label: '停用', type: 'danger' },
  banned: { label: '封禁', type: 'danger' },
  restricted: { label: '预约受限', type: 'warning' }
}

const roleOptions = computed(() => {
  if (activeTab.value === 'student') return [{ label: '宿生', value: 'student' }]
  const all = [
    { label: '宿管', value: 'dorm_manager' },
    { label: '导生会会长团', value: 'super_admin' },
    { label: '导生管理员', value: 'admin' },
    { label: '辅导员', value: 'counselor' }
  ]
  if (currentRole.value === 'super_admin') return all
  if (currentRole.value === 'counselor') return all.filter(r => r.value === 'admin')
  return []
})

// 状态下拉随当前 Tab 变化：仅宿生账号存在「受限」状态。
const statusOptions = computed(() => {
  const options = [
    { label: '正常', value: 'active' },
    { label: '停用/封禁', value: 'inactive' },
    { label: '回收站', value: 'deleted' }
  ]
  if (activeTab.value === 'student') options.push({ label: '预约受限', value: 'restricted' })
  return options
})

// 导出文件名随当前 Tab 切换，避免宿生/管理两类数据混在一个文件名下。
const exportFileName = computed(() => (activeTab.value === 'manager' ? '导出_管理账号' : '导出_宿生账号'))

const exportColumns = computed(() => accountExportFields(activeTab.value))
const exportDialogVisible = ref(false)
const exportLoading = ref(false)
const selectedExportFields = ref([])
const importFields = computed(() => accountImportFields(activeTab.value))
const selectedImportFields = ref(importFields.value.map(field => field.key))
const tableRef = ref(null)
const selectedRows = ref([])
const batchResult = ref(null)
const batchFailures = computed(() => (batchResult.value?.results || []).filter(item => item.status === 'failed'))

function clearAccountSelection() {
  selectedRows.value = []
  tableRef.value?.clearSelection?.()
}
function canSelectAccount(row) {
  return !loading.value && !actionSubmitting.value && row.accountType === 'student' && row.status !== 'deleted' && row.role !== 'super_admin' && !isCurrentAccount(row)
}
watch(() => [activeTab.value, filters.status, filters.keyword, filters.role], clearAccountSelection, { flush: 'sync' })

async function handleBatchAction(action) {
  if (actionLock.locked || activeTab.value !== 'student' || loading.value) return
  const rows = selectedRows.value.filter(canSelectAccount).map(row => ({ ...row }))
  const label = { enable: '启用', disable: '停用', archive: '删除' }[action]
  if (!label || !rows.length) return ElMessage.warning('请先选择宿生账号')
  if (rows.length > 100) return ElMessage.warning('每次最多处理100个账号')
  await runLockedConfirmedAction(actionLock, {
    confirm: () => ElMessageBox.confirm('确认' + label + '选中的 ' + rows.length + ' 个宿生账号？' + (action === 'archive' ? '账号将移入回收站，历史记录保留。' : action === 'disable' ? '停用后无法登录，历史记录保留。' : '启用后可重新登录，预约仍受规则限制。'), '批量' + label, { type: 'warning', confirmButtonText: '确认' + label }),
    action: async () => {
      const res = await batchAction(rows.map(row => row.id), action)
      batchResult.value = { ...res.data, results: (res.data?.results || []).map(item => ({ ...item, username: rows.find(row => row.id === item.id)?.username || item.id })) }
    },
    onSuccess: () => { ElMessage[batchResult.value?.failCount ? 'warning' : 'success']('批量处理完成：成功 ' + (batchResult.value?.successCount || 0) + ' 个，失败 ' + (batchResult.value?.failCount || 0) + ' 个'); return loadData() },
    onStateChange: value => { actionSubmitting.value = value }
  })
}

const rules = computed(() => ({
  username: [{ required: true, message: activeTab.value === 'student' ? '请输入学号' : '请输入账号', trigger: 'blur' }, { max: 80, message: '学号或账号不能超过80个字符', trigger: 'blur' }],
  realName: [{ required: true, message: '请输入真实姓名', trigger: 'blur' }],
  password: [{ required: !isEdit.value, message: activeTab.value === 'student' ? '请输入一卡通卡号' : '请输入密码', trigger: 'blur' }],
  role: [{ required: true, message: '请选择角色', trigger: 'change' }],
  scopeType: [{ required: activeTab.value === 'manager', message: '请选择管理范围', trigger: 'change' }],
  buildingId: [{ required: activeTab.value === 'student' || (['admin', 'dorm_manager'].includes(form.role) && form.scopeType === 'building'), message: '请选择楼栋', trigger: 'change' }]
}))

/**
 * 列表查询参数单一来源：列表加载与导出共用，保证「导出结果 == 当前筛选视图」。
 * accountType 随当前 Tab 切换；后端 /admin/accounts 支持 keyword + role + status
 *（见 server/src/controllers/accountController.js getAccounts）。
 * @returns {{accountType: string, role: string, status: string, keyword: string}}
 */
function buildParams() {
  return {
    accountType: activeTab.value === 'manager' ? 'manager' : 'student',
    role: activeTab.value === 'student' ? 'student' : (filters.role || ''),
    status: filters.status || '',
    keyword: filters.keyword || ''
  }
}

async function loadData() {
  clearAccountSelection()
  loading.value = true
  const params = {
    ...buildParams(),
    page: pagination.page,
    pageSize: pagination.pageSize
  }
  return accountRequest.run(getList(params), res => {
    tableData.value = res.data?.list || []
    pagination.total = res.data?.total || 0
    loading.value = false
  }, () => {
    loading.value = false
  })
}

// 状态/角色/关键词变更后回到第 1 页再查询（服务端筛选）
function onSearch() {
  pagination.page = 1
  loadData()
}

function handleTabChange() {
  filters.role = ''
  filters.status = ''
  pagination.page = 1
  dialogVisible.value = false
  resetForm()
  batchResult.value = null
  importDialogVisible.value = false
  exportDialogVisible.value = false
  clearImportSelection()
  loadData()
}

function resetFilters() {
  filters.keyword = ''
  filters.role = ''
  filters.status = ''
  pagination.page = 1
  loadData()
}

/**
 * 导出当前筛选条件下的全量账号。
 * 后端 paginationRules 限制 pageSize<=100，且 accountController 内 paginateRows 二次
 * Math.min(100, pageSize) 钳制，故必须按页循环拉取，不能一次性请求超大 pageSize（会被打回 400）。
 */
function handleExport() {
  selectedExportFields.value = exportColumns.value.map(field => field.key)
  exportDialogVisible.value = true
}
async function doExport() {
  const columns = exportColumns.value.filter(field => selectedExportFields.value.includes(field.key))
  if (!columns.length) return ElMessage.warning('请至少选择一个导出字段')
  if (exportLoading.value) return
  const params = buildParams()
  const fileName = exportFileName.value
  exportLoading.value = true
  try {
    const list = await fetchAllPages(getList, params, {
      pageSize: 100,
      maxPages: Number.MAX_SAFE_INTEGER,
      options: { silentError: true }
    })
    if (!exportXlsx(columns, list, fileName)) return
    exportDialogVisible.value = false
    ElMessage.success(`导出成功，共 ${list.length} 条`)
  } catch (e) {
    ElMessage.error('导出失败，请重试')
  } finally { exportLoading.value = false }
}

function defaultRole() {
  return activeTab.value === 'student' ? 'student' : (roleOptions.value[roleOptions.value.length - 1]?.value || 'admin')
}

function handleAdd() {
  if (actionLock.locked) return
  isEdit.value = false
  resetForm()
  dialogVisible.value = true
}

function handleEdit(row) {
  if (actionLock.locked || row.status === 'deleted') return
  resetForm()
  isEdit.value = true
  Object.assign(form, Object.fromEntries(profileFields.map(field => [field.key, row[field.key] || ''])), { id: row.id, username: row.username, realName: row.realName, phone: row.phone || '', password: '', role: row.role, scopeType: row.scopeType || 'global', buildingId: row.buildingId || null })
  dialogVisible.value = true
}

async function handleAccountAction(row, action) {
  if (isCurrentAccount(row)) return
  const actions = {
    enable: { label: '启用', impact: '启用后可重新登录；预约仍受信用和预约规则限制。', request: () => update(row.id, { status: 'active' }) },
    disable: { label: '停用', impact: '停用后无法登录，已有预约和历史记录会保留。', request: () => remove(row.id) },
    archive: { label: '删除', impact: '账号将移入回收站并无法登录，历史预约记录保留。有未结束预约时，请先处理预约。', request: () => archive(row.id) },
    restore: { label: '恢复', impact: '账号将恢复为停用状态，需要再次启用才能登录。', request: () => restore(row.id) }
  }
  const selected = actions[action]
  if (!selected) return
  await runLockedConfirmedAction(actionLock, {
    confirm: () => ElMessageBox.confirm('确认' + selected.label + '账号“' + row.username + '”？' + selected.impact, selected.label + '账号', { type: 'warning', confirmButtonText: '确认' + selected.label }),
    action: selected.request,
    onSuccess: () => {
      ElMessage.success(action === 'restore' ? '已恢复为停用状态，可在停用/封禁列表中启用' : '已' + selected.label)
      return loadData()
    },
    onStateChange: value => { actionSubmitting.value = value }
  })
}

function isCurrentAccount(row) {
  return row.accountType === 'manager' && Number(row.rawId) === Number(userStore.userInfo?.id)
}

function resetForm() {
  Object.assign(form, { ...emptyProfile(), id: null, username: '', realName: '', password: '', phone: '', role: defaultRole(), scopeType: 'global', buildingId: null })
  formRef.value?.clearValidate()
}

function handleRoleChange(role) {
  if (role === 'dorm_manager') { Object.assign(form, { scopeType: 'building', buildingId: null }); return }
  if (role !== 'admin') Object.assign(form, { scopeType: 'global', buildingId: null })
}

function handleScopeChange(scopeType) {
  if (scopeType === 'global') form.buildingId = null
}

async function handleSubmit() {
  const token = actionLock.acquire()
  if (!token) return
  actionSubmitting.value = true
  const submittedForm = { ...form }
  const editing = isEdit.value
  const editingSelf = isEditingCurrentAccount.value
  const accountTab = activeTab.value
  try {
    const valid = await formRef.value.validate().catch(() => false)
    if (!valid) return
    submitLoading.value = true
    if (editing) {
      const data = { ...Object.fromEntries(profileFields.map(field => [field.key, submittedForm[field.key]])), realName: submittedForm.realName, phone: submittedForm.phone, scopeType: submittedForm.scopeType, buildingId: submittedForm.buildingId }
      if (!editingSelf) {
        data.role = submittedForm.role
        data[accountTab === 'student' ? 'studentNo' : 'username'] = submittedForm.username.trim()
      }
      if (submittedForm.password) data[accountTab === 'student' ? 'cardNo' : 'password'] = submittedForm.password
      await update(submittedForm.id, data)
      ElMessage.success('更新成功')
    } else {
      await create({ ...Object.fromEntries(profileFields.map(field => [field.key, submittedForm[field.key]])), accountType: accountTab, username: submittedForm.username, realName: submittedForm.realName, ...(accountTab === 'student' ? {cardNo:submittedForm.password} : {password:submittedForm.password}), phone: submittedForm.phone, role: submittedForm.role, scopeType: submittedForm.scopeType, buildingId: submittedForm.buildingId })
      ElMessage.success('创建成功')
    }
    dialogVisible.value = false
    loadData()
  } catch (e) {
    // handled by interceptor
  } finally {
    submitLoading.value = false
    actionSubmitting.value = false
    actionLock.release(token)
  }
}

function handleImport() {
  selectedImportFields.value = importFields.value.map(field => field.key)
  importDialogVisible.value = true
  clearImportSelection()
}

function handleFileChange(file) {
  importFile = file.raw
  importResult.value = null
}

function handleFileRemove() {
  importFile = null
  importResult.value = null
}

function clearImportSelection() {
  importFile = null
  importResult.value = null
  uploadRef.value?.clearFiles()
}

async function downloadImportTemplate() {
  try {
    const XLSX = await import('xlsx')
    await downloadImportWorkbook(XLSX,createAccountTemplate(XLSX, activeTab.value, selectedImportFields.value,{buildings:buildingOptions.value}), (activeTab.value === 'student' ? '宿生' : '管理') + '账号导入模板.xlsx')
  } catch (error) { ElMessage.error('模板下载失败，请重试') }
}

async function doImport() {
  const token = actionLock.acquire()
  if (!token) return
  actionSubmitting.value = true
  if (!importFile) {
    ElMessage.warning('请选择Excel文件')
    actionSubmitting.value = false
    actionLock.release(token)
    return
  }
  const selectedFile = importFile
  const accountType = activeTab.value
  const fields = [...selectedImportFields.value]
  importLoading.value = true
  try {
    const XLSX = await import('xlsx')
    const dataBuffer = await selectedFile.arrayBuffer()
    const rows = readAccountSpreadsheet(XLSX, dataBuffer)
    const normalizedRows = normalizeSelectedAccountRows(rows, accountType, fields)
    const res = await saveRows(normalizedRows)
    const data = res.data || {}
    const failures = (data.results || []).filter(item => item.status === 'failed')
    importResult.value = {
      successCount: data.successCount || 0,
      failCount: data.failCount || 0,
      results: data.results || []
    }
    if (failures.length === 0) {
      importDialogVisible.value = false
      ElMessage.success(`导入完成：成功 ${data.successCount || 0} 个`)
    } else {
      ElMessage.warning('部分账号未导入，请查看并修改失败项')
    }
    loadData()
  } catch (e) {
    ElMessage.error(e?.message || '导入失败，请检查文件后重试')
  } finally {
    importLoading.value = false
    actionSubmitting.value = false
    actionLock.release(token)
  }
}

onMounted(() => {
  loadData()
  getBuildings({ pageSize: 100 }).then(res => { buildingOptions.value = res.data?.list || res.data || [] }).catch(() => {})
})

onBeforeUnmount(() => {
  accountRequest.invalidate()
})
</script>

<style scoped>
.batch-toolbar { display: flex; gap: 10px; align-items: center; flex-wrap: wrap; margin: 12px 0; }
.field-picker { display: flex; flex-wrap: wrap; gap: 4px 16px; margin-bottom: 12px; }
.account-card :deep(.el-card__body) {
  padding-top: 12px;
}

.account-table {
  margin-top: 16px;
}

.pagination-wrap {
  display: flex;
  justify-content: flex-end;
  margin-top: 16px;
}

.form-alert {
  margin-bottom: 16px;
}

.upload-tip {
  margin-top: 8px;
  font-size: 12px;
  color: var(--jy-text-secondary, #8C8C9A);
  line-height: 1.6;
}

.import-result {
  margin-top: 16px;
}

.import-failures {
  margin-top: 12px;
  max-height: 260px;
  overflow-y: auto;
  border: 1px solid var(--jy-border, #E8E8EF);
  border-radius: 8px;
  padding: 12px;
}

.failure-heading {
  margin-bottom: 8px;
  font-weight: 700;
}

.failure-row {
  display: grid;
  grid-template-columns: 76px 140px minmax(0, 1fr);
  gap: 8px;
  padding: 8px 0;
  border-bottom: 1px solid var(--jy-border-light, #F0F0F5);
  font-size: 13px;
}

.failure-row:last-of-type {
  border-bottom: 0;
}

.reselect-button {
  margin-top: 12px;
}

.credit-score {
  color: var(--jy-success, #52C41A);
  font-weight: 700;
}

.credit-score.danger {
  color: var(--jy-danger, #FF4D4F);
}
</style>

