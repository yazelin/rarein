import { test, expect, devices } from 'playwright/test'
import { start, click, at } from './fixtures/short'

const yt = 'https://www.youtube-nocookie.com/**'
const playingPage = '<!doctype html><body style="margin:0;height:100vh;background:linear-gradient(135deg,#235,#c43)"><script>parent.postMessage(JSON.stringify({event:"onStateChange",info:1}),"*")</script>'

test.describe('選歌頁 MV 預覽', () => {
  test('有 youtube 時封面位置放靜音自動播放的嵌入，影片開始後蓋過封面', async ({ page }) => {
    const hits: string[] = []
    await page.route(yt, route => { hits.push(route.request().url()); return route.fulfill({ contentType: 'text/html', body: playingPage }) })
    await start(page)
    const frame = page.locator('.jacket iframe')
    await expect(frame).toHaveCount(1)
    const src = (await frame.getAttribute('src'))!
    for (const part of ['youtube-nocookie.com/embed/K3iyoi9aNKs', 'mute=1', 'autoplay=1', 'playsinline=1', 'controls=0', 'rel=0', 'loop=1', 'start=42']) expect(src).toContain(part)
    await expect(page.locator('.jacket')).toHaveClass(/mv-live/)
    await expect(page.locator('.jacket img')).toHaveCount(1)
    await expect(frame).toHaveCSS('pointer-events', 'none')
    await page.screenshot({ path: '.superpowers/sdd/plan/shots/taskL-select-mv.png' })
  })
  test('影片尚未播放前不蓋住封面', async ({ page }) => {
    await page.route(yt, route => route.fulfill({ contentType: 'text/html', body: '<!doctype html>' }))
    await start(page)
    await expect(page.locator('.jacket iframe')).toHaveCount(1)
    await expect(page.locator('.jacket')).not.toHaveClass(/mv-live/)
    await expect(page.locator('.jacket .jacket-mv')).toHaveCSS('opacity', '0')
  })
  test('沒有 youtube 時只有圖', async ({ page }) => {
    await page.route('**/songs/index.json', async route => {
      const res = await route.fetch()
      const list = await res.json()
      for (const s of list) delete s.youtube
      await route.fulfill({ json: list })
    })
    await start(page)
    await expect(page.locator('.jacket img')).toHaveCount(1)
    await expect(page.locator('iframe')).toHaveCount(0)
    await expect(page.getByRole('button', { name: '看 MV', exact: true })).toHaveCount(0)
  })
  test('離開選歌頁後 iframe 不存在，回來又出現', async ({ page }) => {
    await page.route(yt, route => route.fulfill({ contentType: 'text/html', body: playingPage }))
    await start(page)
    await expect(page.locator('iframe')).toHaveCount(1)
    await click(page, '普通')
    await page.locator('#pause').waitFor()
    await expect(page.locator('iframe')).toHaveCount(0)
    await click(page, '暫停')
    await click(page, '回選歌')
    await expect(page.locator('.jacket iframe')).toHaveCount(1)
    await click(page, '練習與設定')
    await expect(page.locator('iframe')).toHaveCount(0)
  })
  for (const theme of ['dark', 'light'] as const) {
    test('截圖 ' + theme, async ({ page }) => {
      await page.emulateMedia({ colorScheme: theme })
      await page.route(yt, route => route.fulfill({ contentType: 'text/html', body: playingPage }))
      await start(page)
      await page.waitForTimeout(800)
      await page.screenshot({ path: `.superpowers/sdd/plan/shots/taskL-select-${theme}.png` })
    })
  }
})

test.describe('手機直式', () => {
  test.use({ ...(({ defaultBrowserType, ...o }) => o)(devices['Pixel 7']) })
  test('選歌頁 MV 預覽', async ({ page }) => {
    await page.route(yt, route => route.fulfill({ contentType: 'text/html', body: playingPage }))
    await start(page)
    await expect(page.locator('.jacket iframe')).toHaveCount(1)
    const box = (await page.locator('.jacket').boundingBox())!
    expect(box.width).toBeGreaterThan(100)
    await page.screenshot({ path: '.superpowers/sdd/plan/shots/taskL-select-mobile.png' })
  })
})

type Fake = { calls: unknown[]; handlers: Record<string, ((e?: unknown) => void)[]> }
async function inject(page: import('playwright/test').Page, initial: unknown) {
  await page.addInitScript(initial0 => {
    const w = window as unknown as { Larch: unknown; __larch: Fake }
    let progress: unknown = initial0
    const fake: Fake = { calls: [], handlers: {} }
    w.__larch = fake
    w.Larch = {
      ready: Promise.resolve({ embedded: true }),
      getProgress: async () => progress,
      setProgress: async (v: unknown) => { progress = JSON.parse(JSON.stringify(v)); fake.calls.push(progress) },
      on: (n: string, f: (e?: unknown) => void) => { (fake.handlers[n] ??= []).push(f) },
    }
  }, initial)
}

test.describe('Larch 紀錄同步', () => {
  test('結算後 setProgress 收到成績；清空 localStorage 重載後紀錄從進度回來', async ({ page, browser }) => {
    await page.route(yt, route => route.fulfill({ body: '' }))
    await inject(page, null)
    await start(page)
    await click(page, '普通')
    await page.locator('#pause').waitFor()
    await at(page, 1)
    await page.keyboard.press('w')
    await at(page, 2.07)
    await page.keyboard.press('e')
    await at(page, 5)
    await expect(page.locator('.r-record')).toBeVisible()
    const last = await page.evaluate(() => (window as unknown as { __larch: Fake }).__larch.calls.at(-1) as { records: { bests: { songId: string; level: string; accuracy: number }[] } })
    expect(last.records.bests).toHaveLength(1)
    expect(last.records.bests[0]).toMatchObject({ songId: 'heichao', level: 'normal' })
    expect(last.records.bests[0].accuracy).toBeGreaterThan(0.9)
    // 換 build：新的假 Larch 帶著舊進度，本機空白
    const progress = last
    const freshContext = await browser.newContext()
    const fresh = await freshContext.newPage()
    await inject(fresh, progress)
    await fresh.route(yt, route => route.fulfill({ body: '' }))
    await start(fresh)
    await expect(fresh.locator('.lv-best.has').first()).toBeVisible()
    await click(fresh, '墨帖')
    await expect(fresh.locator('.p-stats dd').first()).toHaveText('1 次')
    await freshContext.close()
  })
  test('pause 事件在演奏中開暫停選單，不在演奏中不做事；volume 事件不出錯', async ({ page }) => {
    await page.route(yt, route => route.fulfill({ body: '' }))
    await inject(page, null)
    await start(page)
    const emit = (name: string, e?: unknown) => page.evaluate(([n, ev]) => (window as unknown as { __larch: Fake }).__larch.handlers[n as string]?.forEach(f => f(ev)), [name, e] as const)
    await emit('pause')
    await expect(page.locator('dialog')).toHaveCount(0)
    await click(page, '普通')
    await page.locator('#pause').waitFor()
    await emit('volume', { sound: 0.3 })
    await emit('pause')
    await expect(page.getByRole('heading', { name: '已暫停' })).toBeVisible()
    await click(page, '繼續')
    await page.locator('#pause').waitFor()
  })
})
