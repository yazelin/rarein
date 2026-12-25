import { playIntro } from '../ui/cinema'
import { SongClock } from '../audio/clock'
import { drumLoop } from '../audio/metronome'
import { barPosition, calibrationChart, CALIBRATION_RANGE, offsetStats, rawDelta, SUGGEST_MIN } from '../core/calibrate'
import { grade, WINDOWS } from '../core/judge'
import { DEFAULT_KEYS, NUMPAD_KEYS, rebind } from '../input/keymap'
import { DEMO_BPM, DEMO_EVENTS, DEMO_LINE, DEMO_LOOP, DEMO_NOTES } from '../core/settingsDemo'
import { phraseGlyphs } from '../core/lexicon'
import type { JudgeEvent } from '../core/judge'
import type { Backdrop, Energy } from '../render/backdrop'
import { NO_BEAT } from '../render/beat'
import { applyPaper } from '../render/ink/paper'
import { applyArt } from '../ui/art'
import { HitSound } from '../audio/hitsound'
import { volumeControl } from '../ui/volume'
import { approachSeconds, JUDGE_TEXT_NAMES, JUDGE_TEXTS, MOTION_NAMES, motionScale, MOTIONS, NOTE_SIZE_NAMES, NOTE_SIZES, NOTE_STYLES, NOTE_STYLE_NAMES, NOTE_SPEED_MAX, NOTE_SPEED_MIN, saveSettings, type Settings } from '../settings'
import { back, button } from './select'
import { rendererFor, session, visualTime } from './session'

const bpm = 120
const beat = 60 / bpm
const bars = 4
const positions = ['上', '右上', '右', '右下', '下', '左下', '左', '左上', '中央']
type Device = keyof Settings['offset']
const deviceName: Record<Device, string> = { keyboard: '鍵盤', touch: '觸控' }
/** 示範段落給背景層的能量資料：每拍一下鼓，墨圈才會跟著拍子動。 */
const DEMO_ENERGY: Energy = { fps: 1, bpm: DEMO_BPM, offset: 0, duration: DEMO_LOOP,
  low: Array(DEMO_LOOP).fill(0.5), full: Array(DEMO_LOOP).fill(0.6), vocal: Array(DEMO_LOOP).fill(0.4),
  drums: Array.from({ length: DEMO_LOOP * DEMO_BPM / 60 }, (_, i) => [i * 60 / DEMO_BPM, i % 4 ? 0.4 : 0.8]),
  sections: [{ from: 0, to: DEMO_LOOP, kind: 'verse' }] }
const signed = (ms: number) => (ms > 0 ? '+' : '') + ms

export async function practice(root: HTMLElement, canvas: HTMLCanvasElement, ctx: AudioContext,
  settings: Settings, storage: Storage | null, signal: AbortSignal, device: Device, backdrop?: Backdrop) {
  const app = await rendererFor(canvas)
  if (signal.aborted) return
  if (settings.cinematic) {
    root.replaceChildren()
    const started = await playIntro(null, signal)
    if (signal.aborted) return
    if (!started) { location.hash = '#/'; return }
  }
  const save = () => saveSettings(storage, settings)
  root.innerHTML = `
    <style>
      canvas.playing { width: calc(100% - 360px) !important; height: 100% !important }
      #practice { position: fixed; right: 0; width: 360px; height: 100%; overflow: auto;
        box-sizing: border-box; padding: calc(8px + var(--safe-top-right, 0px)) 16px 84px; font: 16px/1.6 system-ui }
      #practice button { padding: 6px 9px; margin: 2px; font: inherit }
      #practice h2 { margin: 8px 0; font-size: 20px }
      #practice label { display: block; margin: 8px 0 }
      #practice input { vertical-align: middle; width: 44% }
      #practice input[type=checkbox] { width: auto; margin-right: 8px }
      #sound input[type=range] { width: 40% }
      #practice .choice { margin: 8px 0 } #practice .choice > span { margin-right: 6px }
      #practice .choice button[aria-pressed=true]::before { background: color-mix(in srgb, var(--red) 22%, transparent) }
      #display input[type=range] { width: 40% }
      #display output { margin-left: 6px; font-variant-numeric: tabular-nums }
      .demo-lyric { position: fixed; z-index: 2; margin: 0; pointer-events: none; font: 700 clamp(15px, 2.2vw, 22px)/1.4 var(--serif);
        letter-spacing: 0.1em; color: var(--ink); text-shadow: 0 0 6px var(--paper), 0 0 14px var(--paper); opacity: 0.92 }
      #keys { display: grid; grid-template-columns: repeat(3, 1fr) }
      #keys button { overflow-wrap: anywhere; padding: 5px 0 }
      @media (max-width: 740px) and (orientation: portrait) {
        canvas.playing { width: 100% !important; height: 46% !important }
        #practice { width: 100%; bottom: 0; height: 54%; padding-top: 8px }
      }
      @media (max-width: 740px) and (orientation: landscape) {
        canvas.playing { width: 50% !important }
        #practice { width: 50% }
      }
    </style>
    <section id="practice">
      <h2>練習與設定</h2>
      <div id="actions"></div>
      <h2>校準</h2>
      <p id="target" class="legend"></p>
      <div id="devsel" class="seg" role="group" aria-label="調整哪一份偏移"></div>
      <div id="tabs" class="seg" role="group" aria-label="校準步驟"></div>
      <div id="stage-judge">
        <p class="legend">音符照正常速度飛向判定點（角上的小圈、中央的圓）。聽著鼓聲，在音符碰到小圈的瞬間按下；手機直接點扇形。</p>
        <p id="hit" aria-live="polite">按鍵或點扇形試按</p>
        <div id="judgebar" class="cbar" aria-label="早晚分布" data-mean="" data-count="0"></div>
        <div class="cbar-scale"><span>早 ${CALIBRATION_RANGE} 毫秒</span><span>準</span><span>晚 ${CALIBRATION_RANGE} 毫秒</span></div>
        <p id="summary" aria-live="polite"></p>
        <div id="judge-actions"></div>
        <div id="judge-slider"></div>
      </div>
      <div id="stage-visual" hidden>
        <p class="legend">這一步不用按鍵。看音符碰到判定點的瞬間，和聽到鼓聲是不是同時。不同時就調整，直到對上。</p>
        <p class="legend">音符比鼓聲晚碰到：往左調，音符提早。音符比鼓聲早碰到：往右調，音符延後。</p>
        <div id="visual-slider"></div>
        <p class="legend">也可以按鍵盤的左右鍵微調，按住 Shift 一次調 10 毫秒。</p>
      </div>
      <div id="sound"><h2>音效與演出</h2></div>
      <div id="display"><h2>顯示與聲音</h2></div>
      <p class="demo-lyric" data-role="demo-lyric" hidden>歌詞會顯示在這裡</p>
      <div id="bindings" hidden><h2>換鍵</h2><div id="prompt"></div><div id="keys"></div></div>
    </section>`
  const get = (id: string) => root.querySelector<HTMLElement>('#' + id)!
  const clock = new SongClock(ctx, drumLoop(ctx, beat, bars), true)
  const calibration = calibrationChart(bpm, bars)
  const chart = { song: 'practice', level: 'hard' as const, notes: calibration }
  const samples = { keyboard: [] as number[], touch: [] as number[] }
  let mode: 'judge' | 'visual' = 'judge'
  let notice = ''
  /** 示範中：環上自動演奏一段，顯示設定改了當場看得到；校準暫停收樣本。 */
  let demo = false
  let demoCursor = 0, demoLoop = 0, demoLineShown = false
  const keyName = (lane: number) => settings.keys[lane].replace(/^Key/, '')
  const sound = new HitSound(ctx, () => settings.hitVolume)
  const gradeOf = (ms: number) => grade(ms / 1000)
  const live = session(app, canvas, clock, chart, settings, signal, device, () => { toggle.textContent = '繼續' }, (stage, time) => {
    if (demo) { demoFrame(time); return }
    // 畫面偏移：不判定，音符到達判定點的瞬間（畫面時間）閃一下，和鼓聲比對。
    if (mode === 'visual') {
      if (time < lastView - 1) flashed = 0
      while (flashed < chart.notes.length && chart.notes[flashed].t <= time) {
        const note = chart.notes[flashed++]
        if (time - note.t < 0.25) stage.flash(note.lane, 'perfect')
      }
    } else flashed = chart.notes.filter(n => n.t <= time).length
    lastView = time
  }, {
    silent: true,
    get idle() { return mode === 'visual' && !demo },
    get auto() { return demo },
    judged(event, via) { if (demo) demoSound(event, via) },
    down(lane, source, time) {
      setDevice(source)
      sound.hit(lane, 'perfect')
      if (demo) {
        get('hit').textContent = '示範中，按鍵不列入校準。'
        return
      }
      let text = positions[lane] + '　' + keyName(lane)
      if (time !== undefined && mode === 'judge') {
        const raw = rawDelta(time, beat)
        samples[device].push(raw)
        if (samples[device].length > 64) samples[device].shift()
        const shown = raw - settings.offset[device].judge
        live.stage.flash(lane, gradeOf(shown))
        notice = ''
        text += shown === 0 ? '　準拍' : '　' + (shown > 0 ? '晚' : '早') + Math.abs(shown) + ' 毫秒'
      }
      get('hit').textContent = text
      refresh()
    },
  }, undefined, sound)
  let flashed = 0, lastView = 0
  const { stage, pausePlayback } = live
  const toggle = button('暫停', () => {
    if (clock.playing) pausePlayback()
    else { void ctx.resume(); clock.play(); toggle.textContent = '暫停' }
  })
  // 角上的按鍵字母照設定：取消勾選、換鍵都當場反映在試按的環上。
  const applyHints = () => stage.setKeyHints(settings.keyHints ? Array.from({ length: 9 }, (_, lane) => keyName(lane)) : null)
  applyHints()
  const lyric = root.querySelector<HTMLElement>('.demo-lyric')!
  /** 示範的歌詞：左側空間夠就放墨環左邊（跟遊玩時一樣），不夠就放中央圈下方，避開各角的判定字。 */
  function placeDemo() {
    if (!demo) return
    const { left, top, width, height } = canvas.getBoundingClientRect()
    const { cx, cy, radius } = stage.size
    backdrop?.layout(innerWidth, innerHeight, left + cx, top + cy, radius)
    const gap = cx - radius * 1.2 - 16
    const beside = gap >= 100
    Object.assign(lyric.style, beside
      ? { left: left + 16 + 'px', top: top + height * 0.3 + 'px', width: Math.min(gap, 260) + 'px', textAlign: 'left' }
      : { left: left + width / 2 - radius * 0.6 + 'px', top: top + cy + radius * 0.19 + 'px', width: radius * 1.2 + 'px', textAlign: 'center' })
  }
  window.addEventListener('resize', placeDemo, { signal })
  /** 每幀照目前設定套用，再替玩家按放。 */
  function demoFrame(time: number) {
    const fade = settings.backgroundFade
    const motion = motionScale(settings.motion) * (1 - fade)
    stage.setLive(!!backdrop?.active)
    stage.judgeText = settings.judgeText
    stage.setBackgroundFade(fade)
    backdrop?.setStrength(1 - fade)
    backdrop?.setMotion(motion)
    if (backdrop) stage.setBeat(backdrop.beatAt(time), motion)
    const now = clock.sample()
    if (now.loopIndex !== demoLoop) { demoLoop = now.loopIndex; demoCursor = 0; demoLineShown = false }
    const at = now.time - settings.offset[device].judge / 1000
    while (demoCursor < DEMO_EVENTS.length && DEMO_EVENTS[demoCursor].t <= at) {
      const e = DEMO_EVENTS[demoCursor++]
      live.feed(e.on ? 'press' : 'release', e.lane, e.t)
    }
    if (!demoLineShown && time >= DEMO_LINE.end) {
      demoLineShown = true
      if (settings.lyrics) stage.showLineGlyph(phraseGlyphs(DEMO_LINE.syllables))
    }
  }
  /** 示範的音效跟遊玩時同一套規則，漏打照「漏打音效」設定。 */
  function demoSound({ note, grade }: JudgeEvent, via: 'press' | 'release' | 'tick') {
    if (via === 'press') {
      sound.hit(note.lane, grade)
      if (note.type === 'hold' && grade !== 'miss') sound.holdStart(note.lane)
      return
    }
    if (via === 'tick' && grade === 'miss' && settings.missSound) sound.hit(note.lane, 'miss')
    if (note.type === 'hold') sound.holdEnd(note.lane, grade !== 'miss')
  }
  const demoButton = button('看示範', () => setDemo(!demo), 'quiet')
  demoButton.id = 'demo'
  function setDemo(on: boolean) {
    if (on !== demo) {
      demo = on
      demoButton.textContent = on ? '回到校準' : '看示範'
      demoButton.setAttribute('aria-pressed', String(on))
      chart.notes = on ? DEMO_NOTES : calibration
      demoCursor = demoLoop = 0
      demoLineShown = false
      if (backdrop) {
        backdrop.energy = on ? DEMO_ENERGY : undefined
        backdrop.source = on ? () => clock.playing ? visualTime(clock.time, settings, device) : null : null
        backdrop.setVisible(on)
      }
      if (!on) {
        stage.setLive(false)
        stage.setBeat(NO_BEAT)
        stage.setBackgroundFade(0)
        stage.judgeText = 'all'
      }
      get('hit').textContent = on ? '示範中，按鍵不列入校準。' : '按鍵或點扇形試按'
      placeDemo()
      clock.play(0)
      live.reset()
    } else if (on && !clock.playing) clock.play()
    toggle.textContent = '暫停'
    void ctx.resume()
    lyric.hidden = !demo || !settings.lyrics
  }
  signal.addEventListener('abort', () => {
    if (!demo || !backdrop) return
    backdrop.energy = undefined
    backdrop.source = null
  }, { once: true })
  app.start()
  void ctx.resume()
  if (document.hidden) toggle.textContent = '繼續'
  else clock.play()
  const theme = button('切換主題', () => {
    settings.theme = settings.theme === 'dark' ? 'light' : 'dark'
    document.documentElement.style.colorScheme = settings.theme
    applyPaper(settings.theme)
    void applyArt(settings.theme)
    stage.setTheme(settings.theme)
    backdrop?.setTheme(settings.theme)
    save()
  })
  get('actions').append(back(), theme, toggle, button('操作教學', () => { location.hash = '#/tutorial' }, 'quiet'))

  // 調整哪一份偏移：最後一次輸入的方式，也可以手動選。
  function setDevice(next: Device) {
    if (next === device) return
    device = next
    live.useDevice(next)
    refresh()
  }
  const devButtons = (['keyboard', 'touch'] as const).map(d => {
    const b = button(deviceName[d], () => setDevice(d), 'quiet')
    b.dataset.device = d
    return b
  })
  get('devsel').append(...devButtons)
  const tabs = ([['judge', '① 判定偏移'], ['visual', '② 畫面偏移']] as const).map(([id, name]) => {
    const b = button(name, () => { mode = id; if (demo) setDemo(false); refresh() }, 'quiet')
    b.dataset.mode = id
    return b
  })
  get('tabs').append(...tabs)

  const suggestion = () => offsetStats(samples[device], settings.offset[device].judge).suggestion
  const apply = button('套用建議值', () => {
    const value = suggestion()
    if (value === null) return
    settings.offset[device].judge = value
    samples[device] = []
    notice = `已套用 ${signed(value)} 毫秒。再按一輪，刻度回到中線就準了。`
    save()
    refresh()
  })
  const clear = button('清除紀錄', () => { samples[device] = []; notice = ''; refresh() }, 'quiet')
  get('judge-actions').append(apply, clear)
  /** 滑桿加減鈕與數字，判定偏移與畫面偏移共用。 */
  function slider(field: 'judge' | 'visual', host: HTMLElement) {
    const label = document.createElement('label')
    const range = document.createElement('input')
    Object.assign(range, { type: 'range', min: '-200', max: '200', step: '1' })
    range.setAttribute('aria-label', field === 'judge' ? '判定偏移' : '畫面偏移')
    const output = document.createElement('output')
    const set = (ms: number) => {
      settings.offset[device][field] = Math.max(-200, Math.min(200, ms))
      save()
      refresh()
    }
    range.oninput = () => set(range.valueAsNumber)
    const less = button('－', () => set(settings.offset[device][field] - 1), 'quiet')
    const more = button('＋', () => set(settings.offset[device][field] + 1), 'quiet')
    less.setAttribute('aria-label', field === 'judge' ? '判定偏移減 1 毫秒' : '音符提早 1 毫秒')
    more.setAttribute('aria-label', field === 'judge' ? '判定偏移加 1 毫秒' : '音符延後 1 毫秒')
    const zero = button('歸零', () => set(0), 'quiet')
    label.append(field === 'judge' ? '判定偏移' : '畫面偏移', range, output)
    host.append(label, less, more, zero)
    return () => {
      const ms = settings.offset[device][field]
      range.value = String(ms)
      output.value = field === 'judge' ? signed(ms) + ' 毫秒' : signed(ms) + ' 毫秒' + (ms < 0 ? '（音符提早）' : ms > 0 ? '（音符延後）' : '')
    }
  }
  const sliders = [slider('judge', get('judge-slider')), slider('visual', get('visual-slider'))]
  window.addEventListener('keydown', e => {
    if (demo || mode !== 'visual' || (e.code !== 'ArrowLeft' && e.code !== 'ArrowRight')) return
    if (e.target instanceof HTMLInputElement && e.target.type === 'range') return
    e.preventDefault()
    const step = (e.shiftKey ? 10 : 1) * (e.code === 'ArrowLeft' ? -1 : 1)
    settings.offset[device].visual = Math.max(-200, Math.min(200, settings.offset[device].visual + step))
    save()
    refresh()
  }, { signal })
  // 打擊音效音量、演出開關與畫面律動：記在設定裡，遊玩時共用。
  {
    const label = volumeControl(settings, save, () => { void ctx.resume(); sound.hit(0, 'perfect') })
    const cinematic = document.createElement('label')
    const box = document.createElement('input')
    Object.assign(box, { type: 'checkbox', checked: settings.cinematic })
    box.onchange = () => { settings.cinematic = box.checked; save() }
    cinematic.append(box, '開場與結算演出（按鍵開始演奏）')
    // 畫面律動：拍點上墨圈與判定點的脈動、連段里程碑甩墨。
    const motion = choice('畫面律動', MOTIONS, MOTION_NAMES, () => settings.motion, m => { settings.motion = m; setDemo(true) })
    motion.classList.add('motion')
    get('sound').append(label, cinematic, motion)
  }
  /** 一排互斥的選項按鈕（畫面律動、音符大小、判定字共用）。 */
  function choice<T extends string>(name: string, options: readonly T[], names: Record<T, string>, current: () => T, pick: (value: T) => void) {
    const group = document.createElement('div')
    group.className = 'choice'
    group.setAttribute('role', 'group')
    group.setAttribute('aria-label', name)
    const buttons = options.map(value => {
      const b = button(names[value], () => {
        pick(value)
        save()
        buttons.forEach(c => c.setAttribute('aria-pressed', String(c === b)))
      }, 'quiet')
      b.setAttribute('aria-pressed', String(current() === value))
      b.setAttribute('aria-label', name + names[value])
      return b
    })
    group.append(Object.assign(document.createElement('span'), { textContent: name }), ...buttons)
    return group
  }
  /** 開關（核取方塊），改了立刻存檔。 */
  function toggleBox(text: string, current: () => boolean, pick: (on: boolean) => void) {
    const label = document.createElement('label')
    const box = document.createElement('input')
    Object.assign(box, { type: 'checkbox', checked: current() })
    box.onchange = () => { pick(box.checked); save() }
    label.append(box, text)
    return label
  }
  /** 滑桿＋數字，改了立刻存檔。 */
  function rangeField(text: string, min: number, max: number, step: number, current: () => number, pick: (value: number) => void, show: (value: number) => string) {
    const label = document.createElement('label')
    const range = document.createElement('input')
    Object.assign(range, { type: 'range', min: String(min), max: String(max), step: String(step), value: String(current()) })
    range.setAttribute('aria-label', text)
    const output = document.createElement('output')
    output.value = show(current())
    range.oninput = () => { pick(range.valueAsNumber); output.value = show(range.valueAsNumber); save() }
    label.append(text, range, output)
    return label
  }
  // 顯示與聲音：改任何一項就切到示範，左邊的環當場照新設定演奏。
  const shown = <T>(apply: (value: T) => void) => (value: T) => { apply(value); setDemo(true) }
  const demoHint = document.createElement('p')
  demoHint.className = 'legend'
  demoHint.textContent = '改任何一項，墨環會自動演奏一段給你看。其中一顆固定漏打，用來比較判定字與漏打音效。'
  get('display').append(demoButton, demoHint,
    toggleBox('漏打音效（音符沒按就滑過時的低沉失誤音）', () => settings.missSound, shown(on => {
      settings.missSound = on
      // 打開時先出一聲，不必等示範輪到漏打那一顆。
      if (on) sound.hit(4, 'miss')
    })),
    choice('音符大小', NOTE_SIZES, NOTE_SIZE_NAMES, () => settings.noteSize, shown(v => { settings.noteSize = v })),
    rangeField('音符速度', NOTE_SPEED_MIN, NOTE_SPEED_MAX, 1, () => settings.noteSpeed, shown(v => { settings.noteSpeed = v }),
      v => `${v}　${approachSeconds(v).toFixed(1)} 秒`),
    choice('音符樣式', NOTE_STYLES, NOTE_STYLE_NAMES, () => settings.noteStyle, shown(v => { settings.noteStyle = v })),
    toggleBox('快到拍點時音符變金色', () => settings.noteNear, shown(on => { settings.noteNear = on })),
    toggleBox('角上顯示按鍵字母（觸控時不顯示）', () => settings.keyHints, shown(on => { settings.keyHints = on; applyHints() })),
    rangeField('背景淡化', 0, 100, 10, () => Math.round(settings.backgroundFade * 100), shown(v => { settings.backgroundFade = v / 100 }), v => v + '％'),
    choice('判定字', JUDGE_TEXTS, JUDGE_TEXT_NAMES, () => settings.judgeText, shown(v => { settings.judgeText = v })),
    toggleBox('顯示歌詞', () => settings.lyrics, shown(on => { settings.lyrics = on })),
  )
  function refresh() {
    get('stage-judge').hidden = mode !== 'judge'
    get('stage-visual').hidden = mode !== 'visual'
    tabs.forEach(t => t.setAttribute('aria-pressed', String(t.dataset.mode === mode)))
    devButtons.forEach(b => b.setAttribute('aria-pressed', String(b.dataset.device === device)))
    get('target').innerHTML = `目前調的是「<b>${deviceName[device]}</b>」這一份偏移。鍵盤與觸控各一份，按鍵或點畫面會自動切換。`
    const list = samples[device]
    const current = settings.offset[device].judge
    const { shown, mean, suggestion } = offsetStats(list, current)
    const bar = get('judgebar')
    const ticks = shown.map((delta, i) => {
      const tick = document.createElement('i')
      tick.style.left = barPosition(delta) + '%'
      tick.dataset.grade = gradeOf(delta)
      if (i === shown.length - 1) tick.className = 'last'
      return tick
    })
    const pointer = document.createElement('b')
    pointer.className = 'mean'
    pointer.hidden = mean === null
    if (mean !== null) pointer.style.left = barPosition(mean) + '%'
    bar.replaceChildren(...(['good', 'great', 'perfect'] as const).map(g => {
      const band = document.createElement('s')
      band.dataset.grade = g
      band.style.width = WINDOWS[g] * 1000 / CALIBRATION_RANGE * 100 + '%'
      return band
    }), ...ticks, pointer)
    bar.dataset.mean = mean === null ? '' : String(mean)
    bar.dataset.count = String(list.length)
    apply.disabled = suggestion === null
    const lead = deviceName[device] + '　' + list.length + ' 筆　'
    if (notice && !list.length) get('summary').textContent = notice
    else if (mean === null) get('summary').textContent = lead + '按滿 ' + SUGGEST_MIN + ' 下後提供建議'
    else get('summary').textContent = lead + (mean === 0 ? '平均準拍' : '平均' + (mean > 0 ? '晚 ' : '早 ') + Math.abs(mean) + ' 毫秒') +
      (suggestion === null ? '　再按幾下後提供建議' : Math.abs(suggestion - current) <= 5 ? '　目前偏移已經準了' : '　建議 ' + signed(suggestion) + ' 毫秒')
    sliders.forEach(update => update())
  }
  refresh()

  const bindings = get('bindings')
  if (matchMedia('(pointer: coarse)').matches && !matchMedia('(any-pointer: fine)').matches) {
    const toggle = button('顯示換鍵', () => {
      bindings.hidden = false
      toggle.remove()
    })
    bindings.before(toggle)
  } else bindings.hidden = false
  let pending: number | undefined
  function showKeys() {
    get('prompt').textContent = pending === undefined ? '點選位置後按新鍵' :
      positions[pending] + '　請按新鍵（按 Esc 取消）'
    get('keys').replaceChildren(...[7, 0, 1, 6, 8, 2, 5, 4, 3].map(lane =>
      button(positions[lane] + '　' + keyName(lane), () => {
        pending = lane
        showKeys()
      })))
  }
  function setKeys(keys: string[]) {
    settings.keys = [...keys]
    pending = undefined
    save()
    showKeys()
    applyHints()
  }
  bindings.append(button('鍵盤預設', () => setKeys(DEFAULT_KEYS)),
    button('數字鍵盤', () => setKeys(NUMPAD_KEYS)), button('回復預設', () => setKeys(DEFAULT_KEYS)))
  showKeys()
  window.addEventListener('keydown', e => {
    if (pending === undefined) return
    e.preventDefault()
    e.stopImmediatePropagation()
    if (e.repeat || !e.code || e.ctrlKey || e.metaKey || e.altKey) return
    if (e.code === 'Escape') {
      pending = undefined
      showKeys()
    } else setKeys(rebind(settings.keys, pending, e.code))
  }, { capture: true, signal })
}
