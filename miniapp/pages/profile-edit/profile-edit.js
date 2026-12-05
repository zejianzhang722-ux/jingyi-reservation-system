var request = require('../../utils/request')
var auth = require('../../utils/auth')

Page({
  data: {
    form: { name: '', studentNo: '', phone: '', email: '', college: '', buildingName: '', dormRoom: '', gender: '', grade: '', major: '' },
    genderOptions: ['未填写', '男', '女'],
    genderIndex: 0,
    loadError: '',
    saving: false
  },
  onLoad: function () {
    this._dirtyFields = {}
    this.applyProfile(auth.getUserInfo() || {})
    return this.loadProfile()
  },
  applyProfile: function (user) {
    var gender = user.gender === '男' ? 'male' : user.gender === '女' ? 'female' : user.gender || ''
    if (['male', 'female'].indexOf(gender) < 0) gender = ''
    var next = {name:user.name || user.real_name || user.student_name || '',studentNo:user.student_no || user.studentNo || '',phone:user.phone || '',email:user.email || '',college:user.college || '',buildingName:user.building_name || user.buildingName || '未分配',dormRoom:user.dorm_room || user.dormRoom || '',gender:gender,grade:user.grade || '',major:user.major || ''}
    var update = {}, that = this
    Object.keys(next).forEach(function (key) { if (!(that._dirtyFields || {})[key]) update['form.' + key] = next[key] })
    var shownGender = (this._dirtyFields || {}).gender ? this.data.form.gender : gender
    update.genderIndex = Math.max(0, ['', 'male', 'female'].indexOf(shownGender))
    this.setData(update)
  },
  loadProfile: function () {
    var that = this, version = this._loadVersion = (this._loadVersion || 0) + 1
    return request.get('/user/profile', {}, {silent:true}).then(function (data) {
      if (version !== that._loadVersion) return
      auth.setUserInfo(data);that.applyProfile(data);that.setData({loadError:''})
    }).catch(function () { if (version === that._loadVersion) that.setData({loadError:'最新资料暂未加载，可点击重试'}) })
  },
  editField: function (field, value) { this._dirtyFields = this._dirtyFields || {};this._dirtyFields[field] = true;var update = {};update['form.' + field] = value;this.setData(update) },
  onPhoneInput: function (e) { this.editField('phone',e.detail.value) },
  onEmailInput: function (e) { this.editField('email',e.detail.value) },
  onCollegeInput: function (e) { this.editField('college',e.detail.value) },
  onDormRoomInput: function (e) { this.editField('dormRoom',e.detail.value) },
  onGradeInput: function (e) { this.editField('grade',e.detail.value) },
  onMajorInput: function (e) { this.editField('major',e.detail.value) },
  onGenderChange: function (e) { var index=Number(e.detail.value);if(index<0||index>2||!Number.isInteger(index))return;this.editField('gender',['','male','female'][index]);this.setData({genderIndex:index}) },
  onSave: function () {
    if (this.data.saving) return Promise.resolve()
    var that = this
    if (!this.data.form.name) { wx.showToast({ title: '请输入姓名', icon: 'none' }); return }
    var form = this.data.form
    var email = String(form.email || '').trim(), phone = String(form.phone || '').trim()
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { wx.showToast({title:'请输入有效邮箱',icon:'none'});return }
    if (phone && !/^\+?[0-9 -]{6,30}$/.test(phone)) { wx.showToast({title:'请输入有效联系电话',icon:'none'});return }
    this._loadVersion = (this._loadVersion || 0) + 1
    this.setData({ saving: true })
    return request.put('/user/profile', {phone:phone,email:email,college:form.college || '',dorm_room:form.dormRoom || '',gender:form.gender || '',grade:form.grade || '',major:form.major || ''}).then(function (data) {
      auth.setUserInfo(data)
      that.setData({ saving: false })
      wx.showToast({ title: '保存成功', icon: 'success' })
      setTimeout(function () { wx.navigateBack() }, 1000)
    }).catch(function (error) {
      that.setData({ saving: false })
      wx.showToast({ title: error.message || '保存失败，请重试', icon: 'none' })
    })
  }
})
