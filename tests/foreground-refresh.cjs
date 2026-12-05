const assert=require('node:assert/strict')
let timers=[],listener,removed=0,calls=0,resolve
global.setTimeout=(fn,ms)=>{const timer={fn,ms};timers.push(timer);return timer}
global.clearTimeout=timer=>{timers=timers.filter(t=>t!==timer)}
global.wx={onNetworkStatusChange:fn=>{listener=fn},offNetworkStatusChange:()=>{removed++}}
const {start,stop}=require('../miniapp/utils/foreground-refresh'),page={data:{isOffline:false}}
const settle=async()=>{for(let i=0;i<8;i++)await Promise.resolve()}
;(async()=>{const task=start(page,()=>{calls++;return new Promise(r=>{resolve=r})});await settle();assert.equal(calls,1);listener({isConnected:true});await settle();assert.equal(calls,1,'no overlap');stop(page);resolve();await task;assert.equal(timers.length,0,'hidden page cannot schedule timer');assert.equal(removed,1);await start(page,()=>{calls++});assert.equal(timers.length,1);assert.equal(timers[0].ms,10000);page.data.isOffline=true;const t=timers.shift();await t.fn();assert.equal(timers[0].ms,3000);stop(page);assert.equal(timers.length,0);console.log('foreground refresh: immediate, no overlap, hide cleanup, reconnect and fast retry passed')})().catch(e=>{console.error(e);process.exitCode=1})
