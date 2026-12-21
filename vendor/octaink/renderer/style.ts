export interface InkStyle {
  seed: number
  size: number
  strokeWidth: number
  density: number
  bleeding: number
  water: number
  negationSubtlety: number
  roughness: number
  splash: number
  branchDensity: number
  branchLength: number
  terminalSize: number
  distortion: number
  sharpness: number
  rotation: number
  opacity: number
  innerRadius: number
  outerRadius: number
  background: string
  ink: string
}

export const DEFAULT_STYLE: InkStyle = {
  seed: 17421, size: 1024, strokeWidth: 32, density: 0.97, bleeding: 0.69, water: 0, negationSubtlety: 0,
  roughness: 0.62, splash: 0.56, branchDensity: 0.54, branchLength: 16,
  terminalSize: 1, distortion: 0.63, sharpness: 0.93, rotation: 0, opacity: 1,
  innerRadius: 149, outerRadius: 171, background: '#eeece8', ink: '#141414',
}

export type NumericStyle = Exclude<keyof InkStyle, 'background' | 'ink'>
type Range = readonly [min: number, max: number, step: number]
export const STYLE_RANGES: Record<NumericStyle, Range> = {
  seed: [0, 4294967295, 1], size: [32, 8192, 1], strokeWidth: [9, 34, 0.5],
  density: [0.25, 1, 0.01], bleeding: [0, 1, 0.01], water: [0, 1, 0.01], negationSubtlety: [0, 1, 0.01], roughness: [0, 1, 0.01],
  splash: [0, 1, 0.01], branchDensity: [0, 1, 0.01], branchLength: [4, 28, 1],
  terminalSize: [0.72, 1.15, 0.01], distortion: [0, 1, 0.01], sharpness: [0, 1, 0.01],
  rotation: [-180, 180, 1], opacity: [0.15, 1, 0.01], innerRadius: [109, 177, 1], outerRadius: [145, 193, 1],
}

export const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))
export function inkStyle(input: Partial<InkStyle> = {}): InkStyle {
  const result = { ...DEFAULT_STYLE }
  for (const key of Object.keys(STYLE_RANGES) as NumericStyle[]) {
    const candidate = input[key]
    if (typeof candidate === 'number' && Number.isFinite(candidate)) {
      const [min, max] = STYLE_RANGES[key]
      result[key] = clamp(candidate, min, max)
    }
  }
  for (const key of ['ink', 'background'] as const) {
    const candidate = input[key]
    if (typeof candidate === 'string' && /^#[0-9a-f]{6}$/i.test(candidate)) result[key] = candidate
  }
  return result
}
