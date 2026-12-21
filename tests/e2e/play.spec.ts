import { test, expect } from 'playwright/test'
import { start, at, click, normal, hard } from './fixtures/short'

for (const level of ['普通', '困難']) for (const delay of [0, 0.2]) {
  test(level + ' 延遲 ' + delay, async ({ page }) => {
    await start(page)
    await click(page, level)
    await expect(page.locator('#pause')).toBeVisible()
    const notes = level === '普通' ? normal : hard
    const keys = 'wedcxzaqs'
    for (const note of notes) {
      await at(page, note.t + delay)
      if (note.type === 'hold') {
        await page.keyboard.down(keys[note.lane])
      } else {
        await page.keyboard.press(keys[note.lane])
      }
      if (note.kind === 'drum') {
        await at(page, 1.5 + delay)
        await page.keyboard.down('w')
        await at(page, 2 + delay)
        await page.keyboard.up('w')
      }
      if (note.path) {
        for (const [i, lane] of note.path.entries()) {
          if (!i) continue
          await at(page, note.t + delay + i * note.len! / (note.path.length - 1))
          await page.keyboard.press(keys[lane])
        }
      }
    }
    await at(page, 5)
    await expect(page.locator('.miss b')).toHaveText(String(delay ? notes.length : 0))
    await expect(page.locator('.perfect b')).toHaveText(String(delay ? 0 : notes.length))
    await click(page, '回選歌')
    await expect(page.locator('article')).toBeVisible()
  })
}

test('開始、看 MV 與返回', async ({ page }) => {
  await page.route('https://www.youtube-nocookie.com/**', route => route.fulfill({ body: '' }))
  await page.goto('/')
  await expect(page.locator('#start')).toBeEnabled()
  await page.keyboard.press('w')
  await expect(page.locator('article')).toHaveCount(0)
  await page.locator('#start').click()
  await expect(page.locator('header')).toBeVisible()
  await expect(page.locator('.yz-cluster')).toBeVisible()
  await click(page, '看 MV')
  await expect(page.locator('iframe')).toHaveAttribute('src', 'https://www.youtube-nocookie.com/embed/K3iyoi9aNKs')
  await click(page, '回選歌')
  await expect(page.locator('article')).toBeVisible()
  await expect(page.locator('iframe')).toHaveCount(0)
})

test('嵌入模式與停用儲存空間，背景暫停', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(window, 'localStorage', {
    get() { throw new DOMException('blocked', 'SecurityError') },
  }))
  await page.goto('/?larch=1')
  await page.locator('#start').click()
  await expect(page.locator('article')).toBeVisible()
  await expect(page.locator('header:visible, footer:visible, .yz-cluster:visible, .yz-bubble:visible')).toHaveCount(0)
  await click(page, '普通')
  await expect(page.locator('#pause')).toBeVisible()
  for (const value of ['hidden', 'visible']) {
    await page.evaluate(state => {
      Object.defineProperty(document, 'visibilityState', { value: state, configurable: true })
      document.dispatchEvent(new Event('visibilitychange'))
    }, value)
  }
  await expect(page.locator('dialog h2')).toHaveText('已暫停')
  await click(page, '繼續')
  await click(page, '暫停')
  await click(page, '重來')
  await page.locator('#pause').waitFor()
  await page.keyboard.press('Escape')
  await click(page, '回選歌')
  await expect(page.locator('article')).toBeVisible()
})

test('按住後的重複鍵盤事件不補打第一拍', async ({ page }) => {
  await start(page)
  await click(page, '普通')
  await page.locator('#pause').waitFor()
  await page.keyboard.down('w')
  await at(page, 1)
  await page.keyboard.down('w')
  await page.keyboard.up('w')
  await at(page, 2)
  await page.keyboard.press('e')
  await at(page, 5)
  await expect(page.locator('.miss b')).toHaveText('1')
  await expect(page.locator('.perfect b')).toHaveText('1')
})
