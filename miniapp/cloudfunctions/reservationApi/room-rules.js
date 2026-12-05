const CHECKIN_METHODS = ['qrcode','photo']
const validCheckinMethods = value => Array.isArray(value) && value.length > 0 && value.every(x=>CHECKIN_METHODS.includes(x)) && new Set(value).size===value.length
const DEFAULTS = { advanceDays: 3, checkinBeforeMinutes: 15, checkinAfterMinutes: 15, invitationMinutes: 30 }
function resolve(room = {}, config = {}) {
 const overrides = room.rule_overrides || {}
 const result = {}
 for (const key of Object.keys(DEFAULTS)) {
  const value = overrides[key] ?? config[key] ?? DEFAULTS[key]
  result[key] = Number.isInteger(Number(value)) && Number(value) >= (key === 'invitationMinutes' ? 1 : 0) ? Number(value) : DEFAULTS[key]
 }
 const methods=overrides.checkinMethods ?? config.checkinMethods
 result.checkinMethods=validCheckinMethods(methods)?[...methods]:[...CHECKIN_METHODS]
 const study = ['study_room','study'].includes(room.type)
 const weekdays=overrides.openWeekdays ?? config.openWeekdays
 result.openWeekdays = Array.isArray(weekdays) && weekdays.every(day=>Number.isInteger(day)&&day>=0&&day<=6) ? [...new Set(weekdays)] : [0,1,2,3,4,5,6]
 result.bookingMode = room.booking_mode || (study ? 'personal' : null) || (['seminar_room','dance_room','multi_purpose_hall'].includes(room.type) ? 'group' : 'both')
 result.requireApproval = !!(room.require_approval ?? room.need_audit ?? !study)
 result.requireCounselor = !!(room.require_counselor ?? room.need_counselor_audit ?? false)
 return result
}
async function effective(store, room) { return resolve(room, (await store.get('system_config', 'reservation'))?.value || {}) }
module.exports = { resolve, effective, DEFAULTS, validCheckinMethods }
