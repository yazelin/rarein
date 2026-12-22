import { blankGlyph } from '../../vendor/octaink/core/glyph'
import type { Glyph } from '../../vendor/octaink/core/types'
import { renderGlyph } from '../../vendor/octaink/renderer/svg-renderer'
import type { Grade } from '../core/judge'
import { read } from '../songs'
import { createLiveInk, type InkLook, type LiveInk } from './liveInk'
import { THEMES, type Theme } from './theme'
import { beatAt, NO_BEAT, ringSwell, type Beat } from './beat'

export type InkFactory = (host: HTMLElement, onLost: () => void, onRestored: () => void) => LiveInk | null

export type Energy = {
  fps: number; bpm: number; offset: number; duration: number
  low: number[]; full: number[]; vocal: number[]
  drums: [number, number][]
  sections: { from: number; to: number; kind: string }[]
}

const GLYPH_UNITS = 512
const VERTEX_UNITS = 160
const MASK_PX = 1024
const rgb = (hex: number): [number, number, number] => [(hex >> 16 & 255) / 255, (hex >> 8 & 255) / 255, (hex & 255) / 255]
const clamp = (x: number, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, x))
const ease = (current: number, target: number, dt: number, rate: number) => current + (target - current) * (1 - Math.exp(-rate * dt))
const voidGlyph: Glyph = { ...blankGlyph(), core: 'void' }


async function svgImage(glyph: Glyph, strokeWidth?: number) {
  const svg = renderGlyph(glyph, { ink: '#000000', background: '#ffffff', rotation: 0, size: MASK_PX, terminalSize: 1.1, strokeWidth },
    { transparent: true, id: 'mask' })
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }))
  try {
    const image = new Image()
    image.src = url
    await image.decode()
    return image
  } finally {
    URL.revokeObjectURL(url)
  }
}

let ringCache: Promise<HTMLImageElement> | undefined
const ringImage = () => ringCache ??= svgImage(voidGlyph, 20)
const glyphCache = new Map<Glyph, Promise<HTMLImageElement>>()
const glyphImage = (glyph: Glyph) => {
  let hit = glyphCache.get(glyph)
  if (!hit) {
    glyphCache.set(glyph, hit = svgImage(glyph))
    if (glyphCache.size > 64) glyphCache.delete(glyphCache.keys().next().value!)
  }
  return hit
}

/**
 * 背景活墨：大墨環平時穩住字形、重拍時被震開再聚回；鼓點在環外注墨；
 * 副歌加濃加快並從環上滴朱紅；唱到的整行墨文淡淡浮現在環後。
 * 對比刻意壓低，音符、判定點與介面永遠比它清楚。
 */
export class Backdrop {
  ink: LiveInk | null = null
  energy?: Energy
  private theme: Theme
  private w = 1
  private h = 1
  private cx = 0.5
  private cy = 0.5
  private radius = 100
  private strength = 1
  private motion = 1
  private swell = 0
  private lyric: Glyph[] = []
  private maskToken = 0
  private lastTime = -1
  private drumIndex = 0
  private beatIndex = -1
  private pulse = 0
  private bar = 0
  private kick = 0
  private chorus = 0
  private level = 0.4
  private idleClock = 0
  private quality = 1
  /** 最近 60 幀的間隔（秒），用來判斷是否守不住 60fps。 */
  private recent: number[] = []
  private disposed = false
  private seed = 7
  private raf = 0
  private last = 0
  private visible = true
  /** 歌曲時間來源。回傳 null 表示沒有歌在播（選歌、暫停、結算），背景改為閒置流動。 */
  source: (() => number | null) | null = null

  private host: HTMLElement
  private create: InkFactory
  private reduced: boolean
  private lostInk: LiveInk | null = null

  /** create 可由測試注入假的流體層；預設用真的 WebGL2 版本（jsdom 沒有 WebGL，不建）。 */
  constructor(host: HTMLElement, theme: Theme, reducedMotion: boolean, create?: InkFactory) {
    this.theme = theme
    this.host = host
    this.reduced = reducedMotion
    this.create = create ?? (/jsdom/i.test(navigator.userAgent) ? () => null : createLiveInk)
    if (!reducedMotion) this.ink = this.make()
  }

  private make(): LiveInk | null {
    return this.create(this.host, () => {
      // context 丟失：先退回非活墨（Stage 看 active 改回自畫紙面與八角環），等瀏覽器還原再重建。
      this.lostInk = this.ink
      this.ink = null
    }, () => this.restore())
  }

  /** WebGL context 還原後重建流體層並重排。 */
  private restore() {
    if (this.disposed || this.reduced) return
    this.lostInk?.dispose()
    this.lostInk = null
    this.ink = this.make()
    if (!this.ink) return
    this.ink.canvas.style.display = this.visible ? '' : 'none'
    this.layout(this.w, this.h, this.cx, this.cy, this.radius)
  }

  get active() { return this.ink !== null }

  setVisible(visible: boolean) {
    this.visible = visible
    if (this.ink) this.ink.canvas.style.display = visible ? '' : 'none'
  }

  /** 啟動自己的動畫迴圈（與 Pixi 的計時器分開，選歌與結算畫面也會動）。 */
  run() {
    const loop = (now: number) => {
      this.raf = requestAnimationFrame(loop)
      this.tick(now)
    }
    this.raf = requestAnimationFrame(loop)
  }

  /** 動畫迴圈的一格：分頁隱藏或畫面隱藏時不畫。 */
  tick(now: number) {
    const dt = this.last ? Math.min((now - this.last) / 1000, 0.1) : 1 / 60
    this.last = now
    if (this.visible && !document.hidden) this.frame(dt, this.source?.() ?? null)
  }

  private random() {
    this.seed = (this.seed * 1664525 + 1013904223) >>> 0
    return this.seed / 4294967296
  }

  private loadId = 0
  async load(dir: string) {
    const id = ++this.loadId
    this.energy = undefined
    try {
      const energy = await (await read(dir + '/energy.json')).json() as Energy
      if (!this.disposed && id === this.loadId) this.energy = energy
    } catch { /* 沒有能量資料時，背景只剩節拍與鼓點以外的緩慢流動。 */ }
  }

  setTheme(theme: Theme) { this.theme = theme }
  setStrength(strength: number) { this.strength = strength }
  /** 畫面律動倍數（強 1、弱 0.5、關 0）。 */
  setMotion(motion: number) { this.motion = Math.max(0, motion) }

  /** 某個歌曲時間的拍子；沒有能量資料（還沒載入）時沒有拍子。遊玩畫面用它讓判定點與墨圈同一拍。 */
  beatAt(time: number | null): Beat {
    return time === null || !this.energy ? NO_BEAT : beatAt(time, this.energy)
  }

  /** 連段里程碑：沿墨環甩一圈墨（只在活墨層可用時；律動關時不呼叫）。 */
  sweep(strength = 1) {
    if (!this.ink || strength <= 0) return
    const R = this.radius
    const n = 16
    for (let k = 0; k < n; k++) {
      const a = k / n * Math.PI * 2 - Math.PI / 2
      const d = R * 1.02
      const v = 0.55 * strength
      // 切線方向為主、略朝外，墨沿著環被甩出去。
      this.deposit(this.cx + Math.cos(a) * d, this.cy + Math.sin(a) * d,
        (-Math.sin(a) + 0.35 * Math.cos(a)) * v, (Math.cos(a) + 0.35 * Math.sin(a)) * v,
        0.16 * strength, k % 4 === 0 ? 0.5 * strength : 0, R * 0.09)
    }
    this.kick = Math.min(1, this.kick + 0.6 * strength)
  }

  /** 環的圓心與半徑用畫面像素；與 stageGeometry 一致。 */
  layout(w: number, h: number, cx: number, cy: number, radius: number) {
    this.w = w; this.h = h; this.cx = cx; this.cy = cy; this.radius = radius
    this.ink?.resize(w, h, this.quality)
    this.ink?.setBox(this.box(1))
    this.ink?.setClear(cx / w, cy / h, radius / Math.min(w, h))
    void this.buildMask()
  }

  private box(scale: number): [number, number, number, number] {
    const size = GLYPH_UNITS * this.radius / VERTEX_UNITS * scale
    return [(this.cx - size / 2) / this.w, (this.cy - size / 2) / this.h, size / this.w, size / this.h]
  }

  setLyric(glyphs: Glyph[]) {
    this.lyric = glyphs
    void this.buildMask()
  }

  private async buildMask() {
    const ink = this.ink
    if (!ink) return
    const token = ++this.maskToken
    const glyphs = this.lyric
    let images: HTMLImageElement[]
    try { images = await Promise.all([ringImage(), ...glyphs.map(glyphImage)]) } catch { return } // 遮罩載入失敗就保留舊遮罩
    const [ring, ...parts] = images
    if (token !== this.maskToken || this.disposed || !this.ink) return
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = MASK_PX
    const g = canvas.getContext('2d')!
    // 環：兩次疊上讓毛筆飛白處不致太透。
    g.drawImage(ring, 0, 0, MASK_PX, MASK_PX)
    g.drawImage(ring, 0, 0, MASK_PX, MASK_PX)
    if (parts.length) {
      g.globalAlpha = 0.3
      const px = MASK_PX / GLYPH_UNITS
      const size = Math.min(1.6, 3.6 / parts.length) * (VERTEX_UNITS * px)
      parts.forEach((image, i) => {
        const x = MASK_PX / 2 + (i - (parts.length - 1) / 2) * size * 0.7 - size / 2
        g.drawImage(image, x, MASK_PX / 2 - size / 2, size, size)
      })
    }
    ink.setMask(canvas, this.box(1))
  }

  private at(time: number, kind: 'low' | 'full' | 'vocal') {
    const e = this.energy
    if (!e) return 0.4
    const i = clamp(Math.floor(time * e.fps), 0, e[kind].length - 1)
    return e[kind][i]
  }

  private kindAt(time: number) {
    for (const s of this.energy?.sections ?? []) if (time >= s.from && time < s.to) return s.kind
    return 'intro'
  }

  private deposit(x: number, y: number, vx: number, vy: number, gray: number, red: number, radius: number) {
    this.ink?.inject(x / this.w, y / this.h, vx, vy, gray, red, radius / Math.min(this.w, this.h))
  }

  /** 在某個方位的角（0 到 7 順時針、從上方起）注入墨。 */
  private vertex(lane: number, distance = 1) {
    const a = (lane * 45 - 90) * Math.PI / 180
    return { x: this.cx + Math.cos(a) * this.radius * distance, y: this.cy + Math.sin(a) * this.radius * distance, a }
  }

  hit(lane: number, grade: Grade) {
    if (!this.ink) return
    const R = this.radius
    const power = grade === 'perfect' ? 1 : grade === 'great' ? 0.7 : grade === 'good' ? 0.45 : 0
    this.kick = Math.min(1, this.kick + 0.35 * power)
    if (grade === 'miss') {
      const p = lane === 8 ? { x: this.cx, y: this.cy, a: 0 } : this.vertex(lane, 0.92)
      this.deposit(p.x, p.y, 0, 0.12, 0.05, 0, R * 0.12)
      return
    }
    if (lane === 8) {
      for (let k = 0; k < 4; k++) {
        const a = k * Math.PI / 2 + 0.4
        this.deposit(this.cx + Math.cos(a) * R * 0.1, this.cy + Math.sin(a) * R * 0.1,
          Math.cos(a) * 0.5 * power, Math.sin(a) * 0.5 * power, 0.14 * power, grade === 'perfect' ? 0.4 : 0, R * 0.13)
      }
      return
    }
    const p = this.vertex(lane)
    this.deposit(p.x, p.y, Math.cos(p.a) * 0.9 * power, Math.sin(p.a) * 0.9 * power,
      0.3 * power, grade === 'perfect' ? 0.7 : 0, R * 0.14)
  }

  private look(): InkLook {
    const p = THEMES[this.theme]
    const dark = this.theme === 'dark'
    const c = this.chorus, s = this.strength
    return {
      ink: rgb(p.ink), accent: rgb(p.accent),
      ringAlpha: s * (0.62 + 0.18 * c + 0.1 * this.pulse + 0.08 * this.kick),
      washAlpha: s * (dark ? 0.2 : 0.24) * (0.7 + 0.5 * c),
      redAlpha: s * (0.34 + 0.22 * c),
      outline: 0.92,
      recover: 1.5 + 0.5 * c,
      drag: 3.6 - 1.5 * c,
      fade: 0.95 - 0.25 * c,
    }
  }

  /** 每幀呼叫。time 為歌曲秒數；沒有歌曲在播（選歌、結算）時傳 null。 */
  frame(dt: number, time: number | null) {
    const ink = this.ink
    if (!ink || this.disposed) return
    // 音遊要守住 60fps：最近 60 幀有四分之一慢於 50fps，就降低墨層解析度（降到 0.5 倍為止，不再回升）。
    // 0.1 秒以上的單次卡頓（切分頁、載入）不算。
    if (dt < 0.1) {
      this.recent.push(dt)
      if (this.recent.length > 60) this.recent.shift()
      if (this.recent.length === 60 && this.quality > 0.55 && this.recent.filter(d => d > 1 / 50).length >= 15) {
        this.quality = Math.max(0.5, this.quality - 0.2)
        this.recent.length = 0
        ink.resize(this.w, this.h, this.quality)
      }
    }
    const R = this.radius
    const e = this.energy
    this.pulse = 0
    this.swell = 0
    this.bar = Math.max(0, this.bar - dt * 3)
    this.kick = Math.max(0, this.kick - dt * 3.2)
    if (time === null || !e) {
      // 閒置：緩慢呼吸與偶爾的墨滴，讓選歌與結算畫面也是活的。
      this.chorus = ease(this.chorus, 0, dt, 1)
      this.idleClock += dt
      if (this.idleClock > 1.4) {
        this.idleClock = 0
        const k = Math.floor(this.random() * 8)
        const p = this.vertex(k, 1.3)
        this.deposit(p.x, p.y, -Math.cos(p.a) * 0.2 + Math.sin(p.a) * 0.25, -Math.sin(p.a) * 0.2 - Math.cos(p.a) * 0.25, 0.1, 0, R * 0.2)
      }
      ink.setBox(this.box(1 + 0.004 * Math.sin(performance.now() / 1300)))
      ink.frame(dt, this.look())
      return
    }
    const kind = this.kindAt(time)
    const quiet = kind === 'intro' || kind === 'outro' ? 0.45 : kind === 'bridge' ? 0.6 : kind === 'interlude' ? 0.7 : 1
    const slowFull = this.at(time, 'full')
    this.level = ease(this.level, slowFull, dt, 2)
    this.chorus = ease(this.chorus, kind === 'chorus' ? 1 : clamp((this.level - 0.7) * 1.5, 0, 0.45), dt, 1.6)
    if (time < this.lastTime - 0.2) { this.drumIndex = 0; this.beatIndex = -1 }
    this.lastTime = time
    // 節拍：由歌曲時間直接算出（跟判定點用同一個公式），每拍放大墨圈，每小節第一拍較重，副歌更強。
    const now = beatAt(time, e)
    this.pulse = now.pulse * (now.down ? 1 : 0.6) * this.motion
    this.swell = ringSwell(now, this.motion)
    const beat = (time - e.offset) * e.bpm / 60
    const index = Math.floor(beat)
    if (index !== this.beatIndex && time >= e.offset) {
      this.beatIndex = index
      if (index % 4 === 0) {
        this.bar = 1
        if (this.chorus > 0.5) {
          // 副歌每小節從環上滴兩點朱紅。
          for (let n = 0; n < 2; n++) {
            const p = this.vertex(Math.floor(this.random() * 8))
            this.deposit(p.x, p.y, Math.cos(p.a) * 0.25, Math.sin(p.a) * 0.25, 0, 0.5, R * 0.09)
          }
        }
      }
    }
    // 鼓點：在環外兩個方位之間注墨；重鼓同時把環朝外震開。
    while (this.drumIndex < e.drums.length && e.drums[this.drumIndex][0] <= time) {
      const [t, v] = e.drums[this.drumIndex++]
      if (time - t > 0.25) continue
      const a = ((Math.floor(this.random() * 8) * 45 + 22.5) - 90) * Math.PI / 180
      const d = R * (1.15 + 0.35 * this.random())
      const tangent = (this.random() < 0.5 ? -1 : 1) * 0.35
      this.deposit(this.cx + Math.cos(a) * d, this.cy + Math.sin(a) * d,
        -Math.sin(a) * tangent - Math.cos(a) * 0.12, Math.cos(a) * tangent - Math.sin(a) * 0.12,
        (0.09 + 0.12 * v) * quiet * (1 + 0.5 * this.chorus), 0, R * (0.16 + 0.1 * v))
      if (v > 0.5) {
        this.kick = Math.min(1, this.kick + 0.5 * v)
        const parity = this.drumIndex % 2
        for (let k = parity; k < 8; k += 2) {
          const p = this.vertex(k)
          this.deposit(p.x, p.y, Math.cos(p.a) * 0.2 * v * quiet, Math.sin(p.a) * 0.2 * v * quiet, 0, 0, R * 0.12)
        }
      }
    }
    ink.setBox(this.box(1 + this.swell + this.motion * (0.004 * this.kick + 0.003 * this.at(time, 'low'))))
    ink.frame(dt, this.look())
  }

  get pulseValue() { return this.pulse }
  get chorusValue() { return this.chorus }
  get barValue() { return this.bar }

  dispose() {
    this.disposed = true
    cancelAnimationFrame(this.raf)
    this.ink?.dispose()
    this.lostInk?.dispose()
    this.ink = null
    this.lostInk = null
  }
}
