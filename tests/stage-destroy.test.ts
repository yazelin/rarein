// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'

const state = vi.hoisted(() => ({ destroyedTextures: 0, ring: undefined as undefined | ((t: unknown) => void), ringCalls: 0, pins: new Set<unknown>() }))

vi.mock('pixi.js', () => {
  class Node {
    children: Node[] = []
    parent?: Node
    destroyed = false
    visible = true
    alpha = 1
    rotation = 0
    anchor = { set() {} }
    position = { set() {}, copyFrom() {} }
    scale = { set() {} }
    style: Record<string, unknown> = {}
    texture: { width: number } = { width: 0 }
    width = 0
    height = 0
    constructor(..._args: unknown[]) {}
    addChild(...c: Node[]) { c.forEach(x => { x.parent = this; this.children.push(x) }); return c[0] }
    removeFromParent() { if (this.parent) this.parent.children = this.parent.children.filter(x => x !== this); this.parent = undefined }
    removeChildren() { const c = this.children; this.children = []; return c }
    destroy() { this.destroyed = true; this.children.forEach(c => c.destroy()) }
    setSize() {}
    clear() { return this }
  }
  return { Container: Node, Sprite: Node, Graphics: Node, Text: Node, TilingSprite: Node, Texture: class {}, Rectangle: class {} }
})
vi.mock('../src/render/ink/paper', () => ({ paperTexture: () => ({}), vignetteTexture: () => ({}) }))
vi.mock('../src/render/ink/set', () => ({
  buildInkSet: () => {
    const make = () => ({ destroy: () => { state.destroyedTextures++ } })
    const all = Array.from({ length: 5 }, make)
    return { all, paper: all[0], vignette: all[1] }
  },
}))
vi.mock('../src/render/glyphTextures', () => ({
  GLYPH_UNITS: 512, VERTEX_UNITS: 160, STROKE_PX_PER_UNIT: 1.25,
  drawableGlyph: () => undefined, strokeTexture: () => undefined, resetStrokeBudget: () => {},
  pinRing: (t: unknown) => state.pins.add(t), unpinRing: (t: unknown) => state.pins.delete(t),
  ringTexture: () => { state.ringCalls++; return new Promise(res => { state.ring = res }) },
}))

import { Stage } from '../src/render/stage'

function fakeApp() {
  const stage = { children: [] as unknown[], addChild(...c: unknown[]) { this.children.push(...c) }, removeChildren() { return [] } }
  return { screen: { width: 800, height: 600 }, renderer: { resolution: 1, background: { color: 0 } }, stage } as never
}

afterEach(() => { state.destroyedTextures = 0; state.ringCalls = 0; state.ring = undefined; state.pins.clear(); vi.useRealTimers() })

it('destroy 銷毀本 Stage 建的墨跡貼圖', () => {
  const stage = new Stage(fakeApp(), 'light')
  stage.destroy()
  expect(state.destroyedTextures).toBe(5)
  stage.destroy()
  expect(state.destroyedTextures).toBe(5)
})

it('destroy 後環貼圖載入完成不再寫入，也不留下釘選', async () => {
  const stage = new Stage(fakeApp(), 'light')
  const ring = (stage as unknown as { ring: { texture: unknown } }).ring
  const before = ring.texture
  stage.destroy()
  state.ring!({ tag: 'late' })
  await Promise.resolve()
  expect(ring.texture).toBe(before)
  expect(state.pins.size).toBe(0)
})

it('destroy 取消尚未觸發的防抖載入，之後 layout 與 render 都不動作', () => {
  vi.useFakeTimers()
  const stage = new Stage(fakeApp(), 'light')
  const ring = (stage as unknown as { ring: { texture: { width: number } } }).ring
  ring.texture = { width: 10 }
  stage.layout(1000, 700)
  expect(state.ringCalls).toBe(1)
  stage.destroy()
  vi.advanceTimersByTime(500)
  expect(state.ringCalls).toBe(1)
  stage.layout(900, 900)
  stage.render([], 1, 0.9)
  vi.advanceTimersByTime(500)
  expect(state.ringCalls).toBe(1)
})

it('載入完成的環貼圖會被釘選，換新貼圖後釋放舊的', async () => {
  const stage = new Stage(fakeApp(), 'light')
  const first = { tag: 1 }
  state.ring!(first)
  await Promise.resolve()
  expect(state.pins.has(first)).toBe(true)
  stage.setTheme('dark')
  const second = { tag: 2 }
  state.ring!(second)
  await Promise.resolve()
  expect(state.pins.has(first)).toBe(false)
  expect(state.pins.has(second)).toBe(true)
  stage.destroy()
  expect(state.pins.size).toBe(0)
})

import { SplashQuality } from '../src/render/stage'

it('穩定每秒三十格維持完整墨濺', () => {
  const quality = new SplashQuality()
  for (let i = 0; i < 150; i++) expect(quality.update(1000 / 30)).toBe(1)
})

it('卡頓先減粒子再暫停，順暢兩秒後恢復墨濺', () => {
  const quality = new SplashQuality()
  const frames = (count: number, dt: number) => Array.from({ length: count }, () => quality.update(dt)).pop()
  expect(frames(60, 16)).toBe(1)
  expect(frames(6, 50)).toBe(0.5)
  expect(frames(6, 50)).toBe(0)
  expect(frames(124, 16)).toBe(0)
  expect(frames(1, 16)).toBe(1)
})
