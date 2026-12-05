function target(row) {
  const latest=row.data?.latest||{},keys=[['posterId','poster'],['feedbackId','feedback'],['reservationId','reservation'],['groupId','group']]
  const entry=keys.find(([key])=>/^[1-9]\d{0,15}$/.test(String(latest[key]||'')))
  return 'pages/admin-notification/admin-notification?kind='+(entry?entry[1]:'home')+(entry?'&id='+encodeURIComponent(latest[entry[0]]):'')+'&recipient='+encodeURIComponent(row.user_id)
}
module.exports={target}
