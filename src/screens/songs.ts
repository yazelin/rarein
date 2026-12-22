import type { ListedSong } from '../songs'
import { coverInk } from '../ui/cover'
import { creditText, languageOf, linkButtons } from '../ui/credits'
import { back, button } from './select'

const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!))

/** 收錄曲目：每首歌一列，封面、曲名、作者、作品、語言、譜面等級，有網址才出現「作品頁」「影片」。 */
export function songList(root: HTMLElement, songs: ListedSong[]) {
  root.innerHTML = `<section class="profile songs-page">
    <header class="p-top"><h1>收錄曲目</h1><p class="p-sub">感謝每一位讓歌收進墨律的作者。</p></header>
    <ol class="credits-list" aria-label="收錄曲目"></ol>
    <div class="p-foot"></div></section>`
  const list = root.querySelector('.credits-list')!
  for (const song of songs) {
    const li = document.createElement('li')
    li.dataset.song = song.id
    li.innerHTML = `<span class="thumb">${coverInk(song.title)}<img src="./${song.dir}/thumb.webp" alt="" width="128" height="72" loading="lazy" decoding="async"></span>
      <div class="c-main"><strong>${esc(song.title)}</strong>
        <span class="c-credit">${esc(creditText(song))}</span>
        <span class="c-meta"><em>${languageOf(song)}</em>${song.charts.easy ? `<em>簡單 Lv ${song.charts.easy.level}</em>` : ''}<em>普通 Lv ${song.charts.normal.level}</em><em>困難 Lv ${song.charts.hard.level}</em></span></div>
      <div class="c-links"></div>`
    li.querySelector('img')!.onerror = () => li.querySelector('img')!.remove()
    li.querySelector('.c-links')!.append(...linkButtons(song))
    list.append(li)
  }
  root.querySelector('.p-foot')!.append(back(), button('墨帖', () => { location.hash = '#/profile' }, 'quiet'))
}
