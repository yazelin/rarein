import { inLarch } from '../embed'
import type { ListedSong } from '../songs'

const ORIGIN = 'https://www.youtube-nocookie.com'

/** 嵌入網址：靜音、自動播放、無控制列與相關影片、循環，從試聽起點加 MV 偏移開始。 */
export function mvPreviewUrl(song: Pick<ListedSong, 'youtube' | 'preview'> & { mvOffset?: number }) {
  const start = Math.max(0, Math.floor(song.preview.from + (song.mvOffset ?? 0)))
  const q = new URLSearchParams({
    mute: '1', autoplay: '1', playsinline: '1', controls: '0', rel: '0', loop: '1', playlist: song.youtube!,
    start: String(start), modestbranding: '1', iv_load_policy: '3', disablekb: '1', fs: '0', enablejsapi: '1',
  })
  return `${ORIGIN}/embed/${song.youtube}?${q}`
}

/** 選歌頁封面位置要不要放預覽：有影片檔就放；只有 YouTube 時，在 Larch 的沙盒裡不能播，維持封面。 */
export function hasMvPreview(song: ListedSong, larch = inLarch(window)) {
  return !!song.video || (!!song.youtube && !larch)
}

/** 選歌頁封面位置的影片預覽：有影片檔用 <video>，沒有才嵌 YouTube。 */
export function mountMvPreview(jacket: HTMLElement, song: ListedSong, signal: AbortSignal) {
  if (song.video) mountVideoPreview(jacket, song, signal)
  else if (song.youtube) mountYoutubePreview(jacket, song, signal)
}

/**
 * 靜音循環的影片檔預覽：從試聽起點（加 MV 偏移）播到試聽終點，回到起點。
 * 直式手機版面的封面位置也是橫的，一律用橫式影片。影片開始播放前墊著封面，播放後淡入。
 */
function mountVideoPreview(jacket: HTMLElement, song: ListedSong, signal: AbortSignal) {
  const wrap = document.createElement('div')
  wrap.className = 'jacket-mv'
  wrap.setAttribute('aria-hidden', 'true')
  const video = document.createElement('video')
  const from = Math.max(0, song.preview.from + (song.mvOffset ?? 0))
  const to = song.preview.to + (song.mvOffset ?? 0)
  video.muted = true
  video.defaultMuted = true
  video.playsInline = true
  video.autoplay = true
  video.loop = true
  video.preload = 'metadata'
  video.tabIndex = -1
  video.disablePictureInPicture = true
  video.setAttribute('muted', '')
  video.src = `./${song.dir}/${song.video}#t=${from}`
  wrap.append(video)
  jacket.querySelector('img')?.after(wrap)
  const seek = () => { try { video.currentTime = from } catch { /* 還沒載入 */ } }
  video.addEventListener('loadedmetadata', seek, { once: true })
  video.addEventListener('playing', () => jacket.classList.add('mv-live'))
  video.addEventListener('pause', () => jacket.classList.remove('mv-live'))
  video.addEventListener('ended', () => { seek(); void video.play().catch(() => {}) })
  let frame = 0
  const watch = () => {
    if (!video.paused && video.currentTime >= to) seek()
    frame = requestAnimationFrame(watch)
  }
  frame = requestAnimationFrame(watch)
  void video.play().catch(() => { /* 不讓自動播放就維持封面 */ })
  signal.addEventListener('abort', () => {
    cancelAnimationFrame(frame)
    jacket.classList.remove('mv-live')
    video.pause()
    video.removeAttribute('src')
    video.load()
    wrap.remove()
  }, { once: true })
}

/**
 * 選歌頁封面位置的靜音 YouTube MV。影片開始播放前、或嵌入失敗時，下方的封面圖照常顯示；
 * 收到播放中的訊息後才淡入蓋過封面。signal 中止（換歌、離開選歌頁）時移除 iframe。
 */
function mountYoutubePreview(jacket: HTMLElement, song: ListedSong, signal: AbortSignal) {
  const wrap = document.createElement('div')
  wrap.className = 'jacket-mv'
  wrap.setAttribute('aria-hidden', 'true')
  const frame = document.createElement('iframe')
  frame.title = song.title + ' MV 預覽'
  frame.tabIndex = -1
  frame.allow = 'autoplay; encrypted-media'
  frame.referrerPolicy = 'strict-origin-when-cross-origin'
  frame.src = mvPreviewUrl(song)
  wrap.append(frame)
  jacket.querySelector('img')?.after(wrap)
  const onMessage = (e: MessageEvent) => {
    if (e.source !== frame.contentWindow || e.origin !== ORIGIN) return
    try {
      const d = typeof e.data === 'string' ? JSON.parse(e.data) : e.data
      if (d?.event === 'onStateChange' && d.info === 1) jacket.classList.add('mv-live')
      else if (d?.event === 'onStateChange' && d.info === 0) jacket.classList.remove('mv-live')
    } catch { /* 不是 YouTube 的訊息 */ }
  }
  window.addEventListener('message', onMessage)
  // 告訴嵌入頁我們要收播放狀態。
  frame.addEventListener('load', () => {
    try { frame.contentWindow?.postMessage(JSON.stringify({ event: 'listening', id: 1, channel: 'widget' }), ORIGIN) } catch { /* 略過 */ }
  })
  signal.addEventListener('abort', () => {
    window.removeEventListener('message', onMessage)
    jacket.classList.remove('mv-live')
    frame.src = 'about:blank'
    wrap.remove()
  }, { once: true })
}
