import { longTitle } from './credits'
import { LEVEL_NAMES, type Chart } from '../core/chart'
import type { Best } from '../records'
import { stageGeometry } from '../render/geometry'
import { sealHtml, stampHtml } from './seal'
import { percent } from './stats'

/**
 * 開場與收尾演出。開場停在歌名卡等玩家開始，收尾可以略過。偏好減少動態時只留淡入淡出。
 * 只做畫面，不碰判定、時鐘與成績寫入。
 */
const levelName = LEVEL_NAMES
const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!))
let registered = false
function registerHole() {
  if (registered) return true
  try {
    CSS.registerProperty({ name: '--hole', syntax: '<percentage>', inherits: false, initialValue: '120%' })
    registered = true
  } catch (error) {
    // 已註冊過也算成功；不支援時退回淡入。
    registered = error instanceof DOMException && error.name === 'InvalidModificationError'
  }
  return registered
}

const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches

/** 等待一段時間；被略過或中止時提前結束。回傳 false 代表已被略過。 */
function sleeper(skipped: () => boolean) {
  return (ms: number) => new Promise<boolean>(resolve => {
    const start = performance.now()
    const tick = () => {
      if (skipped()) return resolve(false)
      if (performance.now() - start >= ms) return resolve(true)
      setTimeout(tick, 16)
    }
    tick()
  })
}

/** 任意鍵或點擊略過；剛開始的 300 毫秒不算，免得歌尾還在連按的手把蓋章演出略掉。 */
function skipper(signal: AbortSignal) {
  let skipped = false
  const born = performance.now()
  const stop = (e?: Event) => {
    if (e && performance.now() - born < 300) return
    skipped = true
  }
  window.addEventListener('keydown', stop, { capture: true, signal })
  window.addEventListener('pointerdown', stop, { capture: true, signal })
  // 切到別的分頁就不演了，回來時照一般流程暫停。
  document.addEventListener('visibilitychange', () => { if (document.hidden) skipped = true }, { signal })
  signal.addEventListener('abort', stop)
  return () => skipped
}

export type IntroInfo = { title: string; artist: string; level: Chart['level']; lv?: number; best: Best | null }

/** 開場：墨暈收攏成舞台 → 歌名卡 → 「起」。入場時按鍵只會跳到歌名卡。 */
export async function playIntro(info: IntroInfo | null, signal: AbortSignal): Promise<boolean> {
  if (signal.aborted) return false
  const reduced = reducedMotion()
  const local = new AbortController()
  const done = () => local.abort()
  signal.addEventListener('abort', done, { once: true })
  const el = document.createElement('div')
  el.className = 'intro'
  el.dataset.level = info?.level ?? 'hard'
  const best = info?.best
  el.innerHTML = `
    <div class="intro-veil"></div>
    <div class="intro-card">
      ${info ? `<p class="ic-kicker">${esc(info.artist)}　作品</p>
      <h2${longTitle(info.title)}>${esc(info.title)}</h2>
      <p class="ic-level"><span class="ic-lv" data-level="${info.level}"><small>Lv</small><b>${info.lv ?? '–'}</b></span><span class="ic-name">${levelName[info.level]}</span></p>
      <p class="ic-best">${best
        ? `<span>最佳</span>${sealHtml(best.rank, 'ic-seal')}<b>${percent(best.accuracy)}<i>％</i></b>${best.clear ? stampHtml(best.clear, 'ic-stamp') : ''}`
        : '<span>初次挑戰</span>'}</p>` : '<h2>練習與設定</h2>'}
      <p class="ic-skip" hidden>${matchMedia('(pointer: coarse)').matches ? '點一下開始' : '按任意鍵開始'}</p>
    </div>
    <div class="intro-go" aria-hidden="true">起</div>`
  document.body.append(el)
  const veil = el.querySelector<HTMLElement>('.intro-veil')!
  const card = el.querySelector<HTMLElement>('.intro-card')!
  const go = el.querySelector<HTMLElement>('.intro-go')!
  const prompt = card.querySelector<HTMLElement>('.ic-skip')!
  const born = performance.now()
  let ready = false
  let cancelled = false
  let start!: () => void
  const input = new Promise<void>(resolve => { start = resolve })
  const cancel = () => { cancelled = true; start() }
  const press = (e: KeyboardEvent | PointerEvent) => {
    if (document.hidden) return
    if (e instanceof KeyboardEvent) {
      if (e.repeat) return
      if (e.code === 'Escape') return cancel()
    }
    if (performance.now() - born < 300) return
    if (ready) start()
    else ready = true
  }
  window.addEventListener('keydown', press, { capture: true, signal: local.signal })
  window.addEventListener('pointerdown', press, { capture: true, signal: local.signal })
  local.signal.addEventListener('abort', cancel)
  const enter = sleeper(() => ready || cancelled)
  const wait = sleeper(() => cancelled)
  try {
    card.style.opacity = '0'
    go.style.opacity = '0'
    if (reduced) {
      veil.style.opacity = '0.9'
      card.style.opacity = '1'
      await enter(300)
    } else {
      // 1. 墨暈從畫面邊緣收攏到舞台的大小
      const g = stageGeometry(innerWidth, innerHeight)
      const far = Math.hypot(innerWidth / 2, innerHeight / 2)
      const hole = Math.min(95, g.radius * 1.08 / far * 100)
      if (registerHole() && typeof veil.animate === 'function') {
        veil.animate([{ ['--hole' as string]: '125%' }, { ['--hole' as string]: hole + '%' }], { duration: 720, easing: 'cubic-bezier(.22,.7,.2,1)', fill: 'forwards' })
      } else {
        veil.animate?.([{ opacity: 0 }, { opacity: 1 }], { duration: 400, fill: 'forwards' })
      }
      // 2. 歌名卡入場
      await enter(430)
      card.style.opacity = ''
      card.animate?.([
        { opacity: 0, transform: 'translateY(16px) scale(0.98)', letterSpacing: '0.5em' },
        { opacity: 1, transform: 'none', letterSpacing: '0.16em' },
      ], { duration: 520, easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'forwards' })
      await enter(520)
    }
    if (cancelled) return false
    for (const animation of el.getAnimations({ subtree: true })) animation.finish()
    ready = true
    prompt.hidden = false
    el.dataset.ready = 'true'
    if (!reduced) prompt.animate([{ opacity: 1 }, { opacity: 0.45 }, { opacity: 1 }],
      { duration: 2400, iterations: Infinity, easing: 'ease-in-out' })
    await input
    delete el.dataset.ready
    if (cancelled) return false
    if (reduced) {
      card.style.opacity = '0'
      go.style.opacity = '1'
      return await wait(300)
    }
    card.animate?.([{ opacity: 1 }, { opacity: 0, transform: 'scale(1.03)' }], { duration: 200, fill: 'forwards' })
    // 3. 「起」落下，演奏開始
    await wait(160)
    go.style.opacity = ''
    go.animate?.([
      { opacity: 0, transform: 'scale(1.7) rotate(-5deg)' },
      { opacity: 1, transform: 'scale(1) rotate(-3deg)', offset: 0.35 },
      { opacity: 1, transform: 'scale(1.02) rotate(-3deg)', offset: 0.75 },
      { opacity: 0, transform: 'scale(1.18) rotate(-3deg)' },
    ], { duration: 560, easing: 'ease-out', fill: 'forwards' })
    return await wait(300)
  } finally {
    // 開始演奏的同時，演出層用 0.35 秒淡去，不擋住第一個音符。
    el.style.pointerEvents = 'none'
    const out = el.animate?.([{ opacity: 1 }, { opacity: 0 }], { duration: cancelled ? 120 : 350, fill: 'forwards' })
    local.abort()
    signal.removeEventListener('abort', done)
    if (out) { out.onfinish = () => el.remove(); out.oncancel = () => el.remove() } else el.remove()
  }
}

/** 收尾：舞台墨散；全連或全完美時先蓋章。回傳後該顯示結算。 */
export async function playOutro(clear: 'fullCombo' | 'allPerfect' | null, signal: AbortSignal, thud?: () => void): Promise<{ stamped: boolean }> {
  if (signal.aborted) return { stamped: false }
  const reduced = reducedMotion()
  const local = new AbortController()
  const done = () => local.abort()
  signal.addEventListener('abort', done, { once: true })
  const skipped = skipper(local.signal)
  const wait = sleeper(() => skipped() || signal.aborted)
  const body = document.body
  let stamp: HTMLElement | undefined
  let stamped = false
  try {
    body.classList.add('outro')
    await wait(reduced ? 150 : 650)
    if (clear && !skipped() && !signal.aborted) {
      stamp = document.createElement('div')
      stamp.className = 'outro-stamp'
      stamp.innerHTML = stampHtml(clear, 'os-img')
      body.append(stamp)
      stamped = true
      if (!reduced) stamp.firstElementChild?.animate?.([
        { opacity: 0, transform: 'scale(2.6) rotate(-9deg)' },
        { opacity: 1, transform: 'scale(1) rotate(-3deg)', offset: 0.28 },
        { transform: 'scale(1.03) rotate(-3deg)', offset: 0.4 },
        { opacity: 1, transform: 'scale(1) rotate(-3deg)' },
      ], { duration: 1500, easing: 'ease-out', fill: 'forwards' })
      // 印章落下的瞬間（約 0.28 的位置）一聲悶響
      if (await wait(reduced ? 0 : 420)) thud?.()
      await wait(reduced ? 700 : 1050)
    }
  } finally {
    // 'outro' 類別留著，讓舞台在結算框後面維持淡去；換畫面時由 main.ts 清掉。
    local.abort()
    signal.removeEventListener('abort', done)
    if (stamp) {
      const out = stamp.animate?.([{ opacity: 1 }, { opacity: 0 }], { duration: 350, fill: 'forwards' })
      if (out) { out.onfinish = () => stamp!.remove(); out.oncancel = () => stamp!.remove() } else stamp.remove()
    }
  }
  return { stamped }
}
