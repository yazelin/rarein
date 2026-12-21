import { test, expect, type Page } from 'playwright/test'
import { start, at, click } from './fixtures/short'

/** 記下每次寫入 AudioParam.value 的值：打擊音效的輸出音量會寫在這裡。 */
const recordGains = (page: Page) => page.addInitScript(() => {
  const w = window as unknown as { __gains: number[] }
  w.__gains = []
  const d = Object.getOwnPropertyDescriptor(AudioParam.prototype, 'value')!
  Object.defineProperty(AudioParam.prototype, 'value', { ...d, set(v: number) { w.__gains.push(v); d.set!.call(this, v) } })
})
const gains = (page: Page) => page.evaluate(() => (window as unknown as { __gains: number[] }).__gains)
const saved = (page: Page) => page.evaluate(() => JSON.parse(localStorage['rarein.settings.v1']))

test('暫停選單的打擊音量：改了存檔，回到演奏立刻用新音量；0 顯示「關」', async ({ page }) => {
  await recordGains(page)
  await start(page)
  await click(page, '普通')
  await expect(page.locator('#pause')).toBeVisible()
  await click(page, '暫停')
  const slider = page.locator('dialog').getByLabel('打擊音效音量')
  const output = page.locator('dialog label.volume output')
  await expect(slider).toHaveValue('35')
  await expect(output).toHaveText('35％')
  await slider.fill('0')
  await expect(output).toHaveText('關')
  expect((await saved(page)).hitVolume).toBe(0)
  await slider.fill('20')
  await expect(output).toHaveText('20％')
  expect((await saved(page)).hitVolume).toBe(0.2)
  await click(page, '繼續')
  await expect(page.locator('dialog')).toHaveCount(0)
  await page.evaluate(() => { (window as unknown as { __gains: number[] }).__gains.length = 0 })
  await at(page, 1)
  await page.keyboard.press('w')
  // 輸出音量＝設定 0.2 × 上限 0.55。
  await expect.poll(async () => (await gains(page)).some(v => Math.abs(v - 0.2 * 0.55) < 1e-6)).toBe(true)
  // 練習與設定看到同一個值。
  await page.evaluate(() => { location.hash = '#/practice' })
  await expect(page.locator('#sound').getByLabel('打擊音效音量')).toHaveValue('20')
})

test('畫面律動：預設強，切換後存檔，重新整理後保留', async ({ page }) => {
  await start(page)
  await click(page, '練習與設定')
  const pressed = page.locator('#sound .motion button[aria-pressed=true]')
  await expect(pressed).toHaveText('強')
  await page.getByRole('button', { name: '畫面律動弱' }).click()
  await expect(pressed).toHaveText('弱')
  expect((await saved(page)).motion).toBe('weak')
  await page.getByRole('button', { name: '畫面律動關' }).click()
  expect((await saved(page)).motion).toBe('off')
  await page.reload()
  await page.locator('#start').click()
  await expect(page.locator('#practice')).toBeVisible()
  await expect(pressed).toHaveText('關')
})

test('系統要求減少動態時，畫面律動預設為弱', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await start(page)
  await click(page, '練習與設定')
  await expect(page.locator('#sound .motion button[aria-pressed=true]')).toHaveText('弱')
})

test('選歌頁標題前有墨律字形，依主題換墨色', async ({ page }) => {
  await start(page)
  const mark = page.locator('header .brand-mark')
  await expect(mark).toBeVisible()
  const scheme = await page.evaluate(() => document.documentElement.style.colorScheme)
  await expect(mark).toHaveAttribute('src', `./ui/brand-${scheme === 'light' ? 'light' : 'dark'}.webp`)
  expect(await mark.evaluate(img => (img as HTMLImageElement).naturalWidth)).toBe(128)
  // 字形跟「墨律」字差不多高。
  const box = (await mark.boundingBox())!
  const size = await page.locator('header .brand').evaluate(el => parseFloat(getComputedStyle(el).fontSize))
  expect(Math.abs(box.height - size)).toBeLessThan(size * 0.2)
})
