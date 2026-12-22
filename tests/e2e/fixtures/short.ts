import { readFileSync } from 'node:fs'
import { expect, type Page } from 'playwright/test'
import type { Note } from '../../../src/core/chart'

export const normal: Note[] = [
  { t: 1, lane: 0, type: 'tap', kind: 'inst' },
  { t: 2, lane: 1, type: 'tap', kind: 'inst' },
]
export const easy: Note[] = [
  { t: 1, lane: 0, type: 'tap', kind: 'inst' },
  { t: 2, lane: 8, type: 'tap', kind: 'drum' },
  { t: 3, lane: 4, type: 'tap', kind: 'inst' },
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

export async function start(page: Page, { cinema = false, ask = false, story = false as boolean | 'fast', youtube = '<!doctype html>', larch = false, video = false, edit }: { cinema?: boolean; ask?: boolean; story?: boolean | 'fast'; youtube?: string; larch?: boolean; video?: boolean | 'real'; edit?: (song: Record<string, unknown>) => void } = {}) {
  await page.addInitScript(([cinema, ask, story]) => {
    // 「先玩教學？」提示只在專門測它的測試出現，免得擋住其他測試的按鈕。
    try { if (!ask && !localStorage.getItem('rarein.tutorial')) localStorage.setItem('rarein.tutorial', 'asked') } catch { /* 儲存空間被擋 */ }
    // 開場故事預設當作看過（第一次進來會自動播約兩分鐘），專門測故事的測試才開。
    try { if (!story && !localStorage.getItem('rarein.story')) localStorage.setItem('rarein.story', 'done') } catch { /* 儲存空間被擋 */ }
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
  }, [cinema, ask, story] as const)
  // 選歌頁封面位置是 YouTube 嵌入；e2e 一律不連外。
  await page.route(/youtube(-nocookie)?\.com/, route => route.fulfill({ contentType: 'text/html', body: youtube }))
  await noVideo(page, video, edit)
  await page.route('**/heichao/song.mp3', route => route.fulfill({ body: '' }))
  for (const [level, notes] of Object.entries({ easy, normal, hard })) {
    await page.route('**/heichao/' + level + '.json', route => route.fulfill({
      json: { song: 'heichao', level, notes },
    }))
  }
  await page.goto('/?test-chart=short' + (larch ? '&larch=1' : '') + (story === 'fast' ? '&story-fast' : ''))
  await at(page, 0)
  if (await page.evaluate(() => navigator.maxTouchPoints)) await page.locator('#start').tap()
  else await page.locator('#start').click()
  // 要測故事時，第一次進來會先播故事，選歌頁要等略過或看完才出來。
  if (story) await expect(page.locator('#story')).toBeVisible()
  else await expect(page.locator('article')).toBeVisible()
}

/**
 * 〈黑潮之刃〉現在自帶影片檔；多數測試要的是 YouTube 後備路徑，所以把索引裡的影片欄位拿掉。
 * video 為真時保留欄位，並把影片檔換成本機的小檔（不連外、不依賴瀏覽器的 H.264 解碼）。
 * 小檔 6 秒，所以也把試聽區段改成 2 到 4 秒。video 為 'real' 時保留欄位與原檔（只用在截圖，原檔是 H.264，不是每種瀏覽器都能解）。
 */
export async function noVideo(page: Page, keep: boolean | 'real' = false, edit?: (song: Record<string, unknown>) => void) {
  await page.route('**/songs/index.json', async route => {
    const list = await (await route.fetch()).json()
    for (const s of list) {
      if (!keep) { delete s.video; delete s.videoPortrait } else if (keep === true) s.preview = { from: 2, to: 4 }
      edit?.(s)
    }
    await route.fulfill({ json: list })
  })
  // 瀏覽器要跳到中途播放就得有範圍請求（Range），所以假影片要回 206。
  if (keep === true) await page.route(/\/heichao\/mvv?\.mp4$/, route => {
    const range = /bytes=(\d+)-(\d*)/.exec(route.request().headers().range ?? '')
    const headers = { 'accept-ranges': 'bytes', 'content-type': 'video/webm' }
    if (!range) return route.fulfill({ headers: { ...headers, 'content-length': String(tiny.length) }, body: tiny })
    const from = +range[1], to = range[2] ? Math.min(+range[2], tiny.length - 1) : tiny.length - 1
    return route.fulfill({ status: 206, headers: { ...headers, 'content-range': `bytes ${from}-${to}/${tiny.length}` }, body: tiny.subarray(from, to + 1) })
  })
}
const tiny = readFileSync(new URL('./tiny.webm', import.meta.url))

export async function beginIntro(page: Page) {
  await page.locator('.intro[data-ready=true]').waitFor()
  await page.keyboard.press('w')
}
