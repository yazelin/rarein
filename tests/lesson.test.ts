import { expect, test } from 'vitest'
import { validateChart, type Note, type Song } from '../src/core/chart'
import { Judge, type JudgeEvent } from '../src/core/judge'
import { demoEvents, LESSON_BEAT, LESSON_LOOP, LESSONS, Streak } from '../src/core/lesson'

const song: Song = { id: 'tutorial', title: '', artist: '', bpm: 90, offset: 0, audio: '', duration: LESSON_LOOP,
  lines: [], sections: [{ from: 0, to: LESSON_LOOP, kind: 'chorus' }] }

test('教學關的譜通過譜面檢查、留兩拍預備、尾端在一輪之內結束', () => {
  expect(LESSONS.map(l => l.id)).toEqual(['corners', 'center', 'kinds', 'hold', 'chord', 'slide', 'negate', 'judge'])
  for (const lesson of LESSONS) {
    expect(validateChart({ song: 'tutorial', level: 'hard', notes: lesson.notes }, song), lesson.id).toEqual([])
    expect(lesson.notes[0].t, lesson.id).toBeGreaterThanOrEqual(2 * LESSON_BEAT - 1e-9)
    const end = Math.max(...lesson.notes.map(n => n.t + (n.len ?? 0)))
    expect(end, lesson.id).toBeLessThanOrEqual(LESSON_LOOP - 2 * LESSON_BEAT)
    expect(lesson.notes.length, lesson.id).toBeGreaterThanOrEqual(lesson.need)
  }
})

test('教學涵蓋遊戲裡的每一種音符', () => {
  const all = LESSONS.flatMap(l => l.notes)
  expect(new Set(all.map(n => n.type))).toEqual(new Set(['tap', 'hold', 'slide']))
  expect(new Set(all.map(n => n.kind))).toEqual(new Set(['lyric', 'ha', 'drum', 'inst']))
  expect(all.some(n => n.island)).toBe(true)
  expect(all.some(n => n.path?.length === 8)).toBe(true)
  expect(new Set(all.filter(n => n.type === 'tap' && n.lane !== 8).map(n => n.lane)).size).toBe(8)
  // 同時按含角加中央，也含三鍵。
  const sizes = new Map<string, number>()
  for (const n of all) if (n.group) sizes.set(n.group, (sizes.get(n.group) ?? 0) + 1)
  expect([...sizes.values()].some(size => size === 3)).toBe(true)
})

const note = (type: Note['type'], extra: Partial<Note> = {}): Note =>
  ({ t: 1, lane: 0, type, kind: 'inst', ...(type === 'tap' ? {} : { len: 1 }), ...extra })
const ev = (n: Note, grade: JudgeEvent['grade']): JudgeEvent => ({ note: n, grade, delta: 0 })

test('連續達標：等級不足或失誤歸零，滿 need 次才過關', () => {
  const s = new Streak(3, 'great')
  const t = [note('tap'), note('tap'), note('tap'), note('tap')]
  expect(s.push(ev(t[0], 'perfect'))).toEqual({ final: true, passed: false })
  s.push(ev(t[1], 'great'))
  expect(s.count).toBe(2)
  s.push(ev(t[2], 'good'))
  expect(s.count).toBe(0)
  s.push(ev(t[0], 'perfect')); s.push(ev(t[1], 'miss'))
  expect(s.count).toBe(0)
  s.push(ev(t[0], 'perfect')); s.push(ev(t[1], 'great'))
  expect(s.push(ev(t[3], 'perfect')).passed).toBe(true)
  s.reset()
  expect(s.passed).toBe(false)
})

test('長按與滑動：起點的按下不算，完成或失誤才算一次', () => {
  const s = new Streak(1, 'great')
  const h = note('hold')
  expect(s.push(ev(h, 'perfect'))).toEqual({ final: false, passed: false })
  expect(s.push(ev(h, 'perfect'))).toEqual({ final: true, passed: true })
  const early = new Streak(2, 'great')
  const h2 = note('hold'), h3 = note('slide', { path: [0, 1] })
  early.push(ev(h2, 'perfect'))
  expect(early.push(ev(h2, 'perfect')).final).toBe(true)
  expect(early.push(ev(h3, 'perfect')).final).toBe(false)
  // 放開太早：judge 直接回傳失誤，視為最終結果並歸零。
  expect(early.push(ev(h3, 'miss'))).toEqual({ final: true, passed: false })
  expect(early.count).toBe(0)
  const loose = new Streak(2, 'good')
  loose.push(ev(note('tap'), 'good'))
  expect(loose.push(ev(note('tap'), 'great')).passed).toBe(true)
})

/** 用真正的 Judge 把每一關完美打一遍：每關都必須能過關。 */
function play(notes: Note[], opts: { releaseEarly?: boolean } = {}) {
  const judge = new Judge(notes)
  const events: JudgeEvent[] = []
  const push = (e: JudgeEvent | null) => { if (e) events.push(e) }
  for (const e of demoEvents(notes)) {
    const early = opts.releaseEarly && !e.on && notes.some(n => n.type === 'hold' && n.lane === e.lane && Math.abs(n.t + n.len! - e.t) < 1e-9)
    events.push(...judge.tick(e.t - 0.2))
    push(e.on ? judge.press(e.lane, e.t) : judge.release(e.lane, early ? e.t - 0.5 : e.t))
  }
  events.push(...judge.tick(LESSON_LOOP))
  return events
}

test('每一關完美打一遍都能過關，放開長按太早則不能', () => {
  for (const lesson of LESSONS) {
    const s = new Streak(lesson.need, lesson.min)
    for (const e of play(lesson.notes)) s.push(e)
    expect(s.passed, lesson.id).toBe(true)
  }
  const hold = LESSONS.find(l => l.id === 'hold')!
  const s = new Streak(hold.need, hold.min)
  for (const e of play(hold.notes, { releaseEarly: true })) s.push(e)
  expect(s.passed).toBe(false)
})

test('示範事件依時間排序，長按按到尾端，滑動依序亮過路線', () => {
  const slide = LESSONS.find(l => l.id === 'slide')!
  const events = demoEvents(slide.notes)
  expect(events.map(e => e.t)).toEqual([...events.map(e => e.t)].sort((a, b) => a - b))
  const first = events.filter(e => e.on).slice(0, 3).map(e => e.lane)
  expect(first).toEqual([0, 1, 2])
  const hold = demoEvents([note('hold', { t: 2, len: 1.5 })])
  expect(hold).toEqual([{ t: 2, lane: 0, on: true }, { t: 3.5, lane: 0, on: false }])
})
