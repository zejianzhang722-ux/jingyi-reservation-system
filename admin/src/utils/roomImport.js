import * as XLSX from 'xlsx'
import { cleanImportHeader, downloadImportWorkbook } from './importTemplate'

export const ROOM_IMPORT_HEADERS = ['房间号','类型','楼栋','楼层','容量','状态','开放开始','开放结束','设施','描述','需要审批','需要辅导员','预约方式']
export const FACILITY_OPTIONS=['投影仪','白板','空调','WiFi','电源插座']
const FACILITY_HEADERS=FACILITY_OPTIONS.map((_,i)=>'设施'+(i+1))
const typeAliases = {study:'study_room',seminar:'seminar_room',discussion:'seminar_room',shared_space:'seminar_room',competition:'competition_room',media:'media_room',roadshow:'roadshow_space',dance:'dance_room',multi_purpose:'multi_purpose_hall'}
const statuses = {'开放':'open','关闭':'closed','维护中':'maintenance','联系辅导员预约':'counselor_only'}
const facilityAliases = {'空调':'aircon','投影仪':'projector','投影':'projector','白板':'whiteboard','WiFi':'wifi','wifi':'wifi','电源':'power','电源插座':'power'}

export function createRoomImportWorkbook({roomTypeOptions = [], buildings = []} = {}) {
  const book = XLSX.utils.book_new()
  const templateHeaders=[...ROOM_IMPORT_HEADERS.map(h=>h==='设施'?'设施1':h),...FACILITY_HEADERS.slice(1)]
  const input = XLSX.utils.aoa_to_sheet([templateHeaders])
  for(let r=1;r<=100;r++) for(const c of [0,1,2,5,6,7,8,9,10,11,12]) input[XLSX.utils.encode_cell({r,c})]={t:'s',v:'',z:'@'}
  for(let r=1;r<=100;r++)for(let c=0;c<templateHeaders.length;c++)input[XLSX.utils.encode_cell({r,c})]={t:'s',v:'',z:'@'}
  input['!ref']=XLSX.utils.encode_range({s:{r:0,c:0},e:{r:100,c:templateHeaders.length-1}})
  input['!cols'] = templateHeaders.map(()=>({wch:20}))
  XLSX.utils.book_append_sheet(book,input,'房间导入')
  XLSX.utils.book_append_sheet(book,XLSX.utils.aoa_to_sheet([
    ['项目','填写说明'],['使用方法','仅填写“房间导入”工作表，一行一个房间；每次最多100行。示例不会导入。'],
    ['填写提示','红色*为必填项；类型、楼栋、状态及审批等列可下拉选择，开始与结束为时间格式。'],
    ['必填','房间号、类型、楼栋、楼层、容量、状态、开放开始、开放结束。其余列选填。'],
    ['房间名称','只填写房间号，导入时自动拼接类型生成名称，例如C110＋自习室＝C110自习室。旧版“房间名称”列仍按完整名称导入。'],
    ['类型',roomTypeOptions.map(x=>x.label).join('、')],['楼栋',buildings.map(x=>x.name).join('、') || '填写系统中已有的楼栋名称或ID'],
    ['状态',Object.keys(statuses).join('、')],['楼层','填写1至30的整数。'],['开放时间','填写24小时制 HH:mm，例如08:00、22:00；结束必须晚于开始，不跨夜。'],
    ['设施多选','在设施1至设施5分别下拉选择，留空表示不添加；导入自动合并、去重。普通xlsx单格下拉仅支持单项选择。旧版设施列仍可用顿号、逗号或分号填写多个设施。'],['需要审批/需要辅导员','填写是或否；留空沿用系统默认。'],
    ['预约方式','个人、组团、全部；留空沿用默认。'],['座位','本表不创建座位；导入后可在座位管理中添加。'],['名称与编号','需要保留前导零时请使用文本单元格。已存在的同名同楼栋房间将报错。']
  ]),'填写说明')
  book.Sheets['填写说明']['!cols']=[{wch:26},{wch:110}]
  XLSX.utils.book_append_sheet(book,XLSX.utils.aoa_to_sheet([ROOM_IMPORT_HEADERS,['001',roomTypeOptions[0]?.label || '自习室',buildings[0]?.name || '请填已有楼栋',2,30,'开放','08:00','22:00','空调、WiFi','示例，请在房间导入工作表填写','否','否','个人']]),'示例')
  book.importTemplate={sheetName:'房间导入',requiredHeaders:ROOM_IMPORT_HEADERS.slice(0,8),lists:{类型:roomTypeOptions.map(x=>x.label),楼栋:buildings.map(x=>x.name),状态:Object.keys(statuses),需要审批:['是','否'],需要辅导员:['是','否'],预约方式:['个人','组团','全部'],...Object.fromEntries(FACILITY_HEADERS.map(header=>[header,FACILITY_OPTIONS]))},times:['开放开始','开放结束'],integers:{楼层:[1,30],容量:[1,10000]}}
  return book
}

function cellValue(sheet, row, column, header) {
  const cell = sheet[XLSX.utils.encode_cell({r:row,c:column})]
  if (!cell) return ''
  if (cell.f) throw new Error(`第${row+1}行包含公式，请改为填写实际内容`)
  if (['开放开始','开放结束'].includes(header) && typeof cell.v === 'number' && cell.v >= 0 && cell.v < 1) {
    const minutes=Math.round(cell.v*1440)
    return `${String(Math.floor(minutes/60)).padStart(2,'0')}:${String(minutes%60).padStart(2,'0')}`
  }
  return String(cell.t === 'n' ? XLSX.utils.format_cell(cell) : cell.v ?? '').trim()
}

export function previewRoomImportWorkbook(data, {roomTypeOptions = [], buildings = []} = {}) {
  const book = data?.SheetNames ? data : XLSX.read(data,{type:'array',cellText:true})
  const sheet=book.Sheets['房间导入']
  if (!sheet?.['!ref']) throw new Error('未找到“房间导入”工作表，请使用下载的模板')
  const range=XLSX.utils.decode_range(sheet['!ref'])
  if (range.e.r > 5000 || range.e.c > 100) throw new Error('表格范围过大，请只保留要导入的内容')
  const headers=Array.from({length:range.e.c+1},(_,c)=>cleanImportHeader(cellValue(sheet,0,c)))
  if(headers.includes('房间号')&&headers.includes('房间名称'))throw new Error('不能同时包含“房间号”和“房间名称”，请只保留一种列')
  const nameHeader=headers.includes('房间名称')?'房间名称':'房间号'
  const requiredHeaders=[nameHeader,...ROOM_IMPORT_HEADERS.slice(1,8)]
  for (const header of requiredHeaders) if (!headers.includes(header)) throw new Error(`缺少“${header}”列，请使用下载的模板`)
  if (headers.filter(Boolean).length !== new Set(headers.filter(Boolean)).size) throw new Error('表头重复，请使用下载的模板')
  const types=Object.fromEntries(roomTypeOptions.flatMap(x=>[[x.label,x.value],[x.value,x.value]]))
  const rows=[],seen=new Set()
  for (let r=1;r<=range.e.r;r++) {
    try {
    const values=Object.fromEntries(headers.map((header,c)=>[header,cellValue(sheet,r,c,header)]))
    if (!Object.values(values).some(Boolean)) continue
    const fail=message=>{throw new Error(`第${r+1}行：${message}`)}
    for (const key of requiredHeaders) if (!values[key]) fail(`请填写${key}`)
    const type=types[values['类型']] || types[typeAliases[values['类型']]]
    if (!type) fail('类型无效，请参考填写说明')
    const matches=buildings.filter(b=>String(b.id)===values['楼栋'] || b.name===values['楼栋'])
    if (matches.length!==1) fail('楼栋不存在或名称重复，请填写准确的楼栋ID')
    const status=statuses[values['状态']] || values['状态']
    if (!Object.values(statuses).includes(status)) fail('状态无效')
    const floor=Number(values['楼层']),capacity=Number(values['容量'])
    if (!Number.isInteger(floor)||floor<1||floor>30) fail('楼层须为1至30的整数')
    if (!Number.isInteger(capacity)||capacity<1||capacity>10000) fail('容量须为1至10000的整数')
    const start=values['开放开始'],end=values['开放结束']
    if (![start,end].every(t=>/^([01]\d|2[0-3]):[0-5]\d$/.test(t)) || start>=end) fail('开放时间须为HH:mm，结束晚于开始')
    for(const key of FACILITY_HEADERS)if(values[key]&&values[key].split(/[,，、;；]/).map(x=>x.trim()).filter(Boolean).some(x=>!FACILITY_OPTIONS.includes(x)&&!Object.values(facilityAliases).includes(x)))fail(`${key}请选择有效设施`)
    const facilities=[values['设施']||'',...FACILITY_HEADERS.map(h=>values[h]||'')].flatMap(v=>v.split(/[,，、;；]/)).map(x=>x.trim()).filter(Boolean).map(x=>facilityAliases[x]||x)
    const name=nameHeader==='房间号'?values['房间号']+roomTypeOptions.find(option=>option.value===type).label:values['房间名称']
    const row={rowNumber:r+1,name,...(nameHeader==='房间号'?{roomNumber:values['房间号']}:{}),type,buildingId:matches[0].id,floor,capacity,status,openStartTime:start,openEndTime:end,facilities:[...new Set(facilities)]}
    if (values['描述']) row.description=values['描述']
    for(const [header,key] of [['需要审批','requireApproval'],['需要辅导员','requireCounselor']]) if(values[header]) {
      if (!['是','否','true','false','1','0'].includes(values[header])) fail(`${header}请填写是或否`)
      row[key]=['是','true','1'].includes(values[header])
    }
    if(values['预约方式']) {row.booking_mode=({'个人':'personal','组团':'group','全部':'both'})[values['预约方式']]||values['预约方式'];if(!['personal','group','both'].includes(row.booking_mode))fail('预约方式无效')}
    const key=String(row.buildingId)+'\u0000'+row.name.trim()
    if(seen.has(key))fail('表格中同楼栋房间重复')
    seen.add(key)
    rows.push({rowNumber:r+1,status:'valid',reason:'检查通过',row})
    } catch(error) {
      rows.push({rowNumber:r+1,status:'failed',reason:error.message,row:null})
    }
    if(rows.length>100)throw new Error('每次最多导入100个房间，请分批导入')
  }
  if(!rows.length)throw new Error('房间导入工作表没有填写数据')
  return rows
}

export function parseRoomImportWorkbook(data, options) {
  const results=previewRoomImportWorkbook(data,options)
  const failed=results.find(result=>result.status==='failed')
  if(failed)throw new Error(failed.reason)
  return results.map(result=>result.row)
}

export async function downloadRoomImportTemplate(options) {
  return downloadImportWorkbook(XLSX,createRoomImportWorkbook(options),'房间批量导入模板.xlsx')
}
