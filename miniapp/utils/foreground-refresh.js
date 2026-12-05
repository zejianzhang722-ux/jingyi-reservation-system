// Refresh visible pages only. Reconnection and returning to a page refresh
// immediately; schedule the next tick after completion to avoid overlapping work.
function stop(page) {
  var state = page._foregroundRefresh
  if (!state) return
  state.active = false
  clearTimeout(state.timer)
  if (state.onNetwork && typeof wx.offNetworkStatusChange === 'function') wx.offNetworkStatusChange(state.onNetwork)
  page._foregroundRefresh = null
}
function start(page, load, interval) {
  stop(page)
  var state = { active: true, timer: null, pending: null }
  page._foregroundRefresh = state
  function refresh() {
    if (!state.active) return Promise.resolve()
    if (state.pending) return state.pending
    clearTimeout(state.timer)
    state.pending = Promise.resolve().then(function () { return load.call(page) }).catch(function () {}).then(function () {
      state.pending = null
      if (state.active) state.timer = setTimeout(refresh, page.data.isOffline ? 3000 : (interval || 10000))
    })
    return state.pending
  }
  if (typeof wx.onNetworkStatusChange === 'function' && typeof wx.offNetworkStatusChange === 'function') {
    state.onNetwork = function (event) { if (event.isConnected) refresh() }
    wx.onNetworkStatusChange(state.onNetwork)
  }
  return refresh()
}
module.exports = { start: start, stop: stop }
