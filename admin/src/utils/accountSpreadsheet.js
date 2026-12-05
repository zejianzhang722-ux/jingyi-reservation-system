import { normalizeAccountImportRows, readAccountImportWorkbook } from './accountImport'
import { cleanImportHeader } from './importTemplate'

export function readAccountSpreadsheet(XLSX, buffer) {
  return readAccountImportWorkbook(XLSX, buffer).filter(row => Object.values(row).some(value => value !== null && value !== undefined && String(value).trim() !== '')).map(row=>{
    const normalized=Object.fromEntries(Object.entries(row).map(([key,value])=>[cleanImportHeader(key),value]))
    Object.defineProperty(normalized,'__rowNum__',{value:row.__rowNum__,enumerable:false})
    return normalized
  })
}

export const profileFields = [
  { key: 'gender', header: '性别', aliases: ['性别'], example: '女', formatter: row => ({ male: '男', female: '女' }[row.gender] || '') },
  { key: 'dormRoom', header: '宿舍号', aliases: ['宿舍号', '宿舍房间', '寝室号'], example: '0102' },
  { key: 'grade', header: '年级', aliases: ['年级'], example: '2026' },
  { key: 'major', header: '专业', aliases: ['专业'], example: '数学' },
  { key: 'email', header: '邮箱', aliases: ['邮箱', '电子邮箱'], example: 'student@example.com' },
  { key: 'college', header: '学院', aliases: ['学院'], example: '数学学院' },
  { key: 'phone', header: '联系电话', aliases: ['联系电话', '电话', '手机号'], example: '13800000000' }
]
export const emptyProfile = () => Object.fromEntries(profileFields.map(f => [f.key, '']))

export function accountImportFields(type) {
  return [
    { key: 'username', header: type === 'student' ? '学号' : '账号', required: true, example: '202600001' },
    { key: 'realName', header: '姓名', required: true, example: '张同学' },
    { key: 'password', header: type === 'student' ? '一卡通号' : '密码', required: true, example: type === 'student' ? '000123' : 'ExamplePass123!' },
    ...(type === 'manager' ? [{ key: 'role', header: '角色', example: '导生管理员' }, { key: 'scopeType', header: '管理范围', example: '全院' }] : []),
    { key: 'buildingName', header: '楼栋', example: '一号楼' },
    ...profileFields
  ]
}

export function accountExportFields(type) {
  return [
    { key: 'username', header: type === 'student' ? '学号' : '账号', width: 20 },
    { key: 'realName', header: '姓名' },
    ...profileFields,
    ...(type === 'manager' ? [
      { key: 'role', header: '角色', formatter: r => ({ super_admin: '导生会会长团', admin: '导生管理员', counselor: '辅导员', dorm_manager: '宿管' }[r.role] || r.role) },
      { key: 'scopeLabel', header: '管理范围' },
      { key: 'lastLoginAt', header: '最近登录', width: 22 }
    ] : [{ key: 'buildingName', header: '所属楼栋' }, { key: 'creditScore', header: '信用分' }]),
    { key: 'status', header: '状态', formatter: r => ({ active: '正常', deleted: '已删除', disabled: '停用', inactive: '停用', banned: '封禁', restricted: '预约受限' }[r.status] || r.status) },
    { key: 'createdAt', header: '创建时间', width: 22 }
  ]
}

export function normalizeSelectedAccountRows(rows, type, selectedKeys) {
  if (!rows.length) throw new Error('文件中没有可导入的账号，请在“账号导入”工作表填写数据')
  if (rows.length > 100) throw new Error('每次最多导入100个账号，请拆分文件后重试')
  const keys = new Set([...selectedKeys, 'username', 'realName', 'password'])
  const adapted = rows.map(row => ({ ...row, 密码: row.密码 || row.一卡通号 || row.一卡通卡号 || row.password || '', 账号: row.账号 || row.学号 || row.username || '', 姓名: row.姓名 || row.真实姓名 || row.realName || '' }))
  return normalizeAccountImportRows(adapted, type).map((normalized, index) => {
    const result = { accountType: normalized.accountType, role: type === 'student' ? 'student' : 'admin', rowNumber: rows[index].__rowNum__ === undefined ? index + 2 : rows[index].__rowNum__ + 1 }
    for (const key of keys) if (Object.hasOwn(normalized, key)) result[key] = normalized[key]
    const fail=message=>{throw new Error(`第${result.rowNumber}行：${message}`)}
    if(type==='student'&&!/^\d{6}$/.test(result.password||''))fail('一卡通号须为6位数字')
    for (const field of profileFields) {
      if (!keys.has(field.key)) continue
      const value = [field.key, ...field.aliases].map(key => rows[index][key]).find(v => v !== undefined && v !== null && String(v).trim() !== '')
      const text = value == null ? '' : String(value).trim()
      if (field.key === 'gender') {
        const gender = { 男: 'male', 女: 'female', male: 'male', female: 'female', '': '' }[text]
        if (gender === undefined) throw new Error(`第 ${rows[index].__rowNum__ === undefined ? index + 2 : rows[index].__rowNum__ + 1} 行性别无效，请填写男、女或留空`)
        result.gender = gender
      } else {
        if(field.key==='phone'&&text&&!/^\d{11}$/.test(text))fail('联系电话须为11位数字')
        result[field.key] = text
      }
    }
    return result
  })
}

export function createAccountTemplate(XLSX, type, selectedKeys, {buildings=[]} = {}) {
  const selected = new Set(selectedKeys)
  const fields = accountImportFields(type).filter(f => f.required || selected.has(f.key))
  const book = XLSX.utils.book_new()
  const input = XLSX.utils.aoa_to_sheet([fields.map(f => f.header)])
  // Styled blank cells reserve text input without creating sample accounts.
  for (let row = 1; row <= 100; row += 1) {
    fields.forEach((field, col) => { input[XLSX.utils.encode_cell({ r: row, c: col })] = { t: 's', v: '', z: '@' } })
  }
  input['!ref'] = XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: 100, c: fields.length - 1 } })
  input['!cols'] = fields.map(() => ({ wch: 22 }))
  XLSX.utils.book_append_sheet(book, input, '账号导入')
  const instructions = XLSX.utils.aoa_to_sheet([
    ['填写说明'], ['请只在“账号导入”工作表填写账号，每次最多100行。'],
    ['输入区前100行已设置为文本，学号、账号、一卡通号、电话、宿舍号等可保留开头的0。'],
    ['学号或账号、姓名、一卡通号或密码为必填项。性别填写男、女或留空。'],
    [type === 'student' ? '一卡通号必须为6位数字，例如000123。' : '管理账号密码须为12至72个字符，例如ExamplePass123!。'],
    ['红色*为必填项；联系电话可留空，填写时必须为11位数字。带下拉框的列请从列表选择。'],
    ['楼栋填写系统中已存在的楼栋名称，宿舍号单独填写。'],
    ['以下仅为填写示例，请勿直接导入。'], fields.map(f => f.header), fields.map(f => f.example)
  ])
  instructions['!cols'] = [{ wch: 85 }, ...fields.slice(1).map(() => ({ wch: 24 }))]
  XLSX.utils.book_append_sheet(book, instructions, '填写说明与示例')
  book.importTemplate={sheetName:'账号导入',requiredHeaders:fields.filter(f=>f.required).map(f=>f.header),lists:{性别:['男','女'],楼栋:buildings.map(x=>x.name),角色:['导生会会长团','导生管理员','辅导员','宿管'],管理范围:['全院','指定楼栋']},digits:{...(type==='student'?{一卡通号:6}:{}),联系电话:11}}
  return book
}
