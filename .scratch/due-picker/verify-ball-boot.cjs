// 球形态开机竞态回归（0.5.0 装机验收时抓到，0.4.0 起就有）：
// 开机慢时（装完首次启动 / 冷缓存），盯着贴纸的 ResizeObserver / MutationObserver 首次回调
// 抢在 boot() 给 form 赋值之前入队（form 初值是 'note'），rAF 回调执行时不再复查形态，
// 把启动流程刚算好的贴纸尺寸（宽 362 × 高 834）当成「内容高度」报了上去——
// 主进程当时是球形态，按贴纸宽度做右缘钳制：窗口变成贴纸大小、球被拽到贴纸的右缘线上。
// 真机现象：用户拖到右边的球，哪次开机慢一点就被拽回来（qink.log 里窗口左缘长期卡在 1700 上下）。
//
// 做法：球形态种子数据 + 把 qink:data:get 人为延迟（保证观察者回调先于 form 赋值），
// 记录全程的 qink:note-resize。修复前必失败（红），修复后必通过（绿）。
// 用法：npm run build 后，项目根目录 npx electron .scratch/due-picker/verify-ball-boot.cjs
const { app, BrowserWindow, ipcMain } = require('electron')
const path = require('node:path')
const fs = require('node:fs')

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

// 与用户真实数据同构：球形态 + 手动宽高（启动流程算出的正是这对尺寸）
const testData = () => ({
  version: 1,
  goals: { quarter: null, month: null, week: null },
  tasks: [{ id: 'a1', text: '开机竞态探针', createdAt: new Date().toISOString() }],
  archive: [],
  settings: {
    autostart: false, fontSize: 'medium',
    noteX: 2218, noteY: 122, noteW: 362, noteH: 834, noteMode: 'ball'
  }
})

app.setPath('userData', path.join(__dirname, 'electron-profile-boot'))
// 后台跑批：终端盖住窗口时遮挡检测会让合成暂停，关掉后行为与前台一致
app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion')
fs.mkdirSync(path.join(__dirname, 'electron-profile-boot'), { recursive: true })

process.on('uncaughtException', (err) => {
  console.error('未捕获异常：', err)
  try { app.exit(1) } catch { /* 尽力退出 */ }
})

app.whenReady().then(async () => {
  const results = []
  const check = (name, ok, detail = '') => {
    results.push({ name, ok, detail })
    console.log(`${ok ? '通过' : '失败'}：${name}${detail ? `（${detail}）` : ''}`)
  }
  try {
    const delayMs = Number(process.env.QINK_BOOT_DELAY ?? 400)
    const noteResizes = []
    const formChanges = []
    let t0 = 0

    // 人为拖慢「取数据」：boot() 在首个 await 处停住，观察者回调趁这段时间先跑
    ipcMain.handle('qink:data:get', async () => {
      await sleep(delayMs)
      return testData()
    })
    ipcMain.handle('qink:data:set', () => {})
    ipcMain.handle('qink:work-area', () => ({ x: 0, y: 0, width: 2327, height: 1272 }))
    ipcMain.handle('qink:menu-place', (_e, x, y) => ({
      x: 0, y: 0, width: 660, height: 200, left: x, top: y, dockShiftX: 0, dockShiftY: 0,
      maxHeight: 10000, maxWidth: 10000
    }))
    ipcMain.handle('qink:form-change', (_e, mode) => {
      formChanges.push({ mode, at: Date.now() - t0 })
      return mode === 'ball' ? { w: 56, h: 56 } : { w: 362, h: 834 }
    })
    ipcMain.on('qink:note-resize', (_e, w, h) => noteResizes.push({ w, h, at: Date.now() - t0 }))

    const win = new BrowserWindow({
      width: 660, height: 200, x: 100, y: 100, frame: false, show: false,
      webPreferences: {
        preload: path.resolve(__dirname, '../../out/preload/index.js'),
        sandbox: false,
        backgroundThrottling: false
      }
    })
    win.webContents.on('console-message', (_e, level, message, line, source) => {
      if (level >= 2) console.log(`[renderer:${level}] ${message} (${source}:${line})`)
    })
    t0 = Date.now()
    await win.loadFile(path.resolve(__dirname, '../../out/renderer/index.html'))
    await sleep(1500)

    const form = await win.webContents.executeJavaScript('document.body.dataset.form')
    check('球形态数据开机后是球形态', form === 'ball', String(form))
    check(
      '开机调过一次「切到球形态」',
      formChanges.length === 1 && formChanges[0].mode === 'ball',
      JSON.stringify(formChanges)
    )
    check(
      '开机慢（取数据延迟）时球形态全程没有误发贴纸尺寸上报',
      noteResizes.length === 0,
      noteResizes.length ? `误发 ${JSON.stringify(noteResizes)}` : ''
    )
  } catch (err) {
    console.error('验证脚本异常：', err)
    check('脚本自身跑完', false, String(err).slice(0, 200))
  }
  fs.writeFileSync(path.join(__dirname, 'results-ball-boot.json'), JSON.stringify(results, null, 2))
  app.exit(results.every((r) => r.ok) ? 0 : 1)
})
