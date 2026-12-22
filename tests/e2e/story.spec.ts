import { devices, test, expect as baseExpect, type Page } from 'playwright/test'
import { start } from './fixtures/short'

// 開場故事：第一次進來自動播、略過或看完都回選歌頁並記成看過；選歌頁左上的「故事」可以重看。
// 測試用軟體繪圖（沒有 GPU），故事準備要十幾秒，開播頭幾秒還會整個卡住好幾秒（有 GPU 時不會），等待時間都放寬。
const expect = baseExpect.configure({ timeout: 30_000 })
test.use({ actionTimeout: 30_000 })
const READY = 90_000
const seen = (page: Page) => page.evaluate(() => localStorage.getItem('rarein.story'))
/** 等故事準備好、真的開始播（準備畫面淡掉）。 */
const playing = (page: Page) => expect(page.locator('#story .st-gate')).toHaveCount(0, { timeout: READY })

test.describe('桌機', () => {
  test.setTimeout(180_000)

  test('第一次進來自動播故事，略過後到選歌頁、記成看過；再進來不自動播', async ({ page }) => {
    await start(page, { story: true })
    expect(page.url()).toContain('#/story')
    await expect(page.locator('article')).toHaveCount(0)
    await playing(page)
    await page.getByRole('button', { name: '略過故事' }).click()
    await expect(page.locator('article')).toBeVisible()
    await expect(page.locator('#story')).toHaveCount(0)
    expect(new URL(page.url()).hash).toBe('#/')
    expect(await seen(page)).toBe('done')
    // 故事退場後才問要不要玩教學（這一頁 start() 預設已問過，所以不出現）
    await page.reload()
    await page.locator('#start').click()
    await expect(page.locator('article')).toBeVisible()
    await expect(page.locator('#story')).toHaveCount(0)
    expect(new URL(page.url()).hash).not.toBe('#/story')
  })

  test('準備中也能按 Esc 略過', async ({ page }) => {
    await start(page, { story: true })
    await page.keyboard.press('Escape')
    await expect(page.locator('article')).toBeVisible()
    await expect(page.locator('#story')).toHaveCount(0, { timeout: 5000 })
    expect(await seen(page)).toBe('done')
  })

  test('故事看完才問要不要玩教學，兩個不疊在一起', async ({ page }) => {
    await start(page, { story: true, ask: true })
    await playing(page)
    await expect(page.locator('.tut-ask')).toHaveCount(0)
    await page.getByRole('button', { name: '略過故事' }).click()
    await expect(page.locator('.tut-ask')).toBeVisible()
    await expect(page.locator('#story')).toHaveCount(0)
  })

  test('選歌頁左上的「故事」可以重看', async ({ page }) => {
    await start(page)
    const again = page.getByRole('button', { name: '重看開場故事' })
    await expect(again).toBeVisible()
    const box = (await again.boundingBox())!
    expect(box.x).toBeLessThan(page.viewportSize()!.width / 2)
    expect(box.y).toBeLessThan(120)
    await again.click()
    await expect(page.locator('#story')).toBeVisible()
    await playing(page)
    await page.keyboard.press('Escape')
    await expect(page.locator('article')).toBeVisible()
  })

  test('結尾按右下角的鍵（C）寫下墨律，停一下後自動到選歌頁（?story-fast 跳到結尾）', async ({ page }) => {
    await start(page, { story: 'fast' })
    await playing(page)
    const hint = page.locator('#story .st-hint')
    await expect(hint).toHaveText('按右下角（C 鍵），寫下墨律', { timeout: 20_000 })
    await expect(hint).toHaveClass(/\bon\b/)
    await page.keyboard.press('KeyC')
    // 寫下後提示淡掉（文字留著跟著淡出）
    await expect(hint).not.toHaveClass(/\bon\b/)
    // 字形完成後停約兩秒，接著淡入選歌頁
    await expect(page.locator('article')).toBeVisible({ timeout: 40_000 })
    await expect(page.locator('#story')).toHaveCount(0, { timeout: 5000 })
    expect(await seen(page)).toBe('done')
  })

  test('Larch 內嵌：「故事」在工具列裡、看過的旗標會跟著存檔', async ({ page }) => {
    await start(page, { larch: true })
    await expect(page.getByRole('button', { name: '重看開場故事' })).toBeVisible()
    await page.getByRole('button', { name: '重看開場故事' }).click()
    await expect(page.locator('#story')).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page.locator('article')).toBeVisible()
  })
})

for (const device of ['Pixel 7', 'iPhone 13 landscape']) {
  test.describe(device, () => {
    test.setTimeout(180_000)
    const { defaultBrowserType, ...options } = devices[device]
    test.use(options)
    test('第一次自動播、點略過到選歌頁，左上「故事」點得到', async ({ page }) => {
      await start(page, { story: true })
      await playing(page)
      await page.getByRole('button', { name: '略過故事' }).tap()
      await expect(page.locator('article')).toBeVisible()
      expect(await seen(page)).toBe('done')
      const again = page.getByRole('button', { name: '重看開場故事' })
      await expect(again).toBeVisible()
      await expect(again).toBeInViewport()
      await again.tap()
      await expect(page.locator('#story')).toBeVisible()
    })
    test('結尾點右下角寫下墨律', async ({ page }) => {
      await start(page, { story: 'fast' })
      await playing(page)
      const hint = page.locator('#story .st-hint')
      await expect(hint).toHaveText('點右下角，寫下墨律', { timeout: 20_000 })
      type Dbg = { corner: (k: number) => [number, number]; d2s: (x: number, y: number) => [number, number] }
      const p = await page.evaluate(() => { const d = (window as unknown as { __dbg: Dbg }).__dbg; return d.d2s(...d.corner(3)) })
      await page.touchscreen.tap(p[0], p[1])
      await expect(page.locator('article')).toBeVisible({ timeout: 40_000 })
    })
  })
}
