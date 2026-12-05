const fs = require('node:fs')
const crypto = require('node:crypto')
const { TABLES } = require('../miniapp/cloudfunctions/reservationApi/backup')

function validate(snapshot) {
  if (snapshot?.version !== 1 || !snapshot.collections || typeof snapshot.collections !== 'object' || Array.isArray(snapshot.collections)) throw new Error('备份格式无效')
  for (const name of Object.keys(snapshot.collections)) if (!TABLES.includes(name)) throw new Error('备份含未知集合，拒绝恢复')
  for (const name of TABLES) {
    const rows = snapshot.collections[name]
    if (!Array.isArray(rows)) throw new Error('备份缺少集合 ' + name)
    const ids = new Set()
    for (const row of rows) {
      if (row && typeof row === 'object' && row.id === undefined && typeof row._id === 'string') row.id = row._id
      if (!row || typeof row !== 'object' || Array.isArray(row) || !['string','number'].includes(typeof row.id) || !String(row.id) || String(row.id).length > 256 || /[\u0000-\u001f/]/.test(String(row.id))) throw new Error('记录编号无效')
      if (row._id !== undefined && String(row._id) !== String(row.id)) throw new Error('记录编号不一致')
      if (ids.has(String(row.id))) throw new Error('备份含重复记录编号')
      ids.add(String(row.id))
    }
  }
  return snapshot
}

function decryptSnapshot(file, material) {
  if (material?.version !== 1 || typeof material.secret !== 'string' || material.secret.length < 16 || typeof material.sourceEnvId !== 'string' || !material.sourceEnvId) throw new Error('独立密钥材料格式无效')
  if (!Buffer.isBuffer(file) || file.length < 34 || file.length > 12 * 1024 * 1024 || file.subarray(0,5).toString() !== 'JYBK1') throw new Error('备份文件格式或大小无效')
  const key = Buffer.from(crypto.hkdfSync('sha256', Buffer.from(material.secret), Buffer.from('jingyi-cloud-backup-v1'), Buffer.from('aes-256-gcm'), 32))
  const cipher = crypto.createDecipheriv('aes-256-gcm',key,file.subarray(5,17))
  cipher.setAuthTag(file.subarray(17,33))
  let snapshot
  try { snapshot = JSON.parse(Buffer.concat([cipher.update(file.subarray(33)),cipher.final()]).toString()) } catch { throw new Error('备份解密失败或内容被篡改') }
  return validate(snapshot)
}

function buildPlan(snapshot,material,targetEnvId) {
  validate(snapshot)
  if (typeof targetEnvId !== 'string' || !/^[a-z0-9-]{3,100}$/.test(targetEnvId) || !/(restore|recovery|drill|staging)/.test(targetEnvId) || targetEnvId === material.sourceEnvId || targetEnvId === 'reserve-a-room-d4g774yxc0f7eca31') throw new Error('仅允许与源环境不同、名称含 restore/recovery/drill/staging 的隔离环境')
  const collections = TABLES.map(name => ({ name:'jingyi_'+name, rows:snapshot.collections[name].length }))
  return { sourceEnvId:material.sourceEnvId, targetEnvId, createdAt:snapshot.createdAt, collections, totalRows:collections.reduce((n,row)=>n+row.rows,0), overwrite:false, filesRestored:false }
}

function stable(value) {
  if (Array.isArray(value)) return value.map(stable)
  if (value && typeof value === 'object') return Object.fromEntries(Object.keys(value).filter(k=>k!=='_id').sort().map(k=>[k,stable(value[k])]))
  return value
}
const hashRows = rows => crypto.createHash('sha256').update(JSON.stringify(rows.map(stable).sort((a,b)=>String(a.id).localeCompare(String(b.id))))).digest('hex')

async function restoreIsolated(snapshot,material,target,confirmedTarget,database) {
  const plan = buildPlan(snapshot,material,target)
  if (confirmedTarget !== target) throw new Error('目标环境二次核对不一致')
  // Inspect every collection before creating or writing any collection.
  for (const row of plan.collections) if (await database.count(row.name)) throw new Error('目标集合非空，拒绝覆盖：'+row.name)
  for (const {name} of plan.collections) await database.create(name)
  for (const name of TABLES) for (const row of snapshot.collections[name]) {
    const {_id,...data}=row
    await database.write('jingyi_'+name,data)
  }
  for (const name of TABLES) if (hashRows(await database.read('jingyi_'+name)) !== hashRows(snapshot.collections[name])) throw new Error('写入后数据校验不一致：'+name)
  return {...plan,verified:true}
}

function cloudAdapter(targetEnvId) {
  const secretId=process.env.CLOUDBASE_SECRET_ID,secretKey=process.env.CLOUDBASE_SECRET_KEY
  if (!secretId || !secretKey) throw new Error('请提供腾讯云授权的 CLOUDBASE_SECRET_ID 与 CLOUDBASE_SECRET_KEY')
  const sdk=require('../miniapp/cloudfunctions/reservationApi/node_modules/@cloudbase/node-sdk')
  const app=sdk.init({env:targetEnvId,secretId,secretKey,sessionToken:process.env.CLOUDBASE_SESSION_TOKEN})
  const db=app.database()
  const missing=e=>/COLLECTION_NOT_EXIST|collection.*not exist|集合不存在/i.test(e.message||'')
  return {
    async count(name){try{return (await db.collection(name).count()).total}catch(e){if(missing(e))return 0;throw e}},
    async create(name){try{await db.createCollection(name)}catch(e){if(!/already exist|已存在/i.test(e.message||''))throw e}},
    async write(name,row){await db.collection(name).doc(String(row.id)).set({data:row})},
    async read(name){const rows=[];let after='';do{let query=db.collection(name).orderBy('_id','asc');if(after)query=query.where({_id:db.command.gt(after)});const result=await query.limit(100).get();rows.push(...result.data);after=result.data.length===100?result.data.at(-1)._id:''}while(after);return rows}
  }
}

async function main(argv) {
  const options={}
  for(let i=0;i<argv.length;i++){const key=argv[i];if(key==='--apply-isolated'){options.apply=true;continue}if(!['--backup','--key-file','--target-env','--confirm-target'].includes(key)||!argv[i+1]||argv[i+1].startsWith('--'))throw new Error('参数无效。需要 --backup 文件 --key-file 独立材料 --target-env 隔离环境；默认只检查') ;options[key]=argv[++i]}
  const file=fs.readFileSync(options['--backup']),material=JSON.parse(fs.readFileSync(options['--key-file'],'utf8'))
  const snapshot=decryptSnapshot(file,material),target=options['--target-env']
  const result=options.apply?await restoreIsolated(snapshot,material,target,options['--confirm-target'],cloudAdapter(target)):buildPlan(snapshot,material,target)
  console.log(JSON.stringify({mode:options.apply?'isolated-restore':'dry-run',...result},null,2))
}
if(require.main===module)main(process.argv.slice(2)).catch(error=>{console.error('恢复未完成：'+error.message);process.exitCode=1})
module.exports={decryptSnapshot,buildPlan,restoreIsolated}
