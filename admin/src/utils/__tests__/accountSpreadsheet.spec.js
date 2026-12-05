import { expect, it } from 'vitest'
import * as XLSX from 'xlsx'
import { accountImportFields, normalizeSelectedAccountRows, createAccountTemplate, accountExportFields, readAccountSpreadsheet } from '../accountSpreadsheet'

it('keeps required import columns and maps Chinese profile values without losing leading zeros', () => {
  const rows = normalizeSelectedAccountRows([{ 学号: '00123', 姓名: '甲', 一卡通号: '000089', 性别: '女', 宿舍号: '0102', 专业: '数学', 邮箱: 'a@b.cn' }], 'student', ['gender', 'dormRoom', 'email'])
  expect(rows[0]).toMatchObject({ username: '00123', realName: '甲', password: '000089', gender: 'female', dormRoom: '0102', email: 'a@b.cn' })
  expect(rows[0]).not.toHaveProperty('major')
  expect(accountImportFields('student').filter(f => f.required).map(f => f.key)).toEqual(['username', 'realName', 'password'])
})
it('rejects more than 100 import rows and invalid gender clearly', () => {
  expect(() => normalizeSelectedAccountRows(Array(101).fill({}), 'student', [])).toThrow('100')
  expect(() => normalizeSelectedAccountRows([{ 一卡通号:'123456', 性别: '未知' }], 'student', ['gender'])).toThrow('性别')
})
it('preserves worksheet row numbers across blank rows and falls back for plain objects', () => {
  const workbook = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet([
    ['学号', '姓名', '一卡通号'], ['001', '甲', '000123'], [], ['002', '乙', '000456'], ['003', '丙', '000789']
  ]), '账号导入')
  const rows = readAccountSpreadsheet(XLSX, XLSX.write(workbook, { type: 'array', bookType: 'xlsx' }))
  expect(normalizeSelectedAccountRows(rows, 'student', []).map(row => row.rowNumber)).toEqual([2, 4, 5])
  expect(normalizeSelectedAccountRows([{ 学号: '001', 一卡通号:'123456' }, { 学号: '002', 一卡通号:'123456' }], 'student', []).map(row => row.rowNumber)).toEqual([2, 3])
})
it('creates a real workbook with empty input and examples on a separate worksheet', () => {
  const workbook = createAccountTemplate(XLSX, 'student', ['gender', 'dormRoom'])
  const roundtrip = XLSX.read(XLSX.write(workbook, { type: 'array', bookType: 'xlsx' }), { type: 'array' })
  expect(roundtrip.SheetNames).toEqual(['账号导入', '填写说明与示例'])
  expect(readAccountSpreadsheet(XLSX, XLSX.write(workbook, { type: 'array', bookType: 'xlsx' }))).toEqual([])
  expect(XLSX.utils.sheet_to_json(roundtrip.Sheets['账号导入'], { header: 1 })[0]).toEqual(['学号', '姓名', '一卡通号', '性别', '宿舍号'])
})
it('offers every resident profile field for export and never exposes credentials', () => {
  const keys = accountExportFields('student').map(f => f.key)
  expect(keys).toEqual(expect.arrayContaining(['gender', 'dormRoom', 'grade', 'major', 'email', 'college', 'phone', 'buildingName']))
  expect(keys).not.toContain('dormBuilding')
  expect(keys).not.toEqual(expect.arrayContaining(['password']))
  expect(keys).not.toContain('cardNo')
})

it('provides valid credential examples and protects text columns for 100 input rows', () => {
  for (const type of ['student', 'manager']) {
    const credential = accountImportFields(type).find(field => field.key === 'password').example
    expect(type === 'student' ? /^\d{6}$/.test(credential) : credential.length >= 12 && credential.length <= 72).toBe(true)
    const workbook = createAccountTemplate(XLSX, type, ['phone', 'dormRoom'])
    const sheet = workbook.Sheets['账号导入']
    expect(sheet.A2.z).toBe('@')
    expect(sheet.A101.z).toBe('@')
    sheet.A2 = { ...sheet.A2, v: '00123', t: 's' }
    const read = XLSX.read(XLSX.write(workbook, { type: 'array', bookType: 'xlsx' }), { type: 'array', cellNF: true })
    const data = readAccountSpreadsheet(XLSX, XLSX.write(workbook, { type: 'array', bookType: 'xlsx' }))
    expect(data).toHaveLength(1)
    expect(data[0][type === 'student' ? '学号' : '账号']).toBe('00123')
    expect(read.Sheets['账号导入'].A101.z).toBe('@')
  }
})
