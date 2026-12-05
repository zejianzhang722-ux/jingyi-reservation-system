function lead(room){var rules=room&&room.effectiveRules||room||{};var value=Number(rules.checkinBeforeMinutes ?? 15);return Number.isFinite(value)&&value>=0?value:15}
function earliest(now,room) {return new Date(Math.ceil((now.getTime()+lead(room)*60000)/300000)*300000+8*3600000).toISOString().slice(11,16)}
function valid(h,m){return Number.isInteger(h)&&h>=0&&h<24&&Number.isInteger(m)&&m>=0&&m<60&&m%5===0}
var hours=Array.from({length:24},function(_,i){return String(i).padStart(2,'0')+'时'})
var mins=Array.from({length:12},function(_,i){return String(i*5).padStart(2,'0')+'分'})
function compute(){
 var now=new Date(),today=new Date(now.getTime()+8*3600000).toISOString().slice(0,10),lower=this.data.openHour*60
 if(this.data.selectedDate===today){var t=earliest(now,this.data.room).split(':');lower=Math.max(lower,Number(t[0])*60+Number(t[1]));if(new Date(now.getTime()+lead(this.data.room)*60000+8*3600000).toISOString().slice(0,10)!==today)lower=1440}
 var start=Math.max(lower,Math.ceil(((this.data.selectedStartHour||0)*60+(this.data.selectedStartMin||0))/5)*5)
 var end=Math.max(start+30,(this.data.selectedEndHour||0)*60+(this.data.selectedEndMin||0))
 this.setData({timeColumns:[hours,mins],selectedStartHour:Math.floor(start/60),selectedStartMin:start%60,selectedEndHour:Math.floor(end/60),selectedEndMin:end%60,startPickerValue:[Math.min(23,Math.floor(start/60)),start%60/5],endPickerValue:[Math.min(23,Math.floor(end/60)),Math.floor(end%60/5)]})
 this.updateTimeDisplay()
}
function change(page,event,start){var v=event.detail.value,p={};p[start?'selectedStartHour':'selectedEndHour']=Number(v[0]);p[start?'selectedStartMin':'selectedEndMin']=Number(v[1])*5;p[start?'startPickerValue':'endPickerValue']=v;page.setData(p);page.updateTimeDisplay()}
function error(data){var h=data.selectedStartHour,m=data.selectedStartMin||0,eh=data.selectedEndHour,em=data.selectedEndMin||0;if(!valid(h,m)||!valid(eh,em))return '请选择0—23时及5分钟的倍数';var start=h*60+m,end=eh*60+em;var open=data.room&&data.room.open_start_time||'08:00',close=data.room&&data.room.open_end_time||'23:00';var n=function(t){var a=t.split(':');return Number(a[0])*60+Number(a[1])};if(start<n(open)||end>n(close))return '所选时间不在空间开放时段内';var stamp=Date.parse(data.selectedDate+'T'+String(h).padStart(2,'0')+':'+String(m).padStart(2,'0')+':00+08:00');if(stamp<Date.now()+lead(data.room)*60000)return '请预留'+lead(data.room)+'分钟签到窗口，重新选择开始时间';if(end-start<30)return '预约时长不能少于30分钟';return ''}
module.exports={earliest:earliest,valid:valid,compute:compute,change:change,error:error}
