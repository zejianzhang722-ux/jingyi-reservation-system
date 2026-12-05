function shouldReduceMotion() {
  if (typeof wx === 'undefined') return false
  var mode = wx.getStorageSync('reducedMotion') || 'auto'
  if (mode === 'on') return true
  if (mode === 'off') return false
  try {
    var device = wx.getDeviceInfo ? wx.getDeviceInfo() : wx.getSystemInfoSync()
    return device.benchmarkLevel > 0 && device.benchmarkLevel < 20
  } catch (error) { return false }
}
function replayPageMotion(page, schedule) {
  if (!page || typeof page.setData !== 'function') return
  var reduced = shouldReduceMotion()
  page.setData({ pageMotionActive: false, reducedMotion: reduced })
  if (reduced) return
  var runNext = schedule
  if (!runNext && typeof wx !== 'undefined' && typeof wx.nextTick === 'function') runNext = wx.nextTick
  if (!runNext) runNext = function (callback) { setTimeout(callback, 16) }
  runNext(function () {
    if (!page._hidden) page.setData({ pageMotionActive: true })
  })
}
module.exports = { replayPageMotion: replayPageMotion, shouldReduceMotion: shouldReduceMotion }
