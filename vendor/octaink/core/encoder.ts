import { bytesToGlyphs, glyphsToBytes, headerFor } from './codec'
import { gestureStack, isGlyph, octet } from './glyph'
import type { DataMode, Glyph, InkDocument, InputFormat, StackedSector } from './types'

const radices = { binary: 2, octal: 8, decimal: 10, hex: 16 } as const
const bytePatterns = {
  binary: /^[01]{1,8}$/, octal: /^[0-7]{1,3}$/, decimal: /^\d{1,3}$/, hex: /^[\da-f]{1,2}$/i,
}

export function inputBytes(input: string, format: InputFormat): Uint8Array {
  if (format === 'text') return new TextEncoder().encode(input)
  if (format === 'json') {
    JSON.parse(input)
    return new TextEncoder().encode(input)
  }
  if (format === 'base64') {
    const compact = input.replace(/\s/g, '')
    if (!/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}(?:==)?|[A-Za-z0-9+/]{3}=?)?$/.test(compact)) {
      throw new Error('Invalid Base64 input')
    }
    return Uint8Array.from(atob(compact), character => character.charCodeAt(0))
  }
  const tokens = input.trim() ? input.trim().split(/[\s,]+/) : []
  const widths = { binary: 8, octal: 3, hex: 2 }
  const groups = format !== 'decimal' && tokens.length === 1
    && tokens[0].length > widths[format] && tokens[0].length % widths[format] === 0
    ? tokens[0].match(new RegExp(`.{${widths[format]}}`, 'g')) ?? [] : tokens
  return Uint8Array.from(groups, token => {
    const byte = Number.parseInt(token, radices[format])
    if (!bytePatterns[format].test(token) || byte > 255) throw new Error(`Invalid ${format} byte`)
    return byte
  })
}

export function encode(input: string, mode: DataMode, source: InputFormat = 'text'): InkDocument {
  const bytes = inputBytes(input, source)
  return { format: 'octaink', header: headerFor(mode, bytes), glyphs: bytesToGlyphs(bytes, mode), source }
}

export function encodeSemantic(glyphs: readonly Glyph[]): InkDocument {
  if (!glyphs.every(isGlyph)) throw new Error('Invalid semantic glyph')
  const stacked = glyphs.map(glyph => {
    const copy = cleanGlyph(glyph)
    return { ...copy, sectors: octet<StackedSector>(index => {
      const sector = copy.sectors[index]
      return { ...sector, inner: gestureStack(sector.inner), outer: gestureStack(sector.outer) }
    }) }
  })
  return { format: 'octaink', header: headerFor('D', glyphsToBytes(stacked, 'D')), glyphs: stacked }
}

export function encodeGlyph(glyph: Glyph, mode: DataMode = 'B'): InkDocument {
  if (!isGlyph(glyph) || glyph.sectors.some(sector => typeof sector.inner !== 'number')) throw new Error('Invalid glyph')
  return { format: 'octaink', header: headerFor(mode, glyphsToBytes([glyph], mode)), glyphs: [cleanGlyph(glyph)], source: 'hex' }
}

// Copy only supported flags so imported legacy fields never enter new output.
function cleanGlyph(glyph: Glyph): Glyph {
  const copy = structuredClone(glyph)
  copy.layers = 1 // new output never carries the retired double-ring flag
  for (const sector of copy.sectors) {
    if (sector.modifier) {
      const { negate, certainty, intensity } = sector.modifier
      sector.modifier = { negate, certainty, intensity }
    }
  }
  return copy
}
