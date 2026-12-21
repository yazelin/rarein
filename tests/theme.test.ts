import { expect, it } from 'vitest'
import { THEMES } from '../src/render/theme'

function rgb(color: number) {
  return [16, 8, 0].map(shift => (color >> shift) & 255)
}

function luminance(color: number) {
  const [r, g, b] = rgb(color).map(channel => {
    const c = channel / 255
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

it.each(['dark', 'light'] as const)('%s', theme => {
  const { paper, noteFill, accent } = THEMES[theme]
  const a = luminance(paper)
  const b = luminance(noteFill)
  expect((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)).toBeGreaterThanOrEqual(4.5)
  const [r, g, blue] = rgb(accent)
  expect(r).toBeGreaterThanOrEqual(160)
  expect(g).toBeGreaterThan(blue)
  expect(g).toBeLessThan(r / 2)
})
