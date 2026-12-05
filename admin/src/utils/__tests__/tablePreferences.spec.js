import {it,expect} from 'vitest'
import {normalizeTableSettings,compareTableValues,sortTableRows,registerRemoteSort,remoteSortParams,readTableSettings} from '../tablePreferences'
it('normalizes saved columns safely and retains fixed controls',()=>{
 const cols=[{key:'select',fixedControl:true},{key:'name'},{key:'capacity'},{key:'actions',fixedControl:true}]
 const settings=normalizeTableSettings({order:['capacity','missing','capacity','name'],hidden:['actions','name'],widths:{name:240,capacity:-1,missing:900}},cols)
 expect(settings.order).toEqual(['capacity','name'])
 expect(settings.hidden).toEqual(['name'])
 expect(settings.widths).toEqual({name:240})
})
it('sorts numbers, natural room names and dates stably without mutating rows, keeping blanks last',()=>{
 expect(compareTableValues('C2','C10')).toBeLessThan(0)
 const rows=[{id:1,n:null},{id:2,n:2},{id:3,n:'10'},{id:4,n:2}]
 expect(sortTableRows(rows,'n','ascending').map(r=>r.id)).toEqual([2,4,3,1])
 expect(sortTableRows(rows,'n','descending').map(r=>r.id)).toEqual([3,2,4,1])
 expect(rows[0].id).toBe(1)
})
it('only injects sorting for the active matching endpoint and releases old owners',()=>{
 const release=registerRemoteSort('/admin/rooms','a',{prop:'capacity',order:'descending'})
 expect(remoteSortParams('/admin/rooms')).toEqual({sortBy:'capacity',sortOrder:'descending'})
 expect(remoteSortParams('/admin/buildings')).toEqual({})
 const newer=registerRemoteSort('/admin/rooms','b',{prop:'name',order:'ascending'})
 release()
 expect(remoteSortParams('/admin/rooms').sortBy).toBe('name')
 newer()
 expect(remoteSortParams('/admin/rooms')).toEqual({})
})
it('migrates resident preferences and retains different users and defaults',()=>{
 const storage={getItem:key=>key==='legacy'?JSON.stringify({order:['b','a'],visible:['b']}):null},cols=[{key:'a'},{key:'b'},{key:'actions',fixedControl:true}]
 expect(readTableSettings(storage,'new',cols,'legacy')).toMatchObject({order:['b','a'],hidden:['a']})
 expect(readTableSettings(storage,'other-user',cols,undefined,['a'])).toMatchObject({hidden:['b']})
})
