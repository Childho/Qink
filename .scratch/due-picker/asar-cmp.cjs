// 三方对比：当前源码的构建产物 out/ ↔ 打包目录 asar ↔ 本机已安装的 Qink 内的 asar。
// 证明「装机版 = 当前源码」：装机验收、改完源码想知道要不要重新打包时用。
// 用法：npm run build 后，项目根目录 node .scratch/due-picker/asar-cmp.cjs
const asar = require('@electron/asar')
const fs = require('node:fs')
const crypto = require('node:crypto')
const path = require('node:path')

const root = path.join(__dirname, '../..')
const sha = (buf) => crypto.createHash('sha256').update(buf).digest('hex').slice(0, 16)
// 包内路径以反斜杠开头（\out\main\index.js），提取时要去掉
const local = {
  main: sha(fs.readFileSync(path.join(root, 'out/main/index.js'))),
  pre: sha(fs.readFileSync(path.join(root, 'out/preload/index.js')))
}
for (const f of fs.readdirSync(path.join(root, 'out/renderer/assets'))) {
  const h = sha(fs.readFileSync(path.join(root, 'out/renderer/assets', f)))
  if (/index-.*\.js$/.test(f)) local.rjs = h
  if (/index-.*\.css$/.test(f)) local.rcss = h
}

const targets = [
  ['打包目录 dist/win-unpacked', path.join(root, 'dist/win-unpacked/resources/app.asar')],
  ['本机已安装的 Qink', path.join(process.env.LOCALAPPDATA, 'Programs/qink/resources/app.asar')]
]
let allSame = true
for (const [label, file] of targets) {
  if (!fs.existsSync(file)) {
    console.log(`${label}：找不到 ${file}，跳过`)
    continue
  }
  const list = asar.listPackage(file)
  const entry = (suffix) => {
    const found = list.find((f) => f.endsWith(suffix))
    return found ? asar.extractFile(file, found.slice(1)) : Buffer.alloc(0)
  }
  const pk = {
    main: sha(entry('main\\index.js')),
    pre: sha(entry('preload\\index.js')),
    rjs: sha(entry(list.find((f) => /renderer[\\/]assets[\\/]index-.*\.js$/.test(f)).slice(1))),
    rcss: sha(entry(list.find((f) => /renderer[\\/]assets[\\/]index-.*\.css$/.test(f)).slice(1)))
  }
  const same = Object.keys(pk).every((k) => pk[k] === local[k])
  allSame = allSame && same
  console.log(`${label}：${Object.keys(pk).map((k) => `${k}=${pk[k] === local[k] ? '一致' : '不一致'}`).join(' | ')}`)
}
process.exit(allSame ? 0 : 1)
