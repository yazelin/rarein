import type { Note } from './chart'

export function suggestOffset(deltas: number[]): number {
  if (deltas.length < 8) return 0
  const trim = Math.floor(deltas.length / 10)
  const middle = [...deltas].sort((a, b) => a - b).slice(trim, deltas.length - trim)
  return middle[Math.floor((middle.length - 1) / 2)]
}

export function practiceChart(bpm: number, bars: number): Note[] {
  const beat = 60 / bpm
  const notes: Note[] = []
  const beats = bars * 4
  // 留兩拍預備，最後五拍依序長按兩拍、滑過三個角。
  for (let i = 2; i < beats - 5; i++) {
    const lane = (i - 2) % 9
    notes.push({ t: i * beat, lane, type: 'tap', kind: lane === 8 ? 'drum' : 'inst' })
  }
  if (beats >= 5) {
    notes.push({ t: (beats - 5) * beat, lane: 0, type: 'hold', len: beat, kind: 'inst' },
      { t: (beats - 3) * beat, lane: 1, type: 'slide', path: [1, 2, 3], len: 2 * beat, kind: 'inst' })
  }
  return notes
}

/** 校準用的譜：每拍一個音符，九個位置輪流，沒有長按與滑動，前兩拍預備。 */
export function calibrationChart(bpm: number, bars: number): Note[] {
  const beat = 60 / bpm
  const notes: Note[] = []
  for (let i = 2; i < bars * 4 - 1; i++) {
    const lane = (i - 2) % 9
    notes.push({ t: i * beat, lane, type: 'tap', kind: lane === 8 ? 'drum' : 'inst' })
  }
  return notes
}

/** 一下按鍵相對最近的拍點差幾毫秒（正數是晚）。與目前的判定偏移無關，是原始時間差。 */
export function rawDelta(time: number, beat: number): number {
  return Math.round((time - Math.round(time / beat) * beat) * 1000)
}

export const CALIBRATION_RANGE = 150
export const SUGGEST_MIN = 8

/**
 * 早晚分布的統計。raw 是原始時間差，current 是目前已套用的判定偏移：
 * 畫面上的刻度是「套用偏移後」的結果，套用建議值後再按一輪，刻度就會回到中線。
 */
export function offsetStats(raw: number[], current: number) {
  const shown = raw.map(d => d - current)
  const mean = shown.length ? Math.round(shown.reduce((a, b) => a + b, 0) / shown.length) : null
  const suggestion = raw.length >= SUGGEST_MIN ? Math.max(-200, Math.min(200, suggestOffset(raw))) : null
  return { shown, mean, suggestion }
}

/** 刻度在分布條上的位置，0 到 100（％），超出範圍貼邊。 */
export function barPosition(delta: number, range = CALIBRATION_RANGE): number {
  return 50 + Math.max(-1, Math.min(1, delta / range)) * 50
}
