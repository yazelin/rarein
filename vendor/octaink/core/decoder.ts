import { bytesToSemanticGlyphs, readPayload } from './codec'
import type { Glyph, InkDocument, InputFormat, StackedSector } from './types'

const numericFormats = { decimal: [10, 1], binary: [2, 8], octal: [8, 3], hex: [16, 2] } as const

export function decode(document: InkDocument, format = document.source ?? 'text'): string {
  const bytes = readPayload(document)
  if (document.header.mode === 'D') throw new Error('Use semantic decoding for Mode D')
  return formatBytes(bytes, format)
}

function formatBytes(bytes: Uint8Array, format: InputFormat): string {
  if (format === 'text' || format === 'json') {
    return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes)
  }
  if (format === 'base64') {
    const characters = Array.from(bytes, byte => String.fromCharCode(byte)).join('')
    return btoa(characters)
  }
  const [radix, width] = numericFormats[format]
  return Array.from(bytes, byte => byte.toString(radix).padStart(width, '0')).join(' ')
}

export function decodeSemantic(document: InkDocument): Glyph<StackedSector>[] {
  const bytes = readPayload(document)
  if (document.header.mode !== 'D') throw new Error('Expected Mode D')
  const glyphs = bytesToSemanticGlyphs(bytes, document.header.version)
  for (const [index, glyph] of glyphs.entries()) {
    const original = document.glyphs[index]
    for (const [bearing, sector] of glyph.sectors.entries()) {
      const input = original.sectors[bearing]
      if (input.art) sector.art = { ...input.art }
      if (!input.modifier) delete sector.modifier
    }
  }
  return glyphs
}
