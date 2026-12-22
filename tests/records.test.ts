import { afterEach, expect, it } from 'vitest'
import { getBest, listHistory, setRecordSource } from '../src/records'

afterEach(() => setRecordSource(null))

it('沒有資料來源時回傳空值', () => {
  expect(getBest('heichao', 'hard')).toBeNull()
  expect(listHistory()).toEqual([])
})

it('可以注入資料來源', () => {
  const best = { accuracy: 0.9, rank: 'jia' as const, maxCombo: 10, clear: null, plays: 2, at: 1 }
  setRecordSource({
    best: (id, level) => (id === 'heichao' && level === 'hard' ? best : null),
    history: () => [],
  })
  expect(getBest('heichao', 'hard')).toEqual(best)
  expect(getBest('heichao', 'normal')).toBeNull()
})

import { createBook, ink } from '../src/records'
it('儲存、遷移、最近五十次與換機', () => {
  let raw: string | null = null
  const storage = {
    getItem: () => raw,
    setItem: (_: string, s: string) => {
      raw = s
    },
  }
  const b = createBook(storage)
  b.save('x', 'hard', 1.01, 10, 'allPerfect', 5)
  for (let i = 0; i < 50; i++) b.save('x', 'hard', 0.7, 4, null, 5)
  expect(b.history()).toHaveLength(50)
  expect(createBook(storage).best('x', 'hard')).toMatchObject({
    plays: 51,
    accuracy: 1.01,
    maxCombo: 10,
    clear: 'allPerfect',
  })
  const copy = createBook(storage)
  copy.restore(b.export())
  expect(copy.export()).toBe(b.export())
  copy.restore(JSON.stringify({ version: 1, history: b.history() }))
  expect(copy.best('x', 'hard')?.plays).toBe(50)
  expect(() => copy.restore('{}')).toThrow()
  expect(ink(9, 1.01)).toBe(909)
})
it('儲存被擋', () => {
  const b = createBook({
    getItem() {
      throw Error()
    },
    setItem() {
      throw Error()
    },
  })
  b.save('x', 'normal', 0, 0, null, 3)
  expect(b.temporary).toBe(true)
  expect(b.history()).toHaveLength(1)
})

it('只擋寫入時仍保留本次成績，匯入壞資料不影響紀錄', () => {
  const b = createBook({
    getItem: () => null,
    setItem() {
      throw Error()
    },
  })
  b.save('x', 'hard', 0.94, 6, null, 10)
  b.save('x', 'hard', 0.9, 8, 'fullCombo', 10)
  expect(b.temporary).toBe(true)
  expect(b.best('x', 'hard')).toMatchObject({ accuracy: 0.94, clear: 'fullCombo', plays: 2, maxCombo: 8 })
  expect(() => b.restore('{"version":2}')).toThrow()
  expect(b.seconds).toBe(20)
  b.restore(JSON.stringify({ ...JSON.parse(b.export()), playerId: 'lp_sample' }))
  expect(JSON.parse(b.export()).playerId).toBe('lp_sample')
})

const sample = {
  songId: 'x',
  level: 'hard',
  accuracy: 0.94,
  rank: 'jia',
  plays: 1,
  at: 1,
  maxCombo: 1,
  clear: null,
}
const valid = { version: 2, bests: [sample], history: [sample], seconds: 1 }

it('拒絕超長、超量與不合法的欄位，保留原紀錄', () => {
  const b = createBook()
  b.restore(JSON.stringify(valid))
  const before = b.export()
  expect(() => b.restore(' '.repeat(262144) + before)).toThrow(/長/)
  for (const data of [
    null,
    { ...valid, bests: Array(2001).fill(null) },
    { ...valid, history: Array(51).fill(sample) },
    { ...valid, playerId: ['lp_x'] },
    { ...valid, seconds: -1 },
    { ...valid, history: [null] },
    ...[
      { songId: 'a_b' },
      { songId: 'x'.repeat(65) },
      { level: 'expert' },
      { plays: 1.2 },
      { accuracy: 1.02 },
      { maxCombo: '1' },
      { clear: ['fullCombo'] },
    ].map((fields) => ({ ...valid, bests: [{ ...sample, ...fields }] })),
  ]) {
    expect(() => b.restore(JSON.stringify(data))).toThrow(/紀錄/)
  }
  expect(b.export()).toBe(before)
})

it('只留下白名單欄位', () => {
  const b = createBook()
  b.restore(JSON.stringify(valid).replaceAll('{', '{"__proto__":{},"constructor":1,"extra":true,'))
  expect(JSON.parse(b.export())).toEqual(valid)
})

it.each(['', '{', '{"version":3}'])('備份並保護本機原文 %s，重設才解除', (raw) => {
  const key = 'rarein.records'
  const map = new Map([[key, raw]])
  const b = createBook({ getItem: (k) => map.get(k) ?? null, setItem: (k, v) => map.set(k, v) })
  b.save('x', 'normal', 0, 0, null, 1)
  expect(map.get(key)).toBe(raw)
  expect([...map].find(([k]) => k.startsWith(key + '.backup.'))?.[1]).toBe(raw)
  expect(() => b.restore(JSON.stringify(valid))).toThrow(/重設/)
  b.reset()
  expect(JSON.parse(map.get(key)!).history).toEqual([])
  b.save('x', 'normal', 0, 0, null, 1)
  expect(JSON.parse(map.get(key)!).history).toHaveLength(1)
})

it('備份與重設寫入失敗時繼續保護原文', () => {
  const b = createBook({ getItem: k => k === 'rarein.records' ? '{' : null, setItem() { throw Error() } })
  expect(b.warning).toContain('備份失敗')
  expect(() => b.reset()).toThrow(/無法重設/)
  expect(() => b.restore(JSON.stringify(valid))).toThrow(/重設/)
})

it('另一分頁更新後才結算也保留兩筆', () => {
  let raw: string | null = null
  const storage = { getItem: () => raw, setItem: (_: string, s: string) => { raw = s } }
  const a = createBook(storage)
  const b = createBook(storage)
  a.save('x', 'normal', 0, 0, null, 1)
  b.save('x', 'normal', 0, 0, null, 1)
  expect(createBook(storage).best('x', 'normal')?.plays).toBe(2)
})

import { RANKS } from '../src/ui/stats'

it('門檻變動後重算最佳與歷史品第', () => {
  const rank = RANKS.find(r => r.id === 'jia')!
  const min = rank.min
  try {
    rank.min = 95
    const b = createBook({ getItem: () => JSON.stringify(valid), setItem() {} })
    expect(b.best('x', 'hard')).toEqual({ ...sample, rank: 'pass' })
    expect(b.history()).toEqual([{ ...sample, rank: 'pass' }])
  } finally {
    rank.min = min
  }
})

it('連開五次只寫一份備份', () => {
  const map = new Map([['rarein.records', '{']])
  let writes = 0
  for (let i = 0; i < 5; i++) createBook({
    getItem: k => map.get(k) ?? null,
    setItem(k, v) { writes++; map.set(k, v) },
  })
  expect(writes).toBe(1)
  expect(map.size).toBe(2)
})

it('簡單譜的紀錄可以存、匯出再匯入，和普通、困難分開算', () => {
  const data = new Map<string, string>()
  const storage = { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => { data.set(k, v) } }
  const b = createBook(storage)
  b.save('x', 'easy', 1.01, 30, 'allPerfect', 60)
  b.save('x', 'normal', 0.5, 3, null, 60)
  const copy = createBook({ getItem: () => null, setItem() {} })
  copy.restore(b.export())
  expect(copy.best('x', 'easy')).toMatchObject({ accuracy: 1.01, clear: 'allPerfect', plays: 1 })
  expect(copy.best('x', 'normal')).toMatchObject({ accuracy: 0.5, plays: 1 })
  expect(copy.history().map(h => h.level)).toEqual(['normal', 'easy'])
})

it('演奏前讀的先前最佳，破紀錄存檔後不會跟著變（結算才算得出進步多少）', () => {
  let raw: string | null = null
  const b = createBook({ getItem: () => raw, setItem: (_: string, s: string) => { raw = s } })
  b.save('mana', 'normal', 0.7, 10, null, 60)
  const before = b.best('mana', 'normal')!
  b.save('mana', 'normal', 0.7865, 12, null, 60)
  expect(before.accuracy).toBe(0.7)
  expect(b.best('mana', 'normal')!.accuracy).toBe(0.7865)
})
