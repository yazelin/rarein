import { Application } from 'pixi.js'
import { autoPauseOnHidden, SongClock } from '../audio/clock'
import { inkGlyphs, type Chart } from '../core/chart'
import { Judge, type JudgeEvent } from '../core/judge'
import { attachKeyboard } from '../input/keyboard'
import { attachTouch, laneAt } from '../input/touch'
import { stageGeometry } from '../render/geometry'
import type { Backdrop } from '../render/backdrop'
import type { HitSound } from '../audio/hitsound'
import { Stage } from '../render/stage'
import { approachSeconds, motionScale, noteScale, type Settings } from '../settings'

let renderer: Promise<Application> | undefined
export function rendererFor(canvas: HTMLCanvasElement) { return renderer ??= init(canvas) }

async function init(canvas: HTMLCanvasElement) {
  const app = new Application()
  await app.init({ canvas, antialias: true, autoDensity: true, backgroundAlpha: 0,
    resolution: Math.min(devicePixelRatio, 2), autoStart: false })
  return app
}

type Device = keyof Settings['offset']
type Practice = {
  down(lane: number, device: Device, time?: number): void
  /** 為 true 時不在按下瞬間自動閃「完美」，只顯示真正的判定。 */
  silent?: boolean
  /** 音符飛到判定點的秒數，預設照設定的音符速度（第 6 段是 0.9 秒）。教學放慢用。 */
  approach?: number
  /** 為 false 時忽略玩家輸入（示範中）。每次輸入都會重新讀取。 */
  accepts?: boolean
  /** 為 true 時不判定也不記失誤，音符照常飛過判定點（畫面校準用）。 */
  idle?: boolean
  /** 為 true 時由程式自動演奏（feed）：玩家按鍵只通知 down，不進判定。 */
  auto?: boolean
  /** 每一個判定結果（含長按、滑動的起點與結尾）。 */
  judged?(event: JudgeEvent, via: 'press' | 'release' | 'tick'): void
}

/** 音符、HUD 與背景共用的畫面時間：歌曲時間扣掉視覺偏移。 */
export const visualTime = (raw: number, settings: Settings, device: keyof Settings['offset']) => raw - settings.offset[device].visual / 1000

export function session(app: Application, canvas: HTMLCanvasElement, clock: SongClock,
  chart: Chart, settings: Settings, signal: AbortSignal, device: Device,
  paused: () => void, onFrame?: (stage: Stage, time: number) => void, practice?: Practice, backdrop?: Backdrop, sound?: HitSound) {
  let judge = new Judge(chart.notes)
  const stage = new Stage(app, settings.theme)
  stage.inkGlyphs = inkGlyphs(chart)
  /** 音符大小、樣式與速度每幀照設定（練習頁改了馬上看得到）。 */
  function look() {
    stage.noteScale = noteScale(settings.noteSize)
    stage.noteStyle = settings.noteStyle
    stage.noteNear = settings.noteNear
    return practice?.approach ?? approachSeconds(settings.noteSpeed)
  }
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
  function stepFeedback(_note: JudgeEvent['note'], _index: number, lane: number) {
    sound?.step(lane)
    stage.flash(lane, 'perfect')
  }
  judge.onStep = stepFeedback
  function feedback(result: JudgeEvent | null, via: 'press' | 'release' | 'tick' = 'tick') {
    if (!result) return
    if (result.heldStart) via = 'press'
    practice?.judged?.(result, via)
    const { note, grade, delta } = result
    if (sound && (!practice || result.heldStart)) {
      // 音效在按下的當下播，不等畫面；練習頁另在按下時播，不經判定。
      if (via === 'press') {
        sound.hit(note.lane, grade)
        if (note.type === 'hold' && grade !== 'miss') sound.holdStart(note.lane)
      } else if (via === 'release') {
        if (note.type === 'hold') sound.holdEnd(note.lane, grade !== 'miss')
      } else if (via === 'tick') {
        // 漏打（沒按就滑過）：照設定決定要不要出聲；按了但太偏的失誤在 press 分支照常出聲。
        if (grade === 'miss' && settings.missSound) sound.hit(note.lane, 'miss')
        if (note.type === 'hold') sound.holdEnd(note.lane, grade !== 'miss')
      }
    }
    stage.flash(note.lane, grade, delta)
    backdrop?.hit(note.lane, grade)
    stage.writeStroke(note, grade === 'miss')
  }
  let loopIndex = 0
  function songTime(timeStamp?: number) {
    const { time, loopIndex: currentLoop } = clock.sample()
    if (practice && currentLoop !== loopIndex) {
      judge = new Judge(chart.notes)
      judge.onStep = stepFeedback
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
      if (practice?.accepts === false) return
      const playing = clock.playing
      if (!playing && !practice) return
      device = source
      const raw = playing ? songTime(stamp) : undefined
      if (practice && action === 'press') {
        if (!practice.silent) { stage.flash(lane, 'perfect'); sound?.hit(lane, 'perfect') }
        practice.down(lane, source, raw)
      }
      if (playing && !practice?.idle && !practice?.auto) {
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
      if (practice) stage.render([], performance.now() / 1000, look())
      return
    }
    const raw = songTime()
    const now = judgeTime(raw)
    if (!practice?.idle) judge.tick(now).forEach(result => feedback(result))
    const time = visualTime(raw, settings, device)
    if (backdrop) stage.setLive(backdrop.active)
    // 拍子用這一幀的畫面時間（音樂時鐘扣掉畫面偏移）算，跟音符同一個時間。
    // 背景淡化也壓淡畫面律動（墨圈放大、角上隨拍亮）。
    if (backdrop) stage.setBeat(backdrop.beatAt(time), motionScale(settings.motion) * (1 - settings.backgroundFade))
    stage.render(chart.notes.filter(note => !judge.hasHit(note)), time, look())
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
  /** 換譜或重來時重建判定，並丟掉按住中的鍵。 */
  function reset() {
    judge = new Judge(chart.notes)
    judge.onStep = stepFeedback
    loopIndex = clock.sample().loopIndex
    held.clear()
    sound?.stopAll()
  }
  /** 以指定的譜面時間送一次按下或放開（示範用），不經偏移，結果與真人輸入走同一套回饋。 */
  function feed(action: 'press' | 'release', lane: number, time: number) {
    feedback(judge[action](lane, time), action)
  }
  /** 手動指定目前使用哪一份偏移（鍵盤或觸控），不必等到下一次輸入。 */
  function useDevice(next: Device) { device = next }
  return { stage, pausePlayback, reset, feed, useDevice, get judge() { return judge }, get device() { return device } }
}
