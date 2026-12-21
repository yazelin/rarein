import type { Song } from '../core/chart'
import { back } from './select'

export function mv(root: HTMLElement, song: Song) {
  const frame = document.createElement('iframe')
  frame.title = song.title
  frame.src = 'https://www.youtube-nocookie.com/embed/' + song.youtube
  frame.allowFullscreen = true
  frame.style.cssText = 'display:block;width:100%;height:80dvh;border:0'
  root.append(back(), frame)
}
