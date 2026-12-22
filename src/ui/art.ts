import { ART } from './assets'
import type { Theme } from '../render/theme'

/**
 * 白色遮罩素材上色：毛筆邊框、等級墨團底、未及朱印。
 * 用 canvas 把白色換成主題色後轉成 blob 網址，放進 CSS 自訂屬性，所有 border-image、背景共用。
 * 上色完成前（或環境沒有 canvas）維持程式畫的邊框，不會出現破圖。
 */
const COLORS: Record<Theme, { ink: string; red: string; dim: string }> = {
  dark: { ink: '#eeece8', red: '#f25840', dim: '#9a948a' },
  light: { ink: '#141414', red: '#b83522', dim: '#6f6a62' },
}
/** frame.webp 四周約 56 像素是透明空白，裁掉後九宮格的粗細才好控制。切片寬度見 styles.css 的 border-image。 */
const FRAME_TRIM = 56
const cache = new Map<string, Promise<string>>()

function load(url: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image()
    // Larch 的遊戲卡在沙盒框裡跑（來源是 null），素材圖對它來說是別的網域；
    // 不帶 crossOrigin 讀進畫布會被視為汙染，toBlob 失敗，整套毛筆素材都上不了色。伺服器有回 Access-Control-Allow-Origin: *。
    img.crossOrigin = 'anonymous'
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error('素材載入失敗 ' + url))
    img.src = url
  })
}

export function tinted(url: string, color: string, alpha = 1, trim = 0): Promise<string> {
  const key = url + color + alpha + trim
  let hit = cache.get(key)
  if (!hit) {
    hit = load(url).then(img => {
      const canvas = document.createElement('canvas')
      canvas.width = img.naturalWidth - trim * 2
      canvas.height = img.naturalHeight - trim * 2
      const g = canvas.getContext('2d')
      if (!g) throw new Error('no canvas')
      g.drawImage(img, -trim, -trim)
      g.globalCompositeOperation = 'source-in'
      g.globalAlpha = alpha
      g.fillStyle = color
      g.fillRect(0, 0, canvas.width, canvas.height)
      return new Promise<string>((resolve, reject) =>
        canvas.toBlob(blob => (blob ? resolve(URL.createObjectURL(blob)) : reject(new Error('toBlob'))), 'image/webp', 0.92))
    })
    cache.set(key, hit)
    hit.catch(() => cache.delete(key))
  }
  return hit
}

/** 依主題設定 CSS 變數；回傳是否成功。 */
export async function applyArt(theme: Theme, root: HTMLElement = document.documentElement): Promise<boolean> {
  const c = COLORS[theme]
  try {
    const jobs: [string, Promise<string>][] = []
    if (ART.brushFrame) jobs.push(['--frame-ink', tinted(ART.brushFrame, c.ink, 1, FRAME_TRIM)], ['--frame-red', tinted(ART.brushFrame, c.red, 1, FRAME_TRIM)])
    if (ART.levelBlot) jobs.push(['--blot-ink', tinted(ART.levelBlot, c.ink, 0.5)], ['--blot-red', tinted(ART.levelBlot, c.red)])
    if (ART.rankSeal.wei) jobs.push(['--seal-wei', tinted(ART.rankSeal.wei, c.dim)])
    const urls = await Promise.all(jobs.map(j => j[1]))
    jobs.forEach(([name], i) => root.style.setProperty(name, `url("${urls[i]}")`))
    root.classList.add('art')
    return true
  } catch {
    root.classList.remove('art')
    return false
  }
}
