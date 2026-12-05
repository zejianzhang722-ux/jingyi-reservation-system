function getCheckinWindow(reservation, now) {
  var r = reservation || {}, rules = r.effectiveRules || (r.room || {}).effectiveRules || {}
  var methods = Array.isArray(rules.checkinMethods) ? rules.checkinMethods.filter(function(m){return m === 'qrcode' || m === 'photo'}) : ['qrcode','photo']
  var start = Date.parse(r.date + 'T' + String(r.startTime || r.start_time || '').slice(0,5) + ':00+08:00')
  var end = Date.parse(r.date + 'T' + String(r.endTime || r.end_time || '').slice(0,5) + ':00+08:00')
  var current = now === undefined ? Date.now() : Number(now)
  var open = start - Number(rules.checkinBeforeMinutes == null ? 15 : rules.checkinBeforeMinutes)*60000
  var close = Math.min(end, start + Number(rules.checkinAfterMinutes == null ? 15 : rules.checkinAfterMinutes)*60000)
  var valid = isFinite(open) && isFinite(close), approved = ['approved','confirmed'].indexOf(r.status)>=0
  var early = valid && current < open, expired = !valid || current > close || current >= end
  var seconds = Math.max(0,Math.ceil((open-current)/1000))
  function pad(n){return String(n).padStart(2,'0')}
  var countdown = early ? pad(Math.floor(seconds/3600))+'时'+pad(Math.floor(seconds/60)%60)+'分'+pad(seconds%60)+'秒' : ''
  return {methods:methods, early:early, expired:expired, canEnter:approved && !expired && methods.length>0, canSubmit:approved && valid && !early && !expired && methods.length>0, countdown:countdown,
    message: !approved ? (['checked_in','using','completed'].indexOf(r.status)>=0 ? '已签到' : '当前预约不可签到') : expired ? '签到已截止' : early ? '距签到开放 '+countdown : methods.length ? '签到已开放' : '暂未开放签到方式'}
}
module.exports={getCheckinWindow:getCheckinWindow}
