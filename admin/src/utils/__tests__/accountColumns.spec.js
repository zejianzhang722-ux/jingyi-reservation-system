import { it,expect } from 'vitest'
import { studentColumns, defaultStudentColumns, normalizeColumnSettings, moveColumn, loadColumnSettings, saveColumnSettings } from '../accountColumns'
it('offers one building column and removes obsolete or duplicate columns',()=>{
 expect(studentColumns.filter(x=>/楼栋/.test(x.header)).map(x=>x.key)).toEqual(['buildingName'])
 const s=normalizeColumnSettings({order:['major','dormBuilding','major','username'],visible:['dormBuilding','major']})
 expect(s.order.slice(0,2)).toEqual(['major','username']);expect(s.visible).toEqual(['major']);expect(new Set(s.order).size).toBe(studentColumns.length)
 expect(normalizeColumnSettings(null).visible).toEqual(defaultStudentColumns)
})
it('moves columns without losing hidden choices and isolates account storage',()=>{
 const values={},storage={getItem:k=>values[k],setItem:(k,v)=>values[k]=v}
 const s=normalizeColumnSettings(null),moved=moveColumn(s.order,'createdAt','username')
 expect(moved[0]).toBe('createdAt')
 saveColumnSettings(storage,'account1',{...s,order:moved,visible:['username','major']})
 expect(loadColumnSettings(storage,'account1').visible).toEqual(['username','major'])
 expect(loadColumnSettings(storage,'account2').visible).toEqual(defaultStudentColumns)
 expect(moveColumn(moved,'unknown','username')).toEqual(moved)
})
