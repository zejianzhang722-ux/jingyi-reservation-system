import { it, expect } from 'vitest'
import ExcelJS from 'exceljs'
import * as XLSX from 'xlsx'
import { buildTemplateBuffer } from '../importTemplate'
import { createRoomImportWorkbook, parseRoomImportWorkbook } from '../roomImport'
import { createAccountTemplate, normalizeSelectedAccountRows, readAccountSpreadsheet } from '../accountSpreadsheet'

const options={roomTypeOptions:[{label:'自习室',value:'study_room'}],buildings:[{id:1,name:'01栋'}]}
it('saves real dropdowns, time formats, red required markers and frozen headers',async()=>{
 const bytes=await buildTemplateBuffer(XLSX,createRoomImportWorkbook(options)),book=new ExcelJS.Workbook()
 await book.xlsx.load(bytes)
 const sheet=book.getWorksheet('房间导入')
 expect(sheet.getCell('A1').value.richText[0]).toMatchObject({text:'*',font:{color:{argb:'FFDC2626'}}})
 expect(sheet.getCell('J1').text).toBe('描述')
 for(const cell of ['B2','C2','F2','K2','L2','M101'])expect(sheet.getCell(cell).dataValidation).toMatchObject({type:'list',errorStyle:'stop',showErrorMessage:true})
 expect(book.getWorksheet('选项').state).toBe('veryHidden')
 expect(sheet.getCell('G2').numFmt).toBe('hh:mm')
 expect(sheet.getCell('G2').dataValidation.type).toBe('time')
 expect(sheet.getCell('H2').dataValidation.formulae[0]).toContain('H2>G2')
 expect(sheet.views[0]).toMatchObject({state:'frozen',ySplit:1})
 sheet.addRow([])
 ;['001','自习室','01栋',2,20,'开放',8/24,22/24,'空调','','否','否','个人'].forEach((v,i)=>sheet.getCell(2,i+1).value=v)
 const imported=parseRoomImportWorkbook(await book.xlsx.writeBuffer(),options)
 expect(imported[0]).toMatchObject({name:'001自习室',openStartTime:'08:00',openEndTime:'22:00',requireApproval:false})
})
it('uses numeric formats for whole-number validation while keeping identifiers as text',async()=>{
 const book=new ExcelJS.Workbook();await book.xlsx.load(await buildTemplateBuffer(XLSX,createRoomImportWorkbook(options)))
 const sheet=book.getWorksheet('房间导入')
 for(const address of ['D2','D101','E2','E101']){
  expect(sheet.getCell(address).numFmt).toBe('0')
  expect(sheet.getCell(address).dataValidation.type).toBe('whole')
 }
 expect(sheet.getCell('D2').dataValidation.formulae).toEqual([1,30])
 expect(sheet.getCell('E2').dataValidation.formulae).toEqual([1,10000])
 expect(sheet.getCell('A2').numFmt).toBe('@')
 expect(sheet.getCell('G2').numFmt).toBe('hh:mm')
})
it('applies student dropdowns, six digit card and eleven digit phone rules, and imports marked headers',async()=>{
 const bytes=await buildTemplateBuffer(XLSX,createAccountTemplate(XLSX,'student',['gender','phone','buildingName'],options)),book=new ExcelJS.Workbook()
 await book.xlsx.load(bytes)
 const sheet=book.getWorksheet('账号导入')
 expect(sheet.getCell('C2').numFmt).toBe('@')
 expect(sheet.getCell('C2').dataValidation.formulae[0]).toContain('LEN(C2)=6')
 expect(sheet.getCell('F2').dataValidation.formulae[0]).toContain('LEN(F2)=11')
 expect(sheet.getCell('D2').dataValidation.type).toBe('list')
 expect(sheet.getCell('E2').dataValidation.type).toBe('list')
 ;['001','甲','000123','01栋','女','13800000000'].forEach((v,i)=>sheet.getCell(2,i+1).value=v)
 const rows=readAccountSpreadsheet(XLSX,await book.xlsx.writeBuffer())
 expect(normalizeSelectedAccountRows(rows,'student',['gender','phone','buildingName'])[0]).toMatchObject({username:'001',password:'000123',gender:'female',phone:'13800000000'})
})
it('rejects pasted invalid card and telephone values on import',()=>{
 expect(()=>normalizeSelectedAccountRows([{学号:'001',姓名:'甲',一卡通号:'12345'}],'student',[])).toThrow(/6位/)
 expect(()=>normalizeSelectedAccountRows([{学号:'001',姓名:'甲',一卡通号:'123456',联系电话:'138123'}],'student',['phone'])).toThrow(/11位/)
 expect(()=>normalizeSelectedAccountRows([{学号:'001',姓名:'甲',一卡通号:'１２３４５６'}],'student',[])).toThrow(/6位/)
})
it('centers every worksheet cell, removes the duplicate building and combines facility selections',async()=>{
 for(const source of [createRoomImportWorkbook(options),createAccountTemplate(XLSX,'student',['buildingName','dormBuilding','dormRoom'],options)]){
  const book=new ExcelJS.Workbook();await book.xlsx.load(await buildTemplateBuffer(XLSX,source))
  for(const sheet of book.worksheets)sheet.eachRow(row=>row.eachCell(cell=>expect(cell.alignment).toMatchObject({horizontal:'center',vertical:'middle'})))
  const sheet=book.getWorksheet('账号导入')
  if(sheet)expect(sheet.getRow(1).values.join('')).not.toContain('宿舍楼栋')
 }
 const source=createRoomImportWorkbook(options),book=new ExcelJS.Workbook();await book.xlsx.load(await buildTemplateBuffer(XLSX,source))
 const sheet=book.getWorksheet('房间导入'),headers=sheet.getRow(1).values.map(v=>typeof v==='object'?v.richText.map(t=>t.text).join('').replace('*',''):v)
 for(const name of ['设施1','设施2'])expect(sheet.getCell(2,headers.indexOf(name)).dataValidation.type).toBe('list')
 const row={'房间号':'C102','类型':'自习室','楼栋':'01栋','楼层':1,'容量':3,'状态':'开放','开放开始':8/24,'开放结束':22/24,'设施1':'空调','设施2':'WiFi','设施3':'空调'}
 Object.entries(row).forEach(([key,value])=>{sheet.getCell(2,headers.indexOf(key)).value=value})
 expect(parseRoomImportWorkbook(await book.xlsx.writeBuffer(),options)[0].facilities).toEqual(['aircon','wifi'])
})
