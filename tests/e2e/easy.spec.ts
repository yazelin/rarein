import { test, expect, type Page } from 'playwright/test'
import { start, at, click, easy } from './fixtures/short'

const saved = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem('rarein.settings.v1') ?? '{}'))

test('選歌頁有簡單、普通、困難三個難度，簡單排最前', async ({ page }) => {
  await start(page)
  const levels = page.locator('article .levels button.level')
  await expect(levels).toHaveCount(3)
  await expect(levels.nth(0)).toHaveAttribute('data-level', 'easy')
  await expect(levels.nth(1)).toHaveAttribute('data-level', 'normal')
  await expect(levels.nth(2)).toHaveAttribute('data-level', 'hard')
  await expect(levels.nth(0).locator('.lv-name')).toHaveText('簡單')
  await expect(levels.nth(0).locator('.lv-num b')).toHaveText(/^[123]$/)
  // 清單每列也列出三個難度的等級。
  await expect(page.locator('.list li').first().locator('.r-lv i')).toHaveCount(3)
})

test('簡單譜：五個鍵依序點按全完美，結算、墨帖與收錄曲目頁都認得簡單', async ({ page }) => {
  await start(page)
  await click(page, '簡單')
  await expect(page.locator('#pause')).toBeVisible()
  await expect(page.locator('#hud .hud-level')).toContainText('簡單')
  const keys = 'wedcxzaqs'
  for (const note of easy) {
    await at(page, note.t)
    await page.keyboard.press(keys[note.lane])
  }
  await at(page, 5)
  await expect(page.locator('dialog.result .perfect b')).toHaveText(String(easy.length))
  await expect(page.locator('dialog.result .miss b')).toHaveText('0')
  await expect(page.locator('dialog.result .r-song span')).toContainText('簡單')
  await click(page, '回選歌')
  await expect(page.locator('button[data-level=easy] .lv-best')).toContainText('1 次')
  await expect(page.locator('button[data-level=normal] .lv-best')).toContainText('尚無紀錄')
  await click(page, '墨帖')
  await expect(page.locator('.p-recent li').first()).toContainText('簡單')
  await click(page, '收錄曲目')
  await expect(page.locator('.credits-list > li').first().locator('.c-meta')).toContainText('簡單 Lv')
})

test('練習與設定：「顯示與聲音」八項都存進設定，重新整理後保留', async ({ page }) => {
  await start(page)
  await click(page, '練習與設定')
  const box = page.locator('#display')
  await expect(box.getByRole('heading')).toHaveText('顯示與聲音')
  // 預設值
  expect(await saved(page)).not.toHaveProperty('noteSize')
  await expect(box.getByRole('checkbox', { name: /漏打音效/ })).not.toBeChecked()
  await expect(box.locator('.choice').first().locator('button[aria-pressed=true]')).toHaveText('標準')
  await expect(box.getByLabel('音符速度')).toHaveValue('6')
  await expect(box.locator('output').first()).toHaveText('6　0.9 秒')
  await expect(box.getByLabel('背景淡化')).toHaveValue('0')
  await expect(box.getByRole('checkbox', { name: '顯示歌詞' })).toBeChecked()

  await box.getByRole('checkbox', { name: /漏打音效/ }).check()
  await page.getByRole('button', { name: '音符大小特大' }).click()
  await box.getByLabel('音符速度').fill('9')
  await expect(box.locator('output').first()).toHaveText('9　0.6 秒')
  await box.getByRole('button', { name: '音符樣式朱紅外框' }).click()
  await box.getByRole('checkbox', { name: /角上顯示按鍵字母/ }).check()
  await box.getByLabel('背景淡化').fill('40')
  await page.getByRole('button', { name: '判定字只顯示失誤' }).click()
  await box.getByRole('checkbox', { name: '顯示歌詞' }).uncheck()
  expect(await saved(page)).toMatchObject({ missSound: true, noteSize: 'xlarge', noteSpeed: 9, noteStyle: 'outline',
    keyHints: true, backgroundFade: 0.4, judgeText: 'miss', lyrics: false })

  await page.reload()
  await page.locator('#start').click()
  await expect(page.locator('#practice')).toBeVisible()
  await expect(box.getByRole('checkbox', { name: /漏打音效/ })).toBeChecked()
  await expect(page.getByRole('button', { name: '音符大小特大' })).toHaveAttribute('aria-pressed', 'true')
  await expect(box.getByLabel('音符速度')).toHaveValue('9')
  await expect(box.getByLabel('背景淡化')).toHaveValue('40')
  await expect(page.getByRole('button', { name: '判定字只顯示失誤' })).toHaveAttribute('aria-pressed', 'true')
  await expect(box.getByRole('checkbox', { name: '顯示歌詞' })).not.toBeChecked()
})

for (const style of ['ink', 'outline', 'red']) {
  test('遊戲中的音符樣式：' + style, async ({ page }) => {
    await page.addInitScript(noteStyle => localStorage.setItem('rarein.settings.v1',
      JSON.stringify({ cinematic: false, noteStyle })), style)
    await start(page)
    await click(page, '普通')
    await page.locator('#pause').waitFor()
    await at(page, 0.85)
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
    await page.screenshot({ path: 'test-results/noteStyle-' + style + '.png' })
  })
}
