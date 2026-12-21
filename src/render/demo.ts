import { Application } from 'pixi.js'
import type { Note } from '../core/chart'
import { laneOf, phraseGlyphs } from '../core/lexicon'
import { Stage } from './stage'

const params = new URLSearchParams(location.search)
const app = new Application()
await app.init({ width: innerWidth, height: innerHeight, antialias: true,
  resolution: Math.min(devicePixelRatio, 2), autoDensity: true })
document.body.style.margin = '0'
app.canvas.style.display = 'block'
app.canvas.classList.add('playing')
document.querySelector('#app')!.replaceChildren(app.canvas)
const stage = new Stage(app, params.get('theme') === 'light' ? 'light' : 'dark')
window.addEventListener('resize', () => {
  app.renderer.resize(innerWidth, innerHeight)
  stage.layout(innerWidth, innerHeight)
})

const lyrics: Note[] = ['kai','ton','sei','ra','mi','vun','da','lei'].map((syl, i) =>
  ({ t: 4 + i * 0.48, lane: laneOf(syl), syl, kind: 'lyric', type: 'tap' }))
const notes: Note[] = [
  { t: 1, lane: 6, type: 'slide', kind: 'inst', path: [6, 5, 4, 3], len: 2.4 },
  { t: 2.16, lane: 0, type: 'tap', kind: 'lyric', syl: 'kai' },
  { t: 2.32, lane: 1, type: 'hold', kind: 'inst', len: 0.46 },
  { t: 2.48, lane: 2, type: 'tap', kind: 'inst', island: true, group: 'a' },
  { t: 2.48, lane: 8, type: 'tap', kind: 'drum', group: 'a' },
  { t: 2.23, lane: 7, type: 'tap', kind: 'lyric', syl: 'lei' },
  { t: 3.6, lane: 8, type: 'tap', kind: 'drum' },
  { t: 4.4, lane: 8, type: 'hold', kind: 'drum', len: 0.8 },
  { t: 5.5, lane: 8, type: 'tap', kind: 'drum' },
  { t: 4.9, lane: 3, type: 'tap', kind: 'inst' },
  { t: 5.1, lane: 5, type: 'tap', kind: 'inst' },
  { t: 5.3, lane: 1, type: 'tap', kind: 'inst' },
  ...lyrics,
]
const line = phraseGlyphs(lyrics.map(n => n.syl!))
let prev = -1
let primed = false
const start = performance.now()
const fixed = params.has('at') ? Number(params.get('at')) : undefined
const fire = (note: Note) => {
  stage.flash(note.lane, note.lane === 3 ? 'miss' : 'perfect')
  stage.writeStroke(note, note.lane === 3)
}
app.ticker.add(() => {
  const time = fixed ?? ((performance.now() - start) / 1000) % 10
  if (fixed !== undefined && !primed) {
    // 截圖用：把 at 之前的事件依序補演一次，擊中字才會留在畫面上。
    primed = true
    for (const note of lyrics) {
      if (note.t <= fixed) { stage.render(notes, note.t, 0.9); fire(note) }
    }
    if (fixed >= 8) { stage.render(notes, 8, 0.9); stage.showLineGlyph(line) }
    prev = fixed
  }
  if (fixed === undefined && time < prev) prev = -1
  stage.render(notes, time, 0.9)
  if (fixed === undefined) {
    for (const note of lyrics) if (prev < note.t && time >= note.t) fire(note)
    if (prev < 8 && time >= 8) stage.showLineGlyph(line)
  }
  prev = time
})
