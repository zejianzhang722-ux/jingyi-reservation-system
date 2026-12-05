import { describe, it, expect } from 'vitest'
import * as XLSX from 'xlsx'
import { createRoomImportWorkbook, parseRoomImportWorkbook, previewRoomImportWorkbook } from '../roomImport'

const options = { roomTypeOptions: [{label:'自习室',value:'study_room'},{label:'研讨室',value:'seminar_room'}], buildings:[{id:1,name:'01栋'}] }
describe('room import workbook', () => {
  it('previews every data row including multiple errors and duplicate rooms', () => {
    const book=createRoomImportWorkbook(options)
    XLSX.utils.sheet_add_aoa(book.Sheets['房间导入'],[
      ['A01','自习室','01栋',1,20,'开放','08:00','22:00'],
      ['A02','自习室','01栋',0,20,'开放','08:00','22:00'],
      ['A03','自习室','不存在',1,20,'开放','08:00','22:00'],
      ['A01','自习室','01栋',1,20,'开放','08:00','22:00']
    ],{origin:'A2'})
    const results=previewRoomImportWorkbook(book,options)
    expect(results.map(r=>r.status)).toEqual(['valid','failed','failed','failed'])
    expect(results.map(r=>r.rowNumber)).toEqual([2,3,4,5])
    expect(results[1].reason).toMatch(/楼层/)
    expect(results[2].reason).toMatch(/楼栋/)
    expect(results[3].reason).toMatch(/重复/)
    expect(()=>parseRoomImportWorkbook(book,options)).toThrow(/第3行/)
  })
  it('labels the new template room number and builds names using the selected type label', () => {
    const book=createRoomImportWorkbook(options),sheet=book.Sheets['房间导入']
    expect(sheet.A1.v).toBe('房间号')
    XLSX.utils.sheet_add_aoa(sheet,[['C110','自习室','01栋',1,50,'开放','08:00','22:00'],['001','seminar_room','01栋',1,6,'开放','08:00','22:00']],{origin:'A2'})
    const rows=parseRoomImportWorkbook(XLSX.write(book,{type:'array',bookType:'xlsx'}),options)
    expect(rows[0]).toMatchObject({roomNumber:'C110',name:'C110自习室'})
    expect(rows[1]).toMatchObject({roomNumber:'001',name:'001研讨室'})
  })
  it('preserves complete names from legacy templates and rejects ambiguous name headers',()=>{
    const book=createRoomImportWorkbook(options)
    book.Sheets['房间导入']=XLSX.utils.aoa_to_sheet([
      ['房间名称','类型','楼栋','楼层','容量','状态','开放开始','开放结束'],
      ['C110自习室','自习室','01栋',1,50,'开放','08:00','22:00']
    ])
    expect(parseRoomImportWorkbook(book,options)[0].name).toBe('C110自习室')
    XLSX.utils.sheet_add_aoa(book.Sheets['房间导入'],[['房间号'],['C110']],{origin:'I1'})
    expect(()=>parseRoomImportWorkbook(book,options)).toThrow(/同时/)
  })
  it('keeps the input sheet empty and separates examples and instructions', () => {
    const book = createRoomImportWorkbook(options)
    expect(book.SheetNames).toEqual(['房间导入','填写说明','示例'])
    expect(book.Sheets['房间导入'].A2.z).toBe('@')
    expect(book.Sheets['房间导入'].C101.z).toBe('@')
    expect(XLSX.utils.sheet_to_json(book.Sheets['房间导入']).every(row=>Object.values(row).every(value=>value===''))).toBe(true)
    expect(() => parseRoomImportWorkbook(XLSX.write(book,{type:'array',bookType:'xlsx'}), options)).toThrow(/没有/)
  })
  it('roundtrips leading zeros, Excel time cells and canonical values', () => {
    const book = createRoomImportWorkbook(options)
    const sheet = book.Sheets['房间导入']
    XLSX.utils.sheet_add_aoa(sheet,[['001','自习室','01栋',2,20,'开放',8/24,22/24,'空调、WiFi'],[],['002','shared_space','1',3,8,'维护中','09:00','21:00','白板']],{origin:'A2'})
    sheet.G2.z='hh:mm';sheet.H2.z='hh:mm'
    const rows = parseRoomImportWorkbook(XLSX.write(book,{type:'array',bookType:'xlsx'}),options)
    expect(rows).toHaveLength(2)
    expect(rows[0]).toMatchObject({rowNumber:2,name:'001自习室',type:'study_room',buildingId:1,openStartTime:'08:00',openEndTime:'22:00',facilities:['aircon','wifi']})
    expect(rows[1]).toMatchObject({rowNumber:4,type:'seminar_room',status:'maintenance'})
    expect(rows[0]).not.toHaveProperty('initialSeats')
  })
  it('rejects duplicate headers, missing required fields and oversized batches', () => {
    const book = createRoomImportWorkbook(options)
    const sheet=book.Sheets['房间导入']
    XLSX.utils.sheet_add_aoa(sheet,[['a','不存在','01栋',2,3,'开放','08:00','22:00']],{origin:'A2'})
    expect(()=>parseRoomImportWorkbook(book,options)).toThrow(/第2行.*类型/)
    sheet.B2.v='自习室';sheet.A2.v=''
    expect(()=>parseRoomImportWorkbook(book,options)).toThrow(/第2行.*房间号/)
    XLSX.utils.sheet_add_aoa(sheet,Array.from({length:101},(_,i)=>[String(i),'自习室','01栋',1,2,'开放','08:00','22:00']),{origin:'A2'})
    expect(()=>parseRoomImportWorkbook(book,options)).toThrow(/100/)
  })
  it('reads reordered time columns by header and leaves numeric descriptions intact', () => {
    const book=createRoomImportWorkbook(options)
    book.Sheets['房间导入']=XLSX.utils.aoa_to_sheet([
      ['描述','房间名称','类型','楼栋','楼层','容量','设施','状态','开放结束','开放开始'],
      [0.5,'001','自习室','01栋',2,10,'WiFi','开放',22/24,8/24]
    ])
    const [row]=parseRoomImportWorkbook(XLSX.write(book,{type:'array',bookType:'xlsx'}),options)
    expect(row).toMatchObject({description:'0.5',openStartTime:'08:00',openEndTime:'22:00'})
  })
  it('matches the existing floor limit', () => {
    const book=createRoomImportWorkbook(options),sheet=book.Sheets['房间导入']
    XLSX.utils.sheet_add_aoa(sheet,[['001','自习室','01栋',30,10,'开放','08:00','22:00']],{origin:'A2'})
    expect(parseRoomImportWorkbook(book,options)[0].floor).toBe(30)
    sheet.D2={t:'n',v:31}
    expect(()=>parseRoomImportWorkbook(book,options)).toThrow(/楼层须为1至30/)
  })
})
