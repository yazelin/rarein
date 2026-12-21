import { expect, it } from 'vitest'
import { DEFAULT_KEYS, NUMPAD_KEYS } from '../src/input/keymap'
import { DEFAULT_HIT_VOLUME, loadSettings, motionScale, saveSettings, volumeLabel, type Settings } from '../src/settings'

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
