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
