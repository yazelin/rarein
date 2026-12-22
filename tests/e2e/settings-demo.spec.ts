import { test, expect, type Page } from 'playwright/test'
import { start, at, click } from './fixtures/short'

type Probe = { words: string[]; miss: number; scale: number; style: string; approach: number; fade: number; hints: boolean }
const probe = (page: Page) => page.evaluate(() => (window as unknown as { __demo: Probe }).__demo)
const clear = (page: Page) => page.evaluate(() => { Object.assign((window as unknown as { __demo: Probe }).__demo, { words: [], miss: 0 }) })
const frames = (page: Page) => page.evaluate(() => new Promise<void>(r => requestAnimationFrame(() => requestAnimationFrame(() => r()))))

/** 逐格往前推歌曲時間（每格 0.1 秒，小於 0.135 秒的判定窗），示範才會照順序演奏。clock.play(0) 會以當下時間當起點。 */
let now = 0
async function advance(page: Page, seconds: number) {
  for (const end = now + seconds; now < end - 1e-6;) {
    now = Math.min(end, now + 0.1)
    await at(page, now)
    await frames(page)
  }
}

async function open(page: Page) {
  now = 0
  await start(page)
  await click(page, '練習與設定')
  await expect(page.getByRole('button', { name: '看示範', exact: true })).toBeVisible()
  await page.evaluate(async ([stagePath, soundPath]) => {
    const { Stage } = await import(stagePath)
    const { HitSound } = await import(soundPath)
    const d: Probe = { words: [], miss: 0, scale: 0, style: '', approach: 0, fade: 0, hints: false }
    ;(window as unknown as { __demo: Probe }).__demo = d
    const { label, render } = Stage.prototype
    Stage.prototype.label = function (lane: number, grade: string, ...rest: unknown[]) {
      if (!d.words.includes(grade)) d.words.push(grade)
      return label.call(this, lane, grade, ...rest)
    }
    Stage.prototype.render = function (notes: unknown[], time: number, approach: number) {
      Object.assign(d, { scale: this.noteScale, style: this.noteStyle, approach, fade: 1 - this.ring.alpha, hints: this.hintLayer.visible })
      return render.call(this, notes, time, approach)
    }
    const hit = HitSound.prototype.hit
    HitSound.prototype.hit = function (lane: number, grade: string) {
      if (grade === 'miss') d.miss++
      return hit.call(this, lane, grade)
    }
  }, ['/src/render/stage.ts', '/src/audio/hitsound.ts'])
}

test('改音符大小、樣式、速度、字母、淡化、歌詞：自動切到示範，當場套用', async ({ page }) => {
  await open(page)
  const lyric = page.locator('.demo-lyric')
  await expect(lyric).toBeHidden()
  await click(page, '音符大小特大')
  await expect(page.locator('#demo')).toHaveText('回到校準')
  await expect(lyric).toBeVisible()
  await expect.poll(async () => (await probe(page)).scale).toBe(1.5)
  await click(page, '音符樣式朱紅音符')
  await expect.poll(async () => (await probe(page)).style).toBe('red')
  await page.getByLabel('音符速度').fill('10')
  await expect.poll(async () => (await probe(page)).approach).toBe(0.5)
  const hints = page.getByRole('checkbox', { name: /角上顯示按鍵字母/ })
  await hints.check()
  await expect.poll(async () => (await probe(page)).hints).toBe(true)
  await hints.uncheck()
  await expect.poll(async () => (await probe(page)).hints).toBe(false)
  await page.getByLabel('背景淡化').fill('100')
  await expect.poll(async () => (await probe(page)).fade).toBe(1)
  await page.getByRole('checkbox', { name: '顯示歌詞' }).uncheck()
  await expect(lyric).toBeHidden()
  await page.getByRole('checkbox', { name: '顯示歌詞' }).check()
  await expect(lyric).toBeVisible()
})

test('判定字三個選項與漏打音效在示範裡分得出來', async ({ page }) => {
  test.setTimeout(120000)
  await open(page)
  await click(page, '看示範')
  await advance(page, 7.9)
  expect((await probe(page)).words.sort()).toEqual(['great', 'miss', 'perfect'])
  expect((await probe(page)).miss).toBe(0)
  await click(page, '判定字只顯示失誤')
  await page.getByRole('checkbox', { name: /漏打音效/ }).check()
  await frames(page); await clear(page)
  await advance(page, 8)
  expect((await probe(page)).words).toEqual(['miss'])
  expect((await probe(page)).miss).toBe(1)
  await click(page, '判定字關')
  await frames(page); await clear(page)
  await advance(page, 8)
  expect((await probe(page)).words).toEqual([])
})

test('示範中按鍵不列入校準；回到校準或換分頁後照舊收樣本', async ({ page }) => {
  await open(page)
  await click(page, '看示範')
  await expect(page.locator('canvas.live-ink')).toBeVisible()
  await page.keyboard.press('w')
  await expect(page.locator('#hit')).toContainText('不列入校準')
  await expect(page.locator('#judgebar')).toHaveAttribute('data-count', '0')
  await click(page, '回到校準')
  await expect(page.locator('#demo')).toHaveText('看示範')
  await expect(page.locator('canvas.live-ink')).toBeHidden()
  await expect(page.locator('.demo-lyric')).toBeHidden()
  await page.keyboard.press('w')
  await expect(page.locator('#judgebar')).toHaveAttribute('data-count', '1')
  await click(page, '看示範')
  await click(page, '② 畫面偏移')
  await expect(page.locator('#demo')).toHaveText('看示範')
  await expect(page.locator('#stage-visual')).toBeVisible()
})
