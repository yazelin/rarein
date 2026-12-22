import { inLarch } from '../embed'
import { mediaUrl } from '../media'
import type { ListedSong } from '../songs'
import { button } from './select'

type FsElement = HTMLElement & { webkitRequestFullscreen?: () => Promise<void> | void }
type FsDocument = Document & { webkitFullscreenElement?: Element | null; webkitExitFullscreen?: () => Promise<void> | void }

/** MV：影片等比放到視窗允許的最大（不裁切），剩餘的邊用墨色補；操作鈕浮在角落，幾秒不動就淡出。 */
export function mv(root: HTMLElement, song: ListedSong, signal?: AbortSignal) {
  const wrap = document.createElement('div')
  wrap.className = 'mv'
  // 優先用遊戲自帶的影片（直式螢幕用直式那支）；沒有影片檔才用 YouTube，
  // 在 Larch 的沙盒 iframe 裡 YouTube 不能播，改成外開按鈕。
  // 只有直式影片的歌（沒有 video）：任何方向都播直式，等比放進畫面（contain）。
  const file = song.videoPortrait && (!song.video || matchMedia('(orientation: portrait)').matches) ? song.videoPortrait : song.video
  const larch = inLarch(window)
  let media: HTMLElement
  let video: HTMLVideoElement | undefined
  if (file) {
    video = document.createElement('video')
    video.controls = true
    video.playsInline = true
    video.autoplay = true
    video.preload = 'metadata'
    video.src = mediaUrl(song.dir, file)
    video.setAttribute('aria-label', song.title + ' MV')
    media = video
    wrap.classList.add('mv-file')
  } else if (larch) {
    const open = button('在 YouTube 觀看', () => { window.open('https://www.youtube.com/watch?v=' + song.youtube, '_blank', 'noopener') }, 'seal')
    open.className += ' mv-open'
    media = document.createElement('div')
    media.className = 'mv-external'
    media.append(open)
    wrap.classList.add('mv-file')
  } else {
    const frame = document.createElement('iframe')
    frame.title = song.title
    frame.src = 'https://www.youtube-nocookie.com/embed/' + song.youtube
    frame.allowFullscreen = true
    frame.allow = 'fullscreen; autoplay; encrypted-media; picture-in-picture'
    media = frame
  }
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
  if (canFs && !file && !larch) bar.append(fs)
  wrap.append(media, hot, bar)
  root.append(wrap)
  void video?.play().catch(() => { /* 瀏覽器不讓自動播放時，玩家按播放鍵 */ })

  let timer = 0
  const show = () => {
    if (file || larch) return // 影片與外開頁的返回鈕一直留著，玩家永遠找得到出口。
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
  signal?.addEventListener('abort', () => {
    clearTimeout(timer)
    void leave()
    if (video) { video.pause(); video.removeAttribute('src'); video.load(); video.remove() }
  }, { once: true })
}
