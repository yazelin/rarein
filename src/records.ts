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


export function setRecordSource(next: RecordSource | null) { source = next ?? book }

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
type Data = { version: 2; playerId?: string; bests: HistoryEntry[]; history: HistoryEntry[]; seconds: number }
const blank = (): Data => ({version:2,bests:[],history:[],seconds:0})
const key = 'rarein.records'
function aggregate(data: Data, entry: HistoryEntry) {
  const old = data.bests.find(x => x.songId === entry.songId && x.level === entry.level)
  if (!old) data.bests.push({...entry,plays:1})
  else {
    if (entry.accuracy > old.accuracy) {
      old.accuracy = entry.accuracy
      old.rank = entry.rank
    }
    if (!old.clear || entry.clear === 'allPerfect') old.clear = entry.clear
    old.maxCombo = Math.max(old.maxCombo,entry.maxCombo)
    old.plays++
    old.at = entry.at
  }
}
function parse(raw: string): Data {
  const d = JSON.parse(raw)
  const valid = (e: HistoryEntry) => typeof e.songId === 'string' && ['normal','hard'].includes(e.level)
    && Number.isFinite(e.accuracy) && e.accuracy >= 0 && e.accuracy <= 1.01 && e.rank === rankOf(e.accuracy).id
    && [null,'fullCombo','allPerfect'].includes(e.clear)
    && [e.at,e.maxCombo,e.plays].every(n=>Number.isSafeInteger(n) && n>=0)
  if (!Array.isArray(d.history) || !d.history.every(valid) ||
      (d.playerId !== undefined && !/^lp_[\w-]+$/.test(String(d.playerId)))) throw Error()
  if (d.version === 1) {
    const next = {...blank(),playerId:d.playerId,history:d.history.slice(0,50)}
    for (const e of [...d.history].reverse()) aggregate(next,e)
    return next
  }
  if (d.version !== 2 || !Array.isArray(d.bests) || !d.bests.every(valid) ||
      !Number.isFinite(d.seconds) || d.seconds < 0 || d.history.length > 50) throw Error()
  return d
}
export function createBook(storage?: Pick<Storage,'getItem'|'setItem'>) {
  let data = blank(), temporary = false
  try {
    storage ??= localStorage
    const raw = storage.getItem(key)
    if (raw) {
      try { data = parse(raw) } catch { data = blank() }
    }
  } catch { temporary = true }
  function persist() {
    try { storage!.setItem(key,JSON.stringify(data)); temporary = false } catch { temporary = true }
  }
  return {
    get temporary(){return temporary},
    get seconds(){return data.seconds},
    best:(id:string,level:Level)=>data.bests.find(e=>e.songId===id && e.level===level) ?? null,
    history:()=>data.history.slice(),
    export:()=>JSON.stringify(data),
    restore(raw:string){ data=parse(raw); persist() },
    save(songId:string,level:Level,accuracy:number,maxCombo:number,clear:Best['clear'],seconds:number){
      const entry={songId,level,accuracy,maxCombo,clear,plays:1,at:Date.now(),rank:rankOf(accuracy).id}
      aggregate(data,entry)
      data.history=[entry,...data.history.slice(0,49)]
      data.seconds+=seconds
      persist()
    },
  }
}
export const book=createBook()
let source:RecordSource=book
export function warn(parent:HTMLElement){
  if(book.temporary){
    const p=document.createElement('p')
    p.className='save-warning'
    p.textContent='這次的紀錄不會保存'
    parent.append(p)
  }
}
