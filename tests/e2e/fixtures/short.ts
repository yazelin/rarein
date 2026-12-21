import { expect, type Page } from 'playwright/test'
import type { Note } from '../../../src/core/chart'

export const normal: Note[] = [
  { t: 1, lane: 0, type: 'tap', kind: 'inst' },
  { t: 2, lane: 1, type: 'tap', kind: 'inst' },
]
export const hard: Note[] = [
  { t: 1, lane: 0, type: 'hold', len: 1, group: 'a', kind: 'inst' },
  { t: 1, lane: 8, type: 'tap', group: 'a', kind: 'drum' },
  { t: 3, lane: 2, type: 'slide', path: [2, 3, 4], len: 1, kind: 'inst' },
]
export const click = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).click()
export const at = (page: Page, t: number) => page.evaluate(time => {
  Object.defineProperty(AudioContext.prototype, 'currentTime', { configurable: true, value: time })
}, t)

export async function start(page: Page) {
  await page.addInitScript(() => {
    Object.defineProperty(AudioContext.prototype, 'outputLatency', { value: 0 })
    AudioContext.prototype.decodeAudioData = async function () {
      return this.createBuffer(1, this.sampleRate * 5, this.sampleRate)
    }
  })
  await page.route('**/heichao/song.mp3', route => route.fulfill({ body: '' }))
  for (const [level, notes] of Object.entries({ normal, hard })) {
    await page.route('**/heichao/' + level + '.json', route => route.fulfill({
      json: { song: 'heichao', level, notes },
    }))
  }
  await page.goto('/?test-chart=short')
  await at(page, 0)
  if (await page.evaluate(() => navigator.maxTouchPoints)) await page.locator('#start').tap()
  else await page.locator('#start').click()
  await expect(page.locator('article')).toBeVisible()
}
