import { expect, test } from 'vitest'
import type { Note } from '../src/core/chart'
import { Judge } from '../src/core/judge'

const tap: Note = { t: 0, lane: 0, kind: 'inst', type: 'tap' }
const hold: Note = { ...tap, type: 'hold', len: 1 }
const slide: Note = { ...tap, type: 'slide', path: [0, 1, 2], len: 0.6 }

test('各級判定、連擊與準確率', () => {
  const j = new Judge([0, 1, 2, 3].map(t => ({ ...tap, t })))
  expect(j.press(0, .03)?.grade).toBe('perfect')
  expect(j.press(0, 1.08)?.grade).toBe('great')
  expect(j.press(0, 2.13)?.grade).toBe('good')
  expect(j.tick(3.135)).toEqual([])
  expect(j.tick(3.136)).toMatchObject([{ grade: 'miss' }])
  expect(j.score()).toEqual({
    timing: { early: 0, late: 2, count: 3, mean: 80 },
    grades: { perfect: 1, great: 1, good: 1, miss: 1 },
    combo: 0, maxCombo: 3, accuracy: .5775,
  })
})

test('同拍分開判，同方位先判最早一顆', () => {
  const first = { ...tap, group: 'a' }
  const j = new Judge([first, { ...first, lane: 8 }, { ...tap, t: .1 }])
  expect(j.press(2, 0)).toBeNull()
  expect(j.press(0, .09)?.note).toBe(first)
  expect(j.press(8, .09)?.grade).toBe('great')
  expect(j.press(0, .1)?.note.t).toBe(.1)
})

test.each([.7, .865, 1.135, 2])('長按在 %s 秒放開只計一次', t => {
  const j = new Judge([hold])
  expect(j.press(0, 0)?.grade).toBe('perfect')
  expect(j.release(0, t)?.grade).toBe(t < .865 ? 'miss' : 'perfect')
  expect(j.tick(3)).toEqual([])
  expect(j.score().accuracy).toBe(t < .865 ? 0 : 1.01)
})

test('按到尾端自動完成', () => {
  const j = new Judge([hold])
  j.press(0, .08)
  expect(j.tick(1)).toMatchObject([{ grade: 'great' }])
  expect(j.release(0, 2)).toBeNull()
})

test('滑動沿用起點等級', () => {
  const j = new Judge([slide])
  j.press(0, .08)
  j.press(1, .3)
  expect(j.press(2, .6)?.grade).toBe('great')
  expect(j.score().accuracy).toBe(.8)
})

test('跨幀持續按著也算經過', () => {
  const j = new Judge([slide])
  j.press(0, 0)
  j.press(1, .1)
  j.release(1, .31)
  j.press(2, .4)
  j.tick(1)
  expect(j.score().accuracy).toBe(1.01)
})

test('漏掉中間一格', () => {
  const j = new Judge([slide])
  j.press(0, 0)
  j.press(2, .6)
  j.tick(1)
  expect(j.score().grades.miss).toBe(1)
  expect(j.score().combo).toBe(0)
})

test('中途持續按住，按下終點時立即完成', () => {
  const j = new Judge([slide])
  j.press(0, 0)
  j.press(1, .1)
  expect(j.press(2, .6)?.grade).toBe('perfect')
  expect(j.tick(1)).toEqual([])
})

test('同一按優先判點按，持續按住也不能兼判滑動中間格', () => {
  const middle = { ...tap, lane: 1, t: .3 }
  const j = new Judge([slide, middle])
  j.press(0, 0)
  expect(j.press(1, .3)?.note).toBe(middle)
  j.tick(.32)
  j.release(1, .35)
  expect(j.tick(.44)).toMatchObject([{ note: slide, grade: 'miss' }])
})

test('亂序音符依時間判定且保留原陣列順序', () => {
  const later = { ...tap, t: 1 }
  const notes = [later, tap]
  expect(new Judge(notes).press(0, 0)?.note).toBe(tap)
  expect(new Judge(notes).tick(.2)).toMatchObject([{ note: tap, grade: 'miss' }])
  expect(notes).toEqual([later, tap])
})


test('early hold starts good and completes', () => {
  const j = new Judge([hold])
  j.press(0, -.3)
  expect(j.tick(-.135)).toMatchObject([{ grade: 'good', delta: 0, heldStart: true }])
  j.tick(1)
  expect(j.score().grades.good).toBe(1)
})
test('early slide starts good and reports each step', () => {
  const j = new Judge([slide])
  const steps: number[] = []
  j.onStep = (_note, index) => steps.push(index)
  j.press(0, -.3)
  expect(j.tick(-.135)).toMatchObject([{ grade: 'good', delta: 0 }])
  j.press(1, .3)
  j.press(2, .6)
  expect(j.score().grades.good).toBe(1)
  expect(steps).toEqual([1, 2])
})
test('early tap still misses', () => {
  const j = new Judge([tap])
  j.press(0, -.3)
  j.tick(1)
  expect(j.score().grades.miss).toBe(1)
})
test('consumed tap cannot start following hold', () => {
  const j = new Judge([tap, { ...hold, t: .5 }])
  j.press(0, 0)
  j.tick(.5)
  j.tick(2)
  expect(j.score().grades.miss).toBe(1)
})
test('on time hold preserves perfect', () => {
  const j = new Judge([hold])
  expect(j.press(0, 0)?.grade).toBe('perfect')
  j.tick(1)
  expect(j.score().grades.perfect).toBe(1)
})

test('判定前後對稱，並統計早晚', () => {
  const at = (delta: number) => {
    const judge = new Judge([{ t: 1, lane: 0, type: 'tap', kind: 'inst' }])
    judge.tick(1 + Math.min(delta, 0))
    return judge.press(0, 1 + delta)?.grade ?? null
  }
  for (const [ms, want] of [[45, 'perfect'], [90, 'great'], [135, 'good'], [136, null]] as const) {
    expect(at(ms / 1000)).toBe(want)
    expect(at(-ms / 1000)).toBe(want)
  }
  const judge = new Judge([1, 2, 3].map(t => ({ t, lane: 0, type: 'tap' as const, kind: 'inst' as const })))
  judge.press(0, 0.94)
  judge.press(0, 2.08)
  judge.press(0, 3.04)
  expect(judge.score().timing).toEqual({ early: 1, late: 1, count: 3, mean: 20 })
})
