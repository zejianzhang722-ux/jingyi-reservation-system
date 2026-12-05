const {creditRules}=require('./resident-data')
async function read(req,s){
 const id=req.query?.roomId
 const room=id?await s.store.get('rooms',id):{}
 if(id&&!room)s.fail('功能房不存在',404)
 const config=(await s.store.get('system_config','reservation'))?.value||{}
 const rules=await require('./room-rules').effective(s.store,room),credit=await creditRules(s.store)
 const content=require('./usage-content')(rules,credit,room)
 const faqList=[
  {q:'如何预约功能房？',a:'选择功能房、日期及可约时间，填写信息提交。个人或团队入口按房间设置显示；自习室按座位预约。'},
  {q:'如何取消预约？',a:'在我的预约详情操作，预约开始前'+(config.cancelBeforeHours??3)+'小时可取消；团队由发起人取消。维护冲突由系统自动取消，不扣信用分。'},
  {q:'如何签到？',a:'当前默认开始前'+rules.checkinBeforeMinutes+'分钟至开始后'+rules.checkinAfterMinutes+'分钟可签到，最迟不得超过预约结束时间；房间自定义时以预约详情显示为准。点击现场签到，从房间已开启的方式中选择二维码或实时拍照；拍照预览水印并确认后才完成签到。'},
  {q:'未到签到时间怎么办？',a:'预约详情和现场签到页面会显示距签到开放的倒计时；到点后自动启用已开放的签到方式。'},
  {q:'需要签退吗？',a:'不需要。完成一次签到即可，预约结束后系统自动完成使用记录；请按时离开并整理空间。'},
  {q:'到了签到时间还未审核怎么办？',a:'未通过审核前不能签到；审核人员仍可在签到截止前处理。超过签到截止仍未完成审核时，系统自动取消、释放名额并通知，不扣信用分。已过期预约不能再补批通过，请重新预约。'},
  {q:'信用分低还能预约吗？',a:'信用分不限制登录，按区间调整预约日期、次数和时段；与房间限制取更严格范围。最新规则与实际加减分在信用分明细查看。'},
  {q:'如何完成组团？',a:'填写含本人在内的实际名单，学号和姓名须匹配账号。其他成员在'+rules.invitationMinutes+'分钟内且最迟在预约开始前接受或填写原因拒绝；全员接受即成团，仍按房间要求审批。任意一人拒绝或超时则失败释放时段。'},
  {q:'团队需要每个人签到吗？',a:'任意一名已确认参与者完成签到即可代表整团到场，系统记录实际签到人。'},
  {q:'为什么没有收到微信通知？',a:'微信消息需要本人授权对应模板且订阅次数有效；站内消息会保存具体结果，可在消息页查看。'},
  {q:'维护期间还能预约其他时间吗？',a:'可以。定时维护只禁止预约维护区间；与已有预约冲突会自动取消并通知。长期关闭才关闭预约入口。'}
 ]
 return {content,rules,creditRules:credit,faqList,updatedAt:new Date().toISOString()}
}
module.exports={read}
