import type { RecordData, createBook } from './records'
import { adoptSettings, onSettingsSaved, settingsStamp, storedSettings, type Settings } from './settings'

/**
 * Larch 網頁遊戲卡的整合：玩家紀錄與設定跟著玩家存檔走（Larch.setProgress），
 * 作者每次上傳新版，localStorage 會換一份，紀錄靠這裡接回來。
 * 不在 Larch 裡時整個模組什麼都不做。
 */
type Book = ReturnType<typeof createBook>
type LarchApi = {
  ready: Promise<unknown>
  getProgress(): Promise<unknown>
  setProgress(value: unknown): Promise<unknown>
  on?(name: string, handler: (event?: unknown) => void): void
}
export type Progress = {
  v: 1
  records: RecordData
  /** 設定原樣與它最後修改的時間；從沒存過設定就沒有。 */
  settings?: unknown
  settingsAt?: number
  tutorial?: boolean
}

/** 每張遊戲卡的進度上限是 100,000 字元，超過這個數字先截短最近遊玩。 */
export const PROGRESS_SOFT_LIMIT = 90000

let volume = 1
const volumeListeners = new Set<(v: number) => void>()
/** Larch 播放器的音量（0 到 1），音樂與擊中音乘上它；不在 Larch 時恆為 1。 */
export const larchVolume = () => volume
export function onLarchVolume(fn: (v: number) => void) { volumeListeners.add(fn); return () => { volumeListeners.delete(fn) } }

let pauseHandler: (() => void) | null = null
/** 演奏中登記暫停處理（與按暫停鍵、Esc 同一條路）；離開演奏時傳 null。 */
export function setPauseHandler(fn: (() => void) | null) { pauseHandler = fn }

const flag = (key: string) => { try { return localStorage.getItem(key) === 'done' } catch { return false } }

export function buildProgress(book: Book, storage: Storage | null, limit = PROGRESS_SOFT_LIMIT, memory?: { settings: Settings; at: number }): Progress {
  const records = book.snapshot()
  const stored = storedSettings(storage)
  const at = settingsStamp(storage)
  const progress: Progress = { v: 1, records }
  if (stored && at > 0) { progress.settings = stored; progress.settingsAt = at }
  else if (memory) { progress.settings = memory.settings; progress.settingsAt = memory.at }
  if (flag('rarein.tutorial')) progress.tutorial = true
  while (JSON.stringify(progress).length > limit && progress.records.history.length) {
    progress.records.history = progress.records.history.slice(0, Math.floor(progress.records.history.length / 2))
  }
  return progress
}

/** 把 Larch 進度併進本機：紀錄合併、設定以較新者為準、教學旗標取聯集。壞資料一律忽略。 */
export function mergeProgress(book: Book, storage: Storage | null, remote: unknown): void {
  if (typeof remote !== 'object' || remote === null || Array.isArray(remote)) return
  const r = remote as Partial<Progress>
  try { book.merge(r.records) } catch { /* 忽略 */ }
  try {
    const remoteAt = typeof r.settingsAt === 'number' && Number.isFinite(r.settingsAt) ? r.settingsAt : 0
    if (r.settings && remoteAt > settingsStamp(storage)) adoptSettings(storage, r.settings, remoteAt)
  } catch { /* 忽略 */ }
  if (r.tutorial === true) { try { if (localStorage.getItem('rarein.tutorial') !== 'done') localStorage.setItem('rarein.tutorial', 'done') } catch { /* 沒有儲存空間 */ } }
}

export type LarchLink = { push(): Promise<void> }

export async function connectLarch(opts: { win?: Window; book: Book; storage: Storage | null; timeoutMs?: number }): Promise<LarchLink | null> {
  const api = (opts.win ?? window as Window & { Larch?: LarchApi }) as Window & { Larch?: LarchApi }
  const larch = api.Larch
  if (!larch || typeof larch.ready?.then !== 'function') return null
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    const ok = await Promise.race([
      larch.ready.then(() => true, () => false),
      new Promise<boolean>(resolve => { timer = setTimeout(() => resolve(false), opts.timeoutMs ?? 3000) }),
    ])
    if (!ok) return null
  } finally { clearTimeout(timer) }

  const { book, storage } = opts
  let memory: { settings: Settings; at: number } | undefined
  let busy = false
  let again = false
  async function push() {
    if (book.warning) return
    if (busy) { again = true; return }
    busy = true
    try {
      do {
        again = false
        try { await larch!.setProgress(buildProgress(book, storage, PROGRESS_SOFT_LIMIT, memory)) } catch { /* not-available、busy：下次寫入再試 */ }
      } while (again)
    } finally { busy = false }
  }
  let remote: unknown = null
  let readable = true
  try { remote = await larch.getProgress() } catch { readable = false }
  if (readable) {
    mergeProgress(book, storage, remote)
    if (!book.warning) await push()
  }
  book.subscribe(() => { void push() })
  onSettingsSaved((settings, at) => { memory = { settings, at }; void push() })
  try { larch.on?.('pause', () => { try { pauseHandler?.() } catch { /* 暫停失敗不影響 Larch */ } }) } catch { /* 無事件介面 */ }
  try {
    larch.on?.('volume', e => {
      const sound = (e as { sound?: unknown } | undefined)?.sound
      if (typeof sound !== 'number' || !Number.isFinite(sound)) return
      volume = Math.max(0, Math.min(1, sound))
      volumeListeners.forEach(fn => fn(volume))
    })
  } catch { /* 無事件介面 */ }
  return { push }
}
