import { between, forkSeed, seededRandom } from './random'
import type { Side } from './ink'

export const gestureCount = (gesture: number) => gesture === 0 ? 3 : 6

export function gestureVariation(seed: number, index: number, side: Side, gesture: number) {
  const random = seededRandom(forkSeed(seed, index + (side === 'inner' ? 8 : 16)))
  return {
    index: Math.floor(random() * gestureCount(gesture)),
    angle: between(random, -1, 1),
    length: between(random, .88, 1.12),
    weight: between(random, .88, 1.12),
    random,
  }
}
