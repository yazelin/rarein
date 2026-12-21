import type { Energy } from './backdrop'

const clamp = (x: number) => Math.max(0, Math.min(1, x))

/** 某一刻的拍子：pulse 在拍點上為 1、0.2 秒內收回 0；down 為每小節第一拍；chorus 為 1 表示在副歌段落。 */
export type Beat = { pulse: number; down: boolean; chorus: number }
const BEAT_DECAY = 0.2
export const NO_BEAT: Beat = { pulse: 0, down: false, chorus: 0 }

/** 由歌曲時間（已扣畫面偏移的時鐘時間）算出拍子，不另計時：同一個時間永遠得到同一個結果。 */
export function beatAt(time: number, e: Pick<Energy, 'bpm' | 'offset' | 'sections'>): Beat {
  const chorus = e.sections.some(s => s.kind === 'chorus' && time >= s.from && time < s.to) ? 1 : 0
  if (!(e.bpm > 0) || time < e.offset) return { pulse: 0, down: false, chorus }
  const beat = (time - e.offset) * e.bpm / 60
  const index = Math.floor(beat + 1e-9)
  const since = Math.max(0, beat - index) * 60 / e.bpm
  const k = clamp(1 - since / BEAT_DECAY)
  return { pulse: k * k, down: index % 4 === 0, chorus }
}

/** 墨圈在拍點上放大的比例：一般拍約 2.2％，小節第一拍 3％，副歌再加四成；motion 為律動倍數（強 1、弱 0.5、關 0）。 */
export function ringSwell(beat: Beat, motion: number) {
  return motion * beat.pulse * (beat.down ? 0.03 : 0.022) * (1 + 0.4 * beat.chorus)
}
