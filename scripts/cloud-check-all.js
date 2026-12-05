const {spawnSync}=require('node:child_process')
const checks=['cloud-auth-check','cloud-accounts-check','cloud-reservations-check','cloud-management-check','cloud-checkin-check','cloud-verification-check','cloud-verification-spaces-check','cloud-content-check','cloud-content-upload-check','cloud-content-page-check','cloud-operations-check','cloud-scheduler-check','cloud-push-check','cloud-backup-check','cloud-backup-recovery-check','cloud-readiness-check','cloud-page-failure-check','cloud-transport-check','wechat-cloud-check','request-refresh-check','network-config-check']
let failures=0
checks.unshift('cloud-table-sort-check')
checks.unshift('cloud-query-page-check')
checks.unshift('cloud-poster-flow-check')
checks.unshift('cloud-admin-notice-return-check')
checks.unshift('cloud-notification-audit-check')
checks.unshift('cloud-checkin-status-check')
checks.unshift('cloud-filter-profile-import-check','cloud-management-list-filters-check','cloud-account-lifecycle-check','admin-reservation-fields-backend-check','approval-expiry-check','checkin-policy-boundaries-check','checkin-policy-backend-check','cloud-store-trust-check','cloud-admin-api-gaps-check')
for(const name of checks){const r=spawnSync(process.execPath,['scripts/'+name+'.js'],{stdio:'inherit'});if(r.status!==0)failures++}
console.log(`${checks.length-failures}/${checks.length} checks passed`)
process.exitCode=failures?1:0
