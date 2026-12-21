import { forkSeed, seededRandom } from './random'

export function valueNoise(seed: number, x: number): number {
  const cell = Math.floor(x)
  const edge = x - cell
  const blend = edge * edge * (3 - 2 * edge)
  const start = seededRandom(forkSeed(seed, cell))()
  const end = seededRandom(forkSeed(seed, cell + 1))()
  return (start + (end - start) * blend) * 2 - 1
}
