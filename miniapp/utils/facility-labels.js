var LABELS = {
  aircon: '空调', air_conditioning: '空调', air_conditioner: '空调', ac: '空调',
  power: '电源插座', power_socket: '电源插座', socket: '电源插座', outlet: '电源插座',
  projector: '投影仪', projection: '投影仪', whiteboard: '白板',
  wifi: '无线网络', wi_fi: '无线网络', wireless_network: '无线网络',
  screen: '显示屏', display: '显示屏', tv: '电视', computer: '电脑', pc: '电脑',
  audio: '音响', sound: '音响', speaker: '音响', microphone: '麦克风',
  desk: '书桌', table: '桌子', chair: '座椅', chairs: '座椅',
  mirror: '镜子', storage: '储物柜', water: '饮水设备', lighting: '照明'
}
function labels(value) {
  if (typeof value === 'string') {
    var text = value.trim()
    if (text.charAt(0) === '[') { try { value = JSON.parse(text) } catch (error) {} }
    if (typeof value === 'string') value = value.split(/[,，;；]/)
  }
  if (!Array.isArray(value)) return []
  var result = []
  value.forEach(function (item) {
    if (item && typeof item === 'object') item = item.label || item.name || item.value || item.code
    if (typeof item !== 'string' || !item.trim()) return
    var raw = item.trim(), key = raw.toLowerCase().replace(/[\s-]+/g, '_')
    var label = LABELS[key] || raw
    if (result.indexOf(label) < 0) result.push(label)
  })
  return result
}
module.exports = { labels: labels }
