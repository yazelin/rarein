import { DEFAULT_KEYS, type KeyMap } from './input/keymap'

const STORAGE_KEY = 'rarein.settings.v1'

type Offset = { judge: number; visual: number }
export type Settings = {
  theme: 'dark' | 'light'
  keys: KeyMap
  offset: { keyboard: Offset; touch: Offset }
}

function validKeys(keys: unknown): keys is KeyMap {
  return Array.isArray(keys) && keys.length === 9
    && keys.every(code => typeof code === 'string' && code.length > 0)
    && new Set(keys).size === 9
}

function milliseconds(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.max(-200, Math.min(200, value))
    : 0
}

function readOffset(offset?: Partial<Offset>): Offset {
  return { judge: milliseconds(offset?.judge), visual: milliseconds(offset?.visual) }
}

export function loadSettings(storage: Storage | null, prefersDark: boolean): Settings {
  let saved: Partial<Settings> = {}
  try {
    const raw = storage?.getItem(STORAGE_KEY)
    if (raw) saved = JSON.parse(raw) ?? {}
  } catch {
    // 儲存空間受限或資料損壞時沿用預設值。
  }

  const { theme, keys, offset } = saved
  return {
    theme: theme === 'dark' || theme === 'light' ? theme : (prefersDark ? 'dark' : 'light'),
    keys: validKeys(keys) ? keys : [...DEFAULT_KEYS],
    offset: {
      keyboard: readOffset(offset?.keyboard),
      touch: readOffset(offset?.touch),
    },
  }
}

export function saveSettings(storage: Storage | null, s: Settings): void {
  try {
    storage?.setItem(STORAGE_KEY, JSON.stringify(s))
  } catch {
    // 無法儲存時仍可沿用本次遊戲的設定。
  }
}
