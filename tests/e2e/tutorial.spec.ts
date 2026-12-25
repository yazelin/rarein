import { stageGeometry } from '../../src/render/geometry'
import { devices, test, expect, type CDPSession, type Page } from 'playwright/test'
import { start, at, click, noVideo } from './fixtures/short'

// e2e 一律不連外：沒經過 start() 的測試也要攔下 YouTube，並把影片檔欄位拿掉走 YouTube 後備路徑。
test.beforeEach(async ({ page }) => {
  await page.route(/youtube(-nocookie)?\.com/, route => route.fulfill({ contentType: 'text/html', body: '<!doctype html>' }))
  await noVideo(page)
})

const KEYS = ['KeyW', 'KeyE', 'KeyD', 'KeyC', 'KeyX', 'KeyZ', 'KeyA', 'KeyQ', 'KeyS']
type Event = { t: number; lane: number; on: boolean }
type LessonData = { id: string; need: number; notes: { t: number; lane: number; len?: number }[]; events: Event[] }

/** 關卡資料（取自程式本身的教學譜），測試依照音符時間按放。 */
const lessons = (page: Page) => page.evaluate(async path => {
  const m = await import(path)
  return m.LESSONS.map((l: { id: string; need: number; notes: unknown[] }) => ({ id: l.id, need: l.need, notes: l.notes, events: m.demoEvents(l.notes) }))
}, '/src/core/lesson.ts') as Promise<LessonData[]>

async function toTutorial(page: Page, opts?: Parameters<typeof start>[1]) {
  await start(page, opts)
  await click(page, '新手教學')
  await expect(page.locator('#tutorial h2')).toHaveText('八個角，八個鍵')
}
/** 跳過示範，從頭開始練習這一關。 */
async function practiceNow(page: Page, tap = false) {
  await at(page, 0)
  const button = page.getByRole('button', { name: '直接練習', exact: true })
  await (tap ? button.tap() : button.click())
}

async function playKeys(page: Page, events: Event[]) {
  for (const e of events) {
    await at(page, e.t)
    await page.keyboard[e.on ? 'down' : 'up'](KEYS[e.lane])
  }
  await at(page, events.at(-1)!.t + 0.1)
}

test('鍵盤走完八關：每關先示範、玩家自己做到連續達標才過關，完成後記為走完', async ({ page }) => {
  // 軟體繪圖下每個畫面都很慢，八關要逐關按放。
  test.setTimeout(240_000)
  await toTutorial(page)
  const data = await lessons(page)
  expect(data).toHaveLength(8)
  await expect(page.locator('.tut-step')).toContainText('1／8')
  // 鍵盤顯示目前綁定的鍵。
  await expect(page.locator('.tut-body')).toContainText('W　E　D　C　X　Z　A　Q')
  for (const [i, lesson] of data.entries()) {
    await expect(page.locator('.tut-step')).toContainText(`${i + 1}／8`)
    // 示範中不收玩家輸入，也不能過關。
    await expect(page.locator('.tut-result')).toContainText('先看示範')
    await practiceNow(page)
    await expect(page.locator('.tut-result')).toContainText('輪到你')
    await expect(page.locator('.tut-dots i')).toHaveCount(lesson.need)
    await playKeys(page, lesson.events)
    await expect(page.locator('.tut-result')).toHaveText('過關！')
    await expect(page.locator('.tut-dots i.on')).toHaveCount(lesson.need)
    await at(page, 0)
    await click(page, i === 7 ? '完成教學' : '下一關')
  }
  await expect(page.locator('.tut-step')).toHaveText('教學完成')
  expect(await page.evaluate(() => localStorage.getItem('rarein.tutorial'))).toBe('done')
  await click(page, '回選歌開始遊玩')
  await expect(page.getByRole('button', { name: '操作教學', exact: true })).toBeVisible()
})

test('示範中按鍵不算；示意圖照示範亮起；放開長按太早算失誤、重看示範可回到示範', async ({ page }) => {
  await toTutorial(page)
  const [corners, , , hold] = await lessons(page)
  await at(page, 0.1)
  await page.keyboard.press('KeyW')
  await expect(page.locator('.tut-dots i.on')).toHaveCount(0)
  // 示範：到了第一個音符的時間，示意圖的對應位置亮起。
  await at(page, corners.notes[0].t + 0.05)
  await expect(page.locator('.pad .cell[data-lane="0"].lit')).toHaveCount(1, { timeout: 20000 })
  await at(page, 0)
  await click(page, '略過這一關')
  await click(page, '略過這一關')
  await click(page, '略過這一關')
  await expect(page.locator('#tutorial h2')).toHaveText('按住不放')
  await practiceNow(page)
  const first = hold.notes[0]
  await at(page, first.t)
  await page.keyboard.down(KEYS[first.lane])
  await at(page, first.t + 0.3)
  await page.keyboard.up(KEYS[first.lane])
  await expect(page.locator('.tut-result')).toContainText('失')
  await expect(page.locator('.tut-dots i.on')).toHaveCount(0)
  await at(page, 0)
  await click(page, '重看示範')
  await expect(page.locator('.tut-result')).toContainText('先看示範')
})

test('略過全部關卡也能完成；完成後可再練一次；練習頁有教學入口', async ({ page }) => {
  await toTutorial(page)
  for (let i = 0; i < 8; i++) {
    await at(page, 0)
    await click(page, '略過這一關')
  }
  await expect(page.locator('.tut-step')).toHaveText('教學完成')
  expect(await page.evaluate(() => localStorage.getItem('rarein.tutorial'))).toBe('done')
  await click(page, '再練一次')
  await expect(page.locator('#tutorial h2')).toHaveText('八個角，八個鍵')
  await click(page, '離開教學')
  await click(page, '練習與設定')
  await click(page, '操作教學')
  await expect(page.locator('#tutorial h2')).toHaveText('八個角，八個鍵')
})

test('換過鍵之後，教學顯示換後的鍵', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('rarein.settings.v1', JSON.stringify({ cinematic: false, keys: ['KeyI', 'KeyO', 'KeyL', 'Period', 'Comma', 'KeyM', 'KeyJ', 'KeyU', 'KeyK'] }))
  })
  await toTutorial(page)
  await expect(page.locator('.tut-body')).toContainText('I　O　L　Period　Comma　M　J　U')
  await at(page, 0)
  await click(page, '略過這一關')
  await expect(page.locator('.tut-body')).toContainText('按 K')
})

test('第一次進選歌頁問「先玩教學？」，只問一次，可略過也可直接開始', async ({ page }) => {
  await start(page, { ask: true })
  const ask = page.locator('.tut-ask')
  await expect(ask).toContainText('先玩教學？')
  await click(page, '先不要')
  await expect(ask).toHaveCount(0)
  await page.reload()
  await page.locator('#start').click()
  await expect(page.locator('article')).toBeVisible()
  await expect(ask).toHaveCount(0)
  // 另一個新使用者：點「開始教學」直接進教學。
  await page.evaluate(() => localStorage.removeItem('rarein.tutorial'))
  await page.reload()
  await page.locator('#start').click()
  await expect(ask).toBeVisible()
  await click(page, '開始教學')
  await expect(page.locator('#tutorial h2')).toHaveText('八個角，八個鍵')
})

test('Larch 內嵌時同樣會問', async ({ page }) => {
  await page.route('**/embed-host', route => route.fulfill({ contentType: 'text/html', body: '<iframe id="g" style="width:1000px;height:700px" src="/?test-chart=short&larch=1"></iframe>' }))
  await page.addInitScript(() => { if (location.pathname === '/') { localStorage.removeItem('rarein.tutorial'); localStorage.setItem('rarein.story', 'done'); localStorage.setItem('rarein.settings.v1', '{"cinematic":false}') } })
  await page.goto('/embed-host')
  const frame = page.frameLocator('#g')
  await frame.locator('#start').click()
  await expect(frame.locator('.tut-ask')).toContainText('先玩教學？', { timeout: 15000 })
})

/** 手機：用 CDP 送觸控，才能做長按與滑動。 */
async function touchPlay(page: Page, cdp: CDPSession, events: Event[]) {
  const box = (await page.locator('canvas[aria-label]').boundingBox())!
  const radius = stageGeometry(box.width, box.height).radius
  const point = (lane: number) => {
    const a = (lane * 45 - 90) * Math.PI / 180
    const d = lane === 8 ? 0 : radius * 0.6
    return { x: box.x + box.width / 2 + d * Math.cos(a), y: box.y + box.height / 2 + d * Math.sin(a) }
  }
  const fingers = new Map<number, { x: number; y: number; id: number }>()
  for (const e of events) {
    await at(page, e.t)
    const id = e.lane + 1
    if (e.on) {
      fingers.set(id, { ...point(e.lane), id })
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [...fingers.values()] })
    } else if (fingers.delete(id)) {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [...fingers.values()] })
    }
  }
  await at(page, events.at(-1)!.t + 0.1)
}

for (const device of ['iPhone 13 landscape', 'Pixel 7']) {
  test.describe(device, () => {
    const { defaultBrowserType, ...options } = devices[device]
    test.use(options)
    test('手機走完八關：顯示手指說明，滑動沿扇形滑過', async ({ page }) => {
      test.setTimeout(240_000)
      await start(page)
      await page.getByText('新手教學', { exact: true }).tap()
      await expect(page.locator('#tutorial h2')).toHaveText('八個角，八個鍵')
      await expect(page.locator('.tut-body')).toContainText('用手指點那一片扇形')
      await expect(page.locator('.pad')).toHaveClass(/touch/)
      const cdp = await page.context().newCDPSession(page)
      const data = await lessons(page)
      for (const [i, lesson] of data.entries()) {
        await practiceNow(page, true)
        await touchPlay(page, cdp, lesson.events)
        await expect(page.locator('.tut-result')).toHaveText('過關！')
        await at(page, 0)
        await page.getByRole('button', { name: i === 7 ? '完成教學' : '下一關', exact: true }).tap()
        if (i === 5) await expect(page.locator('#tutorial h2')).toHaveText('否定記號 ha')
      }
      await expect(page.locator('.tut-step')).toHaveText('教學完成')
    })
    test('手機教學說明在畫面內、按鈕都點得到', async ({ page }) => {
      await start(page)
      await page.getByText('新手教學', { exact: true }).tap()
      const { width, height } = page.viewportSize()!
      for (const sel of ['#tutorial', '.pad', '.actions button:first-child']) {
        const box = (await page.locator(sel).first().boundingBox())!
        expect(box.x, sel).toBeGreaterThanOrEqual(0)
        expect(box.y, sel).toBeGreaterThanOrEqual(0)
        expect(box.x + box.width, sel).toBeLessThanOrEqual(width + 1)
        expect(box.y + box.height, sel).toBeLessThanOrEqual(height + 1)
      }
      await page.getByRole('button', { name: '略過這一關', exact: true }).tap()
      await expect(page.locator('.tut-step')).toContainText('2／8')
    })
  })
}
