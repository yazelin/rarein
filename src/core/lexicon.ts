import { defaultModifier, gestureStack, makeGlyph } from '../../vendor/octaink/core/glyph'
import { DICTIONARY } from '../../vendor/octaink/core/semantic'
import { TERMINAL_IDS, type Glyph, type Side, type StackedSector, type Terminal } from '../../vendor/octaink/core/types'

export type Entry = { dimension: number; side: Side; terminal: number; zh: string }

const consonants = 'ktsrvmdl'
const vowels = ['', 'a', 'o', 'e', 'i', 'u', 'ai', 'ei']
const entries = new Map<string, Entry & { terminal: Terminal }>()

DICTIONARY.forEach((sector, dimension) => {
  for (const side of ['inner', 'outer'] as const) {
    for (const terminal of TERMINAL_IDS) {
      if (terminal === 0) continue
      const s = consonants[dimension] + vowels[terminal] + (side === 'inner' ? 'n' : '')
      entries.set(s, { dimension, side, terminal, zh: sector[side][terminal]['zh-TW'] })
    }
  }
})

export function syllableEntry(s: string) {
  if (s === 'ha') return null
  const entry = entries.get(s)
  if (!entry) throw new Error(`查無音節「${s}」`)
  return entry
}

export function laneOf(s: string): number {
  return syllableEntry(s)?.dimension ?? 8
}

export function phraseGlyphs(syllables: string[]): Glyph[] {
  const glyphs: Glyph<StackedSector>[] = []
  let negate = false
  for (const s of syllables) {
    const entry = syllableEntry(s)
    if (!entry) {
      negate = true
      continue
    }

    const { dimension, side, terminal } = entry
    const { press, reach } = gestureStack(terminal)
    let sector = glyphs.at(-1)?.sectors[dimension]
    const occupied = sector && (sector.inner.press || sector.inner.reach || sector.outer.press || sector.outer.reach)
    const negateConflict = occupied && (sector?.modifier?.negate ?? false) !== negate
    if (!sector || negateConflict || (press && sector[side].press) || (reach && sector[side].reach)) {
      const glyph = makeGlyph<StackedSector>(() => ({
        inner: gestureStack(0), outer: gestureStack(0),
      }))
      glyphs.push(glyph)
      sector = glyph.sectors[dimension]
    }
    if (press) sector[side].press = press
    if (reach) sector[side].reach = reach
    if (negate) sector.modifier = { ...defaultModifier(), negate: true }
    negate = false
  }
  return glyphs
}
