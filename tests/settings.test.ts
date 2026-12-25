import { expect, it } from 'vitest'
import { DEFAULT_KEYS, NUMPAD_KEYS } from '../src/input/keymap'
import { approachSeconds, DEFAULT_HIT_VOLUME, DEFAULT_NOTE_SPEED, lessonApproach, loadSettings, motionScale, noteScale, saveSettings, volumeLabel, type Settings } from '../src/settings'

const key = 'rarein.settings.v1'
function fakeStorage(raw: string | null = null): Storage {
  const data = new Map<string, string>()
  if (raw !== null) data.set(key, raw)
  return {
    get length() { return data.size },
    key: i => [...data.keys()][i] ?? null,
    clear: () => data.clear(),
    removeItem: k => { data.delete(k) },
    getItem: k => data.get(k) ?? null,
    setItem: (k, v) => { data.set(k, v) },
  }
}

const defaults: Settings = {
  theme: 'dark',
  keys: DEFAULT_KEYS,
  offset: { keyboard: { judge: 0, visual: 0 }, touch: { judge: 0, visual: 0 } },
  hitVolume: 0.35,
  cinematic: true,
  motion: 'strong',
  missSound: false,
  noteSize: 'standard',
  noteSpeed: 6,
  noteStyle: 'ink',
  noteNear: true,
  keyHints: false,
  backgroundFade: 0,
  judgeText: 'all',
  lyrics: true,
}

it('未儲存時依系統配色，預設鍵位各自獨立', () => {
  const first = loadSettings(fakeStorage(), true)
  expect(first).toEqual(defaults)
  expect(first.keys).not.toBe(DEFAULT_KEYS)
  expect(loadSettings(fakeStorage(), false)).toEqual({ ...defaults, theme: 'light' })
})

it('無法讀取或資料損壞時回傳預設值', () => {
  const blocked = fakeStorage()
  blocked.getItem = () => { throw new Error('blocked') }
  for (const storage of [null, blocked, fakeStorage('{'), fakeStorage('null')]) {
    expect(loadSettings(storage, true)).toEqual(defaults)
  }
})

it('舊設定逐欄補值，無效主題依系統配色', () => {
  const old = { theme: 'auto', offset: { touch: { judge: 17 } } }
  expect(loadSettings(fakeStorage(JSON.stringify(old)), false)).toEqual({
    ...defaults, theme: 'light',
    offset: { ...defaults.offset, touch: { judge: 17, visual: 0 } },
  })
})

it('不合法的鍵位整組換回預設', () => {
  const eight = NUMPAD_KEYS.slice(0, 8)
  for (const keys of ['123456789', eight, [...NUMPAD_KEYS, 'KeyB'],
    [...eight, eight[0]], [...eight, ''], [...eight, 5]]) {
    expect(loadSettings(fakeStorage(JSON.stringify({ keys })), true).keys).toEqual(DEFAULT_KEYS)
  }
})

it('偏移限制在正負兩百毫秒，非數字與無限值歸零', () => {
  const storage = fakeStorage('{"offset":{"keyboard":{"judge":201,"visual":-300},"touch":{"judge":"5","visual":1e999}}}')
  expect(loadSettings(storage, true).offset).toEqual({
    keyboard: { judge: 200, visual: -200 }, touch: { judge: 0, visual: 0 },
  })
})

it('用指定鍵名儲存並還原兩種輸入的偏移', () => {
  const storage = fakeStorage()
  const settings = {
    ...defaults, keys: NUMPAD_KEYS,
    offset: { keyboard: { judge: 1, visual: -2 }, touch: { judge: 3, visual: 4 } },
  }
  saveSettings(storage, settings)
  expect(JSON.parse(storage.getItem(key)!)).toEqual(settings)
  expect(loadSettings(storage, false)).toEqual(settings)
})

it('無法寫入時不拋錯', () => {
  const blocked = fakeStorage()
  blocked.setItem = () => { throw new Error('blocked') }
  expect(() => saveSettings(blocked, defaults)).not.toThrow()
  expect(() => saveSettings(null, defaults)).not.toThrow()
})

it('打擊音量夾在 0 到 1，壞值用預設；演出開關只收布林', () => {
  const read = (saved: object) => loadSettings(fakeStorage(JSON.stringify(saved)), true)
  expect(read({ hitVolume: 0 }).hitVolume).toBe(0)
  expect(read({ hitVolume: 3 }).hitVolume).toBe(1)
  expect(read({ hitVolume: -1 }).hitVolume).toBe(0)
  expect(read({ hitVolume: 'loud' }).hitVolume).toBe(0.35)
  expect(read({ cinematic: false }).cinematic).toBe(false)
  expect(read({ cinematic: 'no' }).cinematic).toBe(true)
})

it('打擊音量預設 0.35；已存的舊值（0.7）照舊保留', () => {
  expect(DEFAULT_HIT_VOLUME).toBe(0.35)
  expect(loadSettings(fakeStorage(), true).hitVolume).toBe(0.35)
  expect(loadSettings(fakeStorage('{"hitVolume":0.7}'), true).hitVolume).toBe(0.7)
})

it('音量 0 顯示「關」，其餘顯示百分比', () => {
  expect(volumeLabel(0)).toBe('關')
  expect(volumeLabel(0.35)).toBe('35％')
  expect(volumeLabel(1)).toBe('100％')
  expect(volumeLabel(0.004)).toBe('關')
})

it('畫面律動三段：強、弱、關；壞值用預設；系統要求減少動態時預設改弱', () => {
  const read = (saved: object, reduced = false) => loadSettings(fakeStorage(JSON.stringify(saved)), true, reduced)
  expect(read({}).motion).toBe('strong')
  expect(read({}, true).motion).toBe('weak')
  expect(loadSettings(null, true, true).motion).toBe('weak')
  expect(read({ motion: 'off' }, true).motion).toBe('off')
  expect(read({ motion: 'strong' }, true).motion).toBe('strong')
  expect(read({ motion: 'weak' }).motion).toBe('weak')
  expect(read({ motion: 'wild' }).motion).toBe('strong')
  expect(motionScale('strong')).toBe(1)
  expect(motionScale('weak')).toBe(0.5)
  expect(motionScale('off')).toBe(0)
})

it('顯示與聲音：舊設定沒有這些欄位時用預設值', () => {
  const old = { theme: 'light', hitVolume: 0.5, cinematic: false, motion: 'weak' }
  const loaded = loadSettings(fakeStorage(JSON.stringify(old)), true)
  expect(loaded).toEqual({ ...defaults, ...old })
  expect(loaded).toMatchObject({ missSound: false, noteSize: 'standard', noteSpeed: 6, noteStyle: 'ink',
    keyHints: false, backgroundFade: 0, judgeText: 'all', lyrics: true })
})

it('顯示與聲音：存過的值原樣保留，壞值回預設、數值夾在範圍內', () => {
  const read = (saved: object) => loadSettings(fakeStorage(JSON.stringify(saved)), true)
  const custom = { missSound: true, noteSize: 'xlarge', noteSpeed: 9, noteStyle: 'red', keyHints: true,
    backgroundFade: 0.4, judgeText: 'miss', lyrics: false } as const
  expect(read({ highContrast: true }).noteStyle).toBe('outline')
  expect(read({ highContrast: true, noteStyle: 'bad' }).noteStyle).toBe('ink')
  expect(read(custom)).toMatchObject(custom)
  expect(read({ missSound: 'yes', highContrast: 1, keyHints: null, lyrics: 'off' })).toMatchObject({
    missSound: false, noteStyle: 'ink', keyHints: false, lyrics: true })
  expect(read({ noteSize: 'huge' }).noteSize).toBe('standard')
  expect(read({ judgeText: 'none' }).judgeText).toBe('all')
  expect(read({ noteSpeed: 0 }).noteSpeed).toBe(1)
  expect(read({ noteSpeed: 99 }).noteSpeed).toBe(10)
  expect(read({ noteSpeed: 3.4 }).noteSpeed).toBe(3)
  expect(read({ noteSpeed: '7' }).noteSpeed).toBe(6)
  expect(read({ noteSpeed: 1e999 }).noteSpeed).toBe(6)
  expect(read({ backgroundFade: -1 }).backgroundFade).toBe(0)
  expect(read({ backgroundFade: 2 }).backgroundFade).toBe(1)
  expect(read({ backgroundFade: 'x' }).backgroundFade).toBe(0)
})

it('音符速度：1 段 1.4 秒到 10 段 0.5 秒線性，預設那段是原本的 0.9 秒', () => {
  expect(DEFAULT_NOTE_SPEED).toBe(6)
  expect(Array.from({ length: 10 }, (_, i) => approachSeconds(i + 1))).toEqual([1.4, 1.3, 1.2, 1.1, 1, 0.9, 0.8, 0.7, 0.6, 0.5])
  expect(approachSeconds(0)).toBe(1.4)
  expect(approachSeconds(42)).toBe(0.5)
  expect(approachSeconds(NaN)).toBe(0.9)
  // 教學以自己的慢速為準，照同樣比例加快或放慢。
  expect(lessonApproach(1.4, 6)).toBe(1.4)
  expect(lessonApproach(1.4, 10)).toBeCloseTo(0.78, 2)
  expect(lessonApproach(1.4, 1)).toBeCloseTo(2.18, 2)
})

it('音符大小：標準 1、大 1.25、特大 1.5 倍', () => {
  expect(noteScale('standard')).toBe(1)
  expect(noteScale('large')).toBe(1.25)
  expect(noteScale('xlarge')).toBe(1.5)
})
