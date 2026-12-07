import {
  applyDraftParts,
  calendarWeeks,
  draftFromISO,
  draftLabel,
  draftToISO,
  dueDateBounds,
  isDueHot,
  parseDueParts,
  stepDraftDate,
  stepDraftTime
} from '@shared/due'
import type { DueDraft, DueTime } from '@shared/due'
import { dateKey } from '@shared/dates'

// 截止时间编辑区（due-picker spec：.scratch/due-picker/spec.md「设定交互」）。
// 职责：行尾编辑区的草稿视图——滚轮拨日期/时刻、打字解析、可选时刻块；
// 纯逻辑（判定/解析/步进/草稿）全部调 src/shared/due.ts，本模块只做视图与事件。
// 草稿模型：任何改动只改草稿并立刻预览（文字/星期/时刻块/行红），不写数据、不挪行；
// 真正保存发生在编辑结束时（回车/失焦/任何其他关闭原因），只有 Esc 是放弃。

export interface DueEditHost {
  /** 保存。dueAt 为 undefined = 取消截止时间。内部走现有 apply 链（写 dueAt → 重排分区 → persist → flipRender → 球状态核对） */
  commit(taskId: string, dueAt: string | undefined): void
  /** 续空闲计时（= main.ts 的 noteActivity） */
  activity(): void
  /** 日历让位补偿：placeMenu 挪动窗口原点后，贴纸内容反向平移保证屏幕上不跳（与右键菜单共用一套逻辑） */
  overlayShift(x: number, y: number): void
  /** 日历关闭后补发被拦下的尺寸上报（日历让位期间不能发 qink:note-resize） */
  calendarClosed(): void
}

interface EditorState {
  taskId: string
  row: HTMLElement
  host: DueEditHost
  container: HTMLElement
  dateInput: HTMLInputElement
  weekdayEl: HTMLElement
  calBtn: HTMLButtonElement
  timeToggle: HTMLButtonElement
  timeInput: HTMLInputElement | null
  timeClear: HTMLButtonElement | null
  /** null = 没有日期（日期框为空的初始态/清空态） */
  draft: DueDraft | null
  /** 时刻块是否展开（展开但未设值 = 占位 --:--） */
  timeExpanded: boolean
  /** 打开时的原值，草稿与之相同则不落盘 */
  original: string | undefined
  /** 打开时行是否已红（取消/还原时恢复） */
  originalHot: boolean
  /** 原淡字节点：草稿与原值相同时原样放回，不惊动宿主重渲染 */
  hintNode: HTMLElement | null
}

let state: EditorState | null = null

export function isDueEditorOpen(): boolean {
  return state !== null
}

/** 保存并关闭。返回 true = 确实调用了 host.commit（它内部会重排并重渲染） */
export function commitDueEditor(): boolean {
  const st = state
  if (!st) return false
  closeDueCalendar() // 日历若开着先关（此刻 state 还在，让位补偿与补报才有人接）
  state = null
  const target = st.draft ? draftToISO(st.draft) : undefined
  if (target === st.original) {
    // 草稿与原值相同：不写盘、不重排，恢复原淡字即可
    restoreRow(st)
    return false
  }
  st.container.remove() // 先清掉自己的 DOM，host.commit 的重渲染不留残影
  clearEditingStyle(st)
  st.host.commit(st.taskId, target)
  return true
}

/** 放弃并关闭（只有 Esc 走这里）：恢复淡字与行的红/不红 */
export function cancelDueEditor(): void {
  const st = state
  if (!st) return
  closeDueCalendar()
  state = null
  restoreRow(st)
}

function restoreRow(st: EditorState): void {
  if (st.hintNode) st.container.replaceWith(st.hintNode)
  else st.container.remove()
  st.row.classList.toggle('urgent', st.originalHot)
  clearEditingStyle(st)
}

/** 摘掉行高锁定（.due-editing 类与内联 min-height）。commit 重渲染路径行被整体重建，此处兜底未重建的路径 */
function clearEditingStyle(st: EditorState): void {
  st.row.classList.remove('due-editing')
  st.row.style.minHeight = ''
}

/* ---------- 编辑区构建 ---------- */

const CAL_ICON =
  '<svg viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" aria-hidden="true">' +
  '<rect x="1.5" y="2.5" width="11" height="10" rx="2"/><path d="M4.5 1v3M9.5 1v3M1.5 5.5h11"/></svg>'
const CLOCK_ICON =
  '<svg viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" aria-hidden="true">' +
  '<circle cx="7" cy="7" r="5.5"/><path d="M7 4.2V7l2 1.4"/></svg>'
const X_ICON =
  '<svg viewBox="0 0 10 10" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" aria-hidden="true">' +
  '<path d="M2 2l6 6M8 2l-6 6"/></svg>'

/** 打开编辑区，替换行尾淡字。同一时刻只有一个编辑区；已开着则先按保存处理 */
export function openDueEditor(row: HTMLElement, taskId: string, dueAt: string | undefined, host: DueEditHost): void {
  if (state) commitDueEditor()

  // 行高锁定：带时刻块时编辑区很宽，放任文字换行会让行高翻倍（连带自适应高度上报）。
  // 行当前高度记成内联 min-height（多行任务不会因此变矮），文字交给 CSS 单行省略
  const rowH = row.offsetHeight
  row.classList.add('due-editing')
  row.style.minHeight = `${rowH}px`

  const container = document.createElement('span')
  container.className = 'due-edit'
  const dateInput = document.createElement('input')
  dateInput.className = 'due-date input-active'
  dateInput.type = 'text'
  dateInput.placeholder = '9/30'
  dateInput.setAttribute('aria-label', '设定时间（清空提交 = 取消）')
  const weekdayEl = document.createElement('span')
  weekdayEl.className = 'due-weekday'
  const calBtn = document.createElement('button')
  calBtn.type = 'button'
  calBtn.className = 'due-cal'
  calBtn.title = '打开日历'
  calBtn.setAttribute('aria-label', '打开日历')
  calBtn.innerHTML = CAL_ICON
  const timeToggle = document.createElement('button')
  timeToggle.type = 'button'
  timeToggle.className = 'due-time-toggle'
  timeToggle.title = '设定具体时刻'
  timeToggle.setAttribute('aria-label', '设定具体时刻')
  timeToggle.innerHTML = CLOCK_ICON
  container.append(dateInput, weekdayEl, calBtn, timeToggle)

  const hintNode = row.querySelector<HTMLElement>('.due-hint')
  if (hintNode) hintNode.replaceWith(container)
  else row.appendChild(container)

  state = {
    taskId,
    row,
    host,
    container,
    dateInput,
    weekdayEl,
    calBtn,
    timeToggle,
    timeInput: null,
    timeClear: null,
    draft: dueAt ? draftFromISO(dueAt) : null,
    timeExpanded: false,
    original: dueAt,
    originalHot: row.classList.contains('urgent'),
    hintNode
  }
  wireEditor(state)
  refreshPreview()
  syncDateText()
  dateInput.focus()
  if (dateInput.value) dateInput.select()
}

/* ---------- 草稿视图 ---------- */

/** 全面刷新预览：日期框文字、星期、时刻块、所在行红/不红（不写数据、不挪行） */
function refreshPreview(): void {
  const st = state
  if (!st) return
  const now = new Date()
  if (st.draft) {
    const label = draftLabel(st.draft, now)
    st.weekdayEl.textContent = label.weekday
    st.weekdayEl.hidden = false
  } else {
    st.weekdayEl.hidden = true
  }
  // 行红预览：草稿紧急/逾期当场变红；没有草稿回原样
  st.row.classList.toggle('urgent', st.draft ? isDueHot(draftToISO(st.draft), now) : st.originalHot)
  syncTimeBlock()
}

/** 日期框文字与草稿同步（打字路径不调它，避免光标被打断） */
function syncDateText(): void {
  const st = state
  if (!st) return
  const text = st.draft ? draftLabel(st.draft, new Date()).date : ''
  if (st.dateInput.value !== text) {
    st.dateInput.value = text
    if (document.activeElement === st.dateInput) st.dateInput.setSelectionRange(text.length, text.length)
  }
}

/** 时刻块的显隐与文字：已设值常显；仅展开未设值 = 占位 --:--；未设未展开不在 DOM */
function syncTimeBlock(): void {
  const st = state
  if (!st) return
  const hasTime = st.draft?.time != null
  const wantBlock = hasTime || st.timeExpanded
  if (wantBlock && !st.timeInput) {
    const timeInput = document.createElement('input')
    timeInput.className = 'due-time'
    timeInput.type = 'text'
    timeInput.placeholder = '--:--'
    timeInput.setAttribute('aria-label', '时刻（清空 = 取消时刻）')
    const timeClear = document.createElement('button')
    timeClear.type = 'button'
    timeClear.className = 'due-time-clear'
    timeClear.title = '取消时刻'
    timeClear.setAttribute('aria-label', '取消时刻')
    timeClear.innerHTML = X_ICON
    st.container.append(timeInput, timeClear)
    st.timeInput = timeInput
    st.timeClear = timeClear
    wireTimeInput(st)
  } else if (!wantBlock && st.timeInput) {
    st.timeInput.remove()
    st.timeClear?.remove()
    st.timeInput = null
    st.timeClear = null
  }
  if (st.timeInput) {
    const text = st.draft?.time ? timeLabel(st.draft.time) : ''
    if (st.timeInput.value !== text) {
      st.timeInput.value = text
      if (document.activeElement === st.timeInput) st.timeInput.setSelectionRange(text.length, text.length)
    }
    st.timeClear?.classList.toggle('on', hasTime) // × 只在已设时刻时出现
  }
}

/** H:MM（时不补零、分补零）：15:30 / 9:05 */
function timeLabel(t: DueTime): string {
  return `${t.hour}:${String(t.minute).padStart(2, '0')}`
}

/* ---------- 滚轮 / 弹一下 / 轻亮 ---------- */

const WHEEL_THROTTLE_MS = 280
let lastWheelAt = 0

/** 滚轮到界的弹一下（日期到界 / 时刻到一天两端 / 往早滚进过去），约 200ms 后移除 */
function bounce(el: HTMLElement): void {
  el.classList.remove('bounce')
  void el.offsetWidth // 重启动画
  el.classList.add('bounce')
  window.setTimeout(() => el.classList.remove('bounce'), 200)
}

/** 时刻被自动抬高的轻亮提示，约 600ms 后移除 */
function raiseTime(): void {
  const st = state
  const el = st?.timeInput
  if (!el) return
  el.classList.remove('raised')
  void el.offsetWidth
  el.classList.add('raised')
  window.setTimeout(() => el.classList.remove('raised'), 600)
}

/** 日期滚轮/方向键一步：下滚（+1）走向未来，上滚（-1）退回 */
function stepDate(delta: 1 | -1): void {
  const st = state
  if (!st) return
  const step = stepDraftDate(st.draft, delta, new Date())
  if (!step) {
    bounce(st.dateInput)
    return
  }
  st.draft = step.draft
  if (step.timeRaised) raiseTime()
  refreshPreview()
  syncDateText()
}

/* ---------- 打字 ---------- */

/**
 * 把日期框文字并入草稿。空串 → 清空草稿；解析失败/越界 → 不改草稿不抖（回车才抖）。
 * 返回是否成功（回车时据此决定保存还是抖动）。
 */
function applyDateText(): boolean {
  const st = state
  if (!st) return false
  const text = st.dateInput.value.trim()
  if (!text) {
    st.draft = null
    refreshPreview()
    return true
  }
  const parts = parseDueParts(text, new Date())
  if (!parts) return false
  const step = applyDraftParts(st.draft, parts, new Date())
  if (!step) return false
  st.draft = step.draft
  if (step.timeRaised) raiseTime()
  if (parts.kind !== 'date') st.timeExpanded = true // 解析出时刻：时刻块自动展开显示
  refreshPreview()
  return true
}

/**
 * 时刻块打字：15:30 / 1530 / 15（= 15:00）。
 * 作用于草稿自身的日期（没有日期 = 今天）；0 点不可选；今天的时刻不能已过。
 */
function parseTimeText(raw: string, key: string, now: Date): DueTime | null {
  const text = raw.trim()
  let hour: number
  let minute: number
  let m = /^(\d{1,2}):(\d{1,2})$/.exec(text)
  if (m) {
    hour = Number(m[1])
    minute = Number(m[2])
  } else {
    m = /^(\d{2})(\d{2})$/.exec(text)
    if (m) {
      hour = Number(m[1])
      minute = Number(m[2])
    } else {
      m = /^(\d{1,2})$/.exec(text)
      if (!m) return null
      hour = Number(m[1])
      minute = 0
    }
  }
  if (hour > 23 || minute > 59) return null
  if (hour === 0 && minute === 0) return null // 0 点 = 只设日期，不可作为时刻
  if (key === dateKey(now)) {
    const cand = new Date(now.getFullYear(), now.getMonth(), now.getDate(), hour, minute)
    if (cand.getTime() <= now.getTime()) return null // 已过时刻拒绝（老规矩）
  }
  return { hour, minute }
}

/** 把时刻块文字并入草稿。空串 = 取消时刻。返回是否成功 */
function applyTimeText(): boolean {
  const st = state
  if (!st) return false
  const text = st.timeInput?.value ?? ''
  if (!text.trim()) {
    if (st.draft) st.draft = { ...st.draft, time: null }
    refreshPreview()
    return true
  }
  const base = st.draft ?? { key: dateKey(new Date()), time: null } // 没有日期时时刻落在今天
  const time = parseTimeText(text, base.key, new Date())
  if (!time) return false
  st.draft = { key: base.key, time }
  refreshPreview()
  syncDateText() // 日期可能从「无」变成今天，日期框要跟上（此处不是在打日期，不怕打断光标）
  return true
}

function shake(el: HTMLInputElement): void {
  el.classList.remove('input-shake')
  void el.offsetWidth
  el.classList.add('input-shake')
  el.addEventListener('animationend', () => el.classList.remove('input-shake'), { once: true })
  el.focus()
  el.select()
}

/* ---------- 事件 ---------- */

function wireEditor(st: EditorState): void {
  // 失焦（点别处）= 温和提交；焦点在编辑区内部移动（日期框 ⇄ 时刻块）不算
  st.container.addEventListener('focusout', (e) => {
    if (isDueCalendarOpen()) return // 日历开着：这次失焦是去点日历，等日历关闭后由后续失焦处理
    const next = e.relatedTarget as Node | null
    if (next && st.container.contains(next)) return
    commitDueEditor()
  })

  // 日期框打字：跳过输入法组合中，compositionend 后再处理
  st.dateInput.addEventListener('input', (e) => {
    if (e.isComposing) return
    applyDateText()
  })
  st.dateInput.addEventListener('compositionend', () => applyDateText())

  st.dateInput.addEventListener('keydown', (e) => {
    // 日历开着时 Esc 不在这里处理：放行到 document，由全局分支只关日历
    if (isDueCalendarOpen() && e.key === 'Escape') return
    e.stopPropagation()
    if (e.isComposing || e.keyCode === 229) return
    if (e.key === 'Enter') {
      if (applyDateText()) commitDueEditor()
      else shake(st.dateInput)
    } else if (e.key === 'Escape') {
      e.preventDefault()
      cancelDueEditor()
    } else if (e.key === 'ArrowDown') {
      e.preventDefault()
      wheelStep(() => stepDate(1))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      wheelStep(() => stepDate(-1))
    }
  })

  // 滚轮拨日期：一下一天；拦截滚动与冒泡（不滚列表、不触发行级行为）
  st.dateInput.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault()
      e.stopPropagation()
      wheelStep(() => stepDate(e.deltaY > 0 ? 1 : -1))
    },
    { passive: false }
  )

  // 图标在 pointerdown 上挡掉默认行为，保持日期框焦点不丢；click 才做事
  st.calBtn.addEventListener('pointerdown', (e) => e.preventDefault())
  st.calBtn.addEventListener('click', (e) => {
    e.stopPropagation()
    if (isDueCalendarOpen()) {
      closeDueCalendar() // 再点一次 = 关闭（开关）
      return
    }
    openCalendar()
  })

  st.timeToggle.addEventListener('pointerdown', (e) => e.preventDefault())
  st.timeToggle.addEventListener('click', (e) => {
    e.stopPropagation()
    // 只是展开一个空的时刻块（占位 --:--）并聚焦，不设任何时刻
    st.timeExpanded = true
    syncTimeBlock()
    st.timeInput?.focus()
  })
}

function wireTimeInput(st: EditorState): void {
  const timeInput = st.timeInput
  if (!timeInput) return

  timeInput.addEventListener('input', (e) => {
    if (e.isComposing) return
    applyTimeText()
  })
  timeInput.addEventListener('compositionend', () => applyTimeText())

  timeInput.addEventListener('keydown', (e) => {
    if (isDueCalendarOpen() && e.key === 'Escape') return
    e.stopPropagation()
    if (e.isComposing || e.keyCode === 229) return
    if (e.key === 'Enter') {
      if (applyTimeText()) commitDueEditor()
      else shake(timeInput)
    } else if (e.key === 'Escape') {
      e.preventDefault()
      cancelDueEditor()
    }
  })

  // 失焦：文字为空/不合法 → 回到草稿状态（为空 = 取消时刻，收回成小钟表）
  timeInput.addEventListener('blur', () => {
    const cur = state
    if (!cur || cur.timeInput !== timeInput) return
    if (!applyTimeText()) {
      refreshPreview() // 不合法：还原成草稿的文字
      if (cur.draft?.time == null) cur.timeExpanded = false
      syncTimeBlock()
    }
  })

  // 滚轮拨时刻：x 落在前约 45% 算「时」、其余算「分」；未设时刻整块都算首步
  timeInput.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault()
      e.stopPropagation()
      wheelStep(() => stepTime(e))
    },
    { passive: false }
  )

  st.timeClear?.addEventListener('pointerdown', (e) => e.preventDefault())
  st.timeClear?.addEventListener('click', (e) => {
    e.stopPropagation()
    // 取消时刻（日期不动），时刻块收回成小钟表
    if (st.draft) st.draft = { ...st.draft, time: null }
    st.timeExpanded = false
    refreshPreview()
    st.dateInput.focus()
  })
}

/** 时刻滚轮一步 */
function stepTime(e: WheelEvent): void {
  const st = state
  if (!st || !st.timeInput) return
  const rect = st.timeInput.getBoundingClientRect()
  const part = st.draft?.time && e.clientX - rect.left >= rect.width * 0.45 ? 'minute' : 'hour'
  const base = st.draft ?? { key: dateKey(new Date()), time: null } // 没有日期时时刻落在今天
  const step = stepDraftTime(base, part, e.deltaY > 0 ? 1 : -1, new Date())
  if (!step) {
    bounce(st.timeInput)
    return
  }
  st.draft = step.draft
  if (step.timeRaised) raiseTime()
  refreshPreview()
  syncTimeBlock()
  syncDateText() // 无日期时首滚时刻 = 隐含落今天，日期框跟上（否则回车会被「清空」语义毁掉时刻）
}

/** 滚轮节流（280ms，沿用 archive 翻日的做法）；被节流的动作静默丢弃 */
function wheelStep(act: () => void): void {
  const now = performance.now()
  if (now - lastWheelAt < WHEEL_THROTTLE_MS) return
  lastWheelAt = now
  act()
}

/* ---------- 日历弹层 ----------
   定位照 openMenu 的手法：先渲染、隐藏量尺寸 → placeMenu → 用返回的 left/top/max 定位；
   placeMenu 失败或返回 null（测试假环境）→ 退回不扩窗的直接定位。
   与右键菜单共用一套让位机制（含主进程的临时扩窗与 qink:menu-close 还原）。 */

let calEl: HTMLElement | null = null
let calRequest = 0
/** 日历当前视图的年 / 月（0–11） */
let calView: { y: number; m: number } | null = null
let calLastWheelAt = 0
let calWired = false

function calendarEl(): HTMLElement {
  if (!calEl) calEl = document.getElementById('calendar') as HTMLElement
  return calEl
}

/** 'YYYY-MM-DD' → 本地 Date（纯解析，无时区换算） */
function keyDate(key: string): Date {
  const [y, m, d] = key.split('-').map(Number)
  return new Date(y, m - 1, d)
}

export function isDueCalendarOpen(): boolean {
  return calendarEl().hidden === false && calView !== null
}

export function closeDueCalendar(): boolean {
  const el = calendarEl()
  if (el.hidden || calView === null) return false
  el.hidden = true
  calView = null
  calRequest++ // 使 in-flight 的 placeMenu 定位失效
  document.removeEventListener('pointerdown', onCalDocPointerDown, true)
  const st = state
  if (st) {
    st.host.overlayShift(0, 0) // 让位补偿随日历一起撤
    st.host.calendarClosed() // 补发日历期间拦下的尺寸上报
    st.dateInput.focus() // 焦点回编辑区：第二下 Esc 才是放弃编辑
  }
  window.qink.closeMenu() // 恢复主进程让位的窗口矩形（未让位时幂等）
  return true
}

function openCalendar(): void {
  const st = state
  if (!st) return
  const el = calendarEl()
  wireCalendarOnce()
  // 翻到草稿日期所在月；没有草稿翻到本月
  const base = st.draft ? keyDate(st.draft.key) : new Date()
  calView = { y: base.getFullYear(), m: base.getMonth() }
  renderCalendar()
  el.style.maxHeight = '' // 清掉上次定位留下的裁剪，量出自然尺寸
  el.style.maxWidth = ''
  el.style.visibility = 'hidden' // 先渲染、隐藏量尺寸，定位好再揭幕
  el.hidden = false
  const anchor = st.calBtn.getBoundingClientRect()
  const width = el.offsetWidth
  const height = el.offsetHeight
  const request = ++calRequest
  void requestPlacement(anchor, width, height).then(({ y, placement }) => {
    if (request !== calRequest || el.hidden) return
    if (placement) {
      el.style.maxHeight = `${placement.maxHeight}px`
      el.style.maxWidth = `${placement.maxWidth}px`
      el.style.left = `${placement.left}px`
      el.style.top = `${placement.top}px`
      st.host.overlayShift(placement.dockShiftX, placement.dockShiftY)
    } else {
      el.style.maxHeight = ''
      el.style.maxWidth = ''
      el.style.left = `${anchor.left}px`
      el.style.top = `${y}px`
    }
    el.style.visibility = ''
  }, () => closeDueCalendar())
  document.addEventListener('pointerdown', onCalDocPointerDown, true)
  st.host.activity() // 日历在 #note 外，开它也算正在使用（续空闲计时）
}

/**
 * 日历的请求位置：默认图标下方 6px；按工作区算下方放不下（会被钳上来盖住编辑行）就翻到图标上方 6px，
 * 再交给 placeMenu 兜底。窗口 y 用 window.screenY（无框窗口，内容坐标即窗口坐标），不必经宿主传。
 */
async function requestPlacement(
  anchor: DOMRect,
  width: number,
  height: number
): Promise<{ y: number; placement: Awaited<ReturnType<typeof window.qink.placeMenu>> }> {
  let y = anchor.bottom + 6
  try {
    const area = await window.qink.workArea()
    if (window.screenY + anchor.bottom + 6 + height > area.y + area.height - 4) {
      y = anchor.top - height - 6
    }
  } catch {
    // 测试假环境可能没有此通道：保持下方
  }
  return { y, placement: await window.qink.placeMenu(anchor.left, y, width, height) }
}

/** 点日历外：先关日历，随后的默认焦点转移自然触发编辑区失焦保存（spec：点窗口外 = 关日历 + 保存） */
function onCalDocPointerDown(e: PointerEvent): void {
  const el = calendarEl()
  if (el.hidden) return
  const target = e.target as Element
  if (el.contains(target)) return // 日历内部：点格子/翻月自己处理
  if (state?.calBtn.contains(target)) return // 日历图标交给 click 做开关切换
  closeDueCalendar()
}

/** 日历的事件只绑一次：滚轮翻月、按键续空闲计时 */
function wireCalendarOnce(): void {
  if (calWired) return
  calWired = true
  const el = calendarEl()
  el.addEventListener('keydown', () => state?.host.activity(), { capture: true, passive: true })
  el.addEventListener('click', () => state?.host.activity(), { capture: true, passive: true })
  el.addEventListener(
    'wheel',
    (e) => {
      const st = state
      if (el.hidden || !st) return
      e.preventDefault()
      e.stopPropagation()
      st.host.activity()
      const now = performance.now()
      if (now - calLastWheelAt < WHEEL_THROTTLE_MS) return
      calLastWheelAt = now
      shiftCalMonth(e.deltaY > 0 ? 1 : -1) // 下滚 = 下个月
    },
    { passive: false }
  )
}

/** 翻一个月；翻月范围 = 今天所在月 … 今天 + 365 天所在月，到头即停 */
function shiftCalMonth(delta: 1 | -1): void {
  if (!calView) return
  const { minKey, maxKey } = dueDateBounds(new Date())
  const min = keyDate(minKey)
  const max = keyDate(maxKey)
  const ym = calView.y * 12 + calView.m + delta
  if (ym < min.getFullYear() * 12 + min.getMonth() || ym > max.getFullYear() * 12 + max.getMonth()) return
  calView = { y: Math.floor(ym / 12), m: ((ym % 12) + 12) % 12 }
  renderCalendar()
}

/** 点某天：写入草稿（落今天且时刻已过会自动抬高），日历立即关闭，编辑区保持打开 */
function pickCalDay(key: string): void {
  const st = state
  if (!st) return
  const step = applyDraftParts(st.draft, { kind: 'date', key }, new Date())
  if (step) {
    st.draft = step.draft
    if (step.timeRaised) raiseTime()
    refreshPreview()
    syncDateText()
  } else {
    bounce(st.dateInput) // 真空窗口抬无可抬：草稿不动，弹一下
  }
  closeDueCalendar()
}

function renderCalendar(): void {
  const st = state
  const el = calendarEl()
  if (!st || !calView) return
  const now = new Date()
  const { minKey, maxKey } = dueDateBounds(now)
  const todayKey = dateKey(now)
  el.innerHTML = ''

  const head = document.createElement('div')
  head.className = 'cal-head'
  const prev = document.createElement('button')
  prev.type = 'button'
  prev.className = 'cal-prev'
  prev.textContent = '‹'
  prev.title = '上个月'
  prev.setAttribute('aria-label', '上个月')
  const title = document.createElement('div')
  title.className = 'cal-title'
  title.textContent = `${calView.y}年${calView.m + 1}月`
  const next = document.createElement('button')
  next.type = 'button'
  next.className = 'cal-next'
  next.textContent = '›'
  next.title = '下个月'
  next.setAttribute('aria-label', '下个月')
  const ymRange = (): { min: number; max: number } => {
    const min = keyDate(minKey)
    const max = keyDate(maxKey)
    return { min: min.getFullYear() * 12 + min.getMonth(), max: max.getFullYear() * 12 + max.getMonth() }
  }
  const viewYM = calView.y * 12 + calView.m
  const range = ymRange()
  prev.disabled = viewYM <= range.min
  next.disabled = viewYM >= range.max
  prev.addEventListener('click', (e) => {
    e.stopPropagation()
    shiftCalMonth(-1)
  })
  next.addEventListener('click', (e) => {
    e.stopPropagation()
    shiftCalMonth(1)
  })
  head.append(prev, title, next)
  el.appendChild(head)

  const grid = document.createElement('div')
  grid.className = 'cal-grid'
  for (const dow of ['一', '二', '三', '四', '五', '六', '日']) {
    const cell = document.createElement('span')
    cell.className = 'cal-dow'
    cell.textContent = dow
    grid.appendChild(cell)
  }
  for (const week of calendarWeeks(calView.y, calView.m)) {
    for (const info of week) {
      const cell = document.createElement('button')
      cell.type = 'button'
      cell.className = 'cal-cell'
      cell.textContent = String(info.day)
      cell.dataset.key = info.key
      const disabled = !info.inMonth || info.key < minKey || info.key > maxKey
      if (info.key === todayKey) cell.classList.add('today')
      if (st.draft?.key === info.key) cell.classList.add('selected')
      if (disabled) {
        cell.classList.add('disabled')
        cell.disabled = true // 邻月补位 / 今天之前 / 超 365 天：置灰不可点
      } else {
        cell.addEventListener('click', (e) => {
          e.stopPropagation() // 别触发 document 的 click（会经 closeMenu 误关日历）
          pickCalDay(info.key)
        })
      }
      grid.appendChild(cell)
    }
  }
  el.appendChild(grid)
}
