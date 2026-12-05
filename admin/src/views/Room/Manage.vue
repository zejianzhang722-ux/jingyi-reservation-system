<template>
  <PageShell
    title="功能房管理"
    eyebrow="空间管理"
    description="统一维护功能房信息、开放状态和座位；座位调整可在确认无误后一次保存。"
  >
    <template #actions>
      <el-button @click="openImport">批量导入</el-button>
      <el-button type="primary" @click="handleAdd">
        <el-icon><Plus /></el-icon>新增功能房
      </el-button>
    </template>

    <el-row :gutter="16">
      <el-col :xs="24" :sm="8">
        <MetricCard label="房间总数" :value="pagination.total" caption="当前筛选范围内" icon="OfficeBuilding" tone="primary" />
      </el-col>
      <el-col :xs="24" :sm="8">
        <MetricCard label="开放中" :value="openCount" caption="本页开放空间" icon="CircleCheck" tone="success" />
      </el-col>
      <el-col :xs="24" :sm="8">
        <MetricCard label="维护/关闭" :value="inactiveCount" caption="本页不可预约空间" icon="Warning" tone="warning" />
      </el-col>
    </el-row>

    <ListToolbar
      v-model:status="filters.status"
      v-model:keyword="filters.keyword"
      :status-options="statusOptions"
      status-placeholder="状态"
      keyword-placeholder="搜索名称/描述"
      export-file-name="导出_功能房列表"
      @search="onSearch"
      @reset="resetFilters"
      @export="handleExport"
    >
      <el-select v-model="filters.type" placeholder="类型" clearable style="width: 180px" @change="onSearch">
        <el-option v-for="item in roomTypeOptions" :key="item.value" :label="item.label" :value="item.value" />
      </el-select>
      <el-select v-model="filters.buildingId" placeholder="楼栋" clearable style="width: 160px" @change="onSearch">
        <el-option v-for="b in buildingOptions" :key="b.id" :label="b.name" :value="b.id" />
      </el-select>
    </ListToolbar>

    <el-alert v-if="loadError && tableData.length" :title="loadError" type="warning" show-icon :closable="false" class="load-alert" />

    <el-card shadow="never">
      <AsyncState preserve-content
        :loading="loading"
        :error="!!loadError && !tableData.length"
        :empty="!loading && !loadError && !tableData.length"
        empty-description="暂无符合条件的功能房"
        @retry="loadData"
      >
        <template #empty-action>
          <el-button type="primary" @click="resetFilters">重置筛选</el-button>
        </template>

        <admin-data-table table-key="room.manage.0" remote-source="/admin/rooms" :reload="onSearch" :data="tableData" stripe>
          <el-table-column prop="name" label="名称" min-width="150"><template #default="{row}"><el-button link type="primary" @click="openRoomPanel(row,'base')">{{row.name}}</el-button></template></el-table-column>
          <el-table-column prop="type" label="类型" width="130">
            <template #default="{ row }">
              <el-tag size="small">{{ typeLabels[row.type] || '类型待确认' }}</el-tag>
            </template>
          </el-table-column>
          <el-table-column prop="building_name" label="楼栋" width="110" :formatter="$formatAdminCell" />
          <el-table-column prop="floor" label="楼层" width="80" :formatter="$formatAdminCell" />
          <el-table-column prop="capacity" label="容量" width="90" :formatter="$formatAdminCell" />
          <el-table-column prop="status" label="状态" width="150">
            <template #default="{ row }">
              <el-tag :type="statusMap[row.status]?.type || 'info'" size="small">{{ statusMap[row.status]?.label || '状态待确认' }}</el-tag>
            </template>
          </el-table-column>
          <el-table-column prop="description" label="描述" min-width="180" show-overflow-tooltip :formatter="$formatAdminCell" />
          <el-table-column label="操作" width="300" fixed="right">
            <template #default="{ row }">
              <el-button type="primary" size="small" link @click="handleEdit(row)">编辑</el-button>
              <el-button type="primary" size="small" link @click="handleStatus(row)">调整状态</el-button><el-button type="success" size="small" link @click="openRoomPanel(row, 'seats')">座位</el-button><el-button type="primary" size="small" link @click="openRoomPanel(row, 'rules')">开放规则</el-button>
              <el-button type="danger" size="small" link @click="handleDelete(row)">删除</el-button>
            </template>
          </el-table-column>
        </admin-data-table>

        <div v-if="tableData.length" class="pagination-wrap">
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
      </AsyncState>
    </el-card>

    <el-dialog append-to-body v-model="panelVisible" :title="panelRoom.name + ' · 功能房详情'" width="min(1100px,94vw)" destroy-on-close><RoomDetailPanel v-if="panelVisible" :room-id="panelRoom.id" :initial-tab="panelKind" @edit="handleEdit" @status="handleStatus" /></el-dialog>
    <el-dialog append-to-body v-model="statusVisible" title="调整空间状态" width="620px">
      <el-alert title="定时安排仅影响指定时段；冲突预约将取消并通知。" type="info" :closable="false" />
      <el-form label-width="110px" style="margin-top:20px">
        <el-form-item label="调整方式"><el-radio-group v-model="statusForm.mode"><el-radio value="base">长期（全部时间段）</el-radio><el-radio value="timed">定时调整</el-radio></el-radio-group></el-form-item>
        <el-form-item label="状态"><el-select v-model="statusForm.status"><el-option v-for="(item,key) in statusMap" :key="key" :label="item.label" :value="key" /></el-select></el-form-item>
        <el-form-item v-if="statusForm.mode === 'timed'" label="重复方式"><el-radio-group v-model="statusForm.repeat"><el-radio value="once">仅一次</el-radio><el-radio value="weekly">每周重复</el-radio></el-radio-group></el-form-item><el-form-item v-if="statusForm.mode === 'timed' && statusForm.repeat === 'weekly'" label="每周几"><el-checkbox-group v-model="statusForm.weekdays"><el-checkbox v-for="day in weekdayOptions" :key="day.value" :value="day.value">{{day.label}}</el-checkbox></el-checkbox-group><p>在起止日期范围内，每个选中星期按所填每日开始和结束时间执行，不跨夜。</p></el-form-item><el-form-item v-if="statusForm.mode === 'timed'" :label="statusForm.repeat === 'weekly' ? '有效日期及每日时间' : '起止时间'"><el-date-picker v-model="statusForm.range" type="datetimerange" value-format="YYYY-MM-DD HH:mm" format="YYYY-MM-DD HH:mm" start-placeholder="开始日期、时间" end-placeholder="结束日期、时间" /></el-form-item>
      </el-form>
      <p>长期状态：{{ statusMap[statusRoom.baseStatus]?.label }}</p><p v-if="!statusRows.length">暂无定时安排</p>
      <el-alert title="维护或暂停开放的安排若与已有预约冲突，将自动取消冲突预约并通知预约人，不扣信用分。" type="warning" :closable="false" show-icon />
      <div v-for="(row,index) in statusRows" :key="row.startAt" style="margin:12px 0"><el-tag>{{ statusMap[row.status]?.label }}</el-tag><p v-if="row.repeat === 'weekly'">每周 {{(row.weekdays || []).map(day=>weekdayOptions.find(item=>item.value===day)?.label).join('、')}}，在以下范围内按每日时间重复</p><p>{{ $formatAdminTime(row.startAt) }} 至 {{ $formatAdminTime(row.endAt) }}</p><el-button :disabled="statusSaving" @click="editStatus(index)">编辑安排</el-button><el-button :disabled="statusSaving" @click="cancelStatus(index)">取消安排</el-button></div>
      <template #footer><el-button :disabled="statusSaving" @click="statusVisible=false">关闭</el-button><el-button type="primary" :loading="statusSaving" @click="saveStatus">保存</el-button></template>
    </el-dialog>
    <el-dialog append-to-body v-model="statusPreviewVisible" title="确认安排与受影响预约" width="min(850px,94vw)" :close-on-click-modal="!statusSaving" :show-close="!statusSaving">
      <el-alert :title="'将自动取消 '+statusPreview.total+' 条冲突预约，释放名额，不扣信用分；同时生成站内通知及微信推送。'" type="warning" :closable="false" show-icon />
      <p>以下为当前核对结果。确认前若预约发生变化，会要求重新预览。</p>
      <el-table :data="statusPreview.list" max-height="360">
        <el-table-column prop="userName" label="预约人" width="110"/><el-table-column prop="date" label="日期" width="110"/>
        <el-table-column label="时段" width="120"><template #default="{row}">{{row.startTime}}—{{row.endTime}}</template></el-table-column><el-table-column prop="reason" label="通知内容" min-width="300"/>
      </el-table>
      <p v-if="!statusPreview.total">当前没有冲突预约；后续提交仍会再次核对。</p>
      <template #footer><el-button :disabled="statusSaving" @click="statusPreviewVisible=false">返回修改</el-button><el-button type="primary" :loading="statusSaving" @click="confirmStatus">确认保存并通知</el-button></template>
    </el-dialog>
    <el-dialog append-to-body v-model="importVisible" title="批量导入功能房" width="760px" :close-on-click-modal="!importSaving" :close-on-press-escape="!importSaving" :show-close="!importSaving">
      <el-alert title="下载模板后，在“房间导入”工作表填写；每次最多100行。导入不会自动创建座位。" type="info" :closable="false" show-icon />
      <div class="import-actions">
        <el-button :disabled="importSaving" @click="downloadImportTemplate">下载空白模板</el-button>
        <label class="import-file">选择已填写的Excel<input ref="importFileInput" type="file" accept=".xlsx" :disabled="importSaving" @change="readImportFile" /></label>
      </div>
      <p v-if="importFileName">{{ importFileName }}：已检查 {{ importPreflight.length }} 行，{{ importRows.length }} 行可导入</p>
      <el-alert v-if="importError" :title="importError" type="error" :closable="false" show-icon />
      <el-table v-if="importPreflight.length&&!importResults.length" :data="importPreflight" max-height="280">
        <el-table-column prop="rowNumber" label="原表行号" width="100"/><el-table-column label="预检结果" width="110"><template #default="{row}"><el-tag :type="row.status==='valid'?'success':'danger'">{{row.status==='valid'?'通过':'需修正'}}</el-tag></template></el-table-column><el-table-column prop="reason" label="说明"/>
      </el-table>
      <admin-data-table table-key="room.manage.1" v-if="importRows.length && !importResults.length" :data="importRows" max-height="280">
        <el-table-column prop="rowNumber" label="原表行号" width="90" />
        <el-table-column prop="roomNumber" label="房间号" width="120" />
        <el-table-column prop="name" label="生成的房间名称" />
        <el-table-column prop="type" label="类型"><template #default="{row}">{{ typeLabels[row.type] }}</template></el-table-column>
        <el-table-column prop="capacity" label="容量" width="90" />
      </admin-data-table>
      <p v-if="importResults.length">成功 {{ importResults.filter(row => row.status === 'success').length }} 行，失败 {{ importResults.filter(row => row.status !== 'success').length }} 行。成功的房间不会再次提交；失败行请修改表格后重新选择文件。</p>
      <admin-data-table table-key="room.manage.2" v-if="importResults.length" :data="importResults" max-height="280">
        <el-table-column prop="rowNumber" label="原表行号" width="90" />
        <el-table-column prop="status" label="结果" width="90"><template #default="{row}">{{row.status === 'success' ? '成功' : '失败'}}</template></el-table-column>
        <el-table-column prop="reason" label="说明" />
      </admin-data-table>
      <template #footer><el-button :disabled="importSaving" @click="importVisible=false">关闭</el-button><el-button type="primary" :loading="importSaving" :disabled="!importRows.length || importSubmitted" @click="submitImport">确认导入</el-button></template>
    </el-dialog>
    <RoomCreateWizard v-model="createVisible" :room-type-options="roomTypeOptions" :building-options="buildingOptions" @created="loadData"/>
    <el-dialog append-to-body v-model="dialogVisible" :title="isEdit ? '编辑功能房' : '新增功能房'" width="620px" @close="resetForm">
      <el-form ref="formRef" :model="form" :rules="rules" label-width="100px">
        <el-form-item label="名称" prop="name">
          <el-input v-model="form.name" placeholder="请输入功能房名称" />
        </el-form-item>
        <el-form-item label="类型" prop="type">
          <el-select v-model="form.type" placeholder="请选择类型" style="width: 100%">
            <el-option v-for="item in roomTypeOptions" :key="item.value" :label="item.label" :value="item.value" />
          </el-select>
        </el-form-item>
        <el-form-item label="楼栋" prop="buildingId">
          <el-select v-model="form.buildingId" placeholder="请选择楼栋" style="width: 100%">
            <el-option v-for="b in buildingOptions" :key="b.id" :label="b.name" :value="b.id" />
          </el-select>
        </el-form-item>
        <el-row :gutter="12">
          <el-col :span="12">
            <el-form-item label="楼层" prop="floor">
              <el-input-number v-model="form.floor" :min="1" :max="30" style="width: 100%" />
            </el-form-item>
          </el-col>
          <el-col :span="12">
            <el-form-item label="容量" prop="capacity">
              <el-input-number v-model="form.capacity" :min="1" :max="500" style="width: 100%" />
            </el-form-item>
          </el-col>
        </el-row>
        <el-form-item label="开放时段" prop="openStartTime"><el-time-picker v-model="form.openStartTime" format="HH:mm" value-format="HH:mm" placeholder="开放时间" :clearable="false" /><span class="time-range-divider">至</span><el-time-picker v-model="form.openEndTime" format="HH:mm" value-format="HH:mm" placeholder="关闭时间" :clearable="false" /></el-form-item>
        <el-form-item label="状态" prop="status">
          <el-select v-model="form.status" style="width: 100%">
            <el-option label="开放" value="open" />
            <el-option label="关闭" value="closed" />
            <el-option label="维护中" value="maintenance" />
            <el-option label="联系辅导员预约" value="counselor_only" />
          </el-select>
        </el-form-item>
        <el-form-item label="描述">
          <el-input v-model="form.description" type="textarea" :rows="3" placeholder="请输入描述" />
        </el-form-item>
        <el-form-item label="设施设备">
          <el-checkbox-group v-model="form.facilities">
            <el-checkbox label="projector" value="projector">投影仪</el-checkbox>
            <el-checkbox label="whiteboard" value="whiteboard">白板</el-checkbox>
            <el-checkbox label="aircon" value="aircon">空调</el-checkbox>
            <el-checkbox label="wifi" value="wifi">WiFi</el-checkbox>
            <el-checkbox label="power" value="power">电源插座</el-checkbox>
          </el-checkbox-group>
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="dialogVisible = false">取消</el-button>
        <el-button type="primary" :loading="submitLoading" @click="handleSubmit">确定</el-button>
      </template>
    </el-dialog>

    <el-dialog append-to-body v-model="seatDialogVisible" :title="'座位编辑 - ' + seatRoomName" width="860px" @close="revertSeatChanges">
      <div class="seat-toolbar">
        <div>
          <div class="seat-title">共 {{ seatList.length }} 个座位</div>
          <div class="seat-tip">新增、删除和状态调整需要点击“保存座位变更”才会提交。</div>
        </div>
        <div class="seat-actions">
          <el-button size="small" @click="addSeat">添加座位</el-button>
          <el-button size="small" @click="revertSeatChanges" :disabled="!seatDirty">撤销变更</el-button>
          <el-button type="primary" size="small" :loading="seatSaving" :disabled="!seatDirty" @click="saveSeatChanges">保存座位变更</el-button>
        </div>
      </div>

      <div class="seat-grid" v-if="seatList.length">
        <div v-for="(seat, index) in seatList" :key="seat.localKey" class="seat-card" :class="seat.status">
          <div class="seat-card-head">
            <el-input v-model="seat.seat_number" size="small" @change="markSeatDirty" />
            <el-button type="danger" size="small" link @click="removeSeat(index)">删除</el-button>
          </div>
          <div class="seat-card-body">
            <el-select v-model="seat.status" size="small" @change="markSeatDirty">
              <el-option label="可用" value="available" />
              <el-option label="停用" value="disabled" />
              <el-option label="维护中" value="maintenance" />
            </el-select>
            <el-switch v-model="seat.has_power" :active-value="1" :inactive-value="0" size="small" active-text="电源" @change="markSeatDirty" />
          </div>
        </div>
      </div>
      <el-empty v-else description="暂无座位，可点击添加座位" />
    </el-dialog>
  </PageShell>
</template>

<script setup>
import { ref, reactive, computed, onMounted, onBeforeUnmount, watch } from 'vue'
import RoomDetailPanel from './RoomDetailPanel.vue'
import { useUserStore } from '@/store/user'
import { readListContext,saveListContext } from '@/utils/listContext'
import SeatManage from './SeatManage.vue'
import RulesConfig from './RulesConfig.vue'
import RoomCreateWizard from './RoomCreateWizard.vue'
const createVisible=ref(false)
const panelVisible=ref(false),panelRoom=ref({}),panelKind=ref('')
function openRoomPanel(row,kind){panelRoom.value=row;panelKind.value=kind;panelVisible.value=true}
import { useRouter } from 'vue-router'
const router = useRouter()
import { getList, create, update, deleteRoom, getBuildings, updateSeat, deleteSeat, createSeats, importRooms, previewImportRooms } from '@/api/room'
import { downloadRoomImportTemplate, previewRoomImportWorkbook } from '@/utils/roomImport'
import request from '@/utils/request'
import { ElMessage, ElMessageBox } from 'element-plus'
import PageShell from '@/components/admin/PageShell.vue'
import MetricCard from '@/components/admin/MetricCard.vue'
import AsyncState from '@/components/admin/AsyncState.vue'
import ListToolbar from '@/components/admin/ListToolbar.vue'
import { createLatestRequestCoordinator } from '@/utils/latestRequest'
import { exportXlsx, fetchAllPages } from '@/utils/exportXlsx'

const statusVisible = ref(false), statusSaving = ref(false), statusRows = ref([]), statusRoom = ref({})
const statusPreviewVisible=ref(false),statusPreview=ref({total:0,list:[]}),statusBody=ref(null)
const editingSchedule=ref(-1)
function editStatus(index){editingSchedule.value=index;const row=statusRows.value[index];Object.assign(statusForm,{mode:"timed",status:row.status,range:[row.startAt,row.endAt],repeat:row.repeat||'once',weekdays:[...(row.weekdays||[])]})}
const weekdayOptions=[1,2,3,4,5,6,0].map(value=>({value,label:'周'+['日','一','二','三','四','五','六'][value]}))
const statusForm = reactive({ mode: 'base', status: 'open', range: [], repeat:'once',weekdays:[1,2,3,4,5] })
async function handleStatus(row) {
  const { getDetail } = await import('@/api/room')
  statusRoom.value = (await getDetail(row.id)).data
  statusRows.value = statusRoom.value.statusSchedules || []
  Object.assign(statusForm, { mode: 'base', status: statusRoom.value.baseStatus || 'open', range: [],repeat:'once',weekdays:[1,2,3,4,5] })
  editingSchedule.value=-1
  statusVisible.value = true
}
async function saveStatus() {
  if (statusSaving.value) return
  if (statusForm.mode === 'timed' && (!statusForm.range?.length || statusForm.range[0] >= statusForm.range[1])) return ElMessage.warning('请选择有效起止时间')
  if(statusForm.mode==='timed'&&statusForm.repeat==='weekly'&&(!statusForm.weekdays.length||statusForm.range[0].slice(11)>=statusForm.range[1].slice(11)))return ElMessage.warning('请选择每周日期，且每日结束时间应晚于开始时间')
  const body = statusForm.mode === 'base' ? { status: statusForm.status } : { statusSchedules: statusRows.value.filter((_,index)=>index!==editingSchedule.value).concat({ status: statusForm.status, startAt: statusForm.range[0], endAt: statusForm.range[1],...(statusForm.repeat==='weekly'?{repeat:'weekly',weekdays:[...statusForm.weekdays]}:{}) }) }
  statusSaving.value=true
  try{const res=await request.post(`/admin/rooms/${statusRoom.value.id}/status-preview`,body);statusPreview.value=res.data;statusBody.value=body;statusPreviewVisible.value=true}
  finally{statusSaving.value=false}
}
async function confirmStatus(){if(statusSaving.value||!statusBody.value)return;try{await persistStatus({...statusBody.value,previewToken:statusPreview.value.previewToken});statusPreviewVisible.value=false}catch(error){if(error.response?.status===409)statusPreviewVisible.value=false}}
async function cancelStatus(index) {
  if (statusSaving.value) return
  await ElMessageBox.confirm('取消后，这个时段按长期状态执行。', '取消定时安排')
  await persistStatus({ statusSchedules: statusRows.value.filter((_, i) => i !== index) })
}
async function persistStatus(body) {
  statusSaving.value = true
  try { await update(statusRoom.value.id, body); ElMessage.success('已保存'); statusVisible.value = false; await loadData() }
  finally { statusSaving.value = false }
}
const loading = ref(false)
const loadError = ref('')
const submitLoading = ref(false)
const tableData = ref([])
const buildingOptions = ref([])
const dialogVisible = ref(false)
const isEdit = ref(false)
const formRef = ref(null)

const roomTypeOptions = [
  { label: '自习室', value: 'study_room' },
  { label: '研讨室', value: 'seminar_room' },
  { label: '影音室', value: 'media_room' },
  { label: '备赛间', value: 'competition_room' },
  { label: '路演空间', value: 'roadshow_space' },
  { label: '舞蹈室', value: 'dance_room' },
  { label: '阅览室', value: 'reading_room' },
  { label: '多功能厅', value: 'multi_purpose_hall' },
  { label: '学业辅导中心', value: 'study_center' },
  { label: '生涯发展咨询室', value: 'career_center' },
  { label: '求职就业工作室', value: 'job_studio' },
  { label: '创新工作坊', value: 'innovation_workshop' },
  { label: '党团活动室', value: 'party_room' },
  { label: '国防教育工作室', value: 'national_defense_studio' },
  { label: '导师交流室', value: 'mentor_room' },
  { label: '心理咨询室', value: 'psychology_room' },
  { label: '团员模范岗', value: 'tutor' },
  { label: '资料室', value: 'data_room' },
  { label: '其他空间', value: 'other' }
]

const typeLabels = roomTypeOptions.reduce((map, item) => ({ ...map, [item.value]: item.label }), {shared_space:'研讨室'})
const statusMap = { open: { label: '开放', type: 'success' }, closed: { label: '关闭', type: 'info' }, maintenance: { label: '维护中', type: 'danger' }, counselor_only: { label: '联系辅导员预约', type: 'warning' } }

// 列表工具条的状态下拉（后端 GET /admin/rooms 原生支持 status 筛选）
const statusOptions = [
  { label: '开放', value: 'open' },
  { label: '关闭', value: 'closed' },
  { label: '维护中', value: 'maintenance' },
  { label: '联系辅导员预约', value: 'counselor_only' }
]

// 导出列：与表格展示字段一一对应，枚举用页面既有 label map 映射
const exportColumns = [
  { header: '名称', key: 'name' },
  { header: '类型', key: 'type', formatter: row => typeLabels[row.type] || '类型待确认' },
  { header: '楼栋', key: 'building_name' },
  { header: '楼层', key: 'floor' },
  { header: '容量', key: 'capacity' },
  { header: '状态', key: 'status', formatter: row => statusMap[row.status]?.label || '状态待确认' },
  { header: '描述', key: 'description' }
]

const filters = reactive({ keyword: '', type: '', buildingId: '', status: '' })
const pagination = reactive({ page: 1, pageSize: 10, total: 0 })
const user=useUserStore(),contextKey=`jingyi.room.list.v1.${user.userInfo?.id||user.userInfo?.username||'anonymous'}`
const previousContext=readListContext(window.sessionStorage,contextKey,{filters:{...filters},page:1,pageSize:10})
Object.assign(filters,previousContext.filters);pagination.page=previousContext.page;pagination.pageSize=previousContext.pageSize
watch([filters,pagination],()=>saveListContext(window.sessionStorage,contextKey,{...filters},pagination),{deep:true})
const importVisible=ref(false),importSaving=ref(false),importRows=ref([]),importResults=ref([]),importError=ref(''),importFileName=ref(''),importSubmitted=ref(false),importFileInput=ref(null)
const importPreflight=ref([])
let importReadVersion=0
function openImport() {
  importReadVersion++
  importRows.value=[];importResults.value=[];importError.value='';importFileName.value='';importSubmitted.value=false
  importPreflight.value=[]
  if(importFileInput.value)importFileInput.value.value=''
  importVisible.value=true
}
async function downloadImportTemplate(){try{await loadBuildings();if(!buildingOptions.value.length)return ElMessage.warning('暂未获取楼栋信息，请刷新后重试');await downloadRoomImportTemplate({roomTypeOptions,buildings:buildingOptions.value})}catch{ElMessage.error('模板下载失败，请重试')}}
async function readImportFile(event) {
  const file=event.target.files?.[0],version=++importReadVersion
  importRows.value=[];importResults.value=[];importError.value='';importFileName.value='';importSubmitted.value=false
  importPreflight.value=[]
  if(!file)return
  try {
    if(!/\.xlsx$/i.test(file.name))throw new Error('请选择.xlsx格式的Excel文件')
    if(file.size>5*1024*1024)throw new Error('文件不能超过5MB')
    const buffer=await file.arrayBuffer()
    if(version!==importReadVersion)return
    importSaving.value=true
    const local=previewRoomImportWorkbook(buffer,{roomTypeOptions,buildings:buildingOptions.value})
    const valid=local.filter(row=>row.status==='valid').map(row=>row.row)
    const remote=valid.length?(await previewImportRooms(valid)).data.results:[]
    if(version!==importReadVersion)return
    importPreflight.value=local.map(row=>row.status==='failed'?row:remote.find(result=>result.rowNumber===row.rowNumber)||{...row,status:'failed',reason:'预检结果缺失，请重试'})
    if(importPreflight.value.some(row=>row.status!=='valid'))importError.value='请修正所有未通过的行后，重新选择文件；当前尚未导入。'
    else importRows.value=valid
    importFileName.value=file.name
  }catch(error){if(version===importReadVersion)importError.value=error.message || '文件读取失败，请使用下载的模板'}
  finally{if(version===importReadVersion)importSaving.value=false}
}
async function submitImport() {
  if(importSaving.value||importSubmitted.value||!importRows.value.length)return
  importSaving.value=true;importSubmitted.value=true;importError.value=''
  try {
    const res=await importRooms(importRows.value)
    const result=res.data
    if(!Array.isArray(result?.results)||result.results.length!==importRows.value.length||result.results.some(row=>!['success','failed'].includes(row.status)))throw new Error('导入结果不完整，请刷新列表核对后再导入，避免重复创建')
    importResults.value=result.results
    if(result.successCount>0){ElMessage.success(`已导入${result.successCount}个房间`);await loadData()}
  }catch(error){importError.value=error.response?.data?.message || error.message || '导入未完成，请刷新列表核对后重新选择文件，避免重复创建'}
  finally{importSaving.value=false}
}
const form = reactive({ id: null, name: '', type: '', buildingId: '', floor: 1, capacity: 10, openStartTime: '08:00', openEndTime: '22:00', status: 'open', description: '', facilities: [] })
const rules = {
  name: [{ required: true, message: '请输入名称', trigger: 'blur' }],
  type: [{ required: true, message: '请选择类型', trigger: 'change' }],
  buildingId: [{ required: true, message: '请选择楼栋', trigger: 'change' }],
  capacity: [{ required: true, message: '请输入容量', trigger: 'blur' }]
}

const openCount = computed(() => tableData.value.filter(item => item.status === 'open').length)
const inactiveCount = computed(() => tableData.value.filter(item => item.status !== 'open').length)

const seatDialogVisible = ref(false)
const seatRoomName = ref('')
const seatRoomId = ref(null)
const seatList = ref([])
const originalSeatList = ref([])
const removedSeatIds = ref([])
const seatDirty = ref(false)
const seatSaving = ref(false)

const roomListRequest = createLatestRequestCoordinator({
  load: params => getList(params, { silentError: true }),
  onStart: () => { loading.value = true; loadError.value = '' },
  onSuccess: res => {
    tableData.value = res.data?.list || []
    pagination.total = res.data?.total || 0
  },
  onError: () => {
    loadError.value = tableData.value.length
      ? '功能房列表加载失败，已保留上次结果，请重试'
      : '功能房列表加载失败，请重试'
  },
  onFinish: () => { loading.value = false }
})

// 列表查询参数单一来源：列表加载与导出共用，保证「导出结果 == 当前筛选视图」。
// 后端 GET /admin/rooms 原生支持 keyword / type / buildingId / status 四项筛选。
function buildParams() {
  return {
    keyword: filters.keyword,
    type: filters.type,
    buildingId: filters.buildingId,
    status: filters.status
  }
}

async function loadData() {
  return roomListRequest.run({
    ...buildParams(),
    page: pagination.page,
    pageSize: pagination.pageSize
  })
}

// 任一筛选条件变更后回到第 1 页再查询（服务端筛选）
function onSearch() {
  pagination.page = 1
  loadData()
}

function resetFilters() {
  Object.assign(filters, { keyword: '', type: '', buildingId: '', status: '' })
  pagination.page = 1
  loadData()
}

async function loadBuildings() {
  try {
    const res = await getBuildings({ pageSize: 100 })
    buildingOptions.value = res.data?.list || res.data || []
  } catch (e) {
    // Keep the last successful options visible during a transient refresh failure.
  }
}

function handleAdd() {createVisible.value=true}

function mapFacilities(row) {
  if (Array.isArray(row.facilities)) return row.facilities
  if (!row.facilities || typeof row.facilities !== 'string') return []
  const facMap = { 'WiFi': 'wifi', '电源': 'power', '电源插座': 'power', '空调': 'aircon', '投影': 'projector', '投影仪': 'projector', '白板': 'whiteboard' }
  return row.facilities.split(',').map(f => facMap[f.trim()] || f.trim()).filter(Boolean)
}

function handleEdit(row) {
  isEdit.value = true
  Object.assign(form, { id: row.id, name: row.name, type: row.type === 'shared_space' ? 'seminar_room' : row.type, buildingId: row.building_id, floor: row.floor, capacity: row.capacity, openStartTime: String(row.open_start_time || '08:00').slice(0,5), openEndTime: String(row.open_end_time || '22:00').slice(0,5), status: row.baseStatus || row.status, description: row.description || '', facilities: mapFacilities(row) })
  dialogVisible.value = true
}

function resetForm() {
  Object.assign(form, { id: null, name: '', type: '', buildingId: '', floor: 1, capacity: 10, openStartTime: '08:00', openEndTime: '22:00', status: 'open', description: '', facilities: [] })
}

async function handleSubmit() {
  if (submitLoading.value) return
  const valid = await formRef.value.validate().catch(() => false)
  if (!valid) return
  submitLoading.value = true
  try {
    if (isEdit.value) {
      await update(form.id, form)
      ElMessage.success('更新成功')
    } else {
      await create(form)
      ElMessage.success('创建成功')
    }
    dialogVisible.value = false
    loadData()
  } catch (e) {
    // handled by interceptor
  } finally {
    submitLoading.value = false
  }
}

async function handleDelete(row) {
  try {
    await ElMessageBox.confirm(`确认删除功能房“${row.name}”？删除后将移出功能房列表；如只需暂停预约，请使用“调整状态”。`, '删除功能房', { type: 'warning', confirmButtonText: '确认删除', cancelButtonText: '取消' })
    await deleteRoom(row.id)
    ElMessage.success('已删除')
    loadData()
  } catch (e) {
    // cancelled
  }
}

function normalizeSeat(row) {
  return { ...row, localKey: row.id ? 'seat-' + row.id : 'new-' + Date.now() + '-' + Math.random(), isNew: !row.id }
}

function markSeatDirty() {
  seatDirty.value = true
}

async function handleSeats(row) {
  seatRoomName.value = row.name
  seatRoomId.value = row.id
  await loadSeats(row.id)
  seatDialogVisible.value = true
}

async function loadSeats(roomId) {
  try {
    const res = await request.get('/admin/rooms/' + roomId + '/seats')
    const list = Array.isArray(res.data) ? res.data : (res.data?.data || res.data?.list || [])
    seatList.value = list.map(normalizeSeat)
    originalSeatList.value = JSON.parse(JSON.stringify(seatList.value))
    removedSeatIds.value = []
    seatDirty.value = false
  } catch (e) {
    seatList.value = []
    originalSeatList.value = []
  }
}

function addSeat() {
  const nextNum = seatList.value.length + 1
  seatList.value.push(normalizeSeat({
    seat_number: String(nextNum).padStart(2, '0'),
    row_num: Math.ceil(nextNum / 6),
    col_num: ((nextNum - 1) % 6) + 1,
    status: 'available',
    has_power: 1
  }))
  markSeatDirty()
}

function removeSeat(index) {
  const seat = seatList.value[index]
  if (seat.id) removedSeatIds.value.push(seat.id)
  seatList.value.splice(index, 1)
  markSeatDirty()
}

function revertSeatChanges() {
  seatList.value = JSON.parse(JSON.stringify(originalSeatList.value))
  removedSeatIds.value = []
  seatDirty.value = false
}

async function saveSeatChanges() {
  if (seatSaving.value) return
  seatSaving.value = true
  try {
    for (const id of removedSeatIds.value) {
      await deleteSeat(seatRoomId.value, id)
    }
    const newSeats = seatList.value.filter(seat => seat.isNew)
    if (newSeats.length) {
      await createSeats(seatRoomId.value, {
        roomId: seatRoomId.value,
        count: newSeats.length,
        startNumber: Math.max(1, seatList.value.length - newSeats.length + 1),
        rowSize: 6
      })
    }
    for (const seat of seatList.value.filter(seat => !seat.isNew && seat.id)) {
      await updateSeat(seatRoomId.value, seat.id, { seatNumber: seat.seat_number, status: seat.status, hasPower: seat.has_power })
    }
    ElMessage.success('座位变更已保存')
    await loadSeats(seatRoomId.value)
    loadData()
  } catch (e) {
    // handled by interceptor
  } finally {
    seatSaving.value = false
  }
}

// R-14：导出列只取「屏幕上已展示」的功能房字段，无 PII，不调用任何解掩码接口。
// 后端 paginationRules + controller 均限制 pageSize<=100，故按页循环拉取，禁止一次性请求超大 pageSize。
async function handleExport() {
  try {
    const list = await fetchAllPages(getList, buildParams(), {
      pageSize: 100,
      maxPages: 50,
      options: { silentError: true }
    })
    if (!exportXlsx(exportColumns, list, '导出_功能房列表')) return
    ElMessage.success(`导出成功，共 ${list.length} 条`)
  } catch (e) {
    ElMessage.error('导出失败，请重试')
  }
}

onMounted(() => {
  loadData()
  loadBuildings()
})
onBeforeUnmount(() => { roomListRequest.invalidate() })
</script>

<style scoped>
.pagination-wrap {
  display: flex;
  justify-content: flex-end;
  margin-top: 16px;
}

.load-alert {
  margin-bottom: 0;
}

.seat-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  margin-bottom: 16px;
}

.seat-title {
  font-weight: 700;
  color: var(--jy-text-primary, #1A1A2E);
}

.seat-tip {
  margin-top: 4px;
  font-size: 12px;
  color: var(--jy-text-secondary, #8C8C9A);
}

.seat-actions {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
  justify-content: flex-end;
}

.seat-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(190px, 1fr));
  gap: 12px;
  max-height: 520px;
  overflow-y: auto;
}

.seat-card {
  padding: 12px;
  border: 1px solid var(--jy-border-light, #F0F0F5);
  border-radius: 10px;
  background: #fff;
}

.seat-card.disabled,
.seat-card.maintenance {
  background: #FAFAFC;
}

.seat-card-head,
.seat-card-body {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.seat-card-body {
  margin-top: 10px;
}

.import-actions { display:flex; align-items:center; gap:16px; flex-wrap:wrap; margin:16px 0; }
.import-file { display:flex; align-items:center; gap:12px; }
</style>
