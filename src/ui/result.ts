import { loadSettings, NOTE_SPEED_MIN } from '../settings'
import { LEVEL_NAMES, type Chart, type Song } from '../core/chart'
import type { Timing } from '../core/judge'
import type { Best } from '../records'
import { sealHtml } from './seal'
import { creditHtml } from './credits'
import { ART } from './assets'
import { clearKind, percent, rankOf, type Grades } from './stats'

const levelName = LEVEL_NAMES

/** 平均差到這麼多毫秒就建議校準。 */
const CALIBRATE_AT = 20
/** 早按、晚按各幾次；整體偏一邊時提醒校準。 */
export function timingHtml(timing?: Timing) {
  if (!timing?.count) return ''
  const { early, late, mean, count } = timing
  const lean = Math.abs(mean) >= CALIBRATE_AT && count >= 20
  return `<p class="r-timing">早 <b>${early}</b>　晚 <b>${late}</b>　平均${mean === 0 ? '準拍' : `${mean > 0 ? '晚' : '早'} ${Math.abs(mean)} 毫秒`}${lean ? '<span>整體偏' + (mean > 0 ? '晚' : '早') + '，可以到「練習與設定」校準</span>' : ''}</p>`
}

/** 結算畫面內容：朱印評級、達成率、全連蓋章、各判定數與最大連段。數字全部來自 Judge.score()。 */
export function resultView(song: Song, level: Chart['level'], score: { grades: Grades; maxCombo: number; accuracy: number; timing?: Timing }, total: number, previous: Best | null = null) {
  const { grades: g, maxCombo, accuracy } = score
  const rank = rankOf(accuracy)
  const clear = clearKind(g)
  const lv = song.levels?.[level]
  const diff = previous ? (accuracy - previous.accuracy) * 100 : null
  const box = document.createElement('div')
  box.className = 'result-body'
  const seal = ART.rankSeal[rank.id]
  const stamp = clear ? ART.clearStamp[clear] : null
  const cell = (cls: string, label: string, n: number, i: number) =>
    `<div class="${cls}" style="--i:${i}"><b>${n}</b><span>${label}</span></div>`
  box.innerHTML = `
    <p class="r-song"><strong>${song.title}</strong><span>${levelName[level]}${lv ? ` Lv ${lv}` : ''}</span></p>
    <p class="r-credit">${creditHtml(song)}</p>
    <div class="r-main">
      <div class="r-seal${seal ? ' art-seal' : ''}" data-rank="${rank.id}">${seal ? sealHtml(rank.id) : `<b>${rank.name}</b>`}</div>
      <div class="r-acc"><small>達成率</small><b data-acc="${percent(accuracy)}">0.00</b><i>％</i></div>
      ${diff === null ? '<p class="r-record" data-state="new"><b>新紀錄</b></p>' : diff > 0
        ? `<p class="r-record" data-state="new"><b>新紀錄</b><span>＋${diff.toFixed(2)}％</span><em>先前最佳 ${percent(previous!.accuracy)}％</em></p>`
        : `<p class="r-record" data-state="same"><span>先前最佳 ${percent(previous!.accuracy)}％　差 ${diff.toFixed(2).replace('-', '－')}％</span></p>`}
      ${clear ? `<div class="r-stamp${stamp ? ' art-stamp' : ''}" data-clear="${clear}">${stamp ? `<img src="${stamp}" alt="${clear === 'allPerfect' ? '全完美' : '全連'}">` : clear === 'allPerfect' ? '全完美' : '全連'}</div>` : ''}
    </div>
    <div class="grades">${cell('perfect', '完美', g.perfect, 0)}${cell('great', '良好', g.great, 1)}${cell('good', '可', g.good, 2)}${cell('miss', '失誤', g.miss, 3)}</div>
    ${timingHtml(score.timing)}
    ${total > 0 && g.miss >= total * 0.2 && loadSettings(localStorage, false).noteSpeed > NOTE_SPEED_MIN ? '<p class="r-speed-hint">覺得太快？可以到「練習與設定」把音符速度調慢。</p>' : ''}
    <div class="score"><span>最大連段<br><b>${maxCombo}</b></span><span>音符總數<br><b>${total}</b></span></div>`
  // 達成率從零數上去，末段放慢，像墨一點一點暈開。
  const acc = box.querySelector<HTMLElement>('[data-acc]')!
  const goal = accuracy * 100
  const start = performance.now()
  const step = (now: number) => {
    const t = Math.min(1, (now - start) / 1100)
    acc.textContent = (goal * (1 - Math.pow(1 - t, 3))).toFixed(2)
    if (t < 1 && acc.isConnected) requestAnimationFrame(step)
    else acc.textContent = acc.dataset.acc!
  }
  requestAnimationFrame(step)
  return box
}
