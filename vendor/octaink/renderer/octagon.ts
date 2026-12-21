import { octet } from '../core/glyph'
import { valueNoise } from './noise'
import type { InkStyle } from './style'

export interface Point { x: number; y: number }
export const CENTER = 256
export const SIDE_ANGLE = Math.PI / 4
export const precision = (value: number) => Number(value.toFixed(2))
export const xy = (point: Point) => `${precision(point.x)} ${precision(point.y)}`
export const add = (point: Point, vector: Point, scale = 1): Point =>
  ({ x: point.x + vector.x * scale, y: point.y + vector.y * scale })
export const lerp = (a: Point, b: Point, t: number): Point =>
  ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t })
export const unit = (angle: number): Point => ({ x: Math.cos(angle), y: Math.sin(angle) })
export const bearing = (index: number) => index * SIDE_ANGLE - Math.PI / 2

export function octagon(style: InkStyle) {
  const radius = (style.innerRadius + style.outerRadius) / 2
  return octet(index => {
    const angle = bearing(index)
    const axial = valueNoise(style.seed, index * 1.27) * 7 * style.distortion
    return add({ x: CENTER, y: CENTER }, unit(angle), radius + axial)
  })
}
