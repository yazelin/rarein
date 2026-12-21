import type { Song } from '../core/chart'

export function button(label: string, action: () => void, kind?: 'seal' | 'quiet') {
  const el = document.createElement('button')
  el.textContent = label
  el.onclick = action
  if (kind) el.className = kind
  return el
}

export function back() {
  return button('回選歌', () => location.hash = '#/', 'quiet')
}

export function select(root: HTMLElement, songs: Song[]) {
  root.innerHTML = '<header><h1>墨律 RaRein</h1><p>以墨文為舞台的節奏遊戲</p></header>'
  for (const song of songs) {
    const card = document.createElement('article')
    const title = document.createElement('h2')
    title.textContent = song.title
    const actions = document.createElement('div')
    actions.className = 'actions'
    actions.append(
      button('看 MV', () => location.hash = '#/mv/' + song.id, 'quiet'),
      button('普通', () => location.hash = '#/play/' + song.id + '/normal'),
      button('困難', () => location.hash = '#/play/' + song.id + '/hard', 'seal'))
    card.append(title, actions)
    root.append(card)
  }
  root.append(button('練習與設定', () => location.hash = '#/practice'))
}
