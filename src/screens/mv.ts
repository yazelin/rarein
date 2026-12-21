import type { Song } from '../core/chart'
import { button } from './select'

type FsElement = HTMLElement & { webkitRequestFullscreen?: () => Promise<void> | void }
type FsDocument = Document & { webkitFullscreenElement?: Element | null; webkitExitFullscreen?: () => Promise<void> | void }

/** MV：影片等比放到視窗允許的最大（不裁切），剩餘的邊用墨色補；操作鈕浮在角落，幾秒不動就淡出。 */
export function mv(root: HTMLElement, song: Song, signal?: AbortSignal) {
  const wrap = document.createElement('div')
  wrap.className = 'mv'
  const frame = document.createElement('iframe')
  frame.title = song.title
  frame.src = 'https://www.youtube-nocookie.com/embed/' + song.youtube
  frame.allowFullscreen = true
  frame.allow = 'fullscreen; autoplay; encrypted-media; picture-in-picture'
  const hot = document.createElement('div')
  hot.className = 'mv-hot'
  const bar = document.createElement('div')
  bar.className = 'mv-bar'
  const title = document.createElement('p')
  title.className = 'mv-title'
  title.innerHTML = '<strong></strong><span></span>'
  title.querySelector('strong')!.textContent = song.title
  title.querySelector('span')!.textContent = song.artist
  const back = button('回選歌', () => { void leave(); location.hash = '#/' }, 'quiet')
  back.className += ' mv-back'
  const el = wrap as FsElement
  const doc = document as FsDocument
  const fsOn = () => (doc.fullscreenElement ?? doc.webkitFullscreenElement) === wrap
  const canFs = !!(el.requestFullscreen || el.webkitRequestFullscreen)
  const fs = button('全螢幕', () => { void (fsOn() ? leave() : enter()) }, 'quiet')
  fs.className += ' mv-fs'
  async function enter() {
    try { await (el.requestFullscreen?.() ?? el.webkitRequestFullscreen?.()) } catch { /* 瀏覽器不允許時，使用 YouTube 自己的全螢幕鈕 */ }
  }
  async function leave() {
    if (!fsOn()) return
    try { await (doc.exitFullscreen?.() ?? doc.webkitExitFullscreen?.()) } catch { /* 已離開 */ }
  }
  const sync = () => { fs.textContent = fsOn() ? '離開全螢幕' : '全螢幕'; wrap.classList.toggle('fullscreen', fsOn()) }
  bar.append(back, title)
  if (canFs) bar.append(fs)
  wrap.append(frame, hot, bar)
  root.append(wrap)

  let timer = 0
  const show = () => {
    wrap.classList.remove('idle')
    clearTimeout(timer)
    timer = window.setTimeout(() => wrap.classList.add('idle'), 3200)
  }
  show()
  const opts = { signal, passive: true } as const
  for (const type of ['pointermove', 'pointerdown', 'touchstart']) {
    wrap.addEventListener(type, show, opts)
  }
  window.addEventListener('keydown', e => {
    show()
    if (e.code === 'Escape' && !e.repeat && !fsOn()) location.hash = '#/'
  }, { signal })
  document.addEventListener('fullscreenchange', sync, { signal })
  document.addEventListener('webkitfullscreenchange', sync, { signal })
  signal?.addEventListener('abort', () => { clearTimeout(timer); void leave() }, { once: true })
}
