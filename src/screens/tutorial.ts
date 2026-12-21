import { SongClock } from '../audio/clock'
import { drumLoop } from '../audio/metronome'
import type { Chart, Note } from '../core/chart'
import type { Settings } from '../settings'
import { markTutorialDone } from '../ui/tutorialState'
import { rendererFor, session } from './session'
import { button } from './select'

const bpm = 120
const beat = 60 / bpm
const bars = 4
const loopEnd = bars * 4 * beat

const tap = (b: number, lane: number): Note => ({ t: b * beat, lane, type: 'tap', kind: lane === 8 ? 'drum' : 'inst' })
const hold = (b: number, lane: number, len: number): Note => ({ t: b * beat, lane, type: 'hold', len: len * beat, kind: 'inst' })
const slide = (b: number, path: number[], len: number): Note => ({ t: b * beat, lane: path[0], type: 'slide', path, len: len * beat, kind: 'inst' })

type Step = { title: string; body: string; hint: string; notes: Note[] }
export const STEPS: Step[] = [
  { title: '八個角，八個鍵', hint: '點與角',
    body: '墨點會從中心飛向八個角。落在角上的小圈那一刻，按下旁邊標示的鍵。',
    notes: [0, 1, 2, 3, 4, 5, 6, 7].map((lane, i) => tap(2 + i, lane)) },
  { title: '中央的墨環', hint: '中央 S',
    body: '外圍的墨環會向中央縮攏。縮到中央圓圈時，按中央的鍵。',
    notes: [2, 4, 6, 8, 10, 12].map(b => tap(b, 8)) },
  { title: '按住不放', hint: '長按',
    body: '墨痕拖出長長的尾巴時，在起點按下並按住，直到墨痕走完再放開。',
    notes: [hold(2, 0, 2), hold(7, 4, 2), hold(12, 6, 2)] },
  { title: '朱紅相連，同時按', hint: '同時按',
    body: '兩個音符被朱紅的一筆連起來，代表要一起按。連到中央時，朱紅會從角穿過中央，要和中央的鍵一起按。',
    notes: [tap(2, 0), tap(2, 4), tap(4, 2), tap(4, 6), tap(7, 1), tap(7, 8), tap(10, 5), tap(10, 8), tap(12, 3), tap(12, 7)] },
  { title: '滑動', hint: '滑動',
    body: '起點有一圈朱紅，路線先以淡墨的點線預告。起點按下後，跟著濃墨依序按過每個角，每個角在墨走到時按。',
    notes: [slide(2, [0, 1, 2], 2), slide(7, [4, 5, 6], 2), slide(11, [6, 7, 0], 2)] },
]

/** 教學關：用跟拍音檔循環播放每一種操作，沒有失誤就進下一關；卡住時可以略過。 */
export async function tutorial(root: HTMLElement, canvas: HTMLCanvasElement, ctx: AudioContext,
  settings: Settings, signal: AbortSignal, device: keyof Settings['offset']) {
  const app = await rendererFor(canvas)
  if (signal.aborted) return
  const clock = new SongClock(ctx, drumLoop(ctx, beat, bars), true)
  const chart: Chart = { song: 'tutorial', level: 'normal', notes: [...STEPS[0].notes] }
  const keyName = (lane: number) => settings.keys[lane].replace(/^(Key|Digit|Numpad)/, '')
  root.innerHTML = `<style>canvas.playing { width: 100% !important; height: 100% !important }</style>
    <section id="tutorial" aria-live="polite">
    <p class="tut-step"></p><h2></h2><p class="tut-body"></p>
    <p class="tut-result"></p><div class="actions"></div></section>`
  const q = (s: string) => root.querySelector<HTMLElement>(s)!
  const actions = q('.actions')
  let step = 0, tries = 0, evaluated = false
  const skip = button('略過這一關', () => advance(true), 'quiet')
  const leave = button('離開教學', () => { location.hash = '#/' }, 'quiet')
  function render() {
    const s = STEPS[step]
    q('.tut-step').textContent = `${step + 1}／${STEPS.length}　${s.hint}`
    q('h2').textContent = s.title
    q('.tut-body').textContent = s.body
    q('.tut-result').textContent = '跟著節拍試試看。'
    q('.tut-result').dataset.state = ''
    actions.replaceChildren(skip, leave)
  }
  function finish() {
    markTutorialDone()
    q('.tut-step').textContent = '教學完成'
    q('h2').textContent = '準備好了'
    q('.tut-body').textContent = '八個角、中央、長按、同時按與滑動，這就是全部的操作。覺得判定偏早或偏晚，可以到「練習與設定」調整。'
    q('.tut-result').textContent = ''
    clock.pause()
    actions.replaceChildren(button('回選歌開始遊玩', () => { location.hash = '#/' }, 'seal'),
      button('再練一次', () => { step = 0; tries = 0; chart.notes.splice(0, chart.notes.length, ...STEPS[0].notes); render(); clock.play(0) }, 'quiet'))
  }
  function advance(skipped = false) {
    if (step + 1 >= STEPS.length) { finish(); return }
    step++
    tries = 0
    chart.notes.splice(0, chart.notes.length, ...STEPS[step].notes)
    render()
    void skipped
  }
  const live = session(app, canvas, clock, chart, settings, signal, device, () => {}, (_stage, time) => {
    // 一輪結束前評估：全部命中就進下一關，否則留在同一關再來一輪。
    if (time < loopEnd - 1.2) evaluated = false
    if (time >= loopEnd - 1.0 && !evaluated && chart.notes.length) {
      evaluated = true
      const g = live.judge.score().grades
      if (g.miss === 0 && g.perfect + g.great + g.good === chart.notes.length) {
        q('.tut-result').textContent = '全部命中。'
        q('.tut-result').dataset.state = 'ok'
        setTimeout(() => { if (!signal.aborted) advance() }, 0)
      } else {
        tries++
        q('.tut-result').textContent = tries >= 2 ? `漏了 ${g.miss} 個。再看一次示範，或略過這一關。` : `漏了 ${g.miss} 個，再來一輪。`
        q('.tut-result').dataset.state = 'retry'
      }
    }
  }, { down() {}, silent: true })
  live.stage.setKeyHints(Array.from({ length: 9 }, (_, lane) => keyName(lane)))
  app.start()
  render()
  void ctx.resume()
  clock.play()
  window.addEventListener('keydown', e => { if (e.code === 'Escape' && !e.repeat) location.hash = '#/' }, { signal })
}
