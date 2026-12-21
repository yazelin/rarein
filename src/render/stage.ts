import { Application, Container, Graphics, Sprite, Text, TilingSprite, type Texture } from 'pixi.js'
import type { Note } from '../core/chart'
import type { Grade } from '../core/judge'
import { phraseGlyphs } from '../core/lexicon'
import type { Glyph } from '../../vendor/octaink/core/types'
import { lanePoint, progressOf, stageGeometry } from './geometry'
import { drawableGlyph, GLYPH_UNITS, pinRing, resetStrokeBudget, unpinRing, ringTexture, STROKE_PX_PER_UNIT, strokeTexture, VERTEX_UNITS } from './glyphTextures'
import { paperTexture, vignetteTexture } from './ink/paper'
import { buildInkSet, type InkSet } from './ink/set'
import { THEMES, type Theme } from './theme'

type Point = { x: number; y: number }
const clamp = (x: number) => Math.max(0, Math.min(1, x))
const mix = (a: Point, b: Point, t: number) =>
  ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t })
const bearing = (lane: number) => (lane * 45 - 90) * Math.PI / 180
const pick = <T>(list: T[], seed: number) => list[Math.abs(Math.floor(seed)) % list.length]
const seedOf = (note: Note) => Math.round(note.t * 997) + note.lane * 31
const hash = (n: number) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x) }
const labels: Record<Grade, string> = { perfect: '完美', great: '良好', good: '可', miss: '失' }
const font = '"Noto Serif TC","Source Han Serif TC","Songti TC","STSong","PMingLiU","Noto Serif CJK TC",serif'
/** 筆勢貼圖縮小，讓外側的筆勢盡量留在畫面內。 */
const strokeFit = 0.7
/** 單音節字形不可變，跨 Stage 共用，筆勢貼圖才會以物件身分命中快取。 */
const syllableGlyphs = new Map<string, Glyph | undefined>()
const slowMs = 24
const slowFrames = 6

export class Stage {
  private paper = new TilingSprite({ texture: undefined as unknown as Texture, width: 1, height: 1 })
  private vignette = new Sprite()
  private ring = new Sprite()
  private ink = new Container<Sprite>()
  private lines = new Graphics()
  private labelLayer = new Container<Text>()
  private texts = new Map<number, { text: Text; key: string }>()
  private set!: InkSet
  private used = 0
  private slow = 0
  private lastFrame = 0
  private time = 0
  private lowQuality = false
  private ringToken = 0
  private ringKey = ''
  private ringPinned?: Texture
  private ringTimer?: ReturnType<typeof setTimeout>
  private geometry = { cx: 0, cy: 0, radius: 0, centerRadius: 0 }
  private destroyed = false
  private flashes = new Map<number, { grade: Grade; start: number }>()
  private strokes = new Map<number, { glyph: Glyph; missed: boolean; start: number; end?: number }>()
  private line?: { glyphs: Glyph[]; start: number }

  constructor(private app: Application, private theme: Theme) {
    app.stage.removeChildren()
    app.stage.addChild(this.paper, this.vignette, this.ring, this.ink, this.lines, this.labelLayer)
    this.ring.anchor.set(0.5)
    this.loadSet()
    this.layout(app.screen.width, app.screen.height)
  }

  private loadSet() {
    const old = this.set
    this.set = buildInkSet(this.theme, paperTexture(this.theme), vignetteTexture(this.theme))
    this.paper.texture = this.set.paper
    this.vignette.texture = this.set.vignette
    if (old) for (const t of old.all) t.destroy(true)
  }

  private point(lane: number, progress = 1): Point {
    return lanePoint(this.geometry, lane, progress)
  }

  layout(w: number, h: number, immediate = false) {
    if (this.destroyed) return this.geometry
    this.geometry = stageGeometry(w, h)
    const { cx, cy, radius } = this.geometry
    this.app.renderer.background.color = THEMES[this.theme].paper
    this.paper.setSize(w, h)
    this.vignette.setSize(w, h)
    this.ring.position.set(cx, cy)
    this.ring.width = this.ring.height = GLYPH_UNITS * radius / VERTEX_UNITS
    const fontSize = Math.max(15, Math.round(radius * 0.075))
    for (const { text } of this.texts.values()) text.style.fontSize = fontSize
    const res = this.app.renderer.resolution
    const px = Math.min(2048, Math.max(512, Math.round(GLYPH_UNITS * radius / VERTEX_UNITS * res / 64) * 64))
    const key = this.theme + px
    if (key !== this.ringKey) {
      this.ringKey = key
      clearTimeout(this.ringTimer)
      const token = ++this.ringToken
      const theme = this.theme
      const load = () => {
        this.ringTimer = undefined
        if (this.destroyed || token !== this.ringToken) return
        ringTexture(theme, px).then(texture => {
          if (this.destroyed || token !== this.ringToken) return
          const old = this.ringPinned
          pinRing(texture)
          this.ring.texture = texture
          this.ringPinned = texture
          if (old && old !== texture) unpinRing(old)
        }, console.error)
      }
      if (immediate || this.ring.texture.width <= 1) load()
      else this.ringTimer = setTimeout(load, 160)
    }
    return this.geometry
  }

  setTheme(t: Theme) {
    if (this.destroyed || t === this.theme) return
    this.theme = t
    this.loadSet()
    this.strokes.clear()
    this.layout(this.geometry.cx * 2, this.geometry.cy * 2, true)
  }

  /** 離開遊玩時釋放：取消計時與進行中的環載入、銷毀精靈與本 Stage 建的貼圖。 */
  destroy() {
    if (this.destroyed) return
    this.destroyed = true
    this.ringToken++
    clearTimeout(this.ringTimer)
    this.ringTimer = undefined
    if (this.ringPinned) unpinRing(this.ringPinned)
    this.ringPinned = undefined
    this.flashes.clear()
    this.strokes.clear()
    this.line = undefined
    for (const child of [this.paper, this.vignette, this.ring, this.ink, this.lines, this.labelLayer]) {
      child.removeFromParent()
      child.destroy({ children: true })
    }
    this.texts.clear()
    for (const t of this.set.all) t.destroy(true)
  }

  private single(syl: string) {
    if (!syllableGlyphs.has(syl)) syllableGlyphs.set(syl, phraseGlyphs([syl])[0])
    return syllableGlyphs.get(syl)
  }

  /** 從池子取一個精靈（每幀依序取用，畫面順序＝取用順序）。 */
  private put(texture: Texture, p: Point, size: number, o: { h?: number; rot?: number; alpha?: number; ax?: number; ay?: number; scale?: number } = {}) {
    const sprite = this.ink.children[this.used++] ?? this.ink.addChild(new Sprite())
    sprite.texture = texture
    sprite.anchor.set(o.ax ?? 0.5, o.ay ?? 0.5)
    sprite.position.set(p.x, p.y)
    if (o.scale !== undefined) sprite.scale.set(o.scale)
    else { sprite.width = size; sprite.height = o.h ?? size }
    sprite.rotation = o.rot ?? 0
    sprite.alpha = o.alpha ?? 1
    sprite.visible = true
    return sprite
  }

  private drawGlyph(glyph: Glyph, point: Point, size: number, alpha = 1) {
    const texture = drawableGlyph(glyph, this.theme, 384)
    if (!texture) return false
    this.put(texture, point, size, { alpha })
    return true
  }

  flash(lane: number, grade: Grade) {
    this.flashes.set(lane, { grade, start: this.time })
  }

  writeStroke(note: Note, missed: boolean) {
    const glyph = note.kind === 'lyric' && note.syl ? this.single(note.syl) : undefined
    if (glyph) this.strokes.set(note.lane, { glyph, missed, start: this.time })
  }

  showLineGlyph(glyphs: Glyph[]) {
    this.line = { glyphs, start: this.time }
    // 一行唱完：寫在環上的筆勢隨整行墨文淡出。
    for (const s of this.strokes.values()) s.end ??= this.time
  }

  private label(lane: number, text: string, color: number, p: Point, alpha: number) {
    let entry = this.texts.get(lane)
    if (!entry) {
      const label = new Text({ text, style: { fontFamily: font, fontWeight: '900', fontSize: Math.max(15, Math.round(this.geometry.radius * 0.075)), fill: color } })
      label.anchor.set(0.5)
      this.labelLayer.addChild(label)
      this.texts.set(lane, entry = { text: label, key: '' })
    }
    const key = text + color
    if (key !== entry.key) {
      entry.key = key
      entry.text.text = text
      entry.text.style.fill = color
    }
    entry.text.position.set(p.x, p.y)
    entry.text.alpha = alpha
    entry.text.visible = alpha > 0.01
  }

  private effects() {
    const { radius, cx, cy, centerRadius } = this.geometry
    const unit = radius / VERTEX_UNITS
    const { accent, ink, dim } = THEMES[this.theme]
    const colors = { perfect: accent, great: ink, good: dim, miss: dim }
    // 寫在大環上的筆勢（留到該行結束）
    for (const [lane, s] of this.strokes) {
      const t = this.time - s.start
      const gone = s.end !== undefined && this.time - s.end > 0.6
      if (t < 0 || t > 6 || gone) { this.strokes.delete(lane); continue }
      const texture = strokeTexture(s.glyph, lane, this.theme)
      if (!texture) continue
      const fade = s.end === undefined ? 1 : clamp(1 - (this.time - s.end) / 0.5)
      const pop = 1 + 0.16 * clamp(1 - t / 0.2)
      const at = this.point(lane)
      const scale = unit / STROKE_PX_PER_UNIT * strokeFit * pop
      const alpha = (s.missed ? 0.34 : 1) * fade * clamp(t * 14)
      this.put(texture, at, 0, { scale, alpha })
      // 剛寫下時筆勢還帶朱紅，隨墨乾轉成墨色。
      const wet = s.missed ? 0 : clamp(1 - t / 0.7)
      const red = wet > 0 ? strokeTexture(s.glyph, lane, this.theme, 'red') : undefined
      if (red) this.put(red, at, 0, { scale, alpha: wet * fade })
    }
    // 擊中：墨濺粒子與判定字
    for (const [lane, { start, grade }] of this.flashes) {
      const t = (this.time - start) / 0.55
      if (t < 0 || t >= 1) {
        this.flashes.delete(lane)
        const entry = this.texts.get(lane)
        if (entry) entry.text.visible = false
        continue
      }
      const p = lane === 8 ? { x: cx, y: cy } : this.point(lane)
      const dir = lane === 8 ? -Math.PI / 2 : bearing(lane)
      if (grade !== 'miss' && !this.lowQuality) {
        const ease = 1 - (1 - t) * (1 - t)
        const red = grade === 'perfect'
        for (let i = 0; i < 7; i++) {
          const a = dir + (hash(lane * 7 + i + start * 13) - 0.5) * (lane === 8 ? 6.28 : 3.4)
          const d = radius * (0.03 + 0.09 * hash(i * 3.1 + lane)) * 2 * ease + (lane === 8 ? centerRadius : 0)
          const size = radius * (0.028 + 0.03 * hash(i * 1.7 + 4)) * (1 - 0.5 * t)
          this.put(pick(red ? this.set.splatRed : this.set.splatInk, i), { x: p.x + Math.cos(a) * d, y: p.y + Math.sin(a) * d }, size * 2.4, { alpha: (1 - t) * 0.9 })
        }
      }
      if (lane === 8) {
        this.put(this.set.target, p, (centerRadius * 2 / 0.86) * (1 + 0.5 * t), { alpha: (1 - t) * 0.8, rot: start * 9 })
      }
      const base = lane === 8 ? { x: cx, y: cy + centerRadius * 2.3 } : mix(p, { x: cx, y: cy }, 0.36)
      this.label(lane, labels[grade], colors[grade], { x: base.x, y: base.y - 8 * t }, clamp(3 * (1 - t)) * clamp(t * 12))
    }
    if (this.line) {
      const { start, glyphs } = this.line
      const t = this.time - start
      const size = radius * Math.min(0.9, 1.9 / glyphs.length)
      const alpha = clamp(Math.min(t * 5, (1.5 - t) * 2))
      if (t < 0 || t >= 1.5) this.line = undefined
      else glyphs.forEach((glyph, i) => this.drawGlyph(glyph,
        { x: cx + (i - (glyphs.length - 1) / 2) * size * 0.7, y: cy }, size, alpha))
    }
  }

  private band(from: Point, to: Point, width: number, alpha: number, seed: number, red = false) {
    const len = Math.hypot(to.x - from.x, to.y - from.y)
    if (len < 2) return
    this.put(pick(red ? this.set.bandRed : this.set.band, seed), from, len, {
      h: width, rot: Math.atan2(to.y - from.y, to.x - from.x), alpha, ax: 0, ay: 0.5,
    })
  }

  private slide(note: Note, path: number[], t: number) {
    const points = path.map(lane => this.point(lane))
    const { radius } = this.geometry
    const width = radius * 0.1
    for (let i = 0; i < points.length - 1; i++) this.band(points[i], points[i + 1], width, 0.5, seedOf(note) + i, true)
    if (t < 0) return
    const step = clamp(t) * (points.length - 1)
    const i = Math.min(Math.floor(step), points.length - 2)
    const at = mix(points[i], points[i + 1], step - i)
    this.put(pick(this.set.splatRed, seedOf(note)), at, radius * 0.4, { rot: seedOf(note), alpha: 0.8 })
    this.put(pick(this.set.drop, seedOf(note)), at, radius * 0.32, { rot: seedOf(note) })
  }

  render(notes: Note[], songTime: number, approach: number) {
    if (this.destroyed) return
    const now = performance.now()
    const dt = now - this.lastFrame
    // 掉幀時降級：關掉濺粒；降級後不再恢復。
    if (this.lastFrame !== 0 && dt <= 200 && !this.lowQuality) {
      this.slow = dt > slowMs ? this.slow + 1 : Math.max(0, this.slow - 1)
      if (this.slow >= slowFrames) this.lowQuality = true
    }
    this.lastFrame = now
    this.time = songTime
    this.used = 0
    resetStrokeBudget(1)
    const lines = this.lines.clear()
    const { radius, centerRadius, cx, cy } = this.geometry
    const { accent } = THEMES[this.theme]
    const visible = notes.filter(n => {
      const age = songTime - n.t
      return age >= -approach && age <= (n.len ?? 0) + 0.135
    })
    // 判定圈（中央音符收到這裡）
    this.put(this.set.target, { x: cx, y: cy }, centerRadius * 2 / 0.86, { alpha: 0.5, rot: 0.6 })
    // 預載接下來要用的歌詞筆勢貼圖
    for (const n of notes) {
      if (n.t - songTime > 6) break
      if (n.t > songTime && n.kind === 'lyric' && n.syl) {
        const glyph = this.single(n.syl)
        if (glyph) strokeTexture(glyph, n.lane, this.theme)
      }
    }
    // 底層：長按墨痕、滑動路線
    for (const note of visible) {
      const { t, len = 0, lane, type } = note
      const age = songTime - t
      if (type === 'slide' && note.path) this.slide(note, note.path, age / len)
      if (type === 'hold' && lane !== 8) {
        const head = this.point(lane, progressOf(age, approach))
        const tail = this.point(lane, progressOf(age - len, approach))
        this.band(head, tail, radius * 0.1, 0.8, seedOf(note))
      }
      if (type === 'hold' && lane === 8) {
        const outer = radius - (radius - centerRadius) * progressOf(age - len, approach)
        const ring = radius - (radius - centerRadius) * progressOf(age, approach)
        for (let i = 0; i < 3; i++) {
          const r = ring + (outer - ring) * (i / 2)
          this.put(pick(this.set.ring, i), { x: cx, y: cy }, r * 2 / 0.86, { alpha: 0.22, rot: i * 2 })
        }
      }
    }
    this.effects()
    // 音符
    const groups = new Map<string, Point>()
    for (const note of visible) {
      const { t, lane, type, group, syl, island } = note
      const age = songTime - t
      if (type === 'slide' && note.path && age >= 0) continue
      const progress = progressOf(age, approach)
      const p = this.point(lane, progress)
      const seed = seedOf(note)
      if (group) {
        const prev = groups.get(group)
        if (prev) lines.moveTo(prev.x, prev.y).lineTo(p.x, p.y).stroke({ color: accent, width: 1.2, alpha: 0.9 })
        groups.set(group, p)
      }
      if (lane === 8) {
        const ring = radius - (radius - centerRadius) * progress
        this.put(pick(this.set.ring, seed), { x: cx, y: cy }, ring * 2 / 0.86, { alpha: 0.45 + 0.55 * progress, rot: seed })
        continue
      }
      const glyph = note.kind === 'lyric' && syl ? this.single(syl) : undefined
      const rot = island ? bearing(lane) : seed
      if (glyph) {
        const size = radius * 0.46 * (0.4 + 0.6 * progress)
        const blob = island ? pick(this.set.lyricIsland, seed) : pick(this.set.lyric, seed)
        this.put(blob, p, size, { rot, alpha: 0.3 + 0.7 * progress })
        const texture = strokeTexture(glyph, lane, this.theme, 'red')
        if (texture) {
          const unit = radius / VERTEX_UNITS / STROKE_PX_PER_UNIT * strokeFit
          this.put(texture, p, 0, { scale: unit * (0.45 + 0.55 * progress), alpha: clamp((progress - 0.15) / 0.5) })
        }
      } else {
        const size = radius * 0.25 * (0.45 + 0.55 * progress)
        const dot = island ? pick(this.set.dotIsland, seed) : pick(this.set.dot, seed)
        this.put(dot, p, size, { rot, alpha: 0.4 + 0.6 * progress })
      }
    }
    for (let i = this.used; i < this.ink.children.length; i++) this.ink.children[i].visible = false
  }
}
