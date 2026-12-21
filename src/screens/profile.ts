import { book, getBest, ink, warn } from '../records'
import type { ListedSong } from '../songs'
import { RANKS, clock } from '../ui/stats'
import { back, button } from './select'

export function profile(root: HTMLElement, songs: ListedSong[]) {
  const scores = songs.flatMap(s => (['normal','hard'] as const).flatMap(level => {
    const b = getBest(s.id,level)
    return b ? [{...b,id:s.id,level,points:ink(s.levels?.[level] ?? 1,b.accuracy)}] : []
  }))
  const plays = scores.reduce((n,b)=>n+b.plays,0)
  const passed = scores.filter(b=>b.accuracy>=.8)
  const stamps: [string,boolean][] = [
    ['初奏',plays>0],['初次過關',!!passed.length],['首次全連',scores.some(b=>b.clear)],
    ['全完美',scores.some(b=>b.clear==='allPerfect')],['百連',scores.some(b=>b.maxCombo>=100)],
    ['十奏',plays>=10],['曲曲過關',!!songs.length && songs.every(s=>passed.some(b=>b.id===s.id))],
    ['困難過關',passed.some(b=>b.level==='hard')],
    ['困難全完美',scores.some(b=>b.level==='hard' && b.clear==='allPerfect')],
  ]
  root.innerHTML = `<section class="profile"><h1>墨帖</h1>
    <h2>墨階　${scores.reduce((n,b)=>n+b.points,0)}</h2>
    <p>累計 ${plays} 次　演奏時間 ${clock(book.seconds)}</p>
    <p>${RANKS.map(r=>r.name+' '+scores.filter(b=>b.rank===r.id).length).join('　')}</p>
    <h2>印譜</h2><div class="stamps">${stamps.map(([name,on])=>
      `<b class="mini-seal" style="opacity:${on?1:.32}" aria-label="${name}，${on?'已取得':'尚未取得'}">${name}</b>`).join('')}</div>
    <p>匯入會取代本機紀錄，請先匯出備份。</p>
    <textarea aria-label="紀錄碼"></textarea><div class="actions"></div><output></output></section>`
  const code = root.querySelector('textarea')!
  root.querySelector('.actions')!.append(button('匯出紀錄',()=>{
    code.value=book.export()
    code.select()
  }),button('匯入紀錄',()=>{
    if (book.history().length && !confirm('確定要用匯入的紀錄取代目前紀錄嗎？')) return
    try {
      book.restore(code.value)
      profile(root,songs)
      root.querySelector('output')!.textContent='已匯入紀錄'
    } catch (error) {
      root.querySelector('output')!.textContent = error instanceof Error ? error.message : '紀錄碼有誤'
    }
  }),back())
  if (book.warning) {
    root.querySelector('.actions')!.prepend(button('重設紀錄', () => {
      if (!confirm('確定要清除本機與本次的紀錄嗎？')) return
      try {
        book.reset()
        profile(root, songs)
      } catch {
        root.querySelector('output')!.textContent = '無法重設紀錄'
      }
    }))
  }
  warn(root)
}
