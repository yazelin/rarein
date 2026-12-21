// @vitest-environment jsdom
import { expect, it, vi } from 'vitest'
import type { Application } from 'pixi.js'
import type { SongClock } from '../src/audio/clock'
import { Backdrop } from '../src/render/backdrop'
import type { LiveInk } from '../src/render/liveInk'
import { session, visualTime } from '../src/screens/session'
import { loadSettings } from '../src/settings'

const stage = vi.hoisted(() => ({ renders: [] as number[], live: [] as boolean[] }))
vi.mock('pixi.js', () => ({}))
vi.mock('../src/render/stage', () => ({
  Stage: class {
    render(_n: unknown, time: number) { stage.renders.push(time) }
    setLive(on: boolean) { stage.live.push(on) }
    setBeat() {} destroy() {} layout() { return { cx: 1, cy: 1, radius: 1 } } flash() {} writeStroke() {}
  },
}))

function fakeInk() {
  return { canvas: document.createElement('canvas'), frame: vi.fn(), resize: vi.fn(), setBox: vi.fn(), setClear: vi.fn(), setMask: vi.fn(),
    inject: vi.fn(), dispose: vi.fn(), setSize: vi.fn() } as unknown as LiveInk & { frame: ReturnType<typeof vi.fn>; dispose: ReturnType<typeof vi.fn> }
}

function runSession(backdrop: unknown, settings = loadSettings(null, false)) {
  let frame = () => {}
  const app = { renderer: { resize() {} }, ticker: { add: (f: () => void) => { frame = f }, remove() {} }, stop() {}, stage: { removeChildren: () => [] } } as unknown as Application
  const clock = { playing: true, time: 10, sample() { return { time: this.time, loopIndex: 0 } }, pause() {} }
  const controller = new AbortController()
  session(app, document.createElement('canvas'), clock as unknown as SongClock, { song: 't', level: 'hard', notes: [] },
    settings, controller.signal, 'keyboard', vi.fn(), undefined, undefined, backdrop as never)
  return { frame: () => frame(), clock, settings, controller }
}

it('背景用的時間與音符繪製時間相同，兩者都扣掉視覺偏移', () => {
  stage.renders.length = 0
  const settings = loadSettings(null, false)
  settings.offset.keyboard.visual = 150
  const beats: number[] = []
  const run = runSession({ active: true, layout() {}, hit() {}, beatAt: (t: number) => { beats.push(t); return { pulse: 0, down: false, chorus: 0 } } }, settings)
  run.frame()
  const forBackdrop = visualTime(run.clock.time, settings, 'keyboard')
  expect(stage.renders.at(-1)).toBeCloseTo(9.85, 9)
  expect(stage.renders.at(-1)).toBe(forBackdrop)
  // 判定點的拍子也用同一個畫面時間算（音樂時鐘扣掉畫面偏移）。
  expect(beats.at(-1)).toBe(forBackdrop)
  run.controller.abort()
})

it('活墨層丟失時 Stage 退回自畫紙面與八角環，恢復後再切回', () => {
  stage.live.length = 0
  const backdrop = { active: true, layout() {}, hit() {}, beatAt: () => ({ pulse: 0, down: false, chorus: 0 }) }
  const run = runSession(backdrop)
  run.frame()
  backdrop.active = false
  run.frame()
  backdrop.active = true
  run.frame()
  expect(stage.live.slice(-3)).toEqual([true, false, true])
  run.controller.abort()
})

it('Backdrop：context 丟失變為非活墨，還原後重建；分頁隱藏不畫', () => {
  const inks: ReturnType<typeof fakeInk>[] = []
  const handlers: { lost: () => void; restored: () => void }[] = []
  const backdrop = new Backdrop(document.body, 'dark', false, (_host, lost, restored) => {
    const ink = fakeInk(); inks.push(ink); handlers.push({ lost, restored }); return ink
  })
  expect(backdrop.active).toBe(true)
  backdrop.layout(800, 600, 400, 300, 200)
  backdrop.tick(16)
  expect(inks[0].frame).toHaveBeenCalledTimes(1)
  const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true)
  backdrop.tick(32)
  expect(inks[0].frame).toHaveBeenCalledTimes(1)
  hidden.mockRestore()
  handlers[0].lost()
  expect(backdrop.active).toBe(false)
  backdrop.tick(48)
  expect(inks[0].frame).toHaveBeenCalledTimes(1)
  handlers[0].restored()
  expect(inks[0].dispose).toHaveBeenCalled()
  expect(inks).toHaveLength(2)
  expect(backdrop.active).toBe(true)
  expect(inks[1].resize).toHaveBeenCalled()
  backdrop.dispose()
  expect(inks[1].dispose).toHaveBeenCalled()
})

it('切歌後遲到的能量資料不覆蓋目前歌曲',async()=>{
  const backdrop = new Backdrop(document.body,'dark',false,()=>fakeInk())
  let finish!: (r:Response)=>void
  const pending = new Promise<Response>(resolve=>{ finish=resolve })
  vi.stubGlobal('fetch',vi.fn().mockReturnValueOnce(pending).mockResolvedValueOnce(Response.json({bpm:120})))
  try {
    const first = backdrop.load('old')
    await backdrop.load('new')
    finish(Response.json({bpm:156}))
    await first
    expect(backdrop.energy?.bpm).toBe(120)
  } finally {
    vi.unstubAllGlobals()
    backdrop.dispose()
  }
})
