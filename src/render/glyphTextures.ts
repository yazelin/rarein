import { Texture } from 'pixi.js'
import type { Glyph } from '../../vendor/octaink/core/types'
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
