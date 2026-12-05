var request = require('../../utils/request')
var localData = require('../../utils/local-data')
var subscribeMessage = require('../../services/subscribeMessage')

Page({
  data: {
    form: {
      title: '',
      content: '',
      organization: '',
      contactPerson: '',
      contactPhone: '',
      startDate: '',
      endDate: '',
      posterImage: ''
    },
    submitting: false,
    posterLocations: []
  },

  onLoad: function () {
    this.loadPosterLocations()
  },

  loadPosterLocations: function () {
    var that = this
    request.get('/poster/locations', {}, { silent: true }).then(function (data) {
      that.setData({ posterLocations: data || [] })
    }).catch(function () {
      that.setData({ posterLocations: [] })
      wx.showToast({ title: '位置加载失败，请重试', icon: 'none' })
    })
  },

  onPositionChange: function (e) {
    this._submissionKey=null
    var row = this.data.posterLocations[Number(e.detail.value)]
    if (row) this.setData({ 'form.positionId': row.id, positionName: row.name })
  },
  onTitleInput: function (e) {
    this._submissionKey=null
    this.setData({ 'form.title': e.detail.value })
  },

  onContentInput: function (e) {
    this._submissionKey=null
    this.setData({ 'form.content': e.detail.value })
  },

  onOrganizationInput: function (e) {
    this._submissionKey=null
    this.setData({ 'form.organization': e.detail.value })
  },

  onContactPersonInput: function (e) {
    this._submissionKey=null
    this.setData({ 'form.contactPerson': e.detail.value })
  },

  onContactPhoneInput: function (e) {
    this._submissionKey=null
    this.setData({ 'form.contactPhone': e.detail.value })
  },

  onStartDateChange: function (e) {
    this._submissionKey=null
    this.setData({ 'form.startDate': e.detail.value })
  },

  onEndDateChange: function (e) {
    this._submissionKey=null
    this.setData({ 'form.endDate': e.detail.value })
  },

  onPreviewPoster: function () {
    var url = this.data.posterPreview || this.data.form.posterImage
    if (!url) return
    wx.previewImage({ current: url, urls: [url] })
  },

  onChooseImage: function () {
    var that = this
    wx.chooseImage({
      count: 1,
      sizeType: ['compressed'],
      sourceType: ['album', 'camera'],
      success: function (res) {
        var tempFilePath = res.tempFilePaths[0]
        that.uploadImage(tempFilePath)
      }
    })
  },

  uploadImage: function (filePath) {
    var that = this
    if (this.data.uploading) return
    this.setData({ uploading: true })
    require('../../utils/upload-image').upload(filePath).then(function(data) {
      that._submissionKey=null
      that.setData({ 'form.posterImage': data.url, posterPreview: data.previewUrl || data.url })
    }).catch(function(error) {
      wx.showToast({ title: error.message || '上传失败，请重试', icon: 'none' })
    }).then(function() { that.setData({ uploading: false }) })
  },

  onSubmit: function () {
    if(this.data.submitting)return Promise.resolve()
    var form = this.data.form
    if (this.data.uploading) return
    if (!form.positionId) { wx.showToast({ title: "请选择张贴位置", icon: "none" }); return }
    if (!form.title) {
      wx.showToast({ title: '请填写标题', icon: 'none' })
      return
    }
    if (!form.organization) {
      wx.showToast({ title: '请填写发起方', icon: 'none' })
      return
    }
    if (!form.contactPerson) {
      wx.showToast({ title: '请填写联系人', icon: 'none' })
      return
    }
    if (!/^\d{11}$/.test(String(form.contactPhone||'').trim())) {
      wx.showToast({ title: '联系电话须为11位数字', icon: 'none' })
      return
    }

    var that = this
    this.setData({ submitting: true })

    subscribeMessage.requestSubscribe(['POSTER'])
    this._submissionKey=this._submissionKey||(Date.now().toString(36)+'-'+Math.random().toString(36).slice(2))
    return request.post('/poster', Object.assign({},form,{contactPhone:String(form.contactPhone).trim(),requestId:this._submissionKey})).then(function () {
      that.setData({ submitting: false })
      wx.showToast({ title: '申请已提交', icon: 'success' })
      setTimeout(function () {
        wx.navigateBack()
      }, 1500)
    }).catch(function (error) {
      that.setData({ submitting: false })
      wx.showToast({ title: error.message || '提交失败，请重试', icon: 'none' })
    })
  }
})
