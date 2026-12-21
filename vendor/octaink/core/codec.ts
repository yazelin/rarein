import { defaultModifier, gestureStack, isGlyph, isIntegerIn, isRecord, makeGlyph, rootPair, rootValue } from './glyph'
import { MODES, TERMINAL_IDS, type GestureStack, type StackedSector, type DataMode, type Glyph, type Header, type InkDocument, type Level, type Mode, type Terminal } from './types'

export const BYTES_PER_GLYPH = { A: 3, B: 6, C: 1, D: 16 } as const
export const INPUT_FORMATS = ['text', 'decimal', 'binary', 'octal', 'hex', 'base64', 'json'] as const
const symbolBits = { A: 3, B: 6, C: 1 } as const

function symbolsFromBytes(bytes: Uint8Array, bits: number): number[] {
  return Array.from({ length: 8 }, (_, index) => {
    let value = 0
    for (let part = 0; part < bits; part++) {
      const offset = index * bits + part
      value = (value << 1) | ((bytes[offset >> 3] >> (7 - (offset % 8))) & 1)
    }
    return value
  })
}

function pack(values: readonly number[], bits: number, extraBits = 0): Uint8Array {
  const bytes = new Uint8Array(Math.ceil((values.length * bits + extraBits) / 8))
  values.forEach((value, index) => {
    for (let part = 0; part < bits; part++) {
      const offset = index * bits + part
      bytes[offset >> 3] |= ((value >> (bits - 1 - part)) & 1) << (7 - (offset % 8))
    }
  })
  return bytes
}

export function bytesToGlyphs(bytes: Uint8Array, mode: DataMode): Glyph[] {
  const width = BYTES_PER_GLYPH[mode]
  const glyphs: Glyph[] = []
  for (let offset = 0; offset < bytes.length; offset += width) {
    const chunk = new Uint8Array(width)
    chunk.set(bytes.subarray(offset, offset + width))
    const values = symbolsFromBytes(chunk, symbolBits[mode])
    glyphs.push(makeGlyph(index => mode === 'B' ? rootPair(values[index]) : {
      inner: 0, outer: mode === 'C' && values[index] ? 4 : TERMINAL_IDS[values[index]],
    }))
  }
  return glyphs
}

const SEMANTIC_BITS = { 1: 12, 2: 11, 3: 15 } as const
const SEMANTIC_BYTES = { 1: 13, 2: 12, 3: BYTES_PER_GLYPH.D } as const

function unpackStack(bits: number): GestureStack {
  const press = bits >> 3
  const reach = TERMINAL_IDS[bits & 7]
  if (press > 2 || reach === 1 || reach === 2) throw new Error('Invalid semantic gesture bits')
  return { press: press as GestureStack['press'], reach }
}

function packStack(stack: GestureStack): number {
  return (stack.press << 3) | stack.reach
}

export function bytesToSemanticGlyphs(bytes: Uint8Array, version: Header['version'] = 3) {
  const width = SEMANTIC_BYTES[version]
  if (bytes.length % width !== 0) throw new Error('Invalid semantic byte length')
  const glyphs = []
  for (let offset = 0; offset < bytes.length; offset += width) {
    const chunk = bytes.subarray(offset, offset + width)
    const flags = chunk[width - 1]
    if (flags & 0x3f) throw new Error('Invalid semantic reserved bits')
    const values = symbolsFromBytes(chunk, SEMANTIC_BITS[version])
    const glyph = makeGlyph<StackedSector>(index => {
      const value = version === 1 ? values[index] >> 1 : values[index]
      const strokes = value >> 5
      const { inner, outer } = version === 3
        ? { inner: unpackStack(strokes >> 5), outer: unpackStack(strokes & 31) }
        : rootPair(strokes)
      return {
        inner: gestureStack(inner), outer: gestureStack(outer),
        modifier: {
          negate: Boolean(value & 16),
          certainty: ((value >> 2) & 3) as Level,
          intensity: (value & 3) as Level,
        },
      }
    })
    glyph.core = flags & 0x80 ? 'dot' : 'void'
    // Retired double-ring bit (2026-11-27): read as a single ring.
    glyphs.push(glyph)
  }
  return glyphs
}

function singleTerminal(gesture: Terminal | GestureStack): Terminal {
  if (typeof gesture !== 'number') throw new Error('Expected a single terminal')
  return gesture
}

export function glyphBytes(glyph: Glyph, mode: Mode, version: Header['version'] = mode === 'D' ? 3 : 2): Uint8Array {
  if (mode === 'D') {
    const bytes = pack(glyph.sectors.map(sector => {
      const { negate, certainty, intensity } = sector.modifier ?? defaultModifier()
      const { inner, outer } = sector
      const strokes = version === 3
        ? (packStack(gestureStack(inner)) << 5) | packStack(gestureStack(outer))
        : rootValue({ inner: singleTerminal(inner), outer: singleTerminal(outer) })
      const value = (strokes << 5) | (Number(negate) << 4) | (certainty << 2) | intensity
      // Only legacy checksum verification consults the retired bit.
      return version === 1 ? (value << 1) | Number((sector.modifier as unknown as Record<string, unknown> | undefined)?.direction !== 'in') : value
    }), SEMANTIC_BITS[version], 8)
    bytes[bytes.length - 1] = (Number(glyph.core === 'dot') << 7) | (Number(glyph.layers === 2) << 6) // bit 6: legacy only
    return bytes
  }
  return pack(glyph.sectors.map(sector => {
    const outer = singleTerminal(sector.outer)
    if (mode === 'B') return rootValue({ inner: singleTerminal(sector.inner), outer })
    if (mode === 'A') return outer
    if (outer !== 0 && outer !== 4) throw new Error('Invalid binary endpoint')
    return Number(outer === 4)
  }), symbolBits[mode])
}

export function glyphsToBytes(glyphs: readonly Glyph[], mode: Mode, version: Header['version'] = mode === 'D' ? 3 : 2): Uint8Array {
  const width = mode === 'D' ? SEMANTIC_BYTES[version] : BYTES_PER_GLYPH[mode]
  const bytes = new Uint8Array(glyphs.length * width)
  glyphs.forEach((glyph, index) => bytes.set(glyphBytes(glyph, mode, version), index * width))
  return bytes
}

export function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff
  for (const byte of bytes) {
    crc ^= byte
    for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0)
  }
  return (crc ^ 0xffffffff) >>> 0
}

export function headerFor(mode: Mode, bytes: Uint8Array): Header {
  return { version: mode === 'D' ? 3 : 2, mode, length: bytes.length, crc32: crc32(bytes) }
}

export function isInkDocument(value: unknown): value is InkDocument {
  if (!isRecord(value) || value.format !== 'octaink' || !isRecord(value.header)) return false
  const { version, mode, length, crc32: checksum } = value.header
  return (version === 1 || version === 2 || (version === 3 && mode === 'D')) && MODES.some(item => item === mode)
    && isIntegerIn(length, 0, 0xffffffff) && isIntegerIn(checksum, 0, 0xffffffff)
    && Array.isArray(value.glyphs) && value.glyphs.every(glyph => isGlyph(glyph) && glyph.sectors.every(sector =>
      (typeof sector.inner === 'number') === (version !== 3)))
    && (value.source === undefined || INPUT_FORMATS.some(item => item === value.source))
}

export function readPayload(document: InkDocument): Uint8Array {
  if (!isInkDocument(document)) throw new Error('Invalid OctaInk document')
  const { version, mode, length, crc32: checksum } = document.header
  const width = mode === 'D' ? SEMANTIC_BYTES[version] : BYTES_PER_GLYPH[mode]
  if (document.glyphs.length !== Math.ceil(length / width) || (mode === 'D' && length % width !== 0)) {
    throw new Error('Invalid original length')
  }
  const bytes = glyphsToBytes(document.glyphs, mode, version)
  const payload = bytes.subarray(0, length)
  if (crc32(payload) !== checksum) throw new Error('CRC-32 checksum mismatch')
  if (bytes.subarray(length).some(byte => byte !== 0)) throw new Error('Invalid nonzero padding')
  return payload
}
