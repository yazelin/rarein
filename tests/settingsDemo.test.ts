import { expect, test } from 'vitest'
import { Judge, type JudgeEvent } from '../src/core/judge'
import { DEMO_EVENTS, DEMO_LOOP, DEMO_MISSED, DEMO_NOTES } from '../src/core/settingsDemo'

test('示範段落：每種音符都有，只有固定那顆漏打，其餘完美或良好', () => {
  expect(new Set(DEMO_NOTES.map(n => n.type))).toEqual(new Set(['tap', 'hold', 'slide']))
  expect(new Set(DEMO_NOTES.map(n => n.kind))).toEqual(new Set(['inst', 'drum', 'lyric']))
  const judge = new Judge(DEMO_NOTES)
  const results: JudgeEvent[] = []
  let cursor = 0
  // 照 60fps 走一輪：先送按放，再判漏打，跟設定頁每幀的做法一樣。
  for (let t = 0; t < DEMO_LOOP; t += 1 / 60) {
    results.push(...judge.tick(t))
    while (cursor < DEMO_EVENTS.length && DEMO_EVENTS[cursor].t <= t) {
      const e = DEMO_EVENTS[cursor++]
      const r = judge[e.on ? 'press' : 'release'](e.lane, e.t)
      if (r) results.push(r)
    }
  }
  expect(cursor).toBe(DEMO_EVENTS.length)
  expect(results.filter(r => r.grade === 'miss').map(r => r.note)).toEqual([DEMO_MISSED])
  expect(results.some(r => r.grade === 'great')).toBe(true)
  expect(results.some(r => r.grade === 'good')).toBe(false)
  expect(new Set(results.map(r => r.note)).size).toBe(DEMO_NOTES.length)
})
