// 真实主进程集成验证（0.5.0 装机验收补强）。
// verify.cjs 的主进程是桩（IPC 全是假实现），覆盖不到这轮改的主进程代码：球形态拒收尺寸上报、
// 位置记账与回声容差、形态切换后按新形态落盘、月历弹层贴屏幕边时的窗口让位与还原。
// 本脚本把数据目录改指临时沙箱后，直接加载 out/main/index.js（真实主进程），在真实操作系统窗口上验。
//
// 安全闸（任一不成立就中止，绝不加载主进程）：
//   ① 「文档」「用户数据」目录必须已改指沙箱；② 开机自启写入必须已拦掉（否则会动用户的登录项）。
// 托盘图标换成空桩（免得通知区闪一个图标）。用户真实数据文件只在开头/结尾各取一次大小与时间做对照。
//
// 用法：npm run build 后，项目根目录
//   QINK_MAIN_SCENARIO=boot-race npx electron .scratch/due-picker/verify-main.cjs   球形态开机竞态 + 形态切换落盘
//   QINK_MAIN_SCENARIO=cal-right  npx electron .scratch/due-picker/verify-main.cjs   月历：贴纸贴屏幕右缘
//   QINK_MAIN_SCENARIO=cal-mid    npx electron .scratch/due-picker/verify-main.cjs   月历：窄贴纸在屏幕中间（窗口向右让位）
const { app, BrowserWindow, ipcMain, screen } = require('electron')
const electron = require('electron')
const path = require('node:path')
const fs = require('node:fs')

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const checks = []
const check = (name, ok, detail = '') => {
  checks.push({ name, ok, detail })
  console.log(`${ok ? '通过' : '失败'}：${name}${detail ? `（${detail}）` : ''}`)
  return ok
}
const samePath = (a, b) => path.resolve(a).toLowerCase() === path.resolve(b).toLowerCase()
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b)
const fmt = (r) => r ? `x=${r.x} y=${r.y} w=${r.w ?? r.width} h=${r.h ?? r.height}` : String(r)
// 窗口读数（screenX/innerWidth）经「内部坐标 → 物理像素 → 内部坐标」一次往返，非整数缩放下有 ±1~2 取整
// （110% 实测：设 1156 读回 1155、设 962 读回 964）。读数比允许这点误差；存储坐标走主进程账本，要求精确。
const near = (a, b, tol = 2) => Math.abs(a - b) <= tol

const scenario = process.env.QINK_MAIN_SCENARIO || 'boot-race'
const sandbox = path.join(__dirname, 'main-sandbox')
const userData = path.join(sandbox, 'userData')
const documents = path.join(sandbox, 'documents')
const dataFile = path.join(documents, 'Qink', 'data.json')
const logFile = path.join(userData, 'qink.log')
const bundle = path.resolve(__dirname, '../../out/main/index.js')

// 用户真实数据：只取大小与修改时间做前后对照（不读内容）
const realData = path.join(app.getPath('documents'), 'Qink', 'data.json')
const statOf = () => { try { const s = fs.statSync(realData); return `${s.size}/${Math.round(s.mtimeMs)}` } catch { return '不存在' } }
const realDataBefore = statOf()

// ---------- 沙箱 ----------
fs.rmSync(sandbox, { recursive: true, force: true })
fs.mkdirSync(userData, { recursive: true })
fs.mkdirSync(documents, { recursive: true })
app.setPath('userData', userData)
app.setPath('documents', documents)
app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion')
// 后台/隐藏窗口默认节流会停 rAF，行为与前台不一致
app.commandLine.appendSwitch('disable-renderer-backgrounding')
app.commandLine.appendSwitch('disable-backgrounding-occluded-windows')

const gates = []
if (!samePath(app.getPath('documents'), documents)) gates.push('「文档」目录没有改指沙箱')
if (!samePath(app.getPath('userData'), userData)) gates.push('「用户数据」目录没有改指沙箱')
const noop = () => {}
electron.app.setLoginItemSettings = noop
if (electron.app.setLoginItemSettings !== noop) gates.push('开机自启写入没能拦掉')
class TrayStub { on() { return this } setContextMenu() {} setToolTip() {} }
electron.Tray = TrayStub
if (electron.Tray !== TrayStub) {
  // 赋值没生效（只读访问器）：换 defineProperty 再试一次；仍不行就用真实托盘（只多一个图标，退出即消失）
  try { Object.defineProperty(electron, 'Tray', { value: TrayStub, configurable: true, writable: true }) } catch { /* 保持现状 */ }
}
const trayStubbed = electron.Tray === TrayStub
if (gates.length) {
  console.error('安全闸未通过，中止（未加载主进程）：' + gates.join('；'))
  app.exit(3)
}

// ---------- IPC 包装：给「取数据」加延迟（复现开机竞态）、记下主进程注册的监听器 ----------
let getDataDelay = 0
let handleWrapped = false
let onWrapped = false
const listeners = {}

async function main() {
  const origHandle = electron.ipcMain.handle.bind(electron.ipcMain)
  const t0 = Date.now()
  const mark = (channel, args) => { if (process.env.QINK_MAIN_TRACE) console.log(`  ipc ${String(Date.now() - t0).padStart(5)}ms ${channel} ${JSON.stringify(args)}`) }
  electron.ipcMain.handle = (channel, fn) => origHandle(channel, async (...args) => {
    if (channel === 'qink:data:get') { if (getDataDelay) await sleep(getDataDelay); return fn(...args) }
    if (channel === 'qink:menu-place' || channel === 'qink:form-change' || channel === 'qink:work-area') mark(channel + ' →', args.slice(1))
    const out = await fn(...args)
    if (channel === 'qink:menu-place' || channel === 'qink:form-change') mark(channel + ' ←', out)
    return out
  })
  handleWrapped = electron.ipcMain.handle !== origHandle
  const origOn = electron.ipcMain.on.bind(electron.ipcMain)
  electron.ipcMain.on = (channel, fn) => {
    const wrapped = (...args) => {
      if (/qink:(menu-close|note-resize|menu-dismiss|blur-collapse|close-collapse)/.test(channel)) mark(channel, channel === 'qink:note-resize' ? args.slice(1) : '')
      return fn(...args)
    }
    ;(listeners[channel] ??= []).push(wrapped)
    return origOn(channel, wrapped)
  }
  onWrapped = electron.ipcMain.on !== origOn

  await app.whenReady()
  const area = screen.getPrimaryDisplay().workArea
  const now = new Date()
  const todayKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
  const goals = { quarter: null, month: null, week: null }
  const base = (noteX, extra) => ({
    version: 1, goals,
    tasks: [{ id: 'c1', text: '主进程集成主测', createdAt: now.toISOString() }],
    archive: [],
    settings: { autostart: false, fontSize: 'medium', noteX, noteY: 100, noteW: 362, noteH: 834, noteMode: 'note', ...extra }
  })
  const seed = scenario === 'boot-race'
    ? base(area.width - 900, { noteY: 300, noteMode: 'ball' })
    : scenario === 'cal-right'
      ? base(area.width - 280, { noteW: 280, noteH: 600 })
      : base(300, { noteW: 280, noteH: 600 })

  console.log(`场景 ${scenario}；工作区 ${fmt(area)}；托盘${trayStubbed ? '已换空桩' : '仍是真实托盘'}；IPC 包装 ${handleWrapped && onWrapped ? '生效' : '未生效'}`)
  check('IPC 包装生效（否则「取数据加延迟/直调监听器」两项无法覆盖）', handleWrapped && onWrapped)

  fs.mkdirSync(path.dirname(dataFile), { recursive: true })
  fs.writeFileSync(dataFile, JSON.stringify(seed))
  getDataDelay = scenario === 'boot-race' ? 700 : 0
  delete require.cache[bundle]
  require(bundle)

  // 等窗口出现 → 关后台节流 → 一露头就藏（不在用户屏幕上停留）
  let win
  for (let i = 0; i < 600 && !win; i++) { win = BrowserWindow.getAllWindows()[0]; if (!win) await sleep(10) }
  if (!win) throw new Error('主进程没有创建窗口')
  win.webContents.setBackgroundThrottling(false)
  // 窗口调用记录（仅 QINK_MAIN_TRACE）：主进程每次设位置/尺寸 + 系统回报的尺寸变化事件
  const bootAt = Date.now()
  const wtrace = (label, detail) => { if (process.env.QINK_MAIN_TRACE) console.log(`  win  ${String(Date.now() - bootAt).padStart(5)}ms ${label} ${detail}`) }
  for (const m of ['setBounds', 'setSize', 'setPosition']) {
    const orig = win[m].bind(win)
    win[m] = (...a) => { wtrace(m, JSON.stringify(a[0])); return orig(...a) }
  }
  win.on('will-resize', (_e, b) => wtrace('系统 will-resize', JSON.stringify(b)))
  // 藏窗口会让主进程收到一次 blur → 按规则通知渲染层「失焦收起」。那是对的（人点别处就该收），
  // 但会把本脚本的操作对象从贴纸换成球（首版就栽在这：日历开在了球窗口上）。窗口一建好（还没 show）
  // 就拦掉这一条通知；窗口本身是隐藏的，此后不再有焦点变化
  const origSend = win.webContents.send.bind(win.webContents)
  win.webContents.send = (channel, ...args) => (channel === 'qink:blur-collapse' ? undefined : origSend(channel, ...args))
  const hideTimer = setInterval(() => { if (!win.isDestroyed() && win.isVisible()) win.hide() }, 15)
  win.webContents.on('console-message', (_e, level, message, line, source) => {
    if (level >= 2) console.log(`[renderer:${level}] ${message} (${source}:${line})`)
  })
  for (let i = 0; i < 400; i++) {
    if (fs.existsSync(logFile) && fs.readFileSync(logFile, 'utf8').includes('renderer-boot')) break
    await sleep(20)
  }
  await sleep(400)

  const js = (code) => win.webContents.executeJavaScript(code)
  // 窗口矩形读主进程侧（操作系统真值）。页面侧的 innerWidth 要等合成器产帧才更新——窗口隐藏时不产帧，
  // 读数会滞后一两拍（首版据此误判「还原失效」）；日历/贴纸的位置仍从页面量（left/top 是定位值，不受影响）
  const winRect = async () => { const b = win.getBounds(); return { x: b.x, y: b.y, w: b.width, h: b.height } }
  const box = (sel) => js(`(() => { const el = document.querySelector(${JSON.stringify(sel)}); if (!el || el.hidden) return null;` +
    ` const r = el.getBoundingClientRect(); return { left: window.screenX + r.left, top: window.screenY + r.top, right: window.screenX + r.right, bottom: window.screenY + r.bottom, w: r.width, h: r.height } })()`)
  const readSettings = () => JSON.parse(fs.readFileSync(dataFile, 'utf8').replace(/^\uFEFF/, '')).settings
  const readTask = () => JSON.parse(fs.readFileSync(dataFile, 'utf8').replace(/^\uFEFF/, '')).tasks.find((t) => t.id === 'c1')
  const pressKey = (sel, key) => js(`(() => { const el = document.querySelector(${JSON.stringify(sel)}); if (!el) return 'no-el';` +
    ` el.dispatchEvent(new KeyboardEvent('keydown', { key: ${JSON.stringify(key)}, bubbles: true, cancelable: true })); return 'ok' })()`)
  const openEditor = () => js(`(() => { const row = document.querySelector('.task[data-id="c1"]'); if (!row) return 'no-row';` +
    ` row.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));` +
    ` const btn = [...document.querySelectorAll('#menu .menu-item')].find(b => b.textContent.includes('设定时间'));` +
    ` if (!btn) return 'no-item'; btn.click(); return 'ok' })()`)

  if (scenario === 'boot-race') {
    const s0 = readSettings()
    const B0 = await winRect()
    console.log(`开机后窗口 ${fmt(B0)}；种子 noteX=${seed.settings.noteX} noteY=${seed.settings.noteY}`)
    check('开机慢（取数据延迟 700ms）时球形态窗口是球尺寸、在原位',
      near(B0.w, 600) && near(B0.h, 184) && near(B0.x, seed.settings.noteX - 272, 1) && near(B0.y, seed.settings.noteY - 40, 1),
      fmt(B0) + `；期望 x=${seed.settings.noteX - 272} y=${seed.settings.noteY - 40} w=600 h=184`)
    check('开机后存储位置与形态原样', s0.noteX === seed.settings.noteX && s0.noteY === seed.settings.noteY && s0.noteMode === 'ball', JSON.stringify(s0))

    // 主进程守卫：直接调用主进程注册的尺寸上报监听器（绕过渲染层的形态闸）
    const handler = (listeners['qink:note-resize'] ?? [])[0]
    if (handler) {
      handler({}, 362, 834)
      await sleep(200)
      const B1 = await winRect()
      check('球形态下主进程拒收内容尺寸上报（窗口仍是球尺寸、原位）', eq(B1, B0), fmt(B1))
      check('拒收后存储位置不变', eq(readSettings().noteX, seed.settings.noteX))
    } else {
      check('球形态下主进程拒收内容尺寸上报', false, '未覆盖：没抓到 qink:note-resize 监听器')
    }

    // 展开 → 收起：存储坐标按新形态换算，窗口 x 不动
    await js(`document.getElementById('dock').dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))`)
    await sleep(1500)
    const N1 = await winRect()
    const s1 = readSettings()
    console.log(`展开后窗口 ${fmt(N1)}；存储 ${JSON.stringify(s1)}`)
    check('展开后窗口是贴纸尺寸、x 不动', near(N1.w, 474) && near(N1.h, 962) && N1.x === B0.x && N1.y === B0.y, fmt(N1))
    check('展开后按贴纸形态落盘：贴纸坐标 = 球坐标 − 216（两种形态内缩之差），y 不变',
      s1.noteMode === 'note' && s1.noteX === s0.noteX - 216 && s1.noteY === s0.noteY, `noteX=${s1.noteX} noteY=${s1.noteY}`)

    await js(`document.querySelector('.note-close').click()`)
    await sleep(1500)
    const N2 = await winRect()
    const s2 = readSettings()
    console.log(`收起后窗口 ${fmt(N2)}；存储 ${JSON.stringify(s2)}`)
    check('收起后窗口回到球尺寸、x 仍不动', near(N2.w, 600) && near(N2.h, 184) && N2.x === B0.x && N2.y === B0.y, fmt(N2))
    check('收起后按球形态落盘：球坐标 = 开机时的位置（重启不会偏左 216px）',
      s2.noteMode === 'ball' && s2.noteX === seed.settings.noteX && s2.noteY === seed.settings.noteY, `noteX=${s2.noteX} noteY=${s2.noteY}`)
  } else {
    const B0 = await winRect()
    const note0 = await box('#note')
    check('开机后是贴纸形态（没被藏窗口引发的失焦收起）', (await js(`document.body.dataset.form`)) === 'note')
    console.log(`开机后窗口 ${fmt(B0)}；贴纸屏幕位置 left=${note0.left} top=${note0.top}`)
    check('开机即贴纸形态、位置与尺寸同种子', near(B0.x, seed.settings.noteX - 56, 1) && near(B0.y, seed.settings.noteY - 40, 1) && near(B0.w, 392) && near(B0.h, 728), fmt(B0))

    await openEditor()
    await sleep(300)
    const anchorLeft = await js(`document.querySelector('.task[data-id="c1"] .due-cal')?.getBoundingClientRect().left ?? null`)
    console.log(`日历锚点（窗口内 x）=${anchorLeft}`)
    check('编辑区已打开（日历按钮在位）', typeof anchorLeft === 'number')
    await js(`document.querySelector('.task[data-id="c1"] .due-cal').click()`)
    await sleep(600)
    const B1 = await winRect()
    const note1 = await box('#note')
    const cal = await box('#calendar')
    console.log(`日历打开：窗口 ${fmt(B1)}；日历屏幕矩形 left=${cal?.left} top=${cal?.top} right=${cal?.right} bottom=${cal?.bottom}（${cal?.w}×${cal?.h}）`)
    check('日历已打开', cal !== null && cal.w > 0)
    check('日历完整落在屏幕工作区内', cal.left >= 0 && cal.top >= 0 && cal.right <= area.width && cal.bottom <= area.height,
      `工作区 ${fmt(area)}`)
    check('日历完整落在窗口矩形内（不会被窗口裁掉）',
      cal.left >= B1.x - 1 && cal.top >= B1.y - 1 && cal.right <= B1.x + B1.w + 1 && cal.bottom <= B1.y + B1.h + 1, `窗口 ${fmt(B1)}`)
    check('日历打开时贴纸在屏幕上不跳位', Math.abs(note1.left - note0.left) < 0.6 && Math.abs(note1.top - note0.top) < 0.6,
      `left ${note0.left}→${note1.left}，top ${note0.top}→${note1.top}`)
    console.log(`窗口横向变化 dx=${B1.x - B0.x} dw=${B1.w - B0.w}；纵向 dy=${B1.y - B0.y} dh=${B1.h - B0.h}`)
    if (scenario === 'cal-right') {
      check('贴屏幕右缘：日历被钳回屏内、仍在原窗口矩形里（窗口无需让位）', eq(B1, B0) && cal.right <= area.width - 4, fmt(B1))
    } else {
      check('窄贴纸在屏幕中间：窗口向右让位、左缘不动（真实 setBounds 横向生效）', B1.x === B0.x && B1.w > B0.w, `${fmt(B0)} → ${fmt(B1)}`)
    }

    await pressKey('#calendar', 'Escape') // Esc 经 document 只关日历
    await sleep(600)
    const B2 = await winRect()
    const note2 = await box('#note')
    console.log(`日历关闭后窗口 ${fmt(B2)}；#calendar.hidden=${await js(`document.getElementById('calendar').hidden`)}；data-form=${await js(`document.body.dataset.form`)}；菜单 hidden=${await js(`document.getElementById('menu').hidden`)}`)
    check('日历关闭后窗口矩形原样还原（x/y/宽/高逐项相等）', eq(B2, B0), fmt(B2))
    check('日历关闭后贴纸仍在原位', Math.abs(note2.left - note0.left) < 0.6 && Math.abs(note2.top - note0.top) < 0.6)

    // 经真实主进程落盘：点一个未来日期 → 回车提交 → 数据文件里的 dueAt
    await js(`document.querySelector('.task[data-id="c1"] .due-cal').click()`)
    await sleep(500)
    const pick = await js(`(() => { const c = [...document.querySelectorAll('#calendar .cal-cell[data-key]')].find(c => c.dataset.key > ${JSON.stringify(todayKey)} && !c.classList.contains('disabled'));` +
      ` if (!c) return null; const k = c.dataset.key; c.click(); return k })()`)
    await sleep(500)
    if (!(await js(`document.getElementById('calendar').hidden`))) await pressKey('#calendar', 'Escape')
    await pressKey('.task[data-id="c1"] .due-date', 'Enter')
    await sleep(1000)
    const task = readTask()
    const B3 = await winRect()
    check('点日期格并提交后 dueAt 经真实主进程写进数据文件', !!pick && task.dueAt === `${pick}T00:00:00`, `选中 ${pick}，落盘 ${task.dueAt ?? '无'}`)
    check('提交后窗口矩形仍是原样', eq(B3, B0), fmt(B3))
  }

  clearInterval(hideTimer)
  const log = fs.existsSync(logFile) ? fs.readFileSync(logFile, 'utf8') : ''
  const bad = log.split('\n').filter((l) => /uncaughtException|unhandledRejection|render-process-gone|store-fail|reclamp/.test(l))
  check('全程无异常留痕（崩溃/未捕获/落盘失败/位置回钳）', bad.length === 0, bad.join(' ; ').slice(0, 300))
  const failed = checks.filter((c) => !c.ok).length
  console.log(`结果：${checks.length - failed}/${checks.length} 通过`)
  console.log(`用户真实数据文件（只看大小/修改时间，前后对照）：${realDataBefore} → ${statOf()}`)
  fs.writeFileSync(path.join(__dirname, `results-main-${scenario}.json`), JSON.stringify(checks, null, 2))
  app.exit(failed ? 1 : 0)
}

// 所有顶层声明就绪后再启动（main 是 async，同步段会立刻用到上面的 let 变量）
if (!gates.length) {
  main().catch((err) => {
    console.error('验证脚本异常：', err)
    try { app.exit(1) } catch { /* 尽力退出 */ }
  })
}

setTimeout(() => {
  console.error('验证超时（40 秒），中止')
  try { app.exit(2) } catch { /* 尽力退出 */ }
}, 40_000).unref()
