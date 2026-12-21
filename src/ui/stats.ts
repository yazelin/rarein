import type { Grade } from '../core/judge'

export type Grades = Record<Grade, number>

export const judgedCount = (g: Grades) => g.perfect + g.great + g.good + g.miss

/** 達成率（0 到 1）：判定權重與 Judge.score() 相同，分母改為「到目前為止已判定的音符」。 */
export function liveAchievement(g: Grades) {
  const n = judgedCount(g)
  return n ? (g.perfect + g.great * 0.7 + g.good * 0.4) / n : 1
}

export type RankId = 'yi' | 'shen' | 'miao' | 'neng' | 'jia' | 'pass' | 'wei'
export type Rank = { id: RankId; name: string; /** 達成率門檻（百分比） */ min: number }
/**
 * 書法品第：全遊戲只在這裡定義名稱與門檻（達成率以百分比計）。
 * 逸品 100.5 需要超過滿分的額外加分，目前達成率最高 100，逸品要等加分機制加入後才會出現。
 */
export const RANKS: Rank[] = [
  { id: 'yi', name: '逸品', min: 100.5 },
  { id: 'shen', name: '神品', min: 100 },
  { id: 'miao', name: '妙品', min: 99 },
  { id: 'neng', name: '能品', min: 97 },
  { id: 'jia', name: '佳作', min: 94 },
  { id: 'pass', name: '及格', min: 80 },
  { id: 'wei', name: '未及', min: -Infinity },
]
export const rankOf = (accuracy: number): Rank => {
  const pct = Math.round(accuracy * 1e8) / 1e6
  return RANKS.find(r => pct >= r.min) ?? RANKS[RANKS.length - 1]
}

/** 全完美：沒有良好、可、失誤。全連：沒有失誤。 */
export function clearKind(g: Grades): 'allPerfect' | 'fullCombo' | null {
  if (judgedCount(g) === 0 || g.miss > 0) return null
  return g.great + g.good === 0 ? 'allPerfect' : 'fullCombo'
}

export const percent = (x: number) => (x * 100).toFixed(2)
export const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`
