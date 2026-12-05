const assert=require('node:assert/strict'),fmt=require('../miniapp/utils/time-format')
for(const [input,want] of [['2026-12-04T02:30:00Z','2026-12-04 10:30'],['2026-12-04T10:30:00+08:00','2026-12-04 10:30'],['2026-12-04T10:30:00+0800','2026-12-04 10:30'],['2026-12-04T00:30:00-04:00','2026-12-04 12:30'],['2026-12-04T23:30:00Z','2026-12-05 07:30'],['2026-12-04 10:30:00','2026-12-04 10:30']])assert.equal(fmt.datetime(input),want,input)
console.log('UTC, positive and negative offsets and local times display Beijing time correctly')
