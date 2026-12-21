import type { Glyph, InkDocument } from '../core/types'
import { brushFilters, paperFilter } from './filters'
import { inkLayers } from './ink'
import { CENTER, octagon, precision, xy } from './octagon'
import { inkStyle, type InkStyle } from './style'
import { centralDot, inkTerminal } from './terminals'

export const RENDERER_VERSION = 8
export const SVG_NS = 'http://www.w3.org/2000/svg'
export interface RenderOptions {
  transparent?: boolean
  guides?: boolean
  id?: string
  document?: InkDocument
  texture?: boolean
}

export const escapeXml = (value: string) => value.replace(/[&<>"']/g, character =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[character] ?? character)

export function svgMetadata(document: InkDocument | undefined): string {
  return document ? `<metadata id="octaink-data">${escapeXml(JSON.stringify(document))}</metadata>` : ''
}

export function glyphMarkup(glyph: Glyph, style: InkStyle, options: RenderOptions): string {
  const vertices = octagon(style)
  const id = `ink-${(options.id ?? 'glyph').replace(/[^a-zA-Z0-9_-]/g, '')}`
  const texture = options.texture !== false
  const washFilter = texture ? ` filter="url(#${id}-wash)"` : ''
  const surface = texture ? ` filter="url(#${id}-surface)"` : ''
  const { main, wash, definitions, boundaries, seam } = inkLayers(glyph, vertices, style, id, texture)
  const guides = options.guides ? `<g fill="none" stroke="#568b84" stroke-width=".8" stroke-dasharray="3 6">
    <polygon points="${vertices.map(xy).join(' ')}"/>
    ${vertices.map((vertex, index) => `<path d="M 256 256 L ${xy(vertex)}"/><text x="${vertex.x}" y="${vertex.y}" text-anchor="middle" stroke="none" fill="#316b64" font-size="11">${index}</text>`).join('')}</g>` : ''
  const terminals = (side: 'inner' | 'outer') => glyph.sectors.map((sector, index) =>
    inkTerminal(vertices[index], boundaries[index], sector, style, side,
      index, `${id}-${side}-${index}`, texture))
  const inner = terminals('inner')
  const outer = terminals('outer')
  const details = [...inner, ...outer]
  const stacked = details.filter(terminal => terminal.stacked)
  const unstacked = details.filter(terminal => !terminal.stacked)
  const stackedMarkup = stacked.length
    ? `<g data-layer="stacked-terminals">${stacked.map(terminal => terminal.shape + terminal.branches + terminal.particles).join('')}</g>`
    : ''
  return `<defs>${definitions}${texture ? brushFilters(id, style) : ''}</defs>
  <g transform="rotate(${precision(style.rotation)} ${CENTER} ${CENTER})" fill="${style.ink}" opacity="${precision(style.opacity)}">
    <g data-layer="bleeding"${washFilter}>${wash}${details.map(terminal => terminal.wash).join('')}</g>
    <g${surface}>${stackedMarkup}
      <g data-layer="main-stroke">${main}</g>
      <g data-layer="seam" data-seam-at="${xy(seam.head)}">${seam.markup}</g>
      <g data-layer="inner-terminals">${inner.filter(terminal => !terminal.stacked).map(terminal => terminal.shape).join('')}</g>
      <g data-layer="outer-terminals">${outer.filter(terminal => !terminal.stacked).map(terminal => terminal.shape).join('')}</g>
      <g data-layer="micro-branches">${unstacked.map(terminal => terminal.branches).join('')}</g>
      <g data-layer="particles">${unstacked.map(terminal => terminal.particles).join('')}</g>
      ${glyph.core === 'dot' ? `<g data-layer="core">${centralDot(style, id)}</g>
    ` : ''}</g>${guides ? '\n    ' + guides : ''}
  </g>`
}

export function renderGlyph(glyph: Glyph, settings: Partial<InkStyle> = {}, options: RenderOptions = {}): string {
  const style = inkStyle(settings)
  const size = Math.round(style.size)
  return `<svg xmlns="${SVG_NS}" version="1.1" viewBox="0 0 512 512" width="${size}" height="${size}" data-renderer="${RENDERER_VERSION}">
  ${svgMetadata(options.document)}
  ${options.transparent ? '' : `<path fill="${style.background}" d="M0 0H512V512H0Z"/>`}
  ${options.transparent || options.texture === false ? '' : `<defs>${paperFilter(style)}</defs><path d="M0 0H512V512H0Z" filter="url(#octaink-paper)"/>`}
  ${glyphMarkup(glyph, style, options)}
</svg>`
}
