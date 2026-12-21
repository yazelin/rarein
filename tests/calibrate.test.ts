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
