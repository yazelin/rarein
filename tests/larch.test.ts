import { describe, expect, it, vi } from 'vitest'
import { createBook, mergeData, parseData, type RecordData } from '../src/records'
import { buildProgress, connectLarch, mergeProgress, larchVolume, setPauseHandler, PROGRESS_SOFT_LIMIT } from '../src/larch'
import { loadSettings, saveSettings, settingsStamp } from '../src/settings'

const entry = (songId: string, level: 'normal' | 'hard', accuracy: number, over: object = {}) =>
  ({ songId, level, accuracy, rank: 'jia' as const, maxCombo: 10, clear: null, plays: 1, at: 100, ...over })
const data = (bests: ReturnType<typeof entry>[], history = bests, seconds = 0, extra: object = {}): RecordData =>
  ({ version: 2, bests, history, seconds, ...extra })

function memory(raw: Record<string, string> = {}) {
  const map = new Map(Object.entries(raw))
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => { map.set(k, v) },
    removeItem: (k: string) => { map.delete(k) },
    get length() { return map.size },
    key: (i: number) => [...map.keys()][i] ?? null,
    clear: () => map.clear(),
    map,
  } as Storage & { map: Map<string, string> }
}

describe('紀錄合併', () => {
  it('每份譜面取較高成績與其細項，遊玩次數與時間取較大者', () => {
    const a = data([entry('x', 'hard', 0.8, { maxCombo: 30, plays: 5, at: 200 }), entry('y', 'normal', 0.5)], [], 50)
    const b = data([entry('x', 'hard', 0.9, { maxCombo: 12, clear: 'fullCombo', rank: 'yi', plays: 2, at: 300 })], [], 80)
    const m = mergeData(a, b)
    expect(m.bests.find(e => e.songId === 'x')).toMatchObject({ accuracy: 0.9, maxCombo: 12, clear: 'fullCombo', rank: 'yi', plays: 5, at: 300 })
    expect(m.bests.map(e => e.songId).sort()).toEqual(['x', 'y'])
    expect(m.seconds).toBe(80)
  })
  it('最近遊玩依時間合併、去重並截到五十筆', () => {
    const mk = (n: number, from: number) => Array.from({ length: n }, (_, i) => entry('x', 'hard', 0.5, { at: from + i }))
    const m = mergeData(data([], mk(40, 1000)), data([], [...mk(20, 1030), ...mk(5, 5000)]))
    expect(m.history).toHaveLength(50)
    expect(m.history[0].at).toBe(5004)
    expect(new Set(m.history.map(h => h.at)).size).toBe(50)
  })
  it('null 與空資料不影響另一邊', () => {
    const a = data([entry('x', 'hard', 0.8)])
    expect(mergeData(a, null)).toEqual(a)
    expect(mergeData(null, a)).toEqual(a)
    expect(mergeData(null, null)).toEqual(data([], [], 0))
  })
  it('玩家代號沿用任一邊', () => {
    expect(mergeData(data([], [], 0), data([], [], 0, { playerId: 'lp_abc' })).playerId).toBe('lp_abc')
  })
  it('舊格式版本一轉成現行格式；壞資料拋錯', () => {
    const v1 = { version: 1, history: [entry('x', 'hard', 0.7)] }
    expect(parseData(v1).bests).toHaveLength(1)
    expect(() => parseData({ version: 9 })).toThrow()
    expect(() => parseData(null)).toThrow()
    expect(() => parseData('x')).toThrow()
  })
  it('book.merge 寫回本機並通知；壞資料忽略', () => {
    const s = memory()
    const book = createBook(s)
    book.save('x', 'hard', 0.6, 5, null, 10)
    const seen = vi.fn()
    book.subscribe(seen)
    expect(book.merge(data([entry('x', 'hard', 0.95, { rank: 'yi' })], [], 99))).toBe(true)
    expect(book.best('x', 'hard')?.accuracy).toBe(0.95)
    expect(createBook(s).best('x', 'hard')?.accuracy).toBe(0.95)
    expect(book.merge({ junk: 1 })).toBe(false)
    expect(book.merge(null)).toBe(false)
    expect(seen).not.toHaveBeenCalled()
    book.save('x', 'hard', 0.6, 5, null, 10)
    expect(seen).toHaveBeenCalledTimes(1)
    book.reset()
    expect(seen).toHaveBeenCalledTimes(2)
    book.restore(JSON.stringify(data([])))
    expect(seen).toHaveBeenCalledTimes(3)
  })
})

describe('進度內容', () => {
  it('帶設定、設定時間與教學旗標；沒存過設定就不帶設定', () => {
    const s = memory()
    const book = createBook(s)
    expect(buildProgress(book, s).settings).toBeUndefined()
    saveSettings(s, loadSettings(s, true))
    const p = buildProgress(book, s)
    expect(p.settings).toBeTruthy()
    expect(p.settingsAt).toBe(settingsStamp(s))
    expect(p.settingsAt).toBeGreaterThan(0)
  })
  it('超過上限時先截短最近遊玩', () => {
    const s = memory()
    const book = createBook(s)
    const history = Array.from({ length: 50 }, (_, i) => entry('x', 'hard', 0.5, { at: i + 1 }))
    book.restore(JSON.stringify(data([entry('x', 'hard', 0.5)], history)))
    const p = buildProgress(book, s, 400)
    expect(JSON.stringify(p).length).toBeLessThanOrEqual(400)
    expect(p.records.history.length).toBeLessThan(50)
    expect(PROGRESS_SOFT_LIMIT).toBe(90000)
  })
  it('設定以較新者為準，較舊的不覆蓋', () => {
    const s = memory({ 'rarein.settings.v1': JSON.stringify({ theme: 'light', hitVolume: 0.1 }), 'rarein.settings.v1.at': '500' })
    const book = createBook(s)
    mergeProgress(book, s, { v: 1, records: data([]), settings: { theme: 'dark', hitVolume: 0.9 }, settingsAt: 100 })
    expect(loadSettings(s, true)).toMatchObject({ theme: 'light', hitVolume: 0.1 })
    mergeProgress(book, s, { v: 1, records: data([]), settings: { theme: 'dark', hitVolume: 0.9, offset: { keyboard: { judge: 12, visual: 0 } } }, settingsAt: 900 })
    expect(loadSettings(s, false)).toMatchObject({ theme: 'dark', hitVolume: 0.9 })
    expect(loadSettings(s, false).offset.keyboard.judge).toBe(12)
    expect(settingsStamp(s)).toBe(900)
  })
  it('遠端壞資料（字串、陣列、缺欄位）都忽略', () => {
    const s = memory()
    const book = createBook(s)
    for (const bad of [null, 'x', 5, [], {}, { v: 1 }, { v: 1, records: 'no', settings: 3 }]) expect(() => mergeProgress(book, s, bad)).not.toThrow()
  })
})

function fakeLarch(initial: unknown = null) {
  let progress = initial
  const handlers = new Map<string, ((e?: unknown) => void)[]>()
  const calls: unknown[] = []
  const api = {
    ready: Promise.resolve({ embedded: true }),
    getProgress: vi.fn(async () => progress),
    setProgress: vi.fn(async (v: unknown) => { calls.push(JSON.parse(JSON.stringify(v))); progress = v }),
    on: (name: string, fn: (e?: unknown) => void) => { handlers.set(name, [...(handlers.get(name) ?? []), fn]) },
    emit: (name: string, e?: unknown) => handlers.get(name)?.forEach(fn => fn(e)),
  }
  return { api, calls, get progress() { return progress } }
}
const flush = () => new Promise(r => setTimeout(r, 0))

describe('connectLarch', () => {
  it('不在 Larch 時回傳 null、什麼都不做', async () => {
    expect(await connectLarch({ win: {} as Window, book: createBook(memory()), storage: memory() })).toBeNull()
  })
  it('ready 逾時就當不在 Larch', async () => {
    const hang = { ready: new Promise(() => {}), getProgress: vi.fn(), setProgress: vi.fn(), on: vi.fn() }
    expect(await connectLarch({ win: { Larch: hang } as unknown as Window, book: createBook(memory()), storage: memory(), timeoutMs: 20 })).toBeNull()
    expect(hang.setProgress).not.toHaveBeenCalled()
  })
  it('開頁合併後寫回本機與進度；之後每次寫入都同步', async () => {
    const s = memory()
    const book = createBook(s)
    book.save('x', 'hard', 0.6, 5, null, 10)
    const f = fakeLarch({ v: 1, records: data([entry('y', 'normal', 0.7)], [], 9) })
    const link = await connectLarch({ win: { Larch: f.api } as unknown as Window, book, storage: s })
    expect(link).not.toBeNull()
    expect(book.best('y', 'normal')).not.toBeNull()
    expect(f.calls).toHaveLength(1)
    book.save('x', 'hard', 0.9, 5, null, 10)
    await flush()
    expect(f.calls).toHaveLength(2)
    expect((f.calls[1] as { records: RecordData }).records.bests.find(e => e.songId === 'x')?.accuracy).toBe(0.9)
    book.reset()
    await flush()
    expect((f.calls[2] as { records: RecordData }).records.bests).toEqual([])
    saveSettings(s, loadSettings(s, true))
    await flush()
    expect((f.calls[3] as { settings?: unknown }).settings).toBeTruthy()
  })
  it('setProgress 失敗不丟錯，下次寫入再試', async () => {
    const s = memory()
    const book = createBook(s)
    const f = fakeLarch(null)
    let fail = true
    f.api.setProgress.mockImplementation(async (v: unknown) => { if (fail) throw new Error('busy'); f.calls.push(v) })
    await connectLarch({ win: { Larch: f.api } as unknown as Window, book, storage: s })
    book.save('x', 'hard', 0.6, 5, null, 10)
    await flush()
    fail = false
    book.save('x', 'hard', 0.7, 5, null, 10)
    await flush()
    expect(f.calls.length).toBeGreaterThanOrEqual(1)
    expect((f.calls.at(-1) as { records: RecordData }).records.bests[0].accuracy).toBeCloseTo(0.7)
  })
  it('getProgress 失敗時不寫，之後讀取成功並合併後才寫，且含遠端最佳', async () => {
    const remote = { v: 1, records: data([entry('y', 'normal', 0.99)], [], 9) }
    const f = fakeLarch(remote)
    let fail = true
    f.api.getProgress.mockImplementation(async () => { if (fail) throw new Error('busy'); return remote })
    const book = createBook(memory())
    expect(await connectLarch({ win: { Larch: f.api } as unknown as Window, book, storage: memory() })).not.toBeNull()
    expect(f.api.setProgress).not.toHaveBeenCalled()
    book.save('x', 'hard', 0.6, 5, null, 10)
    await flush()
    expect(f.api.setProgress).not.toHaveBeenCalled()
    fail = false
    book.save('x', 'hard', 0.7, 5, null, 10)
    await flush()
    const sent = f.calls.at(-1) as { records: RecordData }
    expect(sent.records.bests.find(e => e.songId === 'y')?.accuracy).toBe(0.99)
    expect(sent.records.bests.find(e => e.songId === 'x')?.accuracy).toBeCloseTo(0.7)
  })
  it('getProgress 或 setProgress 永不回應時，連線仍在逾時內完成', async () => {
    const f = fakeLarch(null)
    f.api.getProgress.mockImplementation(() => new Promise(() => {}))
    const t0 = Date.now()
    expect(await connectLarch({ win: { Larch: f.api } as unknown as Window, book: createBook(memory()), storage: memory(), timeoutMs: 30 })).not.toBeNull()
    expect(Date.now() - t0).toBeLessThan(1000)
    expect(f.api.setProgress).not.toHaveBeenCalled()
    const g = fakeLarch(null)
    g.api.setProgress.mockImplementation(() => new Promise(() => {}))
    const t1 = Date.now()
    expect(await connectLarch({ win: { Larch: g.api } as unknown as Window, book: createBook(memory()), storage: memory(), timeoutMs: 30 })).not.toBeNull()
    expect(Date.now() - t1).toBeLessThan(1000)
  })
  it('pause 事件呼叫暫停處理；沒有處理者時不做事', async () => {
    const f = fakeLarch(null)
    await connectLarch({ win: { Larch: f.api } as unknown as Window, book: createBook(memory()), storage: memory() })
    f.api.emit('pause')
    const fn = vi.fn()
    setPauseHandler(fn)
    f.api.emit('pause')
    expect(fn).toHaveBeenCalledTimes(1)
    setPauseHandler(null)
    f.api.emit('pause')
    expect(fn).toHaveBeenCalledTimes(1)
  })
  it('volume 事件更新音量倍率，並限制在 0 到 1', async () => {
    const f = fakeLarch(null)
    expect(larchVolume()).toBe(1)
    await connectLarch({ win: { Larch: f.api } as unknown as Window, book: createBook(memory()), storage: memory() })
    f.api.emit('volume', { sound: 0.25 })
    expect(larchVolume()).toBe(0.25)
    f.api.emit('volume', { sound: 7 })
    expect(larchVolume()).toBe(1)
    f.api.emit('volume', { sound: 'x' })
    expect(larchVolume()).toBe(1)
  })
})
