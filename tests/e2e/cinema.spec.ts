import { test, expect, type Page } from 'playwright/test'
import { start, at, click, beginIntro } from './fixtures/short'

/** 數合成音效建了幾個振盪器（每個完美／良好以上的打擊音會建一個水滴）。 */
const countOscillators = (page: Page) => page.addInitScript(() => {
  const w = window as unknown as { __osc: number }
  w.__osc = 0
  const make = AudioContext.prototype.createOscillator
  AudioContext.prototype.createOscillator = function () { w.__osc++; return make.call(this) }
})
const oscillators = (page: Page) => page.evaluate(() => (window as unknown as { __osc: number }).__osc)

test('開場：歌名卡出現，按任意鍵開始，這一鍵不算音符', async ({ page }) => {
  await start(page, { cinema: true })
  await click(page, '普通')
  await expect(page.locator('.intro')).toBeVisible()
  await expect(page.locator('.intro-card h2')).toHaveText('黑潮之刃')
  await expect(page.locator('.ic-name')).toHaveText('普通')
  await expect(page.locator('.ic-best')).toContainText('初次挑戰')
  await expect(page.locator('#pause')).toHaveCount(0)
  await beginIntro(page)
  await expect(page.locator('.intro')).toHaveCount(0)
  await expect(page.locator('#pause')).toBeVisible()
  await at(page, 1)
  await page.keyboard.press('w')
  await at(page, 2)
  await page.keyboard.press('e')
  await at(page, 5)
  await expect(page.locator('dialog.result')).toBeVisible()
  await expect(page.locator('.perfect b')).toHaveText('2')
})

test('開場：點一下開始', async ({ page }) => {
  await start(page, { cinema: true })
  await click(page, '困難')
  await expect(page.locator('.intro')).toBeVisible()
  await page.locator('.intro[data-ready=true]').click()
  await expect(page.locator('.intro')).toHaveCount(0)
  await expect(page.locator('#pause')).toBeVisible()
})

test('不開演出：選難度後沒有開場', async ({ page }) => {
  await start(page)
  await click(page, '普通')
  await expect(page.locator('#pause')).toBeVisible()
  await expect(page.locator('.intro')).toHaveCount(0)
})

test('結算：全完美先蓋章再出結算框，框內的章不重播', async ({ page }) => {
  await start(page, { cinema: true })
  await click(page, '普通')
  await expect(page.locator('.intro')).toBeVisible()
  await beginIntro(page)
  await expect(page.locator('#pause')).toBeVisible()
  await at(page, 1)
  await page.keyboard.press('w')
  await at(page, 2)
  await page.keyboard.press('e')
  await at(page, 5)
  await expect(page.locator('.outro-stamp')).toBeVisible()
  await expect(page.locator('.outro-stamp [data-clear="allPerfect"]')).toBeVisible()
  await expect(page.locator('dialog.result.stamped')).toBeVisible({ timeout: 6000 })
  await expect(page.locator('.outro-stamp')).toHaveCount(0)
  await expect(page.locator('.r-stamp')).toHaveAttribute('data-clear', 'allPerfect')
})

test('結算：有失誤時只有墨散，不蓋章', async ({ page }) => {
  await start(page, { cinema: true })
  await click(page, '普通')
  await expect(page.locator('.intro')).toBeVisible()
  await beginIntro(page)
  await expect(page.locator('#pause')).toBeVisible()
  await at(page, 5)
  await expect(page.locator('dialog.result')).toBeVisible()
  await expect(page.locator('.outro-stamp')).toHaveCount(0)
  await expect(page.locator('dialog.result.stamped')).toHaveCount(0)
})

test('打擊音效：按下立刻發聲；音量 0 完全不發聲；同時按只響一次', async ({ page }) => {
  await countOscillators(page)
  await start(page)
  await click(page, '困難')
  await expect(page.locator('#pause')).toBeVisible()
  await at(page, 1)
  await page.keyboard.down('w')
  await page.keyboard.down('s')
  expect(await oscillators(page)).toBe(1)
})

test('打擊音效：音量設 0 時不建任何音源', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('rarein.settings.v1', '{"cinematic":false,"hitVolume":0}'))
  await countOscillators(page)
  await start(page)
  await click(page, '普通')
  await expect(page.locator('#pause')).toBeVisible()
  await at(page, 1)
  await page.keyboard.press('w')
  await at(page, 2)
  await page.keyboard.press('e')
  expect(await oscillators(page)).toBe(0)
})

test('練習頁的打擊音效音量與演出開關存進設定', async ({ page }) => {
  await start(page)
  await page.evaluate(() => { location.hash = '#/practice' })
  const slider = page.getByLabel('打擊音效音量')
  await expect(slider).toBeVisible()
  await expect(slider).toHaveValue('35')
  await expect(page.locator('#sound output')).toHaveText('35％')
  await slider.fill('0')
  await expect(page.locator('#sound output')).toHaveText('關')
  await slider.fill('60')
  await page.getByLabel('開場與結算演出（按鍵開始演奏）').check()
  const saved = await page.evaluate(() => JSON.parse(localStorage['rarein.settings.v1']))
  expect(saved.hitVolume).toBe(0.6)
  expect(saved.cinematic).toBe(true)
})

test('開場淡出時觸控可穿過演出層', async ({ page }) => {
  await start(page, { cinema: true })
  await click(page, '普通')
  const intro = await page.waitForSelector('.intro')
  await beginIntro(page)
  await page.waitForSelector('#pause')
  expect(await intro.evaluate(el => (el as HTMLElement).style.pointerEvents)).toBe('none')
})

test('開場按 Escape 進入暫停選單', async ({ page }) => {
  await start(page, { cinema: true })
  await click(page, '普通')
  await page.waitForSelector('.intro')
  await page.waitForTimeout(350)
  await page.keyboard.press('Escape')
  await expect(page.getByText('已暫停')).toBeVisible()
  await click(page, '繼續')
  await expect(page.locator('#pause')).toBeVisible()
})

test('入場時按鍵只跳到歌名卡，等四秒時鐘仍為零且沒有判定，再按才開始', async ({ page }) => {
  await start(page, { cinema: true })
  await page.evaluate(async ([audio, judge]) => {
    const { SongClock } = await import(audio)
    const { Judge } = await import(judge)
    const playing = Object.getOwnPropertyDescriptor(SongClock.prototype, 'playing')!.get!
    Object.defineProperty(SongClock.prototype, 'playing', {
      get() {
        Object.defineProperty(window, 'songTime', { configurable: true, get: () => this.time })
        return playing.call(this)
      },
    })
    const tick = Judge.prototype.tick
    Judge.prototype.tick = function (time: number) {
      document.body.dataset.tick = String(time)
      return tick.call(this, time)
    }
  }, ['/src/audio/clock.ts', '/src/core/judge.ts'])
  await click(page, '普通')
  await page.locator('.intro').waitFor()
  await page.waitForTimeout(350)
  await page.keyboard.press('w')
  await expect(page.locator('.ic-skip')).toHaveText('按任意鍵開始')
  await at(page, 4)
  await page.waitForTimeout(4000)
  await expect(page.locator('.ic-skip')).toBeVisible()
  expect(await page.evaluate(() => Reflect.get(window, 'songTime'))).toBe(0)
  expect(await page.locator('body').getAttribute('data-tick')).toBeNull()
  await beginIntro(page)
  await page.locator('#pause').waitFor()
  await at(page, 5)
  await expect.poll(() => page.evaluate(() => Reflect.get(window, 'songTime'))).toBe(1)
  await expect(page.locator('body')).toHaveAttribute('data-tick', '1')
})

test('減少動態時，練習也等玩家開始，按退出鍵回選歌', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await start(page, { cinema: true })
  await click(page, '練習與設定')
  await page.locator('.intro[data-ready=true]').waitFor()
  await page.keyboard.press('Escape')
  await expect(page.locator('article')).toBeVisible()
  await click(page, '練習與設定')
  await beginIntro(page)
  await expect(page.locator('#practice')).toBeVisible()
})
