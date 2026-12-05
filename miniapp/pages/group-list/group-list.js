var request = require('../../utils/request')

// 状态文本与颜色在 JS 层预计算，WXML 不可调用方法。
var STATUS_TEXT = {
  inviting:'待成员确认',formed:'已成团',failed:'组团失败',expired:'邀请已超时',pending: '待审核',
  counselor_pending: '待重点复核',
  approved: '已通过',
  rejected: '未通过',
  cancelled: '已解散'
}
var STATUS_COLOR = {
  pending: '#FA8C16',
  counselor_pending: '#FA8C16',
  approved: '#1890FF',
  rejected: '#FF4D4F',
  cancelled: '#999999'
}

Page({
  data: {
    groups: [],
    loading: true,
    hasMore: false,
    loadError: ''
  },

  onLoad: function () {},

  onShow: function () {
    this._hidden = false
    // 从详情页返回时刷新，保证状态与人数同步
    this.loadGroups()
  },

  onPullDownRefresh: function () {
    this.loadGroups()
  },

  onHide: function () { this._hidden = true; this._version = (this._version || 0) + 1 },
  onUnload: function () { this.onHide() },
  onLoadMore: function () { if (!this.data.loading && this.data.hasMore) this.loadGroups(true) },
  onReachBottom: function () { this.onLoadMore() },
  loadGroups: function (append) {
    var that = this
    var version = this._version = (this._version || 0) + 1
    var page = append === true ? (this._page || 1) + 1 : 1
    this.setData({ loading: true, loadError: '' })
    request.get('/groups/mine', { page: page, pageSize: 20 }).then(function (data) {
      if (that._hidden || version !== that._version) return
      var list = (data && data.list) || []
      var groups = list.map(function (g) {
        return Object.assign({}, g, {
          statusText: STATUS_TEXT[g.status] || STATUS_TEXT[g.approvalStatus] || '未知',
          statusColor: STATUS_COLOR[g.approvalStatus] || '#999999',
          roleText: g.isCreator ? '我发起的' : g.myStatus === 'invited' ? '邀请我确认' : '我参与的'
        })
      })
      that._page = page
      that.setData({ groups: (append === true ? that.data.groups : []).concat(groups), loading: false, hasMore: typeof data.total === 'number' ? page * 20 < data.total : list.length === 20 })
      wx.stopPullDownRefresh()
    }).catch(function () {
      if (that._hidden || version !== that._version) return
      that.setData({ loading: false, loadError: '加载失败，下拉刷新重试' })
      wx.stopPullDownRefresh()
    })
  },

  onGroupTap: function (e) {
    var id = e.currentTarget.dataset.id
    if (!id) return
    wx.navigateTo({
      url: '/pages/group-reserve/group-reserve?mode=detail&groupId=' + id
    })
  },

  onGoRoomList: function () {
    wx.navigateTo({ url: '/pages/room-list/room-list?groupMode=1' })
  }
})
