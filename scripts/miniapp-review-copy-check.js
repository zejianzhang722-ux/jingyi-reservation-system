const fs = require('node:fs')
const path = require('node:path')

const root = path.join(__dirname, '..', 'miniapp')
const ignored = new Set(['cloudfunctions', 'minitest', 'node_modules'])
const checkedExtensions = new Set(['.js', '.json', '.wxml', '.wxss'])
const institutionalCopy = /敬一书院|书院|导生会|辅导员|宿生|宿管|党团|社团|团员|组织|企业|单位|学校|学院|运营平台|管理系统/g
const matches = []
// User-requested real profile fields and counselor approval terminology are business data.
const businessCopy = { 'pages/group-reserve/group-reserve.js': ['单位'], 'pages/profile-edit/profile-edit.wxml': ['学院'], 'utils/reservation-rules.js': ['辅导员'], 'utils/util.js': ['辅导员'], 'pages/notification-detail/notification-detail.js': ['辅导员'] }

function inspect(folder) {
  for (const entry of fs.readdirSync(folder, { withFileTypes: true })) {
    if (ignored.has(entry.name)) continue
    const file = path.join(folder, entry.name)
    if (entry.isDirectory()) { inspect(file); continue }
    if (!checkedExtensions.has(path.extname(file))) continue
    const source = fs.readFileSync(file, 'utf8')
    for (const match of source.matchAll(institutionalCopy)) {
      if ((businessCopy[path.relative(root,file).replace(/\\/g,'/')] || []).includes(match[0])) continue
      const line = source.slice(0, match.index).split('\n').length
      matches.push(`${path.relative(root, file)}:${line} ${match[0]}`)
    }
  }
}

inspect(root)
if (matches.length) {
  console.error(matches.join('\n'))
  process.exitCode = 1
} else {
  console.log('小程序上传包机构化固定文案检查通过')
}
