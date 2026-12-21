import { devices, test, expect } from 'playwright/test'
import { stageGeometry, lanePoint } from '../../src/render/geometry'
import { start, normal, at } from './fixtures/short'

for (const device of ['iPhone 13 landscape', 'Pixel 7']) {
  test.describe(device, () => {
    const { defaultBrowserType, ...options } = devices[device]
    test.use(options)
    test('觸控扇形與練習頁', async ({ page }) => {
      await start(page)
      await page.getByText('練習與設定', { exact: true }).tap()
      await expect(page.locator('#practice')).toBeVisible()
      await expect(page.locator('#bindings')).toBeHidden()
      await page.getByText('回選歌').tap()
      await page.getByText('普通', { exact: true }).tap()
      await page.locator('#pause').waitFor()
      const { width, height, x: left, y: top } = (await page.locator('canvas').boundingBox())!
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
