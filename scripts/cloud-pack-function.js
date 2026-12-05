// 生成可直接上传的云函数目录：源码 + Linux x64 依赖（sharp 平台包必须匹配云端运行环境）
// 用法：node scripts/cloud-pack-function.js [输出目录]
const fs = require('node:fs')
const path = require('node:path')
const { spawnSync } = require('node:child_process')

const root = path.resolve(__dirname, '..')
const source = path.join(root, 'miniapp/cloudfunctions/reservationApi')
const outDir = path.resolve(root, process.argv[2] || '.codex-tools/deploy-fn')

function copySources() {
  fs.mkdirSync(outDir, { recursive: true })
  const files = fs.readdirSync(source).filter(name => {
    if (name === 'node_modules') return false
    return fs.statSync(path.join(source, name)).isFile()
  })
  for (const name of files) fs.copyFileSync(path.join(source, name), path.join(outDir, name))
  return files
}

function installLinuxDeps() {
  const result = spawnSync('npm', ['install', '--omit=dev', '--no-audit', '--no-fund', '--os=linux', '--cpu=x64', '--libc=glibc'], {
    cwd: outDir,
    stdio: 'inherit',
    shell: process.platform === 'win32'
  })
  if (result.status !== 0) throw new Error('依赖安装失败，退出码 ' + result.status)
}

function verify() {
  const sharpPkg = path.join(outDir, 'node_modules/@img/sharp-linux-x64/package.json')
  if (!fs.existsSync(sharpPkg)) throw new Error('缺少 @img/sharp-linux-x64，云端会无法解码图片')
  const winPkg = path.join(outDir, 'node_modules/@img/sharp-win32-x64')
  if (fs.existsSync(winPkg)) console.warn('警告：输出目录仍含 win32 平台包，建议清空后重装')
  const version = JSON.parse(fs.readFileSync(sharpPkg, 'utf8')).version
  const required = Object.keys(require(path.join(source, 'package.json')).dependencies)
  for (const name of required) {
    if (!fs.existsSync(path.join(outDir, 'node_modules', name))) throw new Error('缺少依赖 ' + name)
  }
  return version
}

function sizeOf(dir) {
  let total = 0
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    total += entry.isDirectory() ? sizeOf(full) : fs.statSync(full).size
  }
  return total
}

const files = copySources()
installLinuxDeps()
const sharpVersion = verify()
console.log(`已生成 ${outDir}`)
console.log(`- 源码 ${files.length} 个文件`)
console.log(`- sharp linux-x64 ${sharpVersion}`)
console.log(`- 目录体积 ${(sizeOf(outDir) / 1024 / 1024).toFixed(1)} MB`)
console.log('上传方式：开发者工具中该目录「上传并部署：所有文件」；或用源码目录选择「云端安装依赖」。')
