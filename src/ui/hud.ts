import { longTitle } from './credits'
import { LEVEL_NAMES, type Chart, type Song } from '../core/chart'
import type { Energy } from '../render/backdrop'
import { liveAchievement, percent, type Grades } from './stats'

const kindName: Record<string, string> = {
  intro: '前奏', verse: '主歌', chorus: '副歌', bridge: '橋段', interlude: '間奏', outro: '尾聲', other: '間奏',
}
const levelName = LEVEL_NAMES

/** 連段從 prev 變成 current 時跨過的里程碑（50、100、200，之後每 100）；沒有就回傳 null。一幀跳過好幾段也算。 */
export function comboMilestone(prev: number, current: number): number | null {
  if (current <= prev) return null
  const hundred = Math.floor(current / 100) * 100
  if (hundred >= 100 && hundred > prev) return hundred
  return prev < 50 && current >= 50 ? 50 : null
}

/** 遊玩中的資訊層：四個角落與底邊，不遮住八角舞台，也不接收觸控。 */
export function createHud(song: Song, level: Chart['level'], energy?: Energy) {
  const el = document.createElement('div')
  el.id = 'hud'
  el.setAttribute('aria-hidden', 'true')
  const lv = song.levels?.[level]
  el.innerHTML = `
    <div class="hud-bar"><i class="hud-fill"></i></div>
    <div class="hud-card">
      <span class="hud-level" data-level="${level}"><b>${levelName[level]}</b>${lv ? `<em>Lv ${lv}</em>` : ''}</span>
      <strong${longTitle(song.title)}>${song.title}</strong><span class="hud-artist">${song.artist}</span>
      <span class="hud-section"></span>
    </div>
    <div class="hud-score"><small>達成率</small><b data-role="score">100.00</b><i>％</i></div>
    <div class="hud-combo"><small>連段</small><b data-role="combo">0</b></div>
    <ul class="hud-counts">
      <li data-grade="perfect"><span>完美</span><strong>0</strong></li>
      <li data-grade="great"><span>良好</span><strong>0</strong></li>
      <li data-grade="good"><span>可</span><strong>0</strong></li>
      <li data-grade="miss"><span>失誤</span><strong>0</strong></li>
    </ul>`
  const q = <T extends Element>(s: string) => el.querySelector<T>(s)!
  const fill = q<HTMLElement>('.hud-fill'), bar = q<HTMLElement>('.hud-bar')
  const score = q<HTMLElement>('[data-role=score]'), combo = q<HTMLElement>('[data-role=combo]')
  const sectionLabel = q<HTMLElement>('.hud-section')
  const counts = new Map([...el.querySelectorAll<HTMLElement>('.hud-counts li')].map(li => [li.dataset.grade!, li.querySelector('strong')!]))
  // 進度條上標出副歌的位置（朱紅），讓人知道高潮在哪。
  for (const s of energy?.sections ?? []) {
    if (s.kind !== 'chorus') continue
    const mark = document.createElement('u')
    mark.style.left = (s.from / song.duration * 100) + '%'
    mark.style.width = ((s.to - s.from) / song.duration * 100) + '%'
    bar.append(mark)
  }
  let lastCombo = 0, lastSection = ''
  return {
    el,
    update(time: number, grades: Grades, current: number) {
      fill.style.transform = `scaleX(${Math.max(0, Math.min(1, time / song.duration))})`
      score.textContent = percent(liveAchievement(grades))
      if (String(current) !== combo.textContent) {
        combo.textContent = String(current)
        if (current > lastCombo) {
          combo.animate?.([{ transform: 'scale(1.32)' }, { transform: 'scale(1)' }], { duration: 160, easing: 'cubic-bezier(.2,.8,.3,1)' })
          if (comboMilestone(lastCombo, current)) el.querySelector('.hud-combo')!.animate?.([{ filter: 'brightness(1)' }, { filter: 'brightness(1.7)' }, { filter: 'brightness(1)' }], { duration: 500 })
        }
        lastCombo = current
      }
      for (const [grade, node] of counts) {
        const text = String(grades[grade as keyof Grades])
        if (node.textContent !== text) node.textContent = text
      }
      const kind = (energy?.sections ?? []).find(s => time >= s.from && time < s.to)?.kind ?? ''
      if (kind !== lastSection) {
        lastSection = kind
        sectionLabel.textContent = kindName[kind] ?? ''
        sectionLabel.dataset.kind = kind
      }
    },
  }
}
