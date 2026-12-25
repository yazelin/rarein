import type { Note } from './chart'
import type { Grade, JudgeEvent } from './judge'

/** 教學關共用的節奏：慢速、固定拍，一輪四小節。 */
export const LESSON_BPM = 90
export const LESSON_BEAT = 60 / LESSON_BPM
export const LESSON_BARS = 4
export const LESSON_LOOP = LESSON_BARS * 4 * LESSON_BEAT
/** 教學的音符飛行秒數：比正式遊戲（0.9 秒）慢。 */
export const LESSON_APPROACH = 1.4

export type Device = 'keyboard' | 'touch'
const RANK: Record<Grade, number> = { miss: 0, good: 1, great: 2, perfect: 3 }
export const GRADE_NAME: Record<Grade, string> = { perfect: '完美', great: '良好', good: '可', miss: '失' }

export type Lesson = {
  id: string
  /** 步驟旁的短標籤。 */
  hint: string
  title: string
  /** 一句話說明，鍵盤與觸控各一份；keys 是目前綁定的鍵名（九個，lane 0 到 8）。 */
  body: Record<Device, (keys: string[]) => string>
  /** 一句話補充：畫面上要看什麼。 */
  look: string
  /** 連續幾次達標才過關，以及達標的最低等級。 */
  need: number
  min: Grade
  notes: Note[]
}

const at = (beat: number) => beat * LESSON_BEAT
const tap = (beat: number, lane: number, extra: Partial<Note> = {}): Note =>
  ({ t: at(beat), lane, type: 'tap', kind: lane === 8 ? 'drum' : 'inst', ...extra })
const hold = (beat: number, lane: number, len: number): Note =>
  ({ t: at(beat), lane, type: 'hold', len: at(len), kind: 'inst' })
const slide = (beat: number, path: number[], len: number): Note =>
  ({ t: at(beat), lane: path[0], type: 'slide', path, len: at(len), kind: 'inst' })
const lyric = (beat: number, syl: string, lane: number, extra: Partial<Note> = {}): Note =>
  ({ t: at(beat), lane, type: 'tap', kind: 'lyric', syl, ...extra })

const clockwise = (keys: string[]) => keys.slice(0, 8).join('　')

export const LESSONS: Lesson[] = [
  { id: 'corners', hint: '角上的音符', title: '八個角，八個鍵',
    body: {
      keyboard: keys => `墨點飛到角上的圈時，按那個角的鍵。由正上方順時針是 ${clockwise(keys)}。`,
      touch: () => '墨點飛到角上的圈時，用手指點那一片扇形。',
    },
    look: '圈旁的字母就是對應的鍵。', need: 3, min: 'great',
    notes: [0, 1, 2, 3, 4, 5, 6, 7].map((lane, i) => tap(2 + i, lane)) },
  { id: 'center', hint: '中央的圈', title: '中央的墨環',
    body: {
      keyboard: keys => `墨環縮到中央的圈時，按 ${keys[8]}。`,
      touch: () => '墨環縮到中央時，點中央的圓。',
    },
    look: '中央是鼓點的重拍。', need: 3, min: 'great',
    notes: [2, 3.5, 5, 6.5, 8, 9.5].map(b => tap(b, 8)) },
  { id: 'kinds', hint: '墨點與墨文', title: '墨點與墨文',
    body: {
      keyboard: () => '小墨點是伴奏，帶墨文的是歌詞。外觀不同，按法一樣：飛到圈上就按。',
      touch: () => '小墨點是伴奏，帶墨文的是歌詞。外觀不同，按法一樣：飛到圈上就點。',
    },
    look: '兩種都要按，一個都不能漏。', need: 3, min: 'great',
    notes: [tap(2, 0), lyric(3, 'ta', 1), tap(4, 3), lyric(5, 'va', 4), tap(6, 6), lyric(7, 'la', 7), tap(8, 2), lyric(9, 'ma', 5)] },
  { id: 'hold', hint: '長按', title: '按住不放',
    body: {
      keyboard: () => '音符拖著墨痕。到圈時按下並按住，墨痕走完才放開，放太早算失誤。',
      touch: () => '音符拖著墨痕。到圈時手指按下不放，墨痕走完才抬起，抬太早算失誤。',
    },
    look: '墨痕的尾端，就是放開的時間。', need: 3, min: 'great',
    notes: [hold(2, 0, 1.5), hold(5, 4, 1.5), hold(8, 6, 1.5), hold(11, 2, 1.5)] },
  { id: 'chord', hint: '同時按', title: '朱紅相連，同時按',
    body: {
      keyboard: keys => `朱紅的線連起來的音符要一起按，例如 ${keys[0]} 加 ${keys[8]}。`,
      touch: () => '朱紅的線連起來的音符要一起點，兩根手指同時落下。',
    },
    look: '最常見的是角加中央，副歌最多四個。', need: 4, min: 'great',
    notes: [
      tap(2, 0, { group: 'a' }), tap(2, 8, { group: 'a' }),
      tap(4.5, 4, { group: 'b' }), tap(4.5, 8, { group: 'b' }),
      tap(7, 2, { group: 'c' }), tap(7, 8, { group: 'c' }),
      tap(9.5, 6, { group: 'd' }), tap(9.5, 1, { group: 'd', kind: 'lyric', syl: 'ta' }), tap(9.5, 8, { group: 'd' }),
    ] },
  { id: 'slide', hint: '滑動', title: '沿著墨滑過去',
    body: {
      keyboard: () => '朱紅圈是起點，淡墨點線是路線。起點按下後，依序按過路線上的每個鍵。',
      touch: () => '朱紅圈是起點，淡墨點線是路線。手指按在起點，沿路線滑過每片扇形，不要抬起。',
    },
    look: '普通譜只有三格的短滑動，困難譜會繞整圈。', need: 2, min: 'great',
    notes: [slide(2, [0, 1, 2], 1.5), slide(5, [4, 5, 6], 1.5), slide(8, [0, 1, 2, 3, 4, 5, 6, 7], 3)] },
  { id: 'negate', hint: '否定與孤島', title: '否定記號 ha',
    body: {
      keyboard: keys => `中央的 ha 表示否定，先按 ${keys[8]}。接著那個被切開的孤島音符，照一般音符按。`,
      touch: () => '中央的 ha 表示否定，先點中央。接著那個被切開的孤島音符，照一般音符點。',
    },
    look: '孤島的墨團被切成兩半，與一般音符不同。', need: 4, min: 'great',
    notes: [
      { ...tap(2, 8), kind: 'ha', syl: 'ha' }, lyric(3, 'ta', 1, { island: true }),
      { ...tap(5, 8), kind: 'ha', syl: 'ha' }, lyric(6, 'ra', 3, { island: true }),
      { ...tap(8, 8), kind: 'ha', syl: 'ha' }, lyric(9, 'va', 4, { island: true }),
      { ...tap(11, 8), kind: 'ha', syl: 'ha' }, lyric(12, 'la', 7, { island: true }),
    ] },
  { id: 'judge', hint: '判定與校準', title: '判定的鬆緊',
    body: {
      keyboard: () => '按得越準等級越高。完美 ±45 毫秒、良好 ±90 毫秒、可 ±135 毫秒，更遠就是失。',
      touch: () => '點得越準等級越高。完美 ±45 毫秒、良好 ±90 毫秒、可 ±135 毫秒，更遠就是失。',
    },
    look: '總覺得偏早或偏晚，請到「練習與設定」校準。', need: 4, min: 'good',
    notes: [tap(2, 0), tap(3, 8), tap(4, 4), tap(5, 8), tap(6, 2), tap(7, 8), tap(8, 6), tap(9, 8)] },
]

/** 達標等級的判斷。 */
export const atLeast = (grade: Grade, min: Grade) => RANK[grade] >= RANK[min]

/**
 * 連續達標計數。長按與滑動只在「完成或失誤」時算一次，起點的按下不算。
 * 一次不達標（等級不足或失誤）就歸零。
 */
export class Streak {
  count = 0
  private started = new Set<Note>()
  constructor(readonly need: number, readonly min: Grade) {}

  /** 回傳這個事件是否為一個音符的最終結果，以及目前是否已過關。 */
  push(event: JudgeEvent): { final: boolean; passed: boolean } {
    const { note, grade } = event
    let final = note.type === 'tap' || grade === 'miss' || this.started.has(note)
    if (!final) this.started.add(note)
    if (final) this.count = atLeast(grade, this.min) ? this.count + 1 : 0
    return { final, passed: this.count >= this.need }
  }

  get passed() { return this.count >= this.need }

  reset() {
    this.count = 0
    this.started.clear()
  }
}

/** 示範用的按放事件：t 是譜面時間。長按按住到尾端，滑動依序按過每個角並維持到結束。 */
export type DemoEvent = { t: number; lane: number; on: boolean }
const TAP_HOLD = 0.2
export function demoEvents(notes: Note[]): DemoEvent[] {
  const events: DemoEvent[] = []
  for (const n of notes) {
    if (n.type === 'tap') events.push({ t: n.t, lane: n.lane, on: true }, { t: n.t + TAP_HOLD, lane: n.lane, on: false })
    else if (n.type === 'hold') events.push({ t: n.t, lane: n.lane, on: true }, { t: n.t + n.len!, lane: n.lane, on: false })
    else {
      const path = n.path!
      const step = n.len! / (path.length - 1)
      path.forEach((lane, i) => events.push({ t: n.t + step * i, lane, on: true }))
      // 路線上的鍵在滑動結束時一併放開。
      path.forEach(lane => events.push({ t: n.t + n.len! + 0.05, lane, on: false }))
    }
  }
  return events.sort((a, b) => a.t - b.t || Number(a.on) - Number(b.on))
}
