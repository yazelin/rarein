import { Application } from 'pixi.js'
import type { Note } from '../core/chart'
import { phraseGlyphs } from '../core/lexicon'
import { Stage } from './stage'

const params = new URLSearchParams(location.search)
const app = new Application()
await app.init({ width: innerWidth, height: innerHeight, antialias: true,
  resolution: Math.min(devicePixelRatio, 2), autoDensity: true })
document.body.style.margin = '0'
app.canvas.style.display = 'block'
document.querySelector('#app')!.replaceChildren(app.canvas)
const stage = new Stage(app, params.get('theme') === 'light' ? 'light' : 'dark')
window.addEventListener('resize', () => {
  app.renderer.resize(innerWidth, innerHeight)
  stage.layout(innerWidth, innerHeight)
})

const lyrics: Note[] = ['kai','ton','sei','ra','mi','vun','da','lei'].map((syl, lane) =>
  ({ t: 4 + lane * 0.48, lane, syl, kind: 'lyric', type: 'tap' }))
const notes: Note[] = [
  { t: 1, lane: 6, type: 'slide', kind: 'inst', path: [6, 5, 4, 3], len: 2.4 },
  { t: 2.16, lane: 0, type: 'tap', kind: 'lyric', syl: 'kai' },
  { t: 2.32, lane: 1, type: 'hold', kind: 'inst', len: 0.46 },
  { t: 2.48, lane: 2, type: 'tap', kind: 'inst', island: true, group: 'a' },
  { t: 2.48, lane: 8, type: 'tap', kind: 'drum', group: 'a' },
  { t: 2.23, lane: 7, type: 'tap', kind: 'lyric', syl: 'lei' },
  ...lyrics,
]
const line = phraseGlyphs(lyrics.map(n => n.syl!))
let prev = -1
const start = performance.now()
app.ticker.add(() => {
  const time = params.has('at') ? Number(params.get('at')) : ((performance.now() - start) / 1000) % 10
  stage.render(notes, time, 0.9)
  for (const note of lyrics) {
    if (prev < note.t && time >= note.t) {
      stage.flash(note.lane, note.lane === 3 ? 'miss' : 'perfect')
      stage.writeStroke(note, note.lane === 3)
    }
  }
  if (prev < 8 && time >= 8) stage.showLineGlyph(line)
  prev = time
})
