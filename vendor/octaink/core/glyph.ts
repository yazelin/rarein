import { PRESS_IDS, REACH_IDS, TERMINAL_IDS, type GestureStack, type Glyph, type Octet, type Pair, type Sector, type SingleSector, type Terminal } from './types'

export const octet = <T>(make: (index: Terminal) => T): Octet<T> => [
  make(0), make(1), make(2), make(3), make(4), make(5), make(6), make(7),
]
export const defaultModifier = () => ({ negate: false, certainty: 3, intensity: 1 } as const)
export const makeGlyph = <S extends Sector>(make: (index: Terminal) => S): Glyph<S> => ({
  sectors: octet(make), core: 'void', layers: 1,
})
export const rootValue = ({ inner, outer }: Pair) => inner * 8 + outer
export function rootPair(value: number): Pair {
  if (!Number.isInteger(value) || value < 0 || value > 63) throw new Error('Invalid root value')
  return { inner: TERMINAL_IDS[Math.floor(value / 8)], outer: TERMINAL_IDS[value % 8] }
}
export const rootGlyph = (value: number) => makeGlyph<SingleSector>(() => rootPair(value))
export const blankGlyph = () => makeGlyph(() => ({ inner: 0 as const, outer: 0 as const }))
export const gestureStack = (value: Terminal | GestureStack): GestureStack =>
  typeof value !== 'number' ? value : value <= 2
    ? { press: value as GestureStack['press'], reach: 0 }
    : { press: 0, reach: value as GestureStack['reach'] }

const isStack = (value: unknown): value is GestureStack => isRecord(value)
  && PRESS_IDS.some(id => id === value.press) && REACH_IDS.some(id => id === value.reach)

export const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
export const isIntegerIn = (value: unknown, min: number, max: number) =>
  typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max
export function isGlyph(value: unknown): value is Glyph {
  if (!isRecord(value) || !Array.isArray(value.sectors) || value.sectors.length !== 8
    || (value.core !== 'dot' && value.core !== 'void') || (value.layers !== 1 && value.layers !== 2)) return false
  return value.sectors.every((sector: unknown) => {
    if (!isRecord(sector) || !(isIntegerIn(sector.inner, 0, 7) && isIntegerIn(sector.outer, 0, 7)
      || isStack(sector.inner) && isStack(sector.outer))) return false
    const { modifier, art } = sector
    if (modifier !== undefined && (!isRecord(modifier) || typeof modifier.negate !== 'boolean'
      || !isIntegerIn(modifier.certainty, 0, 3) || !isIntegerIn(modifier.intensity, 0, 3))) return false
    return art === undefined || (isRecord(art) && Object.entries(art).every(([key, setting]) =>
      ['strength', 'extension', 'branching', 'rotation', 'bleeding'].includes(key)
      && typeof setting === 'number' && Number.isFinite(setting)))
  })
}
