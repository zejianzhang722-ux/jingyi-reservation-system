const crypto = require('node:crypto')

module.exports = async function bootstrap(event, database) {
  let config
  try { config = require('./bootstrap.private.json') } catch { throw new Error('Bootstrap is not configured') }
  const hash = crypto.createHash('sha256').update(String(event.bootstrapKey || '')).digest('hex')
  if (!crypto.timingSafeEqual(Buffer.from(hash), Buffer.from(config.keyHash))) throw new Error('Bootstrap authorization required')
  const collections = [...require('./collections'), 'backups']
  await Promise.all(collections.map(async name => {
    try { await database.createCollection('jingyi_' + name) } catch (error) {
      if (!/exist|已存在/i.test(error.message || '')) throw error
    }
  }))
  return database.runTransaction(async tx => {
    let existing
    try { existing = (await tx.collection('jingyi_settings').doc('initialized').get()).data } catch (error) {
      if (!/not exist|not found|不存在/i.test(error.message || '')) throw error
    }
    if (existing) return { initialized: true, reused: true }
    for (const [name, rows] of Object.entries(config.rows)) {
      for (const row of rows) {
        const { _id, ...data } = row
        await tx.collection('jingyi_' + name).doc(String(data.id)).set({ data })
      }
    }
    await tx.collection('jingyi_settings').doc('initialized').set({ data: { initialized_at: new Date().toISOString() } })
    return { initialized: true, reused: false }
  })
}
