import { mkdir, open, readFile, rename } from 'node:fs/promises'
import { closeSync, fsyncSync, mkdirSync, openSync, renameSync, watch, writeSync, type FSWatcher } from 'node:fs'
import { basename, dirname } from 'node:path'
import type { QinkData } from '../shared/dates'

// 数据耐久核心（ADR-0009）：不依赖 electron，路径由调用方注入，可被 vitest 直接测。
// 三件事：原子写（tmp + fsync + rename）、坏档留证（.corrupt 而非静默清零）、退出冲刷（同步落盘）。

const DEBOUNCE_MS = 300
/** 外部写入热重载的监听防抖：合并同一次外部原子写产生的 change/rename 连发事件 */
const WATCH_DEBOUNCE_MS = 250
/** rename 遇 EPERM/EBUSY（目标文件正被外部句柄打开）的退避重试：80ms → 240ms → 720ms */
const RENAME_RETRY_DELAYS = [80, 240, 720]
/** 落盘失败后的自动补写间隔：500ms 起步、指数退避、8s 封顶，成功后复位 */
const RETRY_BASE_MS = 500
const RETRY_MAX_MS = 8000

export interface StorePaths {
  /** 主文件（文档目录） */
  dataFile: string
  /** 备份文件（AppData；文档目录曾被外部整体删除过，见 M4 事件） */
  backupFile: string
}

export interface LoadOutcome {
  /** 本次启动的数据从哪来：主文件 / 备份 / 全新（两者都不可用） */
  source: 'main' | 'backup' | 'fresh'
  /** 被判损坏并留证为 .corrupt 的文件路径（含 .corrupt 后缀），供上层提示用户 */
  quarantined: string[]
}

export interface Store {
  load(): Promise<LoadOutcome>
  get(): QinkData
  set(next: QinkData): void
  queueSave(): void
  /** 退出前同步冲刷挂起的防抖写：before-quit 里没有机会等异步回调跑完 */
  flushPendingSync(): void
  /** 外部写入热重载（ADR-0010）：监听主文件被外部工具修改，校验通过后灌入内存并回调 */
  watchExternal(onExternal: (data: QinkData) => void): void
  /** 停止外部监听（测试清理用） */
  stopExternalWatch(): void
}

export function defaultData(): QinkData {
  return {
    version: 1,
    goals: { quarter: null, month: null, week: null },
    tasks: [],
    archive: [],
    settings: { autostart: true, fontSize: 'medium', noteX: null, noteY: null, noteW: null, noteH: null, noteMode: 'note', alwaysOnTop: false }
  }
}

/** 单文件读取结果：missing=不存在（首次运行）；corrupt=存在但读不出/不是 JSON 对象 */
type ReadResult =
  | { kind: 'missing' }
  | { kind: 'ok'; data: QinkData }
  | { kind: 'corrupt' }

async function readOne(file: string): Promise<ReadResult> {
  let raw: string
  try {
    raw = await readFile(file, 'utf-8')
  } catch (err) {
    // ENOENT 才是「没有」；权限异常等一律按坏档对待（宁可留证，不可误判为首次运行）
    return (err as NodeJS.ErrnoException).code === 'ENOENT' ? { kind: 'missing' } : { kind: 'corrupt' }
  }
  // 剥 UTF-8 BOM：PowerShell 5.1「Set-Content -Encoding UTF8」/记事本「UTF-8 with BOM」等
  // 外部工具会带头写 U+FEFF，JSON.parse 不认（10-09 事故死在「读」不在「写」，从未真产生过坏档）
  if (raw.charCodeAt(0) === 0xfeff) raw = raw.slice(1)
  try {
    const parsed: unknown = JSON.parse(raw)
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return { kind: 'corrupt' }
    // 浅合并沿用既有语义：未知字段保留、缺失字段补默认（深层合并属 schema 升级范畴，另案）
    return { kind: 'ok', data: { ...defaultData(), ...(parsed as Partial<QinkData>) } }
  } catch {
    return { kind: 'corrupt' }
  }
}

/** 坏档留证：改名成 .corrupt 保住现场（后续同名 .corrupt 会被最新坏档替换）。改名失败则原文件原地保留。 */
async function quarantine(file: string): Promise<string | null> {
  const kept = `${file}.corrupt`
  try {
    await rename(file, kept)
    return kept
  } catch (err) {
    console.error('[qink] 坏档留证失败（原件原地保留，切勿当作可覆盖）:', file, err)
    return null
  }
}

/** 原子写：先写 .tmp 并 fsync，再 rename 顶替。崩溃/断电的结果只有「旧文件」或「新文件」两种，
 *  永远不会留下写了一半的 data.json——半写文件正是旧恢复链静默清零的入口。 */
async function writeFileAtomic(file: string, json: string): Promise<void> {
  const tmp = `${file}.tmp`
  const handle = await open(tmp, 'w')
  try {
    await handle.writeFile(json, 'utf-8')
    await handle.sync()
  } finally {
    await handle.close()
  }
  // rename 是唯一会被外部干扰绊倒的步骤：目标文件正被别的进程/句柄打开
  // （杀毒扫描、搜索索引、skill 读回核验）时 Windows 报 EPERM/EBUSY。退避重试等它释放，
  // 重试耗尽再抛给 persist 标脏兜底——不能让一次瞬时占用变成「最后一次编辑静默丢失」
  for (let attempt = 0; ; attempt++) {
    try {
      await rename(tmp, file)
      return
    } catch (err) {
      const code = (err as NodeJS.ErrnoException).code
      if ((code !== 'EPERM' && code !== 'EBUSY') || attempt >= RENAME_RETRY_DELAYS.length) throw err
      await new Promise((r) => setTimeout(r, RENAME_RETRY_DELAYS[attempt]))
    }
  }
}

/** 同步版原子写：退出冲刷专用（退出路径等不了异步回调） */
function writeFileAtomicSync(file: string, json: string): void {
  const tmp = `${file}.tmp`
  const fd = openSync(tmp, 'w')
  try {
    const buf = Buffer.from(json, 'utf-8')
    let written = 0
    while (written < buf.length) written += writeSync(fd, buf, written)
    fsyncSync(fd)
  } finally {
    closeSync(fd)
  }
  renameSync(tmp, file)
}

export interface StoreOptions {
  /** 存储事件出口（落盘失败等）：主进程注入 diag 写入 qink.log（装机版没有控制台可看）；
   *  默认 console.error */
  onError?: (message: string, detail?: unknown) => void
}

export function createStore(paths: () => StorePaths, options: StoreOptions = {}): Store {
  const reportError: (message: string, detail?: unknown) => void =
    options.onError ?? ((message, detail) => console.error(message, detail ?? ''))
  let cache: QinkData = defaultData()
  let saveTimer: NodeJS.Timeout | null = null
  // 外部监听状态（ADR-0010）
  let watcher: FSWatcher | null = null
  let watchTimer: NodeJS.Timeout | null = null
  /** 自身落盘进行中：这期间到达的监听事件一律放弃，防止把写前旧内容灌回内存 */
  let writing = false
  /** 落盘失败待补写：内存态比主文件新。退出冲刷与失败补写都以它为准（2026-12-01 修复：
   *  占用句柄下保存失败曾只打 console，主文件留旧档，重启读到旧值、备份的新值没人读） */
  let dirty = false
  /** 失败补写定时器与退避间隔：占用通常瞬时（扫描/索引），退避重试等它释放 */
  let retryTimer: NodeJS.Timeout | null = null
  let retryDelay = RETRY_BASE_MS

  /** 防抖保存：高频操作（打字、拖动松手）合并成一次落盘。 */
  function queueSave(): void {
    if (saveTimer) clearTimeout(saveTimer)
    saveTimer = setTimeout(() => {
      saveTimer = null
      persistOnce()
    }, DEBOUNCE_MS)
  }

  /** 失败补写：退避重试直到成功；成功后由 persist 复位退避。重复排定只保留一个计时器 */
  function scheduleRetrySave(): void {
    if (retryTimer) return
    retryTimer = setTimeout(() => {
      retryTimer = null
      persistOnce()
    }, retryDelay)
    retryDelay = Math.min(retryDelay * 2, RETRY_MAX_MS)
  }

  /** persist 单飞入口：上一轮还在写（重试退避期可能拉得很长）时不并发写同一批 .tmp，改排补写 */
  function persistOnce(): void {
    if (writing) {
      scheduleRetrySave()
      return
    }
    void persist()
  }

  async function persist(): Promise<void> {
    const json = JSON.stringify(cache, null, 2)
    const { dataFile, backupFile } = paths()
    writing = true
    let mainOk = false
    try {
      try {
        await mkdir(dirname(dataFile), { recursive: true })
        await writeFileAtomic(dataFile, json)
        mainOk = true
      } catch (err) {
        // 主文件落盘失败不致命（内存态仍正确），但绝不能只「等下次编辑」：
        // 标脏 + 退避补写，退出冲刷也会兜底（2026-12-01：曾只打 console——装机版看不到，
        // 主文件留旧档，重启读到旧值而备份里的新值没人读）
        dirty = true
        reportError('[qink] 主文件落盘失败，已标脏并安排补写:', err)
        scheduleRetrySave()
      }
      try {
        await mkdir(dirname(backupFile), { recursive: true })
        await writeFileAtomic(backupFile, json)
      } catch (err) {
        // 备份失败不致命（主文件才是读取主路径），留痕即可
        reportError('[qink] 备份落盘失败:', err)
      }
    } finally {
      writing = false
    }
    if (mainOk) {
      dirty = false
      retryDelay = RETRY_BASE_MS
    }
  }

  /* ---------- 外部写入热重载（ADR-0010） ----------
   * 监听目录而非文件：原子写用 rename 顶替文件，Windows 上盯被顶替的旧句柄会失明。
   * 四条防线：① 自身防抖/落盘进行中 → 本轮放弃（用户的未落盘编辑优先，撞车规则）；
   * ② 读不出或不是 JSON 对象 → 忽略不隔离（现场原地保留，留给启动恢复链处置）；
   * ③ 内容与内存一致 → 跳过（这同时天然抑制自身落盘触发的监听回环）；
   * ④ 校验通过 → 灌入 cache 并回调，由上层推送渲染层刷新。 */
  async function reloadExternal(onExternal: (data: QinkData) => void): Promise<void> {
    if (saveTimer || writing) return
    const { dataFile } = paths()
    const read = await readOne(dataFile)
    if (read.kind !== 'ok') return
    // 复查撞车规则：读文件的 await 期间用户可能刚编辑（渲染层编辑有 150ms 延迟提交，
    // saveTimer 此刻才挂起）。未落盘编辑优先，放弃本轮外部灌入（ADR-0010 撞车规则的
    // 另一半。2026-12-01 回放证实：无复查时用户编辑会被外部数据顶掉并落盘）
    if (saveTimer || writing) return
    if (JSON.stringify(read.data) === JSON.stringify(cache)) return
    cache = read.data
    onExternal(cache)
  }

  function watchExternal(onExternal: (data: QinkData) => void): void {
    const { dataFile } = paths()
    try {
      mkdirSync(dirname(dataFile), { recursive: true })
      watcher = watch(dirname(dataFile), { persistent: false }, (_event, filename) => {
        if (basename(String(filename ?? '')) !== basename(dataFile)) return
        if (watchTimer) clearTimeout(watchTimer)
        watchTimer = setTimeout(() => {
          watchTimer = null
          void reloadExternal(onExternal)
        }, WATCH_DEBOUNCE_MS)
      })
      watcher.on('error', (err) => {
        reportError('[qink] 数据文件监听失效（热重载停用，重启应用可恢复）:', err)
        stopExternalWatch()
      })
    } catch (err) {
      reportError('[qink] 数据文件监听启动失败（热重载不可用，不影响其他功能）:', err)
    }
  }

  function stopExternalWatch(): void {
    if (watchTimer) {
      clearTimeout(watchTimer)
      watchTimer = null
    }
    watcher?.close()
    watcher = null
  }

  return {
    async load(): Promise<LoadOutcome> {
      const { dataFile, backupFile } = paths()
      const quarantined: string[] = []

      const main = await readOne(dataFile)
      if (main.kind === 'ok') {
        cache = main.data
        return { source: 'main', quarantined }
      }
      if (main.kind === 'corrupt') {
        const kept = await quarantine(dataFile)
        if (kept) quarantined.push(kept)
        reportError('[qink] 主数据文件损坏，已留证为', kept ?? `${dataFile}.corrupt（改名失败，原件原地保留）`)
      }

      const backup = await readOne(backupFile)
      if (backup.kind === 'ok') {
        cache = backup.data
        return { source: 'backup', quarantined }
      }
      if (backup.kind === 'corrupt') {
        const kept = await quarantine(backupFile)
        if (kept) quarantined.push(kept)
        reportError('[qink] 备份文件损坏，已留证为', kept ?? `${backupFile}.corrupt（改名失败，原件原地保留）`)
      }

      // 双坏（或主坏备缺）：从空白开始。上层据 quarantined 弹窗告知用户，坏档已留证可手动抢救。
      cache = defaultData()
      return { source: 'fresh', quarantined }
    },

    get(): QinkData {
      return cache
    },

    /** 渲染层是状态源：每次变更发全量数据过来，主进程负责落盘。 */
    set(next: QinkData): void {
      cache = { ...defaultData(), ...next }
      queueSave()
    },

    queueSave,

    flushPendingSync(): void {
      // 有挂起防抖「或落盘失败待补写（dirty）」都要冲刷：曾只看 saveTimer，
      // 「上次落盘失败」的脏状态在退出时被静默跳过（2026-12-01 修复）
      if (!saveTimer && !dirty) return
      // 异步 persist 还在飞行（rename 退避重试最长 ~1s）时不并发冲刷：两轮写共用同一批
      // .tmp，同步截断会踩坏异步轮正在写的内容。异步轮写的正是退出时刻这份 cache，
      // 让它自行落盘或标脏排补写（代价：若异步轮最终失败，退出时这轮修改不落盘——
      // 窗口极窄且坏文件比丢最后一段修改严重，2026-12-01 评审修复）
      if (writing) return
      if (saveTimer) {
        clearTimeout(saveTimer)
        saveTimer = null
      }
      if (retryTimer) {
        clearTimeout(retryTimer)
        retryTimer = null
      }
      const json = JSON.stringify(cache, null, 2)
      const { dataFile, backupFile } = paths()
      let flushed = true
      for (const file of [dataFile, backupFile]) {
        try {
          mkdirSync(dirname(file), { recursive: true })
          writeFileAtomicSync(file, json)
        } catch (err) {
          flushed = false
          // 传原始 Error 让 onError 的格式化分支（code+message）生效，不预拼接字符串
          reportError('[qink] 退出冲刷失败(' + file + '):', err)
        }
      }
      if (flushed) {
        dirty = false
        retryDelay = RETRY_BASE_MS
      } else {
        // Windows 关机不触发 before-quit（日志 35 次启动 32 次无 quit），日常退出兜底
        // 本就不可靠；应用若仍在跑，让补写定时器接手，不丢脏状态
        scheduleRetrySave()
      }
    },

    watchExternal,

    stopExternalWatch
  }
}
