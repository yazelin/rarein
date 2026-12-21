import type { Grade } from '../core/judge'

export type Grades = Record<Grade, number>

export const judgedCount = (g: Grades) => g.perfect + g.great + g.good + g.miss

/** 達成率（0 到 1.01）：判定權重與 Judge.score() 相同，分母改為「到目前為止已判定的音符」。 */
export function liveAchievement(g: Grades) {
  const n = judgedCount(g)
  return n ? (101 * g.perfect + 80 * g.great + 50 * g.good) / (100 * n) : 1
}

export type RankId = 'yi' | 'shen' | 'miao' | 'neng' | 'jia' | 'pass' | 'wei'
export type Rank = { id: RankId; name: string; /** 達成率門檻（百分比） */ min: number }
/**
 * 書法品第：全遊戲只在這裡定義名稱與門檻（達成率以百分比計）。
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

/**
 * 墨階：累計墨點（各曲各難度最佳達成率乘等級後加總）對應的稱號。名稱與門檻只在這裡定義。
 */
export const INK_TIERS = [
  { name: '初墨', from: 0 }, { name: '淡墨', from: 300 }, { name: '清墨', from: 800 }, { name: '濃墨', from: 1600 },
  { name: '焦墨', from: 3000 }, { name: '潑墨', from: 5000 }, { name: '入神', from: 8000 },
] as const

export function inkTier(points: number) {
  const index = INK_TIERS.reduce((at, t, i) => (points >= t.from ? i : at), 0)
  const tier = INK_TIERS[index]
  const next = INK_TIERS[index + 1] ?? null
  return {
    tier, next, index,
    /** 在本階內的進度，0 到 1；最高階為 1。 */
    progress: next ? (points - tier.from) / (next.from - tier.from) : 1,
    remaining: next ? next.from - points : 0,
  }
}
