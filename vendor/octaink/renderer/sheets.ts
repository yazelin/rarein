import { rootGlyph } from '../core/glyph'
import type { InkDocument } from '../core/types'
import { TERMINAL_NAMES } from '../core/types'
import { inkStyle, type InkStyle } from './style'
import { escapeXml, glyphMarkup, RENDERER_VERSION, SVG_NS, svgMetadata } from './svg-renderer'

export function renderAtlas(settings: Partial<InkStyle> = {}, transparent = false, labels: readonly string[] = TERMINAL_NAMES): string {
  const style = inkStyle(settings)
  const pitch = 118
  const start = 79
  const extent = start + 8 * pitch + 10
  const cells = Array.from({ length: 64 }, (_, value) => {
    const x = start + value % 8 * pitch
    const y = start + Math.floor(value / 8) * pitch
    return `<g transform="translate(${x} ${y})">
      <rect x="0" y="0" width="117" height="117" fill="none" stroke="${style.ink}" stroke-opacity=".23"/>
      <g transform="translate(12 0) scale(.18)">${glyphMarkup(rootGlyph(value), style, { id: `atlas-${value}`, texture: false })}</g>
      <text x="10" y="107" font-size="10">${String(value).padStart(2, '0')} · ${value.toString(2).padStart(6, '0')} · ${value.toString(8).padStart(2, '0')}</text>
    </g>`
  }).join('')
  const axes = labels.map((label, index) => `<text x="${start + pitch * (index + 0.5)}" y="70" text-anchor="middle">${escapeXml(label)}</text>
    <text x="${start - 12}" y="${start + pitch * (index + 0.5)}" text-anchor="end">${escapeXml(label)}</text>`).join('')
  return `<svg xmlns="${SVG_NS}" viewBox="0 0 ${extent} ${extent}" width="${style.size}" height="${style.size}" data-renderer="${RENDERER_VERSION}">
    ${transparent ? '' : `<rect width="${extent}" height="${extent}" fill="${style.background}"/>`}
    <g fill="${style.ink}" font-family="monospace" font-size="13">
      <text x="${start}" y="33" font-size="22">OctaInk / 64</text>${axes}${cells}
    </g>
  </svg>`
}

export function renderDocument(document: InkDocument, settings: Partial<InkStyle> = {}, transparent = false): string {
  const style = inkStyle(settings)
  const columns = Math.min(8, Math.max(1, Math.ceil(Math.sqrt(document.glyphs.length))))
  const rows = Math.max(1, Math.ceil(document.glyphs.length / columns))
  const width = columns * 512
  const height = rows * 512
  const scale = style.size / Math.max(width, height)
  const outputWidth = Math.max(1, Math.round(width * scale))
  const outputHeight = Math.max(1, Math.round(height * scale))
  const cells = document.glyphs.map((glyph, index) =>
    `<g transform="translate(${index % columns * 512} ${Math.floor(index / columns) * 512})">${glyphMarkup(glyph, style, { id: `cell-${index}`, texture: columns < 3 })}</g>`).join('')
  return `<svg xmlns="${SVG_NS}" viewBox="0 0 ${width} ${height}" width="${outputWidth}" height="${outputHeight}" data-renderer="${RENDERER_VERSION}">
    ${svgMetadata(document)}
    ${transparent ? '' : `<rect width="${width}" height="${height}" fill="${style.background}"/>`}
    ${cells}
  </svg>`
}
