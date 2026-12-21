import type { Grade } from '../core/judge'

export type Grades = Record<Grade, number>

export const judgedCount = (g: Grades) => g.perfect + g.great + g.good + g.miss

/** 達成率（0 到 1）：判定權重與 Judge.score() 相同，分母改為「到目前為止已判定的音符」。 */
export function liveAchievement(g: Grades) {
  const n = judgedCount(g)
  return n ? (g.perfect + g.great * 0.7 + g.good * 0.4) / n : 1
}

export type Rank = { id: 'ji' | 'you' | 'liang' | 'ke' | 'dan'; mark: string; letter: string; min: number }
/** 評級以朱印上的一個字表示，旁邊附對照字母。 */
export const RANKS: Rank[] = [
  { id: 'ji', mark: '極', letter: 'S', min: 0.97 },
  { id: 'you', mark: '優', letter: 'A', min: 0.92 },
  { id: 'liang', mark: '良', letter: 'B', min: 0.85 },
  { id: 'ke', mark: '可', letter: 'C', min: 0.7 },
  { id: 'dan', mark: '淡', letter: 'D', min: 0 },
]
export const rankOf = (accuracy: number): Rank => RANKS.find(r => accuracy >= r.min) ?? RANKS[RANKS.length - 1]

/** 全完美：沒有良好、可、失誤。全連：沒有失誤。 */
export function clearKind(g: Grades): 'allPerfect' | 'fullCombo' | null {
  if (judgedCount(g) === 0 || g.miss > 0) return null
  return g.great + g.good === 0 ? 'allPerfect' : 'fullCombo'
}

export const percent = (x: number) => (x * 100).toFixed(2)
export const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`
