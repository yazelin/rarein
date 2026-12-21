import type { Chart } from './core/chart'
import type { Rank } from './ui/stats'

/**
 * 成績紀錄的介面。實際儲存由之後的主線工作接上；目前沒有資料來源，一律回傳空值，
 * 選歌與結算畫面照「沒有紀錄」排版。測試與畫面稽核可用 setRecordSource 或
 * window.__rareinRecords 注入資料。
 */
export type Level = Chart['level']
export type Best = {
  /** 達成率，0 到 1。 */
  accuracy: number
  rank: Rank['id']
  maxCombo: number
  clear: 'allPerfect' | 'fullCombo' | null
  plays: number
  /** 達成時間（毫秒時間戳）。 */
  at: number
}
export type HistoryEntry = Best & { songId: string; level: Level }

export type RecordSource = {
  best(songId: string, level: Level): Best | null
  history(): HistoryEntry[]
}

const empty: RecordSource = { best: () => null, history: () => [] }
let source: RecordSource = empty

export function setRecordSource(next: RecordSource | null) { source = next ?? empty }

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
