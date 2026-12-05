module.exports = function (rules, credit, room) {
  rules = rules || {}; credit = credit || {}; room = room || {}
  var days = rules.advanceDays === undefined ? 3 : rules.advanceDays
  var before = rules.checkinBeforeMinutes === undefined ? 15 : rules.checkinBeforeMinutes
  var after = rules.checkinAfterMinutes === undefined ? 15 : rules.checkinAfterMinutes
  var invite = rules.invitationMinutes === undefined ? 30 : rules.invitationMinutes
  var methods = Array.isArray(rules.checkinMethods) ? rules.checkinMethods : ['qrcode','photo']
  var methodText = methods.map(function(method){return method === 'photo' ? '现场相机拍照' : '动态二维码核验'}).join('或')
  var mode = rules.bookingMode === 'personal' ? '本空间仅支持个人预约。' : rules.bookingMode === 'group' ? '本空间仅支持团队组团预约。' : '个人或团队预约形式以所选功能房显示为准。'
  mode += '需审核的预约在通过前不能签到；超过签到截止仍未完成审核时，系统自动取消、通知并释放名额，不扣信用分，过期后不能补批通过。'
  return '功能房使用须知\n\n一、预约次数与开放时间\n可提前'+days+'天预约，并同时满足当前信用分允许的日期、次数和时段；取更严格的范围。每人同一种功能房每日最多3次，低信用区间按明细页规则执行。加入组团也计入，发起人不重复计数。所有预约及已接受的组团不得时间重叠，相邻时段允许。已取消和被拒绝释放次数；待确认组团会临时占用时段。开放时间、最长时长、座位和容量以当前房间规则为准。\n\n二、预约形式与审批\n'+mode+'自习室按座位个人预约，系统检查座位和时间后自动通过。其他空间不需要人工审核时，也由系统验证时间线、容量、信用及时间冲突后自动通过；需要辅导员审批时进入辅导员流程。定时维护或关闭仅影响对应时段，可继续预约其他开放时段；长期关闭将关闭预约入口。\n\n三、组团邀请\n按实际总人数填写名单，含发起人本人；其他成员须填写匹配账号的学号和姓名。受邀人须在创建后'+invite+'分钟内、且最迟在预约开始前接受或填写理由拒绝。全部接受后自动成团；有人工审批要求的房间仍须通过相应审批。任意一人拒绝或超时未确认，组团失败并释放时段，可重新发起。\n\n四、取消、维护与签到\n取消须满足房间及系统取消时限；团队由发起人操作。维护安排与已预约时段冲突时，系统自动取消冲突预约，发送站内通知并尝试微信订阅消息，不扣信用分；请另选时段。已通过预约在开始前'+before+'分钟至开始后'+after+'分钟内可签到。详情页点击现场签到，按房间规则选择'+methodText+'，完成其中一种即可。未到签到开放时间会显示倒计时。拍照须拍清预约空间内部，预览水印并确认后才完成签到，不支持相册选图。任意一名已确认团队成员签到即代表整团签到，并记录实际签到人。超时未签到按当前规则记为爽约，无需签退，预约结束后系统自动完成使用记录，请按时离开并整理空间。\n\n五、信用分与通知\n初始'+(credit.initialScore === undefined ? 100 : credit.initialScore)+'分，上限'+(credit.maxScore === undefined ? 120 : credit.maxScore)+'分；爽约扣'+Math.abs(credit.noshowPenalty === undefined ? 20 : credit.noshowPenalty)+'分。已签到并正常完成预约按规则奖励，其他变动以信用分明细实际记录为准。信用分影响新预约权限，不限制登录；真正停用账号另行处理。站内通知可在消息页查看；微信推送须已授权对应订阅消息，未订阅时请以站内通知为准。\n\n六、使用规范\n保持安静整洁，爱护设施，使用后恢复桌椅并关闭电器。房间位置以楼栋和楼层显示。疑问或异常可在帮助与反馈提交，提交失败请重试。'
}
