// 页面标题的默认值；会长团在后台保存后，以云端名称为准。
const info = { name: '敬一有约' }

function refresh() {
  return require('../utils/request').get('/app-info', {}, { silent: true }).then(function (data) {
    if (data && typeof data.name === 'string' && data.name.trim()) info.name = data.name.trim()
    return info.name
  }).catch(function () { return info.name })
}

function applyPage(page) {
  return refresh().then(function (name) {
    if (page && typeof page.setData === 'function') page.setData({ appName: name })
    if (typeof wx.setNavigationBarTitle === 'function') wx.setNavigationBarTitle({ title: name })
    return name
  })
}

info.refresh = refresh
info.applyPage = applyPage
module.exports = info
