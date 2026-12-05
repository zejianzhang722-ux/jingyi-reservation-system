function getReadinessUrl() {
  try {
    const origin = new URL(process.env.RESERVATION_SERVICE_ORIGIN === undefined ? require('./service-config.json').origin : process.env.RESERVATION_SERVICE_ORIGIN)
    if (origin.protocol !== 'https:' || origin.username || origin.password ||
        origin.pathname !== '/' || origin.search || origin.hash) return null
    return new URL('/api/v1/ops/ready', origin)
  } catch {
    return null
  }
}

exports.main = async function () {
  const url = getReadinessUrl()
  if (!url) return { status: 'unconfigured' }

  return new Promise(resolve => {
    const request = https.get(url, async response => {
      if (response.statusCode !== 200) {
        response.destroy()
        resolve({ status: 'unavailable' })
        return
      }

      let body = ''
      try {
        for await (const chunk of response) {
          body += chunk
          if (body.length > 8192) {
            resolve({ status: 'unavailable' })
            return
          }
        }
      } catch {
        resolve({ status: 'unreachable' })
        return
      }
      try {
        const result = JSON.parse(body)
        const ready = result?.code === 200 && result.data?.status === 'ready'
        resolve({ status: ready ? 'ready' : 'unavailable' })
      } catch {
        resolve({ status: 'unavailable' })
      }
    })
    const timer = setTimeout(() => request.destroy(new Error('Readiness check timed out')), 2000)
    request.once('close', () => clearTimeout(timer))
    request.once('error', () => resolve({ status: 'unreachable' }))
  })
}
const https = require('node:https')
