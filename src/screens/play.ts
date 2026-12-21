import { Application } from 'pixi.js'
import { autoPauseOnHidden, SongClock } from '../audio/clock'
import type { Chart } from '../core/chart'
import { Judge, type JudgeEvent } from '../core/judge'
import { phraseGlyphs } from '../core/lexicon'
import { attachKeyboard } from '../input/keyboard'
import { attachTouch } from '../input/touch'
import { stageGeometry } from '../render/geometry'
import { Stage } from '../render/stage'
import type { Settings } from '../settings'
import { read, type ListedSong } from '../songs'
import { back, button } from './select'

let renderer: Promise<Application> | undefined
async function init(canvas: HTMLCanvasElement) {
  const app = new Application()
  await app.init({ canvas, antialias: true, autoDensity: true,
    resolution: Math.min(devicePixelRatio, 2), autoStart: false })
  return app
}

export async function play(root: HTMLElement, canvas: HTMLCanvasElement, ctx: AudioContext,
  song: ListedSong, level: Chart['level'], settings: Settings, signal: AbortSignal,
  restart: () => void, device: keyof Settings['offset']) {
  const [app, buffer, chart] = await Promise.all([
    renderer ??= init(canvas),
    read(song.dir + '/' + song.audio).then(r => r.arrayBuffer()).then(data => ctx.decodeAudioData(data)),
    read(song.dir + '/' + level + '.json').then(r => r.json() as Promise<Chart>),
  ])
  if (signal.aborted) return
  const clock = new SongClock(ctx, buffer)
  const judge = new Judge(chart.notes)
  const stage = new Stage(app, settings.theme)
  function resize() {
    app.renderer.resize(innerWidth, innerHeight)
    stage.layout(innerWidth, innerHeight)
  }
  resize()
  window.addEventListener('resize', resize, { signal })
  canvas.classList.add('playing')
  const pause = button('暫停', () => {
    if (clock.playing) {
      clock.pause()
      paused()
    }
  })
  pause.id = 'pause'
  function resume() {
    root.replaceChildren(pause)
    canvas.focus()
    void ctx.resume()
    clock.play()
    app.start()
  }
  function menu(text: string, canResume: boolean) {
    app.stop()
    const dialog = document.createElement('dialog')
    dialog.open = true
    const title = document.createElement('p')
    title.textContent = text
    dialog.append(title)
    if (canResume) dialog.append(button('繼續', resume))
    dialog.append(button('重來', restart), back())
    root.replaceChildren(dialog)
  }
  function paused() { menu('已暫停', true) }
  window.addEventListener('keydown', e => {
    if (e.code === 'Escape' && !e.repeat) pause.click()
  }, { signal })
  clock.onEnded = () => {
    judge.tick(Infinity)
    const { grades: g, maxCombo, accuracy } = judge.score()
    menu(`完美 ${g.perfect}　良好 ${g.great}　可 ${g.good}　失誤 ${g.miss}　最大連擊 ${maxCombo}　準確率 ${(accuracy * 100).toFixed(2)}％`, false)
  }

  function feedback(result: JudgeEvent | null) {
    if (!result) return
    const { note, grade } = result
    stage.flash(note.lane, grade)
    stage.writeStroke(note, grade === 'miss')
  }
  function judgeTime() { return clock.time - settings.offset[device].judge / 1000 }
  function handlers(source: typeof device) {
    function input(action: 'press' | 'release', lane: number) {
      if (!clock.playing) return
      device = source
      feedback(judge[action](lane, judgeTime()))
    }
    return { down: (lane: number) => input('press', lane), up: (lane: number) => input('release', lane) }
  }
  const detach = [
    attachKeyboard(window, () => settings.keys, handlers('keyboard')),
    attachTouch(canvas, () => stageGeometry(innerWidth, innerHeight), handlers('touch')),
    autoPauseOnHidden(document, clock, paused),
  ]
  let line = 0
  function frame() {
    if (!clock.playing) return
    judge.tick(judgeTime()).forEach(feedback)
    const time = clock.time - settings.offset[device].visual / 1000
    stage.render(chart.notes, time, 0.9)
    if (line < song.lines.length && time >= song.lines[line].t1) {
      const syllables = chart.notes.filter(n => n.line === line && n.syl).map(n => n.syl!)
      if (syllables.length) stage.showLineGlyph(phraseGlyphs(syllables))
      line++
    }
  }
  app.ticker.add(frame)
  signal.addEventListener('abort', () => {
    clock.onEnded = undefined
    clock.pause()
    app.stop()
    app.ticker.remove(frame)
    detach.forEach(fn => fn())
    app.stage.removeChildren().forEach(child => child.destroy({ children: true }))
    canvas.classList.remove('playing')
  }, { once: true })
  if (document.hidden) paused()
  else resume()
}
