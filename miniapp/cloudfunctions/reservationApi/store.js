const crypto = require('node:crypto')

function createStore(database, transactional = false) {
  const collection = name => database.collection('jingyi_' + name)
  return {
    // 供调用方构造 where 条件（gte / in 等），避免全表扫描
    command: database.command,
    regexp: pattern => database.RegExp({ regexp: pattern, options: '' }),
    async queryPage(name, { where = {}, orderBy = [['_id', 'asc']], page = 1, pageSize = 20 } = {}) {
      page = Math.max(1, Number.parseInt(page, 10) || 1)
      pageSize = Math.min(100, Math.max(1, Number.parseInt(pageSize, 10) || 20))
      // Apply the trust boundary before both counting and pagination.
      const trusted = database.command.and([where, { _openid: database.command.exists(false) }])
      const count = await collection(name).where(trusted).count()
      let query = collection(name).where(trusted)
      for (const [field, direction] of orderBy) query = query.orderBy(field, direction === 'desc' ? 'desc' : 'asc')
      const result = await query.skip((page - 1) * pageSize).limit(pageSize).get()
      return { list: result.data, total: count.total, page, pageSize, totalPages: Math.ceil(count.total / pageSize) }
    },
    async page(name, { afterId = '', limit = 100 } = {}) {
      const count = Math.min(100, Math.max(1, Number(limit) || 100))
      let query = collection(name).orderBy('_id', 'asc')
      if (afterId) query = query.where({ _id: database.command.gt(afterId) })
      const result = await query.limit(count).get()
      return { rows: result.data.filter(row => !Object.hasOwn(row, '_openid')), nextCursor: result.data.length === count ? result.data[result.data.length - 1]._id : '' }
    },
    async get(name, id) {
      try {
        const result = await collection(name).doc(String(id)).get()
        return result.data && !Object.hasOwn(result.data, '_openid') ? result.data : null
      } catch (error) {
        if (/not exist|not found|不存在/i.test(error.message || '')) return null
        throw error
      }
    },
    async list(name, where = {}) {
      const rows = []
      let offset = 0
      while (true) {
        const result = await collection(name).where(where).skip(offset).limit(100).get()
        rows.push(...result.data.filter(row => !Object.hasOwn(row, '_openid')))
        if (result.data.length < 100) return rows
        offset += result.data.length
        if (offset >= 10000) throw new Error('查询结果过多，请缩小范围')
      }
    },
    async put(name, document) {
      const { _id, _openid, ...data } = document
      const id = document.id || _id
      await collection(name).doc(String(id)).set({ data: { ...data, id } })
      return { ...data, id, _id: String(id) }
    },
    async insert(name, document) {
      const id = document.id || crypto.randomInt(100000000000, 999999999999)
      const { _openid, ...trusted } = document
      const data = { ...trusted, id, _id: String(id) }
      await collection(name).add({ data })
      return data
    },
    async remove(name, id) {
      await collection(name).doc(String(id)).remove()
    },
    async transaction(callback) {
      if (transactional) return callback(this)
      return database.runTransaction(transaction => callback(createStore(transaction, true)))
    }
  }
}

module.exports = { createStore }
