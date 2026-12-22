import { readFileSync } from 'node:fs'
import { test, expect } from 'playwright/test'
import { start, at, click, normal, hard, noVideo, beginIntro } from './fixtures/short'

// e2e 一律不連外：沒經過 start() 的測試也要攔下 YouTube，並把影片檔欄位拿掉走 YouTube 後備路徑。
test.beforeEach(async ({ page }) => {
  await page.route(/youtube(-nocookie)?\.com/, route => route.fulfill({ contentType: 'text/html', body: '<!doctype html>' }))
  await noVideo(page)
})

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
  // 開場故事當作看過，直接到選歌頁。
  await page.addInitScript(() => localStorage.setItem('rarein.story', 'done'))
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
  // MV 頁已移除；選歌頁只剩封面位置的靜音預覽那一個 iframe。
  await expect(page.locator('.mv')).toHaveCount(0)
  await expect(page.locator('iframe')).toHaveCount(1)
  await expect(page.locator('.jacket iframe')).toHaveCount(1)
})

test('嵌入模式與停用儲存空間，背景暫停', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(window, 'localStorage', {
    get() { throw new DOMException('blocked', 'SecurityError') },
  }))
  await page.goto('/?larch=1')
  await page.locator('#start').click()
  // 儲存空間被擋時記不住看過故事，每次都會播，按略過到選歌頁。
  await click(page, '略過故事')
  await expect(page.locator('article')).toBeVisible()
  await expect(page.locator('header:visible, footer:visible, .yz-cluster:visible, .yz-bubble:visible')).toHaveCount(0)
  await click(page, '普通')
  await beginIntro(page)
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
  await beginIntro(page)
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

test('HUD 連段、達成率、判定數與結算評級來自 Judge 的真實結果', async ({ page }) => {
  await start(page)
  await click(page, '普通')
  await page.locator('#hud').waitFor({ state: 'attached' })
  await at(page, 1)
  await page.keyboard.press('w')
  await expect(page.locator('#hud [data-role=combo]')).toHaveText('1')
  await expect(page.locator('#hud [data-grade=perfect] strong')).toHaveText('1')
  await expect(page.locator('#hud [data-role=score]')).toHaveText('101.00')
  await at(page, 3)
  await expect(page.locator('#hud [data-grade=miss] strong')).toHaveText('1')
  await expect(page.locator('#hud [data-role=combo]')).toHaveText('0')
  await expect(page.locator('#hud [data-role=score]')).toHaveText('50.50')
  await at(page, 5)
  await expect(page.locator('dialog.result .r-seal')).toHaveAttribute('data-rank', 'wei')
  await expect(page.locator('dialog.result [data-acc]')).toHaveText('50.50')
  await expect(page.locator('dialog.result .perfect b')).toHaveText('1')
  await expect(page.locator('dialog.result .miss b')).toHaveText('1')
  await expect(page.locator('dialog.result .score b').first()).toHaveText('1')
})

test('選歌清單可擴充：有選中的歌、空位與教學入口，教學關可進入並顯示按鍵', async ({ page }) => {
  await start(page)
  await expect(page.locator('.list button.row[aria-current=true]')).toHaveCount(1)
  // 空位補到至少三列；曲庫已有五首時不再留空位。
  const songs = (JSON.parse(readFileSync('songs/index.json', 'utf8')) as unknown[]).length
  await expect(page.locator('.list .slot')).toHaveCount(Math.max(0, 3 - songs))
  await expect(page.locator('.list button.row')).toHaveCount(songs)
  // 曲庫只有一首時留兩個「即將收錄」空位。
  await page.route('**/songs/index.json', async route => {
    const list = await (await route.fetch()).json()
    await route.fulfill({ json: list.slice(0, 1) })
  })
  await page.reload()
  await page.locator('#start').click()
  await expect(page.locator('.list button.row')).toHaveCount(1)
  await expect(page.locator('.list .slot')).toHaveCount(2)
  await expect(page.locator('.list .slot').first()).toContainText('即將收錄')
  await expect(page.locator('button[data-level=hard] .lv-best')).toContainText('尚無紀錄')
  await click(page, '新手教學')
  await expect(page.locator('#tutorial h2')).toHaveText('八個角，八個鍵')
  await click(page, '離開教學')
  await expect(page.locator('article')).toBeVisible()
})

test('重玩 5 次後流體畫布與 WebGL context 數量不增加', async ({ page }) => {
  await page.addInitScript(() => {
    const all: HTMLCanvasElement[] = []
    ;(window as unknown as { __gl: HTMLCanvasElement[] }).__gl = all
    const original = HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, ...rest: unknown[]) {
      if (type === 'webgl2' || type === 'webgl') all.push(this)
      return (original as (...a: unknown[]) => unknown).call(this, type, ...rest) as never
    } as never
  })
  await start(page)
  const live = () => page.evaluate(() => (window as unknown as { __gl: HTMLCanvasElement[] }).__gl.filter(c => c.isConnected).length)
  await click(page, '普通')
  await expect(page.locator('#pause')).toBeVisible()
  const first = await live()
  for (let i = 0; i < 5; i++) {
    await at(page, 1)
    await page.waitForTimeout(200)
    await at(page, 5)
    await expect(page.locator('dialog.result')).toBeVisible()
    await click(page, '再挑戰')
    await at(page, 0)
    await expect(page.locator('dialog.result')).toHaveCount(0)
    await expect(page.locator('#pause')).toBeVisible()
    await page.waitForTimeout(200)
  }
  expect(await page.locator('canvas.live-ink').count()).toBeLessThanOrEqual(1)
  expect(await live()).toBeLessThanOrEqual(first)
  await at(page, 5)
  await click(page, '回選歌')
  await click(page, '普通')
  await expect(page.locator('#pause')).toBeVisible()
  expect(await live()).toBeLessThanOrEqual(first)
})

test('MV 全螢幕被拒絕不丟錯，離開時閒置計時器清掉', async ({ page }) => {
  // 開場故事當作看過，直接到選歌頁。
  await page.addInitScript(() => localStorage.setItem('rarein.story', 'done'))
  const errors: string[] = []
  page.on('pageerror', e => errors.push(e.message))
  await page.route('https://www.youtube-nocookie.com/**', route => route.fulfill({ body: '' }))
  await page.addInitScript(() => {
    const w = window as unknown as { __timers: { made: number; fired: number; cleared: number } }
    w.__timers = { made: 0, fired: 0, cleared: 0 }
    const set = window.setTimeout.bind(window)
    const clear = window.clearTimeout.bind(window)
    window.setTimeout = ((fn: TimerHandler, ms?: number, ...args: unknown[]) => {
      if (ms !== 3200) return set(fn, ms, ...args)
      w.__timers.made++
      return set(() => { w.__timers.fired++; (fn as () => void)() }, ms)
    }) as typeof window.setTimeout
    window.clearTimeout = ((id?: number) => { w.__timers.cleared++; clear(id) }) as typeof window.clearTimeout
    Element.prototype.requestFullscreen = () => Promise.reject(new Error('denied'))
  })
  await page.goto('/')
  await page.locator('#start').click()
  await click(page, '看 MV')
  await expect(page.locator('.mv')).toBeVisible()
  await click(page, '全螢幕')
  await expect(page.locator('.mv')).toBeVisible()
  await click(page, '回選歌')
  await expect(page.locator('.mv')).toHaveCount(0)
  const t = await page.evaluate(() => (window as unknown as { __timers: { made: number; fired: number; cleared: number } }).__timers)
  expect(t.made).toBeGreaterThan(0)
  expect(t.cleared).toBeGreaterThan(0)
  await page.waitForTimeout(3600)
  const after = await page.evaluate(() => (window as unknown as { __timers: { fired: number } }).__timers.fired)
  expect(after).toBe(t.fired)
  expect(errors).toEqual([])
})
