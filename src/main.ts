import { practice } from './screens/practice'
import { inLarch } from './embed'
import { listSongs } from './songs'
import { loadSettings, type Settings } from './settings'
import { select, back } from './screens/select'
import { mv } from './screens/mv'
import { play } from './screens/play'
import { applyPaper } from './render/ink/paper'

document.body.classList.toggle('embedded', inLarch(window))
const root = document.querySelector<HTMLElement>('#app')!
const canvas = document.querySelector('canvas')!
const start = document.querySelector<HTMLButtonElement>('#start')!

function storage() {
  try { return window.localStorage } catch { return null }
}

applyPaper(matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')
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
    const [songs] = await Promise.all([listSongs(), ctx.resume()])
    window.addEventListener('keydown', () => { device = 'keyboard' })
    let session: AbortController
    async function route() {
      session?.abort()
      session = new AbortController()
      const { signal } = session
      root.replaceChildren()
      const settings = loadSettings(storage(), matchMedia('(prefers-color-scheme: dark)').matches)
      document.documentElement.style.colorScheme = settings.theme
      applyPaper(settings.theme)
      const [, page, id, level] = location.hash.split('/')
      const song = songs.find(s => s.id === id)
      if (page === 'practice') await practice(root, canvas, ctx, settings, storage(), signal, device)
      else if (page === 'mv' && song?.youtube) mv(root, song)
      else if (page === 'play' && song && (level === 'normal' || level === 'hard')) {
        root.innerHTML = '<p class="error">載入中</p>'
        try {
          await play(root, canvas, ctx, song, level, settings, signal, route, device)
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
      } else select(root, songs)
    }
    window.addEventListener('hashchange', route)
    void route()
  } catch (error) {
    console.error(error)
    start.textContent = '載入失敗，點一下重試'
    start.disabled = false
  }
}
