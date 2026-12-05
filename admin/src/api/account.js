import request from '@/utils/request'

export function getList(params) {
  return request.get('/admin/accounts', { params })
}

export function create(data) {
  return request.post('/admin/accounts', data)
}

export function saveRows(rows) {
  return request.post('/account-batch', { rows })
}

export function update(id, data) {
  return request.put('/admin/accounts/' + id, data)
}

export function remove(id) {
  return request.delete('/admin/accounts/' + id)
}

export function archive(id) { return request.delete('/admin/accounts/' + id + '/archive') }
export function restore(id) { return request.post('/admin/accounts/' + id + '/restore') }
export function batchAction(ids, action) { return request.post('/admin/accounts/batch-action', { ids, action }) }
