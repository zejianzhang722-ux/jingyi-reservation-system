const crypto = require('node:crypto')
const TABLES = require('./collections')
const digest = buffer => crypto.createHash('sha256').update(buffer).digest('hex')
const publicRow = ({ file_id, ...row }) => row

async function handle(req, s) {
  if (!['/admin/backup','/admin/backups'].includes(req.path) && !/^\/admin\/backups\/[^/]+\/verify$/.test(req.path)) return undefined
  s.requireSuper(req)
  if (req.method === 'GET' && req.path === '/admin/backups') return (await s.store.list('backups')).sort((a,b)=>b.startedAt.localeCompare(a.startedAt)).slice(0,50).map(publicRow)
  if (req.method !== 'POST') return undefined
  const settings = await s.store.get('settings','token-key')
  if (!settings?.secret) s.fail('备份密钥不可用',503)
  const key = Buffer.from(crypto.hkdfSync('sha256', Buffer.from(settings.secret), Buffer.from('jingyi-cloud-backup-v1'), Buffer.from('aes-256-gcm'), 32))
  if (req.path === '/admin/backup') {
    const startedAt = new Date().toISOString()
    const fileName = startedAt.replace(/:/g,'-')+'.'+crypto.randomUUID()+'.jybak'
    const snapshot = await s.store.transaction(async tx => {
      const collections = {}
      for (const name of TABLES) collections[name] = await tx.list(name)
      return { version:1, createdAt:startedAt, collections }
    })
    const data = Buffer.from(JSON.stringify(snapshot))
    if (data.length > 10*1024*1024) s.fail('数据量超过在线备份限制，请使用离线备份',413)
    const iv = crypto.randomBytes(12)
    const cipher = crypto.createCipheriv('aes-256-gcm',key,iv)
    const encrypted = Buffer.concat([cipher.update(data),cipher.final()])
    const fileContent = Buffer.concat([Buffer.from('JYBK1'),iv,cipher.getAuthTag(),encrypted])
    const uploaded = await s.cloud.uploadFile({cloudPath:'private-backups/'+fileName,fileContent})
    const row = {id:fileName,fileName,file_id:uploaded.fileID,sizeBytes:fileContent.length,checksum:digest(fileContent),status:'success',triggerType:'manual',startedAt,finishedAt:new Date().toISOString(),requestedBy:req.user.id}
    await s.store.put('backups',row)
    return publicRow(row)
  }
  const name = decodeURIComponent(req.path.split('/')[3])
  const row = await s.store.get('backups',name)
  if (!row) s.fail('备份不存在',404)
  try {
    const {fileContent} = await s.cloud.downloadFile({fileID:row.file_id})
    if (digest(fileContent)!==row.checksum || fileContent.subarray(0,5).toString()!=='JYBK1') throw new Error('checksum')
    const decipher = crypto.createDecipheriv('aes-256-gcm',key,fileContent.subarray(5,17))
    decipher.setAuthTag(fileContent.subarray(17,33))
    const snapshot = JSON.parse(Buffer.concat([decipher.update(fileContent.subarray(33)),decipher.final()]).toString())
    if (snapshot.version!==1 || !snapshot.collections) throw new Error('format')
    return {valid:true,fileName:name,checksum:row.checksum,collections:Object.keys(snapshot.collections).length}
  } catch { s.fail('备份完整性校验失败',422) }
}
module.exports = {handle,TABLES}
