// 截止时间纯逻辑（due-picker spec：.scratch/due-picker/spec.md）：无 IO、无 DOM。
// 职责：
//   判定     —— dueStatus / isDueHot / isDueChipped / worstDueStage，唯一规则是「到点时刻」
//   行尾淡字 —— dueHint（安静期 = 日期 + 可选时刻；红行带时刻只留 H:MM）
//   打字     —— parseDueParts / parseDueInput（日期、时刻、组合写法）
//   草稿     —— 编辑区的日期 + 可选时刻状态与滚轮步进（渲染层只做视图）
//   月历     —— calendarWeeks（周一起始整周行）
// 粒度约定：dueAt 为本地 ISO 无时区字符串；0 点 = 只设日期（该日结束前完成），
// 非 0 点 = 日期 + 时刻（任意日期可带）。0 点不可被选为时刻，保证二者无歧义。

import { dateKey, daysSince, shiftDateKey, startOfDay } from './dates'

export type DueStatus = 'future' | 'tomorrow' | 'urgent' | 'overdue'

const DAY_MS = 86400000

/**
 * 到点时刻（spec 唯一事实）：只设日期 → 到期日次日 0 点；带时刻 → 所设时刻本身。
 * 之后所有判定都只看这一个锚点：最后 24 小时紧急，到点逾期，再过 24 小时缺块。
 * 纯日期任务的锚点是次日 0 点，所以「最后 24 小时」正好是到期日当天，与旧判定表逐格一致。
 */
export function dueAnchor(dueAt: string): Date {
  const due = new Date(dueAt)
  if (isDateOnlyDue(dueAt)) {
    const next = startOfDay(due)
    next.setDate(next.getDate() + 1)
    return next
  }
  return due
}

/** 只设日期（0 点）= 日期粒度；任何非 0 点 = 日期 + 时刻 */
export function isDateOnlyDue(dueAt: string): boolean {
  const due = new Date(dueAt)
  return due.getHours() === 0 && due.getMinutes() === 0
}

/**
 * 判定表（spec 唯一事实表，设 a = 到点时刻、n = now）：
 *   n < a − 24h → 安静期；到期日 = 今天 + 1 → tomorrow，否则 future
 *   a − 24h ≤ n < a → urgent（最后 24 小时）
 *   a ≤ n < a + 24h → overdue；n ≥ a + 24h → overdue（isDueChipped 为真）
 * 「明天」按日历日判断，与时刻无关。状态为派生式，不落盘。
 */
export function dueStatus(dueAt: string, now: Date): DueStatus {
  const a = dueAnchor(dueAt).getTime()
  const n = now.getTime()
  if (n < a - DAY_MS) {
    return daysSince(dueAt, now) === -1 ? 'tomorrow' : 'future'
  }
  if (n < a) return 'urgent'
  return 'overdue'
}

/** 紧急/逾期（进入自动置顶区，红色） */
export function isDueHot(dueAt: string | undefined, now: Date): boolean {
  if (!dueAt) return false
  const s = dueStatus(dueAt, now)
  return s === 'urgent' || s === 'overdue'
}

/** 逾期满 24 小时（球的「缺一块」档） */
export function isDueChipped(dueAt: string, now: Date): boolean {
  return now.getTime() >= dueAnchor(dueAt).getTime() + DAY_MS
}

/**
 * 球的档位：0 完好 / 1 发丝纹（存在紧急）/ 2 裂缝（存在逾期）/ 3 缺块（逾期满 24 小时）。
 * 取所有任务的最大值，与任务条数无关。
 */
export function worstDueStage(dueAtList: Array<string | undefined>, now: Date): 0 | 1 | 2 | 3 {
  let stage: 0 | 1 | 2 | 3 = 0
  for (const dueAt of dueAtList) {
    if (!dueAt) continue
    const s = dueStatus(dueAt, now)
    if (s === 'urgent' && stage < 1) stage = 1
    else if (s === 'overdue') {
      const chip: 2 | 3 = isDueChipped(dueAt, now) ? 3 : 2
      if (chip > stage) stage = chip
    }
  }
  return stage
}

const pad2 = (n: number): string => String(n).padStart(2, '0')

/** 时刻文字 H:MM（时不补零、分补零）：15:30 / 9:05 */
function timeText(dueAt: string): string {
  const due = new Date(dueAt)
  return `${due.getHours()}:${pad2(due.getMinutes())}`
}

/**
 * 行尾淡字标注：安静期 = 日期标签（明天 / M/D）+（带时刻则加 ` H:MM`）；
 * 紧急 / 逾期期 = 带时刻时只有 H:MM，纯日期无文字。没有「逾期 N 天」字样。
 */
export function dueHint(dueAt: string | undefined, now: Date): string | null {
  if (!dueAt) return null
  const s = dueStatus(dueAt, now)
  const timed = !isDateOnlyDue(dueAt)
  if (s === 'urgent' || s === 'overdue') return timed ? timeText(dueAt) : null
  const due = new Date(dueAt)
  const label = s === 'tomorrow' ? '明天' : `${due.getMonth() + 1}/${due.getDate()}`
  return timed ? `${label} ${timeText(dueAt)}` : label
}

/** 本地 ISO 无时区（与解析产物同构），日期粒度 = 当日 0 点 */
function localISO(y: number, m: number, d: number, hh = 0, mm = 0): string {
  return `${y}-${pad2(m)}-${pad2(d)}T${pad2(hh)}:${pad2(mm)}:00`
}

// ── 打字语法 ──────────────────────────────────────────────────────

export type DueTime = { hour: number; minute: number }

export type DueParts =
  | { kind: 'date'; key: string } // key = 'YYYY-MM-DD'
  | { kind: 'time'; hour: number; minute: number } // 今天时刻（已校验：未过、非 0 点）
  | { kind: 'datetime'; key: string; hour: number; minute: number }

function keyToDate(key: string): Date {
  const [y, m, d] = key.split('-').map(Number)
  return new Date(y, m - 1, d)
}

/** 相对日期（今天 0 / 明天 1 / 后天 2）→ 日期 key */
function relativeKey(deltaDays: number, now: Date): string {
  return shiftDateKey(dateKey(now), deltaDays)
}

/**
 * M/D → 未来最近匹配（含今天）：今年该日已完全过去 → 明年；明年也无效（如 2/29）→ null。
 * 2/30、非闰 2/29 这类不存在的日期直接 null。
 */
function resolveDateKey(mo: number, day: number, now: Date): string | null {
  if (mo < 1 || mo > 12 || day < 1) return null
  const tryYear = (y: number): Date | null => {
    const t = new Date(y, mo - 1, day)
    return t.getMonth() === mo - 1 && t.getDate() === day ? t : null
  }
  let due = tryYear(now.getFullYear())
  if (due && startOfDay(now).getTime() > due.getTime()) {
    due = tryYear(now.getFullYear() + 1)
  }
  return due ? dateKey(due) : null
}

/** 时刻文字对应的本地时刻（秒归零），用于「是否已过」比较 */
function instantAt(key: string, hour: number, minute: number): Date {
  const [y, m, d] = key.split('-').map(Number)
  return new Date(y, m - 1, d, hour, minute)
}

/** 时刻校验：范围、非 0 点、未过（已过时刻多半是输错，拒绝）。通过返回 DueTime */
function validTimeAt(key: string, hour: number, minute: number, now: Date): DueTime | null {
  if (hour > 23 || minute > 59) return null
  if (hour === 0 && minute === 0) return null // 0 点 = 只设日期，不可作为时刻
  if (instantAt(key, hour, minute).getTime() <= now.getTime()) return null
  return { hour, minute }
}

/**
 * 打字语法（spec 打字语法表）：
 *   今天 / 明天 / 后天 → 日期（9/30 同类：未来最近匹配，含今天）
 *   15 / 15:30 → 今天时刻
 *   「日期 + 空格 + 时刻」→ 组合（半角 / 全角空格皆可；空格是分隔符，必须在剥空白前匹配）
 * 其他（含长句、乱码、越界、已过时刻、0 点）一律 null，由 UI 抖动提示。
 */
export function parseDueParts(raw: string, now: Date): DueParts | null {
  const text = raw.trim().replace(/\u3000/g, ' ')

  // 组合写法：相对日期 + 时刻
  let m = /^(今天|明天|后天) +(\d{1,2})(?::(\d{1,2}))?$/.exec(text)
  if (m) {
    const key = relativeKey(m[1] === '今天' ? 0 : m[1] === '明天' ? 1 : 2, now)
    const time = validTimeAt(key, Number(m[2]), m[3] === undefined ? 0 : Number(m[3]), now)
    return time ? { kind: 'datetime', key, hour: time.hour, minute: time.minute } : null
  }

  // 组合写法：M/D + 时刻（如 12/9 15:30——两位日期 + 两位小时靠空格分界，不做无空格连写）
  m = /^(\d{1,2})\/(\d{1,2}) +(\d{1,2})(?::(\d{1,2}))?$/.exec(text)
  if (m) {
    const key = resolveDateKey(Number(m[1]), Number(m[2]), now)
    if (!key) return null
    const time = validTimeAt(key, Number(m[3]), m[4] === undefined ? 0 : Number(m[4]), now)
    return time ? { kind: 'datetime', key, hour: time.hour, minute: time.minute } : null
  }

  // 单一写法：剥掉所有空白后整串匹配（容忍「9 / 30」「明 天」这类内部空格）
  const compact = text.replace(/\s+/g, '')
  if (compact === '今天') return { kind: 'date', key: relativeKey(0, now) }
  if (compact === '明天') return { kind: 'date', key: relativeKey(1, now) }
  if (compact === '后天') return { kind: 'date', key: relativeKey(2, now) }

  m = /^(\d{1,2}):(\d{1,2})$/.exec(compact)
  if (m) {
    const time = validTimeAt(dateKey(now), Number(m[1]), Number(m[2]), now)
    return time ? { kind: 'time', hour: time.hour, minute: time.minute } : null
  }

  m = /^(\d{1,2})$/.exec(compact)
  if (m) {
    const time = validTimeAt(dateKey(now), Number(m[1]), 0, now)
    return time ? { kind: 'time', hour: time.hour, minute: time.minute } : null
  }

  m = /^(\d{1,2})\/(\d{1,2})$/.exec(compact)
  if (m) {
    const key = resolveDateKey(Number(m[1]), Number(m[2]), now)
    return key ? { kind: 'date', key } : null
  }

  return null
}

export type DueParse = { ok: true; dueAt: string } | { ok: false }

/**
 * 等价于 parseDueParts 的结果转成 dueAt（date → 当日 0 点）。
 * 返回值保持旧的 { ok, dueAt } 形状：skill 复刻与既有调用方都靠它。
 */
export function parseDueInput(raw: string, now: Date): DueParse {
  const parts = parseDueParts(raw, now)
  if (!parts) return { ok: false }
  if (parts.kind === 'date') return { ok: true, dueAt: `${parts.key}T00:00:00` }
  if (parts.kind === 'time') {
    return {
      ok: true,
      dueAt: localISO(now.getFullYear(), now.getMonth() + 1, now.getDate(), parts.hour, parts.minute)
    }
  }
  return { ok: true, dueAt: `${parts.key}T${pad2(parts.hour)}:${pad2(parts.minute)}:00` }
}

// ── 草稿（编辑区的全部状态；纯函数，渲染层 due-edit 只做视图） ──

export type DueDraft = { key: string; time: DueTime | null }

/** 可选范围：下限今天，上限今天 + 365 天 */
export const DUE_MAX_DAYS = 365
/** 时刻滚轮的分钟刻度 */
export const DUE_TIME_STEP_MIN = 5

/** null = 到界/无从落子，UI 弹一下；timeRaised = 时刻被自动抬高过，UI 轻亮提示 */
export type DueStep = { draft: DueDraft; timeRaised: boolean } | null

export function draftFromISO(dueAt: string): DueDraft {
  const due = new Date(dueAt)
  const midnight = due.getHours() === 0 && due.getMinutes() === 0
  return {
    key: dateKey(due),
    time: midnight ? null : { hour: due.getHours(), minute: due.getMinutes() }
  }
}

export function draftToISO(draft: DueDraft): string {
  const t = draft.time
  return t ? `${draft.key}T${pad2(t.hour)}:${pad2(t.minute)}:00` : `${draft.key}T00:00:00`
}

export function draftStatus(draft: DueDraft, now: Date): DueStatus {
  return dueStatus(draftToISO(draft), now)
}

/** 日期框文字（今天 / 明天 / 后天 / M/D）、星期（周一 … 周日）、时刻文字（H:MM | null） */
export function draftLabel(draft: DueDraft, now: Date): { date: string; weekday: string; time: string | null } {
  const due = keyToDate(draft.key)
  const todayKey = dateKey(now)
  const date =
    draft.key === todayKey
      ? '今天'
      : draft.key === shiftDateKey(todayKey, 1)
        ? '明天'
        : draft.key === shiftDateKey(todayKey, 2)
          ? '后天'
          : `${due.getMonth() + 1}/${due.getDate()}`
  const WEEK_CN = ['一', '二', '三', '四', '五', '六', '日']
  const weekday = `周${WEEK_CN[(due.getDay() + 6) % 7]}`
  const time = draft.time ? `${draft.time.hour}:${pad2(draft.time.minute)}` : null
  return { date, weekday, time }
}

/** 日期上下界（含两端） */
export function dueDateBounds(now: Date): { minKey: string; maxKey: string } {
  const minKey = dateKey(now)
  return { minKey, maxKey: shiftDateKey(minKey, DUE_MAX_DAYS) }
}

/** 时刻滚轮的合法域两端（分钟数）：00:05 与 23:55——0 点不可作为时刻，滚轮不跨天 */
const TIME_MIN_TOTAL = DUE_TIME_STEP_MIN
const TIME_MAX_TOTAL = 23 * 60 + 60 - DUE_TIME_STEP_MIN

/**
 * 「现在之后最近的 5 分钟刻度」（严格晚于 now，按分钟粒度）。
 * 23:55 之后今天已无可选刻度（下一刻度是明天 0:00）→ null，不封顶到已过的 23:55。
 */
function nextTickAfter(now: Date): DueTime | null {
  const total = now.getHours() * 60 + now.getMinutes()
  const next = Math.floor(total / DUE_TIME_STEP_MIN) * DUE_TIME_STEP_MIN + DUE_TIME_STEP_MIN
  if (next > TIME_MAX_TOTAL) return null
  return { hour: Math.floor(next / 60), minute: next % 60 }
}

/**
 * 草稿落到今天而时刻已过 → 自动抬到下一刻度并标 raised。
 * 真空窗口（now ≥ 23:55）抬无可抬 → 返回 null，调用点整体返回 null（UI 弹一下）。
 * 初始草稿本身（编辑已逾期的今天时刻任务）不经过这里，原样保留。
 */
function settleToday(
  key: string,
  time: DueTime | null,
  now: Date
): { time: DueTime | null; raised: boolean } | null {
  if (key !== dateKey(now) || !time) return { time, raised: false }
  if (instantAt(key, time.hour, time.minute).getTime() > now.getTime()) return { time, raised: false }
  const tick = nextTickAfter(now)
  return tick ? { time: tick, raised: true } : null
}

/** 草稿为 null（没有日期）时以今天为基准：下滚得明天，上滚弹一下 */
export function stepDraftDate(draft: DueDraft | null, deltaDays: number, now: Date): DueStep {
  const { minKey, maxKey } = dueDateBounds(now)
  if (!draft) {
    if (deltaDays <= 0) return null // 没有日期还往回滚：无源可退
    const key = shiftDateKey(dateKey(now), deltaDays)
    if (key < minKey || key > maxKey) return null
    return { draft: { key, time: null }, timeRaised: false }
  }
  const key = shiftDateKey(draft.key, deltaDays)
  if (key < minKey || key > maxKey) return null // 到界，UI 弹一下
  const settled = settleToday(key, draft.time, now)
  if (!settled) return null // 落到今天但抬无可抬（真空窗口）
  return { draft: { key, time: settled.time }, timeRaised: settled.raised }
}

/**
 * 时刻滚轮：把时刻当「当天第几分钟」加减，分钟向小时自然进位
 * （14:55 分区 + → 15:00；15:00 分区 − → 14:55；打字的 15:37 时区 + → 16:37——换时区不会卡死）。
 * time 为 null 时第一步是「下一个整点」（忽略方向；23 点后落 23:55）。
 * 一天的两端是 00:05 与 23:55，越界返回 null（UI 弹一下），不跨天。
 * 今天的候选时刻不得早于现在：往早滚进过去 → null；往晚滚仍在过去 → 跳到下一刻度并标 timeRaised。
 * 不变量：滚轮与草稿合并永远不产生「今天且已过」的时刻（唯一例外是编辑器打开时的初始草稿本身）。
 */
export function stepDraftTime(draft: DueDraft, part: 'hour' | 'minute', delta: 1 | -1, now: Date): DueStep {
  if (!draft.time) {
    // 未设时刻的第一步：下一个整点；23 点后落 23:55。
    // 「严格晚于现在」只约束今天（滚轮不产生已过时刻）——未来日期的时刻与现在几点无关；
    // 23:55 之后今天已无可落 → null
    const hour = now.getHours() + 1
    const candidate: DueTime = hour > 23 ? { hour: 23, minute: 60 - DUE_TIME_STEP_MIN } : { hour, minute: 0 }
    if (
      draft.key === dateKey(now) &&
      candidate.hour * 60 + candidate.minute <= now.getHours() * 60 + now.getMinutes()
    ) {
      return null
    }
    return { draft: { ...draft, time: candidate }, timeRaised: false }
  }
  const total = draft.time.hour * 60 + draft.time.minute + delta * (part === 'hour' ? 60 : DUE_TIME_STEP_MIN)
  if (total < TIME_MIN_TOTAL || total > TIME_MAX_TOTAL) return null // 两端弹住，不跨天
  const candidate: DueTime = { hour: Math.floor(total / 60), minute: total % 60 }
  if (
    draft.key === dateKey(now) &&
    instantAt(draft.key, candidate.hour, candidate.minute).getTime() <= now.getTime()
  ) {
    if (delta < 0) return null // 往早滚进过去：弹一下
    const tick = nextTickAfter(now) // 往晚滚仍在过去：跳到下一刻度
    if (!tick) return null
    return { draft: { ...draft, time: tick }, timeRaised: true }
  }
  return { draft: { ...draft, time: candidate }, timeRaised: false }
}

/**
 * 把打字解析结果并入草稿：date → 只换日期保留时刻；time → 今天 + 时刻；datetime → 整体替换。
 * 落到今天且时刻已过 → 自动抬高并标 timeRaised；真空窗口抬无可抬 → null。
 */
export function applyDraftParts(draft: DueDraft | null, parts: DueParts, now: Date): DueStep {
  const { minKey, maxKey } = dueDateBounds(now)
  const key = parts.kind === 'time' ? dateKey(now) : parts.key
  if (key < minKey || key > maxKey) return null
  const time: DueTime | null =
    parts.kind === 'date' ? (draft?.time ?? null) : { hour: parts.hour, minute: parts.minute }
  const settled = settleToday(key, time, now)
  if (!settled) return null
  return { draft: { key, time: settled.time }, timeRaised: settled.raised }
}

// ── 月历 ─────────────────────────────────────────────────────────

export type CalendarCell = { key: string; day: number; inMonth: boolean }

/**
 * 周一起始、整周行；邻月补位格 inMonth = false（置灰不可点）。month 为 0–11。
 * 补位补到至少满 5 行：如 2027-02 恰好 4 整周，也补一行邻月——弹层高度稳定优先。
 */
export function calendarWeeks(year: number, month: number): CalendarCell[][] {
  const first = new Date(year, month, 1)
  const lead = (first.getDay() + 6) % 7 // 周一=0 … 周日=6
  const daysInMonth = new Date(year, month + 1, 0).getDate()
  const rows = Math.ceil(Math.max(lead + daysInMonth, 5 * 7) / 7)
  const weeks: CalendarCell[][] = []
  for (let r = 0; r < rows; r++) {
    const week: CalendarCell[] = []
    for (let c = 0; c < 7; c++) {
      const day = new Date(year, month, 1 - lead + r * 7 + c)
      week.push({
        key: dateKey(day),
        day: day.getDate(),
        inMonth: day.getFullYear() === year && day.getMonth() === month
      })
    }
    weeks.push(week)
  }
  return weeks
}
