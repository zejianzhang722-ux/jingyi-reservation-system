// @vitest-environment happy-dom
import { shallowMount, flushPromises } from '@vue/test-utils'
import { beforeEach, expect, it, vi } from 'vitest'
import Account from '../Index.vue'
import * as api from '@/api/account'
import { ElMessageBox, ElMessage } from 'element-plus'
import { exportXlsx } from '@/utils/exportXlsx'
import * as XLSX from 'xlsx'
vi.mock('@/utils/exportXlsx', async importOriginal => ({ ...await importOriginal(), exportXlsx: vi.fn().mockReturnValue(true) }))
vi.mock('@/api/account', () => ({ getList: vi.fn().mockResolvedValue({ data: { list: [], total: 0 } }), create: vi.fn(), update: vi.fn(), remove: vi.fn(), archive: vi.fn(), restore: vi.fn(), saveRows: vi.fn(), batchAction: vi.fn() }))
vi.mock('@/api/room', () => ({ getBuildings: vi.fn().mockResolvedValue({ data: [] }) }))
vi.mock('@/store/user', () => ({ useUserStore: () => ({ userInfo: { id: 1, role: 'super_admin' } }) }))
vi.mock('element-plus', () => ({ ElMessage: { success: vi.fn(), error: vi.fn(), warning: vi.fn() }, ElMessageBox: { confirm: vi.fn().mockResolvedValue(true) } }))
const row = { id: 'student-2', rawId: 2, accountType: 'student', role: 'student', username: 'old', realName: '甲', status: 'disabled', buildingId: 3 }
let wrapper
beforeEach(async () => {
  vi.clearAllMocks()
  wrapper = shallowMount(Account, { global: { stubs: { ElTable: true, ElTableColumn: true, ElDialog: true, ElForm: true, PageShell: { template: '<div><slot /></div>' } }, config: { warnHandler: () => {} } } })
  await flushPromises()
})
it('sends combined inactive and recycler filters to server', () => {
  wrapper.vm.filters.status = 'inactive'
  expect(wrapper.vm.buildParams().status).toBe('inactive')
  wrapper.vm.filters.status = 'deleted'
  expect(wrapper.vm.buildParams().status).toBe('deleted')
})
it('edits student number and resets old row identity on add', async () => {
  wrapper.vm.handleEdit(row)
  wrapper.vm.form.username = 'new'
  wrapper.vm.formRef = { validate: () => Promise.resolve(true), clearValidate: vi.fn() }
  await wrapper.vm.handleSubmit()
  expect(api.update).toHaveBeenCalledWith('student-2', expect.objectContaining({ studentNo: 'new' }))
  wrapper.vm.handleAdd()
  expect(wrapper.vm.form.id).toBe(null)
  expect(wrapper.vm.form.username).toBe('')
})
it('keeps disable, archive, enable and restore distinct', async () => {
  await wrapper.vm.handleAccountAction(row, 'disable')
  expect(api.remove).toHaveBeenCalledWith(row.id)
  await wrapper.vm.handleAccountAction(row, 'archive')
  expect(api.archive).toHaveBeenCalledWith(row.id)
  await wrapper.vm.handleAccountAction(row, 'enable')
  expect(api.update).toHaveBeenCalledWith(row.id, { status: 'active' })
  await wrapper.vm.handleAccountAction({ ...row, status: 'deleted' }, 'restore')
  expect(api.restore).toHaveBeenCalledWith(row.id)
})
it('cancellation and failure never report success; current account is protected', async () => {
  ElMessageBox.confirm.mockRejectedValueOnce('cancel')
  await wrapper.vm.handleAccountAction(row, 'archive')
  expect(api.archive).not.toHaveBeenCalled()
  api.archive.mockRejectedValueOnce(new Error('blocked'))
  await wrapper.vm.handleAccountAction(row, 'archive')
  expect(ElMessage.success).not.toHaveBeenCalled()
  await wrapper.vm.handleAccountAction({ ...row, id: 'admin-1', rawId: 1, accountType: 'manager' }, 'disable')
  expect(api.remove).not.toHaveBeenCalled()
})
it('locks repeated confirmations to prevent duplicate changes', async () => {
  let finish
  ElMessageBox.confirm.mockImplementationOnce(() => new Promise(resolve => { finish = resolve }))
  const pending = wrapper.vm.handleAccountAction(row, 'archive')
  await wrapper.vm.handleAccountAction(row, 'archive')
  finish(true)
  await pending
  expect(api.archive).toHaveBeenCalledTimes(1)
})


it('keeps submitted identity stable while validation is pending', async () => {
  wrapper.vm.handleEdit(row)
  wrapper.vm.form.username = 'renamed'
  let finish
  wrapper.vm.formRef = { validate: () => new Promise(resolve => { finish = resolve }), clearValidate: vi.fn() }
  const pending = wrapper.vm.handleSubmit()
  wrapper.vm.resetForm()
  finish(true)
  await pending
  expect(api.update).toHaveBeenCalledWith(row.id, expect.objectContaining({ studentNo: 'renamed' }))
})

it('limits account and student number to the supported 80 characters', () => {
  expect(wrapper.vm.rules.username).toEqual(expect.arrayContaining([expect.objectContaining({ max: 80 })]))
})

it('saves and resets the complete personal profile', async () => {
  wrapper.vm.handleEdit({ ...row, gender: 'female', dormRoom: '0102', grade: '2026', major: '数学', email: 'a@b.cn', college: '理学院', dormBuilding: '旧楼栋' })
  wrapper.vm.formRef = { validate: () => Promise.resolve(true), clearValidate: vi.fn() }
  await wrapper.vm.handleSubmit()
  expect(api.update).toHaveBeenCalledWith(row.id, expect.objectContaining({ gender: 'female', dormRoom: '0102', grade: '2026', major: '数学', email: 'a@b.cn', college: '理学院' }))
  expect(api.update.mock.calls.at(-1)[1]).not.toHaveProperty('dormBuilding')
  wrapper.vm.handleAdd()
  expect(wrapper.vm.form.gender).toBe('')
  expect(wrapper.vm.form.dormRoom).toBe('')
})

it('confirms batch count, preserves per-account failures and clears selection on reload', async () => {
  wrapper.vm.selectedRows = [row, { ...row, id: 'student-3', username: 'other' }]
  api.batchAction.mockResolvedValueOnce({ data: { successCount: 1, failCount: 1, results: [{ id: row.id, status: 'success' }, { id: 'student-3', status: 'failed', reason: '仍有预约' }] } })
  await wrapper.vm.handleBatchAction('archive')
  expect(ElMessageBox.confirm).toHaveBeenCalledWith(expect.stringContaining('2'), expect.any(String), expect.any(Object))
  expect(api.batchAction).toHaveBeenCalledWith([row.id, 'student-3'], 'archive')
  expect(wrapper.vm.batchFailures[0]).toMatchObject({ id: 'student-3', reason: '仍有预约', username: 'other' })
  expect(wrapper.vm.selectedRows).toEqual([])
})

it('clears stale selection on filters and rejects protected/deleted residents', async () => {
  wrapper.vm.selectedRows = [row]
  wrapper.vm.onSearch()
  expect(wrapper.vm.selectedRows).toEqual([])
  expect(wrapper.vm.canSelectAccount({ ...row, status: 'deleted' })).toBe(false)
  expect(wrapper.vm.canSelectAccount({ ...row, accountType: 'manager' })).toBe(false)
})

it('requires at least one export field before fetching records', async () => {
  api.getList.mockClear()
  wrapper.vm.selectedExportFields = []
  await wrapper.vm.doExport()
  expect(api.getList).not.toHaveBeenCalled()
  expect(ElMessage.warning).toHaveBeenCalledWith(expect.stringContaining('至少'))
})

it('exports all filtered pages with only the chosen fields', async () => {
  const fullPage = Array.from({ length: 100 }, (_, i) => ({ ...row, id: `student-${i + 10}` }))
  api.getList.mockResolvedValueOnce({ data: { list: fullPage, total: 101 } }).mockResolvedValueOnce({ data: { list: [row], total: 101 } })
  wrapper.vm.filters.keyword = '甲'
  wrapper.vm.selectedExportFields = ['realName', 'dormRoom']
  await wrapper.vm.doExport()
  expect(api.getList).toHaveBeenLastCalledWith(expect.objectContaining({ keyword: '甲', accountType: 'student', page: 2, pageSize: 100 }), { silentError: true })
  const [columns, rows] = exportXlsx.mock.calls.at(-1)
  expect(columns.map(c => c.key)).toEqual(['realName', 'dormRoom'])
  expect(rows).toHaveLength(101)
})

it('passes selected import profile fields and preserves partial failure reasons', async () => {
  const workbook = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.json_to_sheet([{ 学号: '001', 姓名: '甲', 一卡通号: '000002', 性别: '女', 专业: '数学' }]), '账号导入')
  const buffer = XLSX.write(workbook, { type: 'array', bookType: 'xlsx' })
  wrapper.vm.handleFileChange({ raw: { arrayBuffer: async () => buffer } })
  wrapper.vm.selectedImportFields = ['gender']
  api.saveRows.mockResolvedValueOnce({ data: { successCount: 0, failCount: 1, results: [{ rowNumber: 2, username: '001', status: 'failed', reason: '账号已存在' }] } })
  await wrapper.vm.doImport()
  expect(api.saveRows).toHaveBeenCalledWith([expect.objectContaining({ username: '001', password: '000002', gender: 'female' })])
  expect(api.saveRows.mock.calls[0][0][0]).not.toHaveProperty('major')
  expect(wrapper.vm.importFailures[0].reason).toBe('账号已存在')
})

it('keeps server failure row numbers after blank spreadsheet rows', async () => {
  const workbook = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet([
    ['学号', '姓名', '一卡通号'], ['001', '甲', '000123'], [], ['002', '乙', '000123'], ['003', '丙', '000123']
  ]), '账号导入')
  const buffer = XLSX.write(workbook, { type: 'array', bookType: 'xlsx' })
  wrapper.vm.handleFileChange({ raw: { arrayBuffer: async () => buffer } })
  api.saveRows.mockResolvedValueOnce({ data: { successCount: 2, failCount: 1, results: [{ rowNumber: 4, username: '002', status: 'failed', reason: '账号已存在' }] } })
  await wrapper.vm.doImport()
  expect(api.saveRows.mock.calls[0][0].map(row => row.rowNumber)).toEqual([2, 4, 5])
  expect(wrapper.vm.importFailures[0].rowNumber).toBe(4)
})

it('rejects oversized import files without submitting a truncated subset', async () => {
  const workbook = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.json_to_sheet(Array.from({ length: 101 }, (_, i) => ({ 学号: String(i), 姓名: '甲', 一卡通号: '01' }))), '账号导入')
  const buffer = XLSX.write(workbook, { type: 'array', bookType: 'xlsx' })
  wrapper.vm.handleFileChange({ raw: { arrayBuffer: async () => buffer } })
  await wrapper.vm.doImport()
  expect(api.saveRows).not.toHaveBeenCalled()
  expect(ElMessage.error).toHaveBeenCalledWith(expect.stringContaining('100'))
})

it('cancels batch changes and clears selection when switching datasets', async () => {
  wrapper.vm.selectedRows = [row]
  ElMessageBox.confirm.mockRejectedValueOnce('cancel')
  await wrapper.vm.handleBatchAction('disable')
  expect(api.batchAction).not.toHaveBeenCalled()
  wrapper.vm.activeTab = 'manager'
  expect(wrapper.vm.selectedRows).toEqual([])
})
