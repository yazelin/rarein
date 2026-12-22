import { test, expect, devices, type Page } from 'playwright/test'
import { readFileSync } from 'node:fs'
import { start, at, click } from './fixtures/short'

const strip = ({ defaultBrowserType, ...o }: (typeof devices)[string]) => o
const shot = (page: Page, name: string) => page.screenshot({ path: `.superpowers/sdd/plan/shots/taskS-${name}.png` })
const index = JSON.parse(readFileSync('songs/index.json', 'utf8')) as {
  id: string; title: string; language?: string; lyricsVerified?: boolean
  credits?: { author: string; work?: string; workUrl?: string; videoUrl?: string }
}[]

/** 攔下 window.open：記錄呼叫參數，不真的開新分頁、不連外。 */
async function trapOpen(page: Page) {
  await page.addInitScript(() => {
    const w = window as unknown as { __opened: unknown[][] }
    w.__opened = []
    window.open = (...args: unknown[]) => { w.__opened.push(args); return null }
  })
}
const opened = (page: Page) => page.evaluate(() => (window as unknown as { __opened: unknown[][] }).__opened)

test.describe('作者署名與收錄曲目頁', () => {
  test('收錄曲目頁列出全部歌曲，連結按鈕只在有網址時出現，按下開新分頁', async ({ page }) => {
    await trapOpen(page)
    await start(page)
    await click(page, '收錄曲目')
    await expect(page).toHaveURL(/#\/songs$/)
    const rows = page.locator('.credits-list li')
    await expect(rows).toHaveCount(index.length)
    expect(index.length).toBeGreaterThanOrEqual(5)
    await expect(page.locator('.songs-page .p-sub')).toContainText('感謝')
    for (const song of index) {
      const row = page.locator(`.credits-list li[data-song="${song.id}"]`)
      await expect(row.locator('strong')).toHaveText(song.title)
      if (song.credits) await expect(row.locator('.c-credit')).toContainText(`作者 ${song.credits.author}`)
      if (song.credits?.work) await expect(row.locator('.c-credit')).toContainText(`作品《${song.credits.work}》`)
      await expect(row.locator('.c-meta')).toContainText(/普通 Lv \d+/)
      await expect(row.locator('.c-meta')).toContainText(/困難 Lv \d+/)
      await expect(row.getByRole('button', { name: '作品頁' })).toHaveCount(song.credits?.workUrl ? 1 : 0)
      await expect(row.getByRole('button', { name: '影片' })).toHaveCount(song.credits?.videoUrl ? 1 : 0)
    }
    const withWork = index.find(s => s.credits?.workUrl)!
    await page.locator(`.credits-list li[data-song="${withWork.id}"]`).getByRole('button', { name: '作品頁' }).click()
    const withVideo = index.find(s => s.credits?.videoUrl)!
    await page.locator(`.credits-list li[data-song="${withVideo.id}"]`).getByRole('button', { name: '影片' }).click()
    expect(await opened(page)).toEqual([
      [withWork.credits!.workUrl, '_blank', 'noopener'],
      [withVideo.credits!.videoUrl, '_blank', 'noopener'],
    ])
    await click(page, '回選歌')
    await expect(page.locator('article.song')).toBeVisible()
  })

  test('墨帖也能進收錄曲目頁', async ({ page }) => {
    await start(page)
    await click(page, '墨帖')
    await click(page, '收錄曲目')
    await expect(page.locator('.credits-list li')).toHaveCount(index.length)
  })

  test('選歌頁曲名下寫作者與作品，有作品網址才有「作品頁」', async ({ page }) => {
    await trapOpen(page)
    await start(page)
    await expect(page.locator('article.song .credit')).toContainText('作者 林亞澤・作品《黑潮之刃》')
    await expect(page.locator('article.song .credit').getByRole('button', { name: '作品頁' })).toHaveCount(1)
    const mana = index.find(s => s.id === 'mana')!
    await page.getByRole('button', { name: mana.title, exact: true }).click()
    await expect(page.locator('article.song .credit')).toContainText(`作者 Yapi・作品《Mana 的搬家日》`)
    await page.locator('article.song .credit').getByRole('button', { name: '作品頁' }).click()
    expect(await opened(page)).toEqual([[mana.credits!.workUrl, '_blank', 'noopener']])
  })

  test('結算畫面列出作者', async ({ page }) => {
    await start(page)
    await click(page, '普通')
    await expect(page.locator('#pause')).toBeVisible()
    await at(page, 6)
    await expect(page.locator('.r-credit')).toContainText('作者 林亞澤・作品《黑潮之刃》')
  })

  for (const theme of ['dark', 'light'] as const) {
    test(`截圖：收錄曲目頁（${theme === 'dark' ? '暗' : '亮'}）`, async ({ page }) => {
      await page.addInitScript(t => localStorage.setItem('rarein.settings.v1', JSON.stringify({ cinematic: false, theme: t })), theme)
      await start(page)
      await click(page, '收錄曲目')
      await page.locator('.credits-list img').first().waitFor()
      await page.waitForTimeout(600)
      await shot(page, `songs-${theme}`)
    })
  }
})

test.describe('截圖：選歌頁', () => {
  test.use({ viewport: { width: 1440, height: 900 } })
  for (const theme of ['dark', 'light'] as const) {
    test(`選歌頁（${theme === 'dark' ? '暗' : '亮'}）與四首新歌`, async ({ page }) => {
      test.setTimeout(60000)
      await page.addInitScript(t => localStorage.setItem('rarein.settings.v1', JSON.stringify({ cinematic: false, theme: t })), theme)
      await start(page, { video: 'real' })
      await page.waitForTimeout(1500)
      await shot(page, `select-${theme}`)
      if (theme === 'light') return
      for (const song of index.filter(s => s.id !== 'heichao')) {
        await page.getByRole('button', { name: song.title, exact: true }).click()
        await expect(page.locator('article.song h2')).toHaveText(song.title)
        await page.waitForTimeout(2500)
        await shot(page, `select-${song.id}`)
      }
    })
  }
})

test.describe('手機直式', () => {
  test.use(strip(devices['Pixel 7']))
  test('截圖：收錄曲目頁與選歌頁', async ({ page }) => {
    await start(page)
    await page.waitForTimeout(600)
    await shot(page, 'select-mobile')
    await page.getByRole('button', { name: '收錄曲目', exact: true }).tap()
    await page.locator('.credits-list li').first().waitFor()
    await page.waitForTimeout(600)
    await shot(page, 'songs-mobile')
  })
})

test.describe('中文、法文歌的歌詞顯示', () => {
  async function play(page: Page, id: string, t: number, options: Parameters<typeof start>[1] = {}, settings?: object) {
    if (settings) await page.addInitScript(s => localStorage.setItem('rarein.settings.v1', JSON.stringify({ cinematic: false, ...s })), settings)
    await start(page, options)
    await page.evaluate(h => { location.hash = h }, `#/play/${id}/normal`)
    await expect(page.locator('#pause')).toBeVisible({ timeout: 15000 })
    await at(page, t)
    await page.waitForTimeout(300)
  }

  test('校對過的中文歌：畫面下方顯示目前這一行歌詞', async ({ page }) => {
    await play(page, 'glitch4kb', 2.5)
    await expect(page.locator('.hud-lyric')).toHaveText('我是格莉奇，請多指教')
    await expect(page.locator('.hud-lyric')).toHaveClass(/on/)
  })

  test('有逐行翻譯的法文歌：法文下方顯示中文翻譯', async ({ page }) => {
    await play(page, 'novita', 4.5)
    await expect(page.locator('.hud-lyric')).toContainText('Au matin, la lumière,')
    await expect(page.locator('.hud-lyric small')).toHaveText('清晨時分，光芒灑落，')
  })

  test('歌詞沒校對過（lyricsVerified: false）：遊戲裡不顯示歌詞', async ({ page }) => {
    // 目前收錄的歌都校對過了；把格莉奇 4KB 在索引裡改成未校對，驗證未校對的歌不出歌詞。
    await play(page, 'glitch4kb', 2.5, { edit: s => { if (s.id === 'glitch4kb') s.lyricsVerified = false } })
    await expect(page.locator('.hud-lyric')).toHaveCount(0)
    await expect(page.locator('body')).not.toContainText('我是格莉奇')
  })

  test('設定把歌詞關掉：校對過的歌也不顯示歌詞', async ({ page }) => {
    await play(page, 'glitch4kb', 2.5, {}, { lyrics: false })
    await expect(page.locator('#pause')).toBeVisible()
    await expect(page.locator('.hud-lyric')).toHaveCount(0)
    await expect(page.locator('body')).not.toContainText('我是格莉奇')
  })

  test('墨文歌照舊不出文字歌詞', async ({ page }) => {
    await start(page)
    await click(page, '普通')
    await at(page, 2)
    await expect(page.locator('.hud-lyric')).toHaveCount(0)
  })
})

test('包在別人的 iframe 裡（像 Larch）：判定為嵌入模式', async ({ page }) => {
  await page.route(/youtube(-nocookie)?\.com/, route => route.fulfill({ contentType: 'text/html', body: '<!doctype html>' }))
  await page.route('**/outer.html', route => route.fulfill({
    contentType: 'text/html', body: '<!doctype html><iframe src="/" style="width:900px;height:600px;border:0"></iframe>',
  }))
  await page.goto('/outer.html')
  const frame = page.frameLocator('iframe')
  await expect(frame.locator('#start')).toBeVisible()
  await expect(frame.locator('body')).toHaveClass(/embedded/)
  await expect(page.locator('body')).not.toHaveClass(/embedded/)
})
