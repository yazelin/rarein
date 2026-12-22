import type { Chart } from './core/chart'
import { rankOf, type Rank } from './ui/stats'

export type Level = Chart['level']
export type Best = {
  /** 達成率，0 到 1.01。 */
  accuracy: number
  rank: Rank['id']
  maxCombo: number
  clear: 'allPerfect' | 'fullCombo' | null
  plays: number
  /** 最後遊玩時間（毫秒時間戳）。 */
  at: number
}
export type HistoryEntry = Best & { songId: string; level: Level }

export type RecordSource = {
  best(songId: string, level: Level): Best | null
  history(): HistoryEntry[]
}

export function setRecordSource(next: RecordSource | null) {
  source = next ?? book
}

function injected(): RecordSource | undefined {
  // 注入口只在開發伺服器開放（畫面稽核與截圖用），正式版不讀。
  return import.meta.env.DEV ? (globalThis as { __rareinRecords?: RecordSource }).__rareinRecords : undefined
}

export function getBest(songId: string, level: Level): Best | null {
  return (injected() ?? source).best(songId, level)
}

export function listHistory(): HistoryEntry[] {
  return (injected() ?? source).history()
}

export const ink = (level: number, accuracy: number) => Math.round(level * accuracy * 100)
export type RecordData = { version: 2; playerId?: string; bests: HistoryEntry[]; history: HistoryEntry[]; seconds: number }
const blank = (): RecordData => ({ version: 2, bests: [], history: [], seconds: 0 })
const key = 'rarein.records'
function aggregate(data: RecordData, entry: HistoryEntry) {
  const old = data.bests.find((x) => x.songId === entry.songId && x.level === entry.level)
  if (!old) data.bests.push({ ...entry, plays: 1 })
  else {
    if (entry.accuracy > old.accuracy) {
      old.accuracy = entry.accuracy
      old.rank = entry.rank
    }
    if (!old.clear || entry.clear === 'allPerfect') old.clear = entry.clear
    old.maxCombo = Math.max(old.maxCombo, entry.maxCombo)
    old.plays++
    old.at = entry.at
  }
}
const maxLength = 256 * 1024

function object(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function count(n: unknown): n is number {
  return typeof n === 'number' && Number.isSafeInteger(n) && n >= 0
}

function entries(value: unknown, limit: number): HistoryEntry[] {
  if (!Array.isArray(value)) throw Error('紀錄清單格式有誤')
  if (value.length > limit) throw Error(`紀錄清單超過 ${limit} 筆`)
  return value.map((item, i) => {
    const error = Error(`第 ${i + 1} 筆紀錄的欄位或數值有誤`)
    if (!object(item)) throw error
    const { songId, level, accuracy, maxCombo, clear, plays, at } = item
    if (
      typeof songId !== 'string' ||
      !/^[a-z0-9-]{1,64}$/.test(songId) ||
      (level !== 'easy' && level !== 'normal' && level !== 'hard') ||
      typeof accuracy !== 'number' ||
      !(accuracy >= 0 && accuracy <= 1.01) ||
      (clear !== null && clear !== 'fullCombo' && clear !== 'allPerfect') ||
      !count(maxCombo) ||
      !count(plays) ||
      !count(at) ||
      at > 8640000000000000
    )
      throw error
    return { songId, level, accuracy, maxCombo, clear, plays, at, rank: rankOf(accuracy).id }
  })
}

function parse(raw: string): RecordData {
  if (raw.length > maxLength) throw Error('紀錄碼太長')
  let d: unknown
  try {
    d = JSON.parse(raw)
  } catch {
    throw Error('紀錄碼不是有效的 JSON')
  }
  return parseData(d)
}

/** 驗證並整理已解析的紀錄資料（含第一版格式）；有誤時拋錯。 */
export function parseData(d: unknown): RecordData {
  if (!object(d) || (d.version !== 1 && d.version !== 2)) throw Error('不支援此紀錄版本')
  const { playerId, seconds } = d
  if (playerId !== undefined && (typeof playerId !== 'string' || !/^lp_[\w-]{1,128}$/.test(playerId)))
    throw Error('紀錄中的玩家代號有誤')
  const history = entries(d.history, 50)
  // 預留給只有歷史清單的第一版格式，未曾正式發布。
  if (d.version === 1) {
    const next = { ...blank(), playerId, history }
    for (const e of [...history].reverse()) aggregate(next, e)
    return next
  }
  if (typeof seconds !== 'number' || !(seconds >= 0 && seconds <= Number.MAX_SAFE_INTEGER))
    throw Error('紀錄中的演奏時間有誤')
  const bests = entries(d.bests, 2000)
  if (new Set(bests.map((e) => e.songId + '/' + e.level)).size !== bests.length) throw Error('最佳紀錄重複')
  return { version: 2, playerId, bests, history, seconds }
}

const clearRank = (e: HistoryEntry) => (e.clear === 'allPerfect' ? 2 : e.clear === 'fullCombo' ? 1 : 0)
const better = (a: HistoryEntry, b: HistoryEntry) =>
  a.accuracy !== b.accuracy ? a.accuracy > b.accuracy
    : clearRank(a) !== clearRank(b) ? clearRank(a) > clearRank(b) : a.maxCombo >= b.maxCombo

/**
 * 合併兩份紀錄（本機與 Larch 進度）：每份譜面取較高成績與其細項，遊玩次數、時間取較大者，
 * 最近遊玩依時間合併去重並截到 50 筆。任一邊是 null 就回傳另一邊的副本。
 */
export function mergeData(a: RecordData | null, b: RecordData | null): RecordData {
  const out = blank()
  const left = a ?? blank(), right = b ?? blank()
  out.playerId = left.playerId ?? right.playerId
  if (out.playerId === undefined) delete out.playerId
  out.seconds = Math.max(left.seconds, right.seconds)
  const map = new Map<string, HistoryEntry>()
  for (const e of [...left.bests, ...right.bests]) {
    const k = e.songId + '/' + e.level
    const old = map.get(k)
    const plays = Math.max(e.plays, old?.plays ?? 0)
    const at = Math.max(e.at, old?.at ?? 0)
    const win = !old || better(e, old) ? e : old
    map.set(k, { ...win, plays, at })
  }
  out.bests = [...map.values()]
  const seen = new Set<string>()
  out.history = [...left.history, ...right.history]
    .sort((x, y) => y.at - x.at)
    .filter(h => { const k = `${h.songId}/${h.level}/${h.at}/${h.accuracy}`; return !seen.has(k) && seen.add(k) })
    .slice(0, 50)
  return out
}

export function createBook(storage?: Pick<Storage, 'getItem' | 'setItem'>) {
  let data = blank()
  const listeners = new Set<() => void>()
  const notify = () => listeners.forEach(fn => { try { fn() } catch { /* 同步失敗不影響遊戲 */ } })
  let temporary = false
  let warning = ''
  let last: string | null = null

  function refresh() {
    if (temporary || warning) return
    try {
      storage ??= localStorage
      const raw = storage.getItem(key)
      if (raw === last) return
      last = raw
      if (raw === null) {
        data = blank()
        return
      }
      try {
        data = parse(raw)
      } catch {
        warning = '紀錄格式讀不出，備份失敗，本次紀錄不會覆蓋'
        const backup = key + '.backup.first'
        if (storage.getItem(backup) !== null) {
          warning = '紀錄格式讀不出，已保留先前備份，本次紀錄不會覆蓋'
          return
        }
        storage.setItem(backup, raw)
        warning = '紀錄格式讀不出，已另存備份，本次紀錄不會覆蓋'
      }
    } catch {
      temporary = true
    }
  }
  refresh()

  function persist() {
    if (warning || temporary) return
    const raw = JSON.stringify(data)
    try {
      if (raw.length > maxLength || data.bests.length > 2000) throw Error()
      storage!.setItem(key, raw)
      last = raw
    } catch {
      temporary = true
    }
  }
  return {
    get warning() {
      return warning
    },
    get temporary() {
      return temporary || !!warning
    },
    get seconds() {
      return data.seconds
    },
    // 回傳複本：演奏開始時讀的「先前最佳」要留到結算畫面，存新成績時不能跟著被改掉。
    best: (id: string, level: Level) => {
      const e = data.bests.find((x) => x.songId === id && x.level === level)
      return e ? { ...e } : null
    },
    history: () => data.history.slice(),
    export: () => JSON.stringify(data),
    /** 目前紀錄的副本（給 Larch 進度同步用）。 */
    snapshot: (): RecordData => { refresh(); return JSON.parse(JSON.stringify(data)) },
    /** 每次寫入（結算、匯入、重設）之後通知；回傳取消函式。 */
    subscribe(fn: () => void) { listeners.add(fn); return () => { listeners.delete(fn) } },
    /** 把另一份紀錄（例如 Larch 進度）併進本機；資料有誤、本機紀錄壞掉時回傳 false 且不動本機。不觸發通知。 */
    merge(remote: unknown): boolean {
      refresh()
      if (warning || remote === null || remote === undefined) return false
      let incoming: RecordData
      try { incoming = parseData(remote) } catch { return false }
      data = mergeData(data, incoming)
      persist()
      return true
    },
    reset() {
      const next = blank()
      const raw = JSON.stringify(next)
      try {
        storage!.setItem(key, raw)
      } catch {
        throw Error('無法重設紀錄')
      }
      last = raw
      warning = ''
      temporary = false
      data = next
      notify()
    },
    restore(raw: string) {
      refresh()
      if (warning) throw Error('請先重設紀錄')
      data = parse(raw)
      persist()
      notify()
    },
    save(
      songId: string,
      level: Level,
      accuracy: number,
      maxCombo: number,
      clear: Best['clear'],
      seconds: number,
    ) {
      refresh()
      const entry = {
        songId,
        level,
        accuracy,
        maxCombo,
        clear,
        plays: 1,
        at: Date.now(),
        rank: rankOf(accuracy).id,
      }
      aggregate(data, entry)
      data.history = [entry, ...data.history.slice(0, 49)]
      data.seconds += seconds
      persist()
      notify()
    },
  }
}
export const book = createBook()
let source: RecordSource = book
export function warn(parent: HTMLElement) {
  if (book.temporary) {
    const p = document.createElement('p')
    p.className = 'save-warning'
    p.textContent = book.warning || '這次的紀錄不會保存'
    parent.append(p)
  }
}
