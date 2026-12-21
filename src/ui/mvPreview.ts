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

/**
 * 選歌頁封面位置的靜音 MV。影片開始播放前、或嵌入失敗時，下方的封面圖照常顯示；
 * 收到播放中的訊息後才淡入蓋過封面。signal 中止（換歌、離開選歌頁）時移除 iframe。
 */
export function mountMvPreview(jacket: HTMLElement, song: ListedSong, signal: AbortSignal) {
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
