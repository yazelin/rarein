import { SongClock } from '../audio/clock'
import { drumLoop } from '../audio/metronome'
import { practiceChart, suggestOffset } from '../core/calibrate'
import { DEFAULT_KEYS, NUMPAD_KEYS, rebind } from '../input/keymap'
import { applyPaper } from '../render/ink/paper'
import { applyArt } from '../ui/art'
import { HitSound } from '../audio/hitsound'
import { saveSettings, type Settings } from '../settings'
import { back, button } from './select'
import { rendererFor, session } from './session'

const bpm = 120
const beat = 60 / bpm
const bars = 4
const positions = ['上', '右上', '右', '右下', '下', '左下', '左', '左上', '中央']

export async function practice(root: HTMLElement, canvas: HTMLCanvasElement, ctx: AudioContext,
  settings: Settings, storage: Storage | null, signal: AbortSignal, device: keyof Settings['offset']) {
  const app = await rendererFor(canvas)
  if (signal.aborted) return
  const save = () => saveSettings(storage, settings)
  root.innerHTML = `
    <style>
      #practice .legend { margin: 4px 0 10px; font-size: 13px; line-height: 1.6; opacity: 0.8 }
      canvas.playing { width: calc(100% - 360px) !important; height: 100% !important }
      #practice { position: fixed; right: 0; width: 360px; height: 100%; overflow: auto;
        box-sizing: border-box; padding: 8px 16px 84px; font: 16px/1.6 system-ui }
      #practice button { padding: 6px 9px; margin: 2px; font: inherit }
      #practice h2 { margin: 8px 0; font-size: 20px }
      #practice label { display: block; margin: 8px 0 }
      #practice input { vertical-align: middle; width: 44% }
      #practice input[type=checkbox] { width: auto; margin-right: 8px }
      #sound input[type=range] { width: 40% }
      #keys { display: grid; grid-template-columns: repeat(3, 1fr) }
      #keys button { overflow-wrap: anywhere; padding: 5px 0 }
      #spread { height: 32px; display: flex; align-items: end; background:
        linear-gradient(to right, transparent 49.7%, currentColor 50%, transparent 50.3%), #8882 }
      #spread i { flex: 1; background: #d84933 }
      @media (max-width: 740px) and (orientation: portrait) {
        canvas.playing { width: 100% !important; height: 46% !important }
        #practice { width: 100%; bottom: 0; height: 54% }
      }
      @media (max-width: 740px) and (orientation: landscape) {
        canvas.playing { width: 50% !important }
        #practice { width: 50% }
      }
    </style>
    <section id="practice">
      <h2>練習與設定</h2>
      <div id="actions"></div>
      <p id="hit" aria-live="polite">按鍵或點扇形試按</p>
      <p class="legend">判定點是中央的圓圈與八個角上的小圈，旁邊標出對應的鍵。音符落在小圈的那一瞬間按下就是準拍；下方分布圖偏左代表按早了，偏右代表按晚了。</p>
      <div id="tempo"></div>
      <div id="spread" aria-label="早晚分布"></div>
      <div>早 250 毫秒　　準拍　　晚 250 毫秒</div>
      <div id="summary"></div>
      <div id="offsets"></div>
      <div id="sound"><h2>音效與演出</h2></div>
      <div id="bindings" hidden><h2>換鍵</h2><div id="prompt"></div><div id="keys"></div></div>
    </section>`
  const get = (id: string) => root.querySelector<HTMLElement>('#' + id)!
  const clock = new SongClock(ctx, drumLoop(ctx, beat, bars), true)
  const chart = { song: 'practice', level: 'hard' as const, notes: practiceChart(bpm, bars) }
  const samples = { keyboard: [] as number[], touch: [] as number[] }
  const toggle = button('跟拍練習（120 BPM）', () => {
    if (clock.playing) {
      pausePlayback()
    } else {
      void ctx.resume()
      clock.play()
      toggle.textContent = '暫停跟拍'
    }
  })
  function paused() { toggle.textContent = '繼續跟拍' }
  get('tempo').append(toggle)
  const keyName = (lane: number) => settings.keys[lane].replace(/^Key/, '')
  const sound = new HitSound(ctx, () => settings.hitVolume)
  const { stage, pausePlayback } = session(app, canvas, clock, chart, settings, signal, device, paused, undefined, {
    down(lane, source, time) {
      device = source
      let text = positions[lane] + '　' + keyName(lane)
      if (time !== undefined) {
        // 以原始鼓點為準，套用建議值後再測也不會重複扣除偏移。
        const delta = Math.round((time - Math.round(time / beat) * beat) * 1000)
        samples[device].push(delta)
        text += delta === 0 ? '　準拍' : '　' + (delta > 0 ? '晚' : '早') + Math.abs(delta) + ' 毫秒'
      }
      get('hit').textContent = text
      refresh()
    },
  }, undefined, sound)
  stage.setKeyHints(Array.from({ length: 9 }, (_, lane) => keyName(lane)))
  app.start()
  const theme = button('切換主題', () => {
    settings.theme = settings.theme === 'dark' ? 'light' : 'dark'
    document.documentElement.style.colorScheme = settings.theme
    applyPaper(settings.theme)
    void applyArt(settings.theme)
    stage.setTheme(settings.theme)
    save()
  })
  get('actions').append(back(), theme, button('操作教學', () => { location.hash = '#/tutorial' }, 'quiet'))

  const suggestion = () => Math.max(-200, Math.min(200, suggestOffset(samples[device])))
  const apply = button('套用建議值', () => {
    settings.offset[device].judge = suggestion()
    save()
    refresh()
  })
  get('offsets').append(apply)
  const sliders = (['judge', 'visual'] as const).map(field => {
    const label = document.createElement('label')
    const range = document.createElement('input')
    Object.assign(range, { type: 'range', min: '-200', max: '200', step: '1' })
    const output = document.createElement('output')
    label.append(field === 'judge' ? '判定偏移' : '畫面偏移', range, output)
    get('offsets').append(label)
    range.oninput = () => {
      settings.offset[device][field] = range.valueAsNumber
      save()
      refresh()
    }
    return () => {
      range.value = String(settings.offset[device][field])
      output.value = range.value + ' 毫秒'
    }
  })
  // 打擊音效音量與演出開關：記在設定裡，遊玩時共用。
  {
    const label = document.createElement('label')
    const range = document.createElement('input')
    Object.assign(range, { type: 'range', min: '0', max: '100', step: '1', value: String(Math.round(settings.hitVolume * 100)) })
    range.setAttribute('aria-label', '打擊音效音量')
    const output = document.createElement('output')
    const show = () => { output.value = range.value + '％' }
    show()
    range.oninput = () => { settings.hitVolume = range.valueAsNumber / 100; show(); save() }
    range.onchange = () => { void ctx.resume(); sound.hit(0, 'perfect') }
    label.append('打擊音效音量', range, output)
    const cinematic = document.createElement('label')
    const box = document.createElement('input')
    Object.assign(box, { type: 'checkbox', checked: settings.cinematic })
    box.onchange = () => { settings.cinematic = box.checked; save() }
    cinematic.append(box, '開場與結算演出（可隨時按鍵略過）')
    get('sound').append(label, cinematic)
  }
  function refresh() {
    const list = samples[device]
    const bins = Array<number>(51).fill(0)
    for (const delta of list) bins[Math.round(delta / 10) + 25]++
    const peak = Math.max(1, ...bins)
    get('spread').replaceChildren(...bins.map(count => {
      const bar = document.createElement('i')
      bar.style.height = count / peak * 100 + '%'
      return bar
    }))
    apply.disabled = list.length < 8
    get('summary').textContent = (device === 'touch' ? '觸控' : '鍵盤') + '　' + list.length +
      ' 筆　' + (apply.disabled ? '滿 8 筆後提供建議' : '建議 ' + suggestion() + ' 毫秒')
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
