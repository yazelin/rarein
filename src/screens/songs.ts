import type { ListedSong } from '../songs'
import { mediaUrl } from '../media'
import { coverInk } from '../ui/cover'
import { creditText, languageOf, linkButtons, openExternal } from '../ui/credits'
import { genreName, loadLarchMeta, type LarchMeta } from '../ui/larchMeta'
import { back, button } from './select'
import { STORY_CODE, STORY_OWN, STORY_SOUNDS, type StoryCredit } from '../story/credits'

const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!))

/** 文字裡的連結：外觀是底線字，按下開新分頁（Larch 沙盒裡由 Larch 先問玩家）。 */
function inlineLink(text: string, url: string, role: string) {
  const b = document.createElement('button')
  b.className = 'inline'
  b.dataset.link = role
  b.textContent = text
  b.onclick = () => openExternal(url)
  return b
}

/** 作者署名一行，文字與 creditText 相同；Larch 上找得到的作者名與作品名變成連結。 */
function creditLine(song: ListedSong, meta: LarchMeta | null) {
  const line = document.createElement('span')
  line.className = 'c-credit'
  const c = song.credits
  if (!c || !meta) {
    line.textContent = creditText(song)
    return line
  }
  const authorLinked = meta.author.url && meta.author.name === c.author
  line.append('作者 ', authorLinked ? inlineLink(c.author, meta.author.url!, 'author') : c.author)
  if (c.authorRole) line.append(`（${c.authorRole}）`)
  const work = c.work ?? meta.work?.title
  if (work) line.append('・作品《', meta.work ? inlineLink(work, meta.work.url, 'work-title') : work, '》')
  if (c.translator) line.append(`・中文翻譯 ${c.translator}`)
  return line
}

/** 頭像旁的第二行：Larch 代稱（與署名不同人時連同名字），作者頁的一句話介紹。 */
function whoLine(song: ListedSong, meta: LarchMeta) {
  const who = document.createElement('span')
  who.className = 'c-handle'
  const { name, handle, url, headline } = meta.author
  const sameAsCredit = name === song.credits?.author
  if (handle) {
    const label = sameAsCredit ? `@${handle}` : `${name} @${handle}`
    who.append(url && !sameAsCredit ? inlineLink(label, url, 'author') : label)
  }
  if (headline) {
    const h = document.createElement('span')
    h.className = 'c-headline'
    h.textContent = headline
    who.append(h)
  }
  return who
}

function card(song: ListedSong, meta: LarchMeta | null) {
  const li = document.createElement('li')
  li.dataset.song = song.id
  li.dataset.larch = meta ? meta.source : 'none'
  const art = meta?.images.cover ?? meta?.images.banner
  const bg = mediaUrl(song.dir, art || song.cover)
  li.innerHTML = `<span class="c-bg">${coverInk(song.title)}<img src="${esc(bg)}" alt="" loading="lazy" decoding="async"></span>
    <div class="c-head"><span class="c-meta"><em>${languageOf(song)}</em>${song.charts.easy ? `<em>簡單 Lv ${song.charts.easy.level}</em>` : ''}<em>普通 Lv ${song.charts.normal.level}</em><em>困難 Lv ${song.charts.hard.level}</em></span>
      <strong>${esc(song.title)}</strong></div>
    <div class="c-who"><div class="c-lines"></div></div>
    <div class="c-links"></div>`
  const img = li.querySelector<HTMLImageElement>('.c-bg img')!
  img.onerror = () => img.remove()
  const lines = li.querySelector('.c-lines')!
  lines.append(creditLine(song, meta))
  if (meta) {
    if (meta.images.avatar) {
      const avatar = document.createElement('img')
      avatar.className = 'c-avatar'
      avatar.src = mediaUrl(song.dir, meta.images.avatar)
      avatar.alt = meta.author.name
      avatar.width = avatar.height = 48
      avatar.decoding = 'async'
      avatar.onerror = () => avatar.remove()
      li.querySelector('.c-who')!.prepend(avatar)
    }
    if (meta.author.handle || meta.author.headline) lines.append(whoLine(song, meta))
    const chips = [...new Set(meta.genres.map(genreName))].map(t => `<li class="genre">${esc(t)}</li>`)
      .concat(meta.tags.map(t => `<li>${esc(t)}</li>`))
    if (chips.length) li.querySelector('.c-who')!.insertAdjacentHTML('afterend', `<ul class="c-tags" aria-label="標籤">${chips.join('')}</ul>`)
  }
  li.querySelector('.c-links')!.append(...linkButtons(song))
  return li
}

/** 開場故事的出處：筆刷引擎、每個音效（作者、授權、來源連結），以及墨律自己做的聲音怎麼來的。 */
function storyCredits() {
  const sec = document.createElement('section')
  sec.className = 'story-credits'
  sec.setAttribute('aria-label', '故事')
  sec.innerHTML = '<h2>故事</h2><p class="p-sub">開場故事用到的程式與聲音。</p><ul class="sc-list"></ul><ul class="sc-own"></ul>'
  const row = (c: StoryCredit) => {
    const li = document.createElement('li')
    li.innerHTML = `<b>${esc(c.what)}</b><span class="sc-title"></span><span class="sc-who">${esc(c.author)}・${esc(c.license)}${c.note ? `・${esc(c.note)}` : ''}</span>`
    li.querySelector('.sc-title')!.append(inlineLink(c.title, c.url, 'source'))
    return li
  }
  sec.querySelector('.sc-list')!.append(row(STORY_CODE), ...STORY_SOUNDS.map(row))
  sec.querySelector('.sc-own')!.append(...STORY_OWN.map(t => Object.assign(document.createElement('li'), { textContent: t })))
  return sec
}

/** 收錄曲目：每首歌一張卡片。有 larch.json 的歌用作品封面當底、加作者頭像與標籤；沒有的照舊顯示手寫資料。 */
export function songList(root: HTMLElement, songs: ListedSong[], signal?: AbortSignal) {
  root.innerHTML = `<section class="profile songs-page">
    <header class="p-top"><h1>收錄曲目</h1><p class="p-sub">感謝每一位讓歌收進墨律的作者。</p></header>
    <ol class="credits-list" aria-label="收錄曲目"></ol>
    <div class="p-foot"></div></section>`
  const list = root.querySelector('.credits-list')!
  list.after(storyCredits())
  root.querySelector('.p-foot')!.append(back(), button('墨帖', () => { location.hash = '#/profile' }, 'quiet'))
  // larch.json 是本地小檔，一起讀完再排卡片，免得卡片載入後跳動。
  return Promise.all(songs.map(s => loadLarchMeta(s, signal))).then(metas => {
    if (signal?.aborted || !list.isConnected) return
    list.replaceChildren(...songs.map((s, i) => card(s, metas[i])))
  })
}
