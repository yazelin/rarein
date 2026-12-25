import { expect, it } from 'vitest'
import { centerRing, lanePoint, nearness, progressOf, stageGeometry } from '../src/render/geometry'

it('places targets clockwise from the top and keeps lane 8 centered', () => {
  const g = stageGeometry(800, 600)
  expect(g).toEqual({ cx: 400, cy: 300, radius: 252, centerRadius: 40.32 })
  expect(lanePoint(g, 0, 1)).toEqual({ x: 400, y: 48 })
  expect(lanePoint(g, 2, 1)).toEqual({ x: 652, y: 300 })
  expect(lanePoint(g, 8, 1)).toEqual({ x: 400, y: 300 })
  expect(lanePoint(g, 2, 0.5)).toEqual({ x: 526, y: 300 })
})

it.each([1.2, 0.9])('reaches the target after %s seconds', approach => {
  expect(progressOf(-approach, approach)).toBe(0)
  expect(progressOf(-approach / 2, approach)).toBe(0.5)
  expect(progressOf(0, approach)).toBe(1)
  expect(progressOf(0.1, approach)).toBe(1)
})

it('手機短邊小時墨環放大，但留在畫面內', () => {
  expect(stageGeometry(412, 839).radius).toBeCloseTo(412 * 0.455)
  expect(stageGeometry(844, 390).radius).toBeLessThan(195)
})

it('中央 S 的墨圈從一半半徑縮到中央圈', () => {
  const g = stageGeometry(800, 600)
  expect(centerRing(g, 0)).toBeCloseTo(g.radius / 2)
  expect(centerRing(g, 1)).toBeCloseTo(g.centerRadius)
})

it('快到拍點才變色，過了拍點維持', () => {
  expect(nearness(-0.4)).toBe(0)
  expect(nearness(-0.26)).toBeCloseTo(0.5)
  expect(nearness(-0.1)).toBe(1)
  expect(nearness(0.1)).toBe(1)
})
