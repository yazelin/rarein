import type { Song } from '../core/chart'
import { mediaUrl } from '../media'
import { larchVolume, onLarchVolume } from '../larch'

const KEY = 'rarein.preview'
export function previewEnabled() {
  try { return localStorage.getItem(KEY) !== 'off' } catch { return true }
}
function remember(on: boolean) {
  try { localStorage.setItem(KEY, on ? 'on' : 'off') } catch { /* 沒有儲存空間時只在本次生效 */ }
}

/** 選歌試聽：從第一段副歌開始，淡入淡出並在副歌內循環。回傳目前歌曲秒數（沒在播時為 null）。 */
export function createPreview(song: Song & { dir: string; preview?: {from:number; to:number} }, signal: AbortSignal) {
  const chorus = song.preview ?? song.sections.find(s => s.kind === 'chorus') ?? { from: 0, to: Math.min(30, song.duration) }
  const from = chorus.from, to = chorus.to
  const audio = new Audio(mediaUrl(song.dir, song.audio))
  audio.preload = 'auto'
  audio.volume = 0
  let on = previewEnabled()
  let timer = 0
  let playing = false
  const peak = 0.55
  function tick() {
    if (!playing) return
    const t = audio.currentTime
    const fade = Math.min(1, (t - from) / 1.2, (to - t) / 1.2)
    audio.volume = Math.max(0, Math.min(1, fade)) * peak * larchVolume()
    if (t >= to - 0.02 || t < from - 0.1) audio.currentTime = from
  }
  async function start() {
    if (!on || signal.aborted || playing) return
    try {
      audio.currentTime = from
      await audio.play()
      if (signal.aborted || !on) return
      playing = true
      timer = window.setInterval(tick, 50)
    } catch { /* 瀏覽器擋自動播放或檔案載入失敗：靜默略過 */ }
  }
  function stop() {
    playing = false
    clearInterval(timer)
    audio.pause()
  }
  const offVolume = onLarchVolume(tick)
  signal.addEventListener('abort', () => { offVolume(); stop(); audio.removeAttribute('src'); audio.load() }, { once: true })
  void start()
  return {
    get on() { return on },
    toggle() { on = !on; remember(on); if (on) void start(); else stop(); return on },
    time: () => (playing ? audio.currentTime : null),
  }
}
