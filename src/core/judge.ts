import type { Note } from './chart'

export type Grade = 'perfect' | 'great' | 'good' | 'miss'
export const WINDOWS = { perfect: 0.045, great: 0.09, good: 0.135 }
/** 早晚統計：mean 是按到的音符平均差幾毫秒，正數是晚。 */
export type Timing = { early: number; late: number; count: number; mean: number }
export type JudgeEvent = { note: Note; grade: Grade; delta: number; heldStart?: boolean }
type Active = { start: JudgeEvent; next: number }

// 容許秒數相減時的浮點誤差。
const epsilon = 1e-9
export function grade(delta: number): Grade {
  const distance = Math.abs(delta)
  if (distance <= WINDOWS.perfect + epsilon) return 'perfect'
  if (distance <= WINDOWS.great + epsilon) return 'great'
  if (distance <= WINDOWS.good + epsilon) return 'good'
  return 'miss'
}

export class Judge {
  onStep?: (note: Note, index: number, lane: number) => void
  private consumed = new Set<number>()
  private hits = new Set<Note>()
  hasHit(note: Note) { return this.hits.has(note) }
  private pending: Set<Note>
  private active = new Set<Active>()
  private held = new Map<number, number>()
  private grades = { perfect: 0, great: 0, good: 0, miss: 0 }
  private combo = 0
  private maxCombo = 0
  /** 早按、晚按（完美以外）的次數，以及按到的音符時間差總和。 */
  private early = 0
  private late = 0
  private deltaSum = 0
  private deltaCount = 0
  private total: number

  constructor(notes: Note[]) {
    this.pending = new Set([...notes].sort((a, b) => a.t - b.t))
    this.total = notes.length
  }

  private finish(event: JudgeEvent) {
    if (event.grade !== 'miss') this.hits.add(event.note)
    this.grades[event.grade]++
    this.combo = event.grade === 'miss' ? 0 : this.combo + 1
    this.maxCombo = Math.max(this.maxCombo, this.combo)
    return event
  }

  private timing(rating: Grade, delta: number) {
    this.deltaSum += delta
    this.deltaCount++
    if (rating === 'perfect') return
    if (delta < 0) this.early++
    else this.late++
  }

  press(lane: number, t: number): JudgeEvent | null {
    for (const note of this.pending) {
      if (note.t > t + WINDOWS.good + epsilon) break
      const delta = t - note.t
      const rating = grade(delta)
      if (note.lane !== lane || rating === 'miss') continue
      // 起點優先，已用於音符的按鍵不能再算作滑動經過。
      this.held.delete(lane)
      this.consumed.add(lane)
      this.pending.delete(note)
      this.timing(rating, delta)
      const start = { note, grade: rating, delta }
      if (note.type === 'tap') return this.finish(start)
      this.active.add({ start, next: 1 })
      return start
    }
    if (!this.consumed.has(lane) && !this.held.has(lane)) this.held.set(lane, t)
    for (const active of this.active) {
      const { note } = active.start
      if (note.type !== 'slide' || !note.path!.includes(lane, active.next)) continue
      const result = this.advance(active, t)
      if (result) return result
    }
    return null
  }

  release(lane: number, t: number): JudgeEvent | null {
    let result: JudgeEvent | null = null
    for (const active of this.active) {
      const { note } = active.start
      if (note.type === 'hold' ? note.lane === lane : note.path!.includes(lane, active.next)) {
        result = this.advance(active, t, true) ?? result
      }
    }
    this.held.delete(lane)
    this.consumed.delete(lane)
    return result
  }

  private advance(active: Active, t: number, releasing = false): JudgeEvent | null {
    const { start } = active
    const { note } = start
    const end = note.t + note.len!
    let missedAt: number | undefined
    if (note.type === 'hold') {
      if (!releasing && t < end) return null
      if (t < end - WINDOWS.good - epsilon) missedAt = end
    } else {
      const path = note.path!
      const step = note.len! / (path.length - 1)
      while (active.next < path.length) {
        const due = note.t + step * active.next
        const since = this.held.get(path[active.next])
        // 即使兩幀相隔超過判定窗，仍檢查按住的區間。
        if (since !== undefined && since <= due + WINDOWS.good + epsilon &&
            t >= due - WINDOWS.good - epsilon) {
          this.onStep?.(note, active.next, path[active.next])
          active.next++
          continue
        }
        if (t <= due + WINDOWS.good + epsilon) return null
        missedAt = due
        break
      }
    }
    this.active.delete(active)
    return this.finish(missedAt === undefined ? start : { note, grade: 'miss', delta: t - missedAt })
  }

  tick(t: number): JudgeEvent[] {
    const events: JudgeEvent[] = []
    for (const note of this.pending) {
      if (note.t - WINDOWS.good > t + epsilon) break
      const lane = note.type === 'slide' ? note.path![0] : note.lane
      const since = this.held.get(lane)
      if (note.type === 'tap' || since === undefined || since >= note.t - WINDOWS.good - epsilon) continue
      this.pending.delete(note)
      this.held.delete(lane)
      this.consumed.add(lane)
      const start: JudgeEvent = { note, grade: 'good', delta: 0 }
      this.active.add({ start, next: 1 })
      events.push({ ...start, heldStart: true })
    }
    for (const active of this.active) {
      const result = this.advance(active, t)
      if (result) events.push(result)
    }
    for (const note of this.pending) {
      const delta = t - note.t
      if (delta <= WINDOWS.good + epsilon) break
      this.pending.delete(note)
      events.push(this.finish({ note, grade: 'miss', delta }))
    }
    return events
  }

  score() {
    const { perfect, great, good } = this.grades
    const accuracy = this.total ? (101 * perfect + 80 * great + 50 * good) / (100 * this.total) : 0
    const timing = { early: this.early, late: this.late, count: this.deltaCount,
      mean: this.deltaCount ? Math.round(this.deltaSum / this.deltaCount * 1000) : 0 }
    return { timing, grades: { ...this.grades }, combo: this.combo, maxCombo: this.maxCombo, accuracy }
  }
}
