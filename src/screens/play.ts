import { SongClock } from '../audio/clock'
import type { Chart } from '../core/chart'
import { phraseGlyphs } from '../core/lexicon'
import type { Settings } from '../settings'
import { rendererFor, session } from './session'
import { read, type ListedSong } from '../songs'
import { back, button } from './select'

export async function play(root: HTMLElement, canvas: HTMLCanvasElement, ctx: AudioContext,
  song: ListedSong, level: Chart['level'], settings: Settings, signal: AbortSignal,
  restart: () => void, device: keyof Settings['offset']) {
  const [app, buffer, chart] = await Promise.all([
    rendererFor(canvas),
    read(song.dir + '/' + song.audio).then(r => r.arrayBuffer()).then(data => ctx.decodeAudioData(data)),
    read(song.dir + '/' + level + '.json').then(r => r.json() as Promise<Chart>),
  ])
  if (signal.aborted) return
  const clock = new SongClock(ctx, buffer)
  const pause = button('暫停', () => {
    if (clock.playing) {
      pausePlayback()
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
  function menu(text: string, canResume: boolean, detail?: HTMLElement) {
    app.stop()
    const dialog = document.createElement('dialog')
    dialog.open = true
    const title = document.createElement('h2')
    title.textContent = text
    dialog.append(title)
    if (detail) dialog.append(detail)
    const actions = document.createElement('div')
    actions.className = 'actions'
    if (canResume) actions.append(button('繼續', resume, 'seal'))
    actions.append(button('重來', restart, canResume ? undefined : 'seal'), back())
    dialog.append(actions)
    root.replaceChildren(dialog)
  }
  function paused() { menu('已暫停', true) }
  function result(g: Record<'perfect' | 'great' | 'good' | 'miss', number>, maxCombo: number, accuracy: number) {
    const box = document.createElement('div')
    const cell = (cls: string, label: string, n: number) =>
      `<div class="${cls}"><b>${n}</b><span>${label}</span></div>`
    box.innerHTML = `<div class="grades">${cell('perfect', '完美', g.perfect)}${cell('great', '良好', g.great)}${cell('good', '可', g.good)}${cell('miss', '失誤', g.miss)}</div>
      <div class="score"><span>最大連擊<br><b>${maxCombo}</b></span><span>準確率<br><b>${(accuracy * 100).toFixed(2)}％</b></span></div>`
    return box
  }
  window.addEventListener('keydown', e => {
    if (e.code === 'Escape' && !e.repeat) pause.click()
  }, { signal })
  clock.onEnded = () => {
    judge.tick(Infinity)
    const { grades: g, maxCombo, accuracy } = judge.score()
    menu('演奏結束', false, result(g, maxCombo, accuracy))
  }

  let line = 0
  const { judge, pausePlayback } = session(app, canvas, clock, chart, settings, signal, device, paused, (stage, time) => {
    if (line < song.lines.length && time >= song.lines[line].t1) {
      const syllables = chart.notes.filter(n => n.line === line && n.syl).map(n => n.syl!)
      if (syllables.length) stage.showLineGlyph(phraseGlyphs(syllables))
      line++
    }
  })
  if (document.hidden) paused()
  else resume()
}
