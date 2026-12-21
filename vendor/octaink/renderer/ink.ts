import { gestureStack } from '../core/glyph'
import type { Glyph, Sector, Terminal } from '../core/types'
import { closedContour, gradient, magnitude, mark, mix, normalize, point, ribbon, smooth, subtract } from './brush'
import { gestureVariation } from './gesture-variants'
import { valueNoise } from './noise'
import { add, CENTER, lerp, xy, type Point } from './octagon'
import { forkSeed, seededRandom } from './random'
import { clamp, type InkStyle } from './style'

export const art = (value: number | undefined, fallback: number, min: number, max: number) =>
  clamp(value ?? fallback, min, max)

function strength(sector: Sector): number {
  return art(sector.art?.strength, 1, 0.35, 1.4)
}

export function sectorOpacity(sector: Sector, style: InkStyle): number {
  const certainty = sector.modifier ? 0.36 + sector.modifier.certainty * 0.21 : 1
  return clamp(certainty * style.density * (0.7 + strength(sector) * 0.3), 0, 1)
}

export const bleeding = (sector: Sector, style: InkStyle) => art(sector.art?.bleeding, style.bleeding, 0, 1)
export const intensity = (sector: Sector) => sector.modifier ? .64 + sector.modifier.intensity * .25 : 1
export type Side = 'inner' | 'outer'
export type TerminalBoundaries = Record<Side, Point> & { pressTips: Partial<Record<Side, Point>> }

interface Sample extends Point {
  t: number
  along: number
  normal: Point
  edgeNormal: Point
  outside: number
  inside: number
  opacity: number
  dry: Record<Side, number>
  pressure: Record<Side, Point>
  extra: Record<Side, number>
  bleed: number
  rounding: Record<Side, number>
}

const pooled = (gesture: Terminal) => gesture === 1 || gesture === 2
const swelling = (gesture: Terminal) => gesture === 7 ? .32 : 0
const dot = (a: Point, b: Point) => a.x * b.x + a.y * b.y
const bump = (t: number, center: number, radius: number) => 1 - smooth(Math.abs(t - center) / radius)
const islandLip = .135
// Centers and half-widths are measured along the clockwise stroke in full brush widths.
const singlePress = [
  [0, 1.07, .96], [0, 1.14, .92], [-.37, 1.07, .95],
  [.37, 1.07, .95], [0, 1.01, .99], [.13, 1.10, .94],
] as const
const doublePress = [
  [.91, .99, 0], [1.02, .99, 0], [.82, .94, 0],
  [.92, 1.00, -.14], [.92, 1.00, .14], [.99, 1.07, 0],
] as const

function pressProfile(gesture: Terminal, seed: number, corner: number, side: Side, width: number, span: number, lip: number) {
  const variant = gestureVariation(seed, corner, side, gesture)
  const rounding = [.65, 1, 1.5][variant.index % 3]
  if (!pooled(gesture)) return { rounding, feather: false, crest: undefined, swell: () => 0 }

  const [center, singleSpread, height] = singlePress[variant.index]
  const [spacing, doubleSpread, shift] = doublePress[variant.index]
  const rise = (height + (variant.weight - 1) * .15) * width
  const drift = variant.angle * .065
  const first = (gesture === 1 ? center : shift - spacing) + drift
  const second = shift + spacing + drift
  const spread = (gesture === 1 ? singleSpread : doubleSpread) * (1 + (variant.length - 1) * .35)
  // Each corner owns at most half of either adjoining edge.
  const extent = (gesture === 1 ? Math.abs(first) : Math.max(Math.abs(first), Math.abs(second))) + spread
  const scale = Math.min(width, span * lip / extent)
  const shoulder = gesture === 1 ? 2.05 : 1.6
  const lobe = (distance: number, at: number) =>
    1 - smooth((Math.abs(distance / scale - at) / spread) ** shoulder)
  return {
    rounding: gesture === 1 ? 2.6 : rounding,
    feather: gesture === 1 && variant.index === 5,
    // Single blob: its center. Double blob: the notch midway between the two blobs.
    crest: (gesture === 1 ? first : (first + second) / 2) * scale,
    swell(distance: number) {
      if (gesture === 1) return (rise + .013 * width) * lobe(distance, first)
      return rise * Math.max(.94 * lobe(distance, first), .91 * lobe(distance, second))
    },
  }
}

const rim = (p: Sample, side: Side) => add(p, p.normal, side === 'outer' ? p.outside : -p.inside)

function roundedRim(run: readonly Sample[], side: Side, loop: boolean, sharpness: number) {
  const edge = run.map(p => rim(p, side))
  const result = [...edge]
  for (const [index, p] of run.entries()) {
    if ((p.t !== 0 && p.t !== 1) || !p.rounding[side]) continue
    const at = (offset: number) => (index + offset + run.length) % run.length
    const width = side === 'outer' ? p.outside : p.inside
    const reach = (3 + width * .38 + (1 - sharpness) * 9) * p.rounding[side]
    let radius = 1
    while (radius < 12 && (loop || (index - radius > 0 && index + radius < run.length - 1)) &&
      magnitude(subtract(run[at(-radius)], p)) < reach &&
      magnitude(subtract(run[at(radius)], p)) < reach) radius++
    if (radius <= 1) continue
    const before = edge[at(-radius)]
    const corner = edge[index]
    const after = edge[at(radius)]
    for (let j = 1; j < radius * 2; j++) {
      const t = j / (radius * 2)
      result[at(j - radius)] = lerp(lerp(lerp(before, corner, t), corner, t),
        lerp(corner, lerp(corner, after, t), t), t)
    }
  }
  const sign = side === 'outer' ? 1 : -1
  return result.map((p, index) => add(p, run[index].pressure[side], sign))
}

export function inkLayers(glyph: Glyph, vertices: readonly Point[], style: InkStyle, id: string, texture: boolean) {
  const spans = vertices.map((a, i) => {
    const b = vertices[(i + 1) % vertices.length]
    const delta = subtract(b, a)
    return { a, b, length: magnitude(delta), normal: normalize(point(delta.y, -delta.x)) }
  })
  const folds = spans.map(({ normal }, i) => {
    const direction = normalize(add(normal, spans[(i + 7) % 8].normal))
    return add(point(0, 0), direction, 1 / dot(direction, normal))
  })
  const loads = glyph.sectors.map((sector, index) => {
    const seed = forkSeed(style.seed, index)
    const radius = style.strokeWidth * strength(sector) * intensity(sector) * (.48 + valueNoise(seed, .61) * .035)
    const span = Math.min(spans[index].length, spans[(index + 7) % 8].length)
    const stack = { inner: gestureStack(sector.inner), outer: gestureStack(sector.outer) }
    const pressCount = Math.max(stack.inner.press, stack.outer.press)
    const lip = sector.modifier?.negate ? [islandLip, .27, .36][pressCount] : .49
    return {
      radius, stack, lip, pressCount,
      outward: normalize(subtract(vertices[index], point(CENTER, CENTER))),
      opacity: sectorOpacity(sector, style),
      bleed: bleeding(sector, style),
      press: {
        inner: pressProfile(stack.inner.press || stack.inner.reach,
          style.seed, index, 'inner', radius * 2, span, lip),
        outer: pressProfile(stack.outer.press || stack.outer.reach,
          style.seed, index, 'outer', radius * 2, span, lip),
      },
    }
  })
  const gaps = glyph.sectors.map(sector => sector.modifier?.negate === true)
  const definitions: string[] = []
  const tones: string[] = []
  const washes: string[] = []
  const scratches: string[] = []
  const fibers: string[] = []
  const boundaries: TerminalBoundaries[] = []
  const sampleRanges: Sample[][] = []
  const cutsBySpan: [number, number][][] = []
  const sections: { index: number; points: Sample[]; seed: number; from: number; to: number; sample: (t: number) => Sample }[] = []

  for (const [index, span] of spans.entries()) {
    const { a, b, length, normal } = span
    const next = (index + 1) % 8
    const start = loads[index]
    const end = loads[next]
    const seed = forkSeed(style.seed, index + 34)
    const random = seededRandom(seed)
    const lightAt = .40 + random() * .36
    const depth = .15 + random() * .20
    const pressurePhase = random() * 16
    // The island-side lip sits close to the fold. Give the cut its brush width
    // toward the middle of the span, reserving a stroke between adjacent islands.
    const startCut = gaps[index] ? start.radius * 1.96 / length : 0
    const endCut = gaps[next] ? end.radius * 1.96 / length : 0
    const cutRoom = .87 - (startCut ? start.lip : 0) - (endCut ? end.lip : 0)
    const cutScale = Math.min(1, Math.min(.60, cutRoom) / (startCut + endCut))
    const cuts: [number, number][] = []
    if (startCut) cuts.push([start.lip, start.lip + startCut * cutScale])
    if (endCut) cuts.push([1 - end.lip - endCut * cutScale, 1 - end.lip])
    cutsBySpan[index] = cuts
    const edges = [0, ...cuts.flat(), 1]
    const ranges = edges.filter((_, i) => i % 2 === 0).map((from, i) => [from, edges[i * 2 + 1]])
    // Preserve the independent ink-load random stream of the original brush.
    random()

    const sample = (t: number): Sample => {
      const hold = .27 - style.sharpness * .051
      const startHold = bump(t, 0, hold)
      const endHold = bump(t, 1, hold)
      const along = Math.sin(Math.PI * t)
      const agitation = valueNoise(seed, pressurePhase + t * 4.8) * .16 +
        valueNoise(seed ^ 41, pressurePhase + t * 10.5) * .08
      const radius = mix(start.radius, end.radius, smooth(t)) *
        (1 - depth * bump(t, lightAt, .58) * smooth(Math.min(t, 1 - t) * 7) + along * agitation)
      const center = lerp(a, b, t)
      const cap = (lip: number) => {
        const taper = Math.min(radius * .62 / length, lip, 1 - lip)
        return smooth(Math.abs(t - lip) / taper)
      }
      const cut = Math.min(1, ...cuts.map(([from, to]) => Math.min(cap(from), cap(to))))
      // Both spans use the same miter and pressure at their shared vertex.
      const frame = add(add(normal, subtract(folds[index], normal), 1 - smooth(t * length / 23)),
        subtract(folds[next], normal), 1 - smooth((1 - t) * length / 23))
      const extraStart = { inner: start.press.inner.swell(t * length), outer: start.press.outer.swell(t * length) }
      const extraEnd = { inner: end.press.inner.swell((t - 1) * length), outer: end.press.outer.swell((t - 1) * length) }
      const extra = { inner: extraStart.inner + extraEnd.inner, outer: extraStart.outer + extraEnd.outer }
      const pressure = (side: Side) => add(add(point(0, 0), start.outward, extraStart[side] * cut),
        end.outward, extraEnd[side] * cut)
      const swell = (stack: typeof start.stack[Side]) => stack.press ? 0 : swelling(stack.reach)
      const width = (side: Side) => radius +
        start.radius * swell(start.stack[side]) * startHold + end.radius * swell(end.stack[side]) * endHold
      const dry = (side: Side) => bump(t, lightAt, .48) *
        (1 - Math.min(.92, (width(side) + extra[side] - radius) / Math.max(start.radius, end.radius))) * cut
      const edge = (salt: number) => style.roughness * (
        valueNoise(style.seed ^ salt, (index + t) * 29) * 1.35 +
        valueNoise(style.seed ^ (salt + 1), (index + t) * 72) * .72)
      // Grain tapers to zero at joins, including the join from side 7 to side 0.
      const grain = along * .5 + smooth(Math.min(t, 1 - t) * 40) * .5
      return {
        ...center, t, along: index + t, normal: frame, edgeNormal: normal,
        outside: Math.max(.8, (width('outer') + edge(81) * grain) * mix(.14, 1, cut)),
        inside: Math.max(.8, (width('inner') + edge(93) * grain) * mix(.23, 1, cut)),
        opacity: mix(start.opacity, end.opacity, smooth(t)),
        extra,
        pressure: { inner: pressure('inner'), outer: pressure('outer') },
        dry: { inner: dry('inner'), outer: dry('outer') },
        bleed: mix(start.bleed, end.bleed, t) * cut,
        rounding: { inner: (t === 0 ? start : end).press.inner.rounding, outer: (t === 0 ? start : end).press.outer.rounding },
      }
    }

    // The field supplies ink load and certainty inside the single brush outline.
    // Its edges overlap on the shared miter to avoid hairline raster seams.
    const toneId = `${id}-load-${index}`
    const gray = (opacity: number) => {
      const channel = Math.round(clamp(opacity, 0, 1) * 255).toString(16).padStart(2, '0')
      return '#' + channel.repeat(3)
    }
    const light = mix(start.opacity, end.opacity, smooth(lightAt)) * (1 - (.17 + random() * .18))
    const darkLength = (load: typeof start, available: number) =>
      clamp(load.radius * [0, 1.8, 2.9][load.pressCount] / length, .09, Math.min(.32, available - .08))
    definitions.push(gradient(toneId, a, b, [[0, gray(start.opacity)], [darkLength(start, lightAt), gray(start.opacity)],
      [lightAt, gray(light)], [1 - darkLength(end, 1 - lightAt), gray(end.opacity)], [1, gray(end.opacity)]]))
    const tangent = normalize(subtract(b, a))
    const startEdge = add(a, tangent, -1)
    const endEdge = add(b, tangent, 1)
    tones.push(`<polygon fill="url(#${toneId})" points="${[
      add(startEdge, folds[index], 112), add(endEdge, folds[next], 112),
      add(endEdge, folds[next], -112), add(startEdge, folds[index], -112),
    ].map(xy).join(' ')}"/>`)

    const corner = sample(0)
    boundaries.push({
      inner: add(rim(corner, 'inner'), corner.pressure.inner, -1),
      outer: add(rim(corner, 'outer'), corner.pressure.outer),
      pressTips: {},
    })
    for (const [number, [from, to]] of cuts.entries()) {
      const subtlety = style.negationSubtlety
      if (subtlety === 0) continue
      const width = (to - from) * length
      const startWash = lerp(a, b, from - width * .32 * subtlety / length)
      const endWash = lerp(a, b, to + width * .32 * subtlety / length)
      const washId = `${id}-cut-${index}-${number}`
      const fade = .5 - (.16 - .12 * subtlety)
      const opacity = sample((from + to) / 2).opacity * subtlety
      definitions.push(gradient(washId, startWash, endWash, [
        [0, style.ink, .14], [.19, style.ink, .85], [fade, style.ink, .46 + .38 * subtlety],
        [.5, style.ink, .12 + .30 * subtlety], [1 - fade, style.ink, .46 + .38 * subtlety],
        [.81, style.ink, .85], [1, style.ink, .14],
      ]))
      const washPoints = [0, .16, .38, .58, .84, 1].map(t => ({ ...lerp(startWash, endWash, t), normal }))
      const feather = (i: number) => width * [.18, .38, .40, .33, .42, .20][i] *
        (1 - .30 * subtlety)
      washes.push(mark(closedContour([
        ...washPoints.map((p, i) => add(p, normal, feather(i))),
        ...washPoints.map((p, i) => add(p, normal, -feather(i) * .84)).reverse(),
      ]), opacity, ` fill="url(#${washId})"`))
    }
    for (const [from, to] of ranges) {
      const spacing = cuts.length ? 2 : texture ? 3.1 : 7.8
      const pressSpacing = (load: typeof start) => load.pressCount ? load.radius * .34 : spacing
      const steps = Math.max(2, Math.ceil((to - from) * length / Math.min(spacing, pressSpacing(start), pressSpacing(end))))
      const points = Array.from({ length: steps + 1 }, (_, i) => sample(mix(from, to, i / steps)))
      sections.push({ index, points, seed, from, to, sample })
      if (!sampleRanges.length || from !== 0) sampleRanges.push([])
      const run = sampleRanges[sampleRanges.length - 1]
      run.push(...points.slice(run.length ? 1 : 0))
    }
  }

  const runs = sampleRanges
  if (runs.length > 1) {
    const first = runs.shift()!
    runs[runs.length - 1].push(...first.slice(1))
  }
  const closed = !gaps.some(Boolean)
  const contours = runs.map(run => {
    const points = closed ? run.slice(0, -1) : run
    return { points, outer: roundedRim(points, 'outer', closed, style.sharpness),
      inner: roundedRim(points, 'inner', closed, style.sharpness) }
  })
  for (const [corner, load] of loads.entries()) {
    for (const side of ['inner', 'outer'] as const) {
      const { crest } = load.press[side]
      if (crest === undefined || !load.stack[side].reach) continue
      const span = crest < 0 ? (corner + 7) % 8 : corner
      const target = corner + crest / spans[span].length
      let closest = Infinity
      for (const contour of contours) {
        for (const [i, p] of contour.points.entries()) {
          const distance = Math.abs(p.along - target)
          const offset = Math.min(distance, Math.abs(distance - 8))
          if (offset >= closest) continue
          closest = offset
          const edge = contour[side]
          const before = closed ? (i + edge.length - 1) % edge.length : Math.max(0, i - 1)
          const after = closed ? (i + 1) % edge.length : Math.min(edge.length - 1, i + 1)
          // At the middle of the quadratic segment, the contour passes just inside the knot.
          boundaries[corner].pressTips[side] = lerp(edge[i], lerp(edge[before], edge[after], .5), .25)
        }
      }
    }
  }
  const footprint = contours.map(({ outer, inner }) => {
    inner.reverse()
    return closed ? closedContour(outer) + closedContour(inner) : closedContour([...outer, ...inner])
  }).join('')

  for (const section of sections) {
    const { points, seed, from, to, sample } = section
    const spread = (p: Sample, side: Side) => {
      const wet = p.extra[side] / (2 * Math.max(loads[section.index].radius, loads[(section.index + 1) % 8].radius))
      const corner = p.t < .5 ? section.index : (section.index + 1) % 8
      const feather = loads[corner].press[side].feather ? 1.75 : 1
      return p.bleed * (4 + wet * 5 * feather + style.water * (9 + wet * 5))
    }
    const moisture = Math.max(...points.map(p => p.bleed))
    if (moisture > 0) {
      const irregular = (p: Sample) => .94 + valueNoise(seed ^ 14, p.t * 10) * .38
      const innerWash = points.map(p => add(add(rim(p, 'inner'), p.pressure.inner, -1), p.normal, -spread(p, 'inner') * .74))
      const outerWash = points.map(p => add(add(rim(p, 'outer'), p.pressure.outer), p.normal, spread(p, 'outer') * irregular(p)))
      washes.push(mark(closedContour([...innerWash, ...outerWash.reverse()]),
        sample((from + to) / 2).opacity * (.13 + style.water * .15) * moisture))

    }

    if (style.roughness === 0) continue
    const random = seededRandom(seed ^ 913)
    const dominant = random() > .5 ? 1 : -1
    for (const side of [-1, 1]) {
      const lanes = Math.round((side === dominant ? 10 : 6) * style.roughness * (texture ? 1.55 : .55))
      let offset = -1.7
      for (let i = 0; i < lanes; i++) {
        offset += .25 + random() ** 1.35 * (texture ? 2.25 : 4.8)
        const bristleOffset = offset
        const start = Math.max(from, .08 + random() * .48)
        const end = Math.min(to, start + .12 + random() * .51)
        if (end - start < .035) continue
        const trackAt = sample(.28 + random() * .50)
        const base = side === 1 ? trackAt.outside : trackAt.inside
        const steps = Math.max(4, Math.ceil((end - start) * (texture ? 21 : 9)))
        const track = Array.from({ length: steps + 1 }, (_, j) => {
          const p = sample(mix(start, end, j / steps))
          return { ...p, normal: p.edgeNormal }
        })
        const phase = random() * 29
        const width = (.28 + random() ** 1.55 * 1.7) * (1 - style.water * .16)
        const center = (p: Sample) => side * (mix(side === 1 ? p.outside : p.inside, base, .76) -
          bristleOffset + valueNoise(seed, phase + p.t * 4) * .57)
        const cut = (p: Sample) => width * Math.max(0, Math.sin(Math.PI * (p.t - start) / (end - start))) ** .58 *
          p.dry[side === 1 ? 'outer' : 'inner'] * (.65 + valueNoise(seed ^ 32, phase + p.t * 32) * .31)
        const shape = ribbon(track, p => center(p) - cut(p), p => center(p) + cut(p))
        const exterior = bristleOffset < 1.9 && i % 2 === 0
        if (exterior) fibers.push(mark(shape, sample((start + end) / 2).opacity * (.20 + random() * .36)))
        else scratches.push(mark(shape, (.45 + random() * .52) * (1 - style.water * .21), ' fill="black"'))
      }
    }
  }

  const seam = seamMarks(spans, loads[0].radius, cutsBySpan, gaps[0],
    loads[0].pressCount > 0 || loads[0].stack.inner.reach > 0 || loads[0].stack.outer.reach > 0,
    sectorOpacity(glyph.sectors[0], style), style)
  const mask = `${id}-load`
  definitions.push(`<mask id="${mask}" maskUnits="userSpaceOnUse" x="0" y="0" width="512" height="512">${tones.join('')}${scratches.join('')}</mask>`)
  return {
    definitions: definitions.join(''), boundaries,
    main: `<path d="${footprint}" mask="url(#${mask})"/>${fibers.join('')}`,
    wash: washes.join(''),
    seam,
  }
}

interface RingSpan { a: Point; b: Point; length: number; normal: Point }

/**
 * The seam: the one-stroke ring starts at bearing 0 and runs clockwise, and the whole mark stays
 * on the ring's centre line (no bulge). The start is a blunt round brush head, a little wider than
 * the stroke. The finish arrives from the counter-clockwise side, drifts to one side of the head
 * and runs beside it as a second, dry strand that thins to a point, so for a short stretch the ring
 * is two strands side by side. Positions are in span lengths from vertex 0 (positive = clockwise).
 * With bearing 0 negated, the head sits after the island's clockwise cut and the dry strand
 * ends before its counter-clockwise cut, drifting outward as it thins out.
 */
function seamMarks(spans: readonly RingSpan[], radius: number,
  cuts: readonly [number, number][][], negated: boolean, gesture: boolean, opacity: number, style: InkStyle) {
  const at = (s: number) => {
    const forward = s >= 0
    const span = spans[forward ? 0 : 7]
    const t = forward ? s : 1 + s
    const blend = smooth((s + .16) / .32)
    const normal = normalize(add(spans[7].normal, subtract(spans[0].normal, spans[7].normal), blend))
    return { ...lerp(span.a, span.b, t), normal }
  }
  const headFrom = negated ? cuts[0][0][1] + .035 : gesture ? .20 : .12
  const solid = clamp(opacity * 1.08, 0, 1)
  const headLength = .46
  // Round nose, then constant width: the head is 10% wider than the main stroke.
  const roundness = (radius * 1.1 + 1) / (spans[0].length * headLength)
  const nose = (u: number) => u < roundness ? Math.sqrt(Math.max(0, 1 - ((u - roundness) / roundness) ** 2))
    : 1 - .5 * smooth((u - .5) / .5)
  const headPoints = Array.from({ length: 61 }, (_, i) => at(headFrom + headLength * i / 60))
  const half = radius * 1.1 + 1
  const headShape = closedContour([
    ...headPoints.map((p, i) => add(p, p.normal, half * nose(i / 60))),
    ...headPoints.map((p, i) => add(p, p.normal, -half * nose(i / 60))).reverse(),
  ])

  // Dry strand: ONE tapering stroke (.7 stroke widths wide at most), centre .55 stroke widths from
  // the head. The dry-brush gaps are thin slits inside it; nothing sticks out of its outline.
  const gap = radius * 2 * .55
  const finish = negated ? cuts[7][cuts[7].length - 1][0] - 1 - .02 : headFrom + .34
  const start = negated ? finish - .36 : headFrom - .26
  const bands = 3
  const frames = Array.from({ length: 49 }, (_, i) => {
    const u = i / 48
    const p = at(start + (finish - start) * u)
    const drift = negated ? smooth(u) * .9 * radius : gap * smooth((u - .05) / .30)
    const taper = smooth(u / .14) * (1 - smooth((u - .3) / .7)) ** .8
    return { ...p, u, centre: drift, half: radius * .7 * taper + .3, taper }
  })
  const edge = (p: typeof frames[number], at: number) => add(p, p.normal, p.centre + p.half * at)
  const strand = Array.from({ length: bands }, (_, j) => {
    const low = (p: typeof frames[number]) => -1 + 2 * j / bands + (j ? .05 + .06 * (valueNoise(style.seed ^ 733, j * 7 + p.u * 5) + .5) : 0)
    const high = (p: typeof frames[number]) => -1 + 2 * (j + 1) / bands - (j < bands - 1 ? .05 + .06 * (valueNoise(style.seed ^ 737, j * 7 + p.u * 5) + .5) : 0)
    return mark(closedContour([...frames.map(p => edge(p, high(p))), ...frames.map(p => edge(p, low(p))).reverse()]),
      clamp(solid * .95, 0, 1))
  })
  const anchor = at(headFrom + headLength * .3)
  return { head: point(anchor.x, anchor.y), markup: mark(headShape, solid) + strand.join('') }
}
