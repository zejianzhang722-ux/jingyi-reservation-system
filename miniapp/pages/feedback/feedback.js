var request = require('../../utils/request')
var subscribeMessage = require('../../services/subscribeMessage')

Page({
  data: {
    form: {
      type: 'suggestion',
      content: '',
      contact: ''
    },
    typeOptions: ['建议', '问题反馈', '功能请求', '其他'],
    typeValues: ['suggestion', 'bug', 'feature', 'other'],
    typeIndex: 0,
    submitting: false,
    faqList: [],
    helpError: ''
  },

  onShow: function () { return this.loadHelp() },
  loadHelp: function () {
    var that=this
    return request.get('/help',{}, {silent:true}).then(function(data){that.setData({faqList:data.faqList||[],helpError:''})}).catch(function(){that.setData({helpError:'帮助内容暂未加载，请重试'})})
  },

  onTypeChange: function (e) {
    this.setData({
      typeIndex: e.detail.value,
      'form.type': this.data.typeValues[e.detail.value]
    })
  },

  onContentInput: function (e) {
    this.setData({ 'form.content': e.detail.value })
  },

  onContactInput: function (e) {
    this.setData({ 'form.contact': e.detail.value })
  },

  onSubmit: function () {
    if(this.data.submitting)return
    if (!this.data.form.content) {
      wx.showToast({ title: '请填写反馈内容', icon: 'none' })
      return
    }

    var that = this
    this.setData({ submitting: true })

    subscribeMessage.requestSubscribe(['FEEDBACK'])
    request.post('/feedback', this.data.form).then(function () {
      that.setData({ submitting: false })
      wx.showToast({ title: '提交成功', icon: 'success' })
      setTimeout(function () {
        wx.navigateBack()
      }, 1500)
    }).catch(function () {
      that.setData({ submitting: false })
      wx.showToast({ title: '提交失败，请重试', icon: 'none' })
    })
  },

  onFaqToggle: function (e) {
    var index = e.currentTarget.dataset.index
    var faqList = this.data.faqList
    faqList[index].expanded = !faqList[index].expanded
    this.setData({ faqList: faqList })
  }
})
