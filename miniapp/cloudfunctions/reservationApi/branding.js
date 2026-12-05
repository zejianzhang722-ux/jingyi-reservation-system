const DEFAULT_NAME = '敬一有约'

function validateName(value, fail) {
  if (typeof value !== 'string') fail('请填写小程序名称', 400)
  const name = value.trim()
  if (!name || name.length > 20 || /[<>\r\n]/.test(name)) fail('小程序名称须为20字以内的单行文字', 400)
  return name
}

async function get(store) {
  const saved = await store.get('system_config', 'branding')
  return { name: saved?.value?.name || DEFAULT_NAME }
}

async function handle(req, services) {
  if (req.path !== '/app-info') return undefined
  if (req.method === 'GET') return get(services.store)
  if (req.method === 'PUT') {
    services.requireSuper(req)
    const name = validateName(req.body?.name, services.fail)
    await services.store.put('system_config', {
      id: 'branding', key: 'branding', value: { name }, updated_at: new Date().toISOString()
    })
    return { name }
  }
  services.fail('请求方法不支持', 405)
}

module.exports = { DEFAULT_NAME, get, handle, validateName }
