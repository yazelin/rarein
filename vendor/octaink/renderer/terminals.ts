import { gestureStack } from '../core/glyph'
import type { Sector } from '../core/types'
import { brushCurve, closedContour, gradient, magnitude, mark, mix, normalize, point, ribbon, subtract, type BrushNode } from './brush'
import { gestureVariation } from './gesture-variants'
import { art, bleeding, intensity, sectorOpacity, type Side, type TerminalBoundaries } from './ink'
import { valueNoise } from './noise'
import { add, CENTER, lerp, precision, SIDE_ANGLE, type Point } from './octagon'
import { between, seededRandom, type Random } from './random'
import { clamp, type InkStyle } from './style'

export const TOPOLOGY = {
  0: { kind: 'void', count: 0 }, 1: { kind: 'press', count: 1 }, 2: { kind: 'press', count: 2 },
  3: { kind: 'fork', count: 3 }, 4: { kind: 'spike', count: 1 }, 5: { kind: 'ring', count: 1 },
  6: { kind: 'wave', count: 1 }, 7: { kind: 'ray', count: 7 },
} as const

type Node = readonly [across: number, reach: number, width: number]
type Trace = ReturnType<typeof brushCurve>
const origin = point(CENTER, CENTER)

function blot(center: Point, radius: number, direction: Point, random: Random, opacity: number, stretch = 1,
  attributes = '') {
  const across = point(direction.y, -direction.x)
  const points = Array.from({ length: 13 }, (_, i) => {
    const a = i * Math.PI * 2 / 13
    const r = radius * (.78 + random() * .42)
    return add(add(center, direction, Math.cos(a) * r * stretch), across, Math.sin(a) * r)
  })
  return mark(closedContour(points), opacity, attributes)
}

export function centralDot(style: InkStyle, id: string) {
  const random = seededRandom(style.seed ^ 787)
  const stretch = .98 + random() * .20
  const tilt = normalize(point(.5, 1))
  const stain = `${id}-core-stain`
  const diffuse = `<radialGradient id="${stain}"><stop offset=".53" stop-color="${style.ink}"/>
    <stop offset="1" stop-color="${style.ink}" stop-opacity="0"/></radialGradient>`
  return diffuse + blot(origin, 23 + style.bleeding * (8 + 6 * style.water), tilt, random,
    .47 * style.bleeding, stretch, ` fill="url(#${stain})"`) +
    blot(origin, 18.6, tilt, random, style.density, stretch) +
    blot(add(origin, tilt, 27), 2.4, tilt, random, .28)
}

// Each flick ends in a single point. Curvature changes within a 25° bearing.
const flicks: readonly (readonly Node[])[] = [
  [[0, -6, 4.4], [0, 4, 6.3], [.5, 14, 4.4], [1, 28, 2], [1.5, 43, .06]],
  [[1, -6, 4.5], [2, 4, 6.2], [1, 15, 4.3], [-4, 27, 2.1], [-12, 42, .06]],
  [[-2, -6, 4.5], [-2, 4, 6.2], [-1, 15, 4.5], [5, 28, 2], [13, 42, .06]],
  [[-2, -6, 4.4], [2, 4, 6.3], [8, 15, 4.7], [6, 26, 2.8], [-5, 41, .06]],
  [[0, -6, 4.5], [0, 4, 7.4], [-1, 12, 4.4], [-2, 19, 2], [-4, 27, .06]],
  [[0, -6, 4.1], [0, 4, 5.1], [3, 17, 3.3], [5, 29, 1.1], [6, 48, .06]],
]
const loopProfiles = [
  { turn: 1, width: 11, height: 13, offset: 0, open: false, drop: false },
  { turn: -1, width: 11, height: 13, offset: 2, open: false, drop: false },
  { turn: 1, width: 15, height: 15, offset: -6, open: false, drop: false },
  { turn: -1, width: 8, height: 9, offset: 7, open: false, drop: false },
  { turn: 1, width: 12, height: 13, offset: 9, open: true, drop: false },
  { turn: -1, width: 10, height: 18, offset: -4, open: false, drop: true },
]
const wickProfiles = [
  { fan: 1.24, lengths: [1, 1, 1], tips: [] },
  { fan: .70, lengths: [1.12, 1, 1.12], tips: [] },
  { fan: .92, lengths: [.76, 1.21, .80], tips: [1] },
  { fan: .99, lengths: [1.17, .93, .98], tips: [0, 2] },
  { fan: 1.09, lengths: [.91, .91, 1.20], tips: [0, 1, 2] },
  { fan: .86, lengths: [1.10, .91, 1.02], tips: [2] },
]
const smokes: readonly (readonly Node[])[] = [
  [[0, -2, 5.5], [-4, 9, 5.5], [-2, 19, 4.5], [7, 28, 3.6], [19, 35, 2.3], [24, 46, .15]],
  [[0, -2, 5.5], [2, 8, 5.3], [13, 18, 4.2], [12, 26, 3.1], [0, 34, 2.6], [-7, 41, 1.4], [-4, 51, .15]],
  [[0, -2, 5.5], [-6, 10, 5.2], [-7, 22, 4.5], [3, 32, 3.6], [14, 29, 2.9], [16, 19, 2.4],
    [10, 13, 2], [4, 15, 1.45], [4, 21, .85], [8, 24, .15]],
  [[0, -2, 5.5], [-1, 8, 5.2], [-9, 17, 4.5], [-23, 25, 3.5], [-27, 35, 1.7], [-28, 46, .15]],
  [[0, -2, 5.5], [6, 8, 5.2], [17, 18, 4.5], [25, 28, 3.5], [27, 39, 1.7], [26, 49, .15]],
  [[0, -2, 5.5], [-6, 10, 5.3], [-14, 18, 4.5], [-12, 26, 3.9], [-1, 32, 3],
    [3, 38, 2.2], [-1, 43, 1.6], [-10, 47, .8], [-13, 55, .15]],
]
const bursts = [
  { lean: 0, fan: 1, count: 1, drop: 1 },
  { lean: -.50, fan: .82, count: 1.05, drop: 1.05 },
  { lean: .50, fan: .82, count: 1.05, drop: 1.05 },
  { lean: -.12, fan: 1.10, count: 1.8, drop: .63 },
  { lean: .16, fan: .88, count: .53, drop: 1.48 },
  { lean: .10, fan: 1.23, count: .84, drop: 1.18 },
]

export function inkTerminal(vertex: Point, boundaries: TerminalBoundaries, sector: Sector, style: InkStyle,
  side: Side, corner: number, id: string, texture: boolean) {
  const { press, reach: gesture } = gestureStack(sector[side])
  if (gesture === 0) return { shape: '', wash: '', branches: '', particles: '', stacked: false }
  const variant = gestureVariation(style.seed, corner, side, gesture)
  const { index, random } = variant
  const outlineSeed = Math.floor(random() * 4294967296)
  const axis = subtract(vertex, origin)
  const radius = magnitude(axis)
  const outward = normalize(axis)
  const across = point(-outward.y, outward.x)
  const sign = side === 'outer' ? 1 : -1
  const jitter = art(sector.art?.rotation, 0, -40, 40) + variant.angle * 11
  const flickTip = flicks[index][flicks[index].length - 1]
  const tipAngle = Math.atan2(flickTip[0], flickTip[1]) * 180 / Math.PI
  const angle = (gesture === 4
    ? clamp(jitter, -25 - tipAngle, 25 - tipAngle)
    : jitter) * Math.PI / 180
  const desiredReach = (boundaries.pressTips[side] ? (gesture === 7 ? 1.75 : 1.3) : 1) * 1.82 * variant.length * style.terminalSize * art(sector.art?.extension, 1, .6, 1.12)
  const wickLength = (.68 + style.branchLength / 45) * (1 + style.water * .13)
  const penWeight = (1.4 + style.strokeWidth * .013) * intensity(sector) * style.terminalSize * variant.weight
  const fringe = bleeding(sector, style)
  const tip = boundaries.pressTips[side]
  // The extension keeps its usual start inside the stroke; when stacked it is only slid sideways to the
  // blob center (one blob) or the notch between two blobs, which are painted on top of it.
  const unstackedRoot = lerp(boundaries[side], vertex, .42)
  const root = tip ? add(tip, subtract(unstackedRoot, boundaries[side])) : unstackedRoot
  const rootAxis = subtract(root, origin)
  const rootRadius = tip ? rootAxis.x * outward.x + rootAxis.y * outward.y : magnitude(rootAxis)
  const rootOffset = rootAxis.x * across.x + rootAxis.y * across.y
  const innerExtent = { 3: 49 * wickLength + 13, 4: 49, 5: 46, 6: 59 * (1 + style.water * .13), 7: 65 }[gesture]
  const outerExtent = { 3: 52, 4: 49, 5: 46, 6: 58, 7: 52 }[gesture]
  const canvasRoom = tip ? Math.min(
    (CENTER - 7 - Math.sign(outward.x) * rootAxis.x) / Math.abs(outward.x),
    (CENTER - 7 - Math.sign(outward.y) * rootAxis.y) / Math.abs(outward.y),
  ) : (CENTER - 7) / Math.max(Math.abs(outward.x), Math.abs(outward.y)) - radius
  const room = side === 'inner' ? (rootRadius - (tip ? 20 : 36)) / innerExtent : (canvasRoom - (tip ? 2 : 10)) / outerExtent
  const reach = clamp(room, .12, desiredReach)
  // Keep the wick gaps and loop counters open when a compact ring needs a shorter gesture.
  const weight = gesture === 3 || gesture === 5 ? Math.min(penWeight, reach * 1.30) : penWeight
  const pull = (x: number, y: number, width = 0): BrushNode => {
    const depth = (y * Math.cos(angle) - x * Math.sin(angle)) * reach
    const stem = 1
    const lateral = (x * Math.cos(angle) + y * Math.sin(angle)) * reach * mix(.44, 1, stem)
    const brushWidth = width * weight * mix(.47, 1, stem)
    // Reserve space at the bearing bisector for the next corner, including the ribbon's edge.
    const limit = Math.max(3, (rootRadius + sign * depth) * Math.tan(SIDE_ANGLE / 2) - brushWidth * 1.72 - 10 -
      (tip ? Math.sign(lateral) * rootOffset : 0))
    const softEdge = limit * .68
    const offset = Math.abs(lateral) <= softEdge ? lateral :
      Math.sign(lateral) * (softEdge + (limit - softEdge) * Math.tanh((Math.abs(lateral) - softEdge) / (limit - softEdge)))
    return { ...add(add(root, across, offset), outward, depth * sign), width: brushWidth }
  }
  const trace = (nodes: readonly Node[]) => brushCurve(nodes.map(([x, y, width]) => pull(x, y, width)), texture ? 2.7 : 7.4)
  let wash = ''
  const fill = (points: Trace, name: string, opacity: number,
    stops: readonly (readonly [number, number])[], form: string, spread = 0) => {
    const key = `${id}-${name}`
    const last = points[points.length - 1]
    const definition = gradient(key, points[0], last, stops.map(([at, alpha]) => [at, style.ink, alpha] as const))
    const width = (p: Trace[number]) => p.width * (1 + style.roughness * valueNoise(outlineSeed, p.distance * .47) * .43)
    const paint = ` fill="url(#${key})"`
    const halo = spread * fringe * (1 + style.water * .9)
    if (halo > 0) wash += mark(ribbon(points, p => -width(p) * (1.66 + style.water * .7),
      p => width(p) * (1.72 + style.water * .45)), halo, paint)
    return definition + mark(ribbon(points, p => -width(p), p => width(p) * .88), opacity, paint + form)
  }
  const fading: readonly (readonly [number, number])[] = [[0, 1], [.35, .86], [.68, .38], [.89, .12], [1, .02]]
  // Stacked rays lose their root under the blob, so the visible part keeps more ink.
  const solid: readonly (readonly [number, number])[] = [[0, 1], [.45, .95], [.75, .78], [.92, .45], [1, .12]]
  const trail = (nodes: readonly Node[], name: string, opacity: number, form: string, stops = fading) =>
    fill(trace(nodes), name, opacity, stops, form, .26)
  const form = ` data-form="${TOPOLOGY[gesture].kind}"`
  let shape = ''
  let particles = ''
  let branches = ''

  switch (gesture) {
    case 3: {
      const branch = art(sector.art?.branching, 1, 0, 1.5)
      const profile = wickProfiles[index]
      const trails: readonly (readonly Node[])[] = [
        [[-3, -1, 2.7], [-7, 8, 2.65], [-13, 13, 2.3], [-16, 21, 1.35], [-24, 30, .14]],
        [[0, 0, 3], [1, 10, 2.7], [-3, 20, 2.2], [2, 30, 1.25], [-2, 40, .1]],
        [[3, -1, 2.7], [8, 8, 2.65], [15, 13, 2.3], [19, 22, 1.35], [26, 30, .14]],
      ]
      const fan = profile.fan * (.78 + branch * .22)
      const roots = trails.map((nodes, i) => nodes.map(([x, y, w]): Node =>
        [x * fan, y * wickLength * profile.lengths[i], w]))
      shape = roots.map((nodes, i) => trail(nodes, `wick-${i}`, .96, form)).join('')
      if (style.branchDensity > 0 && branch > 0) {
        branches = profile.tips.map(i => {
          const [x, y] = roots[i][3]
          const direction = i === 2 ? -1 : 1
          return trail([[x, y, 1.15], [x + direction * 4, y + 3, .95],
            [x + direction * 5, y + 7, .6], [x + direction * 9, y + 10, .13]],
          `wick-tip-${i}`, .44 + style.branchDensity * branch * .35, '')
        }).join('')
      }
      break
    }
    case 4: {
      const points = trace(flicks[index])
      shape = fill(points, 'flick', 1, [[0, 1], [.50, .99], [1, .69]], form, .10)
      const count = Math.round(style.roughness * 6)
      for (let i = 0; i < count; i++) {
        const strand = points.slice(Math.floor(points.length * (.25 + random() * .29)))
        const start = strand[0].distance
        const length = strand[strand.length - 1].distance - start
        const direction = random() < .5 ? -1 : 1
        const offset = (p: Trace[number]) => direction * (p.width * (.73 + i * .14) + .45 + i * .35)
        const thickness = (p: Trace[number]) => (.22 + i * .15) * Math.sin(Math.PI * (p.distance - start) / length)
        shape += mark(ribbon(strand, p => offset(p) - thickness(p), p => offset(p) + thickness(p)), .56)
      }
      break
    }
    case 5: {
      const { turn, width, height, offset, open, drop } = loopProfiles[index]
      const nodes: Node[] = [[0, -3, 5.5], [offset * .35, 4, 5.4], [offset, 8, 4.6]]
      // Start at the foot and make just under one turn. The return meets the stem except in the open form.
      const steps = open ? 13 : 16
      for (let i = 1; i <= steps; i++) {
        const phase = i / 16 * Math.PI * 2
        const lift = (1 - Math.cos(phase)) / 2
        const x = offset + Math.sin(phase) * turn * width * (drop ? .42 + lift * .73 : 1)
        const y = 8 + lift * height * 2
        nodes.push([x, y, 4.45 - i * .178])
      }
      const points = trace(nodes)
      shape = fill(points, 'loop', 1, [[0, .97], [1, .98]], form, .08)
      const strand = points.slice(Math.floor(points.length * .24), Math.floor(points.length * .82))
      shape += mark(ribbon(strand, p => p.width * 1.24, p => p.width * 1.37), style.roughness * .65)
      break
    }
    case 6: {
      const wave = trace(smokes[index].map(([x, y, width]) => [x, y * (1 + style.water * .13), width]))
      const fade = `${id}-smoke-fade`
      const end = wave.length - 1
      const darkness = (index: number) => {
        const fadeProgress = wave[index].distance / wave[end].distance
        const channel = Math.round(mix(255, 5, fadeProgress ** (tip ? 1.48 : 1.09)))
        return `rgb(${channel},${channel},${channel})`
      }
      // Follow distance along the strand so the curl continues to fade as it turns back.
      const shading = Array.from({ length: 8 }, (_, i) => {
        const from = Math.round(i * end / 8)
        const to = Math.round((i + 1) * end / 8)
        const band = wave.slice(Math.max(0, from - 1), Math.min(end + 1, to + 2))
        const key = `${fade}-${i}`
        return gradient(key, wave[from], wave[to], [[0, darkness(from)], [1, darkness(to)]]) +
          mark(ribbon(band, p => -p.width * 3.12, p => p.width * 3.12), 1, ` fill="url(#${key})"`)
      }).join('')
      const mask = `<mask id="${fade}" maskUnits="userSpaceOnUse" x="0" y="0" width="512" height="512">${shading}</mask>`
      const paint = fill(wave, 'smoke', .96, [[0, 1], [1, 1]], form, .44)
      shape = mask + `<g mask="url(#${fade})">${paint}</g>`
      wash = wash && `<g mask="url(#${fade})">${wash}</g>`
      break
    }
    case 7: {
      const profile = bursts[index]
      const jets = [[-25, 11], [-20, 21], [-10, 29], [2, 34], [14, 29], [23, 22], [30, 12]]
      const flare = (x: number, y: number) => x * profile.fan + y * profile.lean
      const stackedRays = Boolean(tip)
      shape = jets.map(([x, y], i) => trail([[0, 0, between(random, 1.6, 3.45)],
        [flare(x, y) * (press ? .19 : .30), y * (press ? .53 : .43), between(random, 1.1, 2.1)],
        [flare(x, y) * .59, y * .70, between(random, .5, 1.04) * (stackedRays ? 1.35 : 1)],
        [flare(x, y) * .91, y * .96, stackedRays ? .3 : .11]], `jet-${i}`,
      stackedRays ? between(random, .82, 1) : between(random, .6, .94), form, stackedRays ? solid : fading)).join('')
      const count = Math.round(style.splash * profile.count * (texture ? 43 : 15))
      for (let i = 0; i < count; i++) {
        const y = 10 + random() ** 1.05 * 31
        const x = (random() - .5) * 1.85 * y
        const radius = (.19 + random() ** 2.6 * 2.45) * profile.drop
        const p = pull(flare(x, y), y, radius)
        particles += blot(p, p.width, normalize(subtract(p, vertex)),
          random, between(random, .30, .79), between(random, 1.15, 1.51))
      }
      break
    }
  }
  const opacity = precision(sectorOpacity(sector, style))
  if (tip) {
    // Wet ink seeps outward from under the blob where the two strokes meet.
    const bloomAt = add(root, outward, sign * 5)
    wash += blot(bloomAt, 11 + style.water * 6, outward, seededRandom(style.seed ^ (corner * 31 + 5)),
      .3 * Math.max(.4, fringe))
  }
  return {
    stacked: Boolean(tip),
    wash: wash && `<g opacity="${opacity}">${wash}</g>`,
    shape: `<g data-side="${side}" data-terminal="${gesture}" data-variant="${index}" opacity="${opacity}">${shape}</g>`,
    branches: branches && `<g opacity="${opacity}">${branches}</g>`,
    particles: particles && `<g opacity="${opacity}">${particles}</g>`,
  }
}
