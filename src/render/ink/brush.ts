import { canvas, rng } from './rng'

type Ctx = CanvasRenderingContext2D

/** 不規則封閉輪廓（極座標加諧波擾動），平滑連線。 */
function contour(g: Ctx, cx: number, cy: number, r: number, jitter: number, rnd: () => number, scale = 1) {
  const n = 22
  const a1 = rnd() * 6.28, a2 = rnd() * 6.28, a3 = rnd() * 6.28
  const pts: [number, number][] = []
  for (let i = 0; i < n; i++) {
    const t = i / n * Math.PI * 2
    const k = 1 + jitter * (0.55 * Math.sin(2 * t + a1) + 0.35 * Math.sin(3 * t + a2) + 0.25 * Math.sin(5 * t + a3) + (rnd() - 0.5) * 0.25)
    pts.push([cx + Math.cos(t) * r * k * scale, cy + Math.sin(t) * r * k * scale])
  }
  g.beginPath()
  for (let i = 0; i < n; i++) {
    const [x0, y0] = pts[i], [x1, y1] = pts[(i + 1) % n]
    const mx = (x0 + x1) / 2, my = (y0 + y1) / 2
    if (i === 0) {
      const [px, py] = pts[n - 1]
      g.moveTo((px + x0) / 2, (py + y0) / 2)
    }
    g.quadraticCurveTo(x0, y0, mx, my)
  }
  g.closePath()
}

/** 飛白：用 destination-out 刮出短絲痕。 */
function dryStreaks(g: Ctx, rnd: () => number, count: number, area: (r: () => number) => [number, number, number, number], alpha = 0.55) {
  g.save()
  g.globalCompositeOperation = 'destination-out'
  g.lineCap = 'round'
  for (let i = 0; i < count; i++) {
    const [x0, y0, x1, y1] = area(rnd)
    g.strokeStyle = `rgba(0,0,0,${alpha * (0.4 + rnd() * 0.6)})`
    g.lineWidth = 0.5 + rnd() * 1.4
    g.beginPath()
    g.moveTo(x0, y0)
    g.lineTo(x1, y1)
    g.stroke()
  }
  g.restore()
}

export interface BlobOptions {
  seed: number
  /** 墨的濃度，歌詞音符用淡墨，筆勢才看得到。 */
  density?: number
  splash?: number
  island?: boolean
  jitter?: number
  size?: number
}

/** 把形狀畫在小畫布再放大，得到不靠 ctx.filter 的柔邊（Safari 也能用）。 */
function soft(size: number, divisor: number, paint: (g: Ctx, k: number) => void) {
  const small = Math.max(8, Math.round(size / divisor))
  const { c, g } = canvas(small)
  paint(g, small / size)
  const { c: big, g: bg } = canvas(size)
  bg.imageSmoothingEnabled = true
  bg.imageSmoothingQuality = 'high'
  bg.drawImage(c, 0, 0, size, size)
  return big
}

/** 毛筆點下去的墨團：外圍淡暈、核心濃、邊緣粗糙飛白、帶濺點。 */
export function inkBlob(color: string, o: BlobOptions) {
  const size = o.size ?? 128
  const { c, g } = canvas(size)
  const rnd = rng(o.seed)
  const half = size / 2
  const r = size * 0.19
  const density = o.density ?? 1
  const jitter = o.jitter ?? 0.2
  g.fillStyle = color
  // 濺點
  const splash = o.splash ?? 1
  for (let i = 0; i < 9 * splash; i++) {
    const a = rnd() * 6.28, d = r * (1.3 + rnd() * 1.1), s = (0.8 + rnd() * rnd() * 4.2) * (size / 128)
    g.globalAlpha = 0.85 * density
    g.beginPath()
    g.ellipse(half + Math.cos(a) * d, half + Math.sin(a) * d, s, s * (0.6 + rnd() * 0.4), a, 0, 6.28)
    g.fill()
  }
  // 柔和暈染（先畫小再放大）
  g.globalAlpha = 0.5 * density
  g.drawImage(soft(size, 6, (sg, k) => {
    sg.fillStyle = color
    sg.scale(k, k)
    contour(sg, half, half, r * 1.28, jitter, rng(o.seed + 3))
    sg.fill()
  }), 0, 0)
  g.globalAlpha = 0.35 * density
  g.drawImage(soft(size, 10, (sg, k) => {
    sg.fillStyle = color
    sg.scale(k, k)
    contour(sg, half, half, r * 1.05, jitter, rng(o.seed + 99))
    sg.fill()
  }), 0, 0)
  // 主體
  g.globalAlpha = (0.5 + 0.45 * density) * Math.min(1, density + 0.25)
  contour(g, half, half, r, jitter, rng(o.seed + 99))
  g.fill()
  // 邊緣顆粒：沿輪廓內外撒細點，邊就不會像向量
  g.globalAlpha = 0.75 * density
  for (let i = 0; i < 70; i++) {
    const a = rnd() * 6.28, d = r * (0.88 + rnd() * 0.3), s = 0.4 + rnd() * 1.4
    g.beginPath()
    g.arc(half + Math.cos(a) * d, half + Math.sin(a) * d, s * size / 128, 0, 6.28)
    g.fill()
  }
  // 乾燥時墨聚在邊緣：外緣一圈較濃，中心有濃淡斑
  g.globalAlpha = 0.55 * density
  g.strokeStyle = color
  g.lineWidth = size * 0.018
  contour(g, half, half, r * 0.97, jitter, rng(o.seed + 99))
  g.stroke()
  for (let i = 0; i < 3; i++) {
    g.globalAlpha = 0.16 * density
    contour(g, half + (rnd() - 0.5) * r * 0.7, half + (rnd() - 0.5) * r * 0.7, r * (0.25 + rnd() * 0.2), 0.3, rng(o.seed + 5 + i))
    g.fill()
  }
  g.globalAlpha = 1
  // 飛白：順著邊緣切線的短絲
  dryStreaks(g, rnd, 22, r2 => {
    const a = r2() * 6.28, d = r * (0.55 + r2() * 0.45), l = r * (0.15 + r2() * 0.35)
    const x = half + Math.cos(a) * d, y = half + Math.sin(a) * d
    return [x, y, x - Math.sin(a) * l, y + Math.cos(a) * l]
  }, 0.4)
  // 孤島：兩側各斷一刀（刀口垂直於行進方向，行進方向為貼圖 +x）
  if (o.island) {
    g.save()
    g.globalCompositeOperation = 'destination-out'
    g.lineCap = 'butt'
    g.lineWidth = size * 0.03
    g.strokeStyle = '#000'
    for (const side of [-1, 1]) {
      g.beginPath()
      g.moveTo(half - r * 0.25, half + side * r * 0.4)
      g.lineTo(half + r * 0.35, half + side * r * 1.9)
      g.stroke()
    }
    g.restore()
  }
  return c
}

/** 毛筆畫一圈：粗細起伏、起筆收筆各一端、尾端飛白。 */
/** weight 調筆畫粗細：1 是大圈用的細筆；縮到音符大小的外框要更粗，筆壓與飛白才看得見。 */
export function brushRing(color: string, seed: number, size = 256, weight = 1) {
  const { c, g } = canvas(size)
  const rnd = rng(seed)
  const half = size / 2
  const r = size * 0.43
  const start = rnd() * 6.28
  const sweep = Math.PI * 2 * 1.06
  const steps = 90
  const width = (t: number) => {
    const taper = Math.min(1, t * 9) * (0.55 + 0.45 * Math.min(1, (1 - t) * 4))
    return size * 0.034 * weight * taper * (0.85 + 0.3 * Math.sin(t * 9 + seed))
  }
  for (const [layer, alpha, grow] of [[3, 0.08, 2.4], [2, 0.1, 1.7], [1, 0.14, 1.25], [0, 0.88, 1]] as const) {
    void layer
    g.fillStyle = color
    g.globalAlpha = alpha
    g.beginPath()
    const wob = (t: number) => Math.sin(t * 7 + seed) * size * 0.006 + t * size * 0.012
    for (let i = 0; i <= steps; i++) {
      const t = i / steps, a = start + t * sweep, w = width(t) * grow / 2
      const rr = r + wob(t) + w
      g[i ? 'lineTo' : 'moveTo'](half + Math.cos(a) * rr, half + Math.sin(a) * rr)
    }
    for (let i = steps; i >= 0; i--) {
      const t = i / steps, a = start + t * sweep, w = width(t) * grow / 2
      const rr = r + wob(t) - w
      g.lineTo(half + Math.cos(a) * rr, half + Math.sin(a) * rr)
    }
    g.closePath()
    g.fill()
  }
  g.globalAlpha = 1
  // 收筆飛白：越靠尾端越多
  dryStreaks(g, rnd, 150, r2 => {
    const t = Math.pow(r2(), 0.55) * 0.9 + 0.1
    const a = start + t * sweep, off = (r2() - 0.5) * size * 0.036
    const l = 0.03 + r2() * 0.12
    return [half + Math.cos(a) * (r + off), half + Math.sin(a) * (r + off),
      half + Math.cos(a + l) * (r + off), half + Math.sin(a + l) * (r + off)]
  }, 0.7)
  // 濺點
  g.fillStyle = color
  for (let i = 0; i < 6; i++) {
    const a = start + sweep + rnd() * 0.5, d = r + (rnd() - 0.3) * size * 0.05
    g.globalAlpha = 0.7
    g.beginPath()
    g.arc(half + Math.cos(a) * d, half + Math.sin(a) * d, 0.8 + rnd() * 1.8, 0, 6.28)
    g.fill()
  }
  g.globalAlpha = 1
  return c
}

/** 一筆拖出的墨痕：x=0 是筆頭（濃），x=寬度 是尾端（飛白）。 */
export function brushBand(color: string, seed: number, w = 256, h = 48) {
  const { c, g } = canvas(w, h)
  const rnd = rng(seed)
  const mid = h / 2
  const thick = (t: number) => h * (0.44 - 0.1 * t) * (0.9 + 0.2 * Math.sin(t * 13 + seed))
  for (const [alpha, grow] of [[0.08, 1.7], [0.12, 1.3], [0.85, 1]] as const) {
    g.fillStyle = color
    g.globalAlpha = alpha
    g.beginPath()
    for (let i = 0; i <= 40; i++) { const t = i / 40; g[i ? 'lineTo' : 'moveTo'](t * w, mid - thick(t) * grow) }
    for (let i = 40; i >= 0; i--) { const t = i / 40; g.lineTo(t * w, mid + thick(t) * grow) }
    g.closePath()
    g.fill()
  }
  g.globalAlpha = 1
  dryStreaks(g, rnd, 90, r2 => {
    const t0 = Math.pow(r2(), 0.7), y = mid + (r2() - 0.5) * h * 0.8
    const l = w * (0.05 + r2() * 0.25 * t0 + 0.2 * t0)
    return [t0 * w, y, Math.min(w, t0 * w + l), y + (r2() - 0.5) * 2]
  }, 0.8)
  // 尾端進一步淡出
  g.save()
  g.globalCompositeOperation = 'destination-in'
  const fade = g.createLinearGradient(0, 0, w, 0)
  fade.addColorStop(0, 'rgba(0,0,0,1)')
  fade.addColorStop(0.6, 'rgba(0,0,0,0.9)')
  fade.addColorStop(1, 'rgba(0,0,0,0.3)')
  g.fillStyle = fade
  g.fillRect(0, 0, w, h)
  g.restore()
  return c
}

/** 墨點（伴奏音符用，比歌詞團小而尖，濺點多）。 */
export function inkDot(color: string, seed: number, size = 96) {
  return inkBlob(color, { seed, size, splash: 1.8, jitter: 0.32, density: 1 })
}
