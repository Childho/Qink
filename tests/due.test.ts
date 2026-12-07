// src/shared/due.ts 的判定表、输入解析、草稿步进与月历：纯函数直测。
// 时间基准固定注入，不依赖真实时钟（flaky 教训）。
// 粒度约定（due-picker 升级后）：dueAt 0 点 = 只设日期，非 0 点 = 日期 + 时刻（任意日期可带）。

import { describe, expect, it } from 'vitest'
import {
  applyDraftParts,
  calendarWeeks,
  dueAnchor,
  dueDateBounds,
  dueHint,
  dueStatus,
  draftFromISO,
  draftLabel,
  draftStatus,
  draftToISO,
  isDateOnlyDue,
  isDueChipped,
  isDueHot,
  parseDueInput,
  parseDueParts,
  stepDraftDate,
  stepDraftTime,
  worstDueStage
} from '../src/shared/due'

const NOW = new Date('2026-09-27T12:00:00') // 2026-09-27（周日）12:00
const NOW_PM = new Date('2026-09-27T14:20:00') // 时刻步进用（14:20 不是 5 分钟刻度）
const NOW_NIGHT = new Date('2026-09-27T23:10:00') // 23 点后首步落 23:55 用
const NOW_VACUUM = new Date('2026-09-27T23:56:00') // 真空窗口：今天已无可选刻度（下一刻度是明天 0:00）

describe('dueStatus 判定表（spec 唯一事实表：到点时刻 anchor）', () => {
  it('纯日期任务：D-2 / D-1 / D / D+1 / D+2 与旧判定表逐格一致', () => {
    expect(dueStatus('2026-09-25T00:00:00', NOW)).toBe('overdue') // D-2
    expect(dueStatus('2026-09-26T00:00:00', NOW)).toBe('overdue') // D-1，已过完
    expect(dueStatus('2026-09-27T00:00:00', NOW)).toBe('urgent') // D = 今天（全天紧急）
    expect(dueStatus('2026-09-28T00:00:00', NOW)).toBe('tomorrow') // D+1
    expect(dueStatus('2026-09-29T00:00:00', NOW)).toBe('future') // D+2
  })

  it('isDueChipped：逾期满 24 小时翻真（D+2 当天 0 点是边界）', () => {
    expect(isDueChipped('2026-09-25T00:00:00', NOW)).toBe(true)
    expect(isDueChipped('2026-09-26T00:00:00', NOW)).toBe(false) // a+24h = 9/28 0 点还没到
    expect(isDueChipped('2026-09-27T00:00:00', NOW)).toBe(false)
    expect(isDueChipped('2026-09-26T00:00:00', new Date('2026-09-28T00:00:00'))).toBe(true)
    expect(isDueChipped('2026-09-26T00:00:00', new Date('2026-09-27T23:59:59'))).toBe(false)
  })

  it('纯日期任务的午夜边界与旧表逐格一致（D 0 点起紧急、D+1 0 点起逾期）', () => {
    expect(dueStatus('2026-09-28T00:00:00', new Date('2026-09-28T00:00:00'))).toBe('urgent')
    expect(dueStatus('2026-09-27T00:00:00', new Date('2026-09-28T00:00:00'))).toBe('overdue')
    expect(dueStatus('2026-09-27T00:00:00', new Date('2026-09-27T00:00:00'))).toBe('urgent')
  })

  it('带时刻任务：T-24h 前 / 恰好 T-24h / T 前一刻 / 恰好 T / T+24h', () => {
    const due = '2026-10-01T15:30:00'
    expect(dueStatus(due, new Date('2026-09-30T15:29:00'))).toBe('tomorrow') // 安静期 + 到期日 = 明天
    expect(dueStatus(due, new Date('2026-09-30T15:30:00'))).toBe('urgent') // 恰好 T-24h
    expect(dueStatus(due, new Date('2026-10-01T15:29:59'))).toBe('urgent')
    expect(dueStatus(due, new Date('2026-10-01T15:30:00'))).toBe('overdue') // 恰好到点 = 逾期
    expect(dueStatus(due, new Date('2026-10-02T15:29:59'))).toBe('overdue')
    expect(dueStatus(due, new Date('2026-10-02T15:30:00'))).toBe('overdue') // T+24h 起不再变化
    expect(isDueChipped(due, new Date('2026-10-02T15:29:59'))).toBe(false)
    expect(isDueChipped(due, new Date('2026-10-02T15:30:00'))).toBe(true)
  })

  it('更远的未来时刻任务是 future（解析器现在允许未来带时刻）', () => {
    expect(dueStatus('2026-10-05T09:00:00', NOW)).toBe('future')
    expect(isDueHot('2026-10-05T09:00:00', NOW)).toBe(false)
  })

  it('跨午夜：昨晚的时刻今天看是逾期；明晨 0:30 今晚看仍是紧急', () => {
    expect(dueStatus('2026-09-27T23:30:00', new Date('2026-09-28T02:00:00'))).toBe('overdue')
    expect(dueStatus('2026-09-28T00:30:00', new Date('2026-09-27T23:00:00'))).toBe('urgent')
  })

  it('「明天」按日历日判断，与时刻无关（安静期内只看日期）', () => {
    // 到期 9/28 15:30，anchor-24h = 9/27 15:30 还没到 → 安静期；到期日 = 今天+1 → tomorrow
    expect(dueStatus('2026-09-28T15:30:00', NOW)).toBe('tomorrow')
    expect(dueStatus('2026-09-28T23:50:00', NOW)).toBe('tomorrow')
    // 但 9/28 09:00 的 anchor-24h = 9/27 09:00 已过 → 已进入紧急，不再是明天
    expect(dueStatus('2026-09-28T09:00:00', NOW)).toBe('urgent')
  })

  it('isDueHot：紧急与逾期为热态（自动置顶区），其余与无时间任务为否', () => {
    expect(isDueHot('2026-09-27T15:00:00', NOW)).toBe(true)
    expect(isDueHot('2026-09-26T00:00:00', NOW)).toBe(true)
    expect(isDueHot('2026-09-29T00:00:00', NOW)).toBe(false)
    expect(isDueHot(undefined, NOW)).toBe(false)
  })

  it('worstDueStage：取所有任务的最大档（0 完好 / 1 发丝纹 / 2 裂缝 / 3 缺块）', () => {
    expect(worstDueStage([], NOW)).toBe(0)
    expect(worstDueStage([undefined, '2026-09-29T00:00:00'], NOW)).toBe(0)
    expect(worstDueStage(['2026-09-27T15:00:00'], NOW)).toBe(1) // 存在紧急 → 发丝纹
    expect(worstDueStage(['2026-09-27T15:00:00', '2026-09-26T00:00:00'], NOW)).toBe(2) // 存在逾期 → 裂缝
    expect(worstDueStage(['2026-09-26T00:00:00', '2026-09-25T00:00:00'], NOW)).toBe(3) // 逾期满 24h → 缺块
    expect(worstDueStage(['2026-09-25T00:00:00'], NOW)).toBe(3)
  })

  it('dueAnchor / isDateOnlyDue：到点时刻的唯一事实', () => {
    expect(isDateOnlyDue('2026-09-30T00:00:00')).toBe(true)
    expect(isDateOnlyDue('2026-09-30T15:30:00')).toBe(false)
    expect(dueAnchor('2026-09-30T00:00:00').getTime()).toBe(new Date('2026-10-01T00:00:00').getTime())
    expect(dueAnchor('2026-09-30T15:30:00').getTime()).toBe(new Date('2026-09-30T15:30:00').getTime())
  })
})

describe('dueHint：行尾淡字（安静期 = 日期 + 可选时刻；红行带时刻只留 H:MM）', () => {
  it('安静期：明天 / 9/30，带时刻则追加 H:MM', () => {
    expect(dueHint('2026-09-28T00:00:00', NOW)).toBe('明天')
    expect(dueHint('2026-09-29T00:00:00', NOW)).toBe('9/29')
    expect(dueHint('2026-10-05T00:00:00', NOW)).toBe('10/5')
    expect(dueHint('2026-09-28T15:30:00', NOW)).toBe('明天 15:30')
    expect(dueHint('2026-09-30T15:30:00', NOW)).toBe('9/30 15:30')
  })

  it('红行：带时刻只留 H:MM，纯日期无文字（spec：没有「逾期 N 天」）', () => {
    expect(dueHint('2026-09-27T15:00:00', NOW)).toBe('15:00') // 紧急带时刻
    expect(dueHint('2026-09-26T18:00:00', NOW)).toBe('18:00') // 逾期带时刻
    expect(dueHint('2026-09-27T00:00:00', NOW)).toBe(null) // 纯日期紧急
    expect(dueHint('2026-09-26T00:00:00', NOW)).toBe(null) // 纯日期逾期
    expect(dueHint(undefined, NOW)).toBe(null)
  })
})

describe('parseDueParts：打字语法（日期 / 时刻 / 组合）', () => {
  it('今天 / 明天 / 后天 → 日期 key', () => {
    expect(parseDueParts('今天', NOW)).toEqual({ kind: 'date', key: '2026-09-27' })
    expect(parseDueParts('明天', NOW)).toEqual({ kind: 'date', key: '2026-09-28' })
    expect(parseDueParts('后天', NOW)).toEqual({ kind: 'date', key: '2026-09-29' })
  })

  it('M/D → 未来最近匹配的日期 key（含今天）', () => {
    expect(parseDueParts('9/30', NOW)).toEqual({ kind: 'date', key: '2026-09-30' })
    expect(parseDueParts('9/27', NOW)).toEqual({ kind: 'date', key: '2026-09-27' })
    expect(parseDueParts('10/2', NOW)).toEqual({ kind: 'date', key: '2026-10-02' })
  })

  it('12 月输 1/5 顺延明年', () => {
    const dec = new Date('2026-12-01T10:00:00')
    expect(parseDueParts('1/5', dec)).toEqual({ kind: 'date', key: '2027-01-05' })
  })

  it('H / H:MM → 今天时刻（已校验未过、非 0 点）', () => {
    expect(parseDueParts('15', NOW)).toEqual({ kind: 'time', hour: 15, minute: 0 })
    expect(parseDueParts('15:30', NOW)).toEqual({ kind: 'time', hour: 15, minute: 30 })
    expect(parseDueParts('23:59', NOW)).toEqual({ kind: 'time', hour: 23, minute: 59 })
  })

  it('组合写法：日期 + 空格 + 时刻（半角 / 全角空格皆可），单数字时刻省略分钟 = 整点', () => {
    expect(parseDueParts('明天 15:30', NOW)).toEqual({ kind: 'datetime', key: '2026-09-28', hour: 15, minute: 30 })
    expect(parseDueParts('9/30 15:30', NOW)).toEqual({ kind: 'datetime', key: '2026-09-30', hour: 15, minute: 30 })
    expect(parseDueParts('今天　15:30', NOW)).toEqual({ kind: 'datetime', key: '2026-09-27', hour: 15, minute: 30 })
    expect(parseDueParts('明天 9', NOW)).toEqual({ kind: 'datetime', key: '2026-09-28', hour: 9, minute: 0 })
    expect(parseDueParts('12/9 15:30', NOW)).toEqual({ kind: 'datetime', key: '2026-12-09', hour: 15, minute: 30 })
  })

  it('组合写法里 12/9 不会错切成 12 月 91 日（两位日期 + 两位小时）', () => {
    expect(parseDueParts('12/11 9:05', NOW)).toEqual({ kind: 'datetime', key: '2026-12-11', hour: 9, minute: 5 })
  })

  it('拒绝：乱码 / 已过的今天时刻 / 0 点 / 越界 / 不存在的日期', () => {
    expect(parseDueParts('abc', NOW)).toBe(null)
    expect(parseDueParts('11:00', NOW)).toBe(null) // 今天的已过时刻
    expect(parseDueParts('0:00', NOW)).toBe(null) // 0 点不可作为时刻
    expect(parseDueParts('24:00', NOW)).toBe(null)
    expect(parseDueParts('12:60', NOW)).toBe(null)
    expect(parseDueParts('13/1', NOW)).toBe(null)
    expect(parseDueParts('2/30', NOW)).toBe(null)
    expect(parseDueParts('2/29', NOW)).toBe(null) // 2026 非闰年
    expect(parseDueParts('9/30 0:00', NOW)).toBe(null)
    expect(parseDueParts('明天 0', NOW)).toBe(null) // 组合写法的 0 点同样拒绝
    expect(parseDueParts('今天 11:30', NOW)).toBe(null) // 组合写法的已过时刻
    expect(parseDueParts('9/30 25:00', NOW)).toBe(null)
    expect(parseDueParts('', NOW)).toBe(null)
    // 0:05 不是 0 点——未来日期带凌晨时刻合法（0 点专指 0:00）
    expect(parseDueParts('明天 0:05', NOW)).toEqual({ kind: 'datetime', key: '2026-09-28', hour: 0, minute: 5 })
  })
})

describe('parseDueInput：等价于 parseDueParts 转 dueAt（date → 当日 0 点）', () => {
  it('既有窄语法逐条不变', () => {
    expect(parseDueInput('15', NOW)).toEqual({ ok: true, dueAt: '2026-09-27T15:00:00' })
    expect(parseDueInput('15:30', NOW)).toEqual({ ok: true, dueAt: '2026-09-27T15:30:00' })
    expect(parseDueInput('19:5', NOW)).toEqual({ ok: true, dueAt: '2026-09-27T19:05:00' })
    expect(parseDueInput('23:59', NOW)).toEqual({ ok: true, dueAt: '2026-09-27T23:59:00' })
    expect(parseDueInput('9/29', NOW)).toEqual({ ok: true, dueAt: '2026-09-29T00:00:00' })
    expect(parseDueInput('9/27', NOW)).toEqual({ ok: true, dueAt: '2026-09-27T00:00:00' })
    expect(parseDueInput('明天', NOW)).toEqual({ ok: true, dueAt: '2026-09-28T00:00:00' })
    expect(parseDueInput('后天', NOW)).toEqual({ ok: true, dueAt: '2026-09-29T00:00:00' })
    expect(parseDueInput('9 / 30', NOW)).toEqual({ ok: true, dueAt: '2026-09-30T00:00:00' }) // 空白剥掉
    expect(parseDueInput('0:00', NOW)).toEqual({ ok: false })
    expect(parseDueInput('00:0', NOW)).toEqual({ ok: false })
  })

  it('新增：今天 与 组合写法', () => {
    expect(parseDueInput('今天', NOW)).toEqual({ ok: true, dueAt: '2026-09-27T00:00:00' })
    expect(parseDueInput('明天 15:30', NOW)).toEqual({ ok: true, dueAt: '2026-09-28T15:30:00' })
    expect(parseDueInput('9/30 15:30', NOW)).toEqual({ ok: true, dueAt: '2026-09-30T15:30:00' })
    expect(parseDueInput('明天 15', NOW)).toEqual({ ok: true, dueAt: '2026-09-28T15:00:00' })
  })

  it('已过时刻拒绝；恰好等于现在也拒绝', () => {
    const afternoon = new Date('2026-09-27T16:00:00')
    expect(parseDueInput('15', afternoon)).toEqual({ ok: false })
    expect(parseDueInput('16:00', afternoon)).toEqual({ ok: false })
    expect(parseDueInput('16:01', afternoon)).toEqual({ ok: true, dueAt: '2026-09-27T16:01:00' })
    expect(parseDueInput('明天 15:30', afternoon)).toEqual({ ok: true, dueAt: '2026-09-28T15:30:00' })
  })

  it('未来最近匹配与非闰 2/29 维持旧规则', () => {
    const dec = new Date('2026-12-01T10:00:00')
    expect(parseDueInput('1/5', dec)).toEqual({ ok: true, dueAt: '2027-01-05T00:00:00' })
    expect(parseDueInput('2/29', dec)).toEqual({ ok: false })
    const leap2028 = new Date('2028-01-15T10:00:00')
    expect(parseDueInput('2/29', leap2028)).toEqual({ ok: true, dueAt: '2028-02-29T00:00:00' })
  })

  it('长句 / 乱码 / 空白变体拒绝（窄语法）', () => {
    expect(parseDueInput('abc', NOW)).toEqual({ ok: false })
    expect(parseDueInput('下周三', NOW)).toEqual({ ok: false })
    expect(parseDueInput('10月30日', NOW)).toEqual({ ok: false })
    expect(parseDueInput('', NOW)).toEqual({ ok: false })
    expect(parseDueInput('24:00', NOW)).toEqual({ ok: false })
    expect(parseDueInput('12:60', NOW)).toEqual({ ok: false })
    expect(parseDueInput('13/1', NOW)).toEqual({ ok: false })
    expect(parseDueInput('2/30', NOW)).toEqual({ ok: false })
    expect(parseDueInput('0/10', NOW)).toEqual({ ok: false })
    expect(parseDueInput('9/0', NOW)).toEqual({ ok: false })
  })
})

describe('草稿：ISO 互转 / 状态 / 标签', () => {
  it('draftFromISO / draftToISO：0 点 = 不带时刻，非 0 点 = 带时刻', () => {
    expect(draftFromISO('2026-09-30T00:00:00')).toEqual({ key: '2026-09-30', time: null })
    expect(draftFromISO('2026-09-30T15:30:00')).toEqual({ key: '2026-09-30', time: { hour: 15, minute: 30 } })
    expect(draftToISO({ key: '2026-09-30', time: null })).toBe('2026-09-30T00:00:00')
    expect(draftToISO({ key: '2026-09-30', time: { hour: 9, minute: 5 } })).toBe('2026-09-30T09:05:00')
  })

  it('draftStatus：与 dueStatus 同一条规则', () => {
    expect(draftStatus({ key: '2026-09-27', time: null }, NOW)).toBe('urgent')
    expect(draftStatus({ key: '2026-09-28', time: null }, NOW)).toBe('tomorrow')
    expect(draftStatus({ key: '2026-09-30', time: { hour: 15, minute: 30 } }, NOW)).toBe('future')
  })

  it('draftLabel：日期文字（今天/明天/后天/M/D）、星期、时刻文字', () => {
    expect(draftLabel({ key: '2026-09-27', time: null }, NOW)).toEqual({ date: '今天', weekday: '周日', time: null })
    expect(draftLabel({ key: '2026-09-28', time: { hour: 15, minute: 30 } }, NOW)).toEqual({
      date: '明天',
      weekday: '周一',
      time: '15:30'
    })
    expect(draftLabel({ key: '2026-09-29', time: null }, NOW)).toEqual({ date: '后天', weekday: '周二', time: null })
    expect(draftLabel({ key: '2026-09-30', time: { hour: 9, minute: 5 } }, NOW)).toEqual({
      date: '9/30',
      weekday: '周三',
      time: '9:05'
    })
  })

  it('dueDateBounds：下限今天，上限今天 + 365 天', () => {
    expect(dueDateBounds(NOW)).toEqual({ minKey: '2026-09-27', maxKey: '2027-09-27' })
  })
})

describe('草稿步进：日期滚轮', () => {
  it('下滚 +1 天 / 上滚 -1 天', () => {
    expect(stepDraftDate(null, 1, NOW)).toEqual({ draft: { key: '2026-09-28', time: null }, timeRaised: false })
    expect(stepDraftDate(null, -1, NOW)).toBe(null) // 没有日期时上滚：弹一下
    expect(stepDraftDate({ key: '2026-09-28', time: null }, 1, NOW)).toEqual({
      draft: { key: '2026-09-29', time: null },
      timeRaised: false
    })
    expect(stepDraftDate({ key: '2026-09-28', time: null }, -1, NOW)).toEqual({
      draft: { key: '2026-09-27', time: null },
      timeRaised: false
    })
  })

  it('今天与 +365 天处弹住（到界返回 null）', () => {
    expect(stepDraftDate({ key: '2026-09-27', time: null }, -1, NOW)).toBe(null)
    expect(stepDraftDate({ key: '2027-09-27', time: null }, 1, NOW)).toBe(null)
    expect(stepDraftDate({ key: '2027-09-27', time: null }, -1, NOW)).toEqual({
      draft: { key: '2027-09-26', time: null },
      timeRaised: false
    })
    // 没有日期时以今天为基准，同样受上界约束（一次性大步幅也不越过 +365 天）
    expect(stepDraftDate(null, 366, NOW)).toBe(null)
    expect(stepDraftDate(null, 365, NOW)).toEqual({
      draft: { key: '2027-09-27', time: null },
      timeRaised: false
    })
  })

  it('真空窗口：日期落到今天而时刻已过，抬无可抬 → null', () => {
    // now 23:56，明天 11:00 往回滚到今天，11:00 已过，下一刻度已是明天 0:00 → 弹一下
    expect(stepDraftDate({ key: '2026-09-28', time: { hour: 11, minute: 0 } }, -1, NOW_VACUUM)).toBe(null)
  })

  it('日期落到今天而时刻已过：自动抬到「现在之后最近的 5 分钟刻度」并标 timeRaised', () => {
    expect(stepDraftDate({ key: '2026-09-28', time: { hour: 11, minute: 0 } }, -1, NOW)).toEqual({
      draft: { key: '2026-09-27', time: { hour: 12, minute: 5 } },
      timeRaised: true
    })
    // 时刻在今天仍然未到 → 原样保留，不标
    expect(stepDraftDate({ key: '2026-09-28', time: { hour: 15, minute: 30 } }, -1, NOW)).toEqual({
      draft: { key: '2026-09-27', time: { hour: 15, minute: 30 } },
      timeRaised: false
    })
  })

  it('不改入参草稿（纯函数）', () => {
    const draft = { key: '2026-09-28', time: { hour: 11, minute: 0 } }
    stepDraftDate(draft, -1, NOW)
    expect(draft).toEqual({ key: '2026-09-28', time: { hour: 11, minute: 0 } })
  })
})

describe('草稿步进：时刻滚轮', () => {
  it('未设时刻的第一步落在下一个整点（严格晚于现在，忽略方向）', () => {
    expect(stepDraftTime({ key: '2026-09-30', time: null }, 'hour', 1, NOW_PM)).toEqual({
      draft: { key: '2026-09-30', time: { hour: 15, minute: 0 } },
      timeRaised: false
    })
    expect(stepDraftTime({ key: '2026-09-30', time: null }, 'minute', -1, NOW_PM)?.draft.time).toEqual({
      hour: 15,
      minute: 0
    })
  })

  it('23 点之后落 23:55（0 点不可作为时刻；23:55 本身仍严格晚于 23:10）', () => {
    expect(stepDraftTime({ key: '2026-09-30', time: null }, 'hour', 1, NOW_NIGHT)?.draft.time).toEqual({
      hour: 23,
      minute: 55
    })
  })

  it('时 ±60 / 分 ±5 沿时间轴滚动，分钟向小时自然进位', () => {
    const d = { key: '2026-09-30', time: { hour: 15, minute: 30 } }
    expect(stepDraftTime(d, 'hour', 1, NOW_PM)?.draft.time).toEqual({ hour: 16, minute: 30 })
    expect(stepDraftTime(d, 'hour', -1, NOW_PM)?.draft.time).toEqual({ hour: 14, minute: 30 })
    expect(stepDraftTime(d, 'minute', 1, NOW_PM)?.draft.time).toEqual({ hour: 15, minute: 35 })
    expect(stepDraftTime(d, 'minute', -1, NOW_PM)?.draft.time).toEqual({ hour: 15, minute: 25 })
    // 进位：14:55 分区 + → 15:00；15:00 分区 − → 14:55（换时区不会卡死在 :55）
    expect(stepDraftTime({ key: '2026-09-30', time: { hour: 15, minute: 55 } }, 'minute', 1, NOW_PM)?.draft.time).toEqual({ hour: 16, minute: 0 })
    expect(stepDraftTime({ key: '2026-09-30', time: { hour: 16, minute: 0 } }, 'minute', -1, NOW_PM)?.draft.time).toEqual({ hour: 15, minute: 55 })
    // 打字的非刻度时刻照常整体平移
    expect(stepDraftTime({ key: '2026-09-30', time: { hour: 15, minute: 37 } }, 'hour', 1, NOW_PM)?.draft.time).toEqual({ hour: 16, minute: 37 })
    expect(stepDraftTime({ key: '2026-09-30', time: { hour: 15, minute: 37 } }, 'hour', -1, NOW_PM)?.draft.time).toEqual({ hour: 14, minute: 37 })
  })

  it('一天的两端是 00:05 与 23:55，越界返回 null（弹一下），不跨天、不产生 0:00', () => {
    const min = { key: '2026-09-30', time: { hour: 0, minute: 5 } }
    const max = { key: '2026-09-30', time: { hour: 23, minute: 55 } }
    expect(stepDraftTime(min, 'minute', -1, NOW_PM)).toBe(null)
    expect(stepDraftTime(min, 'hour', -1, NOW_PM)).toBe(null)
    expect(stepDraftTime(max, 'minute', 1, NOW_PM)).toBe(null)
    expect(stepDraftTime(max, 'hour', 1, NOW_PM)).toBe(null)
    // 滚了必须真的有变化，否则像坏了：24:00 / 0:00 这类越界候选一律 null
    expect(stepDraftTime({ key: '2026-09-30', time: { hour: 23, minute: 30 } }, 'hour', 1, NOW_PM)).toBe(null)
    expect(stepDraftTime({ key: '2026-09-30', time: { hour: 0, minute: 30 } }, 'hour', -1, NOW_PM)).toBe(null)
    expect(stepDraftTime({ key: '2026-09-30', time: { hour: 0, minute: 5 } }, 'minute', 1, NOW_PM)?.draft.time).toEqual({ hour: 0, minute: 10 })
    expect(stepDraftTime(max, 'minute', -1, NOW_PM)?.draft.time).toEqual({ hour: 23, minute: 50 })
  })

  it('真空窗口（now ≥ 23:55）：未设时刻的首步今天已无可落 → null；未来日期不受现在几点约束', () => {
    expect(stepDraftTime({ key: '2026-09-27', time: null }, 'hour', 1, NOW_VACUUM)).toBe(null)
    expect(stepDraftTime({ key: '2026-09-27', time: null }, 'minute', -1, NOW_VACUUM)).toBe(null)
    // 明天的任务：现在 23:56 也能落时刻（23 点后落 23:55），「不早于现在」只管今天
    expect(stepDraftTime({ key: '2026-09-28', time: null }, 'hour', 1, NOW_VACUUM)?.draft.time).toEqual({
      hour: 23,
      minute: 55
    })
  })

  it('今天的时刻往早滚：落进过去 → 弹一下（滚了没变化必须有反馈）', () => {
    const d = { key: '2026-09-27', time: { hour: 14, minute: 30 } }
    expect(stepDraftTime(d, 'minute', -1, NOW_PM)?.draft.time).toEqual({ hour: 14, minute: 25 })
    // 14:25 再往早滚会落在 14:20（≤ 现在）→ null
    const d2 = { key: '2026-09-27', time: { hour: 14, minute: 25 } }
    expect(stepDraftTime(d2, 'minute', -1, NOW_PM)).toBe(null)
    expect(stepDraftTime(d2, 'hour', -1, NOW_PM)).toBe(null) // 13:25 同样已是过去
  })

  it('今天的时刻往晚滚仍在过去（初始草稿已逾期）：跳到「现在之后最近的刻度」并标 timeRaised', () => {
    // 编辑一条今天 11:00 的逾期任务：原样显示；往晚滚仍落在过去 → 跳到 14:25
    const overdue = { key: '2026-09-27', time: { hour: 11, minute: 0 } }
    expect(stepDraftTime(overdue, 'minute', 1, NOW_PM)).toEqual({
      draft: { key: '2026-09-27', time: { hour: 14, minute: 25 } },
      timeRaised: true
    })
    expect(stepDraftTime(overdue, 'hour', 1, NOW_PM)).toEqual({
      draft: { key: '2026-09-27', time: { hour: 14, minute: 25 } },
      timeRaised: true
    })
  })

  it('初始草稿已过时刻是唯一例外：往后的日期步进不改它的时刻、也不标 raised', () => {
    const overdue = { key: '2026-09-27', time: { hour: 11, minute: 0 } }
    expect(stepDraftDate(overdue, 1, NOW_PM)).toEqual({
      draft: { key: '2026-09-28', time: { hour: 11, minute: 0 } },
      timeRaised: false
    })
  })
})

describe('applyDraftParts：把打字解析结果并入草稿', () => {
  it('date → 只换日期保留时刻', () => {
    expect(
      applyDraftParts({ key: '2026-09-28', time: { hour: 15, minute: 30 } }, { kind: 'date', key: '2026-09-30' }, NOW)
    ).toEqual({ draft: { key: '2026-09-30', time: { hour: 15, minute: 30 } }, timeRaised: false })
    expect(applyDraftParts(null, { kind: 'date', key: '2026-09-30' }, NOW)).toEqual({
      draft: { key: '2026-09-30', time: null },
      timeRaised: false
    })
  })

  it('date 落到今天且时刻已过 → 自动抬高并标 timeRaised', () => {
    expect(
      applyDraftParts({ key: '2026-09-30', time: { hour: 11, minute: 0 } }, { kind: 'date', key: '2026-09-27' }, NOW)
    ).toEqual({ draft: { key: '2026-09-27', time: { hour: 12, minute: 5 } }, timeRaised: true })
    // 恰好等于现在也算已过 → 抬到下一刻度
    expect(
      applyDraftParts(
        { key: '2026-09-30', time: { hour: 14, minute: 20 } },
        { kind: 'date', key: '2026-09-27' },
        NOW_PM
      )
    ).toEqual({ draft: { key: '2026-09-27', time: { hour: 14, minute: 25 } }, timeRaised: true })
    // 真空窗口（now ≥ 23:55）：已过时刻抬无可抬 → null
    expect(
      applyDraftParts(
        { key: '2026-09-30', time: { hour: 11, minute: 0 } },
        { kind: 'date', key: '2026-09-27' },
        NOW_VACUUM
      )
    ).toBe(null)
  })

  it('time → 今天 + 时刻；datetime → 整体替换', () => {
    expect(applyDraftParts(null, { kind: 'time', hour: 15, minute: 45 }, NOW)).toEqual({
      draft: { key: '2026-09-27', time: { hour: 15, minute: 45 } },
      timeRaised: false
    })
    expect(
      applyDraftParts(
        { key: '2026-09-28', time: { hour: 11, minute: 0 } },
        { kind: 'datetime', key: '2026-09-30', hour: 9, minute: 0 },
        NOW
      )
    ).toEqual({ draft: { key: '2026-09-30', time: { hour: 9, minute: 0 } }, timeRaised: false })
  })
})

describe('calendarWeeks：月历弹层的整周行', () => {
  it('周一起始、行数 5、邻月补位格 inMonth = false（2026 年 9 月）', () => {
    const weeks = calendarWeeks(2026, 8)
    expect(weeks).toHaveLength(5)
    for (const week of weeks) expect(week).toHaveLength(7)
    expect(weeks[0][0]).toEqual({ key: '2026-08-31', day: 31, inMonth: false })
    expect(weeks[0][1]).toEqual({ key: '2026-09-01', day: 1, inMonth: true })
    expect(weeks[4][2]).toEqual({ key: '2026-09-30', day: 30, inMonth: true })
    expect(weeks[4][6]).toEqual({ key: '2026-10-04', day: 4, inMonth: false })
  })

  it('行数可以是 6（2026 年 8 月：周六开头 + 31 天）', () => {
    const weeks = calendarWeeks(2026, 7)
    expect(weeks).toHaveLength(6)
    expect(weeks[0][0]).toEqual({ key: '2026-07-27', day: 27, inMonth: false })
    expect(weeks[5][6]).toEqual({ key: '2026-09-06', day: 6, inMonth: false })
  })

  it('恰好 4 整周的月份（2027 年 2 月）补满 5 行，补位全是邻月', () => {
    const weeks = calendarWeeks(2027, 1)
    expect(weeks).toHaveLength(5)
    expect(weeks[0][0]).toEqual({ key: '2027-02-01', day: 1, inMonth: true })
    expect(weeks[3][6]).toEqual({ key: '2027-02-28', day: 28, inMonth: true })
    for (const cell of weeks[4]) expect(cell.inMonth).toBe(false)
    expect(weeks[4][0]).toEqual({ key: '2027-03-01', day: 1, inMonth: false })
  })

  it('跨年月（2027 年 1 月：开头补 2026 年 12 月）', () => {
    const weeks = calendarWeeks(2027, 0)
    expect(weeks).toHaveLength(5)
    expect(weeks[0][0]).toEqual({ key: '2026-12-28', day: 28, inMonth: false })
    expect(weeks[0][4]).toEqual({ key: '2027-01-01', day: 1, inMonth: true })
    expect(weeks[4][6]).toEqual({ key: '2027-01-31', day: 31, inMonth: true })
  })

  it('格子按日连续（键逐格 +1 天，月历不跳格）', () => {
    const weeks = calendarWeeks(2026, 8)
    const cells = weeks.flat()
    for (let i = 1; i < cells.length; i++) {
      const [y, m, d] = cells[i].key.split('-').map(Number)
      const [py, pm, pd] = cells[i - 1].key.split('-').map(Number)
      expect(new Date(y, m - 1, d).getTime() - new Date(py, pm - 1, pd).getTime()).toBe(86400000)
    }
  })
})
