import { test,expect } from 'playwright/test'
import songs from '../../songs/index.json' with { type: 'json' }
import { start,click,at, noVideo, beginIntro } from './fixtures/short'

// e2e 一律不連外：沒經過 start() 的測試也要攔下 YouTube，並把影片檔欄位拿掉走 YouTube 後備路徑。
test.beforeEach(async ({ page }) => {
  await page.route(/youtube(-nocookie)?\.com/, route => route.fulfill({ contentType: 'text/html', body: '<!doctype html>' }))
  await noVideo(page)
  // 開場故事當作看過：這些測試直接開首頁，不經 start()。
  await page.addInitScript(() => { try { if (!localStorage.getItem('rarein.story')) localStorage.setItem('rarein.story', 'done') } catch { /* 儲存空間被擋 */ } })
})

for (const song of songs) test('開啟歌曲 '+song.id,async({page})=>{
  await page.goto('/')
  await page.locator('#start').click()
  await click(page,song.title)
  await click(page,'普通')
  await beginIntro(page)
  await expect(page.locator('#pause')).toBeVisible()
})

for(const theme of ['dark','light'] as const){
  test('墨帖 '+theme,async({page})=>{
    const shot=async(name:string)=>{
      await page.waitForTimeout(2300)
      await page.screenshot({path:'.superpowers/sdd/plan/shots/taskP-'+name+'-'+theme+'.png'})
    }
    await page.emulateMedia({colorScheme:theme})
    await start(page)
    await shot('empty')
    await click(page,'普通')
    await page.locator('#pause').waitFor()
    await at(page,1)
    await page.keyboard.press('w')
    await at(page,2.07)
    await page.keyboard.press('e')
    await at(page,5)
    await expect(page.locator('.r-record')).toContainText('新紀錄')
    await expect(page.locator('.r-stamp')).toHaveAttribute('data-clear','fullCombo')
    await shot('result')
    await click(page,'回選歌')
    await expect(page.locator('.r-lv s')).toHaveAttribute('title','及格')
    await shot('best')
    await click(page,'墨帖')
    await expect(page.locator('.p-stats dd').first()).toHaveText('1 次')
    await shot('profile')
    await page.locator('summary').click()
    await click(page,'匯出紀錄')
    const code=await page.locator('textarea').inputValue()
    await page.evaluate(()=>localStorage.clear())
    await page.reload()
    await page.locator('#start').click()
    await expect(page.locator('.p-stats dd').first()).toHaveText('0 次')
    await page.locator('summary').click()
    await page.locator('textarea').fill(code)
    await click(page,'匯入紀錄')
    await click(page,'匯出紀錄')
    await expect(page.locator('textarea')).toHaveValue(code)
  })
  test('三十首 '+theme,async({page})=>{
    await page.emulateMedia({colorScheme:theme})
    const seen=new Set<string>()
    await page.route('**/songs/index.json',r=>r.fulfill({json:Array.from({length:30},(_,i)=>({...songs[0],video:undefined,videoPortrait:undefined,id:'x'+i,title:'試聽曲 '+i,dir:'songs/x'+i}))}))
    await page.route('**/songs/x*/**',r=>{
      const url=r.request().url()
      if(url.endsWith('song.mp3')) seen.add(url)
      return /energy.json|cover.webp/.test(url)?r.fulfill({status:404}):r.continue({url:url.replace(/songs\/x\d+/,'songs/heichao')})
    })
    await page.goto('/')
    await page.locator('#start').click()
    await expect(page.locator('.row')).toHaveCount(30)
    await expect.poll(()=>seen.size).toBe(1)
    await click(page,'試聽曲 29')
    await expect(page.locator('.no-jacket h2')).toHaveText('試聽曲 29')
    await expect.poll(()=>seen.size).toBe(2)
    expect(await page.locator('.list').evaluate(el=>el.scrollTop)).toBeGreaterThan(0)
    await page.waitForTimeout(600)
    await page.screenshot({path:'.superpowers/sdd/plan/shots/taskP-list-'+theme+'.png'})
    await page.getByRole('group',{name:'歌曲排序'}).getByRole('button',{name:'歌名'}).click()
    await expect(page.getByRole('button',{name:'歌名'})).toHaveAttribute('aria-pressed','true')
    await click(page,"試聽曲 12")
    await expect(page.locator(".song h2")).toHaveText("試聽曲 12")
  })
}

test('新版紀錄保留到墨帖確認重設', async ({page}) => {
  await page.goto('/')
  await page.evaluate(() => localStorage.setItem('rarein.records','{"version":9}'))
  await page.reload()
  await page.locator('#start').click()
  await click(page, '墨帖')
  await expect(page.locator('.save-warning')).toContainText('已另存備份')
  page.once('dialog', dialog => dialog.accept())
  await click(page, '重設紀錄')
  await expect(page.locator('.save-warning')).toHaveCount(0)
  expect(await page.evaluate(() => JSON.parse(localStorage['rarein.records']).version)).toBe(2)
})
