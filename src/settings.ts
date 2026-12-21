import { DEFAULT_KEYS, type KeyMap } from './input/keymap'

const STORAGE_KEY = 'rarein.settings.v1'

type Offset = { judge: number; visual: number }
export type Settings = {
  theme: 'dark' | 'light'
  keys: KeyMap
  offset: { keyboard: Offset; touch: Offset }
  /** 打擊音效音量，0 到 1。 */
  hitVolume: number
  /** 開場與結算演出；關閉時選難度後直接開始。 */
  cinematic: boolean
}

export const DEFAULT_HIT_VOLUME = 0.7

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

  const { theme, keys, offset, hitVolume, cinematic } = saved
  return {
    theme: theme === 'dark' || theme === 'light' ? theme : (prefersDark ? 'dark' : 'light'),
    keys: validKeys(keys) ? keys : [...DEFAULT_KEYS],
    offset: {
      keyboard: readOffset(offset?.keyboard),
      touch: readOffset(offset?.touch),
    },
    hitVolume: typeof hitVolume === 'number' && Number.isFinite(hitVolume) ? Math.max(0, Math.min(1, hitVolume)) : DEFAULT_HIT_VOLUME,
    cinematic: typeof cinematic === 'boolean' ? cinematic : true,
  }
}

const STAMP_KEY = STORAGE_KEY + '.at'
type SavedListener = (settings: Settings, at: number) => void
const listeners = new Set<SavedListener>()
/** 每次存設定之後通知（Larch 進度同步用）；回傳取消函式。 */
export function onSettingsSaved(fn: SavedListener) { listeners.add(fn); return () => { listeners.delete(fn) } }

/** 設定最後一次儲存的時間（毫秒時間戳）；沒存過或讀不到時為 0。 */
export function settingsStamp(storage: Pick<Storage, 'getItem'> | null): number {
  try {
    const n = Number(storage?.getItem(STAMP_KEY))
    return Number.isFinite(n) && n > 0 ? n : 0
  } catch { return 0 }
}

/** 本機存著的設定原樣（沒存過或壞掉時為 null），給進度同步用。 */
export function storedSettings(storage: Pick<Storage, 'getItem'> | null): unknown {
  try {
    const raw = storage?.getItem(STORAGE_KEY)
    const value = raw ? JSON.parse(raw) : null
    return typeof value === 'object' && value !== null && !Array.isArray(value) ? value : null
  } catch { return null }
}

/** 採用另一份設定（Larch 進度）：驗證後寫入本機並記下它的修改時間。 */
export function adoptSettings(storage: Storage | null, value: unknown, at: number): boolean {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false
  const text = JSON.stringify(value)
  const carrier = { getItem: () => text } as unknown as Storage
  const next = loadSettings(carrier, typeof matchMedia === 'function' && matchMedia('(prefers-color-scheme: dark)').matches)
  try {
    storage?.setItem(STORAGE_KEY, JSON.stringify(next))
    storage?.setItem(STAMP_KEY, String(at))
    return !!storage
  } catch { return false }
}

export function saveSettings(storage: Storage | null, s: Settings): void {
  const at = Date.now()
  try {
    storage?.setItem(STORAGE_KEY, JSON.stringify(s))
    storage?.setItem(STAMP_KEY, String(at))
  } catch {
    // 無法儲存時仍可沿用本次遊戲的設定。
  }
  listeners.forEach(fn => { try { fn(s, at) } catch { /* 同步失敗不影響設定 */ } })
}
