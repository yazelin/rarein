import { Application, Assets, Container, Graphics, Sprite, Text, TilingSprite, type Texture } from 'pixi.js'
import type { Note } from '../core/chart'
import type { Grade } from '../core/judge'
import { phraseGlyphs } from '../core/lexicon'
import type { Glyph } from '../../vendor/octaink/core/types'
import { centerRing, lanePoint, nearness, progressOf, stageGeometry } from './geometry'
import { drawableGlyph, GLYPH_UNITS, pinRing, resetStrokeBudget, unpinRing, ringTexture, STROKE_PX_PER_UNIT, strokeTexture, VERTEX_UNITS } from './glyphTextures'
import { paperTexture, vignetteTexture } from './ink/paper'
import { buildInkSet, type InkSet } from './ink/set'
import { THEMES, type Theme } from './theme'
import { NO_BEAT, ringSwell, type Beat } from './beat'
import { ART } from '../ui/assets'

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
/** 用 Pixi 動畫迴圈前二十格的中位數估算裝置格距。 */
export class SplashQuality {
  private samples: number[] = []
  private baseline = 0
  private slow = 0
  private smoothMs = 0
  scale = 1

  update(dt: number) {
    if (dt <= 0 || dt > 200) {
      this.smoothMs = this.slow = 0
    } else if (!this.baseline) {
      this.samples.push(dt)
      if (this.samples.length === 20) this.baseline = this.samples.sort((a, b) => a - b)[10]
    } else if (dt > this.baseline * 1.5) {
      this.smoothMs = 0
      if (++this.slow >= 6) {
        this.scale = Math.max(0, this.scale - 0.5)
        this.slow = 0
      }
    } else {
      this.slow = 0
      this.smoothMs += dt
      if (this.smoothMs >= 2000) this.scale = 1
    }
    return this.scale
  }
}

/** 毛筆判定字（白色遮罩）：整頁共用，載入前或載入失敗時用 Text 當退路。 */
const judgeTextures: Partial<Record<Grade, Texture>> = {}
let judgeLoading: Promise<void> | undefined
function loadJudgeTextures() {
  if (typeof navigator !== 'undefined' && /jsdom/i.test(navigator.userAgent)) return Promise.resolve()
  judgeLoading ??= Promise.all((Object.keys(ART.judgeText) as Grade[]).map(async grade => {
    const url = ART.judgeText[grade]
    if (!url) return
    try { judgeTextures[grade] = await Assets.load<Texture>(url) } catch { /* 沿用 Text */ }
  })).then(() => undefined)
  return judgeLoading
}

export class Stage {
  private paper = new TilingSprite({ texture: undefined as unknown as Texture, width: 1, height: 1 })
  private vignette = new Sprite()
  private ring = new Sprite()
  private ink = new Container<Sprite>()
  private lines = new Graphics()
  private labelLayer = new Container<Text | Sprite>()
  private hintLayer = new Container<Text>()
  private hints: string[] | null = null
  private texts = new Map<number, { text: Text; key: string; sprite?: Sprite }>()
  private set!: InkSet
  private used = 0
  private splash = new SplashQuality()
  private lastFrame = 0
  private time = 0
  private ringToken = 0
  private ringKey = ''
  private ringPinned?: Texture
  private ringTimer?: ReturnType<typeof setTimeout>
  private geometry = { cx: 0, cy: 0, radius: 0, centerRadius: 0 }
  private destroyed = false
  private flashes = new Map<number, { grade: Grade; start: number; side: '早' | '晚' | '' }>()
  /** 判定字旁的「早」「晚」。 */
  private sides = new Map<number, Text>()
  private strokes = new Map<number, { glyph: Glyph; missed: boolean; start: number; end?: number }>()
  private line?: { glyphs: Glyph[]; start: number }
  /** 背景活墨層接管紙面與大環時為 true：本 Stage 不畫紙與環，畫布透明。 */
  private live = false
  private beat: Beat = NO_BEAT
  private motion = 1
  private ringSize = 1
  /** 連段里程碑的甩墨：開始時間與強度（律動倍數）。 */
  private sweep?: { start: number; strength: number }

  constructor(private app: Application, private theme: Theme) {
    app.stage.removeChildren()
    app.stage.addChild(this.paper, this.vignette, this.ring, this.ink, this.lines, this.labelLayer, this.hintLayer)
    this.ring.anchor.set(0.5)
    this.loadSet()
    this.layout(app.screen.width, app.screen.height)
    void loadJudgeTextures()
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
    this.paintBackground()
    this.paper.setSize(w, h)
    this.vignette.setSize(w, h)
    this.ring.position.set(cx, cy)
    this.ringSize = GLYPH_UNITS * radius / VERTEX_UNITS
    this.ring.width = this.ring.height = this.ringSize
    const fontSize = Math.max(17, Math.round(radius * 0.095))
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
    this.placeHints()
    return this.geometry
  }

  /** 背景活墨層可用時改由它畫紙面與大環，本 Stage 的畫布轉為透明。 */
  setLive(on: boolean) {
    if (this.destroyed || on === this.live) return
    this.live = on
    this.paper.visible = !on
    this.ring.visible = !on
    this.paintBackground()
  }

  /** 畫布透明時清除色必須是 (0,0,0,0)：預乘透明度的畫布放非零色會被加亮成白色。 */
  private paintBackground() {
    const bg = this.app.renderer.background
    bg.color = this.live ? 0x000000 : THEMES[this.theme].paper
    bg.alpha = this.live ? 0 : 1
  }

  /** 這一幀的拍子（由背景層依同一個畫面時間算出）與律動倍數（強 1、弱 0.5、關 0）。 */
  setBeat(beat: Beat, motion = this.motion) { this.beat = beat; this.motion = motion }

  /** 連段里程碑：墨圈甩一圈墨。律動關時不顯示。 */
  milestone() {
    if (this.motion > 0) this.sweep = { start: this.time, strength: this.motion }
  }

  get size() { return this.geometry }

  /** 在九個判定點旁顯示對應的按鍵名（教學與練習用）。傳 null 關閉。 */
  setKeyHints(names: string[] | null) {
    this.hints = names
    this.placeHints()
  }

  private placeHints() {
    if (this.destroyed) return
    const layer = this.hintLayer
    layer.visible = this.hints !== null
    if (!this.hints) return
    const { radius, cx, cy, centerRadius } = this.geometry
    this.hints.forEach((name, lane) => {
      let text = layer.children[lane]
      if (!text) {
        text = new Text({ text: name, style: { fontFamily: font, fontWeight: '900', fontSize: 16, fill: THEMES[this.theme].ink } })
        text.anchor.set(0.5)
        layer.addChild(text)
      }
      text.text = name
      text.style.fill = THEMES[this.theme].ink
      text.style.fontSize = Math.max(14, Math.round(radius * 0.07))
      text.alpha = this.dimmed.has(lane) ? 0.22 : 0.8
      const at = lane === 8 ? { x: cx, y: cy + centerRadius * 1.9 } : this.point(lane, 1.15)
      text.position.set(at.x, at.y)
    })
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
    this.sweep = undefined
    for (const child of [this.paper, this.vignette, this.ring, this.ink, this.lines, this.labelLayer, this.hintLayer]) {
      child.removeFromParent()
      child.destroy({ children: true })
    }
    this.texts.clear()
    this.sides.clear()
    for (const t of this.set.all) t.destroy(true)
  }

  /** 非墨文歌（中文、法文）的音節沒有墨文字形，歌詞音符只畫墨塊。 */
  inkGlyphs = true
  /** 音符大小倍數（標準 1、大 1.25、特大 1.5）：墨點與角上的判定圈一起放大。 */
  noteScale = 1
  noteStyle: import('../settings').NoteStyle = 'ink'
  /** 快到拍點時音符轉成金色。 */
  noteNear = true
  /** 判定字：全部、只顯示失誤、關。 */
  judgeText: 'all' | 'miss' | 'off' = 'all'
  /** 畫淡的角（簡單譜沒用到的四個斜角）。 */
  private dimmed = new Set<number>()

  setDimLanes(lanes: number[]) {
    this.dimmed = new Set(lanes)
    this.placeHints()
  }

  /** 背景淡化 0～1：沒有活墨層時自畫的大環跟著變淡（活墨層由 Backdrop 自己淡化）。 */
  setBackgroundFade(fade: number) {
    this.ring.alpha = 1 - Math.max(0, Math.min(1, fade))
  }

  private single(syl: string) {
    if (!this.inkGlyphs) return undefined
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

  /** delta 是按下的時間差（秒，正數是晚）；良好與可會在判定字旁標早或晚。 */
  flash(lane: number, grade: Grade, delta = 0) {
    const side = grade !== 'great' && grade !== 'good' || !delta ? '' : delta < 0 ? '早' : '晚'
    this.flashes.set(lane, { grade, start: this.time, side })
  }

  private sideLabel(lane: number, side: string, p: Point, alpha: number) {
    let text = this.sides.get(lane)
    if (!side || alpha <= 0.01) { if (text) text.visible = false; return }
    if (!text) {
      text = new Text({ text: side, style: { fontFamily: font, fontWeight: '900', fontSize: 16 } })
      text.anchor.set(0.5)
      this.labelLayer.addChild(text)
      this.sides.set(lane, text)
    }
    const theme = THEMES[this.theme]
    const size = Math.max(14, Math.round(this.geometry.radius * 0.075))
    if (text.text !== side) text.text = side
    if (text.style.fontSize !== size) text.style.fontSize = size
    if (text.style.fill !== theme.ink) {
      text.style.fill = theme.ink
      text.style.stroke = { color: theme.paper, width: 4 }
    }
    text.position.set(p.x, p.y)
    text.alpha = alpha
    text.visible = true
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

  private label(lane: number, grade: Grade, text: string, color: number, p: Point, alpha: number, pop = 1) {
    let entry = this.texts.get(lane)
    if (!entry) {
      const label = new Text({ text, style: { fontFamily: font, fontWeight: '900', fontSize: Math.max(17, Math.round(this.geometry.radius * 0.095)), fill: color, letterSpacing: 2, stroke: { color: THEMES[this.theme].paper, width: 4 } } })
      label.anchor.set(0.5)
      this.labelLayer.addChild(label)
      this.texts.set(lane, entry = { text: label, key: '' })
    }
    const texture = judgeTextures[grade]
    if (texture) {
      // 毛筆字：白色遮罩依判定上色，寬度約為原本字的三倍多，筆畫飛白才看得出來。
      if (!entry.sprite) {
        entry.sprite = new Sprite()
        entry.sprite.anchor.set(0.5)
        this.labelLayer.addChild(entry.sprite)
      }
      const sprite = entry.sprite
      sprite.texture = texture
      sprite.tint = color
      const width = Math.max(17, Math.round(this.geometry.radius * 0.095)) * 3.7 * pop
      sprite.width = width
      sprite.height = width * texture.height / texture.width
      sprite.position.set(p.x, p.y)
      sprite.alpha = alpha
      sprite.visible = alpha > 0.01
      entry.text.visible = false
      return
    }
    if (entry.sprite) entry.sprite.visible = false
    const key = text + color
    if (key !== entry.key) {
      entry.key = key
      entry.text.text = text
      entry.text.style.fill = color
      entry.text.style.stroke = { color: THEMES[this.theme].paper, width: 4 }
    }
    entry.text.position.set(p.x, p.y)
    entry.text.alpha = alpha
    entry.text.scale.set(pop)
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
    // 擊中：三層回饋。底層墨暈、中層墨濺粒子、上層漣漪圈，最後是判定字（先彈出再淡去）。
    for (const [lane, { start, grade, side }] of this.flashes) {
      const t = (this.time - start) / 0.6
      if (t < 0 || t >= 1) {
        this.flashes.delete(lane)
        const entry = this.texts.get(lane)
        if (entry) { entry.text.visible = false; if (entry.sprite) entry.sprite.visible = false }
        this.sideLabel(lane, '', { x: 0, y: 0 }, 0)
        continue
      }
      const p = lane === 8 ? { x: cx, y: cy } : this.point(lane)
      const dir = lane === 8 ? -Math.PI / 2 : bearing(lane)
      const power = grade === 'perfect' ? 1 : grade === 'great' ? 0.72 : grade === 'good' ? 0.5 : 0
      const out = 1 - (1 - t) * (1 - t) * (1 - t)
      // 判定點本身閃一下（失誤不閃）：前 0.2 秒一圈亮光向外推開。
      const blink = (this.time - start) / 0.2
      if (grade !== 'miss' && blink >= 0 && blink < 1) {
        const color = grade === 'perfect' ? accent : ink
        const r0 = lane === 8 ? centerRadius : radius * 0.045
        this.lines.circle(p.x, p.y, r0 * (1.1 + 0.9 * blink)).stroke({ color, width: 2 + 4 * (1 - blink), alpha: (0.55 + 0.4 * power) * (1 - blink) })
        if (lane !== 8) this.lines.circle(p.x, p.y, r0 * 0.9).fill({ color, alpha: 0.8 * (1 - blink) * (1 - blink) })
      }
      if (grade !== 'miss' && this.splash.scale > 0) {
        const red = grade === 'perfect'
        // 底層：一團暈開的墨
        this.put(pick(red ? this.set.splatRed : this.set.splatInk, seedOf({ t: start, lane } as Note)), p,
          radius * (0.16 + 0.26 * power) * (0.6 + 0.8 * out), { alpha: 0.55 * power * (1 - t) * (1 - t), rot: start * 5 })
        // 中層：粒子，完美最多、飛得最遠
        const n = Math.round((3 + 7 * power) * this.splash.scale)
        for (let i = 0; i < n; i++) {
          const a = dir + (hash(lane * 7 + i + start * 13) - 0.5) * (lane === 8 ? 6.28 : 3.0)
          const reach = (0.05 + 0.13 * hash(i * 3.1 + lane)) * (0.6 + 0.6 * power)
          const d = radius * reach * 2 * out + (lane === 8 ? centerRadius : 0)
          const size = radius * (0.026 + 0.032 * hash(i * 1.7 + 4)) * (1 - 0.55 * t) * (0.8 + 0.4 * power)
          this.put(pick(red && i % 3 ? this.set.splatRed : this.set.splatInk, i), { x: p.x + Math.cos(a) * d, y: p.y + Math.sin(a) * d },
            size * 2.4, { alpha: (1 - t) * 0.9, rot: i + start })
        }
      }
      const base = lane === 8 ? { x: cx, y: cy + centerRadius * 2.4 } : mix(p, { x: cx, y: cy }, 0.27)
      if (this.judgeText === 'off' || (this.judgeText === 'miss' && grade !== 'miss')) { this.sideLabel(lane, '', base, 0); continue }
      // 判定字：0.1 秒內彈到最大再回穩，後半段淡出並微微上浮。
      const pop = t < 0.17 ? 1 + 0.25 * Math.sin(t / 0.17 * Math.PI * 0.5) : 1.25 - 0.25 * clamp((t - 0.17) / 0.2)
      this.label(lane, grade, labels[grade], colors[grade], { x: base.x, y: base.y - radius * 0.05 * t }, clamp(2.4 * (1 - t)) * clamp(t * 20), pop)
      this.sideLabel(lane, side, { x: base.x, y: base.y + radius * (0.13 - 0.05 * t) }, clamp(2.4 * (1 - t)))
    }
    if (this.sweep) {
      // 連段里程碑：一圈墨點沿著墨環轉出去再甩開，0.9 秒散盡。
      const { start, strength } = this.sweep
      const t = (this.time - start) / 0.9
      if (t < 0 || t >= 1) this.sweep = undefined
      else {
        const out = 1 - (1 - t) * (1 - t)
        const n = Math.round(12 + 12 * strength)
        for (let i = 0; i < n; i++) {
          const a = i / n * Math.PI * 2 - Math.PI / 2 + out * Math.PI * 0.55
          const d = radius * (1 + (0.08 + 0.3 * hash(i * 2.3)) * strength * out)
          const size = radius * (0.05 + 0.05 * hash(i * 1.9 + 3)) * (0.6 + 0.4 * strength) * (1 - 0.5 * t)
          const red = i % 3 === 0
          this.put(pick(red ? this.set.splatRed : this.set.splatInk, i + 5), { x: cx + Math.cos(a) * d, y: cy + Math.sin(a) * d },
            size * 2.2, { alpha: clamp(t * 12) * (1 - t) * 0.9, rot: a + i })
        }
      }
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

  /** 同一拍（相差 12 毫秒內）的音符成組：墨的 EACH，整組染朱紅並以一筆相連。 */
  private eachGroups(visible: Note[]) {
    const groups: Note[][] = []
    const sorted = [...visible].sort((a, b) => a.t - b.t)
    for (let i = 0; i < sorted.length;) {
      let j = i + 1
      while (j < sorted.length && sorted[j].t - sorted[i].t < 0.012) j++
      if (j - i > 1) groups.push(sorted.slice(i, j))
      i = j
    }
    return groups
  }

  private slide(note: Note, path: number[], age: number, approach: number) {
    const { radius, cx, cy } = this.geometry
    const points = path.map(lane => this.point(lane))
    const len = note.len ?? 1
    const seed = seedOf(note)
    const lead = 1.7
    const reveal = clamp((age + lead) / 0.5)
    const done = age >= 0 ? clamp(age / len) : 0
    const step = done * (points.length - 1)
    const seg = Math.min(Math.floor(step), points.length - 2)
    // 預告：路線先以淡墨點線出現，已寫成的部分改為朱紅實線。
    for (let i = 0; i < points.length - 1; i++) {
      const a = points[i], b = points[i + 1]
      const written = clamp(step - i)
      const span = Math.hypot(b.x - a.x, b.y - a.y)
      if (written > 0) this.band(a, mix(a, b, written), radius * 0.1, 0.9, seed + i, true)
      const n = Math.max(2, Math.round(span / (radius * 0.075)))
      for (let k = 1; k < n; k++) {
        const f = k / n
        if (i + f < step) continue
        const q = mix(a, b, f)
        this.put(pick(this.set.dot, seed + i * 7 + k), q, radius * 0.034, { alpha: 0.5 * reveal, rot: k })
      }
    }
    if (age >= -approach && age < 0) {
      const start = this.point(path[0], progressOf(age, approach))
      this.put(this.set.target, start, radius * 0.19 * this.noteScale, { alpha: 0.9, rot: seed })
    }
    // 下一個要踩的角：收攏的圈告訴玩家何時到。
    if (age >= -0.3 && age < len) {
      const next = Math.min(seg + 1, points.length - 1)
      const nextAge = age < 0 ? -age : (next * len / (points.length - 1)) - age
      if (nextAge >= 0 && nextAge < 0.34) {
        this.converge(points[next], 1 - nextAge / 0.34, true)
      }
    }
    if (age < 0) return
    const at = mix(points[seg], points[seg + 1], step - seg)
    this.put(pick(this.set.splatRed, seed), at, radius * 0.46, { rot: seed + this.time, alpha: 0.85 })
    this.put(pick(this.set.drop, seed), at, radius * 0.3, { rot: seed })
    void cx; void cy; void approach
  }

  /** 判定點上收攏的預告圈：t 從 0 到 1，1 是正好該按。 */
  private converge(p: Point, t: number, hot: boolean, base = this.geometry.radius * 0.05 * this.noteScale) {
    const r = base * (1 + 2.4 * (1 - t) * (1 - t))
    const color = hot ? THEMES[this.theme].accent : THEMES[this.theme].ink
    this.lines.circle(p.x, p.y, r).stroke({ color, width: 1.6 + 1.4 * t, alpha: 0.25 + 0.7 * t })
  }

  render(notes: Note[], songTime: number, approach: number) {
    if (this.destroyed) return
    const now = performance.now()
    if (this.lastFrame) this.splash.update(now - this.lastFrame)
    this.lastFrame = now
    this.time = songTime
    this.used = 0
    resetStrokeBudget(1)
    const lines = this.lines.clear()
    const { radius, centerRadius, cx, cy } = this.geometry
    const { accent, ink } = THEMES[this.theme]
    const visible = notes.filter(n => {
      const age = songTime - n.t
      const lead = n.type === 'slide' ? Math.max(1.7, approach) : approach
      return age >= -lead && age <= (n.len ?? 0) + 0.135
    })
    const groups = this.eachGroups(visible.filter(n => songTime - n.t >= -approach))
    const grouped = new Set<Note>(groups.flat())
    // 判定圈（中央音符收到這裡）
    this.put(this.set.target, { x: cx, y: cy }, centerRadius * 2 / 0.86, { alpha: 0.5, rot: 0.6 })
    // 沒有活墨層時本 Stage 自畫大環：跟活墨層一樣隨拍放大。
    if (this.ring.visible) this.ring.width = this.ring.height = this.ringSize * (1 + ringSwell(this.beat, this.motion))
    // 八個判定角：細圈常駐，拍點上亮一下（外圈＋頓筆加濃），小節第一拍與副歌更亮。
    const { pulse, down, chorus } = this.beat
    const glow = Math.min(1, this.motion * pulse * (down ? 1 : 0.7) * (1 + 0.35 * chorus))
    const scale = this.noteScale
    for (let lane = 0; lane < 8; lane++) {
      const p = this.point(lane)
      // 簡單譜沒用到的角畫淡，也不隨拍亮。
      const dim = this.dimmed.has(lane) ? 0.22 : 1
      const g = this.dimmed.has(lane) ? 0 : glow
      // 角上的頓筆：與環同一筆的濃墨點，細圈疊在上面，位置不動，只有濃淡隨拍。
      this.put(pick(this.set.dot, lane + 31), p, radius * 0.13 * scale * (1 + 0.08 * g), { alpha: (0.5 + 0.4 * g) * dim, rot: lane * 1.7 })
      if (g > 0.02) lines.circle(p.x, p.y, radius * (0.075 + 0.02 * g) * scale).stroke({ color: down ? accent : ink, width: 1.5 + 2 * g, alpha: 0.75 * g })
      lines.circle(p.x, p.y, radius * 0.045 * scale).stroke({ color: this.theme === 'dark' ? 0x14130f : 0xf2efe8, width: 1.6, alpha: 0.85 * dim })
      lines.circle(p.x, p.y, radius * 0.011 * scale).fill({ color: this.theme === 'dark' ? 0x14130f : 0xf2efe8, alpha: 0.8 * dim })
    }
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
      if (type === 'slide' && note.path) this.slide(note, note.path, age, approach)
      if (type === 'hold' && lane !== 8) {
        const head = this.point(lane, progressOf(age, approach))
        const tail = this.point(lane, progressOf(age - len, approach))
        this.band(head, tail, radius * 0.1, 0.8, seedOf(note))
        this.put(pick(this.set.dot, seedOf(note)), tail, radius * 0.17, { alpha: 1 })
      }
      if (type === 'hold' && lane === 8) {
        const outer = centerRing(this.geometry, progressOf(age - len, approach))
        const ring = centerRing(this.geometry, progressOf(age, approach))
        for (let i = 0; i < 2; i++) {
          const r = ring + (outer - ring) * i
          this.put(pick(this.set.ring, i), { x: cx, y: cy }, r * 2 / 0.86, { alpha: i === 1 ? 0.95 : 0.3, rot: i * 2 })
        }
      }
    }
    // 同拍連線：涉及中央 S 時，從角筆直穿過中央到對面；其餘角與角之間一筆相連。
    for (const group of groups) {
      const head = Math.max(...group.map(n => progressOf(songTime - n.t, approach)))
      const seed = seedOf(group[0])
      const hub = group.find(n => n.lane === 8)
      const corners = group.filter(n => n.lane !== 8)
      const reach = clamp(head * 1.15)
      if (hub && corners.length) {
        for (const n of corners) {
          const p = this.point(n.lane, progressOf(songTime - n.t, approach))
          const opposite = { x: 2 * cx - p.x, y: 2 * cy - p.y }
          this.band(p, mix({ x: cx, y: cy }, opposite, reach), radius * 0.075, 0.82, seed + n.lane, true)
        }
      } else {
        const points = corners.map(n => this.point(n.lane, progressOf(songTime - n.t, approach)))
        for (let i = 1; i < points.length; i++) this.band(points[0], points[i], radius * 0.075, 0.82, seed + i, true)
      }
    }
    this.effects()
    // 音符
    const next = new Set<number>()
    const red = this.noteStyle === 'red'
    const outline = this.noteStyle === 'outline'
    let hubDone = false
    for (const note of visible) {
      const { t, lane, type, syl, island } = note
      const age = songTime - t
      if (type === 'slide' && note.path && age >= 0) continue
      const progress = progressOf(age, approach)
      const p = this.point(lane, progress)
      const seed = seedOf(note)
      const each = grouped.has(note)
      const near = this.noteNear ? nearness(age) : 0
      // 預告：最後 0.3 秒，判定點上的圈向內收攏。
      if (age < 0 && age > -0.3 && !next.has(lane)) {
        next.add(lane)
        if (lane !== 8) this.converge(this.point(lane), 1 + age / 0.3, each)
      }
      if (lane === 8) {
        // 畫面上只留一圈清楚的中央音符圈（最接近判定的那顆），其餘極淡，免得同心圈分不出哪個該按。
        const lead = !hubDone
        hubDone = true
        const ring = centerRing(this.geometry, progress)
        const dim = lead ? 1 : 0.18
        this.put(pick(red && !each ? this.set.ringRed : this.set.ring, seed), { x: cx, y: cy }, ring * 2 / 0.86, { alpha: (0.5 + 0.5 * progress) * dim, rot: seed })
        if (near && lead) this.put(pick(this.set.ringNear, seed), { x: cx, y: cy }, ring * 2 / 0.86, { alpha: near, rot: seed })
        if (outline && lead) this.put(pick(this.set.ringRed, seed), { x: cx, y: cy }, ring * 0.93 * 2 / 0.86, { rot: seed, alpha: 0.5 + 0.45 * progress })
        if (each && lead) this.put(red ? pick(this.set.ring, seed) : this.set.target, { x: cx, y: cy }, ring * 2 / 0.86 * 1.04, { alpha: 0.35 + 0.5 * progress, rot: seed + 1 })
        continue
      }
      const glyph = note.kind === 'lyric' && syl ? this.single(syl) : undefined
      const rot = island ? bearing(lane) : seed
      if (each) this.put(pick(red ? this.set.splatInk : this.set.splatRed, seed), p, radius * 0.34 * scale * (0.5 + 0.5 * progress), { rot, alpha: 0.5 * progress })
      // 外框樣式：音符外緣加一圈朱紅框。
      const lyricBlob = !!glyph || (note.kind === 'lyric' && !this.inkGlyphs)
      if (outline) {
        const r = radius * scale * (lyricBlob ? 0.135 * (0.4 + 0.6 * progress) : 0.085 * (0.45 + 0.55 * progress))
        this.put(pick(this.set.noteRing, seed), p, r * 2 / 0.86, { rot, alpha: 0.6 + 0.4 * progress })
      }
      // 非墨文歌的歌詞音符：一樣是歌詞的大墨塊，只是沒有墨文筆勢。
      if (lyricBlob) {
        const size = radius * 0.46 * scale * (0.4 + 0.6 * progress)
        const blobs = red && !each ? (island ? this.set.lyricIslandRed : this.set.lyricRed)
          : (island ? this.set.lyricIsland : this.set.lyric)
        const blob = pick(blobs, seed)
        this.put(blob, p, size, { rot, alpha: 0.3 + 0.7 * progress })
        if (near) this.put(pick(island ? this.set.lyricIslandNear : this.set.lyricNear, seed), p, size, { rot, alpha: near })
        const texture = glyph && strokeTexture(glyph, lane, this.theme, red && !each ? 'ink' : 'red')
        if (texture) {
          const unit = radius / VERTEX_UNITS / STROKE_PX_PER_UNIT * strokeFit
          this.put(texture, p, 0, { scale: unit * scale * (0.45 + 0.55 * progress), alpha: clamp((progress - 0.15) / 0.5) })
        }
      } else {
        const size = radius * 0.25 * scale * (0.45 + 0.55 * progress)
        const dots = each ? (red ? this.set.dot : this.set.dotRed)
          : island ? (red ? this.set.dotIslandRed : this.set.dotIsland)
          : red ? this.set.dotRed : this.set.dot
        const dot = pick(dots, seed)
        this.put(dot, p, size, { rot, alpha: 0.4 + 0.6 * progress })
        if (near) this.put(pick(island ? this.set.dotIslandNear : this.set.dotNear, seed), p, size, { rot, alpha: near })
      }
    }
    void accent
    for (let i = this.used; i < this.ink.children.length; i++) this.ink.children[i].visible = false
  }
}
