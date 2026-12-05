const fs=require('fs'),vm=require('vm'),assert=require('node:assert/strict'),local=require('../miniapp/utils/local-data')
let page,url
const rooms=[{type:'competition_room',status:'open'},{type:'roadshow_space',status:'open'},{type:'roadshow',status:'closed'}]
vm.runInNewContext(fs.readFileSync('miniapp/pages/index/index.js','utf8'),{Page:p=>page=p,require:id=>id.includes('local-data')?local:id.endsWith('/request')?{get:()=>Promise.resolve(rooms)}:{},wx:{navigateTo:o=>url=o.url}})
page.data=structuredClone(page.data);page.setData=values=>Object.assign(page.data,values)
;(async()=>{await page.loadCategories();const combined=page.data.categories.filter(x=>x.key==='competition');assert.equal(combined.length,1);assert.equal(combined[0].count,3);assert.equal(combined[0].freeCount,2);assert(!page.data.categories.some(x=>x.key==='roadshow'));page.onCategoryTap({currentTarget:{dataset:{key:'competition'}}});assert(decodeURIComponent(url).includes('roadshow_space'));assert(decodeURIComponent(url).includes('competition_room'));console.log('home combined category count and both room-type navigation passed')})().catch(e=>{console.error(e);process.exitCode=1})
