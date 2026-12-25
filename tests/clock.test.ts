import { expect, it, vi } from 'vitest'
import { autoPauseOnHidden, SongClock } from '../src/audio/clock'

function setup(outputLatency?: number, loop = false) {
  const sources: ReturnType<typeof source>[] = []
  function source() {
    return { connect: vi.fn(), start: vi.fn(), stop: vi.fn(), onended: null as (() => void) | null }
  }
  const ctx = {
    currentTime: 5,
    ...(outputLatency === undefined ? {} : { outputLatency }),
    destination: {},
    createBufferSource() {
      const node = source()
      sources.push(node)
      return node
    },
  }
  const clock = new SongClock(ctx as unknown as AudioContext, { duration: 20 } as AudioBuffer, loop)
  clock.onEnded = vi.fn()
  return { clock, ctx, sources }
}

it('freezes and resumes with a fresh source, ignoring stale ended events', () => {
  const { clock, ctx, sources } = setup()
  clock.play(10)
  const stale = sources[0].onended
  expect(sources[0].start).toHaveBeenCalledWith(0, 10)
  ctx.currentTime += 2
  expect(clock.time).toBe(12)
  clock.pause()
  expect(sources[0].stop).toHaveBeenCalledOnce()
  ctx.currentTime += 30
  expect(clock.time).toBe(12)
  clock.play()
  stale?.()
  expect(clock.onEnded).not.toHaveBeenCalled()
  expect(sources[1].start).toHaveBeenCalledWith(0, 12)
  ctx.currentTime++
  expect(clock.time).toBe(13)
})

it('waits for audible completion and reports it once', () => {
  const { clock, ctx, sources } = setup(0.125)
  clock.play()
  ctx.currentTime += 20
  sources[0].onended?.()
  expect(clock.time).toBe(19.875)
  expect(clock.onEnded).not.toHaveBeenCalled()
  ctx.currentTime += 0.125
  expect(clock.time).toBe(20)
  expect(clock.playing).toBe(false)
  ctx.currentTime++
  expect(clock.time).toBe(20)
  expect(clock.onEnded).toHaveBeenCalledOnce()
})

it('handles natural end without polling', () => {
  const { clock, ctx, sources } = setup()
  clock.play()
  ctx.currentTime += 20
  sources[0].onended?.()
  expect(clock.onEnded).toHaveBeenCalledOnce()
})

it('pauses only once on hide, stays paused on return and supports cleanup', () => {
  const { clock } = setup()
  const doc = Object.assign(new EventTarget(), { visibilityState: 'visible' })
  const change = () => doc.dispatchEvent(new Event('visibilitychange'))
  const paused = vi.fn()
  const remove = autoPauseOnHidden(doc as unknown as Document, clock, paused)
  clock.play()
  change()
  expect(clock.playing).toBe(true)
  doc.visibilityState = 'hidden'
  change()
  change()
  doc.visibilityState = 'visible'
  change()
  expect(clock.playing).toBe(false)
  expect(paused).toHaveBeenCalledOnce()
  remove()
  clock.play()
  doc.visibilityState = 'hidden'
  change()
  expect(clock.playing).toBe(true)
})

it('keeps playing uninterrupted when play is called again without an offset', () => {
  const { clock, ctx, sources } = setup()
  clock.play(10)
  ctx.currentTime += 2
  clock.play()
  expect(clock.time).toBe(12)
  expect(sources).toHaveLength(1)
  expect(sources[0].stop).not.toHaveBeenCalled()
})

it('seeks to an explicit zero while playing', () => {
  const { clock, ctx, sources } = setup()
  clock.play(10)
  ctx.currentTime += 2
  clock.play(0)
  expect(sources[0].stop).toHaveBeenCalledOnce()
  expect(sources[1].start).toHaveBeenCalledWith(0, 0)
  expect(clock.time).toBe(0)
})

it('同次播放固定延遲，暫停續播保留圈數', () => {
  const { clock, ctx } = setup(0, true)
  clock.play()
  ctx.currentTime += 21
  expect(clock.time).toBe(1)
  ctx.outputLatency = 0.1
  expect(clock.time).toBe(1)
  expect(clock.sample().loopIndex).toBe(1)
  clock.pause()
  clock.play()
  ctx.currentTime += 20.1
  expect(clock.sample().loopIndex).toBe(2)
})

it('剛恢復時延遲回報 0，一秒內讀到就補上，之後固定', () => {
  const { clock, ctx } = setup(0)
  clock.play()
  ctx.currentTime += 0.3
  ctx.outputLatency = 0.12
  expect(clock.time).toBeCloseTo(0.18)
  ctx.outputLatency = 0.3
  ctx.currentTime += 5
  expect(clock.time).toBeCloseTo(5.18)
})
