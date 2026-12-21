import { Application } from 'pixi.js'
import { autoPauseOnHidden, SongClock } from '../audio/clock'
import type { Chart } from '../core/chart'
import { Judge, type JudgeEvent } from '../core/judge'
import { attachKeyboard } from '../input/keyboard'
import { attachTouch, laneAt } from '../input/touch'
import { stageGeometry } from '../render/geometry'
import type { Backdrop } from '../render/backdrop'
import type { HitSound } from '../audio/hitsound'
import { Stage } from '../render/stage'
import type { Settings } from '../settings'

let renderer: Promise<Application> | undefined
export function rendererFor(canvas: HTMLCanvasElement) { return renderer ??= init(canvas) }

async function init(canvas: HTMLCanvasElement) {
  const app = new Application()
  await app.init({ canvas, antialias: true, autoDensity: true, backgroundAlpha: 0,
    resolution: Math.min(devicePixelRatio, 2), autoStart: false })
  return app
}

type Device = keyof Settings['offset']
type Practice = { down(lane: number, device: Device, time?: number): void; /** 為 true 時不在按下瞬間自動閃「完美」，只顯示真正的判定。 */ silent?: boolean }

/** 音符、HUD 與背景共用的畫面時間：歌曲時間扣掉視覺偏移。 */
export const visualTime = (raw: number, settings: Settings, device: keyof Settings['offset']) => raw - settings.offset[device].visual / 1000

export function session(app: Application, canvas: HTMLCanvasElement, clock: SongClock,
  chart: Chart, settings: Settings, signal: AbortSignal, device: Device,
  paused: () => void, onFrame?: (stage: Stage, time: number) => void, practice?: Practice, backdrop?: Backdrop, sound?: HitSound) {
  let judge = new Judge(chart.notes)
  const stage = new Stage(app, settings.theme)
  if (backdrop?.active) stage.setLive(true)
  function resize() {
    const w = practice ? canvas.clientWidth : innerWidth
    const h = practice ? canvas.clientHeight : innerHeight
    app.renderer.resize(w, h)
    const g = stage.layout(w, h)
    backdrop?.layout(w, h, g.cx, g.cy, g.radius)
  }
  canvas.classList.add('playing')
  resize()
  window.addEventListener('resize', resize, { signal })

  function geometry() {
    const { left, top, width, height } = canvas.getBoundingClientRect()
    const g = stageGeometry(width, height)
    return { ...g, cx: left + g.cx, cy: top + g.cy }
  }
  function feedback(result: JudgeEvent | null, via: 'press' | 'release' | 'tick' = 'tick') {
    if (!result) return
    const { note, grade } = result
    if (sound && !practice) {
      // 音效在按下的當下播，不等畫面；練習頁另在按下時播，不經判定。
      if (via === 'press') {
        sound.hit(note.lane, grade)
        if (note.type === 'hold' && grade !== 'miss') sound.holdStart(note.lane)
      } else if (via === 'release') {
        if (note.type === 'hold') sound.holdEnd(note.lane, grade !== 'miss')
      } else if (via === 'tick') {
        if (grade === 'miss') sound.hit(note.lane, 'miss')
        if (note.type === 'hold') sound.holdEnd(note.lane, grade !== 'miss')
      }
    }
    stage.flash(note.lane, grade)
    backdrop?.hit(note.lane, grade)
    stage.writeStroke(note, grade === 'miss')
  }
  let loopIndex = 0
  function songTime(timeStamp?: number) {
    const { time, loopIndex: currentLoop } = clock.sample()
    if (practice && currentLoop !== loopIndex) {
      judge = new Judge(chart.notes)
      loopIndex = currentLoop
    }
    // 舊版瀏覽器可能使用 Unix 時間，這時沿用目前的歌曲時間。
    const delay = timeStamp === undefined ? 0 : Math.max(0, performance.now() - timeStamp)
    return time - delay / 1000
  }
  function judgeTime(time = songTime()) { return time - settings.offset[device].judge / 1000 }
  const held = new Set<number>()
  function finishPause() {
    const time = judgeTime()
    for (const lane of held) feedback(judge.release(lane, time), 'release')
    held.clear()
    sound?.stopAll()
    paused()
  }
  function pausePlayback() {
    clock.pause()
    finishPause()
  }
  function handlers(source: typeof device) {
    function input(action: 'press' | 'release', lane: number, stamp?: number) {
      const playing = clock.playing
      if (!playing && !practice) return
      device = source
      const raw = playing ? songTime(stamp) : undefined
      if (practice && action === 'press') {
        if (!practice.silent) { stage.flash(lane, 'perfect'); sound?.hit(lane, 'perfect') }
        practice.down(lane, source, raw)
      }
      if (playing) {
        if (action === 'press') held.add(lane)
        else held.delete(lane)
        const time = judgeTime(raw)
        const result = judge[action](lane, time)
        if (action === 'release' && !result) sound?.holdEnd(lane, false)
        feedback(result, action)
      }
    }
    return { down: (lane: number, stamp?: number) => input('press', lane, stamp),
      up: (lane: number, stamp?: number) => input('release', lane, stamp) }
  }
  const detach = [
    attachKeyboard(window, () => settings.keys, handlers('keyboard')),
    attachTouch(canvas, geometry, handlers('touch')),
    autoPauseOnHidden(document, clock, finishPause),
  ]
  function frame() {
    if (!clock.playing) {
      if (practice) stage.render([], performance.now() / 1000, 0.9)
      return
    }
    const raw = songTime()
    const now = judgeTime(raw)
    judge.tick(now).forEach(result => feedback(result))
    const time = visualTime(raw, settings, device)
    if (backdrop) stage.setLive(backdrop.active)
    if (backdrop) stage.setBeat(backdrop.pulseValue, backdrop.chorusValue)
    stage.render(chart.notes.filter(note => !judge.hasHit(note)), time, 0.9)
    onFrame?.(stage, time)
  }
  if (practice) {
    const mouse = handlers('keyboard')
    let lane: number | undefined
    canvas.addEventListener('pointerdown', e => {
      if (e.pointerType !== 'mouse' || e.button !== 0) return
      const { cx, cy, centerRadius } = geometry()
      lane = laneAt(e.clientX, e.clientY, cx, cy, centerRadius)
      canvas.setPointerCapture(e.pointerId)
      mouse.down(lane, e.timeStamp)
    }, { signal })
    canvas.addEventListener('lostpointercapture', e => {
      if (lane !== undefined) mouse.up(lane, e.timeStamp)
      lane = undefined
    }, { signal })
  }
  app.ticker.add(frame)
  signal.addEventListener('abort', () => {
    clock.onEnded = undefined
    clock.pause()
    app.stop()
    app.ticker.remove(frame)
    detach.forEach(fn => fn())
    sound?.stopAll()
    stage.destroy()
    app.stage.removeChildren().forEach(child => child.destroy({ children: true }))
    canvas.classList.remove('playing')
    if (practice) {
      canvas.style.removeProperty('width')
      canvas.style.removeProperty('height')
    }
  }, { once: true })
  return { stage, pausePlayback, get judge() { return judge } }
}
