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
  /** 畫面律動：拍點上墨圈與判定點的脈動、連段里程碑甩墨。關掉時判定字與打中墨點照舊。 */
  motion: Motion
  /** 漏打音效：音符沒按就滑過判定點時的低沉失誤音（按了但時機太偏照常出聲）。 */
  missSound: boolean
  /** 音符大小：墨點與判定圈一起放大。 */
  noteSize: NoteSize
  /** 音符速度 1～10 段：飛到角上的時間 1.4 秒到 0.5 秒，線性。 */
  noteSpeed: number
  noteStyle: NoteStyle
  /** 快到拍點時音符轉成金色。 */
  noteNear: boolean
  /** 角上顯示按鍵字母（照目前按鍵配置，觸控時不顯示）。 */
  keyHints: boolean
  /** 背景淡化，0 到 1：背景與畫面律動壓淡，音符與角不變。 */
  backgroundFade: number
  /** 判定字：全部、只顯示失誤、關。 */
  judgeText: JudgeText
  /** 遊戲中的歌詞（墨文字形、中文法文歌詞字）。 */
  lyrics: boolean
}

export type NoteSize = 'standard' | 'large' | 'xlarge'
export const NOTE_STYLES = ['ink', 'outline', 'red'] as const
export type NoteStyle = typeof NOTE_STYLES[number]
export const NOTE_STYLE_NAMES: Record<NoteStyle, string> = { ink: '墨色', outline: '朱紅外框', red: '朱紅音符' }
export const NOTE_SIZES: NoteSize[] = ['standard', 'large', 'xlarge']
export const NOTE_SIZE_NAMES: Record<NoteSize, string> = { standard: '標準', large: '大', xlarge: '特大' }
/** 音符大小倍數：標準 1、大 1.25、特大 1.5。 */
export const noteScale = (size: NoteSize) => size === 'xlarge' ? 1.5 : size === 'large' ? 1.25 : 1

export const NOTE_SPEED_MIN = 1
export const NOTE_SPEED_MAX = 10
/** 預設那一段等於原本固定的 0.9 秒。 */
export const DEFAULT_NOTE_SPEED = 6
/** 音符速度段數換成飛到角上的秒數：1 段 1.4 秒、10 段 0.5 秒，每段 0.1 秒。 */
export function approachSeconds(speed: number) {
  const step = Math.round(Math.max(NOTE_SPEED_MIN, Math.min(NOTE_SPEED_MAX, Number.isFinite(speed) ? speed : DEFAULT_NOTE_SPEED)))
  return Math.round((1.4 - (step - 1) * 0.1) * 100) / 100
}

/** 教學的音符速度：以教學原本的慢速為準，照玩家選的段數與預設段的比例調整。 */
export function lessonApproach(base: number, speed: number) {
  return Math.round(base * approachSeconds(speed) / approachSeconds(DEFAULT_NOTE_SPEED) * 100) / 100
}

export type JudgeText = 'all' | 'miss' | 'off'
export const JUDGE_TEXTS: JudgeText[] = ['all', 'miss', 'off']
export const JUDGE_TEXT_NAMES: Record<JudgeText, string> = { all: '全部', miss: '只顯示失誤', off: '關' }

export type Motion = 'strong' | 'weak' | 'off'
export const MOTIONS: Motion[] = ['strong', 'weak', 'off']
export const MOTION_NAMES: Record<Motion, string> = { strong: '強', weak: '弱', off: '關' }
/** 律動強度倍數：弱約為強的一半，關為零。 */
export const motionScale = (motion: Motion) => motion === 'strong' ? 1 : motion === 'weak' ? 0.5 : 0

export const DEFAULT_HIT_VOLUME = 0.35

/** 音量旁的文字：0 顯示「關」，其餘顯示百分比。 */
export function volumeLabel(volume: number) {
  const percent = Math.round(Math.max(0, Math.min(1, volume)) * 100)
  return percent === 0 ? '關' : percent + '％'
}

/** 系統是否要求減少動態（讀不到時當作沒有）。 */
export function prefersReducedMotion() {
  try { return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches } catch { return false }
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

/** reducedMotion：系統要求減少動態時，畫面律動預設改「弱」（玩家存過的值照舊）。 */
export function loadSettings(storage: Storage | null, prefersDark: boolean, reducedMotion = false): Settings {
  let saved: Partial<Settings> & { highContrast?: unknown } = {}
  try {
    const raw = storage?.getItem(STORAGE_KEY)
    if (raw) saved = JSON.parse(raw) ?? {}
  } catch {
    // 儲存空間受限或資料損壞時沿用預設值。
  }

  const { theme, keys, offset, hitVolume, cinematic, motion, missSound, noteSize, noteSpeed, noteStyle, highContrast, noteNear, keyHints, backgroundFade, judgeText, lyrics } = saved
  const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
  return {
    theme: theme === 'dark' || theme === 'light' ? theme : (prefersDark ? 'dark' : 'light'),
    keys: validKeys(keys) ? keys : [...DEFAULT_KEYS],
    offset: {
      keyboard: readOffset(offset?.keyboard),
      touch: readOffset(offset?.touch),
    },
    hitVolume: typeof hitVolume === 'number' && Number.isFinite(hitVolume) ? Math.max(0, Math.min(1, hitVolume)) : DEFAULT_HIT_VOLUME,
    cinematic: typeof cinematic === 'boolean' ? cinematic : true,
    motion: MOTIONS.includes(motion as Motion) ? motion as Motion : reducedMotion ? 'weak' : 'strong',
    missSound: typeof missSound === 'boolean' ? missSound : false,
    noteSize: NOTE_SIZES.includes(noteSize as NoteSize) ? noteSize as NoteSize : 'standard',
    noteSpeed: finite(noteSpeed) ? Math.round(Math.max(NOTE_SPEED_MIN, Math.min(NOTE_SPEED_MAX, noteSpeed))) : DEFAULT_NOTE_SPEED,
    noteStyle: noteStyle === 'outline' || noteStyle === 'red' ? noteStyle
      : noteStyle === undefined && highContrast === true ? 'outline' : 'ink',
    noteNear: typeof noteNear === 'boolean' ? noteNear : true,
    keyHints: typeof keyHints === 'boolean' ? keyHints : false,
    backgroundFade: finite(backgroundFade) ? Math.max(0, Math.min(1, backgroundFade)) : 0,
    judgeText: JUDGE_TEXTS.includes(judgeText as JudgeText) ? judgeText as JudgeText : 'all',
    lyrics: typeof lyrics === 'boolean' ? lyrics : true,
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
  const next = loadSettings(carrier, typeof matchMedia === 'function' && matchMedia('(prefers-color-scheme: dark)').matches, prefersReducedMotion())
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
