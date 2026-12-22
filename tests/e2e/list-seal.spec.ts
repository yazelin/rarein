import { test, expect } from 'playwright/test'
import { start } from './fixtures/short'

for (const [name, width, height] of [['桌機', 1280, 720], ['手機直拿', 412, 915], ['手機橫拿', 1040, 480]] as const) {
  test(`清單有成績印時歌牌高度不變、曲名位置不變、印都在框內：${name}`, async ({ page }) => {
    await page.setViewportSize({ width, height })
    // 第二首三個難度都有成績，第三首只有簡單有成績，其餘沒玩過。
    await page.addInitScript(() => {
      const e = (accuracy: number, rank: string) => ({ accuracy, rank, maxCombo: 10, clear: null, plays: 1, at: 1 })
      const bests: Record<string, unknown> = { 'glitch4kb/easy': e(0.82, 'pass'), 'glitch4kb/normal': e(0.975, 'miao'), 'glitch4kb/hard': e(0.6, 'wei'), 'mana/easy': e(1.01, 'yi') }
      ;(window as unknown as { __rareinRecords: unknown }).__rareinRecords = { best: (id: string, level: string) => bests[id + '/' + level] ?? null, history: () => [] }
    })
    await start(page)
    const rows = page.locator('.list button.row')
    await expect(rows.nth(1).locator('.r-lv s')).toHaveCount(3)
    const boxes = await rows.evaluateAll(els => els.map(el => {
      const row = el.getBoundingClientRect(), title = el.querySelector('.r-title')!.getBoundingClientRect()
      return { h: Math.round(row.height), title: Math.round(title.top - row.top),
        inside: [...el.querySelectorAll('.r-title, .r-lv s')].every(x => { const r = x.getBoundingClientRect(); return r.top >= row.top && r.bottom <= row.bottom }) }
    }))
    expect(new Set(boxes.map(b => b.h)).size).toBe(1)
    expect(new Set(boxes.map(b => b.title)).size).toBe(1)
    expect(boxes.every(b => b.inside)).toBe(true)
    await page.locator('.list').screenshot({ path: `test-results/list-seal-${width}.png` })
  })
}
