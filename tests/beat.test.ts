import { expect, it } from 'vitest'
import { beatAt, ringSwell } from '../src/render/beat'
import { comboMilestone } from '../src/ui/hud'

// 120 BPM＝每拍 0.5 秒，第一拍在 1 秒；8 到 12 秒是副歌。
const energy = { bpm: 120, offset: 1, sections: [{ from: 0, to: 8, kind: 'verse' }, { from: 8, to: 12, kind: 'chorus' }] }

it('拍點正上方脈動最強，半拍後歸零；每小節第一拍標成重拍', () => {
  expect(beatAt(0.5, energy).pulse).toBe(0)
  const first = beatAt(1, energy)
  expect(first.pulse).toBe(1)
  expect(first.down).toBe(true)
  expect(beatAt(1.5, energy).down).toBe(false)
  expect(beatAt(1.5, energy).pulse).toBe(1)
  expect(beatAt(3, energy).down).toBe(true)
  expect(beatAt(1.05, energy).pulse).toBeGreaterThan(0.5)
  expect(beatAt(1.05, energy).pulse).toBeLessThan(1)
  expect(beatAt(1.3, energy).pulse).toBe(0)
})

it('副歌段落標出來', () => {
  expect(beatAt(5, energy).chorus).toBe(0)
  expect(beatAt(9, energy).chorus).toBe(1)
})

it('墨圈每拍放大 2 到 3％，重拍更明顯、副歌更強；弱為一半、關為零', () => {
  const beat = beatAt(1.5, energy), down = beatAt(3, energy), chorus = beatAt(9, energy)
  expect(ringSwell(beat, 1)).toBeGreaterThanOrEqual(0.02)
  expect(ringSwell(beat, 1)).toBeLessThanOrEqual(0.03)
  expect(ringSwell(down, 1)).toBeGreaterThan(ringSwell(beat, 1))
  expect(ringSwell(chorus, 1)).toBeGreaterThan(ringSwell(down, 1))
  expect(ringSwell(beat, 0.5)).toBeCloseTo(ringSwell(beat, 1) / 2)
  expect(ringSwell(down, 0)).toBe(0)
})

it('連段里程碑：50、100、200，之後每 100；一幀跳過也算', () => {
  expect(comboMilestone(49, 50)).toBe(50)
  expect(comboMilestone(50, 51)).toBe(null)
  expect(comboMilestone(99, 100)).toBe(100)
  expect(comboMilestone(149, 150)).toBe(null)
  expect(comboMilestone(199, 200)).toBe(200)
  expect(comboMilestone(299, 300)).toBe(300)
  expect(comboMilestone(399, 400)).toBe(400)
  expect(comboMilestone(48, 51)).toBe(50)
  expect(comboMilestone(50, 0)).toBe(null)
  expect(comboMilestone(0, 1)).toBe(null)
  const hits = Array.from({ length: 500 }, (_, i) => comboMilestone(i, i + 1)).filter(Boolean)
  expect(hits).toEqual([50, 100, 200, 300, 400, 500])
})
