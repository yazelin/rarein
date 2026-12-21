import { expect, test } from 'vitest'
import { semanticSequence, DICTIONARY } from '../vendor/octaink/core/semantic'
import { renderGlyph } from '../vendor/octaink/renderer/svg-renderer'

test('時間外側頓筆的字形畫得出來', () => {
  const [g] = semanticSequence([DICTIONARY[0].outer[1]['zh-TW']])
  const svg = renderGlyph(g, {}, { transparent: true })
  expect(svg.startsWith('<svg')).toBe(true)
  expect(svg).toContain('</svg>')
})
