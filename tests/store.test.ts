import { describe, expect, it, beforeEach, afterEach } from 'vitest'
import { access, constants, mkdir, mkdtemp, open, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { createStore, defaultData, type Store } from '../src/main/store-io'

// 用真实文件系统 + 临时目录直测耐久策略（原子写 / 坏档留证 / 防抖 / 退出冲刷）。
// 这一层此前零测试，是 2026-10-09 审查（docs/review/06）确认的数据安全最后防线。

let dir = ''
let dataFile = ''
let backupFile = ''
let store: Store

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'qink-store-'))
  // 主文件与备份放不同子目录：顺带验证 mkdir recursive 建路径的能力
  dataFile = join(dir, 'docs', 'Qink', 'data.json')
  backupFile = join(dir, 'app', 'data-backup.json')
  store = createStore(() => ({ dataFile, backupFile }))
})

afterEach(async () => {
  await rm(dir, { recursive: true, force: true })
})

async function exists(file: string): Promise<boolean> {
  try {
    await access(file, constants.F_OK)
    return true
  } catch {
    return false
  }
}

/** 真实定时器轮询等待（防抖 300ms 是真实延时，不用假定时器掺和真实 fs） */
async function until(cond: () => Promise<boolean>, ms = 3000): Promise<void> {
  const start = Date.now()
  while (Date.now() - start < ms) {
    if (await cond()) return
    await new Promise((r) => setTimeout(r, 25))
  }
  throw new Error('等待条件超时')
}

async function filesWithSuffix(suffix: string): Promise<string[]> {
  const found: string[] = []
  for (const sub of ['docs/Qink', 'app']) {
    try {
      found.push(...(await readdir(join(dir, sub))).filter((f) => f.endsWith(suffix)))
    } catch {
      // 目录还不存在 = 没有残留
    }
  }
  return found
}

describe('加载与恢复链', () => {
  it('首次运行：两文件都不存在 → 全新开始，无坏档', async () => {
    const out = await store.load()
    expect(out.source).toBe('fresh')
    expect(out.quarantined).toEqual([])
    expect(store.get()).toEqual(defaultData())
  })

  it('主文件坏、备份好 → 从备份恢复，坏档留证为 .corrupt 且内容原样', async () => {
    const garbage = '{"tasks": [打到一半被拔电'
    await mkdir(dirname(dataFile), { recursive: true })
    await writeFile(dataFile, garbage, 'utf-8')
    const saved = defaultData()
    saved.tasks.push({ id: 'b1', text: '从备份活下来', createdAt: '2026-10-09T01:00:00.000Z' })
    await mkdir(dirname(backupFile), { recursive: true })
    await writeFile(backupFile, JSON.stringify(saved), 'utf-8')

    const out = await store.load()
    expect(out.source).toBe('backup')
    expect(store.get().tasks.map((t) => t.id)).toEqual(['b1'])
    // 现场保住了：坏内容原样躺在 .corrupt 里，原位已让给下次重建
    expect(await readFile(`${dataFile}.corrupt`, 'utf-8')).toBe(garbage)
    expect(await exists(dataFile)).toBe(false)
  })

  it('恢复后 queueSave 重建主文件，内容与备份一致', async () => {
    const saved = defaultData()
    saved.settings.noteX = 320
    await mkdir(dirname(backupFile), { recursive: true })
    await writeFile(backupFile, JSON.stringify(saved), 'utf-8')
    await store.load()

    store.queueSave()
    await until(() => exists(dataFile))
    expect(JSON.parse(await readFile(dataFile, 'utf-8')).settings.noteX).toBe(320)
  })

  it('主文件缺失、备份好（M4 真实事故：文档目录被外部删除）→ 从备份恢复，无坏档', async () => {
    const saved = defaultData()
    saved.archive.push({ id: 'a1', text: '旧账', createdAt: '2026-09-01T00:00:00.000Z', completedAt: '2026-09-02T00:00:00.000Z' })
    await mkdir(dirname(backupFile), { recursive: true })
    await writeFile(backupFile, JSON.stringify(saved), 'utf-8')

    const out = await store.load()
    expect(out.source).toBe('backup')
    expect(out.quarantined).toEqual([])
    expect(store.get().archive.map((a) => a.id)).toEqual(['a1'])
  })

  it('双坏 → 从空白开始，两个坏档都留证（不再静默销毁现场）', async () => {
    const bad1 = 'not json at all'
    const bad2 = '{"half": '
    await mkdir(dirname(dataFile), { recursive: true })
    await writeFile(dataFile, bad1, 'utf-8')
    await mkdir(dirname(backupFile), { recursive: true })
    await writeFile(backupFile, bad2, 'utf-8')

    const out = await store.load()
    expect(out.source).toBe('fresh')
    expect(out.quarantined).toEqual([`${dataFile}.corrupt`, `${backupFile}.corrupt`])
    expect(await readFile(`${dataFile}.corrupt`, 'utf-8')).toBe(bad1)
    expect(await readFile(`${backupFile}.corrupt`, 'utf-8')).toBe(bad2)
    expect(store.get()).toEqual(defaultData())
  })

  it('合法 JSON 但不是对象（数组）→ 视为损坏留证', async () => {
    await mkdir(dirname(dataFile), { recursive: true })
    await writeFile(dataFile, '[1,2,3]', 'utf-8')

    const out = await store.load()
    expect(out.source).toBe('fresh')
    expect(out.quarantined).toEqual([`${dataFile}.corrupt`])
  })

  it('主文件带 UTF-8 BOM → 正常读取，不判坏档', async () => {
    await mkdir(dirname(dataFile), { recursive: true })
    const v1 = defaultData()
    v1.settings.noteY = 7
    // PowerShell 5.1「Set-Content -Encoding UTF8」/记事本「UTF-8 with BOM」的产物形态
    await writeFile(dataFile, '\uFEFF' + JSON.stringify(v1, null, 2), 'utf-8')
    const out = await store.load()
    expect(out.source).toBe('main')
    expect(out.quarantined).toEqual([])
    expect(store.get().settings.noteY).toBe(7)
  })
})

describe('保存', () => {
  it('防抖窗口内不落盘，多次 set 合并为最后一次', async () => {
    await store.load()
    const a = defaultData()
    a.tasks.push({ id: 'a', text: '第一次输入', createdAt: '2026-10-09T01:00:00.000Z' })
    store.set(a)
    await new Promise((r) => setTimeout(r, 100))
    expect(await exists(dataFile)).toBe(false)

    const b = defaultData()
    b.tasks.push({ id: 'b', text: '改了又改', createdAt: '2026-10-09T01:00:01.000Z' })
    store.set(b)
    await until(() => exists(dataFile))
    expect(JSON.parse(await readFile(dataFile, 'utf-8')).tasks[0].id).toBe('b')
  })

  it('主文件与备份双写内容一致，且不留 .tmp 残留；再次保存时 rename 顶替旧文件', async () => {
    await store.load()
    const v1 = defaultData()
    v1.settings.noteY = 100
    store.set(v1)
    await until(async () => (await exists(dataFile)) && (await exists(backupFile)))
    expect(await readFile(backupFile, 'utf-8')).toBe(await readFile(dataFile, 'utf-8'))

    const v2 = defaultData()
    v2.settings.noteY = 200
    store.set(v2)
    // 等备份落定再核主文件：persist 先写主文件后写备份，只等主文件变化时备份可能还没写
    // （窗口最宽 ~31ms；曾以 24%~53% 概率偶发挂红——等 A 断言 B 的竞态，2026-12-01 修复）
    await until(async () => (await readFile(backupFile, 'utf-8')) === JSON.stringify(v2, null, 2))
    expect(JSON.parse(await readFile(dataFile, 'utf-8')).settings.noteY).toBe(200)
    expect(await readFile(backupFile, 'utf-8')).toBe(JSON.stringify(v2, null, 2))
    expect(await filesWithSuffix('.tmp')).toEqual([])
  })

  it('保存时主文件被外部句柄占用 → 退避重试，句柄释放后主备一致', { timeout: 20_000 }, async () => {
    await store.load()
    const v1 = defaultData()
    v1.settings.noteY = 1
    store.set(v1)
    await until(async () => (await exists(dataFile)) && (await exists(backupFile)))

    const alien = await open(dataFile, 'r') // 模拟杀毒扫描/索引：目标文件被外部句柄打开
    const v2 = defaultData()
    v2.settings.noteY = 2
    store.set(v2)
    // 首次 rename（防抖 ~300ms 后）与第一次重试（~380ms）在占用期失败；450ms 释放后重试成功
    await new Promise((r) => setTimeout(r, 450))
    await alien.close()
    // 等两份都落定为 v2 再断言：persist 先写主文件后写备份，只等主文件就断言备份是同款竞态
    const v2Json = JSON.stringify(v2, null, 2)
    await until(
      async () =>
        (await readFile(dataFile, 'utf-8')) === v2Json && (await readFile(backupFile, 'utf-8')) === v2Json
    )
    expect(await filesWithSuffix('.tmp')).toEqual([])
  })

  it('主文件持续被占用 → 重试耗尽标脏留痕，补写定时器在释放后接手落盘', { timeout: 30_000 }, async () => {
    const errors: string[] = []
    const store2 = createStore(() => ({ dataFile, backupFile }), { onError: (m) => errors.push(m) })
    await store2.load()
    const v1 = defaultData()
    v1.settings.noteY = 1
    store2.set(v1)
    await until(async () => (await exists(dataFile)) && (await exists(backupFile)))

    const alien = await open(dataFile, 'r')
    const v2 = defaultData()
    v2.settings.noteY = 2
    store2.set(v2)
    // 等「失败已留痕」而不是等固定时长：慢机器上防抖/重试会漂移，重试未耗尽时 errors 还是空的
    await until(() => Promise.resolve(errors.some((m) => m.includes('主文件落盘失败'))), 5000)
    expect(JSON.parse(await readFile(dataFile, 'utf-8')).settings.noteY).toBe(1) // alien 仍开着，写不进去

    await alien.close()
    // 补写定时器接手（退避封顶 8s，负载下给足余量）；同样等两份都落定再断言
    const v2Json = JSON.stringify(v2, null, 2)
    await until(
      async () =>
        (await readFile(dataFile, 'utf-8')) === v2Json && (await readFile(backupFile, 'utf-8')) === v2Json,
      10000
    )
  })

  it('落盘失败标脏后（无挂起防抖）退出冲刷仍会补写', { timeout: 20_000 }, async () => {
    const store2 = createStore(() => ({ dataFile, backupFile }))
    await store2.load()
    const v1 = defaultData()
    v1.settings.noteY = 1
    store2.set(v1)
    await until(async () => (await exists(dataFile)) && (await exists(backupFile)))
    const alien = await open(dataFile, 'r')
    const v2 = defaultData()
    v2.settings.noteY = 2
    store2.set(v2)
    // 等 persist 走完（失败已抛出）再同步冲刷：重试还在飞行中时 flush 会与异步写并发碰 .tmp。
    // 备份无占用，备份落定为 v2 即代表那一轮 persist 的 main 重试循环已耗尽
    const v2Json = JSON.stringify(v2, null, 2)
    await until(async () => (await readFile(backupFile, 'utf-8')) === v2Json, 5000)
    expect(JSON.parse(await readFile(dataFile, 'utf-8')).settings.noteY).toBe(1)
    await alien.close()
    store2.flushPendingSync() // 旧条件 if (!saveTimer) return 会跳过；现在必须补写
    expect(JSON.parse(await readFile(dataFile, 'utf-8')).settings.noteY).toBe(2)
    expect(JSON.parse(await readFile(backupFile, 'utf-8')).settings.noteY).toBe(2)
  })
})

describe('退出冲刷', () => {
  it('挂起的防抖写被同步落盘，定时器清除后不再重复写', async () => {
    await store.load()
    const d = defaultData()
    d.settings.noteX = 555
    store.set(d)

    store.flushPendingSync() // 不等 300ms 防抖，立刻完成
    const snapshot = await readFile(dataFile, 'utf-8')
    expect(JSON.parse(snapshot).settings.noteX).toBe(555)
    expect(await exists(backupFile)).toBe(true)

    const backupSnapshot = await readFile(backupFile, 'utf-8')
    await new Promise((r) => setTimeout(r, 450))
    expect(await readFile(dataFile, 'utf-8')).toBe(snapshot)
    expect(await readFile(backupFile, 'utf-8')).toBe(backupSnapshot)
    expect(await filesWithSuffix('.tmp')).toEqual([])
  })

  it('无挂起写时调用是零动作，不抛错', async () => {
    await store.load()
    expect(() => store.flushPendingSync()).not.toThrow()
    expect(await exists(dataFile)).toBe(false)
  })
})

describe('外部写入热重载（ADR-0010）', () => {
  afterEach(() => {
    store.stopExternalWatch()
  })

  it('外部改主文件 → 校验通过后灌入内存并回调全量数据', async () => {
    await store.load()
    let reloaded: unknown = null
    store.watchExternal((d) => { reloaded = d })
    const external = defaultData()
    external.tasks.push({ id: 'x1', text: '外部写入', createdAt: '2026-10-21T01:00:00.000Z' })
    await writeFile(dataFile, JSON.stringify(external, null, 2), 'utf-8') // watchExternal 已建好目录
    await until(async () => reloaded !== null)
    expect(store.get().tasks.map((t) => t.id)).toEqual(['x1'])
    expect((reloaded as { tasks: unknown[] }).tasks).toHaveLength(1)
  })

  it('自身落盘触发监听 → 内容与内存一致，不回调（回环抑制）', async () => {
    await store.load()
    let calls = 0
    store.watchExternal(() => { calls++ })
    const mine = defaultData()
    mine.settings.noteX = 88
    store.set(mine)
    await until(async () => await exists(dataFile))
    await new Promise((r) => setTimeout(r, 600))
    expect(calls).toBe(0)
    expect(JSON.parse(await readFile(dataFile, 'utf-8')).settings.noteX).toBe(88)
  })

  it('坏 JSON 的外部写入 → 忽略且不隔离（现场原地保留），不回调', async () => {
    await store.load()
    let calls = 0
    store.watchExternal(() => { calls++ })
    const garbage = '外部写到一半'
    await writeFile(dataFile, garbage, 'utf-8')
    await new Promise((r) => setTimeout(r, 600))
    expect(calls).toBe(0)
    expect(await readFile(dataFile, 'utf-8')).toBe(garbage) // 不隔离、不覆盖，留给启动恢复链
    expect(store.get()).toEqual(defaultData())
  })

  it('自身防抖挂起时的外部写入 → 本轮放弃（用户未落盘编辑优先），最终落盘为内存态', async () => {
    await store.load()
    let calls = 0
    store.watchExternal(() => { calls++ })
    const mine = defaultData()
    mine.settings.noteY = 66
    store.set(mine) // 300ms 防抖挂起中
    const external = defaultData()
    external.settings.noteY = 999
    await writeFile(dataFile, JSON.stringify(external, null, 2), 'utf-8') // 外部抢跑落盘
    await until(async () => (await exists(dataFile)) && JSON.parse(await readFile(dataFile, 'utf-8')).settings.noteY === 66)
    await new Promise((r) => setTimeout(r, 600))
    expect(calls).toBe(0) // 外部内容被用户编辑顶掉，从未灌入内存
    expect(store.get().settings.noteY).toBe(66)
  })

  it('备份文件变化不触发（只盯主文件）', async () => {
    await store.load()
    let calls = 0
    store.watchExternal(() => { calls++ })
    await mkdir(dirname(backupFile), { recursive: true })
    const other = defaultData()
    other.settings.noteX = 777
    await writeFile(backupFile, JSON.stringify(other, null, 2), 'utf-8')
    await new Promise((r) => setTimeout(r, 600))
    expect(calls).toBe(0)
  })
})
