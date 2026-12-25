/** 開始播放後這段時間內（秒）還讀得到第一筆輸出延遲就採用。 */
const LATENCY_SETTLE = 1

export class SongClock {
  onEnded?: () => void
  private source?: AudioBufferSourceNode
  private offset = 0
  private latency = 0
  private completedLoops = 0
  private startedAt = 0
  private timer?: ReturnType<typeof setTimeout>

  constructor(private ctx: AudioContext, private buffer: AudioBuffer, private loop = false, private output: AudioNode = ctx.destination) {}

  play(from?: number): void {
    if (from === undefined && this.source) return
    if (this.source) this.stopSource()
    this.offset = Math.max(0, Math.min(from ?? this.offset, this.buffer.duration))
    const source = this.ctx.createBufferSource()
    source.loop = this.loop
    source.buffer = this.buffer
    source.connect(this.output)
    source.onended = () => this.checkTail(source)
    if (from !== undefined) this.completedLoops = 0
    this.latency = this.ctx.outputLatency ?? 0
    this.startedAt = this.ctx.currentTime
    this.source = source
    source.start(0, this.offset)
  }

  pause(): void {
    if (!this.source) return
    const position = this.updatePosition()
    if (!this.source) return
    if (this.loop) this.completedLoops += Math.floor(position / this.buffer.duration)
    this.offset = this.loop ? position % this.buffer.duration : position
    this.stopSource()
  }

  get playing(): boolean {
    this.updatePosition()
    return this.source !== undefined
  }

  get time(): number {
    return this.sample().time
  }

  // 圈數和圈內時間取自同一次讀值，避免跨圈時把上一圈末尾當作新圈的時間。
  sample() {
    const position = this.updatePosition()
    const duration = this.buffer.duration
    return {
      time: this.loop ? position % duration : position,
      loopIndex: this.loop ? this.completedLoops + Math.floor(position / duration) : 0,
    }
  }

  private updatePosition(): number {
    if (!this.source) return this.offset
    // 音訊剛恢復時輸出延遲常回報 0，過一下才有值；不補上的話，照聲音按會整首偏晚。
    // 只補開頭這一次，之後固定不動，免得數值跳動讓音符跟著抖。
    if (!this.latency && this.ctx.currentTime - this.startedAt < LATENCY_SETTLE) this.latency = this.ctx.outputLatency || 0
    const elapsed = this.ctx.currentTime - this.startedAt - this.latency
    const position = this.offset + Math.max(0, elapsed)
    if (this.loop || position < this.buffer.duration) return position
    this.offset = this.buffer.duration
    this.clearSource()
    this.onEnded?.()
    return this.buffer.duration
  }

  // The last samples may still be in the output queue when the source ends.
  private checkTail(source: AudioBufferSourceNode): void {
    if (source !== this.source) return
    const remaining = this.buffer.duration - this.time
    if (remaining > 0) {
      this.timer = setTimeout(() => this.checkTail(source), Math.max(10, remaining * 1000))
    }
  }

  private clearSource(): void {
    clearTimeout(this.timer)
    if (this.source) this.source.onended = null
    this.source = undefined
  }

  private stopSource(): void {
    const source = this.source
    this.clearSource()
    source?.stop()
  }
}

export function autoPauseOnHidden(doc: Document, clock: SongClock, onPaused: () => void): () => void {
  function onChange() {
    if (doc.visibilityState === 'hidden' && clock.playing) {
      clock.pause()
      onPaused()
    }
  }
  doc.addEventListener('visibilitychange', onChange)
  return () => doc.removeEventListener('visibilitychange', onChange)
}
