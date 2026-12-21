import { test, expect } from 'playwright/test'
import { start, at, click } from './fixtures/short'

test('九鍵回饋、交換、實戰與還原', async ({ page }) => {
  await start(page)
  await click(page, '練習與設定')
  await page.locator('#keys').waitFor()
  await page.evaluate(async path => {
    const { Stage } = await import(path)
    const flash = Stage.prototype.flash
    Stage.prototype.flash = function (lane: number, grade: string) {
      flash.call(this, lane, grade)
      document.body.dataset.flash = String(lane)
    }
  }, '/src/render/stage.ts')
  for (const [lane, key] of [...'WEDCXZAQS'].entries()) {
    await page.keyboard.press(key.toLowerCase())
    await expect(page.locator('#hit')).toContainText(key)
    await expect(page.locator('body')).toHaveAttribute('data-flash', String(lane))
  }
  await click(page, '上 W')
  await page.keyboard.press('e')
  await expect(page.locator('#keys')).toContainText('上 E')
  await expect(page.locator('#keys')).toContainText('右上 W')
  await click(page, '回選歌')
  await click(page, '普通')
  await page.locator('#pause').waitFor()
  await at(page, 1)
  await page.keyboard.press('e')
  await at(page, 2)
  await page.keyboard.press('w')
  await at(page, 5)
  await expect(page.locator('.perfect b')).toHaveText('2')
  await click(page, '再挑戰')
  await click(page, '暫停')
  await click(page, '回選歌')
  await click(page, '練習與設定')
  await click(page, '回復預設')
  await expect(page.locator('#keys')).toContainText('上 W')
  await click(page, '數字鍵盤')
  await expect(page.locator('#keys')).toContainText('上 Numpad8')
  await click(page, '鍵盤預設')
  await click(page, '上 W')
  await page.keyboard.press('Escape')
  await expect(page.locator('#prompt')).toHaveText('點選位置後按新鍵')
})

test('跟拍、拖曳與主題保存', async ({ page }) => {
  await start(page)
  await click(page, '練習與設定')
  await click(page, '跟拍練習（120 BPM）')
  for (let i = 0; i < 8; i++) {
    await at(page, i * 0.5 + 0.05)
    await page.keyboard.press('s')
  }
  await click(page, '暫停跟拍')
  await click(page, '繼續跟拍')
  await click(page, '套用建議值')
  const ranges = page.locator('input[type=range]')
  await expect(ranges.first()).toHaveValue('50')
  for (const range of await ranges.all()) {
    const box = (await range.boundingBox())!
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
    await page.mouse.down()
    await page.mouse.move(box.x + box.width * 0.8, box.y + box.height / 2, { steps: 5 })
    await page.mouse.up()
    expect(Number(await range.inputValue())).toBeGreaterThan(80)
  }
  await click(page, '切換主題')
  await expect(page.locator('html')).toHaveCSS('color-scheme', 'dark')
  await page.reload()
  await page.locator('#start').click()
  await expect(page.locator('#practice')).toBeVisible()
  await expect(page.locator('html')).toHaveCSS('color-scheme', 'dark')
})
