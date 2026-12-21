import { test, expect, devices, type Page } from 'playwright/test'
import { start, click } from './fixtures/short'

const strip = ({ defaultBrowserType, ...o }: (typeof devices)[string]) => o
const shot = (page: Page, name: string) => page.screenshot({ path: `.superpowers/sdd/plan/shots/taskM-${name}.png` })
const hash = (page: Page) => page.evaluate(() => location.hash)

test.describe('MV 用遊戲自帶的影片檔', () => {
  test('看 MV：video 不是 iframe、有返回鈕、Esc 回選歌、離開後影片移除', async ({ page }) => {
    await start(page, { video: true })
    await click(page, '看 MV')
    const video = page.locator('.mv video')
    await expect(video).toHaveCount(1)
    await expect(page.locator('iframe')).toHaveCount(0)
    expect(await video.getAttribute('src')).toMatch(/songs\/heichao\/mv\.mp4$/)
    expect(await video.evaluate((v: HTMLVideoElement) => [v.controls, v.playsInline, v.autoplay])).toEqual([true, true, true])
    await expect(page.getByRole('button', { name: '回選歌', exact: true })).toBeVisible()
    await expect(video).toHaveCSS('object-fit', 'contain')
    await expect.poll(() => video.evaluate((v: HTMLVideoElement) => !v.paused)).toBe(true)
    await page.keyboard.press('Escape')
    await expect(page.locator('article')).toBeVisible()
    expect(await hash(page)).toBe('#/')
    await expect(page.locator('.mv')).toHaveCount(0)
    await expect(page.locator('.mv video')).toHaveCount(0)
  })

  test('返回鈕按下去也回選歌，影片先暫停', async ({ page }) => {
    await start(page, { video: true })
    await click(page, '看 MV')
    await page.locator('.mv video').waitFor()
    // 離開前拿到影片物件，確認它被暫停並清掉來源。
    await page.evaluate(() => { (window as unknown as { __v: HTMLVideoElement }).__v = document.querySelector('.mv video')! })
    await click(page, '回選歌')
    await expect(page.locator('article')).toBeVisible()
    const state = await page.evaluate(() => { const v = (window as unknown as { __v: HTMLVideoElement }).__v; return [v.paused, v.getAttribute('src'), v.isConnected] })
    expect(state).toEqual([true, null, false])
  })

  test('返回鈕不會因為閒置而淡出', async ({ page }) => {
    await start(page, { video: true })
    await click(page, '看 MV')
    await page.waitForTimeout(3800)
    await expect(page.locator('.mv')).not.toHaveClass(/idle/)
    await expect(page.getByRole('button', { name: '回選歌', exact: true })).toBeVisible()
    expect(await page.getByRole('button', { name: '回選歌', exact: true }).evaluate(el => +getComputedStyle(el.parentElement!).opacity)).toBe(1)
  })

  test('只有影片檔、沒有 YouTube 代號也有「看 MV」', async ({ page }) => {
    await start(page, { video: true, edit: s => { delete s.youtube } })
    await click(page, '看 MV')
    await expect(page.locator('.mv video')).toHaveCount(1)
  })

  test('選歌頁預覽：靜音 video 從試聽起點播、到終點回到起點', async ({ page }) => {
    await start(page, { video: true })
    const video = page.locator('.jacket video')
    await expect(video).toHaveCount(1)
    await expect(page.locator('iframe')).toHaveCount(0)
    expect(await video.evaluate((v: HTMLVideoElement) => [v.muted, v.playsInline, v.autoplay, v.loop, v.preload])).toEqual([true, true, true, true, 'metadata'])
    await expect(page.locator('.jacket')).toHaveClass(/mv-live/)
    // 試聽區段 2 到 4 秒：播放位置一律落在區間內（容許終點後一個畫面的誤差），並且會繞回來。
    const seen: number[] = []
    for (let i = 0; i < 45; i++) {
      seen.push(await video.evaluate((v: HTMLVideoElement) => v.currentTime))
      await page.waitForTimeout(100)
    }
    expect(Math.min(...seen)).toBeGreaterThanOrEqual(1.9)
    expect(Math.max(...seen)).toBeLessThan(4.3)
    expect(seen.some((t, i) => i && t < seen[i - 1] - 1)).toBe(true)
    await expect(page.locator('.jacket img')).toHaveCount(1)
  })

  test('離開選歌頁（進演奏）後 video 移除，演奏中沒有任何 video 或 iframe', async ({ page }) => {
    await start(page, { video: true })
    await page.evaluate(() => { (window as unknown as { __p: HTMLVideoElement }).__p = document.querySelector('.jacket video')! })
    await click(page, '普通')
    await page.locator('#pause').waitFor()
    await expect(page.locator('video, iframe')).toHaveCount(0)
    const state = await page.evaluate(() => { const v = (window as unknown as { __p: HTMLVideoElement }).__p; return [v.paused, v.isConnected] })
    expect(state).toEqual([true, false])
    await click(page, '暫停')
    await click(page, '回選歌')
    await expect(page.locator('.jacket video')).toHaveCount(1)
    await click(page, '練習與設定')
    await expect(page.locator('video')).toHaveCount(0)
  })

  test('預覽請求只打本機', async ({ page }) => {
    const hosts = new Set<string>()
    page.on('request', r => hosts.add(new URL(r.url()).host))
    await start(page, { video: true })
    await click(page, '看 MV')
    await page.locator('.mv video').waitFor()
    expect([...hosts].filter(h => h && h !== '127.0.0.1:5178')).toEqual([])
  })
})

test.describe('直式手機', () => {
  test.use(strip(devices['Pixel 7']))
  test('看 MV 用直式影片，選歌預覽仍用橫式影片', async ({ page }) => {
    await start(page, { video: true })
    const previewSrc = await page.locator('.jacket video').getAttribute('src')
    expect(previewSrc).toMatch(/songs\/heichao\/mv\.mp4/)
    expect(previewSrc).not.toMatch(/mvv\.mp4/)
    await expect(page.locator('.jacket video')).toHaveJSProperty('muted', true)
    await page.getByText('看 MV', { exact: true }).tap()
    expect(await page.locator('.mv video').getAttribute('src')).toMatch(/songs\/heichao\/mvv\.mp4$/)
  })
  test('沒有直式檔就用橫式', async ({ page }) => {
    await start(page, { video: true, edit: s => { delete s.videoPortrait } })
    await page.getByText('看 MV', { exact: true }).tap()
    expect(await page.locator('.mv video').getAttribute('src')).toMatch(/songs\/heichao\/mv\.mp4$/)
  })
})

test.describe('橫式手機用橫式影片', () => {
  test.use(strip(devices['iPhone 13 landscape']))
  test('看 MV', async ({ page }) => {
    await start(page, { video: true })
    await page.getByText('看 MV', { exact: true }).tap()
    expect(await page.locator('.mv video').getAttribute('src')).toMatch(/songs\/heichao\/mv\.mp4$/)
  })
})

test.describe('在 Larch 內（?larch=1）沒有影片檔時不嵌 YouTube', () => {
  test('選歌預覽只剩封面、看 MV 頁沒有 iframe，改用外開按鈕', async ({ page }) => {
    await page.addInitScript(() => {
      const calls: unknown[][] = []
      ;(window as unknown as { __open: unknown[][] }).__open = calls
      window.open = ((...args: unknown[]) => { calls.push(args); return null }) as typeof window.open
    })
    await start(page, { larch: true })
    await expect(page.locator('.jacket img')).toHaveCount(1)
    await expect(page.locator('iframe')).toHaveCount(0)
    await click(page, '看 MV')
    await expect(page.locator('.mv')).toBeVisible()
    await expect(page.locator('iframe')).toHaveCount(0)
    await expect(page.locator('video')).toHaveCount(0)
    await click(page, '在 YouTube 觀看')
    const calls = await page.evaluate(() => (window as unknown as { __open: unknown[][] }).__open)
    expect(calls).toHaveLength(1)
    expect(String(calls[0][0])).toBe('https://www.youtube.com/watch?v=K3iyoi9aNKs')
    await page.keyboard.press('Escape')
    await expect(page.locator('article')).toBeVisible()
  })
  test('有影片檔時 Larch 內照樣播影片', async ({ page }) => {
    await start(page, { larch: true, video: true })
    await expect(page.locator('.jacket video')).toHaveCount(1)
    await click(page, '看 MV')
    await expect(page.locator('.mv video')).toHaveCount(1)
    await expect(page.locator('iframe')).toHaveCount(0)
  })
})

for (const [name, use] of [['desktop', { viewport: { width: 1280, height: 720 } }], ['phone', strip(devices['Pixel 7'])]] as const) {
  test.describe('截圖（?larch=1，原檔）' + name, () => {
    test.use(use)
    test('選歌與 MV', async ({ page }) => {
      test.setTimeout(60000)
      await start(page, { larch: true, video: 'real' })
      await page.waitForTimeout(2500)
      await shot(page, `select-real-${name}`)
      await click(page, '看 MV')
      await page.locator('.mv video').waitFor()
      await page.waitForTimeout(2500)
      await shot(page, `mv-real-${name}`)
    })
  })
}
