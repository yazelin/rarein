import { LEVEL_NAMES, LEVELS, type Level } from '../core/chart'
import { book, getBest, ink, listHistory, warn } from '../records'
import type { ListedSong } from '../songs'
import { RANKS, clock, inkTier, percent, type RankId } from '../ui/stats'
import { sealHtml, stampHtml } from '../ui/seal'
import { back, button } from './select'

const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!))
const levelName = LEVEL_NAMES
const date = (at: number) => {
  const d = new Date(at)
  return `${d.getMonth() + 1}月${d.getDate()}日`
}

/** 墨帖：玩家的累積。墨階、品第分布、印譜成就牆、最近演奏，備份收在最下面。 */
export function profile(root: HTMLElement, songs: ListedSong[], backupOpen = false) {
  const scores = songs.flatMap(s => LEVELS.flatMap(level => {
    const b = getBest(s.id, level)
    return b ? [{ ...b, id: s.id, level, points: ink(s.levels?.[level] ?? 1, b.accuracy) }] : []
  }))
  const plays = scores.reduce((n, b) => n + b.plays, 0)
  const passed = scores.filter(b => b.accuracy >= .8)
  const points = scores.reduce((n, b) => n + b.points, 0)
  const tier = inkTier(points)
  const songPassed = songs.filter(s => passed.some(b => b.id === s.id)).length
  const stamps: { name: string; need: string; on: boolean; progress?: string }[] = [
    { name: '初奏', need: '完成一次演奏', on: plays > 0 },
    { name: '初次過關', need: '一首歌達成率 80％ 以上', on: !!passed.length },
    { name: '首次全連', need: '一首歌沒有失誤', on: scores.some(b => b.clear) },
    { name: '全完美', need: '一首歌全部完美', on: scores.some(b => b.clear === 'allPerfect') },
    { name: '百連', need: '連段達到 100', on: scores.some(b => b.maxCombo >= 100) },
    { name: '十奏', need: '累計演奏 10 次', on: plays >= 10, progress: plays < 10 ? `${plays} ／ 10` : undefined },
    { name: '曲曲過關', need: '每一首歌都過關', on: !!songs.length && songs.every(s => passed.some(b => b.id === s.id)),
      progress: `${songPassed} ／ ${songs.length}` },
    { name: '困難過關', need: '通過一首困難譜', on: passed.some(b => b.level === 'hard') },
    { name: '困難全完美', need: '困難譜全部完美', on: scores.some(b => b.level === 'hard' && b.clear === 'allPerfect') },
  ]
  const earned = stamps.filter(s => s.on).length
  const titleOf = (id: string) => songs.find(s => s.id === id)?.title ?? id
  const lvOf = (id: string, level: Level) => songs.find(s => s.id === id)?.levels?.[level]
  const recent = listHistory().slice(0, 10)

  root.innerHTML = `<section class="profile">
    <header class="p-top"><h1>墨帖</h1><p class="p-sub">你留在這裡的每一筆</p></header>
    <div class="p-hero">
      <div class="p-ink"><small>墨階</small><b class="p-points" aria-label="墨階 ${points}">${points.toLocaleString('en-US')}</b>
        <span class="p-tier">${tier.tier.name}</span></div>
      <div class="p-next">${tier.next
        ? `<div class="p-bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(tier.progress * 100)}"><i style="--w:${tier.progress}"></i></div>
           <p>再 <b>${tier.remaining}</b> 墨，晉「${tier.next.name}」</p>`
        : '<p class="p-top-tier">已臻極境</p>'}
        <dl class="p-stats">
          <div><dt>累計</dt><dd>${plays} 次</dd></div>
          <div><dt>演奏時間</dt><dd>${clock(book.seconds)}</dd></div>
          <div><dt>過關曲目</dt><dd>${songPassed} ／ ${songs.length}</dd></div>
        </dl></div>
    </div>
    <h2>品第</h2>
    <ul class="p-ranks" aria-label="品第分布">${RANKS.map(r => {
      const n = scores.filter(b => b.rank === r.id).length
      return `<li class="${n ? 'has' : ''}">${sealHtml(r.id as RankId, 'p-seal')}<b>${n}</b></li>`
    }).join('')}</ul>
    <h2>印譜<small>${earned} ／ ${stamps.length}</small></h2>
    <ul class="p-stamps">${stamps.map(s => `<li class="${s.on ? 'on' : 'off'}" aria-label="${s.name}，${s.on ? '已取得' : '尚未取得，' + s.need}">
      <b class="stamp-face">${s.name}</b><span>${s.on ? '已取得' : s.need}</span>${!s.on && s.progress ? `<em>${s.progress}</em>` : ''}</li>`).join('')}</ul>
    <h2>最近演奏</h2>
    ${recent.length ? `<ol class="p-recent">${recent.map(h => `<li>
      ${sealHtml(h.rank, 'p-mini')}
      <span class="p-song"><strong>${esc(titleOf(h.songId))}</strong><small>${levelName[h.level]}${lvOf(h.songId, h.level) ? ` Lv ${lvOf(h.songId, h.level)}` : ''}</small></span>
      ${h.clear ? stampHtml(h.clear, 'p-clear') : '<span class="p-clear"></span>'}
      <b class="p-acc">${percent(h.accuracy)}<i>％</i></b><time>${date(h.at)}</time></li>`).join('')}</ol>`
      : '<p class="p-empty">還沒有演奏紀錄。完成一首歌，這裡就會出現。</p>'}
    <details class="p-backup"${book.warning || backupOpen ? ' open' : ''}><summary>紀錄備份</summary>
      <p>匯入會取代本機紀錄，請先匯出備份。</p>
      <textarea aria-label="紀錄碼"></textarea><div class="actions"></div><output></output></details>
    <div class="p-foot"></div></section>`
  const code = root.querySelector('textarea')!
  const actions = root.querySelector('.p-backup .actions')!
  actions.append(button('匯出紀錄', () => {
    code.value = book.export()
    code.select()
  }, 'quiet'), button('匯入紀錄', () => {
    if (book.history().length && !confirm('確定要用匯入的紀錄取代目前紀錄嗎？')) return
    try {
      book.restore(code.value)
      profile(root, songs, true)
      root.querySelector('output')!.textContent = '已匯入紀錄'
    } catch (error) {
      root.querySelector('output')!.textContent = error instanceof Error ? error.message : '紀錄碼有誤'
    }
  }, 'quiet'))
  root.querySelector('.p-foot')!.append(back(), button('收錄曲目', () => { location.hash = '#/songs' }, 'quiet'))
  if (book.warning) {
    actions.prepend(button('重設紀錄', () => {
      if (!confirm('確定要清除本機與本次的紀錄嗎？')) return
      try {
        book.reset()
        profile(root, songs, true)
      } catch {
        root.querySelector('output')!.textContent = '無法重設紀錄'
      }
    }, 'quiet'))
  }
  warn(root)
}
