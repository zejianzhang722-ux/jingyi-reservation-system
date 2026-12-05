import {describe,it,expect} from 'vitest'
import * as XLSX from 'xlsx'
import {createRoomImportWorkbook,previewRoomImportWorkbook} from '../roomImport'
import {readListContext,saveListContext} from '../listContext'
describe('upgrade flow boundaries',()=>{
 it('previews all rows and preserves row numbers without stopping at the first error',()=>{
  const options={roomTypeOptions:[{label:'自习室',value:'study_room'}],buildings:[{id:1,name:'C座'}]}
  const book=createRoomImportWorkbook(options)
  XLSX.utils.sheet_add_aoa(book.Sheets['房间导入'],[['C110','自习室','C座',1,10,'开放','08:00','22:00'],['C111','自习室','C座',0,10,'开放','08:00','22:00'],['C112','自习室','C座',1,10,'开放','08:00','22:00']],{origin:'A2'})
  const rows=previewRoomImportWorkbook(book,options)
  expect(rows.map(row=>row.status)).toEqual(['valid','failed','valid'])
  expect(rows[1].reason).toContain('第3行');expect(rows[2].row.rowNumber).toBe(4)
 })
 it('restores filters and pagination and rejects broken stored values',()=>{
  const map=new Map(),storage={getItem:k=>map.get(k),setItem:(k,v)=>map.set(k,v)},defaults={filters:{status:'',keyword:''},page:1,pageSize:10}
  saveListContext(storage,'a',{status:'maintenance',keyword:'C座'},{page:3,pageSize:20})
  expect(readListContext(storage,'a',defaults)).toEqual({filters:{status:'maintenance',keyword:'C座'},page:3,pageSize:20})
  expect(readListContext(storage,'b',defaults)).toEqual(defaults)
  map.set('a','{broken');expect(readListContext(storage,'a',defaults)).toEqual(defaults)
 })
})
