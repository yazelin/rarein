/**
 * 開場故事：一卷可以互動的水墨手卷（約 2 分鐘）。「我」是一粒墨：被磨出來、寫進信裡、被雨洗開、順溪入海、
 * 沉進黑潮，最後在八角環右下角寫下墨律。畫面是 lemo 筆刷引擎＋WebGL2 宣紙合成器（lemo/、paper.js），
 * 場景與時間軸在 scenes.js、paint.js。每一段由玩家的動作推進，沒動作時提示墨點乾透就自動往下走。
 *
 * 用法：先 prepareStory() 在背景把場景畫好、烘焙、暖身（切成小段，每段之間讓出畫面），再 playStory() 播放。
 * 遊戲內（mode 'game'）播完或略過時呼叫 onExit，故事這一層淡出，底下的選歌頁跟著淡入；
 * 獨立預覽頁（mode 'standalone'）播完出現「再看一次」。
 */
import { makeEngine } from './paper.js'
import * as SC from './scenes.js'
import './story.css'
import { GATE_HTML } from './gate'

type Engine = NonNullable<ReturnType<typeof makeEngine>>
type Grade = 0 | 1 | 2
type Ev = { kind: 'press' | 'key' | 'move' | 'tap', code?: string, x?: number, y?: number, dx?: number, ts: number }
type Hint = { x: number, y: number, r: number, d?: number, a?: number, kind?: string, len?: number, screen?: boolean, pale?: boolean }
type Dims = { RW: number, RH: number, S: number }

export type StoryOptions = {
  /** 故事這一層要放進哪裡（通常是 document.body）。 */
  host: HTMLElement
  /** 已經解鎖的聲音（遊戲的開始鈕、預覽頁的「點一下開始」）。 */
  ctx: AudioContext
  /** 'game'：播完或略過就呼叫 onExit、淡出；'standalone'：播完出現「再看一次」。 */
  mode: 'game' | 'standalone'
  /** 素材（音效、字型）所在的資料夾網址，結尾帶 /。 */
  base: string
  /** 判定圖所在的資料夾網址，結尾帶 /。 */
  ui: string
  /** 九個鍵（八角從上方順時針，最後是中央），照玩家的鍵位設定。 */
  keys?: string[]
  /** 播完（'done'）或略過（'skip'）。 */
  onExit?: (how: 'done' | 'skip') => void
  /** 音量（0 到 1），例如 Larch 播放器的音量。 */
  volume?: () => number
  /** 測試用：直接跳到最後一段（寫下墨律前），等待時間也縮短。 */
  fast?: boolean
  /** 只畫故事時間 t 的那一格、不播放（截圖工具用）。 */
  still?: number
  signal?: AbortSignal
}

const DEFAULT_KEYS = [...'WEDCXZAQS'].map(c => 'Key' + c)   // 跟遊戲 src/input/keymap.ts 的 DEFAULT_KEYS 一樣
const NUMPAD = ['Numpad8', 'Numpad9', 'Numpad6', 'Numpad3', 'Numpad2', 'Numpad1', 'Numpad4', 'Numpad7']
const WIN = { perfect: 0.045, great: 0.09 }   // 跟遊戲 src/core/judge.ts 的 WINDOWS 一樣：完美 ±45ms、良好 ±90ms
const SFX = ['rain', 'stream', 'birds', 'frogs', 'cicadas', 'brush', 'grind', 'suona', 'waves', 'whale', 'sonar']
const MARK = SC.MARK_K   // 寫下墨律的角：右下角（客體角）

// ---------- 畫布、合成器、畫質（整個頁面共用一份；重看故事不用重烘） ----------
let cv: HTMLCanvasElement | null = null
let eng: Engine | null = null
let quality = Math.min(1.5, devicePixelRatio || 1)
let vw = innerWidth, vh = innerHeight
const D: Dims = { RW: 2, RH: 2, S: 1 }
function resize() {
  if (!eng) return
  vw = innerWidth; vh = innerHeight
  const RW = Math.max(2, Math.round(vw * quality)), RH = Math.max(2, Math.round(vh * quality))
  eng.resize(RW, RH)
  D.RW = RW; D.RH = RH
  // 直式（手機）：照寬度看 820 設計單位（八角環剛好放得下），長卷的鏡頭另外調倍率與焦點；橫式照原本鋪滿
  D.S = RH > RW ? RW / 820 : Math.max(RW / 1920, RH / 1080)
  SC.I.port = RH > RW
}
function engine(): Engine | null {
  if (eng) return eng
  const q = new URLSearchParams(location.search).get('q')
  if (q) quality = +q
  cv = document.createElement('canvas')
  eng = makeEngine(cv) as Engine | null
  if (!eng) return null
  addEventListener('resize', resize)
  resize()
  return eng
}

// ---------- 預載 ----------
const buffers: Record<string, AudioBuffer> = {}
let prepared: Promise<boolean> | null = null
let progress = 0
const progressListeners = new Set<(f: number) => void>()
const setProgress = (f: number) => { progress = Math.max(progress, f); progressListeners.forEach(fn => fn(progress)) }
/** 讓出畫面：等下一格畫完再繼續，準備中的畫面與遊戲的開始畫面都不會卡住。 */
const nextFrame = () => new Promise<void>(r => requestAnimationFrame(() => setTimeout(r, 0)))
let fontsLoaded: Promise<unknown> | null = null
function loadFonts(base: string) {
  return fontsLoaded ??= Promise.all([['Iansui', 'iansui-story'], ['UKaiLetter', 'ukai-letter'], ['InkReisho', 'reisho-story']].map(async ([family, file]) => {
    const face = new FontFace(family, `url(${base}fonts/${file}.woff2)`, { display: 'block' })
    document.fonts.add(face)
    try { await face.load() } catch { /* 字型載不到就用後備字型 */ }
  }))
}
const WARM = [11, 20, 30, 34, 38, 42, 46, 50, 54, 58, 62, 66, 70, 75]
function warmFrame(t: number) { const I = SC.I; I.rt = I.ct = t; eng!.frame({ ...SC.frame(t, D, 0), S: D.S }) }
// 只在玩家動作後才出現的層（提示墨點、聲納、最後的墨律）也先建一次，播放時第一次出現不用新開畫布
const EXTRAS: Array<[number, () => void]> = [
  [3, () => { SC.I.hint = { x: 560, y: 800, r: 20, d: 0.3, a: 1 } }],
  [29, () => { SC.I.hint = { x: 9492, y: 284, r: 16, d: 0.3, a: 1, kind: 'swipe', len: 330 } }],
  [52, () => { SC.I.hint = null; SC.I.sonar = [{ x: 3000, y: 1900, t: 52 }] }],
  [68.4, () => { SC.I.sonar = []; const [x, y] = markHintAt(); SC.I.hint = { x, y, r: 18, d: 0.3, a: 1, screen: true, pale: true }; SC.I.firstT = 67.4 }]]
function markHintAt(): [number, number] {
  const [x, y] = SC.cornerPos(MARK), c = SC.RINGC.c, d = Math.hypot(x - c[0], y - c[1])
  return [x - (x - c[0]) / d * 30, y - (y - c[1]) / d * 30]
}

/** 預載每一步花多久（只記超過 30ms 的，除錯用）。 */
export const PREP_PROF: Array<[string, number, number]> = []
const prof = (kind: string, i: number, s0: number) => { const d = performance.now() - s0; if (d > 30) PREP_PROF.push([kind, i, Math.round(d)]) }
if (import.meta.env.DEV) Object.assign(window, { __prepProf: PREP_PROF })
/**
 * 在背景把故事準備好：字型、場景（一小步一小步畫）、烘焙、暖身、音效解碼。
 * 每段工作控制在十幾毫秒內，做完一段就讓出畫面。可以重複呼叫，只會做一次。回傳 false 表示這台裝置不支援 WebGL2。
 */
export function prepareStory(base: string, onProgress?: (f: number) => void): Promise<boolean> {
  if (onProgress) { progressListeners.add(onProgress); onProgress(progress) }
  return prepared ??= (async () => {
    await nextFrame()
    let s0 = performance.now()
    const e = engine()
    prof('engine', 0, s0)
    if (!e) return false
    const audio = loadAudio(base)
    const audio0 = performance.now()
    while (e.pending() && performance.now() - audio0 < 4000) await nextFrame()   // 著色器在背景編譯
    s0 = performance.now(); e.check(); prof('link', 0, s0)
    await loadFonts(base)
    await nextFrame()
    const BUDGET = 14
    // 場景：buildGen 每個 yield 是一小步
    const gen = SC.buildGen()
    let steps = 0, done = false, last = 0
    const TOTAL_STEPS = 69, TOTAL_SUB = 889
    while (!done) {
      const t0 = performance.now()
      while (performance.now() - t0 < BUDGET) { const s0 = performance.now(), r = gen.next(); if (r.done) { done = true; break } steps++; prof('build', typeof r.value === 'number' ? r.value : -last, s0); if (typeof r.value === 'number') last = r.value }
      setProgress(0.72 * Math.min(1, 0.5 * last / TOTAL_STEPS + 0.5 * steps / TOTAL_SUB))   // 大段（編號的 yield）與小段各占一半；畫場景約占預載時間七成，進度線照時間比例分配才會平順往上
      await nextFrame()
    }
    // 烘焙：每一件之間讓出畫面
    const jobs = SC.bakeJobs(e)
    for (let i = 0; i < jobs.length; i++) { const s0 = performance.now(); jobs[i](); prof('bake', i, s0); setProgress(0.72 + 0.18 * (i + 1) / jobs.length); await nextFrame() }
    for (let i = 0; i < WARM.length; i++) { const s0 = performance.now(); warmFrame(WARM[i]); prof('warm', WARM[i], s0); setProgress(0.9 + 0.08 * (i + 1) / WARM.length); await nextFrame() }
    for (const [t, f] of EXTRAS) { const s0 = performance.now(); f(); warmFrame(t); prof('extra', t, s0); await nextFrame() }
    SC.resetI(); SC.NOTE.length = 0
    e.gl.finish()
    await audio
    setProgress(1)
    return true
  })()
}
/** 音效先抓下來、解碼好（解碼用離線的 AudioContext，播放時任何一個 AudioContext 都能用）。 */
function loadAudio(base: string) {
  const dec = new OfflineAudioContext(2, 1, 44100)
  const files = [['hum', 'hum.mp3'], ['swarm', 'swarm.mp3'], ['intro', 'intro.mp3'], ...SFX.map(n => [n, `sfx/${n}.mp3`])]
  return Promise.all(files.map(([name, file]) => fetch(base + file).then(r => r.arrayBuffer()).then(b => dec.decodeAudioData(b))
    .then(b => { buffers[name] = b }).catch(() => { /* 缺一個音效照樣播 */ })))
}
export const storyReady = () => progress >= 1

// ---------- 畫面 ----------
const SKIP_SVG = `<svg viewBox="0 0 122 46" aria-hidden="true"><defs>
  <filter id="st-dry" x="-10%" y="-30%" width="120%" height="160%"><feTurbulence type="fractalNoise" baseFrequency="0.6 0.05" numOctaves="2" seed="7"/><feDisplacementMap in="SourceGraphic" scale="3"/></filter>
  </defs>
  <g class="stroke" filter="url(#st-dry)"><path class="ink" d="M4 25 C 18 11, 62 12, 112 17 C 118 18, 118 31, 110 32 C 74 36, 30 38, 8 34 C 1 33, 0 27, 4 25 Z"/>
  <path class="ink2" d="M104 16 C 112 17, 120 20, 119 26" stroke-width="2" fill="none" opacity=".7"/></g></svg>`
const AGAIN_SVG = `<svg viewBox="0 0 122 46" aria-hidden="true" preserveAspectRatio="none">
  <g class="stroke" filter="url(#st-dry)"><path class="ink" d="M5 27 C 16 13, 58 10, 110 15 C 119 16, 119 30, 111 31 C 80 36, 34 39, 9 35 C 2 34, 0 29, 5 27 Z"/>
  <path class="ink2" d="M10 33 C 30 38, 70 37, 100 33" stroke-width="1.6" fill="none" opacity=".55"/></g></svg>`


function mount(host: HTMLElement, opts: StoryOptions) {
  let el = host.querySelector<HTMLElement>(':scope > #story')
  if (!el) { el = document.createElement('div'); el.id = 'story'; host.append(el) }
  const gate = el.querySelector('.st-gate')?.outerHTML ?? GATE_HTML
  el.className = ''
  el.style.setProperty('--judge-perfect', `url(${opts.ui}judge-perfect.webp)`)
  el.style.setProperty('--judge-great', `url(${opts.ui}judge-great.webp)`)
  el.innerHTML = `<div class="st-stage"></div><div class="st-grain"></div><p class="st-line"></p><p class="st-hint"></p>
    <button class="st-skip" type="button" aria-label="略過故事">${SKIP_SVG}<span>略過</span></button>
    <div class="st-end"><button class="st-again" type="button">${AGAIN_SVG}<span>再看一次</span></button></div>${gate}`
  // svg 濾鏡定義放在略過鈕裡；略過鈕淡出後濾鏡照樣有效
  return el
}

/**
 * 播放故事。回傳的 Promise 在播完或略過時完成（遊戲內此時故事這一層還在淡出，之後自己拿掉）。
 */
export async function playStory(opts: StoryOptions): Promise<'done' | 'skip'> {
  const root = mount(opts.host, opts)
  const q = <T extends HTMLElement>(s: string) => root.querySelector<T>(s)!
  const stage = q('.st-stage'), lineEl = q('.st-line'), hintEl = q('.st-hint'), skipEl = q<HTMLButtonElement>('.st-skip'), end = q('.st-end'), gate = q('.st-gate')
  const gateLabel = gate.querySelector('p')!, gateNote = gate.querySelector('small')!, gateFill = gate.querySelector<SVGElement>('.g-fill')!
  const life = new AbortController()
  const signal = life.signal
  opts.signal?.addEventListener('abort', () => { if (!leaving) cleanup() }, { once: true })
  const keys = opts.keys && opts.keys.length >= 9 ? opts.keys : DEFAULT_KEYS
  const KEYS = keys.slice(0, 8)
  const keyName = (code: string) => code.replace(/^(Key|Digit|Numpad)/, '')
  const ac = opts.ctx
  const I = SC.I
  SC.resetI()

  let resolveExit!: (how: 'done' | 'skip') => void
  const exited = new Promise<'done' | 'skip'>(r => { resolveExit = r })
  let leaving = false, raf = 0
  const timers = new Set<ReturnType<typeof setTimeout>>()
  const later = (ms: number, fn: () => void) => { const id = setTimeout(() => { timers.delete(id); fn() }, ms); timers.add(id) }
  function cleanup() {
    life.abort()
    cancelAnimationFrame(raf)
    timers.forEach(clearTimeout); timers.clear()
    try { master.gain.cancelScheduledValues(ac.currentTime); master.gain.setValueAtTime(0, ac.currentTime) } catch { /* 已關閉 */ }
    setTimeout(() => { voices.forEach(v => { try { v.stop() } catch { /* 已停 */ } }); try { master.disconnect() } catch { /* 已斷開 */ } }, 50)
    if (cv?.parentElement === stage) cv.remove()
    root.remove()
  }

  // ---- 準備中 ----
  const showProgress = (f: number) => { gateFill.style.clipPath = `inset(0 ${(100 - f * 100).toFixed(1)}% 0 0)`; if (f < 1) gateLabel.textContent = '準備中' }
  // 遊戲內：還在準備時也能略過（略過鈕浮在準備畫面上，Esc 也行），直接回選歌頁
  let prepDone = false
  if (opts.mode === 'game') {
    root.classList.add('game')
    const early = (e?: Event) => { if (prepDone || leaving) return; e?.preventDefault(); leaving = true; resolveExit('skip'); opts.onExit?.('skip'); root.classList.add('leaving', 'fast'); later(700, cleanup) }
    skipEl.addEventListener('click', () => early(), { signal })
    addEventListener('keydown', e => { if (e.code === 'Escape') early(e) }, { signal })
  }
  const ok = await prepareStory(opts.base, showProgress)
  progressListeners.delete(showProgress)
  prepDone = true
  if (signal.aborted || leaving) return exited
  if (!ok || !eng || !cv) { gateLabel.textContent = '這台裝置不支援 WebGL2'; gateNote.textContent = ''; later(1600, () => finish('skip')); return exited }
  stage.append(cv)
  resize()

  // ---- 聲音 ----
  const master = ac.createGain(); master.gain.value = 0.9 * (opts.volume?.() ?? 1); master.connect(ac.destination)
  const voices: AudioScheduledSourceNode[] = []
  function noise(seconds: number) {
    const b = ac.createBuffer(1, Math.floor(ac.sampleRate * seconds), ac.sampleRate)
    const d = b.getChannelData(0); let last = 0
    for (let i = 0; i < d.length; i++) { const w = Math.random() * 2 - 1; last = 0.97 * last + 0.03 * w; d[i] = w * 0.5 + last * 3 }
    return b
  }
  const NOISE = noise(4)
  function noiseVoice(type: BiquadFilterType, freq: number, qv: number) {
    const s = ac.createBufferSource(); s.buffer = NOISE; s.loop = true
    const f = ac.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = qv
    const g = ac.createGain(); g.gain.value = 0
    s.connect(f).connect(g).connect(master); s.start(); voices.push(s)
    return { f, g, s }
  }
  // 環境底噪：紙房間的空氣聲
  const room = noiseVoice('lowpass', 260, 0.4)
  const swish = noiseVoice('bandpass', 400, 1.1)
  const wind = noiseVoice('bandpass', 650, 0.9)
  const waves = noiseVoice('lowpass', 520, 0.6)
  const deep = noiseVoice('lowpass', 140, 0.8)
  function env(g: GainNode, at: number, peak: number, attack: number, hold: number, release: number) {
    const t = ac.currentTime + at
    g.gain.cancelScheduledValues(t)
    g.gain.setTargetAtTime(peak, t, attack / 3)
    g.gain.setTargetAtTime(0, t + attack + hold, release / 3)
  }
  function drip(at: number) {
    const t = ac.currentTime + at
    const o = ac.createOscillator(), g = ac.createGain()
    o.type = 'sine'; o.frequency.setValueAtTime(900, t); o.frequency.exponentialRampToValueAtTime(240, t + 0.18)
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.25, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.5)
    o.connect(g).connect(master); o.start(t); o.stop(t + 0.6)
  }
  let droneNodes: OscillatorNode[] = []
  function drone(on: boolean) {
    if (!on) { droneNodes.forEach(o => { try { o.stop(ac.currentTime + 3) } catch { /* 已停 */ } }); droneNodes = []; return }
    for (const [fq, v] of [[55, 0.05], [82.4, 0.035], [110.2, 0.02]] as const) {
      const o = ac.createOscillator(), g = ac.createGain(); o.frequency.value = fq
      g.gain.setValueAtTime(0.0001, ac.currentTime); g.gain.exponentialRampToValueAtTime(v, ac.currentTime + 3)
      o.connect(g).connect(master); o.start(); droneNodes.push(o); voices.push(o)
    }
  }
  const analyser = ac.createAnalyser(); analyser.fftSize = 512
  const humLevel = new Float32Array(512)
  function humAmp() { analyser.getFloatTimeDomainData(humLevel); let s = 0; for (const v of humLevel) s += v * v; return Math.sqrt(s / humLevel.length) }
  /** 實錄音效：淡入到 gain，到 stopAt 秒（相對現在）開始淡出。 */
  function sfx(name: string, gain: number, fadeIn = 0.6, stopAt?: number, fadeOut = 1.5) {
    const b = buffers[name]; if (!b) return
    const src = ac.createBufferSource(); src.buffer = b
    const g = ac.createGain(), t = ac.currentTime
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(gain, t + fadeIn)
    if (stopAt !== undefined) { g.gain.setValueAtTime(gain, t + stopAt); g.gain.linearRampToValueAtTime(0.0001, t + stopAt + fadeOut) }
    src.connect(g).connect(master); src.start(); voices.push(src)
  }
  function playBuf(name: string, gain = 0.9) {
    const b = buffers[name]; if (!b) return
    const src = ac.createBufferSource(); src.buffer = b
    const g = ac.createGain(); g.gain.value = gain; src.connect(g); g.connect(master); g.connect(analyser); src.start(); voices.push(src)
  }
  let grindSrc: AudioBufferSourceNode | null = null, grindGain: GainNode | null = null, grindSp = 0
  function grindLoop(on: boolean) {
    if (on && !grindSrc && buffers.grind) {
      grindSrc = ac.createBufferSource(); grindSrc.buffer = buffers.grind; grindSrc.loop = true
      grindGain = ac.createGain(); grindGain.gain.value = 0; grindSrc.connect(grindGain).connect(master); grindSrc.start(); voices.push(grindSrc)
    }
    if (!on && grindSrc) { grindGain!.gain.setTargetAtTime(0, ac.currentTime, 0.15); const s = grindSrc; later(900, () => { try { s.stop() } catch { /* 已停 */ } }); grindSrc = null }
  }
  function slice(name: string, gain: number, from: number, dur: number, tail = 0.25) {
    const b = buffers[name]; if (!b) return null
    const src = ac.createBufferSource(); src.buffer = b
    const g = ac.createGain(), t = ac.currentTime
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(gain, t + 0.025)
    g.gain.setValueAtTime(gain, t + dur); g.gain.setTargetAtTime(0.0001, t + dur, tail / 3)
    src.connect(g); g.connect(master); src.start(t, from, dur + tail + 0.3); voices.push(src)
    return g
  }
  const brushStroke = () => { slice('brush', 0.8, 0.4 + Math.random() * 6, 0.45, 0.3) }
  let humGain: GainNode | null = null
  function playHumNow() {
    const b = buffers.hum; if (!b) return
    const s = ac.createBufferSource(); s.buffer = b
    humGain = ac.createGain(); humGain.gain.value = 0.95
    s.connect(humGain); humGain.connect(master); humGain.connect(analyser); s.start(); voices.push(s)
  }
  // 墨群的歌：故事時間跟著歌走；swarmPerf0 是耳朵聽到歌開頭的那一刻（performance.now 的時間）
  let swarmPerf0 = 0
  function playSwarm() {
    const b = buffers.swarm; if (!b) return
    const src = ac.createBufferSource(); src.buffer = b
    const g = ac.createGain(); g.gain.value = 1.0; src.connect(g); g.connect(master); g.connect(analyser)
    const at = ac.currentTime + 0.02
    src.start(at); voices.push(src)
    swarmPerf0 = performance.now() + (at - ac.currentTime + (ac.outputLatency || 0)) * 1000
  }
  const beatPerf = (k: number) => swarmPerf0 + SC.BEATS[k] * 1000

  // ---- 畫面一格、旁白位置 ----
  let textDark = 0, snapText = false, lineT = 0
  function placeLine(dark: number) {
    const p = SC.linePos(lineT), s = Math.max(vw / 1920, vh / 1080)   // 位置照這句話出現時的段落定：淡出時留在原地
    const sd = D.S / quality, port = vh > vw
    lineEl.style.left = port ? vw / 2 + 'px' : ((p.x - 960) * s + vw / 2) + 'px'
    lineEl.style.top = port ? Math.min(vh - 150, Math.max(90, (p.y - 540) * sd + vh / 2)) + 'px' : ((p.y - 540) * s + vh / 2) + 'px'
    textDark = snapText ? dark : textDark + (dark - textDark) * 0.08
    const k = Math.max(0, Math.min(1, (textDark - 0.38) / 0.24))
    const ink = [20 + (230 - 20) * k, 20 + (226 - 20) * k, 20 + (218 - 20) * k].map(Math.round)
    const halo = k > 0.5 ? 'rgba(14,17,22,.55)' : 'rgba(242,236,222,.7)'
    lineEl.style.color = `rgb(${ink.join(',')})`
    lineEl.style.textShadow = `0 0 14px ${halo}, 0 0 4px ${halo}`
  }
  function renderAt(t: number, amp = 0) {
    const f = SC.frame(t, D, amp)
    eng!.frame({ ...f, S: D.S })
    placeLine(f.textDark || 0)
    root.classList.toggle('deep', (f.topDark || 0) > 0.5)
  }
  let warm = 0
  const recent: number[] = []
  function guardFps(dt: number) {
    warm += dt
    if (dt > 0.1) return // 切分頁、截圖之類的單次卡頓不算
    recent.push(dt); if (recent.length > 120) recent.shift()
    if (warm < 1.5 || recent.length < 120) return
    const slow = recent.filter(d => d > 1 / 50).length
    if (slow < 40) return   // 兩秒內三分之一以上的幀都慢才降
    if (quality <= 0.85) return
    quality = Math.max(0.85, quality * 0.88)
    recent.length = 0; warm = 0.5
    resize()
    console.info('[story] 畫質降到', quality.toFixed(2))
  }

  // ---- 旁白：同一幕連著幾句時排隊，每句至少停 2.6 秒 ----
  let sayBusyUntil = 0
  const sayQueue: string[] = []
  function sayNow(text: string) {
    lineEl.classList.remove('on')
    later(text ? 650 : 0, () => { lineEl.textContent = text; if (text) { lineT = st; lineEl.classList.add('on') } })
  }
  function say(text: string, queued = false) {
    if (!queued || !text) { sayQueue.length = 0; sayBusyUntil = rt + (text ? 2.6 : 0); sayNow(text); return }
    if (rt >= sayBusyUntil && !sayQueue.length) { sayBusyUntil = rt + 2.6; sayNow(text) } else sayQueue.push(text)
  }
  function pumpSay() { if (sayQueue.length && rt >= sayBusyUntil) { sayBusyUntil = rt + 2.6; sayNow(sayQueue.shift()!) } }
  let hintText = ''
  function setHint(text: string) { if (text === hintText) return; hintText = text; hintEl.classList.remove('on'); if (text) later(260, () => { if (hintText === text) { hintEl.textContent = text; hintEl.classList.add('on') } }) }

  // ---- 輸入：鍵盤、滑鼠、觸控都走同一套 ----
  const keysDown = new Set<string>()
  let ptrDown = false, ptrX = 0, ptrY = 0, ptrV = 0, lastPtrT = 0, touchy = matchMedia('(pointer: coarse)').matches
  let lastInput = -1e9
  const events: Ev[] = []
  const ignoreTarget = (e: Event) => !!(e.target as HTMLElement | null)?.closest?.('.st-skip, .st-end, .st-gate')
  const on = { signal }
  addEventListener('keydown', e => {
    if (e.code === 'Escape') { e.preventDefault(); skip(); return }
    if (!started) return
    if (['Space', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.code)) e.preventDefault()
    if (e.repeat) return
    keysDown.add(e.code); lastInput = rt; touchy = false
    events.push({ kind: 'key', code: e.code, ts: e.timeStamp })
  }, on)
  addEventListener('keyup', e => keysDown.delete(e.code), on)
  addEventListener('blur', () => { keysDown.clear(); ptrDown = false }, on)
  root.addEventListener('pointerdown', e => {
    if (!started || ignoreTarget(e)) return
    ptrDown = true; ptrX = e.clientX; ptrY = e.clientY; ptrV = 0; lastPtrT = e.timeStamp; lastInput = rt
    touchy = e.pointerType === 'touch'
    events.push({ kind: 'press', x: e.clientX, y: e.clientY, ts: e.timeStamp })
  }, on)
  addEventListener('pointermove', e => {
    if (!started || !ptrDown) return
    const dtp = Math.max(1, e.timeStamp - lastPtrT) / 1000, dx = e.clientX - ptrX, dy = e.clientY - ptrY
    ptrV = ptrV * 0.6 + 0.4 * Math.hypot(dx, dy) / dtp
    events.push({ kind: 'move', x: e.clientX, y: e.clientY, dx, ts: e.timeStamp })
    ptrX = e.clientX; ptrY = e.clientY; lastPtrT = e.timeStamp; lastInput = rt
  }, on)
  // 點擊（tap）：按下到放開移動不到 14px、不到 0.6 秒；拖曳不算點擊
  let downX = 0, downY = 0, downT = 0
  root.addEventListener('pointerdown', e => { downX = e.clientX; downY = e.clientY; downT = e.timeStamp }, { signal, capture: true })
  const up = (e: PointerEvent) => { if (ptrDown && e.type === 'pointerup' && Math.hypot(e.clientX - downX, e.clientY - downY) < 14 && e.timeStamp - downT < 600) events.push({ kind: 'tap', x: downX, y: downY, ts: downT }); ptrDown = false; ptrV = 0 }
  addEventListener('pointerup', up, on); addEventListener('pointercancel', up, on)

  // 螢幕像素 → 設計座標（1920×1080 畫面）→ 世界座標
  const toDesign = (x: number, y: number): [number, number] => [(x * quality - D.RW / 2) / D.S + 960, (y * quality - D.RH / 2) / D.S + 540]
  const toWorld = (x: number, y: number): [number, number] => { const [dx, dy] = toDesign(x, y), c = SC.viewCam(st); return [(dx - 960) / c.z + c.x, (dy - 540) / c.z + c.y] }
  const toScreen = (dx: number, dy: number): [number, number] => [((dx - 960) * D.S + D.RW / 2) / quality, ((dy - 540) * D.S + D.RH / 2) / quality]
  /** 點的位置落在八角環的哪一角（離環心太近不算）。 */
  const cornerAt = (sx: number, sy: number) => {
    const [x, y] = toDesign(sx, sy), c = SC.RINGC.c, a = Math.atan2(y - c[1], x - c[0])
    return Math.hypot(x - c[0], y - c[1]) > SC.RINGC.r * 0.3 ? ((Math.round((a + Math.PI / 2) / (Math.PI / 4)) % 8) + 8) % 8 : -1
  }

  // ---- 故事時鐘與關卡 ----
  // st：故事時間（畫面是它的函數），只會往前走；到了關卡就停，等玩家動作，或等提示墨點乾透才放行。
  // rt：真實時間。八角環那段由歌的播放時間帶著走。
  let st = 0, rt = 0, boostTo = 0, heldSwarm = 0
  const LT0 = 14.9, LT1 = 27.6, SLOT = (LT1 - LT0) / 24
  const T = SC.T, FINAL_AT = T.open + 1.6
  const WAIT: Record<string, number> = { grind: 6, drop: 4, write: 1.2, rain: 6, bird: 3.3, frog: 3.3, bamboo: 3.3, whale: 8, final: opts.fast ? 2 : 8 }
  const G = { g: 0, grindAuto: false, drop: false, chars: 0, lastChar: -1e9, wStart: 0, rain: false, bird: false, frog: false, bamboo: false,
    whale: false, whaleTaps: 0, whaleDoneAt: 1e9, whaleSnd: -1e9, whaleTurnTo: 0, final: false, endAt: 1e9 }
  let gateId = '', holdSince = 0
  function gateNow(): [string, number] {
    if (G.g < 1) return ['grind', 2.6 + 2.25 * G.g]
    if (!G.drop) return ['drop', 5.59]
    if (G.chars < 24) return ['write', LT0 + SLOT * G.chars]
    if (!G.rain) return ['rain', 28.4]
    if (!G.bird) return ['bird', 35.2]
    if (!G.frog) return ['frog', 38.6]
    if (!G.bamboo) return ['bamboo', 42.4]
    if (!G.whale) return ['whale', 51.9]
    if (!G.final) return ['final', FINAL_AT]
    return ['', Infinity]
  }
  const atGate = (cap: number) => st >= cap - 1e-4
  const idleFor = () => rt - Math.max(lastInput, holdSince)

  // 故事時間的 cue（越過就觸發）
  const cues: Array<[number, () => void]> = []
  const cue = (t: number, f: () => void) => cues.push([t, f])
  let phase = 'stick', humming = false
  cue(0.0, () => { env(room.g, 0, 0.05, 2, 999, 1) })
  cue(2.4, () => { phase = 'grind'; grindLoop(true) })
  cue(5.0, () => grindLoop(false))
  cue(5.2, () => { phase = 'drop' })
  cue(5.95, () => drip(0))
  cue(6.4, () => say('我是一粒墨。'))
  cue(10.2, () => {
    say(''); phase = 'swirl'
    env(swish.g, 0, 0.14, 1.4, 1.8, 1.8)
    swish.f.frequency.setTargetAtTime(2000, ac.currentTime + 0.3, 1.0)
    swish.f.frequency.setTargetAtTime(360, ac.currentTime + 2.8, 1.0)
  })
  cue(14.4, () => { phase = 'writer'; env(room.g, 0, 0.035, 1, 999, 1); say('我被寫進一封信。', true) })
  cue(16.4, () => { humming = true; playHumNow() })
  cue(19.4, () => say('寫字的人一邊寫，一邊哼歌。', true))
  cue(23.2, () => say('墨會記得聽過的聲音。', true))
  cue(28.2, () => { say('雨把字洗開了。'); phase = 'rain'; humming = false
    if (humGain) humGain.gain.setTargetAtTime(0.0001, ac.currentTime, 0.8)
    sfx('rain', 0.9, 0.8); env(room.g, 0, 0, 0.1, 0, 2) })
  cue(31.0, () => sfx('suona', 1.5, 0.8))
  cue(31.2, () => sfx('stream', 0.22, 2.5))
  cue(32.4, () => { say('我順著溪水往下流。'); phase = 'nature' })
  cue(34.0, () => sfx('cicadas', 0.18, 2))   // 底噪：很淡的蟬聲；鳥、蛙、竹風要玩家點了才響
  cue(37.4, () => say('聽見鳥叫、蛙鳴，還有風吹過竹林。'))
  cue(45.0, () => { say('溪水把我送進海裡。'); phase = 'sea'; sfx('waves', 0.85, 3, 7.5, 4) })
  cue(49.6, () => { say('我讓自己變重，往黑潮底下沉。'); env(deep.g, 0, 0.035, 3, 30, 3); waves.f.frequency.setTargetAtTime(160, ac.currentTime, 2) })
  cue(55.6, () => { say(''); phase = 'swarm'; drone(true) })
  cue(56.6, () => say('幾萬年來，回家的墨都帶著一段聲音。'))
  cue(SC.SW0, () => playSwarm())
  for (let k = 0; k < 8; k++) cue(SC.cornerT(k), () => { I.litCt[k] = I.ct })
  cue(T.open, () => { say(''); phase = 'open'; drone(false); env(deep.g, 0, 0, 0.1, 0, 3) })
  cue(T.open + 0.8, () => { say('把你聽到的，寫下來。'); playBuf('intro', 0.85) })
  cues.sort((a, b) => a[0] - b[0])

  // 判定字：朱紅筆刷「完美」「良好」（遊戲的判定圖當遮罩上色）
  function judgeWord(k: number, grade: Grade) {
    const el = document.createElement('div'); el.className = 'st-judge ' + (grade === 2 ? 'perfect' : 'great')
    const [cx, cy] = SC.cornerPos(k), c = SC.RINGC.c, d = Math.hypot(cx - c[0], cy - c[1]) || 1
    const out = I.port ? -1 : 1   // 直式畫面窄：判定字放在角的內側，免得被畫面邊切掉
    const [sx, sy] = toScreen(cx + out * (cx - c[0]) / d * (I.port ? 120 : 96), cy + out * (cy - c[1]) / d * (I.port ? 90 : 70))
    const w = 230 * D.S / quality
    el.style.cssText = `left:${sx}px;top:${sy}px;width:${w}px;height:${w / 2}px`
    root.appendChild(el); later(1400, () => el.remove())
  }
  const judged: number[] = [-1, -1, -1, -1, -1, -1, -1, -1]   // -1 還沒判定；0 沒按或按錯；1 良好；2 完美
  const judgeLog: Array<Record<string, unknown>> = []
  function judgeRing(ev: Ev[]) {
    if (!swarmPerf0) return
    for (const e of ev) {
      if (e.kind === 'move' || e.kind === 'tap') continue   // 觸控的按下已經算過，放開時的點擊不重算
      // 這一下屬於哪一拍：離它最近、還沒判定的那拍（前後 0.3 秒內）
      let k = -1, best = 0.3
      for (let j = 0; j < 8; j++) { if (judged[j] >= 0) continue; const dd = Math.abs(e.ts - beatPerf(j)) / 1000; if (dd < best) { best = dd; k = j } }
      if (k < 0) { let nb = 0; for (let j = 1; j < 8; j++) if (Math.abs(e.ts - beatPerf(j)) < Math.abs(e.ts - beatPerf(nb))) nb = j; judgeLog.push({ k: nb, delta: +((e.ts - beatPerf(nb)) / 1000).toFixed(3), right: null, grade: 0, late: true }); continue }
      const right = e.kind === 'key' ? e.code === KEYS[k] || e.code === NUMPAD[k] : cornerAt(e.x!, e.y!) === k
      const delta = (e.ts - beatPerf(k)) / 1000
      const grade: Grade = !right ? 0 : Math.abs(delta) <= WIN.perfect + 1e-9 ? 2 : Math.abs(delta) <= WIN.great + 1e-9 ? 1 : 0
      judgeLog.push({ k, delta: +delta.toFixed(3), right, grade })
      if (!right) continue   // 按錯不算這一拍，還能在窗口內補按對的
      judged[k] = grade; I.judge[k] = grade
      if (grade) judgeWord(k, grade)
    }
    for (let j = 0; j < 8; j++) if (judged[j] < 0 && performance.now() > beatPerf(j) + 140) { judged[j] = 0; judgeLog.push({ k: j, grade: 0, missed: true }) }
  }

  // 雨：拖過的地方雨打得更密（設計座標，最多記 24 個點、間隔至少 50ms）
  let lastHit = -1e9
  function rainHit(x: number, y: number) { if (rt - lastHit < 0.05) return; lastHit = rt; I.rainHits.push({ x, y, t: rt }); if (I.rainHits.length > 24) I.rainHits.shift() }
  // 每一段等待的提示墨點：等越久越乾；乾透（d = 1）就是自動往下走的時候
  const dot = (x: number, y: number, r: number, extra: Partial<Hint> = {}): Hint => ({ x, y, r, ...extra })
  const markKey = keys[MARK]
  function handle(gate: string, cap: number, dt: number, ev: Ev[]): [string, Hint | null] {
    const at = atGate(cap)
    const presses = ev.filter(e => e.kind === 'press' || e.kind === 'key')
    const coarse = touchy, w = WAIT[gate] || 1
    const d = () => Math.min(1, idleFor() / w)
    if (gate === 'grind') {   // 第一段：磨墨（按住任何鍵，或按住、來回拖曳）
      const held = keysDown.size > 0 || ptrDown
      if (held) { G.grindAuto = false; lastInput = rt }
      if (st >= 2.6 && !held && idleFor() >= w) G.grindAuto = true
      const sp = G.grindAuto ? 0.75 : keysDown.size > 0 ? 0.8 : ptrDown ? Math.min(1.3, 0.3 + ptrV / (0.55 * Math.min(vw, vh))) : 0
      grindSp += (sp - grindSp) * Math.min(1, dt * 8)
      if (st >= 2.55) { G.g = Math.min(1, G.g + dt * grindSp * 0.42); I.grindA += dt * grindSp * Math.PI * 2 * 1.3; boostTo = 2.6 + 2.25 * G.g }
      I.grindK += ((grindSp > 0.05 ? 1 : 0) - I.grindK) * Math.min(1, dt * 6)
      if (grindGain) grindGain.gain.setTargetAtTime(Math.min(1, grindSp) * 0.9, ac.currentTime, 0.05)
      if (st >= 2.6 && !held && !G.grindAuto) return [coarse ? '按住畫面來回拖，磨墨' : '按住任一鍵，或按住滑鼠來回拖，磨墨', dot(560, 800, 20, { d: d() })]
      return ['', null]
    }
    I.grindK += (0 - I.grindK) * Math.min(1, dt * 6)
    if (gate === 'drop') {    // 第二段：點紙面，墨落在點的位置
      if (!at) return ['', null]
      const p = presses[0]
      if (p) { if (p.kind === 'press') { const [x, y] = toWorld(p.x!, p.y!); I.drop[0] = Math.max(740, Math.min(I.port ? 930 : 1220, x)); I.drop[1] = Math.max(790, Math.min(885, y)) } G.drop = true; return ['', null] }
      if (idleFor() >= w) { G.drop = true; return ['', null] }
      return [coarse ? '點紙面，讓墨落下' : '點紙面，讓墨落下（或按任一鍵）', dot(925, 684, 8, { d: d() })]   // 墨點疊在墨條尖端那顆墨珠上
    }
    if (gate === 'write') {   // 第三段：按一下寫一個字
      if (st < 14.4) return ['', null]
      if (st >= LT0 - 0.01 && !G.wStart) G.wStart = rt
      const since = () => G.wStart ? rt - Math.max(lastInput, G.lastChar, G.wStart) : 0
      for (let i = 0; i < presses.length; i++) if (rt - G.lastChar >= 0.12 && G.chars < 24) { G.chars++; G.lastChar = rt; boostTo = LT0 + SLOT * G.chars }
      if (!presses.length && st >= LT0 - 0.01 && since() >= w && G.chars < 24) { G.chars++; G.lastChar = rt; boostTo = LT0 + SLOT * G.chars }
      return [coarse ? '點一下，寫一個字' : '按一下（任一鍵或點擊），寫一個字', dot(I.port ? 9880 : 9905, 690, 13, { d: Math.min(1, since() / w) })]
    }
    if (gate === 'rain') {    // 第四段：拖過信紙，雨洗開字
      if (st < 28.2) return ['', null]
      for (const e of ev) {
        if (e.kind === 'key') { const c = I.wash.findIndex((x: number) => x > 1e8); if (c >= 0) { I.wash[c] = rt; const cam = SC.viewCam(st); rainHit((9446 - c * 50 - cam.x) * cam.z + 960, (330 - cam.y) * cam.z + 540) } }
        else if (e.x !== undefined) { const [wx, wy] = toWorld(e.x, e.y!), [dx, dy] = toDesign(e.x, e.y!); rainHit(dx, dy); if (wy > 230 && wy < 820) for (let c = 0; c < 6; c++) if (Math.abs(wx - (9446 - c * 50)) < 34 && I.wash[c] > 1e8) I.wash[c] = rt }
      }
      const left = I.wash.filter((x: number) => x > 1e8).length
      if (left && at && idleFor() >= w) { const c = I.wash.findIndex((x: number) => x > 1e8), lastW = Math.max(-1e9, ...I.wash.filter((x: number) => x < 1e8)); if (rt - lastW > 0.3) I.wash[c] = rt }
      if (!left && rt > Math.max(...I.wash) + 2.0) G.rain = true
      if (!left) return ['', null]
      return [coarse ? '手指拖過信紙，讓雨洗開字' : '拖過信紙，讓雨洗開字（或按方向鍵）', dot(9492, 284, 16, { d: d(), kind: 'swipe', len: 330 })]
    }
    if (gate === 'bird' || gate === 'frog' || gate === 'bamboo') {   // 第五段：點鳥、蛙、竹
      if (presses.length && st > 33.5) {
        if (gate === 'bird') { I.birdT = rt; sfx('birds', 1.2, 0.15, 2.6, 1.2); G.bird = true }
        else if (gate === 'frog') { I.frogT.push(rt); sfx('frogs', 1.1, 0.1, 2.0, 0.8); G.frog = true }
        else { I.bambooT = rt; env(wind.g, 0, 0.1, 0.5, 1.8, 1.8); wind.f.frequency.setValueAtTime(650, ac.currentTime); wind.f.frequency.setTargetAtTime(1150, ac.currentTime, 0.6); G.bamboo = true }
        return ['', null]
      }
      if (!at) return ['', null]
      if (idleFor() >= w) { G[gate] = true; return ['', null] }
      const name = gate === 'bird' ? '鳥' : gate === 'frog' ? '青蛙' : '竹子', key = gate === 'bird' ? '1' : gate === 'frog' ? '2' : '3'
      const p = gate === 'bird' ? [7380, 560] : gate === 'frog' ? [6240, 850] : [4990, 560]
      return [coarse ? `點${name}` : `點${name}（或按 ${key}）`, dot(p[0], p[1], 15, { d: d() })]
    }
    if (gate === 'whale') {   // 第七段：點鯨，鯨轉身、聲納從點的地方擴散
      for (const p of ev) {
        if (!(p.kind === 'tap' || p.kind === 'key') || st < 51.0) continue   // 點鯨只認點擊或按鍵，下沉時的拖曳不算
        let wx = 3100 + I.whaleX, wy = 1880
        if (p.kind === 'tap') [wx, wy] = toWorld(p.x!, p.y!)
        I.sonar.push({ x: wx, y: wy, t: rt }); if (I.sonar.length > 4) I.sonar.shift()
        G.whaleTurnTo = G.whaleTurnTo ? 0 : 1; G.whaleTaps++
        if (rt - G.whaleSnd > 2.5) { sfx('whale', 1.5, 0.3, 3.5, 2); G.whaleSnd = rt }
        sfx('sonar', 0.45, 0.05, 2.4, 1)
        if (G.whaleTaps >= 2) G.whaleDoneAt = rt + 1.6
      }
      if (at && idleFor() >= w) G.whaleDoneAt = Math.min(G.whaleDoneAt, rt)
      if (rt >= G.whaleDoneAt) G.whale = true
      if (!at || G.whaleTaps >= 2) return ['', null]
      const hx = 2560 + (3640 - 2560) * I.whaleTurn + I.whaleX
      return [coarse ? '點鯨' : '點鯨（或按任一鍵）', dot(hx + (I.whaleTurn > 0.5 ? 70 : -70), 1700, 16, { d: d() })]
    }
    if (gate === 'final') {   // 最後：按右下角的鍵，或點右下角，寫下墨律
      if (st >= T.open + 0.8) for (const p of presses) {
        if (p.kind === 'key' ? p.code === markKey || p.code === NUMPAD[MARK] : cornerAt(p.x!, p.y!) === MARK) { G.final = true; break }
      }
      if (at && idleFor() >= w) G.final = true
      if (G.final) {
        I.firstT = rt; G.endAt = rt + SC.MARK_DONE + 2.0   // 字形寫成後停留約 2 秒
        drip(0.16); later(380, brushStroke)
        return ['', null]
      }
      if (st < T.open + 1.2) return ['', null]
      const [hx, hy] = markHintAt()
      return [coarse ? '點右下角，寫下墨律' : `按右下角（${keyName(markKey)} 鍵），寫下墨律`, dot(hx, hy, 18, { d: at ? d() : 0, screen: true, pale: true })]
    }
    return ['', null]
  }

  // 下沉時左右帶：拖曳或方向鍵
  let sinkTo = 0
  function steer(dt: number, ev: Ev[]) {
    if (st < 49.6 || st > 55.6) return ''
    for (const e of ev) if (e.kind === 'move') sinkTo += (e.dx! * quality / D.S) * 1.1
    if (keysDown.has('ArrowLeft')) sinkTo -= 480 * dt
    if (keysDown.has('ArrowRight')) sinkTo += 480 * dt
    const lim = I.port ? 300 : 520; sinkTo = Math.max(-lim, Math.min(lim, sinkTo))
    I.sinkX += (sinkTo - I.sinkX) * Math.min(1, dt * 2.5)
    return st < 51.85 ? (touchy ? '左右拖，決定往哪裡沉' : '左右拖，或按左右鍵，決定往哪裡沉') : ''
  }

  let curT = 0, ended = false, last = 0
  const PROF: Array<Array<number | string>> = []
  let hintA = 0, lastHint: Hint | null = null
  let lastCharSnd = 0
  function step(now: number) {
    if (signal.aborted) return
    raf = requestAnimationFrame(step)
    const rawDt = (now - last) / 1000 || 0.016
    last = now
    guardFps(rawDt)
    const dt = Math.min(rawDt, 0.05)
    rt += dt
    const ev = events.splice(0)
    const [gate, cap] = gateNow()
    if (gate !== gateId) { gateId = gate; holdSince = rt }
    if (!atGate(cap) && gate !== 'write') holdSince = rt   // 還沒走到關卡，不算等待
    let [hint, h] = handle(gate, cap, dt, ev)
    const sh = steer(dt, ev)
    if (!hint && sh) hint = sh
    const inRing = st >= SC.SW0 - 0.3 && st < SC.cornerT(7) + 0.6
    if (inRing) { judgeRing(ev); hint = touchy ? '墨聚起來的那一拍，點那個角' : `墨聚起來的那一拍，按那個角的鍵（${KEYS.map(keyName).join(' ')}）` }
    // 故事時間往前走：平常 1 倍速；玩家搶先（寫字）時追上去；到關卡就停；墨群唱歌時跟著歌的播放時間
    const [, cap2] = gateNow()
    const rate = st < boostTo ? Math.max(1, (boostTo - st) * 7) : 1
    let nt = Math.min(st + rate * dt, cap2)
    if (swarmPerf0 && st < SC.cornerT(7) + 1) nt = Math.min(cap2, SC.SW0 + (performance.now() - swarmPerf0) / 1000)
    nt = Math.max(st, nt)
    if (nt < st + dt * 0.5 && st >= T.swarm) heldSwarm += dt
    while (cues.length && cues[0][0] <= nt) cues.shift()![1]()
    st = nt
    I.rt = rt; I.ct = st + heldSwarm
    // 鯨：慢慢游，點了轉身往另一邊
    I.whaleTurn += (G.whaleTurnTo - I.whaleTurn) * Math.min(1, dt * 4.5)
    if (st > 49.2 && st < 57) I.whaleX += -38 * (1 - 2 * I.whaleTurn) * dt
    setHint(ended ? '' : hint)
    { // 提示字那一帶的紙有多暗（直式畫面上下差很多），暗就換紙色字
      const hy = vh - Math.max(vh * 0.055, 18) - 10, wy = st >= T.bloomEnd ? toWorld(vw / 2, hy)[1] : 0
      hintEl.classList.toggle('dark', st >= T.bloomEnd && SC.deepK(wy) > 0.42) }
    if (h) lastHint = h
    hintA += ((h ? 1 : 0) - hintA) * Math.min(1, dt * 4)
    I.hint = lastHint && hintA > 0.01 ? { ...lastHint, a: hintA } : null
    pumpSay()
    if (G.chars > lastCharSnd) { lastCharSnd = G.chars; brushStroke() }   // 寫字：每多一個字放一小段筆聲
    if (!ended && rt >= G.endAt) finish('done')
    curT = st
    const c0 = performance.now()
    if (!leaving || !ended) renderAt(Math.min(st, 82), humming || phase === 'swarm' || phase === 'open' ? Math.min(1, humAmp() * 9) : 0)
    const cm = performance.now() - c0
    if (cm > 8 || rawDt > 0.024) PROF.push([+st.toFixed(2), +cm.toFixed(1), +(rawDt * 1000).toFixed(1), gateId, SC.NOTE.join('、')])
    SC.NOTE.length = 0
  }

  let started = false
  async function start() {
    if (started || signal.aborted) return
    started = true
    gate.classList.add('off')
    later(700, () => gate.remove())
    await ac.resume().catch(() => undefined)
    if (opts.fast) jump(FINAL_AT - 0.4)
    last = performance.now()
    raf = requestAnimationFrame(step)
  }
  function finish(how: 'done' | 'skip') {
    if (ended && how === 'skip') return
    ended = true; cues.length = 0; say(''); setHint(''); phase = 'end'
    skipEl.classList.add('gone')
    if (opts.mode === 'standalone') {
      if (how === 'skip') master.gain.setTargetAtTime(0, ac.currentTime, 0.3)
      later(how === 'done' ? 300 : 0, () => end.classList.add('on'))
      resolveExit(how)
      return
    }
    // 遊戲內：先讓遊戲換到選歌頁（畫在這一層底下），這一層再淡出，選歌頁就跟著淡入
    leaving = true
    master.gain.setTargetAtTime(0, ac.currentTime, how === 'skip' ? 0.15 : 0.35)
    resolveExit(how)
    opts.onExit?.(how)
    root.classList.add('leaving'); if (how === 'skip') root.classList.add('fast')
    later(how === 'skip' ? 700 : 1300, cleanup)
  }
  function skip() { if (started && !ended) finish('skip') }
  skipEl.addEventListener('click', skip, on)
  q('.st-again').addEventListener('click', () => location.reload(), on)

  // 測試用：跳到故事時間 t（前面的關卡當作玩過、cue 照順序觸發）
  function jump(t: number) {
    if (t > 5) { G.g = 1; I.grindK = 0 } if (t > 5.6) G.drop = true; if (t >= LT0) { G.chars = Math.min(24, Math.floor((t - LT0) / SLOT)); G.wStart = rt; G.lastChar = rt; lastCharSnd = G.chars }
    if (t > 28.4) { G.rain = true; I.wash = I.wash.map(() => rt - 10) } if (t > 35.2) G.bird = true; if (t > 38.6) G.frog = true; if (t > 42.4) G.bamboo = true; if (t > 51.9) G.whale = true; if (t > FINAL_AT) G.final = true
    if (t > SC.SW0) for (let k = 0; k < 8; k++) { judged[k] = 0; I.litCt[k] = SC.cornerT(k) }
    while (cues.length && cues[0][0] <= t) { const [ct, f] = cues.shift()!; if (ct !== SC.SW0) f() }
    st = boostTo = t; holdSince = rt
  }
  if (import.meta.env.DEV || opts.mode === 'standalone') {
    (window as unknown as { __dbg: unknown }).__dbg = { mipFail: () => eng!.mipFail(), humAmp, ac, phase: () => phase, quality: () => quality, time: () => curT, prof: () => PROF, jump,
      w2s: (x: number, y: number) => { const c = SC.viewCam(st); return toScreen((x - c.x) * c.z + 960, (y - c.y) * c.z + 540) }, d2s: (x: number, y: number) => toScreen(x, y),
      corner: (k: number) => SC.cornerPos(k), live: (k: string) => SC.liveInfo(k),
      beats: () => swarmPerf0 ? SC.BEATS.map((_: number, k: number) => beatPerf(k)) : null, judgeLog: () => judgeLog, judged: () => judged.slice(),
      gate: () => { const [g, c] = gateNow(); return { gate: g, at: atGate(c), st, rt, hint: hintText, dry: I.hint ? +(I.hint.d || 0).toFixed(2) : null, chars: G.chars, wash: I.wash.filter((w: number) => w < 1e8).length, g: +G.g.toFixed(2), sinkX: Math.round(I.sinkX), whaleTaps: G.whaleTaps, ended } } }
  }

  if (opts.still !== undefined) {   // 截圖：直接畫故事時間 t 那一格
    root.classList.add('still'); gate.remove()
    const sq = new URLSearchParams(location.search)
    if (sq.get('judge')) I.judge.fill(+sq.get('judge')!)   // 截圖：八角都當作這個判定
    if (sq.get('first')) I.firstT = +sq.get('first')!     // 截圖：墨律在這個時間寫下
    const at = (t: number, line = '') => { cues.length = 0; I.rt = I.ct = t; for (let k = 0; k < 8; k++) I.litCt[k] = SC.cornerT(k); lineEl.textContent = line; lineEl.classList.toggle('on', !!line); lineEl.style.transition = 'none'; snapText = true; renderAt(t, 0.4) }
    Object.assign(window, { __renderAt: at, __story: { I }, __ready: true })
    at(opts.still)
    return exited
  }
  if (opts.mode === 'game') void start()
  else {
    gateLabel.textContent = '點一下開始'; gateNote.textContent = '約 2 分鐘，有聲音'
    gate.classList.add('ready')
    gate.addEventListener('click', () => { void start() }, on)
    if (location.search.includes('auto')) void start()
  }
  return exited
}
