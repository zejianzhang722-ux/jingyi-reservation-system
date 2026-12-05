// 微信开放接口 HTTP 通道（云调用不可用时的回退）
// 依赖环境变量：WX_APPID（可选，默认取 project.config.json 的 appid）、WX_APPSECRET（必填）
const https = require('node:https')

const APPID = process.env.WX_APPID || 'wx32664cf227b1a20f'
let cache = null

function request(url, body) {
  return new Promise((resolve, reject) => {
    const payload = body ? JSON.stringify(body) : null
    const options = { method: payload ? 'POST' : 'GET', headers: payload ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(payload) } : {} }
    const req = https.request(url, options, res => {
      let buffer = ''
      res.on('data', chunk => { buffer += chunk })
      res.on('end', () => {
        try {
          const json = JSON.parse(buffer)
          if (json.errcode) reject(Object.assign(new Error(json.errmsg || 'wechat api error'), { errCode: json.errcode }))
          else resolve(json)
        } catch (error) {
          reject(new Error('微信接口返回非 JSON：' + buffer.slice(0, 120)))
        }
      })
    })
    req.on('error', reject)
    if (payload) req.write(payload)
    req.end()
  })
}

async function accessToken() {
  const secret = process.env.WX_APPSECRET
  if (!secret) throw Object.assign(new Error('未配置 WX_APPSECRET，无法使用 HTTP 通道'), { errCode: -2 })
  if (cache && cache.expire > Date.now() + 60000) return cache.value
  const json = await request(`https://api.weixin.qq.com/cgi-bin/token?grant_type=client_credential&appid=${APPID}&secret=${secret}`)
  cache = { value: json.access_token, expire: Date.now() + (Number(json.expires_in) || 7200) * 1000 }
  return cache.value
}

async function listTemplates() {
  const token = await accessToken()
  const json = await request(`https://api.weixin.qq.com/wxaapi/newtmpl/gettemplate?access_token=${token}`)
  return (json.data || []).map(item => {
    const content = String(item.content || '')
    const keywords = content.split('\n').map(line => {
      const m = line.match(/\{\{([^}]+)\}\}/)
      return m ? { key: m[1].replace(/\.DATA$/, ''), label: line.split(':')[0].trim() } : null
    }).filter(Boolean)
    return { templateId: item.priTmplId, title: item.title, type: item.type, keywords }
  })
}

async function sendMessage({ touser, templateId, page, data, miniprogramState }) {
  const token = await accessToken()
  // HTTP 接口要求 data 为 { key: { value: 'xx' } }，扁平字符串会被判为空值（47003）
  const payload = {}
  for (const [key, value] of Object.entries(data || {})) payload[key] = { value: String(value == null ? '' : value) }
  return request(`https://api.weixin.qq.com/cgi-bin/message/subscribe/send?access_token=${token}`, {
    touser, template_id: templateId, page, data: payload, miniprogram_state: miniprogramState || 'developer', lang: 'zh_CN'
  })
}

module.exports = { accessToken, listTemplates, sendMessage, appid: APPID }
