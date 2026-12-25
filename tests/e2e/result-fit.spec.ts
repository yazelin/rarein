import { test, expect } from 'playwright/test'
import { start, at, click, noVideo } from './fixtures/short'

// 結算框在手機橫放、直放與一般螢幕都要整個放得下：不用捲動，按鈕在畫面內，評級朱印用素材上色（.art）。
test.beforeEach(async ({ page }) => {
  await page.route(/youtube(-nocookie)?\.com/, route => route.fulfill({ contentType: 'text/html', body: '<!doctype html>' }))
  await noVideo(page)
})
for (const [w, h] of [[1040, 480], [900, 412], [1280, 720], [412, 915]]) test(`結算框放得下 ${w}x${h}`, async ({ page }) => {
  await page.setViewportSize({ width: w, height: h })
  await start(page)
  await click(page, '普通')
  await expect(page.locator('#pause')).toBeVisible()
  await at(page, 1)
  await page.keyboard.press('w')
  await at(page, 5)
  const dialog = page.locator('dialog.result')
  await expect(dialog).toBeVisible()
  await page.waitForTimeout(2500)
  await expect(dialog.locator('.r-timing')).toContainText('早 0')
  // 最長的情況：整體偏晚，多一句校準提醒。
  await page.evaluate(async () => {
    const { timingHtml } = await import('/src/ui/result.ts' as string)
    document.querySelector('.r-timing')!.outerHTML = timingHtml({ early: 12, late: 148, count: 320, mean: 38 })
  })
  await expect(dialog.locator('.r-timing')).toContainText('整體偏晚')
  const fit = await page.evaluate(() => {
    const d = document.querySelector('dialog.result')!
    const last = [...d.querySelectorAll('button')].pop()!.getBoundingClientRect()
    return { scroll: d.scrollHeight - d.clientHeight, bottom: last.bottom, vh: innerHeight, art: document.documentElement.classList.contains('art') }
  })
  expect(fit.scroll).toBeLessThanOrEqual(1)
  expect(fit.bottom).toBeLessThanOrEqual(fit.vh)
  expect(fit.art).toBe(true)
})
