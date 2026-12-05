// ExcelJS is loaded only when downloading a template; regular lists keep their existing bundle.
export const cleanImportHeader = value => String(value ?? '').replace(/^[\s*＊]+/, '').trim()

export async function buildTemplateBuffer(XLSX, source) {
  const { default: ExcelJS } = await import('exceljs')
  const book = new ExcelJS.Workbook()
  const config = source.importTemplate || {}
  book.creator = '敬一有约'
  for (const name of source.SheetNames) {
    const sheet = book.addWorksheet(name)
    const original = source.Sheets[name]
    const range = XLSX.utils.decode_range(original['!ref'] || 'A1')
    sheet.columns = Array.from({length:range.e.c+1}, (_,i) => ({width:Math.min(original['!cols']?.[i]?.wch || 22, 85)}))
    for (let r=0;r<=range.e.r;r++) for(let c=0;c<=range.e.c;c++) {
      const old=original[XLSX.utils.encode_cell({r,c})]
      const cell=sheet.getCell(r+1,c+1)
      cell.value=old?.v === '' ? null : old?.v ?? null
      cell.numFmt=old?.z || 'General'
      cell.font={name:'宋体',size:11,bold:true,color:{argb:'FF233952'}}
      cell.alignment={horizontal:'center',vertical:'middle',wrapText:true}
    }
    sheet.getRow(1).height=32
    sheet.getRow(1).eachCell(cell=>{
      cell.fill={type:'pattern',pattern:'solid',fgColor:{argb:'FFE6EFF8'}}
      cell.font={name:'宋体',bold:true,size:12,color:{argb:'FF173D63'}}
      cell.alignment={horizontal:'center',vertical:'middle',wrapText:true}
    })
    if(name!==config.sheetName)continue
    sheet.views=[{state:'frozen',ySplit:1}]
    sheet.autoFilter={from:{row:1,column:1},to:{row:101,column:range.e.c+1}}
    for(let c=0;c<=range.e.c;c++) {
      const header=cleanImportHeader(original[XLSX.utils.encode_cell({r:0,c})]?.v)
      const required=config.requiredHeaders?.includes(header)
      if(required)sheet.getCell(1,c+1).value={richText:[{text:'*',font:{name:'宋体',bold:true,color:{argb:'FFDC2626'}}},{text:header,font:{name:'宋体',bold:true,color:{argb:'FF173D63'}}}]}
      const values=config.lists?.[header]
      let listName
      if(values?.length) {
        const choices=book.getWorksheet('选项')||book.addWorksheet('选项',{state:'veryHidden'})
        const col=choices.columnCount+1
        const unique=[...new Set(values.filter(v=>v!==undefined&&v!==null&&String(v)!==''))].map(String)
        unique.forEach((v,i)=>{choices.getCell(i+1,col).value=v})
        listName='TemplateOptions'+col
        const letter=choices.getColumn(col).letter
        book.definedNames.add(`'选项'!$${letter}$1:$${letter}$${unique.length}`,listName)
      }
      for(let r=2;r<=101;r++) {
        const cell=sheet.getCell(r,c+1),address=cell.address
        cell.fill={type:'pattern',pattern:'solid',fgColor:{argb:r%2?'FFF2F7FC':'FFFFFFFF'}}
        cell.border={bottom:{style:'hair',color:{argb:'FFDDE6EF'}}}
        const validation={allowBlank:!required,showErrorMessage:true,errorStyle:'stop',showInputMessage:true,promptTitle:header,errorTitle:'填写内容有误'}
        if(listName)cell.dataValidation={...validation,type:'list',formulae:[listName],prompt:'请从下拉列表选择',error:'请从下拉列表中选择有效选项'}
        else if(config.digits?.[header]) {
          const digits=config.digits[header]
          cell.numFmt='@'
          cell.dataValidation={...validation,type:'custom',formulae:[`AND(LEN(${address})=${digits},SUMPRODUCT(--ISNUMBER(FIND(MID(${address},ROW($1:$${digits}),1),"0123456789")))=${digits})`],prompt:`请填写${digits}位数字，保留开头的0`,error:`请填写${digits}位数字`}
        } else if(config.times?.includes(header)) {
          cell.numFmt='hh:mm'
          cell.dataValidation=header==='开放结束'?{...validation,type:'custom',formulae:[`AND(ISNUMBER(${address}),${address}>${sheet.getCell(r,c).address},${address}<1)`],prompt:'填写HH:mm，须晚于开始时间',error:'请填写晚于开始时间的当天时间'}:{...validation,type:'time',operator:'between',formulae:[0,1439/1440],prompt:'填写24小时制HH:mm，例如08:00',error:'请填写00:00至23:59之间的时间'}
        } else if(config.integers?.[header]) {
          const [min,max]=config.integers[header]
          // Text-formatted inputs remain strings in WPS and fail whole-number validation.
          cell.numFmt='0'
          cell.dataValidation={...validation,type:'whole',operator:'between',formulae:[min,max],prompt:`填写${min}至${max}的整数`,error:`请填写${min}至${max}的整数`}
        } else if(required)cell.dataValidation={...validation,type:'textLength',operator:'greaterThan',formulae:[0],prompt:'此项必填',error:'此项不能为空'}
      }
    }
  }
  for(const sheet of book.worksheets) {
    sheet.columns.forEach(column=>{column.alignment={horizontal:'center',vertical:'middle',wrapText:true}})
    sheet.eachRow({includeEmpty:true},row=>row.eachCell({includeEmpty:true},cell=>{cell.alignment={horizontal:'center',vertical:'middle',wrapText:true}}))
  }
  return book.xlsx.writeBuffer()
}

export async function downloadImportWorkbook(XLSX, book, filename) {
  const bytes=await buildTemplateBuffer(XLSX,book)
  const url=URL.createObjectURL(new Blob([bytes],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}))
  const link=document.createElement('a')
  link.href=url;link.download=filename;document.body.appendChild(link);link.click();link.remove()
  setTimeout(()=>URL.revokeObjectURL(url),1000)
}
