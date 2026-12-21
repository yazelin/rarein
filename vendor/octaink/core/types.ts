export const TERMINAL_IDS = [0, 1, 2, 3, 4, 5, 6, 7] as const
export const TERMINAL_NAMES = ['Void', 'Seed', 'Bond', 'Branch', 'Spike', 'Orbit', 'Wave', 'Burst'] as const
export const MODES = ['A', 'B', 'C', 'D'] as const
export type Terminal = typeof TERMINAL_IDS[number]
export type Mode = typeof MODES[number]
export type DataMode = Exclude<Mode, 'D'>
export type Level = 0 | 1 | 2 | 3
export type Octet<T> = [T, T, T, T, T, T, T, T]

export interface Pair { inner: Terminal; outer: Terminal }
export const PRESS_IDS = [0, 1, 2] as const
export const REACH_IDS = [0, 3, 4, 5, 6, 7] as const
export type Side = keyof Pair
export interface GestureStack {
  press: typeof PRESS_IDS[number]
  reach: typeof REACH_IDS[number]
}
export interface Modifier {
  negate: boolean
  certainty: Level
  intensity: Level
}
export interface SectorArt {
  strength?: number
  extension?: number
  branching?: number
  rotation?: number
  bleeding?: number
}
interface SectorDetails {
  modifier?: Modifier
  art?: SectorArt
}
export type StackedSector = Record<Side, GestureStack> & SectorDetails
export type SingleSector = Pair & SectorDetails
export type Sector = SingleSector | StackedSector
export interface Glyph<S extends Sector = Sector> {
  sectors: Octet<S>
  core: 'dot' | 'void'
  /** Always 1 for new data. 2 survives only in legacy imports so their CRC-32 still verifies; never drawn. */
  layers: 1 | 2
}
export interface Header {
  version: 1 | 2 | 3
  mode: Mode
  length: number
  crc32: number
}
export type InputFormat = 'text' | 'decimal' | 'binary' | 'octal' | 'hex' | 'base64' | 'json'
export interface InkDocument {
  format: 'octaink'
  header: Header
  glyphs: Glyph[]
  source?: InputFormat
}
