// Keep category priority identical to notification-category.js, including historical types.
module.exports = async function notificationPage(req, s) {
  const { command: c, regexp } = s.store, query = req.query || {}, user = req.user
  const admin = c.or([
    { recipient_role: c.in(['admin', 'super_admin', 'counselor', 'dorm_manager']) },
    { type: 'admin_digest' }, { push_kind: 'ADMIN_PENDING' }
  ])
  const where = [{ user_id: user.id }, user.role === 'student' ? c.nor([admin]) : admin]
  if(req.path==='/notification/unread-count'){
    where.push(c.or([{is_read:c.in([0,false,null,''])},{is_read:c.exists(false)}]))
    const result=await s.store.queryPage('notifications',{where:c.and(where),page:1,pageSize:1})
    return {count:result.total}
  }
  if (query.type) where.push({ type: query.type })
  if (query.category && query.category !== 'all') {
    const branches = [
      ['reminder', { type: c.in(['dance_group_reserved', 'dance_group_released']) }],
      ['noshow_warning', { type: regexp('noshow') }],
      ['credit', { type: regexp('^credit') }], ['poster', { type: regexp('^poster') }],
      ['group', { type: regexp('^group') }], ['feedback', { type: regexp('^feedback') }],
      ['waitlist', { type: regexp('waitlist') }], ['violation', { type: regexp('violation') }],
      ['reminder', c.or([{ type: regexp('reminder') }, { type: 'reservation_ending' }])],
      ['audit', { type: regexp('^(reservation|audit)') }],
      ['system', { type: regexp('^system|announcement') }]
    ]
    const prior = [], choices = []
    for (const [category, predicate] of branches) {
      if (category === query.category) choices.push(c.and([predicate, ...(prior.length ? [c.nor(prior.slice())] : [])]))
      prior.push(predicate)
    }
    if (query.category === 'other') choices.push(c.nor(prior))
    where.push(choices.length ? c.or(choices) : { _id: c.in([]) })
  }
  return s.store.queryPage('notifications', { where: c.and(where), orderBy: [['created_at', 'desc'], ['_id', 'desc']], page: query.page, pageSize: query.pageSize })
}
