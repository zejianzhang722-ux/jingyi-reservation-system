// 统一时间展示：ISO（UTC）转北京时间「YYYY-MM-DD HH:mm」；已是本地时间则原样规整
function pad(value) {
  return value < 10 ? '0' + value : String(value)
}

function datetime(value, empty) {
  if (!value) return empty || '-'
  var text = String(value)
  var match = text.match(/^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})/)
  var isUtc = /Z$/.test(text) || /[+-]\d{2}:?\d{2}$/.test(text)
  if (match) {
    if (!isUtc) return match[1] + '-' + match[2] + '-' + match[3] + ' ' + match[4] + ':' + match[5]
    var utc = Date.UTC(+match[1], +match[2] - 1, +match[3], +match[4], +match[5])
    var zone = text.match(/([+-])(\d{2}):?(\d{2})$/)
    if (zone) {
      if (+zone[2] > 23 || +zone[3] > 59) return empty || '-'
      utc -= (zone[1] === '+' ? 1 : -1) * (+zone[2] * 60 + +zone[3]) * 60000
    }
    var beijing = new Date(utc + 8 * 3600000)
    return beijing.getUTCFullYear() + '-' + pad(beijing.getUTCMonth() + 1) + '-' + pad(beijing.getUTCDate()) +
      ' ' + pad(beijing.getUTCHours()) + ':' + pad(beijing.getUTCMinutes())
  }
  var parsed = new Date(text)
  if (isNaN(parsed.getTime())) return empty || '-'
  var local = new Date(parsed.getTime() + 8 * 3600000)
  return local.getUTCFullYear() + '-' + pad(local.getUTCMonth() + 1) + '-' + pad(local.getUTCDate()) +
    ' ' + pad(local.getUTCHours()) + ':' + pad(local.getUTCMinutes())
}

function date(value, empty) {
  return datetime(value, empty).slice(0, 10)
}

module.exports = { datetime: datetime, date: date }
