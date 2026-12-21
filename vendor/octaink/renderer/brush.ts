import { add, lerp, precision, xy, type Point } from './octagon'

export const point = (x: number, y: number): Point => ({ x, y })
export const subtract = (a: Point, b: Point) => add(a, b, -1)
export const magnitude = (p: Point) => Math.hypot(p.x, p.y)
export function normalize(p: Point): Point {
  const length = magnitude(p) || 1
  return point(p.x / length, p.y / length)
}

export const mix = (a: number, b: number, t: number) => a + (b - a) * t
export function smooth(t: number): number {
  const u = Math.max(0, Math.min(1, t))
  return u * u * (3 - 2 * u)
}

export function closedContour(points: readonly Point[]): string {
  const start = lerp(points[points.length - 1], points[0], 0.5)
  return `M${xy(start)}${points.map((p, i) =>
    `Q${xy(p)} ${xy(lerp(p, points[(i + 1) % points.length], 0.5))}`).join('')}Z`
}

export function ribbon<T extends Point & { normal: Point }>(
  points: readonly T[], low: (p: T) => number, high: (p: T) => number,
): string {
  return closedContour([
    ...points.map(p => add(p, p.normal, low(p))),
    ...points.map(p => add(p, p.normal, high(p))).reverse(),
  ])
}

export function mark(outline: string, opacity: number, attributes = ''): string {
  return `<path d="${outline}" opacity="${precision(opacity)}"${attributes}/>`
}

export function gradient(id: string, start: Point, end: Point, stops: readonly (readonly [number, string, number?])[]) {
  return `<linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="${precision(start.x)}" y1="${precision(start.y)}" x2="${precision(end.x)}" y2="${precision(end.y)}" color-interpolation="sRGB">${stops.map(([at, color, opacity = 1]) =>
    `<stop offset="${precision(at)}" stop-color="${color}" stop-opacity="${precision(opacity)}"/>`).join('')}</linearGradient>`
}

export interface BrushNode extends Point { width: number }

export function brushCurve(nodes: readonly BrushNode[], spacing: number) {
  const points: BrushNode[] = []
  for (let i = 0; i < nodes.length - 1; i++) {
    const a = nodes[i]
    const b = nodes[i + 1]
    const span = magnitude(subtract(b, a))
    // Unit tangents prevent a short turn from inheriting the previous long handle.
    const v = add(a, normalize(subtract(b, nodes[i - 1] ?? a)), span * .31)
    const w = add(b, normalize(subtract(nodes[i + 2] ?? b, a)), -span * .31)
    const steps = Math.max(3, Math.ceil(span / spacing))
    for (let j = 0; j < steps; j++) {
      const t = j / steps
      const av = lerp(a, v, t)
      const vw = lerp(v, w, t)
      const wb = lerp(w, b, t)
      points.push({ ...lerp(lerp(av, vw, t), lerp(vw, wb, t), t), width: mix(a.width, b.width, t) })
    }
  }
  points.push(nodes[nodes.length - 1])
  let distance = 0
  return points.map((p, i) => {
    const before = points[i - 1] ?? p
    const after = points[i + 1] ?? p
    const tangent = normalize(subtract(after, before))
    distance += magnitude(subtract(p, before))
    return { ...p, distance, normal: point(tangent.y, -tangent.x) }
  })
}
