import type { Task } from '@shared/dates'
import { dueAnchor, dueStatus, worstDueStage } from '@shared/due'
import type { DueStatus } from '@shared/due'
import { BALL_INSET_X, NOTE_INSET_Y } from '@shared/window'

// 到期动效（due-picker spec「到期动效」：.scratch/due-picker/spec.md）。
// 职责：对账（逐任务比较新旧状态 → 行两幕 / 球三幕）· 掐点定时 · 补播 · 痊愈。
// 红线：每次状态切换只演一次，演完停在静态；无循环、无声音、无通知。
// main.ts 只留挂点（initDueFx / reconcileDue / replayDueArrivals / onBallShown），
// 业务数据与 DOM 细节都收在本模块。

export interface DueFxHost {
  /** 带 FLIP 的重渲染（= 现有 flipRender） */
  rerender(): void
  /** 当前任务列表（= data.tasks） */
  tasks(): Task[]
  /** 贴纸行此刻可见（form === 'note' 且不在形变中） */
  noteVisible(): boolean
  /** 球此刻可见（form === 'ball' 且不在形变中） */
  ballVisible(): boolean
  reduceMotion(): boolean
}

const DAY_MS = 86400000
/** 行幕最多演前 5 条，其余只变静态（spec：多条同时到点） */
const MAX_ROW_ACTS = 5
/** 多条错开的间隔 */
const ROW_STAGGER_MS = 60

let host: DueFxHost | null = null
/** 逐任务状态快照（模块内存，不落盘）：对账的比较基准 */
const snapshot = new Map<string, DueStatus>()
/** 「未看」的行状态切换：贴纸收起 / 形变中错过的幕，展开时补演（id → 幕类型） */
const unseen = new Map<string, 'urgent' | 'overdue'>()
/** 球当前档位（静态真实档，即使幕还没演完） */
let ballStage: 0 | 1 | 2 | 3 = 0
/** 球不可见期间攒下的档位变化，onBallShown 时演 */
let pendingBall: { from: 0 | 1 | 2 | 3; to: 0 | 1 | 2 | 3 } | null = null
/** 掐点定时器句柄 */
let timer = 0
/** 幕代数：新幕开始时自增，旧动画的 finished 回调据此自我作废（防止交叠覆盖） */
let actSeq = 0

const fabEl = (): HTMLElement => document.getElementById('fab') as HTMLElement

/* ---------- 快照与对账 ---------- */

/** 启动首次渲染后调一次：拍快照、球置静态档、不演任何幕 */
export function initDueFx(h: DueFxHost): void {
  host = h
  const now = new Date()
  snapshot.clear()
  unseen.clear()
  pendingBall = null
  for (const t of h.tasks()) {
    if (!t.dueAt) continue
    const s = dueStatus(t.dueAt, now)
    snapshot.set(t.id, s)
    // 开机后第一次展开：今天到期（紧急）的补演「进入紧急」；早已逾期的不演（spec）
    if (s === 'urgent') unseen.set(t.id, 'urgent')
  }
  applyBallStatic(worstDueStage(h.tasks().map((t) => t.dueAt), now))
  scheduleTimer()
  // 开机即贴纸形态（无「收起再展开」动作）时，「开机后第一次看到」的补演没有触发点——
  // 此刻贴纸可见就安排一次补播，让今天到期的紧急幕在开机后 ~600ms 真的发生
  if (h.noteVisible()) window.setTimeout(() => replayDueArrivals(), 600)
}

/** 对账：数据变化点 / 到点定时器 / 30 秒兜底 tick 都走这里。
 *  opts.rendered：调用方本 tick 已重渲染过（如保存链的 flipRender、热重载的 render）
 *  时传 true，对账就不再 rerender、只在新行上排幕——再渲染一次会换掉 DOM，
 *  把 FLIP 滑动和刚排好的动画全部冲掉 */
export function reconcileDue(now: Date = new Date(), opts?: { rendered?: boolean }): void {
  if (!host) return

  // 1) 逐任务比较：非红 → urgent 记「进入紧急」；非 overdue → overdue 记「逾期」
  //    （覆盖「一出现就已逾期」，如档案恢复 / 外部写入）。解除（红→安静）不演。
  const current = new Map<string, DueStatus>()
  const arrivals: Array<{ id: string; kind: 'urgent' | 'overdue' }> = []
  for (const t of host.tasks()) {
    if (!t.dueAt) continue
    const s = dueStatus(t.dueAt, now)
    current.set(t.id, s)
    const prev = snapshot.get(t.id)
    if (prev !== s) {
      if (s === 'urgent') arrivals.push({ id: t.id, kind: 'urgent' })
      else if (s === 'overdue') arrivals.push({ id: t.id, kind: 'overdue' })
    }
  }
  for (const id of [...snapshot.keys()]) {
    if (!current.has(id)) {
      snapshot.delete(id) // 任务被完成 / 删除：快照与未看一并清理
      unseen.delete(id)
    }
  }
  for (const [id, s] of current) snapshot.set(id, s)

  // 2) 行：贴纸可见 → FLIP 重渲染后在新行上演（多条错开 60ms、最多前 5 条）；
  //    调用方已渲染过则直接用现成的新行演；不可见 → 记「未看」，展开时补演
  if (arrivals.length > 0) {
    if (host.noteVisible()) {
      if (!opts?.rendered) host.rerender()
      arrivals
        .slice(0, MAX_ROW_ACTS)
        .forEach((a, i) => window.setTimeout(() => playRowArrival(a.id, a.kind), i * ROW_STAGGER_MS))
    } else {
      for (const a of arrivals) unseen.set(a.id, a.kind)
    }
  }

  // 3) 球：球可见 → 立刻演对应的幕（上升演该幕、下降演痊愈、跨级只演最后一幕）；
  //    不可见 → 记待演，onBallShown 时演（球静态先置到位，看不见无所谓）
  const stage = worstDueStage(host.tasks().map((t) => t.dueAt), now)
  if (stage !== ballStage) {
    const from = ballStage
    if (host.ballVisible()) {
      playBallTransition(from, stage)
    } else {
      pendingBall = { from, to: stage }
      applyBallStatic(stage)
    }
  }

  // 4) 重排掐点定时器
  scheduleTimer()
}

/** 掐点：所有任务的三个切换时刻（a−24h / a / a+24h）里最近的未来时刻，到点对账 */
function scheduleTimer(): void {
  if (timer) {
    window.clearTimeout(timer)
    timer = 0
  }
  if (!host) return
  const now = Date.now()
  let nearest = Infinity
  for (const t of host.tasks()) {
    if (!t.dueAt) continue
    const a = dueAnchor(t.dueAt).getTime()
    for (const m of [a - DAY_MS, a, a + DAY_MS]) {
      if (m > now && m < nearest) nearest = m
    }
  }
  if (nearest === Infinity) return
  // 留 50ms 余量：临界毫秒上宁可早一步对账（幂等），也不要因早到一毫秒
  // 空手而回、再等 30 秒兜底才演幕
  const delay = Math.min(nearest - Date.now() + 50, 2 ** 31 - 1)
  timer = window.setTimeout(() => {
    timer = 0
    reconcileDue()
  }, delay)
}

/* ---------- 行两幕 ---------- */

/** 补播：展开贴纸完成（morphLock 释放）后调，把「未看」的行按同样节奏演一遍后清空 */
export function replayDueArrivals(): void {
  if (!host || unseen.size === 0) return
  const entries = [...unseen.entries()]
  unseen.clear()
  // 行可能已被完成 / 删除（展开时的 renderTasks 重建后不在 DOM）：逐条核对再演
  const live = entries.filter(([id]) => rowOf(id) !== null)
  if (!host.noteVisible()) {
    for (const [id, kind] of entries) unseen.set(id, kind) // 理论不发生（expandMorph 末尾必可见）：保险回滚
    return
  }
  live
    .slice(0, MAX_ROW_ACTS)
    .forEach(([id, kind], i) => window.setTimeout(() => playRowArrival(id, kind), i * ROW_STAGGER_MS))
}

function rowOf(id: string): HTMLElement | null {
  return document.querySelector(`.task[data-id="${CSS.escape(id)}"]`)
}

function playRowArrival(id: string, kind: 'urgent' | 'overdue'): void {
  const row = rowOf(id)
  if (!row || row.classList.contains('arriving')) return
  if (host?.reduceMotion()) {
    // 减少动效：不做克隆 / 碎屑 / 位移，一瞬间透明度变化传达「这里变了」
    row.animate([{ opacity: 0.45 }, { opacity: 1 }], { duration: 140, easing: 'ease-out' })
    return
  }
  row.classList.add('arriving')
  if (kind === 'urgent') playUrgentRow(row)
  else playOverdueRow(row)
}

/**
 * 进入紧急：红从圆圈晕开到整行。
 * 两层克隆叠在行内：下层「墨色旧样」（摘掉 .urgent，复刻变更前的橙/紫/墨），
 * 上层「红色新样」用 clip-path 圆从圆圈处长大——扫过之处颜色从旧翻新，
 * 观感是「从圆圈往右晕开」而不是整行同时变色。行的真实类一个都不动。
 */
function playUrgentRow(row: HTMLElement): void {
  const ink = cloneRow(row)
  ink.classList.remove('urgent') // 旧样：变更前的原色（墨 / 橙 / 紫）
  const red = cloneRow(row) // 新样：红色，随 clip 扩散逐渐盖住旧样
  row.append(ink, red)
  const reach = row.offsetWidth + 48 // 圆心在行首圆圈，半径长到行尾还有富余
  const spread = red.animate(
    [
      { clipPath: 'circle(0px at 7px 50%)' },
      { clipPath: `circle(${reach}px at 7px 50%)` }
    ],
    { duration: 400, easing: 'ease-out' }
  )
  // 圆圈跳一下：scale 1 → 1.25 → 1
  red.querySelector('.circle')?.animate(
    [
      { transform: 'scale(1)' },
      { transform: 'scale(1.25)', offset: 0.5 },
      { transform: 'scale(1)' }
    ],
    { duration: 240, easing: 'ease-out' }
  )
  const done = (): void => {
    ink.remove()
    red.remove()
    row.classList.remove('arriving')
  }
  spread.finished.then(done, done)
  window.setTimeout(done, 700) // 兜底：隐藏窗口里 WAAPI finished 可能不触发
}

/** 克隆行做动效层：不带 id（不污染查询）、不带 arriving（不递归）、盖在行上不吃事件 */
function cloneRow(row: HTMLElement): HTMLElement {
  const copy = row.cloneNode(true) as HTMLElement
  copy.removeAttribute('data-id')
  copy.classList.remove('arriving')
  copy.style.position = 'absolute'
  copy.style.inset = '0'
  copy.style.margin = '0'
  copy.style.pointerEvents = 'none'
  return copy
}

/** 逾期：断口当着面裂开（.arriving 的 CSS keyframes 动画 --due-gap 0→60°）+ 溅两三粒碎屑 */
function playOverdueRow(row: HTMLElement): void {
  const circle = row.querySelector('.circle')
  if (circle) {
    // 碎屑从圆圈中心溅出，向下加速落下、沿途淡出（行间 gap 12px 装得下落差）
    const cr = circle.getBoundingClientRect()
    const rr = row.getBoundingClientRect()
    const cx = cr.left - rr.left + cr.width / 2
    const cy = cr.top - rr.top + cr.height / 2
    for (let i = 0; i < 3; i++) {
      const bit = document.createElement('i')
      bit.className = 'due-bit'
      bit.style.left = `${cx - 1.5}px`
      bit.style.top = `${cy - 1.5}px`
      row.appendChild(bit)
      const dx = (Math.random() - 0.5) * 12
      const dy = 11 + Math.random() * 7
      const fly = bit.animate(
        [
          { transform: 'translate(0, 0)', opacity: 1 },
          { transform: `translate(${(dx * 0.5).toFixed(1)}px, ${(dy * 0.4).toFixed(1)}px)`, opacity: 1, offset: 0.45 },
          { transform: `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px)`, opacity: 0 }
        ],
        { duration: 360 + i * 60, easing: 'cubic-bezier(0.5, 0, 0.8, 0.4)' }
      )
      fly.finished.then(() => bit.remove(), () => bit.remove())
    }
  }
  // 断口裂开 240ms、碎屑最长 480ms：取长者再留余量后收掉 arriving（keyframes 演完已落回静态 60°）
  window.setTimeout(() => row.classList.remove('arriving'), 520)
}

/* ---------- 球三幕与痊愈 ---------- */

/** 球档位静态：data-stage、.cracked（stage ≥ 2 的旧测试别名）与 title 一并维护 */
function applyBallStatic(stage: 0 | 1 | 2 | 3): void {
  ballStage = stage
  const f = fabEl()
  f.dataset.stage = String(stage)
  f.classList.toggle('cracked', stage >= 2) // 兼容旧测试：.cracked 保留为 stage ≥ 2 别名
  f.title =
    stage >= 2
      ? '有逾期任务 · 双击展开贴纸 · 长按拖动'
      : stage === 1
        ? '有任务今天到期 · 双击展开贴纸 · 长按拖动'
        : '双击展开贴纸 · 长按拖动'
}

/** 球档位变化：上升只演到档的最后一幕（先置 to−1 静态做起点）；下降演痊愈 */
function playBallTransition(from: 0 | 1 | 2 | 3, to: 0 | 1 | 2 | 3): void {
  const seq = ++actSeq
  if (to > from) {
    if (ballStage !== to - 1) applyBallStatic((to - 1) as 0 | 1 | 2) // 跨级：中间档不演，直接做起点
    void playBallAct(to as 1 | 2 | 3, seq) // to > from ≥ 0 保证 to ≥ 1
  } else {
    void healBall(from, to, seq)
  }
}

/**
 * 清掉幕动画留在元素上的内联样式（描画的 dash / 碎片的嵌位位移）。
 * 幕被新作废时 finished 回调会提前 return 而跳过清理，下一幕开始前必须兜住：
 * 否则残留的 dasharray 会让裂缝只显示半截、残留的嵌位 transform 会让碎片起飞瞬移。
 */
function resetBallInline(): void {
  const f = fabEl()
  for (const sel of ['.hairline', '.crack-main']) {
    const p = f.querySelector(sel) as SVGPathElement | null
    if (p) {
      p.style.strokeDasharray = ''
      p.style.strokeDashoffset = ''
    }
  }
  const shard = f.querySelector('.shard') as HTMLElement | null
  if (shard) shard.style.transform = ''
}

/** 第 to 级的幕。假定起点静态已是 to−1 档；演完落回 applyBallStatic(to) */
async function playBallAct(to: 1 | 2 | 3, seq: number): Promise<void> {
  const f = fabEl()
  resetBallInline() // 被作废的上一幕可能留下内联残留（半截裂缝 / 碎片嵌位），先兜底清掉
  if (host?.reduceMotion()) {
    applyBallStatic(to)
    f.animate([{ opacity: 0.55 }, { opacity: 1 }], { duration: 140, easing: 'ease-out' })
    return
  }
  if (to === 1) {
    // 第一幕：发丝纹从球缘划入（描画动画）+ 球轻跳（沿用速记提交的脉动节奏）
    const hair = f.querySelector('.hairline') as SVGPathElement
    const len = hair.getTotalLength()
    applyBallStatic(1) // hairline 升为可见；描画前先被 dash 全遮住
    hair.style.strokeDasharray = `${len}`
    hair.style.strokeDashoffset = `${len}`
    const draw = hair.animate([{ strokeDashoffset: len }, { strokeDashoffset: 0 }], {
      duration: 400,
      easing: 'ease-out'
    })
    f.animate(
      [
        { transform: 'scale(1)' },
        { transform: 'scale(0.94)', offset: 0.4 },
        { transform: 'scale(1.05)', offset: 0.75 },
        { transform: 'scale(1)' }
      ],
      { duration: 300, easing: 'cubic-bezier(0.3, 0, 0.2, 1)' }
    )
    await draw.finished.catch(() => {})
    if (seq !== actSeq) return
    hair.style.strokeDasharray = ''
    hair.style.strokeDashoffset = ''
  } else if (to === 2) {
    // 第二幕：裂缝从发丝纹末端贯穿到整条（dash 从第一段末尾画到终点）+ 球抖一下（≤2px）
    const main = f.querySelector('.crack-main') as SVGPathElement
    const hair = f.querySelector('.hairline') as SVGPathElement
    const len = main.getTotalLength()
    const grown = len - hair.getTotalLength() // 发丝纹已画过的部分
    applyBallStatic(1) // 起点视觉 = 发丝纹态；hairline 亮到主线画完接棒（避免第一段瞬空）
    main.style.strokeDasharray = `${len}`
    main.style.strokeDashoffset = `${grown}`
    const draw = main.animate([{ strokeDashoffset: grown }, { strokeDashoffset: 0 }], {
      duration: 600,
      easing: 'cubic-bezier(0.32, 0.72, 0, 1)'
    })
    f.animate(
      [
        { transform: 'translateX(0)' },
        { transform: 'translateX(1.6px)', offset: 0.3 },
        { transform: 'translateX(-1.6px)', offset: 0.6 },
        { transform: 'translateX(0)' }
      ],
      { duration: 180, delay: 400, easing: 'ease-in-out' }
    )
    await draw.finished.catch(() => {})
    if (seq !== actSeq) return
    main.style.strokeDasharray = ''
    main.style.strokeDashoffset = ''
    applyBallStatic(2) // 主线接棒，发丝纹隐去
  } else {
    // 第三幕：碎片与球分离、翻着落下（重力加速），落在球脚下轻微一顿后静止；
    // 缺口（mask + 红边）随碎片离开同帧显现
    applyBallStatic(3) // shard 升为可见、停在嵌位（与缺口同形状，盖住球面看不出变化）
    const shard = f.querySelector('.shard') as HTMLElement
    shard.style.transform = 'none' // 先压回嵌位（CSS 静态是落位）
    const fall = shard.animate(
      [
        { transform: 'translateY(0) rotate(0deg)', easing: 'cubic-bezier(0.45, 0.05, 0.85, 0.45)' },
        { transform: 'translateY(54px) rotate(94deg)', offset: 0.72 },
        { transform: 'translateY(67px) rotate(121deg)', offset: 0.9 },
        { transform: 'translateY(66px) rotate(118deg)' }
      ],
      { duration: 500 }
    )
    await fall.finished.catch(() => {})
    if (seq !== actSeq) return
    shard.style.transform = '' // 落回 CSS 静态位（与末帧一致，无跳变）
  }
}

/** 痊愈（档位下降）：3→ 碎片飞回嵌好再撤缺口；2→1 裂缝收回成发丝纹；1→0 发丝纹淡出 */
async function healBall(from: 0 | 1 | 2 | 3, to: 0 | 1 | 2 | 3, seq: number): Promise<void> {
  const f = fabEl()
  resetBallInline() // 同 playBallAct：作废残留先清，碎片飞回才不会瞬移
  if (host?.reduceMotion()) {
    applyBallStatic(to)
    f.animate([{ opacity: 0.55 }, { opacity: 1 }], { duration: 140, easing: 'ease-out' })
    return
  }
  if (from === 3) {
    // 第三幕倒放：碎片从脚下飞回嵌好（约 0.4s），落定同帧撤掉缺口与红边
    applyBallStatic(3)
    const shard = f.querySelector('.shard') as HTMLElement
    const fly = shard.animate(
      [
        { transform: 'translateY(66px) rotate(118deg)', easing: 'cubic-bezier(0.3, 0, 0.2, 1)' },
        { transform: 'translateY(0) rotate(0deg)' }
      ],
      { duration: 400 }
    )
    await fly.finished.catch(() => {})
    if (seq !== actSeq) return
    applyBallStatic(Math.max(to, 2) as 0 | 1 | 2 | 3) // 缺口撤掉；跨级下降裂缝再走淡出
    if (to < 2) await fadeCracks(to, seq)
  } else if (from === 2) {
    if (to === 1) {
      // 裂缝收回成发丝纹：主线反向描画（dash 退回第一段末尾），演完 hairline 接棒
      applyBallStatic(2)
      const main = f.querySelector('.crack-main') as SVGPathElement
      const hair = f.querySelector('.hairline') as SVGPathElement
      const len = main.getTotalLength()
      const grown = len - hair.getTotalLength()
      main.style.strokeDasharray = `${len}`
      const back = main.animate([{ strokeDashoffset: 0 }, { strokeDashoffset: grown }], {
        duration: 400,
        easing: 'ease-out'
      })
      await back.finished.catch(() => {})
      if (seq !== actSeq) return
      main.style.strokeDasharray = ''
      applyBallStatic(1)
    } else {
      await fadeCracks(to, seq) // 2→0：整条裂缝淡出，不做收回（0 档没有发丝纹可接）
    }
  } else {
    // 1→0：发丝纹淡出
    applyBallStatic(1)
    const hair = f.querySelector('.hairline') as SVGPathElement
    const out = hair.animate([{ opacity: 0.5 }, { opacity: 0 }], { duration: 300, easing: 'ease-out' })
    await out.finished.catch(() => {})
    if (seq !== actSeq) return
    applyBallStatic(0)
  }
}

/** 裂缝元素整体淡出后落到目标静态（痊愈的跨级收尾）；落到 1 档时发丝纹跟着 150ms 淡入 */
async function fadeCracks(to: 0 | 1 | 2 | 3, seq: number): Promise<void> {
  const f = fabEl()
  const marks = [f.querySelector('.crack-main'), f.querySelector('.crack-branch'), f.querySelector('.chip-edge')].filter(
    (el): el is Element => el !== null
  )
  const anims = marks.map((el) =>
    (el as SVGElement).animate([{ opacity: 1 }, { opacity: 0 }], { duration: 200, easing: 'ease-out' }).finished.catch(() => {})
  )
  await Promise.all(anims)
  if (seq !== actSeq) return
  applyBallStatic(to)
  if (to === 1 && !host?.reduceMotion()) {
    const hair = f.querySelector('.hairline') as SVGPathElement | null
    hair?.animate([{ opacity: 0 }, { opacity: 0.5 }], { duration: 150, easing: 'ease-out' }) // 终值与 CSS 静态一致
  }
}

/** 收起成球完成（morphLock 释放）后调：演攒下的幕；无幕时裂纹与碎片 150ms 淡入接棒 */
export function onBallShown(): void {
  if (!host) return
  if (pendingBall) {
    const p = pendingBall
    pendingBall = null
    if (p.to > p.from) {
      // 用户从未见过中间档：直接从 to−1 态演最后一幕（幕自带入场，不需要再淡入）
      applyBallStatic((p.to - 1) as 0 | 1 | 2)
      void playBallAct(p.to as 1 | 2 | 3, ++actSeq) // p.to > p.from ≥ 0 保证 p.to ≥ 1
      return
    }
    // 下降且缺口 / 裂缝从未对用户亮过：痊愈没有对象，直接静态落位
    applyBallStatic(p.to)
    return
  }
  if (ballStage > 0) {
    // 接棒不跳变：贴纸的 56px 圆揭走时裂纹 / 碎片硬切会出现「瞬间冒出」，
    // 对当前档位可见的元素统一 150ms 淡入
    for (const el of visibleMarkEls(ballStage)) {
      ;(el as SVGElement).animate([{ opacity: 0 }, { opacity: 1 }], { duration: 150, easing: 'ease-out' })
    }
  }
}

/** 当前档位下应可见的裂纹类元素与碎片 */
function visibleMarkEls(stage: 0 | 1 | 2 | 3): Element[] {
  const f = fabEl()
  const els: Array<Element | null> = []
  if (stage === 1) els.push(f.querySelector('.hairline'))
  if (stage >= 2) els.push(f.querySelector('.crack-main'), f.querySelector('.crack-branch'))
  if (stage === 3) els.push(f.querySelector('.chip-edge'), f.querySelector('.shard'))
  return els.filter((el): el is Element => el !== null)
}

/* ---------- 展开方向的球面替身 ---------- */

/**
 * 展开时贴纸以 56px 圆起始帧替换球：球面的裂纹与缺口会硬切消失。
 * 照 .morph-logo 的做法，把带档位的球面（含裂纹 / 缺口 / 碎片的当前样子）克隆一份
 * 盖在球位，随形变溶解（160ms），观感连续。stage 0 无裂纹，无需替身。
 * 定位不能用此刻的 dock 矩形——切 data.form='note' 后 dock 已 display:none、rect 全零；
 * 但贴纸起始帧与球同锚（都是 BALL_INSET_X / NOTE_INSET_Y，主进程与样式同源），直接落位。
 * 克隆出的节点不在 #fab 里，档位选择器全部失配——把可见性样式按计算值抄成内联，
 * 替身才是「此刻球面的复刻」而不是一颗素球。
 */
export function spawnBallStandIn(note: HTMLElement): void {
  if (ballStage === 0 || host?.reduceMotion()) return
  const f = fabEl()
  const stand = f.cloneNode(true) as HTMLElement
  stand.removeAttribute('id')
  stand.removeAttribute('title')
  stand.removeAttribute('aria-label')
  stand.classList.remove('cracked')
  stand.classList.add('morph-ball')
  stand.style.position = 'absolute'
  stand.style.left = `${BALL_INSET_X}px`
  stand.style.top = `${NOTE_INSET_Y}px`
  stand.style.width = '56px'
  stand.style.height = '56px'
  stand.style.margin = '0'
  stand.style.boxShadow = getComputedStyle(f).boxShadow // 外阴影一并复刻
  // 逐节点抄可见性 / 遮罩 / 位移（cloneNode 保序：两棵树同位置一一对应）
  const src = [f, ...f.querySelectorAll('*')]
  const dst = [stand, ...stand.querySelectorAll('*')]
  const props: Array<{ css: string }> = [
    { css: 'opacity' },
    { css: 'transform' },
    { css: 'mask-image' },
    { css: '-webkit-mask-image' }
  ]
  for (let i = 0; i < src.length && i < dst.length; i++) {
    const cs = getComputedStyle(src[i] as Element)
    const el = dst[i] as HTMLElement
    for (const p of props) {
      const v = cs.getPropertyValue(p.css)
      if (v && v !== 'none' && v !== '1') el.style.setProperty(p.css, v)
    }
  }
  note.appendChild(stand)
  stand
    .animate([{ opacity: 0.95 }, { opacity: 0 }], { duration: 160, easing: 'ease-out', fill: 'forwards' })
    .finished.then(
      () => stand.remove(),
      () => stand.remove()
    )
  window.setTimeout(() => stand.remove(), 700) // 兜底
}
