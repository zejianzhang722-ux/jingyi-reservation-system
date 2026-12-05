const db = require('../config/database')
const response = require('../utils/response')

const fallback = { name: '敬一有约' }

async function get(req, res) {
  try {
    const [rows] = await db.query("SELECT config_value FROM system_config WHERE config_key = 'branding' LIMIT 1")
    const value = rows[0] ? JSON.parse(rows[0].config_value) : fallback
    return response.success(res, { name: value.name || fallback.name })
  } catch (error) {
    return response.success(res, fallback)
  }
}

async function update(req, res) {
  const name = typeof req.body?.name === 'string' ? req.body.name.trim() : ''
  if (!name || name.length > 20 || /[<>\r\n]/.test(name)) return response.error(res, '小程序名称须为20字以内的单行文字', 400)
  try {
    const value = JSON.stringify({ name })
    await db.query('INSERT INTO system_config (config_key, config_value, updated_at) VALUES (?, ?, NOW()) ON DUPLICATE KEY UPDATE config_value = ?, updated_at = NOW()', ['branding', value, value])
    return response.success(res, { name })
  } catch (error) {
    return response.error(res, '保存小程序名称失败', 500)
  }
}

module.exports = { get, update }
