var request = require('./request')
var cloudApi = require('./cloud-api')
function upload(filePath, kind) {
  if (cloudApi.isEnabled()) return new Promise(function(resolve,reject) {
    wx.getFileSystemManager().readFile({filePath:filePath,encoding:'base64',success:function(file) {
      request.post(kind === 'avatar' ? '/user/avatar' : '/upload',{base64:file.data}).then(resolve,reject)
    },fail:reject})
  })
  return new Promise(function(resolve,reject) {
    wx.uploadFile({url:request.getBaseUrl()+(kind==='avatar'?'/user/avatar':'/upload'),filePath:filePath,name:kind==='avatar'?'avatar':'file',header:{Authorization:'Bearer '+wx.getStorageSync('token')},success:function(res){
      try {var data=JSON.parse(res.data);if(res.statusCode>=200&&res.statusCode<300&&(data.code===0||data.code===200))resolve(data.data);else reject(new Error(data.message||'上传失败'))}catch(e){reject(e)}
    },fail:reject})
  })
}
module.exports={upload:upload}
