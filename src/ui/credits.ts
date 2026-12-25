import type { Song } from '../core/chart'

const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!))

/** 中英並列這種很長的歌名：字縮小、詞不拆開，免得把難度卡擠到畫面外。 */
export const longTitle = (title: string) => title.length > 24 ? ' class="long"' : ''

/** 外部連結（作品頁、影片）：開新分頁；在 Larch 的沙盒裡，Larch 會轉成先問玩家要不要開。 */
export function openExternal(url: string) {
  window.open(url, '_blank', 'noopener')
}

/** 作者署名一行：「作者 ○○・作品《○○》」；沒有 credits 時退回舊欄位（演唱、作品）。 */
export function creditText(song: Pick<Song, 'credits' | 'artist'> & { work?: string }) {
  const c = song.credits
  if (!c) return `作者 ${song.artist}${song.work ? `・作品《${song.work}》` : ''}`
  const author = `作者 ${c.author}${c.authorRole ? `（${c.authorRole}）` : ''}`
  const work = c.work ? `${author}・作品《${c.work}》` : author
  return c.translator ? `${work}・中文翻譯 ${c.translator}` : work
}

export function creditHtml(song: Pick<Song, 'credits' | 'artist'> & { work?: string }) {
  return esc(creditText(song))
}

const languageName = { ink: '墨文', zh: '中文', fr: '法文', en: '英文' }
export function languageOf(song: Pick<Song, 'language'>) {
  return languageName[song.language ?? 'ink']
}

/** 有網址才出現的連結按鈕：作品頁、影片。 */
export function linkButtons(song: Pick<Song, 'credits'> & { youtube?: string }) {
  const out: HTMLButtonElement[] = []
  const add = (label: string, url: string | undefined, role: string) => {
    if (!url) return
    const b = document.createElement('button')
    b.className = 'quiet link'
    b.dataset.link = role
    b.textContent = label
    b.onclick = () => openExternal(url)
    out.push(b)
  }
  add('作品頁', song.credits?.workUrl, 'work')
  add('影片', song.credits?.videoUrl, 'video')
  return out
}
