// @vitest-environment jsdom
import { expect, it, vi } from 'vitest'
import type { Application } from 'pixi.js'
import type { SongClock } from '../src/audio/clock'
import { session } from '../src/screens/session'
import { loadSettings } from '../src/settings'

vi.mock('pixi.js', () => ({}))
vi.mock('../src/render/stage', () => ({
  Stage: class { destroy() {} layout() {} flash() {} writeStroke() {} },
}))

it('背景暫停立即結束長按，繼續後須重新按鍵', () => {
  const app = {
    renderer: { resize() {} }, ticker: { add() {}, remove() {} },
    stop() {}, stage: { removeChildren: () => [] },
  } as unknown as Application
  const clock = { playing: true, time: 1, pause() { this.playing = false } }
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
