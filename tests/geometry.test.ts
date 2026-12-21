import { expect, it } from 'vitest'
import { lanePoint, progressOf, stageGeometry } from '../src/render/geometry'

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
