// @vitest-environment jsdom
import { expect, it, vi } from 'vitest'
import type { Application } from 'pixi.js'
import type { SongClock } from '../src/audio/clock'
import { session } from '../src/screens/session'
import { loadSettings } from '../src/settings'

vi.mock('pixi.js', () => ({}))
vi.mock('../src/render/stage', () => ({
  Stage: class { render = vi.fn(); destroy() {} layout() {} flash() {} writeStroke() {} },
}))

it('背景暫停立即結束長按，繼續後須重新按鍵', () => {
  const app = {
    renderer: { resize() {} }, ticker: { add() {}, remove() {} },
    stop() {}, stage: { removeChildren: () => [] },
  } as unknown as Application
  const clock = { playing: true, time: 1, sample() { return { time: this.time, loopIndex: 0 } }, pause() { this.playing = false } }
  const controller = new AbortController()
  const { judge } = session(app, document.createElement('canvas'), clock as SongClock,
    { song: 'test', level: 'hard', notes: [
      { t: 1, lane: 0, type: 'hold', len: 2, kind: 'inst' },
      { t: 4, lane: 0, type: 'tap', kind: 'inst' },
    ] }, loadSettings(null, false), controller.signal, 'keyboard', vi.fn())
  const key = (type: string, repeat = false) =>
    window.dispatchEvent(new KeyboardEvent(type, { code: 'KeyW', repeat }))
  const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden')
  try {
    key('keydown')
    clock.time = 2
    document.dispatchEvent(new Event('visibilitychange'))
    expect(clock.playing).toBe(false)
    expect(judge.score().grades.miss).toBe(1)
    key('keyup')
    clock.playing = true
    clock.time = 4
    expect(judge.tick(4)).toEqual([])
    key('keydown', true)
    expect(judge.score().grades.perfect).toBe(0)
    key('keydown')
    expect(judge.score().grades.perfect).toBe(1)
  } finally {
    visibility.mockRestore()
    controller.abort()
  }
})

function practiceSession() {
  let frame!: () => void
  const app = {
    renderer: { resize() {} }, ticker: { add(fn: () => void) { frame = fn }, remove() {} },
    stop() {}, stage: { removeChildren: () => [] },
  } as unknown as Application
  const clock = { playing: true, time: 1, loopIndex: 0, sample() { return this }, pause() {} }
  const controller = new AbortController()
  const canvas = document.createElement('canvas')
  const down = vi.fn()
  const game = session(app, canvas, clock as unknown as SongClock,
    { song: 'test', level: 'normal', notes: [
      { t: 1, lane: 0, type: 'tap', kind: 'inst' },
    ] }, loadSettings(null, false), controller.signal, 'keyboard', vi.fn(), undefined, { down })
  return { game, clock, frame, canvas, down, controller }
}

it('擊中後立即移除音符', () => {
  const { game, frame, controller } = practiceSession()
  try {
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyW' }))
    frame()
    expect(game.stage.render).toHaveBeenCalledWith([], 1, 0.9)
  } finally { controller.abort() }
})

it('練習只在換圈時重建判定', () => {
  const { game, clock, frame, controller } = practiceSession()
  try {
    const original = game.judge
    frame()
    clock.time -= 0.001
    frame()
    expect.soft(game.judge).toBe(original)
    const previous = game.judge
    clock.loopIndex++
    frame()
    expect(game.judge).not.toBe(previous)
  } finally { controller.abort() }
})

it.each(['keyboard', 'touch'])('%s 延遲 40 毫秒仍依事件時間判定與校準', source => {
  const { game, clock, canvas, down, controller } = practiceSession()
  const now = vi.spyOn(performance, 'now').mockReturnValue(140)
  try {
    clock.time = 1.04
    const press = vi.spyOn(game.judge, 'press')
    const event = source === 'keyboard' ? new KeyboardEvent('keydown', { code: 'KeyW' }) :
      Object.assign(new Event('touchstart'), { changedTouches: [{ identifier: 1, clientX: 0, clientY: -100 }] })
    Object.defineProperty(event, 'timeStamp', { value: 100 })
    ;(source === 'keyboard' ? window : canvas).dispatchEvent(event)
    expect.soft(press).toHaveBeenCalledWith(0, 1)
    expect(down).toHaveBeenCalledWith(0, source, 1)
  } finally { now.mockRestore(); controller.abort() }
})

function playSession(missSound: boolean) {
  let frame!: () => void
  const app = {
    renderer: { resize() {} }, ticker: { add(fn: () => void) { frame = fn }, remove() {} },
    stop() {}, stage: { removeChildren: () => [] },
  } as unknown as Application
  const clock = { playing: true, time: 0, sample() { return { time: this.time, loopIndex: 0 } }, pause() {} }
  const controller = new AbortController()
  const sound = { hit: vi.fn(), holdStart: vi.fn(), holdEnd: vi.fn(), stopAll: vi.fn() }
  const settings = { ...loadSettings(null, false), missSound }
  const game = session(app, document.createElement('canvas'), clock as unknown as SongClock,
    { song: 'test', level: 'normal', notes: [
      { t: 1, lane: 0, type: 'tap', kind: 'inst' },
      { t: 2, lane: 2, type: 'tap', kind: 'inst' },
    ] }, settings, controller.signal, 'keyboard', vi.fn(), undefined, undefined, undefined, sound as never)
  return { game, clock, frame, sound, controller, settings }
}

it.each([[false, 0], [true, 1]])('漏打音效設為 %s：沒按就滑過的音符出聲 %i 次', (missSound, times) => {
  const { clock, frame, sound, controller } = playSession(missSound)
  try {
    clock.time = 1.5
    frame()
    expect(sound.hit.mock.calls.filter(([, grade]) => grade === 'miss')).toHaveLength(times)
  } finally { controller.abort() }
})

it('漏打音效關掉時，按到的音符照常出聲', () => {
  const { game, clock, frame, sound, controller } = playSession(false)
  try {
    clock.time = 2
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyD' }))
    expect(sound.hit).toHaveBeenCalledTimes(1)
    expect(sound.hit.mock.calls[0][0]).toBe(2)
    expect(sound.hit.mock.calls[0][1]).not.toBe('miss')
    frame()
    expect(game.judge.score().grades.miss).toBe(1)
    expect(sound.hit.mock.calls.some(([, grade]) => grade === 'miss')).toBe(false)
  } finally { controller.abort() }
})

it('音符速度照設定換成飛行秒數，練習頁改了下一幀就生效', () => {
  const { game, frame, controller, settings } = playSession(false)
  try {
    frame()
    expect(game.stage.render).toHaveBeenLastCalledWith(expect.any(Array), 0, 0.9)
    settings.noteSpeed = 10
    frame()
    expect(game.stage.render).toHaveBeenLastCalledWith(expect.any(Array), 0, 0.5)
    settings.noteSpeed = 1
    frame()
    expect(game.stage.render).toHaveBeenLastCalledWith(expect.any(Array), 0, 1.4)
  } finally { controller.abort() }
})
