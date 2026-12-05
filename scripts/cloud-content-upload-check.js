const assert = require('node:assert/strict')
const sharp = require('../miniapp/cloudfunctions/reservationApi/node_modules/sharp')
const { handle } = require('../miniapp/cloudfunctions/reservationApi/content')
let stored, remote, uploadCount = 0
const sdkPath = require.resolve('../miniapp/cloudfunctions/reservationApi/node_modules/wx-server-sdk')
require.cache[sdkPath] = { id: sdkPath, filename: sdkPath, loaded: true, exports: {
  async uploadFile({cloudPath,fileContent}) { assert.match(cloudPath,/^jingyi-images\/1\/[\w-]+\.jpg$/); remote = fileContent; uploadCount++; return {fileID:'cloud://test/image.jpg'} },
  async getTempFileURL() { return {fileList:[{tempFileURL:'https://test.example/image.jpg'}]} },
  async deleteFile() {}
} }
const tables = {users:[{id:1,role:'student'}],settings:[],uploads:[]}
const store = {
  async get(t,id) { return tables[t].find(x=>String(x.id)===String(id))||null },
  async put(t,row) { tables[t]=tables[t].filter(x=>x.id!==row.id).concat(row); return row },
  async insert(t,row) { stored=row;tables[t].push({...row,id:tables[t].length+1});return row },
  async transaction(fn) { return fn(store) }
}
const s = {store,fail(message,status) { throw Object.assign(new Error(message),{status}) },requireUser(req) { if(!req.user)this.fail('login',401);return req.user }}
const req = (base64,path='/upload')=>({method:'POST',path,body:{base64},user:{id:1,role:'student'}})
;(async()=>{
  const png = await sharp({create:{width:2,height:2,channels:3,background:'#abcd12'}}).png().withMetadata({exif:{IFD0:{Copyright:'secret metadata'}}}).toBuffer()
  const success = await handle(req(png.toString('base64')),s)
  assert.equal(success.url,'cloud://test/image.jpg')
  assert.equal(stored.user_id,1)
  const metadata = await sharp(remote).metadata()
  assert.equal(metadata.format,'jpeg');assert.equal(metadata.exif,undefined)
  const before=uploadCount
  await assert.rejects(handle(req(Buffer.concat([png.subarray(0,8),Buffer.from('<script>bad</script>')]).toString('base64')),s),e=>e.status===400)
  await assert.rejects(handle(req(Buffer.from('<svg/onload=alert(1)>').toString('base64')),s),e=>e.status===400)
  await assert.rejects(handle(req('x'.repeat(1400004)),s),e=>e.status===400)
  assert.equal(uploadCount,before)
  const avatar=await handle(req(png.toString('base64'),'/user/avatar'),s)
  assert.equal(avatar.avatar,'cloud://test/image.jpg')
  assert.equal(tables.users[0].avatar,'cloud://test/image.jpg')
  for(let i=0;i<17;i++)await handle(req(png.toString('base64')),s)
  await assert.rejects(handle(req(png.toString('base64')),s),e=>e.status===429)
  console.log('cloud-content-upload-check passed: real image decode, metadata removal, spoof/oversize rejection, avatar persistence, rate limit')
})().catch(e=>{console.error(e);process.exitCode=1})
