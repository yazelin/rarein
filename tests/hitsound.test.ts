import { expect, it } from 'vitest'
import { HitSound } from '../src/audio/hitsound'

/** 數建立了幾個發聲節點的假 AudioContext。 */
function fakeContext() {
  const count = { source: 0, osc: 0, gain: 0, filter: 0, started: [] as string[] }
  const param = () => ({ value: 1, setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {}, cancelScheduledValues() {} })
  const node = (extra: object = {}) => {
    const n: Record<string, unknown> = { connect: (next: unknown) => next, ...extra }
    return n
  }
  const ctx = {
    currentTime: 1, sampleRate: 8000, destination: {},
    createBuffer: (_c: number, n: number) => ({ getChannelData: () => new Float32Array(n) }),
    createGain: () => { count.gain++; return node({ gain: param() }) },
    createBiquadFilter: () => { count.filter++; return node({ frequency: param(), Q: param() }) },
    createBufferSource: () => { count.source++; return node({ start() { count.started.push('src') }, stop() {} }) },
    createOscillator: () => { count.osc++; return node({ frequency: param(), start() { count.started.push('osc') }, stop() {} }) },
  }
  return { ctx: ctx as unknown as AudioContext, count, at: (t: number) => { (ctx as { currentTime: number }).currentTime = t } }
}

it('音量 0 時不建立任何音源節點', () => {
  const { ctx, count } = fakeContext()
  const sound = new HitSound(ctx, () => 0)
  expect(sound.hit(0, 'perfect')).toBe(false)
  sound.holdStart(1)
  sound.holdEnd(1)
  expect(count.source + count.osc + count.gain + count.filter).toBe(0)
})

it('有音量時各判定都會發聲，失誤也有聲', () => {
  const { ctx, count, at } = fakeContext()
  const sound = new HitSound(ctx, () => 1)
  let t = 1
  for (const grade of ['perfect', 'great', 'good', 'miss'] as const) {
    at(t += 1)
    expect(sound.hit(2, grade)).toBe(true)
  }
  expect(count.source).toBe(4)
  expect(count.osc).toBe(3)
})

it('同一瞬間同時按只響一次，隔開之後再響', () => {
  const { ctx, count, at } = fakeContext()
  const sound = new HitSound(ctx, () => 0.8)
  expect(sound.hit(0, 'perfect')).toBe(true)
  const sources = count.source
  expect(sound.hit(8, 'perfect')).toBe(false)
  at(1.01)
  expect(sound.hit(3, 'great')).toBe(false)
  expect(count.source).toBe(sources)
  at(1.2)
  expect(sound.hit(3, 'great')).toBe(true)
  expect(count.source).toBe(sources + 1)
})

it('長按持續有聲、放開收掉；重複開始不疊', () => {
  const { ctx, count } = fakeContext()
  const sound = new HitSound(ctx, () => 1)
  sound.holdStart(4)
  sound.holdStart(4)
  expect(count.source).toBe(1)
  sound.holdEnd(4)
  sound.holdEnd(4)
  expect(count.osc).toBe(1)
})

it('音量隨設定即時生效', () => {
  const { ctx, at } = fakeContext()
  let volume = 0
  const sound = new HitSound(ctx, () => volume)
  expect(sound.hit(0, 'perfect')).toBe(false)
  volume = 0.5
  at(2)
  expect(sound.hit(0, 'perfect')).toBe(true)
})

it('歌曲結束收掉長按持續音；多次工作階段共用同一個輸出節點', () => {
  const { ctx, count } = fakeContext()
  const first = new HitSound(ctx, () => 1)
  first.holdStart(4)
  first.stopAll()
  first.holdEnd(4)
  expect(count.osc).toBe(0)
  for (let i = 0; i < 5; i++) new HitSound(ctx, () => 1).holdStart(i)
  expect(count.gain).toBe(1 + 6)
})
