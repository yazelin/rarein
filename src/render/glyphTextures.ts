import { Rectangle, Texture } from 'pixi.js'
import type { Glyph } from '../../vendor/octaink/core/types'
import { blankGlyph } from '../../vendor/octaink/core/glyph'
import { renderGlyph } from '../../vendor/octaink/renderer/svg-renderer'
import { THEMES, type Theme } from './theme'

const capacity = 256
type Entry = { pending: Promise<Texture>; texture?: Texture }
const cache = new Map<string, Entry>()
const hex = (color: number) => '#' + color.toString(16).padStart(6, '0')

async function rasterize(glyph: Glyph, theme: Theme, size: number) {
  const { ink, paper } = THEMES[theme]
  const svg = renderGlyph(glyph, {
    ink: hex(ink), background: hex(paper), rotation: 0, terminalSize: 1.35, size,
  }, { transparent: true, id: 'rarein' })
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }))
  try {
    const image = new Image()
    image.src = url
    await image.decode()
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = size
    canvas.getContext('2d')!.drawImage(image, 0, 0, size, size)
    if (theme === 'dark') canvas.getContext('2d')!.drawImage(image, 0, 0, size, size)
    return Texture.from(canvas)
  } finally {
    URL.revokeObjectURL(url)
  }
}

function lookup(glyph: Glyph, theme: Theme, size: number): Entry {
  const key = JSON.stringify([glyph, theme, size])
  const hit = cache.get(key)
  if (hit) {
    cache.delete(key)
    cache.set(key, hit)
    return hit
  }

  const entry: Entry = { pending: rasterize(glyph, theme, size) }
  cache.set(key, entry)
  entry.pending.then(texture => {
    entry.texture = texture
  }, error => {
    if (cache.get(key) === entry) cache.delete(key)
    console.error(error)
  })
  if (cache.size > capacity) {
    const oldest = cache.keys().next().value!
    const evicted = cache.get(oldest)!
    cache.delete(oldest)
    void evicted.pending.then(texture => texture.destroy(true), () => {})
  }
  return entry
}

export function glyphTexture(glyph: Glyph, theme: Theme, size: number): Promise<Texture> {
  return lookup(glyph, theme, size).pending
}

export function drawableGlyph(glyph: Glyph, theme: Theme, size: number) {
  return lookup(glyph, theme, size).texture
}

/** 墨文裡 viewBox 512 的單位數：頂點離中心 160（innerRadius 與 outerRadius 的平均）。 */
export const GLYPH_UNITS = 512
export const VERTEX_UNITS = 160

function removeLayer(svg: string, layer: string) {
  const open = svg.indexOf(`<g data-layer="${layer}"`)
  if (open < 0) return svg
  const tag = /<(\/?)g\b[^>]*>/g
  tag.lastIndex = open
  let depth = 0
  for (let m = tag.exec(svg); m; m = tag.exec(svg)) {
    depth += m[1] ? -1 : (m[0].endsWith('/>') ? 0 : 1)
    if (depth === 0) return svg.slice(0, open) + svg.slice(tag.lastIndex)
  }
  return svg
}

async function rasterSvg(svg: string, size: number, theme: Theme, passes = 2) {
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }))
  try {
    const image = new Image()
    image.src = url
    await image.decode()
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = size
    const g = canvas.getContext('2d')!
    g.drawImage(image, 0, 0, size, size)
    if (theme === 'dark') g.drawImage(image, 0, 0, size, size)
    return Texture.from(canvas)
  } finally {
    URL.revokeObjectURL(url)
  }
}

/** 八方位都空、中央空的八角環，一筆寫成。 */
export const voidGlyph: Glyph = { ...blankGlyph(), core: 'void' }

const rings = new Map<string, Promise<Texture>>()
const pinned = new Set<Texture>()
/** 標記某張環貼圖正被舞台使用，淘汰快取時不得銷毀。 */
export function pinRing(texture: Texture) { pinned.add(texture) }
export function unpinRing(texture: Texture) { pinned.delete(texture) }

/** 舞台大環。texture 涵蓋 512 單位，頂點在 160 單位處。 */
export function ringTexture(theme: Theme, size: number): Promise<Texture> {
  const key = theme + size
  let hit = rings.get(key)
  if (hit) {
    // 重新排到最後，淘汰時保留最近使用的。
    rings.delete(key)
    rings.set(key, hit)
    return hit
  }
  const { ink, paper } = THEMES[theme]
  const svg = renderGlyph(voidGlyph, { ink: hex(ink), background: hex(paper), rotation: 0, size, terminalSize: 1.1, strokeWidth: 26 },
    { transparent: true, id: 'ring' })
  const made: Promise<Texture> = rasterSvg(svg, size, theme, 3)
  rings.set(key, hit = made)
  made.catch(() => { if (rings.get(key) === made) rings.delete(key) })
  while (rings.size > 3) {
    const [oldKey, old] = rings.entries().next().value!
    if (oldKey === key) break
    rings.delete(oldKey)
    void old.then(t => { if (!pinned.has(t)) t.destroy(true) }, () => {})
  }
  return hit
}

const crops = new Map<Glyph, Map<number, Entry>>()
/** 裁切貼圖每個單位幾個像素；筆勢可能伸出 512 單位的畫布，所以改用 -128…640 的大畫布再裁。 */
export const STROKE_PX_PER_UNIT = 1.25
const cropHalfUnits = 130
const margin = 128

async function rasterCrop(svg: string, theme: Theme, lane: number, hollow: boolean) {
  const span = GLYPH_UNITS + margin * 2
  const wide = svg.replace(/viewBox="0 0 512 512"/, `viewBox="${-margin} ${-margin} ${span} ${span}"`)
  const px = Math.round(span * STROKE_PX_PER_UNIT)
  const url = URL.createObjectURL(new Blob([wide.replace(/ width="\d+" height="\d+"/, ` width="${px}" height="${px}"`)], { type: 'image/svg+xml' }))
  try {
    const image = new Image()
    image.src = url
    await image.decode()
    const angle = (lane * 45 - 90) * Math.PI / 180
    const size = Math.round(cropHalfUnits * 2 * STROKE_PX_PER_UNIT)
    const cx = (margin + GLYPH_UNITS / 2 + Math.cos(angle) * VERTEX_UNITS) * STROKE_PX_PER_UNIT
    const cy = (margin + GLYPH_UNITS / 2 + Math.sin(angle) * VERTEX_UNITS) * STROKE_PX_PER_UNIT
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = size
    const g = canvas.getContext('2d')!
    const draw = () => g.drawImage(image, cx - size / 2, cy - size / 2, size, size, 0, 0, size, size)
    draw()
    if (theme === 'dark') draw()
    if (hollow) {
      // 挖掉頂點附近（筆勢根部的平切口），改由墨團接住。
      const k = STROKE_PX_PER_UNIT, mid = size / 2
      const mask = g.createRadialGradient(mid, mid, 14 * k, mid, mid, 40 * k)
      mask.addColorStop(0, 'rgba(0,0,0,0)')
      mask.addColorStop(1, 'rgba(0,0,0,1)')
      g.globalCompositeOperation = 'destination-in'
      g.fillStyle = mask
      g.fillRect(0, 0, size, size)
    }
    return Texture.from(canvas)
  } finally {
    URL.revokeObjectURL(url)
  }
}

let budget = 1
/** 每幀最多開始幾張新的筆勢貼圖（每張要點陣化一份大 SVG，集中做會卡畫面）。 */
export function resetStrokeBudget(n = 1) { budget = n }

/** 只含端點筆勢的字形貼圖（去掉主環、接縫、暈染），以該方位的頂點為中心裁切。 */
export function strokeTexture(glyph: Glyph, lane: number, theme: Theme, tone: 'ink' | 'red' = 'ink'): Texture | undefined {
  // 數字鍵：每幀都會呼叫，不能再組字串。glyph 物件由舞台快取，身分穩定。
  const key = lane + (theme === 'dark' ? 9 : 0) + (tone === 'red' ? 18 : 0)
  let perGlyph = crops.get(glyph)
  let entry = perGlyph?.get(key)
  if (!entry && budget <= 0) return undefined
  if (!entry) {
    budget--
    if (!perGlyph) {
      crops.set(glyph, perGlyph = new Map())
      if (crops.size > capacity) {
        const [oldGlyph, oldMap] = crops.entries().next().value!
        crops.delete(oldGlyph)
        for (const old of oldMap.values()) void old.pending.then(t => t.destroy(true), () => {})
      }
    }
    const { ink, paper, accent } = THEMES[theme]
    let svg = renderGlyph(glyph, { ink: hex(tone === 'red' ? accent : ink), background: hex(paper), rotation: 0, terminalSize: 1.35, size: GLYPH_UNITS },
      { transparent: true, id: 'stroke' })
    for (const layer of ['main-stroke', 'seam', 'bleeding']) svg = removeLayer(svg, layer)
    const made: Entry = { pending: rasterCrop(svg, theme, lane, tone === 'red') }
    perGlyph.set(key, entry = made)
    const map = perGlyph
    made.pending.then(t => { made.texture = t }, error => { map.delete(key); console.error(error) })
  }
  return entry.texture
}
