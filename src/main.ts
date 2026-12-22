import { profile } from './screens/profile'
import { practice } from './screens/practice'
import { inLarch } from './embed'
import { listSongs } from './songs'
import { loadSettings, motionScale, prefersReducedMotion, type Settings } from './settings'
import { select, back } from './screens/select'
import { mv } from './screens/mv'
import { songList } from './screens/songs'
import { tutorial } from './screens/tutorial'
import { play } from './screens/play'
import { applyPaper } from './render/ink/paper'
import { Backdrop } from './render/backdrop'
import { stageGeometry } from './render/geometry'
import { bloom } from './ui/bloom'
import { applyArt } from './ui/art'
import { book } from './records'
import { connectLarch } from './larch'

document.body.classList.toggle('embedded', inLarch(window))
const root = document.querySelector<HTMLElement>('#app')!
const canvas = document.querySelector('canvas')!
let backdrop: Backdrop | undefined
const start = document.querySelector<HTMLButtonElement>('#start')!
// 在 Larch 裡：載入玩家進度並與本機紀錄合併；不在 Larch 或逾時就照常。
const linked = connectLarch({ book, storage: (() => { try { return window.localStorage } catch { return null } })() }).catch(() => null)

function storage() {
  try { return window.localStorage } catch { return null }
}

applyPaper(matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')
void applyArt(matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')
let device: keyof Settings['offset'] = 'keyboard'
window.addEventListener('pointerdown', e => {
  if (e.pointerType === 'touch') device = 'touch'
})

start.disabled = false
start.onclick = async () => {
  start.disabled = true
  canvas.focus()
  try {
    const ctx = new AudioContext()
    const [songs] = await Promise.all([listSongs(), ctx.resume(), linked])
    backdrop = new Backdrop(document.body, loadSettings(storage(), matchMedia('(prefers-color-scheme: dark)').matches).theme,
      matchMedia('(prefers-reduced-motion: reduce)').matches)
    backdrop.run()
    window.addEventListener('keydown', () => { device = 'keyboard' })
    let session: AbortController
    async function route() {
      session?.abort()
      session = new AbortController()
      const { signal } = session
      root.replaceChildren()
      const settings = loadSettings(storage(), matchMedia('(prefers-color-scheme: dark)').matches, prefersReducedMotion())
      document.documentElement.style.colorScheme = settings.theme
      backdrop?.setTheme(settings.theme)
      backdrop?.setMotion(motionScale(settings.motion))
      const [, route0] = location.hash.split('/')
      backdrop?.setVisible(route0 !== 'practice' && route0 !== 'mv' && route0 !== 'tutorial')
      bloom()
      applyPaper(settings.theme)
      void applyArt(settings.theme)
      document.body.classList.remove('outro')
      const [, page, id, level] = location.hash.split('/')
      const song = songs.find(s => s.id === id)
      if (backdrop && route0 !== 'play' && route0 !== 'practice' && route0 !== 'mv' && route0 !== 'tutorial') {
        // 選歌：墨環放在整個畫面後方，墨較淡，隨試聽的音樂起伏。
        const place = () => {
          const g = stageGeometry(innerWidth, innerHeight)
          backdrop!.layout(innerWidth, innerHeight, g.cx, g.cy, g.radius * 1.12)
        }
        backdrop.setStrength(0.55)
        place()
        window.addEventListener('resize', place, { signal })
      }
      if (page === 'tutorial') await tutorial(root, canvas, ctx, settings, signal, device)
      else if (page === 'profile') profile(root, songs)
      else if (page === 'practice') await practice(root, canvas, ctx, settings, storage(), signal, device)
      else if (page === 'songs') void songList(root, songs, signal)
      else if (page === 'mv' && song && (song.youtube || song.video || song.videoPortrait)) mv(root, song, signal)
      else if (page === 'play' && song && (level === 'easy' || level === 'normal' || level === 'hard')) {
        root.innerHTML = '<p class="error">載入中</p>'
        try {
          await play(root, canvas, ctx, song, level, settings, signal, route, device, backdrop)
        } catch (error) {
          console.error(error)
          if (!signal.aborted) {
            session.abort()
            const failed = document.createElement('p')
            failed.className = 'error'
            failed.textContent = '歌曲載入失敗'
            root.replaceChildren(failed, back())
          }
        }
      } else select(root, songs, signal, backdrop)
    }
    window.addEventListener('hashchange', route)
    void route()
  } catch (error) {
    console.error(error)
    start.textContent = '載入失敗，點一下重試'
    start.disabled = false
  }
}
