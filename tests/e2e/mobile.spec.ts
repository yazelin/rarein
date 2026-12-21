import { devices, test, expect } from 'playwright/test'
import { stageGeometry, lanePoint } from '../../src/render/geometry'
import { start, normal, at } from './fixtures/short'

for (const device of ['iPhone 13 landscape', 'Pixel 7']) {
  test.describe(device, () => {
    const { defaultBrowserType, ...options } = devices[device]
    test.use(options)
    test('右下角扇形可擊中音符', async ({ page }) => {
      await start(page)
      await expect(page.locator('.yz-cluster')).toBeVisible()
      const { width, height } = page.viewportSize()!
      const x = width - 60, y = height - 25
      const lane = width > height ? 3 : 4
      await page.route('**/heichao/normal.json', route => route.fulfill({
        json: { song: 'heichao', level: 'normal', notes: [{ ...normal[0], lane }] },
      }))
      await page.getByText('普通', { exact: true }).tap()
      await page.locator('#pause').waitFor()
      expect.soft(await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.tagName, [x, y])).toBe('CANVAS')
      await at(page, 1)
      await page.touchscreen.tap(x, y)
      await at(page, 5)
      await expect(page.locator('.perfect b')).toHaveText('1')
    })
    test('手機可展開換鍵', async ({ page }) => {
      await start(page)
      await page.getByText('練習與設定', { exact: true }).tap()
      await expect(page.locator('#bindings')).toBeHidden()
      const toggle = page.getByText('顯示換鍵')
      await expect(toggle).toBeVisible({ timeout: 1500 })
      await toggle.tap()
      await expect(page.locator('#bindings')).toBeVisible()
    })
    test('觸控扇形與練習頁', async ({ page }) => {
      await start(page)
      await page.getByText('練習與設定', { exact: true }).tap()
      await expect(page.locator('#practice')).toBeVisible()
      await expect(page.locator('#bindings')).toBeHidden()
      await page.getByText('回選歌').tap()
      await page.getByText('普通', { exact: true }).tap()
      await page.locator('#pause').waitFor()
      const { width, height, x: left, y: top } = (await page.locator('canvas[aria-label]').boundingBox())!
      for (const note of normal) {
        const { x, y } = lanePoint(stageGeometry(width, height), note.lane, 0.58)
        expect.soft(await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.tagName, [left + x, top + y])).toBe('CANVAS')
        await at(page, note.t)
        await page.touchscreen.tap(left + x, top + y)
      }
      await at(page, 5)
      await expect(page.locator('.perfect b')).toHaveText('2')
    })
  })
}

test('觸控筆電預設顯示換鍵', async ({ page }) => {
  await start(page)
  await page.evaluate(() => Object.defineProperty(navigator, 'maxTouchPoints', { value: 5 }))
  await page.getByText('練習與設定', { exact: true }).click()
  await expect(page.locator('#bindings')).toBeVisible({ timeout: 1500 })
})
