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
  // 練習頁進入就開始跟拍；等「暫停」鈕出現，代表時鐘已啟動。
  await expect(page.getByRole('button', { name: '暫停', exact: true })).toBeVisible()
  for (let i = 0; i < 8; i++) {
    await at(page, i * 0.5 + 0.05)
    await page.keyboard.press('s')
  }
  await click(page, '暫停')
  await click(page, '繼續')
  await click(page, '套用建議值')
  const ranges = page.locator('input[type=range]')
  await expect(ranges.first()).toHaveValue('50')
  // 判定偏移（第一步）、畫面偏移（第二步）與音量三條滑桿都能拖。
  const drag = async (range: ReturnType<typeof page.locator>) => {
    const box = (await range.boundingBox())!
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
    await page.mouse.down()
    await page.mouse.move(box.x + box.width * 0.8, box.y + box.height / 2, { steps: 5 })
    await page.mouse.up()
    expect(Number(await range.inputValue())).toBeGreaterThan(80)
  }
  await drag(ranges.first())
  await click(page, '② 畫面偏移')
  await drag(ranges.nth(1))
  await drag(ranges.nth(2))
  await click(page, '切換主題')
  await expect(page.locator('html')).toHaveCSS('color-scheme', 'dark')
  await page.reload()
  await page.locator('#start').click()
  await expect(page.locator('#practice')).toBeVisible()
  await expect(page.locator('html')).toHaveCSS('color-scheme', 'dark')
})

const readSettings = (page: import('playwright/test').Page) =>
  page.evaluate(() => JSON.parse(localStorage['rarein.settings.v1']))

test('判定偏移校準：固定晚 60 毫秒，套用建議值後再按一輪，分布條平均回到中線 ±10 毫秒內', async ({ page }) => {
  await start(page)
  await click(page, '練習與設定')
  await expect(page.getByRole('button', { name: '暫停', exact: true })).toBeVisible()
  await expect(page.locator('#judgebar')).toBeVisible()
  await expect(page.locator('#target')).toContainText('鍵盤')
  const round = async () => {
    for (let i = 2; i < 14; i++) {
      await at(page, i * 0.5 + 0.06)
      await page.keyboard.press('s')
    }
  }
  await round()
  const bar = page.locator('#judgebar')
  await expect(bar).toHaveAttribute('data-count', '12')
  await expect(bar.locator('i')).toHaveCount(12)
  expect(Number(await bar.getAttribute('data-mean'))).toBe(60)
  await expect(page.locator('#summary')).toContainText('平均晚 60 毫秒')
  await expect(page.locator('#summary')).toContainText('建議 +60 毫秒')
  await click(page, '套用建議值')
  expect((await readSettings(page)).offset.keyboard.judge).toBe(60)
  await expect(page.locator('#judge-slider output')).toHaveText('+60 毫秒')
  await expect(page.locator('#summary')).toContainText('已套用 +60')
  await round()
  await expect(bar).toHaveAttribute('data-count', '12')
  expect(Math.abs(Number(await bar.getAttribute('data-mean')))).toBeLessThanOrEqual(10)
  await expect(page.locator('#summary')).toContainText('目前偏移已經準了')
  // 最新一下的刻度落在中線附近（45% 到 55%）。
  const left = parseFloat((await bar.locator('i.last').evaluate(el => (el as HTMLElement).style.left)))
  expect(left).toBeGreaterThan(45)
  expect(left).toBeLessThan(55)
  // 觸控是另一份偏移，沒有被動到。
  await click(page, '觸控')
  await expect(page.locator('#target')).toContainText('觸控')
  await expect(page.locator('#judge-slider output')).toHaveText('0 毫秒')
  await expect(bar).toHaveAttribute('data-count', '0')
  expect((await readSettings(page)).offset.touch.judge).toBe(0)
})

test('畫面偏移校準：左右鍵與滑桿即時改變音符的畫面時間，各自記錄在目前這一份偏移', async ({ page }) => {
  await start(page)
  await click(page, '練習與設定')
  await expect(page.getByRole('button', { name: '暫停', exact: true })).toBeVisible()
  await page.evaluate(async path => {
    const { Stage } = await import(path)
    const render = Stage.prototype.render
    Stage.prototype.render = function (notes: unknown[], songTime: number, approach: number) {
      ;(window as unknown as { __view: number }).__view = songTime
      return render.call(this, notes, songTime, approach)
    }
  }, '/src/render/stage.ts')
  await click(page, '② 畫面偏移')
  await expect(page.locator('#stage-visual')).toBeVisible()
  await expect(page.locator('#stage-judge')).toBeHidden()
  const view = () => page.evaluate(() => (window as unknown as { __view: number }).__view)
  await at(page, 3)
  await expect.poll(view, { timeout: 20000 }).toBeCloseTo(3, 3)
  for (let i = 0; i < 20; i++) await page.keyboard.press('ArrowRight')
  await expect(page.locator('#visual-slider output')).toContainText('+20 毫秒')
  await at(page, 3.001)
  await expect.poll(view, { timeout: 20000 }).toBeCloseTo(3.001 - 0.02, 3)
  await page.keyboard.press('Shift+ArrowLeft')
  await expect(page.locator('#visual-slider output')).toContainText('+10 毫秒')
  await click(page, '音符延後 1 毫秒')
  await expect(page.locator('#visual-slider output')).toContainText('+11 毫秒')
  await click(page, '歸零')
  await expect(page.locator('#visual-slider output')).toHaveText('0 毫秒')
  await page.keyboard.press('ArrowLeft')
  expect((await readSettings(page)).offset.keyboard.visual).toBe(-1)
  expect((await readSettings(page)).offset.touch.visual).toBe(0)
})

for (const [name, hash] of [['練習頁', '練習與設定'], ['教學頁', '新手教學']] as const) {
  test(`${name}進行到一半離開：鼓點音源全部停止`, async ({ page }) => {
    await page.addInitScript(() => {
      const w = window as unknown as { __live: number }
      w.__live = 0
      const start = AudioBufferSourceNode.prototype.start, stop = AudioBufferSourceNode.prototype.stop
      AudioBufferSourceNode.prototype.start = function (...a) { w.__live++; return start.apply(this, a as never) }
      AudioBufferSourceNode.prototype.stop = function (...a) { w.__live--; return stop.apply(this, a as never) }
    })
    await start(page)
    await click(page, hash)
    await expect.poll(() => page.evaluate(() => (window as unknown as { __live: number }).__live), { timeout: 15000 }).toBeGreaterThan(0)
    await page.evaluate(() => { location.hash = '#/' })
    await expect(page.locator('article')).toBeVisible()
    await expect.poll(() => page.evaluate(() => (window as unknown as { __live: number }).__live)).toBe(0)
  })
}
