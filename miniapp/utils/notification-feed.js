var request=require('./request'),auth=require('./auth'),presenter=require('./notification-presenter'),time=require('./time-format')
function load(page,field,append){
 if(append&&(page.data.loadingMore||!page.data.hasMore))return Promise.resolve()
 var version=(page._notificationVersion||0)+1;page._notificationVersion=version
 function identity(){var user=auth.getUserInfo()||{};return auth.getToken()?auth.getUserRole()+':'+String(user.id||''):''}
 var owner=identity(),role=auth.getUserRole(),next=append?(page.data.page||1)+1:1
 var query={page:next,pageSize:20};if(page.data.currentCategory&&page.data.currentCategory!=='all')query.category=page.data.currentCategory
 page.setData({loading:!append&&!(page.data[field]||[]).length,loadingMore:!!append,loadError:''})
 function current(){return page._notificationVersion===version&&identity()===owner}
 return Promise.all([request.get('/notification',query,{silent:true}),request.get('/notification/unread-count',{}, {silent:true}).catch(function(){return null})]).then(function(result){
  if(!current())return
  var data=result[0]||{},chunk=Array.isArray(data)?data:(data.list||[]),seen={}
  var items=(append?(page.data[field]||[]):[]).concat(chunk).filter(function(row){var key=String(row.id);if(seen[key])return false;seen[key]=true;return true}).map(function(row){
    var view=presenter.present(row,role),read=row.isRead===true||row.is_read===true||Number(row.isRead||row.is_read)===1
    return Object.assign({},view,{is_read:read,isRead:read,unread:!read,timeText:time.datetime(row.createdAt||row.created_at)})
  })
  var count=result[1],total=Number(data.total),hasTotal=data.total!==undefined&&isFinite(total),unread=count?Number(count.count)||0:items.filter(function(row){return row.unread}).length
  var update={page:next,total:hasTotal?total:items.length,hasMore:hasTotal?items.length<total:chunk.length>=20,loading:false,loadingMore:false,loadError:'',unreadCount:unread,unread:unread,unreadScope:count?'all':'loaded'};update[field]=items;page.setData(update)
 }).catch(function(){if(current())page.setData({loading:false,loadingMore:false,loadError:'消息暂时无法更新，请重试。已有内容为上次加载结果。'})})
}
function invalidate(page){page._notificationVersion=(page._notificationVersion||0)+1}
module.exports={load:load,invalidate:invalidate}
