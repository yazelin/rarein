import { test, expect, devices, type Page } from 'playwright/test'
import { start, click, at } from './fixtures/short'

/** Larch 播放器在左上放「離開全螢幕」、右上放「關閉」，各約 40x40（距邊 14）；遊戲介面讓開 64x64。 */
const CORNER = 64

/** 左上與右上 64x64 內，取樣點上最上層的可點元素（按鈕、連結、輸入欄）。 */
async function cornerControls(page: Page) {
  return page.evaluate(corner => {
    const found = new Set<string>()
    const w = innerWidth
    for (let y = 2; y < corner; y += 6) {
      for (let x = 2; x < corner; x += 6) {
        for (const px of [x, w - x]) {
          const el = document.elementFromPoint(px, y)?.closest('button, a, input, select, textarea, label, summary, [role=button]')
          if (el) found.add(`${el.tagName.toLowerCase()}${el.id ? '#' + el.id : ''}.${String(el.className).split(' ')[0]} ${(el.textContent ?? '').trim().slice(0, 12)}@${px < w / 2 ? 'L' : 'R'}`)
        }
      }
    }
    return [...found]
  }, CORNER)
}

/** 有文字的元素外框不要壓到角落（連 HUD 這種點不到的資訊也要讓開）。 */
async function cornerOverlaps(page: Page) {
  return page.evaluate(corner => {
    const w = innerWidth
    const hits: string[] = []
    const boxes = [{ x: 0, r: corner, n: 'L' }, { x: w - corner, r: w, n: 'R' }]
    for (const el of document.querySelectorAll<HTMLElement>('body *')) {
      if (el.closest('svg, .yz-cluster, .yz-bubble, canvas, [aria-hidden=true]')) continue
      const style = getComputedStyle(el)
      if (style.visibility === 'hidden' || style.display === 'none' || +style.opacity === 0) continue
      // 只量文字真正占的範圍（區塊元素的外框會一路拉到邊，不算）。
      const rects = [...el.childNodes].filter(n => n.nodeType === 3 && n.textContent!.trim()).flatMap(n => {
        const range = document.createRange()
        range.selectNodeContents(n)
        return [...range.getClientRects()]
      })
      for (const rect of rects) {
        if (!rect.width || !rect.height) continue
        for (const b of boxes) {
          if (rect.left < b.r && rect.right > b.x && rect.top < corner && rect.bottom > 0) hits.push(`${el.tagName.toLowerCase()}.${String(el.className).split(' ')[0]} ${el.textContent!.trim().slice(0, 10)}@${b.n}`)
        }
      }
    }
    return hits
  }, CORNER)
}

const go = (page: Page, hash: string) => page.evaluate(h => { location.hash = h }, hash)
const shot = (page: Page, name: string) => page.screenshot({ path: `.superpowers/sdd/plan/shots/taskM-${name}.png` })
const strip = ({ defaultBrowserType, ...o }: (typeof devices)[string]) => o

const sizes = {
  desktop: { viewport: { width: 1280, height: 720 } },
  phonePortrait: strip(devices['Pixel 7']),
  phoneLandscape: strip(devices['iPhone 13 landscape']),
}

for (const [name, use] of Object.entries(sizes)) {
  test.describe('Larch 角落避讓 ' + name, () => {
    test.use(use)

    test('選歌、先玩教學、墨帖、練習、教學', async ({ page }) => {
      await start(page, { larch: true, ask: true })
      await expect(page.locator('body')).toHaveClass(/embedded/)
      await expect(page.locator('.tut-ask')).toBeVisible()
      await page.waitForTimeout(700) // 提示條滑入的動畫結束
      await shot(page, `select-ask-${name}`)
      expect(await cornerControls(page), '選歌（有先玩教學提示）').toEqual([])
      expect(await cornerOverlaps(page), '選歌文字（有提示）').toEqual([])
      await page.evaluate(() => localStorage.setItem('rarein.tutorial', 'asked'))
      await go(page, '#/profile')
      await page.waitForTimeout(400)
      await shot(page, `profile-${name}`)
      expect(await cornerControls(page), '墨帖').toEqual([])
      expect(await cornerOverlaps(page), '墨帖文字').toEqual([])
      await go(page, '#/')
      await page.locator('article').waitFor()
      await page.waitForTimeout(300)
      await shot(page, `select-${name}`)
      expect(await cornerControls(page), '選歌').toEqual([])
      expect(await cornerOverlaps(page), '選歌文字').toEqual([])
      await go(page, '#/practice')
      await page.locator('#practice').waitFor()
      await shot(page, `practice-${name}`)
      expect(await cornerControls(page), '練習').toEqual([])
      expect(await cornerOverlaps(page), '練習文字').toEqual([])
      await go(page, '#/tutorial')
      await page.locator('#tutorial').waitFor()
      await shot(page, `tutorial-${name}`)
      expect(await cornerControls(page), '教學').toEqual([])
      expect(await cornerOverlaps(page), '教學文字').toEqual([])
    })

    test('演奏與結算', async ({ page }) => {
      await start(page, { larch: true })
      await click(page, '普通')
      await page.locator('#pause').waitFor()
      await page.waitForTimeout(900)
      await shot(page, `play-${name}`)
      expect(await cornerControls(page), '演奏').toEqual([])
      expect(await cornerOverlaps(page), '演奏 HUD').toEqual([])
      await at(page, 5)
      await page.locator('dialog[open]').waitFor()
      await page.waitForTimeout(300)
      await shot(page, `result-${name}`)
      expect(await cornerControls(page), '結算').toEqual([])
      expect(await cornerOverlaps(page), '結算文字').toEqual([])
    })

    test('MV 頁：影片檔', async ({ page }) => {
      await start(page, { larch: true, video: true })
      await go(page, '#/mv/heichao')
      await page.locator('.mv video').waitFor()
      await page.waitForTimeout(900) // 換頁的紙色淡出結束
      await shot(page, `mv-${name}`)
      expect(await cornerControls(page), 'MV 影片').toEqual([])
      expect(await cornerOverlaps(page), 'MV 影片文字').toEqual([])
    })

    test('MV 頁：沒有影片檔、在 Larch 內', async ({ page }) => {
      await start(page, { larch: true })
      await go(page, '#/mv/heichao')
      await page.locator('.mv').waitFor()
      await page.waitForTimeout(900)
      await shot(page, `mv-youtube-${name}`)
      expect(await cornerControls(page), 'MV 外開').toEqual([])
      expect(await cornerOverlaps(page), 'MV 外開文字').toEqual([])
    })
  })
}
