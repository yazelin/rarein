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

export async function start(page: Page, { cinema = false, ask = false, youtube = '<!doctype html>' } = {}) {
  await page.addInitScript(([cinema, ask]) => {
    // 「先玩教學？」提示只在專門測它的測試出現，免得擋住其他測試的按鈕。
    try { if (!ask && !localStorage.getItem('rarein.tutorial')) localStorage.setItem('rarein.tutorial', 'asked') } catch { /* 儲存空間被擋 */ }
    // 開場與結算演出預設關閉（每個測試都要多等幾秒），專門測演出的測試才開。
    try { if (!cinema && !localStorage.getItem('rarein.settings.v1')) localStorage.setItem('rarein.settings.v1', '{"cinematic":false}') } catch { /* 儲存空間被擋 */ }
    // at() 會凍結歌曲時間，輸入也模擬零排隊時間，避免把實際排隊時間扣在靜止的時鐘上。
    for (const type of ['keydown', 'keyup', 'touchstart', 'touchmove', 'touchend', 'touchcancel']) {
      window.addEventListener(type, event => {
        Object.defineProperty(event, 'timeStamp', { get: () => performance.now() })
      }, true)
    }
    Object.defineProperty(AudioContext.prototype, 'outputLatency', { value: 0 })
    AudioContext.prototype.decodeAudioData = async function () {
      return this.createBuffer(1, this.sampleRate * 5, this.sampleRate)
    }
  }, [cinema, ask] as const)
  // 選歌頁封面位置是 YouTube 嵌入；e2e 一律不連外。
  await page.route(/youtube(-nocookie)?\.com/, route => route.fulfill({ contentType: 'text/html', body: youtube }))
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
