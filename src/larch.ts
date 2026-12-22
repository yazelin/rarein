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
  /** 看過開場故事（看完或略過）。 */
  story?: boolean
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
  const at = settingsStamp(storage) || (stored ? 1 : 0) // 舊版沒有時間戳的設定視為最舊
  const progress: Progress = { v: 1, records }
  if (stored && at > 0) { progress.settings = stored; progress.settingsAt = at }
  else if (memory) { progress.settings = memory.settings; progress.settingsAt = memory.at }
  if (flag('rarein.tutorial')) progress.tutorial = true
  if (flag('rarein.story')) progress.story = true
  while (JSON.stringify(progress).length > limit && progress.records.history.length) {
    progress.records.history = progress.records.history.slice(0, Math.floor(progress.records.history.length / 2))
  }
  return progress
}

/** 把 Larch 進度併進本機：紀錄合併、設定以較新者為準、教學與故事旗標取聯集。壞資料一律忽略。 */
export function mergeProgress(book: Book, storage: Storage | null, remote: unknown): void {
  if (typeof remote !== 'object' || remote === null || Array.isArray(remote)) return
  const r = remote as Partial<Progress>
  try { book.merge(r.records) } catch { /* 忽略 */ }
  try {
    const remoteAt = typeof r.settingsAt === 'number' && Number.isFinite(r.settingsAt) ? r.settingsAt : 0
    if (r.settings && remoteAt > settingsStamp(storage)) adoptSettings(storage, r.settings, remoteAt)
  } catch { /* 忽略 */ }
  if (r.tutorial === true) { try { if (localStorage.getItem('rarein.tutorial') !== 'done') localStorage.setItem('rarein.tutorial', 'done') } catch { /* 沒有儲存空間 */ } }
  if (r.story === true) { try { if (localStorage.getItem('rarein.story') !== 'done') localStorage.setItem('rarein.story', 'done') } catch { /* 沒有儲存空間 */ } }
}

export type LarchLink = { push(): Promise<void> }

const TIMEOUT = Symbol('timeout')
/** 逾時或失敗都回 TIMEOUT；Larch 的呼叫不回應時不能卡住遊戲。 */
function within<T>(promise: Promise<T>, ms: number): Promise<T | typeof TIMEOUT> {
  let timer: ReturnType<typeof setTimeout> | undefined
  return Promise.race([
    promise.then((v): T | typeof TIMEOUT => v, (): typeof TIMEOUT => TIMEOUT),
    new Promise<typeof TIMEOUT>(resolve => { timer = setTimeout(() => resolve(TIMEOUT), ms) }),
  ]).finally(() => clearTimeout(timer))
}

export async function connectLarch(opts: { win?: Window; book: Book; storage: Storage | null; timeoutMs?: number }): Promise<LarchLink | null> {
  const api = (opts.win ?? window as Window & { Larch?: LarchApi }) as Window & { Larch?: LarchApi }
  const larch = api.Larch
  if (!larch || typeof larch.ready?.then !== 'function') return null
  const ms = opts.timeoutMs ?? 3000
  if ((await within(larch.ready.then(() => true), ms)) !== true) return null

  const { book, storage } = opts
  let memory: { settings: Settings; at: number } | undefined
  let busy = false
  let again = false
  // 讀到過遠端進度（或確認遠端沒有）之前不寫，免得用只含本機的紀錄蓋掉 Larch 的進度。
  let synced = false
  async function sync() {
    if (synced) return true
    const remote = await within(larch!.getProgress(), ms)
    if (remote === TIMEOUT) return false
    mergeProgress(book, storage, remote)
    synced = true
    return true
  }
  async function push() {
    if (book.warning) return
    if (busy) { again = true; return }
    busy = true
    try {
      do {
        again = false
        if (!(await sync())) break
        const progress = buildProgress(book, storage, PROGRESS_SOFT_LIMIT, memory)
        // 縮到最小仍超過上限就不送（Larch 會回 too-large）。
        if (JSON.stringify(progress).length > PROGRESS_SOFT_LIMIT) break
        await within(larch!.setProgress(progress), ms) // not-available、busy、逾時：下次寫入再試
      } while (again)
    } finally { busy = false }
  }
  await push()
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
