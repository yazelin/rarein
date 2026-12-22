import { clearKind } from '../ui/stats'
import { mediaUrl } from '../media'
import { SongClock } from '../audio/clock'
import { lyricDisplay, type Chart } from '../core/chart'
import { phraseGlyphs } from '../core/lexicon'
import { motionScale, saveSettings, type Settings } from '../settings'
import { volumeControl } from '../ui/volume'
import type { Backdrop } from '../render/backdrop'
import { book, getBest, warn } from '../records'
import { comboMilestone, createHud } from '../ui/hud'
import { HitSound } from '../audio/hitsound'
import { playIntro, playOutro } from '../ui/cinema'
import { resultView } from '../ui/result'
import { rendererFor, session, visualTime } from './session'
import { read, type ListedSong } from '../songs'
import { back, button } from './select'
import { larchVolume, onLarchVolume, setPauseHandler } from '../larch'
import { keyLabel } from '../input/keymap'

export async function play(root: HTMLElement, canvas: HTMLCanvasElement, ctx: AudioContext,
  song: ListedSong, level: Chart['level'], settings: Settings, signal: AbortSignal,
  restart: () => void, device: keyof Settings['offset'], backdrop?: Backdrop) {
  const [app, buffer, chart, metadata] = await Promise.all([
    rendererFor(canvas),
    fetch(mediaUrl(song.dir, song.audio)).then(r => { if (!r.ok) throw new Error(song.audio); return r.arrayBuffer() }).then(data => ctx.decodeAudioData(data)),
    read(song.dir + '/' + song.charts[level].file).then(r => r.json() as Promise<Chart>),
    read(song.dir + '/song.json').then(r=>r.json()),
  ])
  if (signal.aborted) return
  song = {...song,lines:metadata.lines}
  // 墨文歌寫墨文字形；中文、法文歌校對過才顯示歌詞文字；沒校對過的不顯示歌詞。
  // 設定把歌詞關掉時，墨文字形與歌詞字都不顯示（音符照常）。
  const display = settings.lyrics ? lyricDisplay({ language: chart.language ?? song.language, lyricsVerified: song.lyricsVerified }) : 'none'
  const fade = settings.backgroundFade
  const out = ctx.createGain()
  out.connect(ctx.destination)
  out.gain.value = larchVolume()
  const offVolume = onLarchVolume(v => { out.gain.value = v })
  signal.addEventListener('abort', () => { offVolume(); setPauseHandler(null) }, { once: true })
  const clock = new SongClock(ctx, buffer, false, out)
  await backdrop?.load(song.dir)
  if (signal.aborted) return
  const before = getBest(song.id, level)
  const hud = createHud(song, level, backdrop?.energy)
  const caption = document.createElement('p')
  caption.className = 'hud-lyric'
  caption.dataset.role = 'lyric'
  if (display === 'text') hud.el.append(caption)
  let captionLine = -1
  const pause = button('暫停', () => {
    if (clock.playing) {
      pausePlayback()
    }
  })
  pause.id = 'pause'
  function resume() {
    root.replaceChildren(pause, hud.el)
    canvas.focus()
    void ctx.resume()
    clock.play()
    app.start()
  }
  function menu(text: string, canResume: boolean, detail?: HTMLElement, cls?: string) {
    app.stop()
    const dialog = document.createElement('dialog')
    dialog.open = true
    if (cls) dialog.className = cls
    const title = document.createElement('h2')
    title.textContent = text
    dialog.append(title)
    if (detail) dialog.append(detail)
    const actions = document.createElement('div')
    actions.className = 'actions'
    if (canResume) actions.append(button('繼續', resume, 'seal'))
    actions.append(button(canResume ? '重來' : '再挑戰', restart, canResume ? undefined : 'seal'), back())
    dialog.append(actions)
    if (!canResume) warn(dialog)
    root.replaceChildren(dialog)
  }
  // 暫停選單：打擊音效音量（跟練習與設定同一個值），改了立刻生效並存檔。
  const store = () => { try { return window.localStorage } catch { return null } }
  function paused() {
    menu('已暫停', true, volumeControl(settings, () => saveSettings(store(), settings), () => { void ctx.resume(); sound.hit(0, 'perfect') }), 'paused')
  }
  let opening = settings.cinematic
  let pauseAfterIntro = false
  window.addEventListener('keydown', e => {
    if (e.code !== 'Escape' || e.repeat) return
    if (opening) pauseAfterIntro = true
    else pause.click()
  }, { signal })
  // Larch 蓋上畫面（存檔、選單、劇情卡）時，跟按暫停鍵、Esc 走同一條路。
  setPauseHandler(() => {
    if (opening) pauseAfterIntro = true
    else pause.click()
  })
  let finished = false
  clock.onEnded = () => {
    if (finished || signal.aborted) return
    finished = true
    sound.stopAll()
    judge.tick(Infinity)
    const score = judge.score()
    book.save(song.id, level, score.accuracy, score.maxCombo, clearKind(score.grades), buffer.duration)
    const clear = clearKind(score.grades)
    const show = (stamped: boolean) => {
      if (signal.aborted) return
      menu('演奏結束', false, resultView(song, level, judge.score(), chart.notes.length, before), stamped ? 'result stamped' : 'result')
    }
    if (settings.cinematic) void playOutro(clear, signal, () => sound.stamp()).then(({ stamped }) => show(stamped))
    else show(false)
  }

  let line = 0
  let bgLine = 0
  let bgOn = false
  if (backdrop) {
    backdrop.source = () => clock.playing ? visualTime(clock.time, settings, device) : null
    // 背景淡化：活墨層與畫面律動一起壓淡，音符與角不變。
    backdrop.setStrength(1 - fade)
    backdrop.setMotion(motionScale(settings.motion) * (1 - fade))
    signal.addEventListener('abort', () => { backdrop.source = null; backdrop.setLyric([]) }, { once: true })
  }
  const sound = new HitSound(ctx, () => settings.hitVolume * larchVolume())
  let combo = 0
  let hintsShown: boolean | undefined
  let live: ReturnType<typeof session> | undefined = undefined
  live = session(app, canvas, clock, chart, settings, signal, device, paused, (stage, time) => {
    const sc = judge.score()
    hud.update(time, sc.grades, sc.combo)
    // 連段到 50、100、200（之後每 100）：墨圈甩一圈墨。律動關時不甩。
    if (comboMilestone(combo, sc.combo) && settings.motion !== 'off') {
      stage.milestone()
      backdrop?.sweep(motionScale(settings.motion) * (1 - fade))
    }
    combo = sc.combo
    // 角上的按鍵字母：照目前按鍵配置，觸控遊玩時收起。
    const hints = settings.keyHints && live?.device !== 'touch'
    if (hints !== hintsShown) {
      hintsShown = hints
      stage.setKeyHints(hints ? settings.keys.map(keyLabel) : null)
    }
    if (display === 'text') {
      const current = song.lines.findIndex(l => time >= l.t0 - 0.2 && time < l.t1 + 0.4)
      if (current !== captionLine) {
        captionLine = current
        if (current >= 0) {
          const { text, translation } = song.lines[current]
          caption.replaceChildren(text)
          // 有逐行翻譯的歌：原文下方小一級顯示譯文。
          if (translation) caption.append(Object.assign(document.createElement('small'), { textContent: translation }))
        }
        caption.classList.toggle('on', current >= 0)
      }
    }
    if (display !== 'glyph') return
    // 背景：一行開唱前淡淡浮現整行墨文，唱完後散去。
    if (backdrop && bgLine < song.lines.length) {
      const l = song.lines[bgLine]
      if (!bgOn && time >= l.t0 - 0.3) {
        const syllables = chart.notes.filter(n => n.line === bgLine && n.syl).map(n => n.syl!)
        if (syllables.length) { backdrop.setLyric(phraseGlyphs(syllables)); bgOn = true }
        else bgLine++
      } else if (bgOn && time >= l.t1 + 0.5) { backdrop.setLyric([]); bgOn = false; bgLine++ }
    }
    if (line < song.lines.length && time >= song.lines[line].t1) {
      const syllables = chart.notes.filter(n => n.line === line && n.syl).map(n => n.syl!)
      if (syllables.length) stage.showLineGlyph(phraseGlyphs(syllables))
      line++
    }
  }, undefined, backdrop, sound)
  const { judge, pausePlayback, stage } = live!
  stage.judgeText = settings.judgeText
  stage.setBackgroundFade(fade)
  // 簡單譜只用上右下左與中央，沒用到的四個斜角畫淡。
  if (level === 'easy') stage.setDimLanes([1, 3, 5, 7])
  if (opening) {
    root.replaceChildren()
    const started = await playIntro({ title: song.title, artist: song.artist, level, lv: song.levels?.[level], best: before }, signal)
    if (signal.aborted) return
    if (!started) pauseAfterIntro = true
  }
  opening = false
  if (document.hidden || pauseAfterIntro) paused()
  else resume()
}
