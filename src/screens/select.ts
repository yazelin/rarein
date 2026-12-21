import type { Song } from '../core/chart'

export function button(label: string, action: () => void) {
  const el = document.createElement('button')
  el.textContent = label
  el.onclick = action
  return el
}

export function back() {
  return button('回選歌', () => location.hash = '#/')
}

export function select(root: HTMLElement, songs: Song[]) {
  root.innerHTML = '<header><h1>墨律 RaRein</h1></header>'
  for (const song of songs) {
    const card = document.createElement('article')
    const title = document.createElement('h2')
    title.textContent = song.title
    card.append(title,
      button('看 MV', () => location.hash = '#/mv/' + song.id),
      button('普通', () => location.hash = '#/play/' + song.id + '/normal'),
      button('困難', () => location.hash = '#/play/' + song.id + '/hard'))
    root.append(card)
  }
  root.append(button('練習與設定', () => location.hash = '#/practice'))
}
