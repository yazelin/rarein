import { expect, test } from 'vitest'
import { practiceChart, suggestOffset } from '../src/core/calibrate'
import { validateChart } from '../src/core/chart'

test('取去頭尾後的中位數，偶數筆取中間偏小的一筆', () => {
  expect(suggestOffset([20,22,25,18,21,300,19,23,20,24])).toBe(21)
  expect(suggestOffset(Array(7).fill(23))).toBe(0)
  expect(suggestOffset(Array(8).fill(-37))).toBe(-37)
})

test('四小節輪流練習九個位置，長按與滑動各一次', () => {
  const notes = practiceChart(120, 4)
  expect(notes.slice(0, 9).map(n => n.lane)).toEqual([0,1,2,3,4,5,6,7,8])
  for (const type of ['hold', 'slide']) expect(notes.filter(n => n.type === type)).toHaveLength(1)
  const song = { id: 'practice', title: '', artist: '', bpm: 120, offset: 0,
    audio: '', duration: 8, lines: [], sections: [] }
  expect(validateChart({ song: song.id, level: 'hard', notes }, song)).toEqual([])
})

import { barPosition, calibrationChart, offsetStats, rawDelta } from '../src/core/calibrate'

test('校準譜每拍一個音符、只有點按、通過譜面檢查，前兩拍預備', () => {
  const notes = calibrationChart(120, 4)
  expect(notes).toHaveLength(13)
  expect(notes.every(n => n.type === 'tap')).toBe(true)
  expect(notes[0].t).toBe(1)
  expect(new Set(notes.map(n => n.lane)).size).toBe(9)
  const song = { id: 'practice', title: '', artist: '', bpm: 120, offset: 0, audio: '', duration: 8, lines: [], sections: [] }
  expect(validateChart({ song: song.id, level: 'hard', notes }, song)).toEqual([])
})

test('原始時間差取最近的拍點，晚為正', () => {
  expect(rawDelta(2.06, 0.5)).toBe(60)
  expect(rawDelta(1.95, 0.5)).toBe(-50)
  expect(rawDelta(7.99, 0.5)).toBe(-10)
})

test('分布統計：刻度是套用偏移後的結果，套用建議值後平均回到中線', () => {
  const raw = [58, 61, 60, 63, 57, 60, 62, 59, 60, 61]
  const before = offsetStats(raw, 0)
  expect(before.mean).toBe(60)
  expect(before.suggestion).toBe(60)
  // 套用 60 後同一個人再按一輪：原始時間差不變，畫面刻度回到中線。
  const after = offsetStats(raw, 60)
  expect(Math.abs(after.mean!)).toBeLessThanOrEqual(10)
  expect(after.suggestion).toBe(60)
  expect(offsetStats([], 0)).toEqual({ shown: [], mean: null, suggestion: null })
  expect(offsetStats([5, 5, 5], 0).suggestion).toBeNull()
  expect(offsetStats(Array(10).fill(400), 0).suggestion).toBe(200)
})

test('分布條位置：中線 50，正負 150 毫秒貼邊，超出也貼邊', () => {
  expect(barPosition(0)).toBe(50)
  expect(barPosition(150)).toBe(100)
  expect(barPosition(-150)).toBe(0)
  expect(barPosition(-400)).toBe(0)
  expect(barPosition(75)).toBe(75)
})

import { Judge } from '../src/core/judge'

test('套用 +60 後，晚 60 毫秒的輸入被 Judge 判成完美（沒套用時只有良好）', () => {
  const note = calibrationChart(120, 4)[0]
  const press = (offset: number) => new Judge([note]).press(note.lane, note.t + 0.06 - offset / 1000)!.grade
  expect(press(0)).toBe('great')
  expect(press(60)).toBe('perfect')
})
