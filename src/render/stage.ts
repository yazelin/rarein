import { Application, BlurFilter, Container, Graphics, Sprite, Texture } from 'pixi.js'
import type { Note } from '../core/chart'
import type { Grade } from '../core/judge'
import { phraseGlyphs } from '../core/lexicon'
import type { Glyph } from '../../vendor/octaink/core/types'
import { glyphTexture } from './glyphTextures'
import { THEMES, type Theme } from './theme'

type Point = { x: number; y: number }
const bleed = { strength: 4, quality: 2, slowMs: 24, slowFrames: 4 }
const clamp = (x: number) => Math.max(0, Math.min(1, x))
const mix = (a: Point, b: Point, t: number) =>
  ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t })

export class Stage {
  private board = new Graphics()
  private halo = new Graphics()
  private tracks = new Graphics()
  private marks = new Graphics()
  private letters = new Container<Sprite>()
  private filter = new BlurFilter(bleed)
  private slow = 0
  private lastFrame = 0
  private time = 0
  private geometry = { cx: 0, cy: 0, radius: 0, centerRadius: 0 }
  private used = 0
  private textures = new Map<Glyph, Texture | null>()
  private syllables = new Map<string, Glyph>()
  private flashes = new Map<number, { grade: Grade; start: number }>()
  private strokes = new Map<number, { glyph: Glyph; missed: boolean; start: number }>()
  private line?: { glyphs: Glyph[]; start: number }

  constructor(private app: Application, private theme: Theme) {
    app.stage.addChild(this.board, this.halo, this.tracks, this.marks)
    app.stage.addChild(this.letters)
    this.halo.filters = [this.filter]
    this.layout(app.screen.width, app.screen.height)
  }

  private point(lane: number, progress = 1): Point {
    const { cx, cy, radius } = this.geometry
    const angle = (lane * 45 - 90) * Math.PI / 180
    const d = lane === 8 ? 0 : radius * progress
    return { x: cx + d * Math.cos(angle), y: cy + d * Math.sin(angle) }
  }

  layout(w: number, h: number) {
    const radius = Math.min(w, h) * 0.42
    this.geometry = { cx: w / 2, cy: h / 2, radius, centerRadius: radius * 0.16 }
    const { ink, paper, dim, accent } = THEMES[this.theme]
    this.app.renderer.background.color = paper
    const g = this.board.clear()
    const corners = Array.from({ length: 8 }, (_, lane) => this.point(lane))
    g.poly(corners).stroke({ color: dim, width: 1.5 })
    g.poly(corners.map((_, i) => this.point(i, 0.96))).stroke({ color: dim, alpha: 0.4 })
    const { cx, cy, centerRadius } = this.geometry
    for (const [i, { x, y }] of corners.entries()) {
      g.moveTo(cx, cy).lineTo(x, y).stroke({ color: dim, alpha: 0.28 })
      g.circle(x, y, radius * 0.087).fill(paper).stroke({ color: ink, width: 2 })
      g.circle(x, y, radius * 0.014).fill(i === 0 ? accent : dim)
    }
    g.circle(cx, cy, centerRadius).fill(paper).stroke({ color: accent, width: 2 })
    g.rect(cx - 2, cy - radius * 1.15, 4, radius * 0.09).fill(accent)
    return this.geometry
  }

  setTheme(t: Theme) {
    this.theme = t
    this.textures = new Map()
    this.layout(this.geometry.cx * 2, this.geometry.cy * 2)
  }

  private single(syl: string) {
    if (!this.syllables.has(syl)) this.syllables.set(syl, phraseGlyphs([syl])[0])
    return this.syllables.get(syl)!
  }

  private drawGlyph(glyph: Glyph, point: Point, size: number, alpha = 1) {
    const textures = this.textures
    if (!textures.has(glyph)) {
      textures.set(glyph, null)
      glyphTexture(glyph, this.theme, 256).then(texture => textures.set(glyph, texture))
        .catch(console.error)
    }
    const texture = textures.get(glyph)
    if (!texture) return false
    const sprite = this.letters.children[this.used++] ?? this.letters.addChild(new Sprite())
    sprite.texture = texture
    sprite.anchor.set(0.5)
    sprite.position.copyFrom(point)
    sprite.width = sprite.height = size
    sprite.alpha = alpha
    sprite.visible = true
    return true
  }

  flash(lane: number, grade: Grade) {
    this.flashes.set(lane, { grade, start: this.time })
  }

  writeStroke(note: Note, missed: boolean) {
    if (note.kind === 'lyric' && note.syl)
      this.strokes.set(note.lane, { glyph: this.single(note.syl), missed, start: this.time })
  }

  showLineGlyph(glyphs: Glyph[]) {
    this.line = { glyphs, start: this.time }
  }

  private effects() {
    const { radius, cx, cy, centerRadius } = this.geometry
    const { accent, dim, ink, paper } = THEMES[this.theme]
    const colors = { perfect: accent, great: ink, good: dim, miss: dim }
    for (const [lane, { start, grade }] of this.flashes) {
      const t = (this.time - start) / 0.32
      if (t < 0 || t >= 1) { this.flashes.delete(lane); continue }
      const { x, y } = this.point(lane)
      this.marks.circle(x, y, (lane === 8 ? centerRadius : radius * 0.09) + radius * t * 0.13)
        .stroke({ color: colors[grade], width: 5, alpha: 1 - t })
    }
    for (const [lane, { glyph, missed, start }] of this.strokes) {
      const t = (this.time - start) / 0.85
      if (t < 0 || t >= 1) { this.strokes.delete(lane); continue }
      const p = this.point(lane)
      this.marks.circle(p.x, p.y, radius * 0.084).fill(paper)
      this.drawGlyph(glyph, p, radius * (0.18 + 0.05 * clamp(t * 5)), (missed ? 0.36 : 1) * clamp(3 - t * 3))
    }
    if (this.line) {
      const { start, glyphs } = this.line
      const t = this.time - start
      const size = radius * Math.min(0.35, 1.3 / glyphs.length)
      const alpha = clamp(Math.min(t * 5, (1.5 - t) * 2))
      if (t < 0 || t >= 1.5) this.line = undefined
      else glyphs.forEach((glyph, i) => this.drawGlyph(glyph,
        { x: cx + (i - (glyphs.length - 1) / 2) * size, y: cy }, size, alpha))
    }
  }

  private slide(path: number[], t: number) {
    const points = path.map(lane => this.point(lane))
    const { dim, accent, paper } = THEMES[this.theme]
    this.tracks.poly(points, false).stroke({ color: dim, width: 6, alpha: 0.65 })
    if (t < 0) return
    const step = clamp(t) * (points.length - 1)
    const i = Math.min(Math.floor(step), points.length - 2)
    const { x, y } = mix(points[i], points[i + 1], step - i)
    this.marks.star(x, y, 5, this.geometry.radius * 0.087).fill(paper).stroke({ color: accent, width: 3 })
  }

  render(notes: Note[], songTime: number, approach: number) {
    const now = performance.now()
    this.slow = now - this.lastFrame > bleed.slowMs ? this.slow + 1 : Math.max(0, this.slow - 1)
    this.lastFrame = now
    this.halo.visible = devicePixelRatio <= 2 && !(navigator.maxTouchPoints && this.slow >= bleed.slowFrames)
    this.time = songTime
    this.used = 0
    this.halo.clear()
    const g = this.marks.clear()
    const lines = this.tracks.clear()
    const { radius, centerRadius, cx, cy } = this.geometry
    const { noteFill, accent, paper } = THEMES[this.theme]
    const groups = new Map<string, Point>()
    this.effects()
    for (const note of notes) {
      const { t, len = 0, lane, type, group, syl } = note
      const age = songTime - t
      if (age < -approach || age > len + 0.135) continue
      const progress = clamp(1 + age / approach)
      const p = this.point(lane, progress)
      const { x, y } = p
      if (group) {
        const prev = groups.get(group)
        if (prev) lines.moveTo(prev.x, prev.y).lineTo(x, y).stroke({ color: accent, width: 2 })
        groups.set(group, p)
      }
      if (type === 'slide' && note.path) {
        this.slide(note.path, age / len)
        if (age >= 0) continue
      }
      const tail = clamp(1 + (age - len) / approach)
      if (lane === 8) {
        const ring = radius - (radius - centerRadius) * progress
        if (type === 'hold') {
          const outer = radius - (radius - centerRadius) * tail
          lines.circle(cx, cy, (outer + ring) / 2).stroke({ color: noteFill, alpha: 0.22, width: outer - ring })
        }
        g.circle(cx, cy, ring).stroke({ color: noteFill, width: radius * 0.018 })
        continue
      }
      if (type === 'hold') {
        const end = this.point(lane, tail)
        lines.moveTo(end.x, end.y).lineTo(x, y).stroke({ color: noteFill, width: radius * 0.06, alpha: 0.52, cap: 'round' })
      }
      const lyric = note.kind === 'lyric' && syl
      const r = radius * (lyric ? 0.093 : 0.046)
      if (this.halo.visible) this.halo.circle(x, y, r).fill({ color: noteFill, alpha: 0.48 })
      if (lyric) g.circle(x, y, r).fill(paper)
      if (!lyric || !this.drawGlyph(this.single(lyric), p, r * 2.45))
        g.circle(x, y, r).fill(noteFill)
      if (note.island) {
        for (const side of [-1, 1]) {
          const a = lane * Math.PI / 4
          const dx = Math.cos(a) * side
          const dy = Math.sin(a) * side
          g.moveTo(x + dx * r * 0.58, y + dy * r * 0.58).lineTo(x + dx * r * 1.4, y + dy * r * 1.4)
            .stroke({ color: paper, width: r * 0.45 })
          g.moveTo(x + dx * r * 1.1, y + dy * r * 1.1).lineTo(x + dx * r * 1.6, y + dy * r * 1.6)
            .stroke({ color: accent, width: 3 })
        }
      }
    }
    for (let i = this.used; i < this.letters.children.length; i++) this.letters.children[i].visible = false
  }
}
