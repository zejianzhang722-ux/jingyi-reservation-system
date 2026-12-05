const assert=require('node:assert/strict'),{createStore}=require('../miniapp/cloudfunctions/reservationApi/store')
const category=require('../miniapp/cloudfunctions/reservationApi/notification-category')
const condition=(obj,row)=>typeof obj==='function'?obj(row):Object.entries(obj).every(([k,v])=>typeof v==='function'?v(row[k]):v instanceof RegExp?v.test(row[k]||''):v===row[k])
const command={and:xs=>row=>xs.every(x=>condition(x,row)),or:xs=>row=>xs.some(x=>condition(x,row)),nor:xs=>row=>!xs.some(x=>condition(x,row)),exists:x=>v=>(v!==undefined)===x,in:xs=>v=>xs.includes(v),gte:x=>v=>v>=x}
let reads=0,counts=0
const rows=Array.from({length:180},(_,i)=>({_id:String(i).padStart(4,'0'),id:i,user_id:1,type:i%2?'reservation_reminder':'credit_changed',is_read:0,created_at:String(i).padStart(4,'0')}))
rows.push({...rows[0],_id:'evil',_openid:'foreign'});rows.push({...rows[0],_id:'admin',recipient_role:'admin'});rows.push({...rows[0],_id:'other',user_id:2})
const database={command,RegExp:({regexp,options})=>new RegExp(regexp,options),collection(){let predicate=()=>true,sort=[],skip=0,limit=100;const query={where(w){predicate=r=>condition(w,r);return this},orderBy(k,d){sort.push([k,d]);return this},skip(n){skip=n;return this},limit(n){limit=n;return this},async count(){counts++;return {total:rows.filter(predicate).length}},async get(){let out=rows.filter(predicate);out.sort((a,b)=>{for(const [k,d]of sort){let x=String(a[k]).localeCompare(String(b[k]));if(x)return x*(d==='desc'?-1:1)}return 0});out=out.slice(skip,skip+limit);reads+=out.length;return {data:out}}};return query}}
async function run(){const store=createStore(database);assert.equal(typeof store.queryPage,'function');const page=await store.queryPage('notifications',{where:{user_id:1},page:2,pageSize:20,orderBy:[['created_at','desc']]});assert.equal(page.total,181);assert.equal(page.list.length,20);assert.equal(reads,20);assert.equal(counts,1)
 const load=require('../miniapp/cloudfunctions/reservationApi/notification-page');reads=0
 const unread=await load({path:'/notification/unread-count',user:{id:1,role:'student'},query:{}},{store});assert.equal(unread.count,180);assert.equal(reads,1);reads=0
 const result=await load({user:{id:1,role:'student'},query:{category:'reminder',page:2,pageSize:20}},{store});assert.equal(result.total,90);assert.equal(result.list.length,20);assert.equal(reads,20);assert(result.list.every(r=>category(r.type)==='reminder'))
 const admin=await load({user:{id:1,role:'admin'},query:{}},{store});assert.equal(admin.total,1);assert.equal(admin.list[0]._id,'admin')
 const impossible=await load({user:{id:1,role:'student'},query:{category:'unknown'}},{store});assert.equal(impossible.total,0)
 const types=['dance_group_reserved','dance_group_released','noshow','credit_noshow','poster','group','feedback','waitlist','violation','reservation_reminder','reservation_ending','reservation_approved','audit_pending','system_announcement','unknown','',undefined]
 rows.splice(0,rows.length,...types.map((type,i)=>({_id:String(i),user_id:1,type,created_at:String(i)})))
 for(const value of [...new Set(types.map(category))]){const result=await load({user:{id:1,role:'student'},query:{category:value}},{store});assert.deepEqual(result.list.map(r=>r.type).sort(),types.filter(t=>category(t)===value).sort())}
 console.log('Cloud bounded notification queries passed')}
run().catch(e=>{console.error(e);process.exitCode=1})
