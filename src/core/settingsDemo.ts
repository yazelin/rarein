import type { Note } from './chart'
import { demoEvents, type DemoEvent } from './lesson'
import { laneOf } from './lexicon'

/** 設定頁示範段落：120 BPM、四小節（8 秒）一輪，跟校準用同一條鼓點。 */
export const DEMO_BPM = 120
export const DEMO_LOOP = 8
const SYLLABLES = ['kai', 'ton', 'sei', 'ra']
/** 示範歌詞唱完的時間，整行墨文在這時浮現。 */
export const DEMO_LINE = { syllables: SYLLABLES, end: 4.2 }

/** 固定不按的那一顆：讓「判定字」與「漏打音效」聽得到、看得到差別。 */
export const DEMO_MISSED: Note = { t: 5, lane: 4, type: 'tap', kind: 'inst' }
/** 故意晚 60 毫秒的那一顆：評「良好」。 */
const LATE: Note = { t: 1.5, lane: 0, type: 'tap', kind: 'inst' }
const LATE_BY = 0.06

/** 各種音符各出現一次：墨點、中央鼓點、歌詞、同時按、漏打、長按、滑動。 */
export const DEMO_NOTES: Note[] = [
  LATE,
  { t: 2, lane: 8, type: 'tap', kind: 'drum' },
  ...SYLLABLES.map((syl, i): Note => ({ t: 2.5 + i * 0.5, lane: laneOf(syl), syl, type: 'tap', kind: 'lyric' })),
  { t: 4.5, lane: 2, type: 'tap', kind: 'inst', group: 'demo' },
  { t: 4.5, lane: 6, type: 'tap', kind: 'inst', group: 'demo' },
  DEMO_MISSED,
  { t: 5.5, lane: 0, type: 'hold', len: 0.75, kind: 'inst' },
  { t: 6.5, lane: 5, type: 'slide', path: [5, 6, 7], len: 0.75, kind: 'inst' },
]

/** 自動演奏的按放：漏打那顆不按，良好那顆晚一點按。 */
export const DEMO_EVENTS: DemoEvent[] = demoEvents(DEMO_NOTES
  .filter(n => n !== DEMO_MISSED)
  .map(n => n === LATE ? { ...n, t: n.t + LATE_BY } : n))
