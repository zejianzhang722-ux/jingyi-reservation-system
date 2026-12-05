function adminNotice(row){return ['admin','super_admin','counselor','dorm_manager'].includes(row.recipient_role)||row.type==='admin_digest'||row.push_kind==='ADMIN_PENDING'}
function matches(row,user){return String(row.user_id)===String(user.id)&&adminNotice(row)===(user.role!=='student')}
module.exports={adminNotice,matches}
