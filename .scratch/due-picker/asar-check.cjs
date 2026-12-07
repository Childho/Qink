// 核对安装包里确实是修复后的产物：渲染层 JS/CSS 与 out/ 逐字节一致，主进程含两处修复的标识。
// 用法：项目根目录 node .scratch/due-picker/asar-check-fix.cjs
const asar = require('@electron/asar')
const fs = require('node:fs')
const crypto = require('node:crypto')
const path = require('node:path')

const archive = path.join(__dirname, '../../dist/win-unpacked/resources/app.asar')
const sha = (buf) => crypto.createHash('sha256').update(buf).digest('hex').slice(0, 16)
const list = asar.listPackage(archive)
// 包内路径以反斜杠开头（\out\renderer\...），提取时要去掉
const rel = (p) => p.replace(/^[\\/]/, '')
const outDir = path.join(__dirname, '../../out/renderer/assets')

for (const p of list.filter((f) => /renderer[\\/]assets[\\/]index-.*\.(js|css)$/.test(f))) {
  const name = path.basename(p)
  const inAsar = sha(asar.extractFile(archive, rel(p)))
  const local = sha(fs.readFileSync(path.join(outDir, name)))
  console.log(`${name}: ${inAsar === local ? '一致' : '不一致'} (${inAsar})`)
}

const main = asar.extractFile(archive, rel(list.find((f) => /[\\/]out[\\/]main[\\/]index\.js$/.test(f)))).toString('utf8')
const at = main.indexOf('qink:note-resize')
const handlerHead = main.slice(at, at + 700)
if (process.argv.includes('--dump')) console.log(handlerHead)
console.log('main.js: winPos=' + main.includes('function winPos(') +
  ' | isPosEcho=' + main.includes('isPosEcho(') +
  ' | 球形态拒收尺寸上报=' + /noteForm === ['"]ball['"]\)\s*return/.test(handlerHead))
