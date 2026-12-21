import { Texture } from 'pixi.js'
import type { Glyph } from '../../vendor/octaink/core/types'
import { renderGlyph } from '../../vendor/octaink/renderer/svg-renderer'
import { THEMES, type Theme } from './theme'

const cache = new Map<string, Promise<Texture>>()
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

export function glyphTexture(glyph: Glyph, theme: Theme, size: number): Promise<Texture> {
  const key = JSON.stringify([glyph, theme, size])
  let result = cache.get(key)
  if (!result) {
    result = rasterize(glyph, theme, size).catch(error => {
      cache.delete(key)
      throw error
    })
    cache.set(key, result)
  }
  return result
}
