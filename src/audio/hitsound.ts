import type { Grade } from '../core/judge'

/**
 * 擊中音效：全部用 Web Audio 現場合成，不帶音檔也就沒有授權問題。
 * 完美＝清脆的筆觸加一滴水；良好稍悶；可更輕；失是低沉的墨散聲。
 * 中央 S 帶一聲鼓身，角上只有筆觸與水滴。長按持續中有一層輕微的墨擦聲，放開時收尾。
 * 同一瞬間的多個按鍵只響一次，避免同時按疊成一聲爆音。
 */
type Voice = { filter: number; q: number; len: number; amp: number; drop?: { from: number; to: number; len: number; amp: number }; low?: boolean }
const VOICES: Record<Grade, Voice> = {
  perfect: { filter: 4200, q: 1.3, len: 0.055, amp: 0.85, drop: { from: 1700, to: 640, len: 0.1, amp: 0.34 } },
  great: { filter: 2900, q: 1, len: 0.05, amp: 0.62, drop: { from: 1250, to: 560, len: 0.08, amp: 0.18 } },
  good: { filter: 1700, q: 0.8, len: 0.045, amp: 0.4 },
  miss: { filter: 520, q: 0.6, len: 0.24, amp: 0.46, low: true },
}
/** 這個間隔內的第二聲以後視為同一次按下。 */
export const MERGE_WINDOW = 0.035
/** 整體音量的上限，讓音效不蓋過歌曲。 */
export const CEILING = 0.55

/** 每個 AudioContext 只建一個輸出節點，重玩與換頁都共用，不會越積越多。 */
const buses = new WeakMap<object, GainNode>()

export class HitSound {
  private noise?: AudioBuffer
  private last = -Infinity
  private holds = new Map<number, { source: AudioBufferSourceNode; gain: GainNode }>()

  constructor(private ctx: AudioContext, private volume: () => number) {}

  private level() {
    const v = this.volume()
    return Number.isFinite(v) ? Math.max(0, Math.min(1, v)) * CEILING : 0
  }

  private bus(level: number) {
    let out = buses.get(this.ctx)
    if (!out) {
      out = this.ctx.createGain()
      out.connect(this.ctx.destination)
      buses.set(this.ctx, out)
    }
    out.gain.value = level
    return out
  }

  private noiseBuffer() {
    if (!this.noise) {
      const rate = this.ctx.sampleRate
      const buffer = this.ctx.createBuffer(1, Math.floor(rate * 0.4), rate)
      const data = buffer.getChannelData(0)
      // 固定種子的雜訊，每次聽起來一樣。
      let x = 12345
      for (let i = 0; i < data.length; i++) { x = (x * 1664525 + 1013904223) >>> 0; data[i] = x / 2147483648 - 1 }
      this.noise = buffer
    }
    return this.noise
  }

  /** 按下的瞬間呼叫，不等判定畫面。回傳是否真的發了聲。 */
  hit(lane: number, grade: Grade): boolean {
    const level = this.level()
    if (level <= 0) return false
    const t = this.ctx.currentTime
    if (t - this.last < MERGE_WINDOW && t >= this.last) return false
    this.last = t
    const out = this.bus(level)
    const voice = VOICES[grade]
    const center = lane === 8
    const when = t + 0.002
    // 筆觸：一小段帶通雜訊
    const source = this.ctx.createBufferSource()
    source.buffer = this.noiseBuffer()
    const filter = this.ctx.createBiquadFilter()
    filter.type = voice.low ? 'lowpass' : 'bandpass'
    filter.frequency.value = voice.filter * (center ? 0.62 : 1)
    filter.Q.value = voice.q
    const gain = this.ctx.createGain()
    const peak = voice.amp * (center ? 0.9 : 1)
    gain.gain.setValueAtTime(0.0001, when)
    gain.gain.linearRampToValueAtTime(peak, when + 0.003)
    gain.gain.exponentialRampToValueAtTime(0.0001, when + voice.len)
    source.connect(filter).connect(gain).connect(out)
    source.start(when, ((lane * 0.037) % 0.2))
    source.stop(when + voice.len + 0.05)
    // 水滴：音高隨角稍有不同，聽起來有一點旋律
    if (voice.drop) this.tone(out, voice.drop.from * (1 + 0.045 * (lane % 4)), voice.drop.to, voice.drop.len, voice.drop.amp, when + 0.012)
    // 中央：鼓身。失誤：低沉的墨散
    if (center && !voice.low) this.tone(out, 200, 92, 0.11, grade === 'perfect' ? 0.55 : 0.4, when)
    if (voice.low) this.tone(out, 130, 62, 0.22, 0.4, when)
    return true
  }

  private tone(out: AudioNode, from: number, to: number, len: number, amp: number, when: number) {
    const osc = this.ctx.createOscillator()
    osc.type = 'sine'
    osc.frequency.setValueAtTime(from, when)
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, to), when + len)
    const gain = this.ctx.createGain()
    gain.gain.setValueAtTime(0.0001, when)
    gain.gain.linearRampToValueAtTime(amp, when + 0.004)
    gain.gain.exponentialRampToValueAtTime(0.0001, when + len)
    osc.connect(gain).connect(out)
    osc.start(when)
    osc.stop(when + len + 0.03)
  }

  /** 長按開始：持續一層很輕的墨擦聲。 */
  step(lane: number) {
    const level = this.level()
    if (level > 0) this.tone(this.bus(level), 1000 + lane * 35, 450, 0.04, 0.4, this.ctx.currentTime)
  }

  holdStart(lane: number) {
    const level = this.level()
    if (level <= 0 || this.holds.has(lane)) return
    const out = this.bus(level)
    const source = this.ctx.createBufferSource()
    source.buffer = this.noiseBuffer()
    source.loop = true
    const filter = this.ctx.createBiquadFilter()
    filter.type = 'bandpass'
    filter.frequency.value = lane === 8 ? 900 : 1900
    filter.Q.value = 0.9
    const gain = this.ctx.createGain()
    const t = this.ctx.currentTime
    gain.gain.setValueAtTime(0.0001, t)
    gain.gain.linearRampToValueAtTime(0.07, t + 0.06)
    source.connect(filter).connect(gain).connect(out)
    source.start(t)
    this.holds.set(lane, { source, gain })
  }

  /** 長按放開：墨擦聲收掉，補一個很輕的收尾點。 */
  holdEnd(lane: number, finished = true) {
    const hold = this.holds.get(lane)
    if (!hold) return
    this.holds.delete(lane)
    const t = this.ctx.currentTime
    hold.gain.gain.cancelScheduledValues(t)
    hold.gain.gain.setValueAtTime(hold.gain.gain.value, t)
    hold.gain.gain.linearRampToValueAtTime(0.0001, t + 0.08)
    hold.source.stop(t + 0.1)
    if (finished && this.level() > 0) this.tone(this.bus(this.level()), 1500, 900, 0.07, 0.14, t + 0.01)
  }

  /** 蓋章落下的一聲悶響（全連、全完美演出用）。 */
  stamp() {
    const level = this.level()
    if (level <= 0) return
    const out = this.bus(level)
    const t = this.ctx.currentTime + 0.002
    this.tone(out, 150, 48, 0.32, 0.8, t)
    this.tone(out, 420, 120, 0.1, 0.25, t)
  }

  stopAll() {
    for (const lane of [...this.holds.keys()]) this.holdEnd(lane, false)
  }
}
