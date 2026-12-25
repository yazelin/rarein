import { laneOf } from './lexicon'

export type Note = {
  t: number
  lane: number
  type: 'tap' | 'hold' | 'slide'
  len?: number
  path?: number[]
  kind: 'lyric' | 'ha' | 'drum' | 'inst'
  syl?: string
  /** 非墨文歌（中文、法文）歌詞音符的開頭子音：中文是拼音聲母、法文英文是音素，空字串是沒有子音。 */
  onset?: string
  island?: boolean
  group?: string
  line?: number
  phrase?: number
}

export type Song = {
  id: string
  title: string
  artist: string
  bpm: number
  offset: number
  audio: string
  youtube?: string
  /** MV 與音檔的時間差（秒，預設 0）；選歌頁的 MV 預覽從「試聽起點加這個值」開始。 */
  mvOffset?: number
  /** 遊戲自帶的 MV 影片（橫式 16:9 mp4，相對歌曲資料夾）；有它就不用 YouTube。 */
  video?: string
  /** 直式（9:16）版本，手機直式時優先。 */
  videoPortrait?: string
  duration: number
  /** 選歌畫面顯示的難度等級數字，由作者依譜面密度訂定。 */
  levels?: Partial<Record<Level, number>>
  /** 歌詞語言：墨文（預設）、中文、法文、英文。非墨文歌的音符不畫墨文字形。 */
  language?: Language
  /** 歌詞是否校對過；false 時遊戲裡不顯示歌詞文字（譜面照常）。 */
  lyricsVerified?: boolean
  /** 作者署名與連結（選歌頁、結算頁、收錄曲目頁顯示）。 */
  credits?: Credits
  lines: { t0: number; t1: number; text: string; say: string; notes?: boolean; translation?: string }[]
  sections: { from: number; to: number; kind: 'verse' | 'chorus' | 'bridge' | 'other' }[]
}

export type Language = 'ink' | 'zh' | 'fr' | 'en'
export type Credits = {
  author: string; authorRole?: string; work?: string; workUrl?: string; videoUrl?: string; translator?: string
  /** Larch 商店作品編號；tools/larch_meta.py 依此抓資料存成 songs/<代號>/larch.json。 */
  larchGameId?: string
  /** 沒有對應 Larch 作品時，只抓這位 Larch 作者（代稱）的資料。 */
  larchCreator?: string
}

/** 難度：簡單（五個鍵）、普通（九個鍵，一字一點，偶爾一個長按或短滑動）、困難（加鼓點、長按、滑動）。 */
export type Level = 'easy' | 'normal' | 'hard'
export const LEVELS: Level[] = ['easy', 'normal', 'hard']
export const LEVEL_NAMES: Record<Level, string> = { easy: '簡單', normal: '普通', hard: '困難' }

export type Chart = { song: string; level: Level; notes: Note[]; language?: Language }

/** 簡單譜只用上、右、下、左四個角與中央（W、D、X、A、S）。 */
export const EASY_LANES = [0, 2, 4, 6, 8]
/** 簡單譜八個角兩兩合併：W+E→W、D+C→D、X+Z→X、A+Q→A。 */
export const easyLane = (lane: number) => lane === 8 ? 8 : 2 * Math.floor(lane / 2)
/** 簡單譜任兩顆音符的最短間隔（秒）。 */
export const EASY_MIN_GAP = 0.25

/** 普通譜的滑動最多幾格：先習慣短的，長滑留給困難。 */
export const NORMAL_SLIDE_MAX = 3

/** 這首歌的歌詞音符有沒有墨文字形可畫（只有墨文歌有）。 */
export function inkGlyphs(source: { language?: Language }) {
  return (source.language ?? 'ink') === 'ink'
}

/**
 * 遊戲中歌詞的顯示方式：墨文歌寫墨文字形；中文法文歌校對過才顯示歌詞文字，否則都不顯示。
 * lyricsVerified 只對中文、法文歌有效：墨文歌的字形就是譜面本身，不因未校對而隱藏。
 */
export function lyricDisplay(song: Pick<Song, 'language' | 'lyricsVerified'>): 'glyph' | 'text' | 'none' {
  if (inkGlyphs(song)) return 'glyph'
  return song.lyricsVerified === false ? 'none' : 'text'
}

function validLane(lane: number) {
  return Number.isInteger(lane) && lane >= 0 && lane <= 8
}

function adjacent(a: number, b: number) {
  const diff = Math.abs(a - b)
  return a === 8 || b === 8 || diff === 1 || diff === 7
}

function simultaneous(a: number, b: number) {
  return Math.max(a, b) < Math.min(a, b) + 0.01
}

/** 同一個角兩次按下的最短間隔（秒）。 */
export const MIN_SAME_LANE = 0.09

export function validateChart({ level, notes, language: chartLanguage }: Chart, song: Song): string[] {
  const errors: string[] = []
  const groups = new Map<string, number[]>()
  const language = chartLanguage ?? song.language ?? 'ink'
  // 非墨文歌：同一個開頭子音永遠落在同一個角（作者 12-21 定「聲母對墨文子音」）。
  const onsetLane = new Map<string, number>()
  function report(index: number, message: string) {
    errors.push(`音符 ${index}：${message}。`)
  }

  notes.forEach(({ t, lane, type, len = 0, path, kind, syl, group, onset }, i) => {
    const prev = notes[i - 1]
    if (!Number.isFinite(t) || t < 0) report(i, '起始時間須為非負有限數')
    if (prev && t < prev.t) report(i, '時間早於前一個音符')
    if (!Number.isFinite(len) || len < 0) report(i, '時長須為非負有限數')
    if (t + len > song.duration) report(i, '結束時間超過曲長')
    if (!validLane(lane)) report(i, '方位須為 0 到 8 的整數')
    if (kind === 'lyric' && language !== 'ink') {
      if (!syl) report(i, '歌詞音符須有音節文字')
      if (typeof onset !== 'string') report(i, '非墨文歌詞須標開頭子音')
      else if (lane === 8) report(i, '歌詞音符不可在中央')
      else if (onsetLane.has(onset) && onsetLane.get(onset) !== lane) report(i, `開頭子音「${onset || '無'}」須落在同一個角`)
      else onsetLane.set(onset, lane)
    } else if (kind === 'ha' && language !== 'ink') {
      report(i, '只有墨文歌有 ha')
    } else if (kind === 'lyric') {
      try {
        const expected = laneOf(syl ?? '')
        if (syl === 'ha') report(i, '音節 ha 須使用「ha」類別')
        else if ((level === 'easy' ? easyLane(expected) : expected) !== lane) report(i, '歌詞方位與音節不符')
      } catch {
        report(i, '無法辨識歌詞音節')
      }
    }
    if ((kind === 'ha' || kind === 'drum') && lane !== 8) report(i, '太鼓與 ha 須在中央')

    if (type === 'slide') {
      if (!path || path.length < 2 || !path.every(validLane)) {
        report(i, '滑動路線須有至少兩個有效方位')
      } else if (lane !== path[0]) {
        report(i, '滑動起點須與軌道一致')
      } else if (path.some((b, j) => j > 0 && !adjacent(path[j - 1], b))) {
        report(i, '滑動須經過相鄰的角或中央')
      }
    }

    const together = prev && simultaneous(prev.t, t)
    if (level === 'easy') {
      if (!EASY_LANES.includes(lane)) report(i, '簡單譜只能用上、右、下、左與中央')
      if (type === 'hold') report(i, '簡單譜不可長按')
      if (type === 'slide') report(i, '簡單譜不可滑動')
      if (together || group !== undefined) report(i, '簡單譜不可同時按')
      else if (prev && t - prev.t < EASY_MIN_GAP - 1e-6) report(i, `簡單譜音符至少相隔 ${EASY_MIN_GAP} 秒`)
      return
    }
    if (level === 'normal') {
      if (type === 'slide' && (path?.length ?? 0) > NORMAL_SLIDE_MAX) report(i, `普通譜滑動最多 ${NORMAL_SLIDE_MAX} 格`)
      if (together) report(i, '普通譜不可同時按')
      else if (prev && prev.type !== 'tap' && t <= prev.t + (prev.len ?? 0)) report(i, '普通譜長按或滑動期間不可有其他音符')
      return
    }
    if (type === 'hold' && len > 0) {
      const during = (time: number) => t < time && time <= t + len
      notes.forEach((other, j) => {
        if (other.lane === lane && during(other.t)) {
          report(j, '長按期間同一方位不可有其他音符起點')
        } else if (other.type === 'slide' && other.path && other.path.length >= 2) {
          const step = (other.len ?? 0) / (other.path.length - 1)
          if (other.path.some((corner, k) => corner === lane && during(other.t + step * k))) {
            report(j, '滑動不可在長按期間經過同一方位')
          }
        }
      })
    }
    if (together && (group === undefined || group !== prev.group)) {
      report(i, '同時按的音符須標為同一組')
    }
    if (group !== undefined) {
      const indices = groups.get(group) ?? []
      if (indices.length && !simultaneous(notes[indices[0]].t, t)) {
        report(i, '同組音符的時間差須小於 10 毫秒')
      }
      indices.push(i)
      groups.set(group, indices)
    }
  })

  // 同一個角兩次按下（點擊、長按、滑動起點與經過的角）至少相隔 MIN_SAME_LANE 秒，手指來得及放開再按；
  // 同一時刻（滑動經過的角剛好接長按）算同一次按下。
  const presses: Array<{ t: number; lane: number; i: number }> = []
  notes.forEach((n, i) => {
    if (n.type === 'slide' && n.path && n.path.length >= 2) {
      const step = (n.len ?? 0) / (n.path.length - 1)
      n.path.forEach((corner, k) => presses.push({ t: n.t + step * k, lane: corner, i }))
    } else presses.push({ t: n.t, lane: n.lane, i })
  })
  presses.sort((a, b) => a.t - b.t)
  const lastPress = new Map<number, { t: number; i: number }>()
  for (const p of presses) {
    const last = lastPress.get(p.lane)
    if (last && last.i !== p.i && !simultaneous(last.t, p.t) && p.t - last.t < MIN_SAME_LANE) report(p.i, '同一方位與前一個音符相隔太近')
    lastPress.set(p.lane, p)
  }

  for (const indices of groups.values()) {
    if (indices.length < 2) continue
    const first = indices[0]
    const t = notes[first].t
    const chorus = song.sections.some(s => s.kind === 'chorus' && s.from <= t && t <= s.to)
    const limit = chorus ? 4 : 2
    if (indices.length > limit) report(first, `同時按最多 ${limit} 鍵`)
    const members = indices.map(i => notes[i])
    if (!members.some(n => n.kind === 'drum')) report(first, '同時按須包含太鼓')
    if (members.filter(n => n.kind === 'lyric').length > 1) report(first, '歌詞須依序出現')
    if (new Set(members.map(n => n.lane)).size !== members.length) {
      report(first, '同組音符不可重複使用同一方位')
    }
  }
  return errors
}

// 中央不隨旋轉移動，滑動起點也不能靠旋轉進出中央。
export function moveLane(note: Note, lane: number) {
  if (note.type === 'slide') {
    if (!note.path || lane === 8 || note.lane === 8) return
    const shift = lane - note.lane
    note.path = note.path.map(p => p === 8 ? p : (p + shift + 8) % 8)
  }
  note.lane = lane
}
