async function present(data, cloud) {
  const rows=[]
  function visit(value) {
    if (!value || typeof value !== 'object') return
    if (typeof value.avatar === 'string' && value.avatar.startsWith('cloud://')) rows.push(value)
    for (const child of Object.values(value)) if (child && typeof child === 'object') visit(child)
  }
  visit(data)
  const ids=[...new Set(rows.map(row=>row.avatar))]
  for (let i=0;i<ids.length;i+=50) {
    const result=await cloud.getTempFileURL({fileList:ids.slice(i,i+50)})
    const urls=new Map(result.fileList.map(row=>[row.fileID,row.tempFileURL||'']))
    for(const row of rows) if(urls.has(row.avatar)) { row.avatarFileId=row.avatar; row.avatar=urls.get(row.avatar) }
  }
  const proofRows=[]
  function proofs(value){
    if(!value||typeof value!=='object')return
    if(typeof value.photoUrl==='string'&&value.photoUrl.startsWith('cloud://'))proofRows.push(value)
    for(const child of Object.values(value))if(child&&typeof child==='object')proofs(child)
  }
  proofs(data)
  if(proofRows.length){
    const ids=[...new Set(proofRows.map(row=>row.photoUrl))]
    for(let i=0;i<ids.length;i+=50){
      const result=await cloud.getTempFileURL({fileList:ids.slice(i,i+50)})
      const urls=new Map(result.fileList.map(row=>[row.fileID,row.tempFileURL||'']))
      for(const row of proofRows)if(urls.has(row.photoUrl))row.photoUrl=urls.get(row.photoUrl)
    }
  }
  return data
}
module.exports={present}
