import { canvas, hex, rng } from './rng'
import { THEMES, type Theme } from '../theme'

const tile = 512
const cache = new Map<Theme, HTMLCanvasElement>()
const urls = new Map<Theme, string>()

/** 宣紙底：低對比雜訊、纖維、雲斑。可無縫平鋪。只在啟動與換主題時產生。 */
export function paperTexture(theme: Theme) {
  const hit = cache.get(theme)
  if (hit) return hit
  const { paper, ink } = THEMES[theme]
  const dark = theme === 'dark'
  const { c, g } = canvas(tile)
  const rnd = rng(dark ? 77 : 33)
  g.fillStyle = hex(paper)
  g.fillRect(0, 0, tile, tile)
  const wrap = (draw: (dx: number, dy: number) => void) => {
    for (const dx of [-tile, 0, tile]) for (const dy of [-tile, 0, tile]) draw(dx, dy)
  }
  // 雲斑：大面積濃淡
  for (let i = 0; i < 46; i++) {
    const x = rnd() * tile, y = rnd() * tile, r = 50 + rnd() * 110
    const light = rnd() < 0.5
    const tint = dark ? (light ? '255,250,240' : '0,0,0') : (light ? '255,255,250' : '120,105,85')
    const a = (dark ? 0.035 : 0.05) * (0.5 + rnd())
    wrap((dx, dy) => {
      const grad = g.createRadialGradient(x + dx, y + dy, 0, x + dx, y + dy, r)
      grad.addColorStop(0, `rgba(${tint},${a})`)
      grad.addColorStop(1, `rgba(${tint},0)`)
      g.fillStyle = grad
      g.fillRect(x + dx - r, y + dy - r, r * 2, r * 2)
    })
  }
  // 細顆粒
  for (let i = 0; i < 9000; i++) {
    const x = rnd() * tile, y = rnd() * tile, s = 0.5 + rnd() * 1.2
    const a = 0.02 + rnd() * 0.05
    g.fillStyle = dark ? `rgba(238,236,232,${a * 0.8})` : `rgba(60,50,40,${a})`
    g.fillRect(x, y, s, s)
  }
  // 纖維
  g.lineCap = 'round'
  for (let i = 0; i < 380; i++) {
    const x = rnd() * tile, y = rnd() * tile
    const len = 8 + rnd() * 30, ang = rnd() * Math.PI * 2, bend = (rnd() - 0.5) * 1.6
    const a = 0.04 + rnd() * 0.07
    g.strokeStyle = dark ? `rgba(238,236,232,${a * 0.7})` : (rnd() < 0.7 ? `rgba(90,75,60,${a})` : `rgba(255,255,255,${a * 2})`)
    g.lineWidth = 0.4 + rnd() * 0.7
    wrap((dx, dy) => {
      g.beginPath()
      g.moveTo(x + dx, y + dy)
      g.quadraticCurveTo(x + dx + Math.cos(ang + bend) * len * 0.5, y + dy + Math.sin(ang + bend) * len * 0.5,
        x + dx + Math.cos(ang) * len, y + dy + Math.sin(ang) * len)
      g.stroke()
    })
  }
  void ink
  cache.set(theme, c)
  return c
}

/** 邊緣暈染（暗角），整張螢幕一張。 */
export function vignetteTexture(theme: Theme) {
  const { c, g } = canvas(256)
  const grad = g.createRadialGradient(128, 128, 60, 128, 128, 182)
  const dark = theme === 'dark'
  grad.addColorStop(0, 'rgba(0,0,0,0)')
  grad.addColorStop(1, dark ? 'rgba(0,0,0,0.5)' : 'rgba(110,92,66,0.22)')
  g.fillStyle = grad
  g.fillRect(0, 0, 256, 256)
  return c
}

/** 給 CSS 用的紙紋網址（選歌、暫停等頁面）。 */
export function paperUrl(theme: Theme) {
  let url = urls.get(theme)
  if (!url) urls.set(theme, url = paperTexture(theme).toDataURL('image/png'))
  return url
}

export function applyPaper(theme: Theme) {
  const root = document.documentElement
  root.dataset.theme = theme
  if (/jsdom/i.test(navigator.userAgent)) return
  root.style.setProperty('--paper-img', `url(${paperUrl(theme)})`)
}
