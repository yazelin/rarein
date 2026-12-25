import type { Chart } from '../core/chart'
import { mediaUrl } from '../media'
import type { Backdrop } from '../render/backdrop'
import { getBest, warn } from '../records'
import { read, type ListedSong } from '../songs'
import { createPreview } from '../ui/preview'
import { hasMvPreview, mountMvPreview } from '../ui/mvPreview'
import { coverInk } from '../ui/cover'
import { creditHtml, longTitle, openExternal } from '../ui/credits'
import { sealHtml, stampHtml } from '../ui/seal'
import { clock, percent, RANKS } from '../ui/stats'
import { markTutorialAsked, tutorialAsked, tutorialDone } from '../ui/tutorialState'

export function button(label: string, action: () => void, kind?: 'seal' | 'quiet') {
  const el = document.createElement('button')
  el.textContent = label
  el.onclick = action
  if (kind) el.className = kind
  return el
}

export function back() {
  return button('回選歌', () => location.hash = '#/', 'quiet')
}

const levels: { id: Chart['level']; name: string; hint: string }[] = [
  { id: 'easy', name: '簡單', hint: '五個鍵，一拍最多一點' },
  { id: 'normal', name: '普通', hint: '跟著歌詞，一字一點' },
  { id: 'hard', name: '困難', hint: '鼓點、長按與滑動' },
]
const markOf = (id: string) => RANKS.find(r => r.id === id)?.name ?? ''
const clearName = { allPerfect: '全完美', fullCombo: '全連' }
const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!))

async function noteCount(song: ListedSong, level: Chart['level']) {
  try {
    const chart = await (await read(song.dir + '/' + song.charts[level].file)).json() as Chart
    return chart.notes.length
  } catch { return null }
}

const sectionName: Record<string, string> = { verse: '主歌', chorus: '副歌', bridge: '橋段', other: '' }
/** 歌曲結構條：段落色塊加能量曲線，讓人先看出高潮在哪。沒有 energy.json 時只畫段落。 */
async function structure(song: ListedSong, box: Element, signal: AbortSignal) {
  let curve = ''
  try {
    const e = await (await read(song.dir + '/energy.json')).json() as { full: number[]; fps: number }
    const n = 120
    const pts = Array.from({ length: n }, (_, i) => {
      const from = Math.floor(i / n * e.full.length), to = Math.max(from + 1, Math.floor((i + 1) / n * e.full.length))
      const v = e.full.slice(from, to).reduce((a, b) => a + b, 0) / (to - from)
      return `${(i / (n - 1) * 100).toFixed(1)},${(30 - v * 26).toFixed(1)}`
    })
    curve = `<svg viewBox="0 0 100 32" preserveAspectRatio="none"><polyline points="${pts.join(' ')}" fill="none" vector-effect="non-scaling-stroke"/></svg>`
  } catch { /* 沒有能量資料 */ }
  if (signal.aborted) return
  const blocks = song.sections.map(s => `<i class="${s.kind}" style="left:${s.from / song.duration * 100}%;width:${(s.to - s.from) / song.duration * 100}%"><b>${sectionName[s.kind] ?? ''}</b></i>`).join('')
  box.innerHTML = `${curve}<div class="blocks">${blocks}</div>`
  // 段落太窄放不下名稱（手機橫放、短段落）就不顯示，免得字被切一半。
  const fitLabels = () => box.querySelectorAll<HTMLElement>('.blocks b').forEach(b => {
    b.style.visibility = ''
    if (b.scrollWidth > b.clientWidth + 1) b.style.visibility = 'hidden'
  })
  const ro = new ResizeObserver(fitLabels)
  ro.observe(box)
  signal.addEventListener('abort', () => ro.disconnect(), { once: true })
}

/** 一首歌的詳細區：封面、資料、各難度（等級數字、最佳成績、音符數）。 */
function detail(song: ListedSong, signal: AbortSignal) {
  const el = document.createElement('article')
  el.className = 'song'
  el.innerHTML = `
    <div class="visual"><figure class="jacket">${coverInk(song.title)}<img src="${mediaUrl(song.dir, song.cover)}" alt="${esc(song.title)} 封面" width="1280" height="720" decoding="async"><i class="jacket-seal">墨</i></figure>
      <div class="structure" aria-label="歌曲結構"></div>
      <div class="honor" aria-label="這首歌的紀錄"></div></div>
    <div class="info">
      <p class="kicker">${esc(song.artist)}</p>
      <h2${longTitle(song.title)}>${esc(song.title)}</h2>
      <p class="credit"><span>${creditHtml(song)}</span></p>
      <dl class="meta">
        <div><dt>節奏</dt><dd>${Math.round(song.bpm)}<small>BPM</small></dd></div>
        <div><dt>曲長</dt><dd>${clock(song.duration)}</dd></div>
      </dl>
      <div class="levels"></div>
      <div class="actions tools"></div>
    </div>`
  el.querySelector('img')!.onerror = () => el.classList.add('no-jacket')
  const workUrl = song.credits?.workUrl
  if (workUrl) {
    const work = button('作品頁', () => openExternal(workUrl), 'quiet')
    work.classList.add('link')
    work.dataset.link = 'work'
    el.querySelector('.credit')!.append(work)
  }
  if (hasMvPreview(song)) mountMvPreview(el.querySelector('.jacket')!, song, signal)
  void structure(song, el.querySelector('.structure')!, signal)
  const box = el.querySelector('.levels')!
  for (const { id, name, hint } of levels) {
    const best = getBest(song.id, id)
    const b = document.createElement('button')
    b.className = 'level' + (id === 'hard' ? ' seal' : '')
    b.dataset.level = id
    b.setAttribute('aria-label', name)
    b.innerHTML = `<span class="lv-num"><small>Lv</small><b>${song.levels?.[id] ?? '–'}</b></span>
      <span class="lv-name">${name}</span><span class="lv-hint">${hint}</span>
      <span class="lv-best ${best ? 'has' : ''}">${best
        ? `${sealHtml(best.rank, 'lv-seal')}<b>${percent(best.accuracy)}％</b>${best.clear ? stampHtml(best.clear, 'lv-stamp') : ''}<em>${best.plays} 次</em>`
        : '<em>尚無紀錄</em>'}</span>
      <span class="lv-notes"><i></i><em data-role="count"></em></span>`
    b.onclick = () => location.hash = '#/play/' + song.id + '/' + id
    box.append(b)
    void noteCount(song, id).then(n => {
      if (n === null || signal.aborted) return
      b.querySelector('em[data-role=count]')!.textContent = n + ' 音符'
      b.querySelector<HTMLElement>('.lv-notes i')!.style.setProperty('--w', String(Math.min(1, n / song.duration / 4)))
    })
  }
  const bests = levels.map(l => ({ l, best: getBest(song.id, l.id) })).filter(x => x.best)
  const honor = el.querySelector('.honor')!
  if (!bests.length) {
    honor.innerHTML = '<p class="honor-empty"><b>尚無紀錄</b><span>完成一次演奏，最佳評級與全連會留在這裡。</span></p>'
  } else {
    const top = bests.reduce((a, b) => (b.best!.accuracy > a.best!.accuracy ? b : a))
    const plays = bests.reduce((n, x) => n + x.best!.plays, 0)
    const clears = bests.filter(x => x.best!.clear).map(x => `${x.l.name}${clearName[x.best!.clear!]}`)
    honor.innerHTML = `<div class="honor-seal" data-rank="${top.best!.rank}">${sealHtml(top.best!.rank)}</div>
      <div class="honor-text"><small>最高評級（${top.l.name}）</small><b>${percent(top.best!.accuracy)}％</b>
      <span>${clears.length ? clears.join('、') : '尚未全連'}　累計 ${plays} 次</span></div>`
  }
  if (song.video || song.videoPortrait || song.youtube) el.querySelector('.tools')!.append(button('看 MV', () => location.hash = '#/mv/' + song.id, 'quiet'))
  return el
}

/** 選歌：左側（手機上方）是可捲動的歌曲清單，右側（手機下方）是選中歌曲的詳細區，選中即試聽副歌。 */
export function select(root: HTMLElement, songs: ListedSong[], signal: AbortSignal, backdrop?: Backdrop) {
  // 標題前的墨律字形（墨＋回音）：暗、亮主題各用對應墨色的透明圖。
  const mark = document.documentElement.style.colorScheme === 'light' ? 'light' : 'dark'
  root.innerHTML = `<header><p class="brand"><img class="brand-mark" src="./ui/brand-${mark}.webp" alt="" width="128" height="128" decoding="async">墨律<span>RaRein</span></p><div class="head-tools"></div></header>
    <div class="browser"><div class="side"><div class="sortbar" role="group" aria-label="歌曲排序"></div><ol class="list" aria-label="歌曲清單"></ol></div><div class="detail"></div></div>`
  const list = root.querySelector<HTMLOListElement>('.list')!
  const pane = root.querySelector<HTMLElement>('.detail')!
  const rows: HTMLLIElement[] = []
  let chosen = -1
  let ctrl: AbortController | undefined
  signal.addEventListener('abort', () => ctrl?.abort(), { once: true })

  function choose(i: number) {
    if (i === chosen || !songs[i]) return
    chosen = i
    rows.forEach((r, k) => r.classList.toggle('on', k === i))
    rows[i].querySelector('button')!.setAttribute('aria-current', 'true')
    if (i > 0 || list.scrollTop) rows[i].scrollIntoView({ block: 'nearest', inline: 'nearest' })
    rows.forEach((r, k) => k !== i && r.querySelector('button')!.removeAttribute('aria-current'))
    ctrl?.abort()
    ctrl = new AbortController()
    const song = songs[i]
    const view = detail(song, ctrl.signal)
    pane.replaceChildren(view)
    view.animate?.([{ opacity: 0, transform: 'translateY(10px)' }, { opacity: 1, transform: 'none' }], { duration: 360, easing: 'cubic-bezier(.2,.8,.2,1)' })
    const preview = createPreview(song, ctrl.signal)
    const listen = button(preview.on ? '試聽：開' : '試聽：關', () => {
      listen.textContent = preview.toggle() ? '試聽：開' : '試聽：關'
      listen.setAttribute('aria-pressed', String(preview.on))
    }, 'quiet')
    listen.setAttribute('aria-pressed', String(preview.on))
    view.querySelector('.tools')!.append(listen)
    if (backdrop) { backdrop.source = () => preview.time(); void backdrop.load(song.dir) }
  }

  const modes = [
    { label: '順序', full: '收錄順序' }, { label: '歌名', full: '歌名' }, { label: '等級', full: '難度等級' },
    { label: '成績', full: '最佳成績' }, { label: '未玩', full: '未玩過的優先' },
  ]
  let mode = 0
  const sort = root.querySelector<HTMLElement>('.sortbar')!
  const original = songs.slice()
  const best = (s: ListedSong) => Math.max(...levels.map(l=>getBest(s.id,l.id)?.accuracy ?? -1))
  function resort(next: number) {
    mode = next
    sort.querySelectorAll('button').forEach((b, i) => b.setAttribute('aria-pressed', String(i === mode)))
    const selected = songs[chosen]
    const pairs = songs.map((song,i)=>({song,row:rows[i]}))
    pairs.sort(({song:a},{song:b})=>{
      switch(mode){
        case 1: return a.title.localeCompare(b.title,'zh-TW')
        case 2: return a.charts.hard.level - b.charts.hard.level || a.charts.normal.level - b.charts.normal.level || (a.charts.easy?.level ?? 0) - (b.charts.easy?.level ?? 0)
        case 3: return best(b)-best(a)
        case 4: return Number(best(a)>=0)-Number(best(b)>=0)
        default: return original.indexOf(a)-original.indexOf(b)
      }
    })
    songs = pairs.map(p=>p.song)
    rows.splice(0,rows.length,...pairs.map(p=>p.row))
    list.prepend(...rows)
    chosen = songs.indexOf(selected)
    list.scrollTo(0,0)
  }
  sort.append(Object.assign(document.createElement('span'), { textContent: '排序' }),
    ...modes.map((m, i) => {
      const b = document.createElement('button')
      b.textContent = m.label
      b.setAttribute('aria-label', m.full)
      b.setAttribute('aria-pressed', String(i === 0))
      b.onclick = () => resort(i)
      return b
    }))
  warn(root)
  if (document.body.classList.contains("embedded")) {
    const tools = root.querySelector(".head-tools")!
    root.querySelector(".browser")!.before(tools)
  }
  // 左上角墨律字樣旁：重看開場故事。Larch 裡標題列是隱藏的，改放在工具列最前面。
  const story = button('故事', () => location.hash = '#/story', 'quiet')
  story.classList.add('story-again')
  story.setAttribute('aria-label', '重看開場故事')
  if (document.body.classList.contains('embedded')) root.querySelector('.head-tools')!.prepend(story)
  else root.querySelector('.brand')!.after(story)
  root.querySelector('.head-tools')!.append(button('墨帖',()=>location.hash='#/profile','quiet'),
    button('收錄曲目',()=>location.hash='#/songs','quiet'))
  songs.forEach((song, i) => {
    const row = document.createElement('li')
    const b = document.createElement('button')
    b.className = 'row'
    b.setAttribute('aria-label', song.title)
    const marks = levels.map(l => {
      const best = getBest(song.id, l.id)
      return `<i data-level="${l.id}" title="${l.name}"><b>${song.levels?.[l.id] ?? ''}</b>${best ? `<s title="${markOf(best.rank)}">${sealHtml(best.rank, 'row-seal')}</s>` : ''}</i>`
    }).join('')
    b.innerHTML = `<span class="thumb">${coverInk(song.title)}<img src="${mediaUrl(song.dir, 'thumb.webp')}" alt="" width="128" height="72" loading="lazy" decoding="async"></span>
      <span class="r-title" title="${esc(song.title)}">${esc(song.title)}</span><span class="r-artist"><span class="r-who">${esc(song.credits?.author ?? song.artist)}</span><span class="r-bpm">${Math.round(song.bpm)} BPM</span></span><span class="r-lv">${marks}</span>`
    b.querySelector("img")!.onerror = () => b.querySelector("img")!.remove()
    b.onclick = () => choose(rows.indexOf(row))
    row.append(b)
    list.append(row)
    rows.push(row)
  })
  // 之後收錄的歌會直接排在清單裡；現在先留出空位，讓清單看得出可以擴充。
  for (let i = songs.length; i < 3; i++) {
    const slot = document.createElement('li')
    slot.className = 'slot'
    slot.innerHTML = '<span><b>即將收錄</b><small>下一首歌的位置</small></span>'
    list.append(slot)
  }
  root.addEventListener('keydown', e => {
    if (e.target instanceof HTMLInputElement || (e.code !== 'ArrowDown' && e.code !== 'ArrowUp')) return
    e.preventDefault()
    choose(Math.max(0, Math.min(songs.length - 1, chosen + (e.code === 'ArrowDown' ? 1 : -1))))
  }, { signal })
  choose(0)

  const learn = button(tutorialDone() ? '操作教學' : '新手教學', () => location.hash = '#/tutorial', tutorialDone() ? 'quiet' : 'seal')
  root.querySelector('.head-tools')!.append(learn, button('練習與設定', () => location.hash = '#/practice', 'quiet'))
  signal.addEventListener('abort', () => { if (backdrop) backdrop.source = null }, { once: true })
  if (!tutorialAsked()) {
    markTutorialAsked()
    const ask = document.createElement('aside')
    ask.className = 'tut-ask'
    ask.setAttribute('aria-label', '教學提示')
    ask.innerHTML = '<p><b>先玩教學？</b><span>約三分鐘，一關教一種操作，隨時能略過。</span></p><div class="actions"></div>'
    ask.querySelector('.actions')!.append(
      button('開始教學', () => { location.hash = '#/tutorial' }, 'seal'),
      button('先不要', () => ask.remove(), 'quiet'))
    // 在 Larch 裡標題列是隱藏的，工具列被搬到清單上方，提示要跟在工具列後面，才不會頂到畫面最上方的角落。
    root.querySelector(document.body.classList.contains('embedded') ? '.head-tools' : 'header')!.after(ask)
  }
}
