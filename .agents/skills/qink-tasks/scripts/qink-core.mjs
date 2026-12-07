// qink-core.mjs —— qink-tasks skill 的纯逻辑层：无任何 IO，可被单测直接导入。
// 日期/截止时间函数与 src/shared/dates.ts、src/shared/due.ts 逐行对应，
// 由 tests/skill-parity.test.ts 奇偶校验钉死：改了 shared 必须同步这里，否则测试红。
// 文件读写、路径解析、撞车重试都在 qink.mjs（CLI 层）。

const pad2 = (n) => String(n).padStart(2, '0')

function startOfDay(d) {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate())
}

/** 本地日期键：2026-09-10（滚入判定/清单翻页用，不是周期键） */
export function dateKey(d) {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`
}

/** 季周期键：2026-Q3（自然季） */
export function quarterKey(d) {
  const q = Math.floor(d.getMonth() / 3) + 1
  return `${d.getFullYear()}-Q${q}`
}

/** 月周期键：2026-09 */
export function monthKey(d) {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}`
}

/** 周周期键：2026-W37。ISO 8601：周一起始，周号属于「本周周四」所在的 ISO 年。 */
export function weekKey(d) {
  const thursday = startOfDay(d)
  const dayNum = (thursday.getDay() + 6) % 7 // 周一=0 … 周日=6
  thursday.setDate(thursday.getDate() - dayNum + 3)

  const firstThursday = startOfDay(new Date(thursday.getFullYear(), 0, 4))
  const fDayNum = (firstThursday.getDay() + 6) % 7
  firstThursday.setDate(firstThursday.getDate() - fDayNum + 3)

  const week = 1 + Math.round((thursday.getTime() - firstThursday.getTime()) / (7 * 86400000))
  return `${thursday.getFullYear()}-W${pad2(week)}`
}

export function periodKeyFor(kind, d) {
  if (kind === 'quarter') return quarterKey(d)
  if (kind === 'month') return monthKey(d)
  if (kind === 'week') return weekKey(d)
  throw new Error(`未知的周期类型: ${kind}`)
}

/** 拖延天数 = 创建日到今天跨过的本地午夜数（今天创建 = 0） */
export function daysSince(createdAtISO, now) {
  const created = new Date(createdAtISO)
  return Math.round((startOfDay(now).getTime() - startOfDay(created).getTime()) / 86400000)
}

/** 是否滚入任务：创建日早于今天 */
export function isRolledIn(createdAtISO, now) {
  return daysSince(createdAtISO, now) > 0
}

/** 本地 ISO 无时区（与 Qink 解析产物同构），日期粒度 = 当日 0 点 */
function localISO(y, m, d, hh = 0, mm = 0) {
  return `${y}-${pad2(m)}-${pad2(d)}T${pad2(hh)}:${pad2(mm)}:00`
}

function keyToDate(key) {
  const [y, m, d] = key.split('-').map(Number)
  return new Date(y, m - 1, d)
}

function dateKeyOf(d) {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`
}

/** 相对日期（今天 0 / 明天 1 / 后天 2）→ 日期 key */
function relativeKey(deltaDays, now) {
  return dateKeyOf(new Date(now.getFullYear(), now.getMonth(), now.getDate() + deltaDays))
}

/**
 * M/D → 未来最近匹配（含今天）：今年该日已完全过去 → 明年；明年也无效（如 2/29）→ null。
 * 2/30、非闰 2/29 这类不存在的日期直接 null。
 */
function resolveDateKey(mo, day, now) {
  if (mo < 1 || mo > 12 || day < 1) return null
  const tryYear = (y) => {
    const t = new Date(y, mo - 1, day)
    return t.getMonth() === mo - 1 && t.getDate() === day ? t : null
  }
  let due = tryYear(now.getFullYear())
  if (due && new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime() > due.getTime()) {
    due = tryYear(now.getFullYear() + 1)
  }
  return due ? dateKeyOf(due) : null
}

/** 时刻校验：范围、非 0 点、未过（已过时刻多半是输错，拒绝）。通过返回 {hour, minute} */
function validTimeAt(key, hour, minute, now) {
  if (hour > 23 || minute > 59) return null
  if (hour === 0 && minute === 0) return null // 0 点 = 只设日期，不可作为时刻
  const [y, m, d] = key.split('-').map(Number)
  if (new Date(y, m - 1, d, hour, minute).getTime() <= now.getTime()) return null
  return { hour, minute }
}

/**
 * 「设定时间」打字语法（与 src/shared/due.ts parseDueParts 完全一致）：
 *   今天 / 明天 / 后天 → 日期；9/30 → 未来最近匹配（含今天）
 *   15 / 15:30 → 今天时刻
 *   「日期 + 空格 + 时刻」→ 组合（明天 15:30、9/30 15:30；半角/全角空格皆可）
 * 其他一律拒绝。
 */
export function parseDueParts(raw, now) {
  const text = String(raw).trim().replace(/\u3000/g, ' ')

  // 组合写法：相对日期 + 时刻（空格是分隔符，必须在剥空白前匹配）
  let m = /^(今天|明天|后天) +(\d{1,2})(?::(\d{1,2}))?$/.exec(text)
  if (m) {
    const key = relativeKey(m[1] === '今天' ? 0 : m[1] === '明天' ? 1 : 2, now)
    const time = validTimeAt(key, Number(m[2]), m[3] === undefined ? 0 : Number(m[3]), now)
    return time ? { kind: 'datetime', key, hour: time.hour, minute: time.minute } : null
  }

  // 组合写法：M/D + 时刻（两位日期 + 两位小时靠空格分界，不做无空格连写）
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
    const time = validTimeAt(dateKeyOf(now), Number(m[1]), Number(m[2]), now)
    return time ? { kind: 'time', hour: time.hour, minute: time.minute } : null
  }

  m = /^(\d{1,2})$/.exec(compact)
  if (m) {
    const time = validTimeAt(dateKeyOf(now), Number(m[1]), 0, now)
    return time ? { kind: 'time', hour: time.hour, minute: time.minute } : null
  }

  m = /^(\d{1,2})\/(\d{1,2})$/.exec(compact)
  if (m) {
    const key = resolveDateKey(Number(m[1]), Number(m[2]), now)
    return key ? { kind: 'date', key } : null
  }

  return null
}

/**
 * 「设定时间」语法解析（与 src/shared/due.ts 完全一致）：
 * 等价于 parseDueParts 的结果转成 dueAt（date → 当日 0 点），保持 { ok, dueAt } 形状。
 */
export function parseDueInput(raw, now) {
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

const DAY_MS = 86400000

/** 只设日期（0 点）= 日期粒度；任何非 0 点 = 日期 + 时刻 */
export function isDateOnlyDue(dueAt) {
  const due = new Date(dueAt)
  return due.getHours() === 0 && due.getMinutes() === 0
}

/**
 * 到点时刻（spec 唯一事实）：只设日期 → 到期日次日 0 点；带时刻 → 所设时刻本身。
 * 之后所有判定都只看这一个锚点，与 src/shared/due.ts 同一条规则。
 */
export function dueAnchor(dueAt) {
  const due = new Date(dueAt)
  if (isDateOnlyDue(dueAt)) {
    const next = new Date(due.getFullYear(), due.getMonth(), due.getDate() + 1)
    return next
  }
  return due
}

/**
 * 截止状态判定（分区/颜色唯一依据；与 src/shared/due.ts 同表，设 a = 到点时刻、n = now）：
 *   n < a − 24h → 安静期；到期日 = 今天 + 1 → tomorrow，否则 future
 *   a − 24h ≤ n < a → urgent；a ≤ n < a + 24h → overdue；n ≥ a + 24h → overdue（满 24h）
 * 「明天」按日历日判断，与时刻无关。
 */
export function dueStatus(dueAt, now) {
  const a = dueAnchor(dueAt).getTime()
  const n = now.getTime()
  if (n < a - DAY_MS) {
    return daysSince(dueAt, now) === -1 ? 'tomorrow' : 'future'
  }
  if (n < a) return 'urgent'
  return 'overdue'
}

/** 逾期满 24 小时（球的「缺一块」档；skill 侧 read 输出用） */
export function isDueChipped(dueAt, now) {
  return now.getTime() >= dueAnchor(dueAt).getTime() + DAY_MS
}

/**
 * 球的档位：0 完好 / 1 发丝纹（存在紧急）/ 2 裂缝（存在逾期）/ 3 缺块（逾期满 24 小时）。
 * 取所有任务的最大值，与任务条数无关。
 */
export function worstDueStage(dueAtList, now) {
  let stage = 0
  for (const dueAt of dueAtList) {
    if (!dueAt) continue
    const s = dueStatus(dueAt, now)
    if (s === 'urgent' && stage < 1) stage = 1
    else if (s === 'overdue') {
      const chip = isDueChipped(dueAt, now) ? 3 : 2
      if (chip > stage) stage = chip
    }
  }
  return stage
}

// ---------- 数据校验与操作（全量数据进、全量数据出；失败整批拒绝，不落半套） ----------

/** 与 store-io 的 defaultData 同构的空白档（文件不存在时用） */
export function emptyData() {
  return {
    version: 1,
    goals: { quarter: null, month: null, week: null },
    tasks: [],
    archive: [],
    settings: {
      autostart: true, fontSize: 'medium',
      noteX: null, noteY: null, noteW: null, noteH: null,
      noteMode: 'note', alwaysOnTop: false
    }
  }
}

/** 写入前的形状校验：不过就整批拒绝，绝不把坏数据落盘 */
export function validateQinkData(d) {
  if (typeof d !== 'object' || d === null || Array.isArray(d)) return { ok: false, reason: '顶层不是 JSON 对象' }
  if (!Array.isArray(d.tasks)) return { ok: false, reason: 'tasks 不是数组' }
  if (!Array.isArray(d.archive)) return { ok: false, reason: 'archive 不是数组' }
  if (typeof d.goals !== 'object' || d.goals === null || Array.isArray(d.goals)) return { ok: false, reason: 'goals 不是对象' }
  if (typeof d.settings !== 'object' || d.settings === null || Array.isArray(d.settings)) return { ok: false, reason: 'settings 不是对象' }
  for (const t of d.tasks) {
    if (typeof t !== 'object' || t === null) return { ok: false, reason: '任务不是对象' }
    if (typeof t.id !== 'string' || !t.id) return { ok: false, reason: '任务缺 id' }
    if (typeof t.text !== 'string' || !t.text.trim()) return { ok: false, reason: `任务 ${t.id} 缺有效文本` }
    if (typeof t.createdAt !== 'string' || Number.isNaN(new Date(t.createdAt).getTime()))
      return { ok: false, reason: `任务「${t.text}」的 createdAt 不是合法时间` }
  }
  for (const a of d.archive) {
    if (typeof a !== 'object' || a === null) return { ok: false, reason: '归档项不是对象' }
    if (typeof a.id !== 'string' || typeof a.text !== 'string' || typeof a.completedAt !== 'string')
      return { ok: false, reason: '归档项缺 id/text/completedAt' }
  }
  return { ok: true }
}

const RAW_DUE_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:00$/

/**
 * AI 输入的任务条目 → 存储 Task。id/createdAt 自动生成；
 * due 用 Qink 输入语法（15 / 15:30 / 今天 / 明天 / 后天 / 9/30，可组合：明天 15:30、9/30 15:30）；
 * dueAt 直写必须是本地无时区整秒格式。0 点 = 只设日期（存当日 0 点）；
 * 非 0 点 = 日期 + 时刻，任意日期可带（due-picker 升级后不再限今天）。
 */
function normalizeTaskItem(item, now) {
  if (typeof item !== 'object' || item === null) return { ok: false, reason: '任务条目不是对象' }
  const text = typeof item.text === 'string' ? item.text.trim() : ''
  if (!text) return { ok: false, reason: '任务文本为空' }
  const task = { id: crypto.randomUUID(), text, createdAt: new Date(now).toISOString() }
  if (item.pinned === true) task.pinned = true
  if (item.due != null && item.due !== '') {
    const p = parseDueInput(item.due, now)
    if (!p.ok) return { ok: false, reason: `任务「${text}」的 due「${item.due}」无法解析（语法：15 / 15:30 / 今天 / 明天 / 后天 / 9/30，可组合「明天 15:30」「9/30 15:30」）` }
    task.dueAt = p.dueAt
  } else if (item.dueAt != null && item.dueAt !== '') {
    if (typeof item.dueAt !== 'string' || !RAW_DUE_RE.test(item.dueAt) || Number.isNaN(new Date(item.dueAt).getTime()))
      return { ok: false, reason: `任务「${text}」的 dueAt 需为 YYYY-MM-DDTHH:mm:00（本地无时区整秒）` }
    task.dueAt = item.dueAt
  }
  return { ok: true, task }
}

/** 匹配器（{id} 或 {text} 或纯文本串）→ 命中的任务列表 */
function matchTasks(tasks, matcher) {
  if (typeof matcher === 'string') matcher = { text: matcher }
  if (typeof matcher !== 'object' || matcher === null) return { ok: false, reason: '匹配器需是 {id} / {text} 对象或文本串' }
  if (matcher.id != null) return { ok: true, hits: tasks.filter((t) => t.id === matcher.id) }
  if (matcher.text != null) return { ok: true, hits: tasks.filter((t) => t.text.trim() === String(matcher.text).trim()) }
  return { ok: false, reason: '匹配器需提供 id 或 text' }
}

/**
 * 在全量数据上应用操作（goal → replace → delete/complete → add）。
 * 任何一条非法 → 整批拒绝（ok:false），调用方不得写盘。
 * 成功返回新全量数据 + report（逐条明细，含 skippedDuplicate / notFound）。
 */
export function applyOps(data, ops, now) {
  const pre = validateQinkData(data)
  if (!pre.ok) return { ok: false, reason: `数据校验失败：${pre.reason}` }
  const next = structuredClone(data)
  const report = { added: [], skippedDuplicate: [], completed: [], deleted: [], notFound: [], goal: null, replaced: null }

  if (ops.goal) {
    const { kind } = ops.goal
    if (!['quarter', 'month', 'week'].includes(kind)) return { ok: false, reason: `未知周期类型：${kind}` }
    const from = next.goals[kind]
    const set = ops.goal.clear || !ops.goal.text ? null : { periodKey: periodKeyFor(kind, now), text: String(ops.goal.text).trim() }
    if (!set && !ops.goal.clear) return { ok: false, reason: 'goal 需要文本或显式 clear' }
    next.goals[kind] = set
    report.goal = { kind, from: from ? { periodKey: from.periodKey, text: from.text } : null, set }
  }

  if (ops.replace) {
    if (!Array.isArray(ops.replace)) return { ok: false, reason: 'replace 需要任务数组' }
    const tasks = []
    for (const item of ops.replace) {
      const n = normalizeTaskItem(item, now)
      if (!n.ok) return n
      tasks.push(n.task)
    }
    report.replaced = { oldCount: next.tasks.length, tasks }
    next.tasks = tasks
  }

  for (const key of ['delete', 'complete']) {
    const matchers = ops[key]
    if (!matchers) continue
    for (const matcher of Array.isArray(matchers) ? matchers : [matchers]) {
      const m = matchTasks(next.tasks, matcher)
      if (!m.ok) return m
      if (m.hits.length === 0) {
        report.notFound.push(typeof matcher === 'object' && matcher !== null ? JSON.stringify(matcher) : String(matcher))
        continue
      }
      for (const t of m.hits) {
        next.tasks.splice(next.tasks.indexOf(t), 1)
        if (key === 'complete') {
          next.archive.push({ ...t, completedAt: new Date(now).toISOString() })
          report.completed.push({ id: t.id, text: t.text })
        } else {
          report.deleted.push({ id: t.id, text: t.text })
        }
      }
    }
  }

  if (ops.add) {
    if (!Array.isArray(ops.add)) return { ok: false, reason: 'add 需要任务数组' }
    for (const item of ops.add) {
      const n = normalizeTaskItem(item, now)
      if (!n.ok) return n
      if (next.tasks.some((t) => t.text.trim() === n.task.text)) {
        report.skippedDuplicate.push(n.task.text)
        continue
      }
      next.tasks.push(n.task)
      report.added.push({ id: n.task.id, text: n.task.text, dueAt: n.task.dueAt ?? null })
    }
  }

  const post = validateQinkData(next)
  if (!post.ok) return { ok: false, reason: `操作结果校验失败（未写入）：${post.reason}` }
  return { ok: true, data: next, report }
}

/** 写后核验：盘上数据是否仍体现本次操作（撞车检测，见 qink.mjs） */
export function verifyApplied(data, report) {
  const v = validateQinkData(data)
  if (!v.ok) return false
  for (const a of report.added) if (!data.tasks.some((t) => t.id === a.id)) return false
  for (const c of report.completed) {
    if (data.tasks.some((t) => t.id === c.id)) return false
    if (!data.archive.some((x) => x.id === c.id)) return false
  }
  for (const d of report.deleted) if (data.tasks.some((t) => t.id === d.id)) return false
  if (report.goal) {
    const g = data.goals[report.goal.kind]
    if (report.goal.set) {
      if (!g || g.text !== report.goal.set.text || g.periodKey !== report.goal.set.periodKey) return false
    } else if (g != null) return false
  }
  if (report.replaced) {
    for (const t of report.replaced.tasks) if (!data.tasks.some((x) => x.id === t.id)) return false
  }
  return true
}
