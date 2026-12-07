// 截止时间升级（due-picker）第 2 步验证：编辑区（滚轮/打字/可选时刻）+ 日历弹层。
// 真实 preload + out/ 构建产物 + 内存种子数据 + 独立 userData，不读取或修改用户数据
// （沿用 .scratch/task-due-time/verify.cjs 的隔离方式；旧脚本因 .due-input 被编辑区取代而作废，
//  仍然成立的检查——四分区顺序、淡字标注、完成入档带 dueAt、逾期球裂缝亮灭——已搬过来）。
// 用法：npm run build 后，项目根目录 npx electron .scratch/due-picker/verify.cjs
const { app, BrowserWindow, ipcMain } = require('electron')
const path = require('node:path')
const fs = require('node:fs')

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const checks = []
const check = (name, ok, detail = '') => {
  checks.push({ name, ok, detail })
  console.log(`${ok ? '通过' : '失败'}：${name}${detail ? `（${detail}）` : ''}`)
  return ok
}

const nowMs = Date.now()
const pad = (n) => String(n).padStart(2, '0')
/** 今天 + offsetDays 的日期 key（YYYY-MM-DD） */
const keyOf = (offsetDays) => {
  const d = new Date(nowMs)
  d.setDate(d.getDate() + offsetDays)
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}
/** 本地 ISO 无时区日期粒度 dueAt（与解析器产物同构） */
const localDue = (offsetDays) => `${keyOf(offsetDays)}T00:00:00`
const iso = (offsetMs) => new Date(nowMs + offsetMs).toISOString()
/** 草稿/日期框用的 M/D 文字（与 shared/due 的 draftLabel 同规则） */
const mdOf = (offsetDays) => {
  const d = new Date(nowMs)
  d.setDate(d.getDate() + offsetDays)
  return `${d.getMonth() + 1}/${d.getDate()}`
}
/** 周几文字（与 shared/due 的 draftLabel 同规则：周一起始） */
const weekdayOf = (offsetDays) => {
  const d = new Date(nowMs)
  d.setDate(d.getDate() + offsetDays)
  return `周${['一', '二', '三', '四', '五', '六', '日'][(d.getDay() + 6) % 7]}`
}

// 种子：o1 逾期红 | p1 标记 | r1 滚入 / d1 滚入+明天 | f1,f2,g1 今日 | d2 今日+3天后
const testData = () => ({
  version: 1,
  goals: { quarter: null, month: null, week: null },
  tasks: [
    { id: 'o1', text: '逾期', createdAt: iso(-86400000), dueAt: localDue(-1) },
    { id: 'p1', text: '标记', createdAt: iso(0), pinned: true },
    { id: 'r1', text: '滚入', createdAt: iso(-86400000) },
    { id: 'd1', text: '滚入明天到期', createdAt: iso(-86400000), dueAt: localDue(1) },
    { id: 'f1', text: '编辑区主测', createdAt: iso(0) },
    { id: 'f2', text: '打字主测', createdAt: iso(0) },
    { id: 'g1', text: '时刻主测', createdAt: iso(0) },
    { id: 'd2', text: '三天后', createdAt: iso(0), dueAt: localDue(3) }
  ],
  archive: [],
  settings: {
    autostart: false, fontSize: 'medium',
    noteX: 100, noteY: 100, noteW: null, noteH: null, noteMode: 'note'
  }
})

let lastSetData = null
let setCount = 0
let win
/** placeMenu 桩记录的最后一次请求（x, y, width, height）与可变工作区（翻面检查用） */
let lastPlace = null
let areaRect = { x: 0, y: 0, width: 1920, height: 1040 }

app.setPath('userData', path.join(__dirname, 'electron-profile'))
// Windows 后台跑批：终端盖住窗口时遮挡检测会让合成暂停（executeJavaScript 往返抖动、
// rAF/事件派发延迟），关掉遮挡计算并置顶窗口，行为与前台一致
app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion')
fs.mkdirSync(path.join(__dirname, 'electron-profile'), { recursive: true })
fs.mkdirSync(path.join(__dirname, 'shots'), { recursive: true })

process.on('uncaughtException', (err) => {
  console.error('未捕获异常：', err)
  try { app.exit(1) } catch { /* 尽力退出 */ }
})

app.whenReady().then(async () => {
  try {
    await run()
  } catch (err) {
    console.error('验证脚本异常：', err)
    try {
      const log = await win.webContents.executeJavaScript('JSON.stringify(window.__log ?? [])')
      console.log('侦探日志：', log)
    } catch (e2) {
      console.error('侦探 dump 失败：', String(e2).slice(0, 300))
    }
    app.exit(1)
  }
})

async function run() {
  ipcMain.handle('qink:data:get', () => testData())
  ipcMain.handle('qink:data:set', (_e, incoming) => {
    lastSetData = JSON.parse(JSON.stringify(incoming))
    setCount++
  })
  // 不扩窗的 placeMenu 桩：原样放得下（窗口开得够宽），返回完整的让位形状但位移为 0；
  // 记录最后一次请求坐标（日历翻面断言用）
  ipcMain.handle('qink:menu-place', (_e, x, y, width, height) => {
    lastPlace = { x, y, width, height }
    return {
      x: 0, y: 0, width: 700, height: 760,
      left: x, top: y, dockShiftX: 0, dockShiftY: 0,
      maxHeight: 10000, maxWidth: 10000
    }
  })
  // boot 会取工作区宽度；面积可变（日历翻上方检查要把工作区压矮）
  ipcMain.handle('qink:work-area', () => areaRect)
  // 形态切换桩（J 段真实收起 / 展开要用）：返回切换后尺寸（渲染层只取 note 的宽，回 320 默认宽）
  ipcMain.handle('qink:form-change', () => ({ w: 320, h: 760 }))

  win = new BrowserWindow({
    width: 1400, // 够宽：日历放得下（桩不扩窗），球三档 4 倍放大截图也放得下
    height: 1000,
    x: 100,
    y: 20,
    frame: false,
    show: false, // 全程隐藏跑批：前台/遮挡/最小化都不再影响时序（节流已关，见下）
    webPreferences: {
      preload: path.resolve(__dirname, '../../out/preload/index.js'),
      sandbox: false,
      // 后台跑批时窗口常被终端遮挡：默认节流会暂停 WAAPI 动画（shatter/幕的 finished
      // 迟迟不来），大量「等动画演完再断言」的检查随遮挡状态随机翻车——关掉节流
      backgroundThrottling: false
    }
  })
  // 渲染层报错直接透传到主进程控制台（executeJavaScript 的失败只有这里能看到根因）
  win.webContents.on('console-message', (_e, level, message, line, source) => {
    if (level >= 2) console.log(`[renderer:${level}] ${message} (${source}:${line})`)
  })
  await win.loadFile(path.resolve(__dirname, '../../out/renderer/index.html'))
  // 先短暂 show 一帧让窗口完成首帧绘制（隐藏窗口的 capturePage 依赖绘制过），随即隐藏
  win.show()
  await sleep(150)
  win.hide()
  await win.webContents.executeJavaScript(
    `window.addEventListener('blur', (e) => { if (e.isTrusted) e.stopImmediatePropagation() }, true); 'ok'`
  )
  // 诊断日志（随 results.json 落盘）：wheel 到达时刻、任务区行重建批次。
  // 另有两道环境防线：可信 window blur 拦截（后台跑批时偶发失焦会把开着的编辑区
  // 按保存关闭）、disable-features 关遮挡计算 + 窗口置顶 + 关后台节流（合成不暂停）
  await win.webContents.executeJavaScript(
    `(() => { window.__log = []` +
      `; window.addEventListener('wheel', (e) => window.__log.push('wheel ' + e.deltaY + ' @' + (performance.now() | 0) + ' ' + (e.target.className || e.target.id)), true)` +
      `; new MutationObserver((ms) => { for (const m of ms) {` +
        ` if (m.type === 'childList' && (m.addedNodes.length || m.removedNodes.length))` +
        ` window.__log.push('MUT +' + m.addedNodes.length + ' -' + m.removedNodes.length + ' @' + (performance.now() | 0)) } })` +
      `  .observe(document.querySelector('.tasks'), { childList: true })` +
      `; window.addEventListener('blur', (e) => { if (e.isTrusted) e.stopImmediatePropagation() }, true)` +
      `; return 'ok' })()`
  )
  await sleep(400)

  const js = (code) => win.webContents.executeJavaScript(code)
  const order = () =>
    js(
      `[...document.querySelectorAll('.tasks .task')].map(r => r.dataset.id` +
        ` + (r.classList.contains('urgent') ? '!' : '')` +
        ` + (r.classList.contains('pinned') ? '*' : ''))`
    )
  const hintOf = (id) =>
    js(`document.querySelector('.task[data-id="${id}"] .due-hint')?.textContent ?? null`)
  const cracked = () => js(`document.getElementById('fab').classList.contains('cracked')`)
  const shot = async (name) => {
    const img = await win.webContents.capturePage()
    fs.writeFileSync(path.join(__dirname, 'shots', name), img.toPNG())
  }

  // 右键任务 → 点菜单项。查找与 click 必须整段在页面内执行（元素引用不能跨 IPC）
  const ctxMenu = (id, label) =>
    js(
      `(() => { const row = document.querySelector('.task[data-id="${id}"]');` +
        ` if (!row) return 'no-row';` +
        ` row.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));` +
        ` const btn = [...document.querySelectorAll('#menu .menu-item')].find(b => b.textContent.includes('${label}'));` +
        ` if (!btn) return 'no-item'; btn.click(); return 'ok' })()`
    )
  // 打开某任务的编辑区
  const openEditor = async (id) => ctxMenu(id, '设定时间')
  // 编辑区控件快捷句柄（每次重新查询：commit 会重建列表）
  const dateInputOf = (id) => `document.querySelector('.task[data-id="${id}"] .due-date')`
  // 滚轮：先等过 280ms 节流窗再派发（所有滚轮共用一个节流器）。窗口 400ms 而非 280 出头：
  // executeJavaScript 往返随窗口前后台漂移（实测 5–80ms），余量不足时第二次滚会被静默丢弃
  const wheel = async (sel, deltaY) => {
    await sleep(400)
    return js(
      `(() => { const el = ${sel === '#calendar' ? 'document.getElementById("calendar")' : sel};` +
        ` if (!el) return 'no-el';` +
        ` el.dispatchEvent(new WheelEvent('wheel', { deltaY: ${deltaY}, bubbles: true, cancelable: true }));` +
        ` return 'ok' })()`
    )
  }
  // 按键：sel 传完整元素表达式，body 用 document.body（Esc 冒泡到 document 的全局分支）
  const pressKey = (sel, key) =>
    js(
      `(() => { const el = ${sel === 'body' ? 'document.body' : sel};` +
        ` if (!el) return 'no-el';` +
        ` el.dispatchEvent(new KeyboardEvent('keydown', { key: '${key}', bubbles: true, cancelable: true }));` +
        ` return 'ok' })()`
    )
  // 打字：设值 + 派发 input（合成事件不会自带 input）。sel 传完整元素表达式
  const type = (sel, text) =>
    js(
      `(() => { const el = ${sel}; if (!el) return 'no-el';` +
        ` el.value = ${JSON.stringify(text)}; el.dispatchEvent(new Event('input', { bubbles: true })); return 'ok' })()`
    )
  const editorOf = (id) => `document.querySelector('.task[data-id="${id}"] .due-edit')`
  // 点别处 + 主动失焦。保存的实际触发器是编辑区容器的 focusout 监听——隐藏窗口里
  // Chromium 不为 el.blur() 派发 focusout，故直接派发合成 focusout（冒泡到容器，等价模拟）
  const clickOutsideAndBlur = () =>
    js(
      `(() => { document.querySelector('.divider')?.click();` +
        ` const a = document.activeElement;` +
        ` if (a && a !== document.body) a.dispatchEvent(new FocusEvent('focusout', { bubbles: true, relatedTarget: null }));` +
        ` return 'ok' })()`
    )
  // 轮询等元素消失（blur 提交在后台窗口会延迟派发，固定 sleep 会赌输）
  const waitGone = async (sel, timeout = 1500) => {
    const t0 = Date.now()
    while (Date.now() - t0 < timeout) {
      if (!(await js(`!!${sel}`))) return true
      await sleep(40)
    }
    return false
  }
  const dueSavedOf = (id) => lastSetData?.tasks.find((t) => t.id === id)?.dueAt

  // ════════ A. 搬自旧脚本的初始结构检查 ════════
  const ordA = await order()
  check('四分区初始顺序：紧急 > 标记 > 滚入 > 今日',
    JSON.stringify(ordA) === JSON.stringify(['o1!', 'p1*', 'r1', 'd1', 'f1', 'f2', 'g1', 'd2']), JSON.stringify(ordA))
  check('d1（滚入+明天）行尾淡字「明天」', (await hintOf('d1')) === '明天')
  check('d2（3 天后）行尾淡字为 M/D 形式', /^\d{1,2}\/\d{1,2}$/.test(String(await hintOf('d2'))), `got ${await hintOf('d2')}`)
  check('o1（逾期红）无文字标注', (await hintOf('o1')) === null)
  check('悬浮球裂缝亮起（有逾期）', (await cracked()) === true)

  // ════════ B. 编辑区基础：打开 / 滚轮 ════════
  check('B0 右键「设定时间」打开编辑区', (await openEditor('f1')) === 'ok')
  await sleep(60)
  check('B1 编辑区出现且没有时刻块', (await js(`!!${editorOf('f1')} && !document.querySelector('.task[data-id="f1"] .due-time')`)) === true)
  check('B2 没设过时间：日期框为空、星期不显示、有小钟表',
    (await js(
      `(() => { const d = document.querySelector('.task[data-id="f1"] .due-date');` +
        ` const w = document.querySelector('.task[data-id="f1"] .due-weekday');` +
        ` const t = document.querySelector('.task[data-id="f1"] .due-time-toggle');` +
        ` return !!d && d.value === '' && !!w && w.hidden === true && !!t })()`
    )) === true)
  check('B3 日期框已聚焦', (await js(`document.activeElement?.classList.contains('due-date')`)) === true)
  await shot('editor.png')

  // 滚轮：下滚一下得明天 + 正确星期
  await wheel(dateInputOf('f1'), 120)
  check('B4 空日期下滚一下 = 明天', (await js(`${dateInputOf('f1')}.value`)) === '明天')
  check('B5 星期提示更新为明天的周几', (await js(`document.querySelector('.task[data-id="f1"] .due-weekday').textContent`)) === weekdayOf(1))
  await sleep(320)
  await wheel(dateInputOf('f1'), 120)
  check('B6 再下滚一下 = 后天', (await js(`${dateInputOf('f1')}.value`)) === '后天')
  await sleep(320)
  await wheel(dateInputOf('f1'), -120)
  check('B7 上滚回「明天」', (await js(`${dateInputOf('f1')}.value`)) === '明天')

  // 空日期上滚弹住：另开 f2 的编辑区，直接上滚
  await pressKey(dateInputOf('f1'), 'Escape') // 先放弃 f1（草稿与原值同，不动数据）
  await sleep(80)
  check('B8 Esc 放弃后编辑区消失', (await js(`!!${editorOf('f1')}`)) === false)
  await openEditor('f2')
  await sleep(60)
  await wheel(dateInputOf('f2'), -120)
  const bounced = await js(`${dateInputOf('f2')}.classList.contains('bounce')`)
  check('B9 空日期上滚弹住（.bounce）', bounced === true, `got ${bounced}`)
  check('B10 弹住且没有产生日期', (await js(`${dateInputOf('f2')}.value`)) === '')
  await pressKey(dateInputOf('f2'), 'Escape')
  await sleep(80)

  // 滚到今天：行红预览 + 不落盘
  await openEditor('f1')
  await sleep(60)
  await wheel(dateInputOf('f1'), 120) // 明天
  await sleep(320)
  await wheel(dateInputOf('f1'), -120) // 今天
  const setsBefore = setCount
  check('B11 滚到今天：行带 .urgent 预览', (await js(`document.querySelector('.task[data-id="f1"]').classList.contains('urgent')`)) === true)
  check('B12 今天预览没有落盘（setCount 不变）', setCount === setsBefore, `setCount ${setsBefore}→${setCount}`)

  // 回车保存今天：dueAt = 当日 0 点；红行纯日期无淡字（spec 判定表）
  await pressKey(dateInputOf('f1'), 'Enter')
  await sleep(150)
  check('B13 回车保存：编辑区消失', (await js(`!!${editorOf('f1')}`)) === false)
  check('B14 dueAt 落盘为当日 0 点', dueSavedOf('f1') === localDue(0), `got ${dueSavedOf('f1')}`)
  check('B15 今天的红行纯日期无淡字', (await hintOf('f1')) === null)
  check('B16 保存后行仍在紧急区（红）', (await js(`document.querySelector('.task[data-id="f1"]').classList.contains('urgent')`)) === true)

  // 再开：滚到明天保存 → 淡字出现
  await openEditor('f1')
  await sleep(60)
  check('B17 重开编辑区：日期框预填「今天」并全选',
    (await js(`${dateInputOf('f1')}.value`)) === '今天')
  await sleep(320)
  await wheel(dateInputOf('f1'), 120) // 今天 → 明天（上滚到今天即停的镜像：下滚走向未来）
  await pressKey(dateInputOf('f1'), 'Enter')
  await sleep(150)
  check('B18 明天保存后淡字「明天」出现', (await hintOf('f1')) === '明天')
  check('B19 dueAt = 明天 0 点', dueSavedOf('f1') === localDue(1), `got ${dueSavedOf('f1')}`)

  // ════════ C. Esc 放弃 ════════
  const setsC = setCount
  await openEditor('f1')
  await sleep(60)
  await wheel(dateInputOf('f1'), 120) // 明天 → 后天
  await pressKey(dateInputOf('f1'), 'Escape')
  await sleep(120)
  check('C1 Esc 放弃：编辑区消失', (await js(`!!${editorOf('f1')}`)) === false)
  check('C2 恢复原淡字「明天」', (await hintOf('f1')) === '明天')
  check('C3 Esc 不落盘', setCount === setsC && dueSavedOf('f1') === localDue(1), `setCount ${setsC}→${setCount}`)

  // ════════ D. 点别处（blur）保存 ════════
  await openEditor('f1')
  await sleep(60)
  await wheel(dateInputOf('f1'), 120) // 明天 → 后天
  await clickOutsideAndBlur()
  await waitGone(editorOf('f1'))
  await sleep(150)
  check('D1 点别处（blur）保存：淡字更新为 M/D', /^\d{1,2}\/\d{1,2}$/.test(String(await hintOf('f1'))), `got ${await hintOf('f1')}`)
  check('D2 blur 保存 dueAt = 后天 0 点', dueSavedOf('f1') === localDue(2), `got ${dueSavedOf('f1')}`)

  // ════════ E. 日历弹层 ════════
  await openEditor('f1')
  await sleep(60)
  check('E1 编辑区打开（草稿 = 后天）', (await js(`${dateInputOf('f1')}.value`)) === '后天')
  await js(`document.querySelector('.task[data-id="f1"] .due-cal').click()`)
  await sleep(120)
  const calVisible = await js(`!document.getElementById('calendar').hidden`)
  check('E2 点日历图标：#calendar 可见', calVisible === true)
  const anchorBottomE = await js(`document.querySelector('.task[data-id="f1"] .due-cal').getBoundingClientRect().bottom`)
  check('E2b 工作区放得下时请求位置 = 图标下方 6px',
    lastPlace !== null && Math.abs(lastPlace.y - (anchorBottomE + 6)) <= 1,
    `y=${lastPlace?.y} anchor.bottom=${anchorBottomE}`)
  check('E3 标题 = 草稿日期所在月（后天 → 当月）',
    (await js(`document.querySelector('#calendar .cal-title').textContent`)) ===
    `${keyOf(2).slice(0, 4)}年${Number(keyOf(2).slice(5, 7))}月`)
  check('E4 今天格 .today', (await js(`!!document.querySelector('#calendar .cal-cell.today[data-key="${keyOf(0)}"]')`)) === true)
  const pastAllDisabled = await js(
    `(() => { const t = '${keyOf(0)}';` +
      ` const past = [...document.querySelectorAll('#calendar .cal-cell')].filter(c => c.dataset.key < t);` +
      ` return past.length > 0 && past.every(c => c.classList.contains('disabled')) })()`
  )
  check('E5 过去格全部 .disabled（含邻月补位）', pastAllDisabled === true)
  check('E6 草稿日期格 .selected', (await js(`!!document.querySelector('#calendar .cal-cell.selected[data-key="${keyOf(2)}"]')`)) === true)
  await shot('calendar.png')

  // 点一个未来格：日期框更新、日历关、编辑区仍在
  const pickKey = keyOf(5)
  await js(`document.querySelector('#calendar .cal-cell[data-key="${pickKey}"]').click()`)
  await sleep(120)
  check('E7 点未来格：日期框更新为 M/D', (await js(`${dateInputOf('f1')}.value`)) === mdOf(5), `got ${await js(`${dateInputOf('f1')}.value`)}`)
  check('E8 星期随更新', (await js(`document.querySelector('.task[data-id="f1"] .due-weekday').textContent`)) === weekdayOf(5))
  check('E9 日历已关闭', (await js(`document.getElementById('calendar').hidden`)) === true)
  check('E10 编辑区保持打开', (await js(`!!${editorOf('f1')}`)) === true)
  check('E11 焦点回到日期框（可接着滚）', (await js(`document.activeElement?.classList.contains('due-date')`)) === true)

  // 日历上滚轮翻月：标题变化
  await js(`document.querySelector('.task[data-id="f1"] .due-cal').click()`)
  await sleep(120)
  const titleBefore = await js(`document.querySelector('#calendar .cal-title').textContent`)
  await wheel('#calendar', 120)
  await sleep(80)
  const titleAfter = await js(`document.querySelector('#calendar .cal-title').textContent`)
  check('E12 日历下滚 = 下个月（标题变化）', titleBefore !== titleAfter, `${titleBefore} → ${titleAfter}`)
  check('E13 翻月后的标题正确', titleAfter === nextMonthTitle(mdOf(5)), `got ${titleAfter}`)

  // 开着日历按 Esc：只关日历，编辑区保留
  await pressKey('body', 'Escape')
  await sleep(80)
  check('E14 日历开着按 Esc：日历关、编辑区仍在',
    (await js(`document.getElementById('calendar').hidden && !!${editorOf('f1')}`)) === true)
  await pressKey(dateInputOf('f1'), 'Escape') // 第二下 Esc：放弃草稿，恢复原淡字
  await sleep(80)
  check('E15 第二下 Esc 放弃编辑，恢复 M/D 淡字', /^\d{1,2}\/\d{1,2}$/.test(String(await hintOf('f1'))), `got ${await hintOf('f1')}`)

  // ════════ F. 可选时刻 ════════
  await openEditor('g1')
  await sleep(60)
  await js(`document.querySelector('.task[data-id="g1"] .due-time-toggle').click()`)
  await sleep(60)
  check('F1 点小钟表：时刻块展开为空（占位 --:--）',
    (await js(
      `(() => { const t = document.querySelector('.task[data-id="g1"] .due-time');` +
        ` return !!t && t.value === '' && t.placeholder === '--:--' })()`
    )) === true,
    JSON.stringify(await js(
      `(() => { const t = document.querySelector('.task[data-id="g1"] .due-time');` +
        ` return { t: !!t, v: t?.value, ph: t?.placeholder, editor: !!document.querySelector('.task[data-id="g1"] .due-edit'), active: document.activeElement?.className ?? '' } })()`
    )))
  // 此刻保存：不带时刻（草稿仍是空 → 不落盘）
  const setsF1 = setCount
  await clickOutsideAndBlur()
  await waitGone(editorOf('g1'))
  await sleep(120)
  check('F2 只展开未设值就保存：不带时刻、不落盘', setCount === setsF1 && dueSavedOf('g1') === undefined, `setCount ${setsF1}→${setCount}`)

  const rowH0 = await js(`document.querySelector('.task[data-id="g1"]').offsetHeight`) // 行高基准（打开编辑区之前）
  await openEditor('g1')
  await sleep(60)
  await js(`document.querySelector('.task[data-id="g1"] .due-time-toggle').click()`)
  await sleep(60)
  await wheel(`document.querySelector('.task[data-id="g1"] .due-time')`, -120) // 未设时刻：整块都算首步 = 下一个整点
  await sleep(60)
  const expTime = nextFullHourText()
  check('F3 时刻块首滚 = 下一个整点', (await js(`document.querySelector('.task[data-id="g1"] .due-time').value`)) === expTime,
    `got ${await js(`document.querySelector('.task[data-id="g1"] .due-time').value`)} expect ${expTime}`)
  check('F4 今天 + 未来时刻 → 行红预览', (await js(`document.querySelector('.task[data-id="g1"]').classList.contains('urgent')`)) === true)
  // 行高锁定：设了时刻的最宽编辑态下，4 字任务行高不变、文字单行省略不换行
  const rowH1 = await js(`document.querySelector('.task[data-id="g1"]').offsetHeight`)
  const textRects = await js(`document.querySelector('.task[data-id="g1"] .text').getClientRects().length`)
  check('F4b 设了时刻的编辑态：行高与打开前相等', Math.abs(rowH1 - rowH0) <= 1, `${rowH0} → ${rowH1}`)
  check('F4c 任务文字单行不换行（getClientRects = 1）', textRects === 1, `rects=${textRects}`)
  await shot('editor-time.png')
  await pressKey(dateInputOf('g1'), 'Enter')
  await sleep(150)
  const savedG1 = dueSavedOf('g1')
  check('F5 保存后 dueAt 带该时刻', savedG1 === `${keyOf(0)}T${expTime === '23:55' ? '23:55' : `${Number(expTime.split(':')[0])}:00`}:00`,
    `got ${savedG1}`)
  check('F6 红行带时刻淡字只留 H:MM', (await hintOf('g1')) === expTime, `got ${await hintOf('g1')}`)

  // 再开：时刻块常显 + 有 ×；点 × 取消时刻再保存
  await openEditor('g1')
  await sleep(60)
  check('F7 重开：时刻块常显',
    (await js(`document.querySelector('.task[data-id="g1"] .due-time')?.value`)) === expTime)
  check('F8 出现 .due-time-clear', (await js(`!!document.querySelector('.task[data-id="g1"] .due-time-clear')`)) === true)
  await js(`document.querySelector('.task[data-id="g1"] .due-time-clear').click()`)
  await sleep(60)
  check('F9 点 ×：时刻块收回成小钟表', (await js(`!document.querySelector('.task[data-id="g1"] .due-time') && !!document.querySelector('.task[data-id="g1"] .due-time-toggle')`)) === true)
  await clickOutsideAndBlur()
  await waitGone(editorOf('g1'))
  await sleep(150)
  check('F10 × 后保存：时刻取消、日期保留（当日 0 点）', dueSavedOf('g1') === localDue(0), `got ${dueSavedOf('g1')}`)

  // ════════ G. 打字三条路 ════════
  await openEditor('f2')
  await sleep(60)
  await type(dateInputOf('f2'), '今天')
  check('G1 打「今天」：星期显示、行红预览',
    (await js(
      `(() => { const w = document.querySelector('.task[data-id="f2"] .due-weekday');` +
        ` return w.hidden === false && w.textContent === '${weekdayOf(0)}' &&` +
        ` document.querySelector('.task[data-id="f2"]').classList.contains('urgent') })()`
    )) === true)
  await type(dateInputOf('f2'), '明天 15:30')
  check('G2 打「明天 15:30」：时刻块自动展开为 15:30',
    (await js(`document.querySelector('.task[data-id="f2"] .due-time')?.value`)) === '15:30')
  await pressKey(dateInputOf('f2'), 'Enter')
  await sleep(150)
  const expectHint1530 = quietHintTomorrowTime('15:30')
  check('G3 保存 dueAt = 明天 15:30', dueSavedOf('f2') === `${keyOf(1)}T15:30:00`, `got ${dueSavedOf('f2')}`)
  check('G4 淡字 = 明天 15:30（或红行只留 15:30）', (await hintOf('f2')) === expectHint1530, `got ${await hintOf('f2')}`)

  // 乱码：回车才抖
  await openEditor('f2')
  await sleep(60)
  await type(dateInputOf('f2'), 'abc')
  await pressKey(dateInputOf('f2'), 'Enter')
  const shaked = await js(`${dateInputOf('f2')}.classList.contains('input-shake')`)
  check('G5 乱码回车被拒（.input-shake 抖动、编辑区仍在）', shaked === true && (await js(`!!${editorOf('f2')}`)) === true)
  await pressKey(dateInputOf('f2'), 'Escape')
  await sleep(80)
  check('G6 抖动后 Esc 放弃，恢复「明天 15:30」类淡字', (await hintOf('f2')) === expectHint1530, `got ${await hintOf('f2')}`)

  // 清空回车 = 取消整个截止时间
  await openEditor('f2')
  await sleep(60)
  await type(dateInputOf('f2'), '')
  await pressKey(dateInputOf('f2'), 'Enter')
  await sleep(150)
  check('G7 清空回车取消：dueAt 删除、淡字消失',
    dueSavedOf('f2') === undefined && (await hintOf('f2')) === null && (await js(`!!${editorOf('f2')}`)) === false)

  // ════════ I. 日历在下方放不下翻到上方 ════════
  areaRect = { x: 0, y: 0, width: 1920, height: 420 } // 压矮工作区：图标下方放不下
  await openEditor('d2')
  await sleep(60)
  await js(`document.querySelector('.task[data-id="d2"] .due-cal').click()`)
  await sleep(150)
  const anchorTopI = await js(`document.querySelector('.task[data-id="d2"] .due-cal').getBoundingClientRect().top`)
  check('I1 工作区下方放不下：请求翻到图标上方（y + 高度 ≤ 图标顶）',
    lastPlace !== null && lastPlace.y + lastPlace.height <= anchorTopI + 2,
    `y=${lastPlace?.y} h=${lastPlace?.height} anchor.top=${anchorTopI}`)
  check('I2 翻面后日历仍可见、标题正常渲染',
    (await js(`!document.getElementById('calendar').hidden && !!document.querySelector('#calendar .cal-title').textContent`)) === true)
  await pressKey(dateInputOf('d2'), 'Escape') // Esc 经 document 只关日历
  await sleep(60)
  await pressKey(dateInputOf('d2'), 'Escape') // 第二下放弃编辑（草稿未动，恢复淡字）
  await sleep(80)
  areaRect = { x: 0, y: 0, width: 1920, height: 1040 }

  // ════════ H. 旧检查收尾：完成逾期任务入档 + 裂缝消失 ════════
  await js(`document.querySelector('.task[data-id="o1"] .circle').click()`)
  await sleep(1100) // 碎裂动画兜底后归档
  const archived = lastSetData?.archive.find((a) => a.id === 'o1')
  check('H1 完成 o1 入档且 dueAt 原样存档', !!archived && archived.dueAt === localDue(-1), JSON.stringify(archived?.dueAt))
  check('H2 完成后球裂缝消失（无逾期剩余）', (await cracked()) === false)

  // ════════ J. 到期动效（due-fx）：行两幕、球三幕与碎片、痊愈、对账与补播 ════════
  // 用外部写入通道全量推种子（同 ADR-0010 热重载路径），等动画演完再断言静态。
  const fxData = (tasks) => ({
    version: 1,
    goals: { quarter: null, month: null, week: null },
    tasks,
    archive: [],
    settings: {
      autostart: false, fontSize: 'medium',
      noteX: 100, noteY: 100, noteW: null, noteH: null, noteMode: 'note'
    }
  })
  const push = (tasks) => win.webContents.send('qink:data:external', fxData(tasks))
  const stageOf = () => js(`document.getElementById('fab').dataset.stage`)
  const classOf = (id, cls) =>
    js(`document.querySelector('.task[data-id="${id}"]')?.classList.contains('${cls}') ?? false`)
  const shotArea = async (name, rect) => {
    const img = await win.webContents.capturePage(rect)
    fs.writeFileSync(path.join(__dirname, 'shots', name), img.toPNG())
  }
  // 球区域裁图（4 倍放大）：setZoomFactor(4) 后球在 CSS(272,40)×4 = 物理(1088,160) 224px，
  // 碎片落在球脚下（translateY 66px×4 = 264，rotate 118° 外接 ±158），取景框住球与碎片落点
  const BALL_RECT_ZOOM4 = { x: 1016, y: 140, width: 360, height: 570 }
  const shotBall = async (name) => {
    win.webContents.setZoomFactor(4)
    await sleep(120) // 等重排与重栅格化
    await shotArea(name, BALL_RECT_ZOOM4)
    win.webContents.setZoomFactor(1)
    await sleep(80)
  }

  // 静态种子：fu 今天到期（urgent）/ fo 昨天（overdue）/ fc 前天（overdue+缺块档）/ ff 未来时刻
  const T = (id, text, extra = {}) => ({ id, text, createdAt: iso(0), ...extra })
  const seedFx = () => [
    T('fu', '今天到期', { dueAt: localDue(0) }),
    T('fo', '昨天逾期', { dueAt: localDue(-1), createdAt: iso(-2 * 86400000) }),
    T('fc', '前天逾期', { dueAt: localDue(-2), createdAt: iso(-3 * 86400000) }),
    T('ff', '未来时刻', { dueAt: `${keyOf(2)}T15:30:00` })
  ]
  push(seedFx())
  await sleep(100)
  check('J1 切换瞬间行带 .task.arriving（错开 60ms 演出中）',
    (await js(`document.querySelectorAll('.task.arriving').length`)) >= 1)
  await sleep(800)
  check('J2 球档位直达 3（跨级只跳最终档）', (await stageOf()) === '3', `got ${await stageOf()}`)
  check('J3 stage3 保留 .cracked（旧测试别名）', (await cracked()) === true)
  check('J4 球 title 提示逾期', String(await js(`document.getElementById('fab').title`)).includes('有逾期任务'))
  check('J5 两条逾期行带 .task.overdue', (await classOf('fo', 'overdue')) && (await classOf('fc', 'overdue')))
  check('J6 三条红行带 .task.urgent',
    (await classOf('fu', 'urgent')) && (await classOf('fo', 'urgent')) && (await classOf('fc', 'urgent')))
  check('J7 幕演完 arriving 全部移除', (await js(`document.querySelectorAll('.task.arriving').length`)) === 0)
  check('J8 断口红圈：::before 用 conic 遮罩挖缺口',
    String(await js(`getComputedStyle(document.querySelector('.task[data-id="fo"] .circle'), '::before').maskImage`))
      .includes('conic-gradient'))
  check('J9 断口角度落在伪元素上且为静态 60deg（inherits:true）',
    (await js(`getComputedStyle(document.querySelector('.task[data-id="fo"] .circle'), '::before').getPropertyValue('--due-gap')`)) === '60deg',
    `got ${await js(`getComputedStyle(document.querySelector('.task[data-id="fo"] .circle'), '::before').getPropertyValue('--due-gap')`)}`)
  check('J10 缺口真挖穿：skin 带遮罩',
    String(await js(`getComputedStyle(document.querySelector('#fab .skin')).maskImage`)).includes('svg'))
  check('J11 碎片可见', (await js(`getComputedStyle(document.querySelector('#fab .shard')).opacity`)) === '1')

  // 球三幕截图：真实收起成球（collapseMorph 走 qink:form-change 桩，窗口形态同步切换）
  await js(`document.querySelector('.note-close').click()`)
  await sleep(700)
  check('J12 已收起成球（真实窗口形态）', (await js(`document.body.dataset.form`)) === 'ball')
  // 收起时补演攒下的缺块幕（500ms），随后降到 1：痊愈 = 碎片飞回 + 裂缝淡出（约 600ms）
  push([T('fu', '今天到期', { dueAt: localDue(0) })])
  await sleep(800)
  check('J13 第一幕后档位 1', (await stageOf()) === '1', `got ${await stageOf()}`)
  await shotBall('ball-1.png')

  push([
    T('fu', '今天到期', { dueAt: localDue(0) }),
    T('fo', '昨天逾期', { dueAt: localDue(-1), createdAt: iso(-2 * 86400000) })
  ])
  await sleep(750)
  check('J14 第二幕后档位 2', (await stageOf()) === '2', `got ${await stageOf()}`)
  await shotBall('ball-2.png')

  push(seedFx())
  await sleep(180)
  await shotBall('ball-3-mid.png') // 第三幕 500ms 途中：碎片翻落中
  await sleep(450)
  check('J15 第三幕后档位 3 且碎片可见',
    (await stageOf()) === '3' && (await js(`getComputedStyle(document.querySelector('#fab .shard')).opacity`)) === '1')
  await shotBall('ball-3.png')

  // 清掉全部逾期：痊愈（碎片飞回嵌好 → 裂缝淡出 → 档位 0）
  push([T('fq', '安静任务', { dueAt: localDue(3) })])
  await sleep(900)
  check('J16 清掉逾期后档位下降到 0', (await stageOf()) === '0', `got ${await stageOf()}`)
  check('J17 碎片不再显示', (await js(`getComputedStyle(document.querySelector('#fab .shard')).opacity`)) === '0')
  check('J18 .cracked 摘除', (await cracked()) === false)

  // 展开方向的球面替身（spawnBallStandIn）：展开前先回到 1 档，替身才会生成
  push([T('fu', '今天到期', { dueAt: localDue(0) })])
  await sleep(700)
  check('J19a 展开前球静态置 1', (await stageOf()) === '1', `got ${await stageOf()}`)
  await js(`document.getElementById('dock').dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))`)
  await sleep(60)
  check('J19b 展开开始后 #note 存在 .morph-ball 球面替身',
    (await js(`!!document.querySelector('#note .morph-ball')`)) === true)
  await sleep(800)
  check('J19c 替身随形变溶解移除（约 800ms 后）',
    (await js(`!!document.querySelector('#note .morph-ball')`)) === false)
  await sleep(200) // expandMorph 落定 + 补播演完
  check('J19d 展开回贴纸', (await js(`document.body.dataset.form`)) === 'note')

  // 推回三条红任务（行幕真演），再推「安静任务变今天到期」验证行幕与球档位不变
  push(seedFx())
  await sleep(900)
  check('J20 fu 紧急 / fo 逾期并存',
    (await classOf('fu', 'urgent')) && (await classOf('fo', 'overdue')))
  push([
    ...seedFx(),
    T('fq', '安静任务'),
    T('fq2', '安静二号')
  ])
  await sleep(700) // fq / fq2 无 dueAt：无状态变化，球仍 3
  push([
    ...seedFx(),
    T('fq', '安静任务', { dueAt: localDue(0) }),
    T('fq2', '安静二号')
  ])
  await sleep(90)
  check('J21 安静任务变今天到期：该行带 .arriving', (await classOf('fq', 'arriving')))
  await sleep(650)
  check('J22 演完 arriving 移除', !(await classOf('fq', 'arriving')))
  check('J23 球档位不变仍为 3', (await stageOf()) === '3', `got ${await stageOf()}`)

  // 行静态截图：全列表一张 + 放大 3 倍取景「今天到期（完整红圈）」与「昨天逾期（断口红圈）」
  // 两行，断口必须在放大图上肉眼可见
  const rowRect = await js(
    `(() => { const r = document.querySelector('.tasks-wrap').getBoundingClientRect();` +
      ` return { x: Math.max(0, Math.round(r.left) - 8), y: Math.max(0, Math.round(r.top) - 8),` +
      ` width: Math.round(r.width) + 16, height: Math.round(r.height) + 16 } })()`
  )
  await shotArea('row-overdue.png', rowRect)
  await js(`document.body.style.zoom = '3'`)
  await sleep(150)
  const zoomRect = await js(
    `(() => { const a = document.querySelector('.task[data-id="fu"]').getBoundingClientRect();` +
      ` const b = document.querySelector('.task[data-id="fo"]').getBoundingClientRect();` +
      ` return { x: Math.max(0, Math.round(Math.min(a.left, b.left)) - 30),` +
      ` y: Math.max(0, Math.round(Math.min(a.top, b.top)) - 24),` +
      ` width: Math.round(Math.max(a.width, b.width)) + 120,` +
      ` height: Math.round(b.bottom - Math.min(a.top, b.top)) + 48 } })()`
  )
  await shotArea('zoom-rows.png', zoomRect)
  await js(`document.body.style.zoom = ''`)
  await sleep(100)

  // 编辑区保存路径的 FLIP（验收④）：commit 链已 flipRender、对账只排幕不再渲染——
  // fq2 从今日区平滑滑到紧急区顶部；若对账二次渲染会换掉 DOM，位移动画归零
  await ctxMenu('fq2', '设定时间')
  await sleep(60)
  await type(dateInputOf('fq2'), '今天')
  await pressKey(dateInputOf('fq2'), 'Enter')
  const anims = await js(`document.querySelector('.task[data-id="fq2"]')?.getAnimations().length ?? 0`)
  check('J24 编辑区保存当天：行上有 FLIP 位移动画在跑（不被二次渲染冲掉）', anims > 0, `anims=${anims}`)
  await sleep(700) // 行幕与 FLIP 演完
  check('J25 编辑区保存后 fq2 紧急且编辑区关闭',
    (await classOf('fq2', 'urgent')) === true && (await js(`!!${editorOf('fq2')}`)) === false)

  // ════════ K. 减少动效实测（CDP 模拟 prefers-reduced-motion: reduce 后重载）════════
  win.webContents.debugger.attach('1.3')
  await win.webContents.debugger.sendCommand('Emulation.setEmulatedMedia', {
    features: [{ name: 'prefers-reduced-motion', value: 'reduce' }]
  })
  win.webContents.reload()
  await sleep(1000) // 重载 + boot（初始种子 o1 逾期）
  check('K1 重载后贴纸形态（noteMode 桩）', (await js(`document.body.dataset.form`)) === 'note')
  check('K2 初始逾期 → 球静态档 2 且 .cracked（initDueFx 只置静态不演幕）',
    (await stageOf()) === '2' && (await cracked()) === true)
  push(seedFx())
  await sleep(600)
  check('K3 推红任务：球静态直达 3（跨级不演幕）', (await stageOf()) === '3', `got ${await stageOf()}`)
  check('K4 行静态变红但无 .arriving（幕降级为透明度脉冲）',
    (await classOf('fu', 'urgent')) === true && (await js(`document.querySelectorAll('.task.arriving').length`)) === 0)
  check('K5 无红色碎屑 .due-bit（不做溅屑）',
    (await js(`document.querySelectorAll('.due-bit').length`)) === 0)
  check('K6 无球面替身 .morph-ball（reduceMotion 不生成）',
    (await js(`!!document.querySelector('#note .morph-ball, .morph-ball')`)) === false)
  push([
    ...seedFx(),
    T('fq', '安静任务', { dueAt: localDue(0) })
  ])
  await sleep(500)
  check('K7 安静任务变今天到期：行红、无 .arriving 无碎屑',
    (await classOf('fq', 'urgent')) === true &&
    (await js(`document.querySelectorAll('.task.arriving, .due-bit').length`)) === 0)
  await js(`document.querySelector('.note-close').click()`)
  await sleep(200)
  check('K8 收起瞬间即球形态（reduced 分支不经形变动画）',
    (await js(`document.body.dataset.form`)) === 'ball' &&
    (await js(`document.body.classList.contains('form-morphing')`)) === false)
  await win.webContents.debugger.sendCommand('Emulation.setEmulatedMedia', { features: [] })
  win.webContents.debugger.detach()

  const pass = checks.filter((c) => c.ok).length
  console.log(`\n结果：${pass}/${checks.length} 通过`)
  const fxLog = await js(`window.__log ?? []`).catch(() => [])
  fs.writeFileSync(
    path.join(__dirname, 'results.json'),
    JSON.stringify({ at: new Date().toISOString(), pass, total: checks.length, checks, fxLog }, null, 2)
  )
  app.exit(pass === checks.length ? 0 : 1)
}

/** 明天 15:30 的行尾淡字：安静期「明天 15:30」，若已进最后 24 小时（今天 15:30 之后跑）红行只留 15:30 */
function quietHintTomorrowTime(time) {
  const cutoff = new Date(nowMs)
  cutoff.setHours(15, 30, 0, 0)
  return Date.now() >= cutoff.getTime() ? time : `明天 ${time}`
}

/** 未设时刻首滚的期望值：下一个整点，严格晚于现在；23 点后落 23:55（与 shared/due 同规则） */
function nextFullHourText() {
  const h = new Date().getHours() + 1
  return h > 23 ? '23:55' : `${h}:00`
}

/** E12 翻月后的期望标题：视图停在草稿（+5 天）所在月，下滚 = 下一个月 */
function nextMonthTitle() {
  const d = new Date(nowMs)
  d.setDate(d.getDate() + 5)
  const ym = d.getFullYear() * 12 + d.getMonth() + 1
  return `${Math.floor(ym / 12)}年${(ym % 12) + 1}月`
}
