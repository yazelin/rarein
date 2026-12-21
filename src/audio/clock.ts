export class SongClock {
  onEnded?: () => void
  private source?: AudioBufferSourceNode
  private offset = 0
  private startedAt = 0
  private timer?: ReturnType<typeof setTimeout>

  constructor(private ctx: AudioContext, private buffer: AudioBuffer, private loop = false) {}

  play(from?: number): void {
    if (from === undefined && this.source) return
    if (this.source) this.stopSource()
    this.offset = Math.max(0, Math.min(from ?? this.offset, this.buffer.duration))
    const source = this.ctx.createBufferSource()
    source.loop = this.loop
    source.buffer = this.buffer
    source.connect(this.ctx.destination)
    source.onended = () => this.checkTail(source)
    this.startedAt = this.ctx.currentTime
    this.source = source
    source.start(0, this.offset)
  }

  pause(): void {
    if (!this.source) return
    const position = this.time
    if (!this.source) return
    this.offset = position
    this.stopSource()
  }

  get playing(): boolean {
    this.updatePosition()
    return this.source !== undefined
  }

  get time(): number {
    return this.updatePosition()
  }

  private updatePosition(): number {
    if (!this.source) return this.offset
    const elapsed = this.ctx.currentTime - this.startedAt - (this.ctx.outputLatency ?? 0)
    const position = this.offset + Math.max(0, elapsed)
    if (this.loop) return position % this.buffer.duration
    if (position < this.buffer.duration) return position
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
