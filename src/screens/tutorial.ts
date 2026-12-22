import { SongClock } from '../audio/clock'
import { HitSound } from '../audio/hitsound'
import { drumLoop } from '../audio/metronome'
import type { Chart } from '../core/chart'
import type { JudgeEvent } from '../core/judge'
import { demoEvents, GRADE_NAME, LESSON_APPROACH, LESSON_BARS, LESSON_BEAT, LESSONS, Streak, type Device } from '../core/lesson'
import { lessonApproach, type Settings } from '../settings'
import { createPad } from '../ui/pad'
import { markTutorialDone } from '../ui/tutorialState'
import { button } from './select'
import { rendererFor, session } from './session'

type Mode = 'demo' | 'try' | 'done'
const coarseOnly = () => matchMedia('(pointer: coarse)').matches && !matchMedia('(any-pointer: fine)').matches

/**
 * 教學關：一關教一種操作。先由程式示範（音符飛到位置、示意圖亮起對應的鍵或手指），
 * 再讓玩家自己做到連續達標才進下一關。判定與音符外觀全部走遊戲本身的 Stage 與 Judge，
 * 節奏用合成鼓點，固定慢速。
 */
export async function tutorial(root: HTMLElement, canvas: HTMLCanvasElement, ctx: AudioContext,
  settings: Settings, signal: AbortSignal, device: keyof Settings['offset']) {
  const app = await rendererFor(canvas)
  if (signal.aborted) return
  const clock = new SongClock(ctx, drumLoop(ctx, LESSON_BEAT, LESSON_BARS), true)
  const chart: Chart = { song: 'tutorial', level: 'hard', notes: [] }
  const sound = new HitSound(ctx, () => settings.hitVolume)
  const pad = createPad()
  let dev: Device = coarseOnly() ? 'touch' : device
  let idx = 0, mode: Mode = 'demo', paused = false, lastLoop = 0, cursor = 0, finished = false
  let streak = new Streak(1, 'great')
  let demo = demoEvents([])
  let lastResult = ''

  root.innerHTML = `<style>
      canvas.playing { width: calc(100% - var(--tw) - 24px) !important; height: 100% !important }
      @media (max-aspect-ratio: 5/4) { canvas.playing { width: 100% !important; height: calc(100% - var(--th) - 12px) !important } }
    </style>
    <section id="tutorial" aria-live="polite">
      <p class="tut-step"></p><h2></h2>
      <p class="tut-body"></p><p class="tut-look"></p>
      <div class="tut-row"><div class="tut-pad"></div>
        <div class="tut-meter"><div class="tut-dots" aria-hidden="true"></div><p class="tut-result"></p></div></div>
      <div class="actions"></div>
    </section>`
  const q = (s: string) => root.querySelector<HTMLElement>(s)!
  q('.tut-pad').append(pad.el)
  const keyNames = () => settings.keys.map(code => code.replace(/^(Key|Digit|Numpad)/, ''))

  function applyDevice() {
    pad.setKeys(dev === 'touch' ? null : settings.keys)
    live.stage.setKeyHints(dev === 'touch' ? null : keyNames())
    root.dataset.device = dev
    if (!finished) renderText()
  }
  const setDevice = (next: Device) => { if (next !== dev) { dev = next; applyDevice() } }
  window.addEventListener('keydown', e => { if (e.code !== 'Escape' && !e.ctrlKey && !e.metaKey) setDevice('keyboard') }, { signal })
  window.addEventListener('pointerdown', e => { if (e.pointerType === 'touch') setDevice('touch') }, { signal })
  window.addEventListener('keydown', e => { if (e.code === 'Escape' && !e.repeat) location.hash = '#/' }, { signal })

  const label = (min: string) => min === 'good' ? '「可」以上' : '「良好」以上'
  function renderText() {
    const lesson = LESSONS[idx]
    q('.tut-step').textContent = `${idx + 1}／${LESSONS.length}　${lesson.hint}`
    q('h2').textContent = lesson.title
    q('.tut-body').textContent = lesson.body[dev](settings.keys.map(code => code.replace(/^(Key|Digit|Numpad)/, '')))
    q('.tut-look').textContent = lesson.look
    const result = q('.tut-result')
    result.dataset.state = mode === 'done' ? 'ok' : ''
    if (paused) result.textContent = '已暫停。'
    else if (mode === 'demo') result.textContent = '先看示範：亮起的位置就是要按的地方。'
    else if (mode === 'done') result.textContent = '過關！'
    else result.textContent = lastResult || `輪到你：連續 ${lesson.need} 次${label(lesson.min)}。`
    q('.tut-dots').replaceChildren(...Array.from({ length: lesson.need }, (_, i) => {
      const dot = document.createElement('i')
      dot.className = i < streak.count || mode === 'done' ? 'on' : ''
      return dot
    }))
    q('.tut-dots').dataset.count = String(mode === 'done' ? lesson.need : streak.count)
    renderActions()
  }
  function renderActions() {
    const leave = button('離開教學', () => { location.hash = '#/' }, 'quiet')
    const skip = button('略過這一關', () => next(), 'quiet')
    const last = idx + 1 >= LESSONS.length
    const list: HTMLElement[] = []
    if (paused) list.push(button('繼續', () => { paused = false; void ctx.resume(); clock.play(); renderText() }, 'seal'))
    if (mode === 'done') list.push(button(last ? '完成教學' : '下一關', () => next(), 'seal'), button('再練一次', () => start(idx, false), 'quiet'))
    else if (mode === 'demo') list.push(button('直接練習', () => { live.reset(); clock.play(0); toTry() }), skip)
    else list.push(button('重看示範', () => start(idx, true), 'quiet'), skip)
    list.push(leave)
    q('.actions').replaceChildren(...list)
  }

  function start(i: number, withDemo: boolean) {
    idx = i
    finished = false
    paused = false
    lastResult = ''
    chart.notes.splice(0, chart.notes.length, ...LESSONS[i].notes)
    const lesson = LESSONS[i]
    streak = new Streak(lesson.need, lesson.min)
    demo = demoEvents(chart.notes)
    cursor = 0
    pad.clear()
    live.reset()
    clock.play(0)
    lastLoop = 0
    mode = withDemo ? 'demo' : 'try'
    void ctx.resume()
    renderText()
  }
  function toTry() {
    mode = 'try'
    lastLoop = clock.sample().loopIndex
    streak.reset()
    lastResult = ''
    pad.clear()
    renderText()
  }
  function next() {
    if (idx + 1 >= LESSONS.length) finish()
    else start(idx + 1, true)
  }
  function finish() {
    finished = true
    markTutorialDone()
    clock.pause()
    pad.clear()
    chart.notes.splice(0, chart.notes.length)
    q('.tut-step').textContent = '教學完成'
    q('h2').textContent = '準備好了'
    q('.tut-body').textContent = '八個角、中央、墨點與墨文、長按、同時按、滑動、否定記號與判定，這就是全部的操作。'
    q('.tut-look').textContent = '覺得判定偏早或偏晚，到「練習與設定」校準。'
    q('.tut-result').textContent = ''
    q('.tut-dots').replaceChildren()
    q('.actions').replaceChildren(
      button('回選歌開始遊玩', () => { location.hash = '#/' }, 'seal'),
      button('練習與設定', () => { location.hash = '#/practice' }, 'quiet'),
      button('再練一次', () => start(0, true), 'quiet'))
  }

  /** 玩家與示範走同一套音效回饋。 */
  function onJudged({ note, grade }: JudgeEvent, via: 'press' | 'release' | 'tick') {
    if (via === 'press') {
      sound.hit(note.lane, grade)
      if (note.type === 'hold' && grade !== 'miss') sound.holdStart(note.lane)
    } else if (via === 'release') {
      if (note.type === 'hold') sound.holdEnd(note.lane, grade !== 'miss')
    } else {
      if (grade === 'miss') sound.hit(note.lane, 'miss')
      if (note.type === 'hold') sound.holdEnd(note.lane, grade !== 'miss')
    }
  }
  function onResult(event: JudgeEvent) {
    if (mode !== 'try') return
    const { final, passed } = streak.push(event)
    if (!final) return
    const ms = Math.round(event.delta * 1000)
    lastResult = GRADE_NAME[event.grade] + (event.grade === 'miss' ? '' : ms === 0 ? '　準拍' : `　${ms < 0 ? '早' : '晚'} ${Math.abs(ms)} 毫秒`)
    if (passed) {
      mode = 'done'
      clock.pause()
      pad.clear()
    }
    renderText()
    q('.tut-result').dataset.grade = event.grade
  }

  const live = session(app, canvas, clock, chart, settings, signal, device, () => {
    // 分頁切走或鎖螢幕後暫停，回來從暫停處按繼續。
    if (mode === 'done' || finished) return
    paused = true
    pad.clear()
    renderText()
  }, () => {
    const loop = clock.sample().loopIndex
    if (mode === 'demo') {
      if (loop > lastLoop) { toTry(); return }
      // 示範：到了譜面時間就替玩家按放，示意圖同步亮起。
      const now = clock.time - settings.offset[dev].judge / 1000
      while (cursor < demo.length && demo[cursor].t <= now) {
        const e = demo[cursor++]
        live.feed(e.on ? 'press' : 'release', e.lane, e.t)
        pad.light(e.lane, e.on)
      }
    } else if (mode === 'try' && loop !== lastLoop) {
      lastLoop = loop
      streak.reset()
      lastResult = '這一輪再來一次。'
      renderText()
    }
  }, {
    down(lane) {
      pad.light(lane, true)
      setTimeout(() => { if (mode !== 'demo') pad.light(lane, false) }, 160)
    },
    silent: true,
    // 教學比正式遊戲慢；玩家調了音符速度時照同樣比例加快或放慢。
    approach: lessonApproach(LESSON_APPROACH, settings.noteSpeed),
    get accepts() { return mode !== 'demo' && !paused && !finished },
    judged(event, via) { onJudged(event, via); onResult(event) },
  }, undefined, sound)
  applyDevice()
  app.start()
  start(0, true)
}
