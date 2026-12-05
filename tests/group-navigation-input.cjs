const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
let definition, posts = [], toasts = [], rejectPost, resolvePost;
const request = {post(url, payload) { posts.push(payload); return new Promise((resolve, reject) => { resolvePost = resolve; rejectPost = reject; }); }};
vm.runInNewContext(fs.readFileSync('miniapp/pages/group-reserve/group-reserve.js','utf8'), {
 Page(p) { definition = p; }, getApp() { return {globalData:{userInfo:{studentId:'100',name:'本人'}}}; },
 require(p) { return p.endsWith('/request') ? request : p.endsWith('room-booking-policy') ? require('../miniapp/utils/room-booking-policy') : {requestSubscribe(){}}; },
 wx:{showToast(p){toasts.push(p.title);}}
});
function instance(){return {...definition, data:JSON.parse(JSON.stringify(definition.data)), onRetry(){}, setData(p){for(const [key,value] of Object.entries(p)){let parts=key.split('.'), obj=this.data;while(parts.length>1)obj=obj[parts.shift()];obj[parts[0]]=value;}}};}
// Reproduce the exact query serialization used by reservation-confirm.onSubmit.
function navigate(draft){
 let confirm, url;
 vm.runInNewContext(fs.readFileSync('miniapp/pages/reservation-confirm/reservation-confirm.js','utf8'),{Page(p){confirm=p;},require(){return {};},wx:{navigateTo(p){url=p.url;}}});
 confirm.data={...JSON.parse(JSON.stringify(confirm.data)),roomId:draft.roomId,date:draft.date,startHour:17,startMin:45,endHour:18,endMin:15,reservationMode:'group',groupFields:{title:draft.title,maxMembers:draft.maxMembers,description:draft.description}};
 confirm.validateForm=()=>'';
 confirm.onSubmit();
 return Object.fromEntries(url.split('?')[1].split('&').map(part=>part.split('=')));
}
(async()=>{
 let p=instance();p.onLoad(navigate({roomId:1,title:'小组学习 100% 完成',description:'讨论 A&B + C',date:'2026-12-05',startTime:'17:45',endTime:'18:15',maxMembers:2}));
 assert.equal(p.data.form.title,'小组学习 100% 完成');assert.equal(p.data.form.description,'讨论 A&B + C');assert.equal(p.data.form.startHour,'17:45');assert.equal(p.data.form.endHour,'18:15');assert.equal(p.data.form.maxMembers,2);
 let raw=instance();raw.onLoad({roomId:'1',title:'完成100%（保留）',description:'错误转义 %E4%ZZ',startTime:'9:05',endTime:'10:00'});assert.equal(raw.data.form.title,'完成100%（保留）');assert.equal(raw.data.form.description,'错误转义 %E4%ZZ');assert.equal(raw.data.form.startHour,'09:05');
 p.data.room={type:'meeting_room',status:'open',capacity:20,booking_mode:'both'};p.data.participants=[{studentId:'200',name:'同学'}];
 assert.equal(p.validateGroupForm(),'');
 for(const time of ['17%3A45','17:46','25:00','abc']){p.data.form.startHour=time;assert.match(p.validateGroupForm(),/时间|5分钟/);}
 p.data.form.startHour='17:45';p.data.form.maxMembers=2.5;assert.match(p.validateGroupForm(),/人数/);p.data.form.maxMembers=2;
 const pending=p.onCreateGroup();p.onCreateGroup();assert.equal(posts.length,1);assert.equal(posts[0].maxMembers,2);assert.equal(posts[0].startTime,'17:45');assert.equal(posts[0].endTime,'18:15');assert.equal(posts[0].title,'小组学习 100% 完成');rejectPost({message:'参与人学号或姓名不匹配，请检查'});await pending;assert.equal(toasts.at(-1),'参与人学号或姓名不匹配，请检查');assert.equal(p.data.submitError,'参与人学号或姓名不匹配，请检查');assert.equal(p.data.submitting,false);
 const success=p.onCreateGroup();resolvePost({id:9,status:'inviting',members:[]});await success;p.onCreateGroup();assert.equal(posts.length,2,'completed create must not create again');
 console.log('group navigation/input checks passed');
})().catch(e=>{console.error(e);process.exitCode=1;});
