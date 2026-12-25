import { describe, expect, test } from 'vitest'
import { EASY_LANES, easyLane, inkGlyphs, lyricDisplay, moveLane, validateChart, type Chart, type Note, type Song } from '../src/core/chart'

const song: Song = {
  id: 'a', title: '', artist: '', audio: '', bpm: 156, offset: 0, duration: 10,
  lines: [], sections: [{ from: 5, to: 8, kind: 'chorus' }],
}
const tap: Note = { t: 1, lane: 0, type: 'tap', kind: 'inst' }
const lyric: Note = { ...tap, kind: 'lyric', syl: 'kin' }
const hold: Note = { ...tap, type: 'hold', len: 1 }
const slide: Note = { ...hold, type: 'slide', path: [0, 8, 4] }
function chord(count: number, t = 1): Note[] {
  return Array.from({ length: count }, (_, i): Note => ({
    ...tap, t, group: 'a', kind: i ? 'inst' : 'drum', lane: i ? i - 1 : 8,
  }))
}
function check(notes: Note[], level: Chart['level'] = 'hard') {
  return validateChart({ song: song.id, notes, level }, song)
}

test.each<[string, Note[], RegExp]>([
  ['長按期間另有音符', [hold, { ...tap, t: 1.5, lane: 3 }], /期間/],
  ['四格滑動', [{ ...slide, path: [0, 1, 2, 3] }], /最多 3 格/],
  ['同時按', [tap, { ...tap, t: 1.009, lane: 1 }], /同時按/],
])('普通譜禁止%s', (_, notes, message) => {
  expect(check(notes, 'normal').join()).toMatch(message)
})

test.each<[string, Note[], RegExp]>([
  ['歌詞方位', [{ ...lyric, lane: 1 }], /音符 0.*方位/],
  ['歌詞誤用 ha', [{ ...lyric, syl: 'ha', lane: 8 }], /音符 0.*ha 須使用/],
  ['ha 方位', [{ ...tap, kind: 'ha' }], /中央/],
  ['時間倒退', [{ ...tap, t: 2 }, tap], /音符 1.*時間/],
  ['負時間', [{ ...tap, t: -1 }], /時間/],
  ['超過曲長', [{ ...hold, t: 9.1 }], /曲長/],
  ['副歌外三鍵', chord(3), /2 鍵/],
  ['副歌五鍵', chord(5, 6), /4 鍵/],
  ['缺太鼓', chord(3).slice(1), /太鼓/],
  ['同組相差十毫秒', [chord(2)[0], { ...chord(2)[1], t: 1.01 }], /同組/],
  ['同拍分組', [chord(2)[0], { ...chord(2)[1], group: 'b' }], /同時按/],
  ['同角點擊後接滑動起點', [tap, { ...slide, t: 1.049, len: 0.5 }], /音符 1.*相隔太近/],
  ['滑動經過同角', [{ ...slide, len: 0.5, path: [1, 0] }, { ...tap, t: 1.55 }], /音符 1.*相隔太近/],
  ['同拍兩個歌詞', [chord(2, 6)[0], ...['kin', 'ten'].map((syl, lane) =>
    ({ ...lyric, syl, lane, t: 6, group: 'a' }))], /歌詞/],
  ['滑動跳角', [{ ...slide, path: [0, 3] }], /相鄰/],
])('檢出%s', (_, notes, message) => {
  expect(check(notes).join()).toMatch(message)
})

test('普通譜可以有單獨的長按與三格滑動', () => {
  expect(check([hold, { ...slide, t: 3, lane: 1, path: [1, 2, 3] }], 'normal')).toEqual([])
})
test('普通譜相隔十毫秒可依序點按', () => {
  expect(check([lyric, { ...tap, kind: 'ha', lane: 8, t: 1.01 }], 'normal')).toEqual([])
})
test('副歌可同時按四鍵', () => expect(check(chord(4, 6))).toEqual([]))
test('滑動可經中央', () => expect(check([slide])).toEqual([]))
test('困難譜可同時按、長按和跨接縫滑動', () => {
  expect(check([chord(2)[0], { ...lyric, t: 1.009, group: 'a' },
    { ...hold, t: 3 }, { ...slide, t: 9, path: [0, 7, 6] }])).toEqual([])
})

test.each<[string, Note]>([
  ['未知', { ...lyric, lane: 8, syl: 'zzz' }],
  ['缺漏', { ...tap, kind: 'lyric', lane: 8 }],
])('中央歌詞音符的音節%s時回報辨識錯誤', (_, note) => {
  const errors = check([note]).join()
  expect(errors).toMatch(/音符 0.*無法辨識歌詞音節/)
  expect(errors).not.toContain('歌詞方位與音節不符')
})

test('長按結束時同一方位不可再起音', () => {
  expect(check([hold, { ...tap, t: 2 }]).join()).toMatch(/長按/)
  expect(check([hold, { ...tap, t: 2.001 }])).toEqual([])
})

test('滑動不可在長按期間經過同一方位', () => {
  const center = { ...hold, lane: 8 }
  expect(check([{ ...slide, t: 0.75 }, center]).join()).toMatch(/長按/)
  expect(check([{ ...slide, t: 0.5 }, center])).toEqual([])
})

test('滑動起點須與軌道一致', () => {
  expect(check([{ ...slide, lane: 1 }]).join()).toMatch(/起點/)
})

test('換軌時旋轉滑動路線並保留中央', () => {
  const note = { ...slide, path: [0, 7, 8, 3] }
  moveLane(note, 1)
  expect(note.lane).toBe(1)
  expect(note.path).toEqual([1, 0, 8, 4])
  expect(check([note])).toEqual([])
})

describe('中文、法文歌的歌詞音符（作者 12-21 定「聲母對墨文子音」）', () => {
  const zh = (notes: Note[]) => validateChart({ song: song.id, notes, level: 'normal', language: 'zh' }, song)
  const say = (t: number, syl: string, onset: string, lane: number): Note => ({ t, lane, type: 'tap', kind: 'lyric', syl, onset })

  test('同一個聲母落在同一個角就通過，音節文字不必是墨文', () => {
    expect(zh([say(1, '格', 'g', 0), say(2, '莉', 'l', 7), say(3, '哥', 'g', 0)])).toEqual([])
  })
  test('同一個聲母落到不同角、缺聲母欄、落在中央、用 ha 都要擋', () => {
    expect(zh([say(1, '格', 'g', 0), say(2, '哥', 'g', 1)]).join()).toMatch(/音符 1.*同一個角/)
    expect(zh([{ ...say(1, '格', 'g', 0), onset: undefined }]).join()).toMatch(/開頭子音/)
    expect(zh([say(1, '格', 'g', 8)]).join()).toMatch(/中央/)
    expect(zh([{ t: 1, lane: 8, type: 'tap', kind: 'ha', syl: 'ha' }]).join()).toMatch(/只有墨文歌有 ha/)
  })
  test('譜面沒標語言時看歌曲的語言；都沒標就是墨文，照舊檢查墨文音節', () => {
    const zhSong = { ...song, language: 'zh' as const }
    expect(validateChart({ song: 'a', level: 'normal', notes: [say(1, '格', 'g', 0)] }, zhSong)).toEqual([])
    expect(check([say(1, '格', 'g', 0)], 'normal').join()).toMatch(/無法辨識/)
  })
  test('顯示方式：墨文寫字形、中文法文校對過顯示歌詞文字、沒校對過不顯示', () => {
    expect(lyricDisplay({})).toBe('glyph')
    expect(lyricDisplay({ language: 'ink', lyricsVerified: false })).toBe('glyph')
    expect(lyricDisplay({ language: 'zh' })).toBe('text')
    expect(lyricDisplay({ language: 'fr', lyricsVerified: true })).toBe('text')
    expect(lyricDisplay({ language: 'zh', lyricsVerified: false })).toBe('none')
    expect(inkGlyphs({ language: 'fr' })).toBe(false)
    expect(inkGlyphs({})).toBe(true)
  })
})

test('同一個角相隔 0.09 秒以上可以', () => {
  expect(check([tap, { ...tap, t: 1.1 }])).toEqual([])
})

describe('簡單譜', () => {
  const easy = (notes: Note[]) => check(notes, 'easy')
  test('五個鍵、依序點按、間隔夠的譜通過；墨文歌詞落在合併後的角', () => {
    expect(easyLane(1)).toBe(0)
    expect(easyLane(3)).toBe(2)
    expect(easyLane(5)).toBe(4)
    expect(easyLane(7)).toBe(6)
    expect(easyLane(8)).toBe(8)
    expect(EASY_LANES).toEqual([0, 2, 4, 6, 8])
    // ten 原本落在右上（1），簡單譜併到上（0）。
    expect(easy([
      { ...tap, t: 1, lane: 0 }, { ...tap, t: 1.25, lane: 2 }, { ...tap, t: 1.5, lane: 8, kind: 'drum' },
      { ...lyric, t: 2, syl: 'ten', lane: 0 },
    ])).toEqual([])
  })
  test.each<[string, Note[], RegExp]>([
    ['斜角', [{ ...tap, lane: 1 }], /上、右、下、左與中央/],
    ['長按', [hold], /簡單譜不可長按/],
    ['滑動', [{ ...slide, path: [0, 8, 4] }], /簡單譜不可滑動/],
    ['同時按', [{ ...tap, lane: 8, kind: 'drum', group: 'a' }, { ...tap, lane: 0, group: 'a' }], /簡單譜不可同時按/],
    ['間隔不到 0.25 秒', [tap, { ...tap, t: 1.2, lane: 2 }], /至少相隔 0.25 秒/],
    ['墨文歌詞沒照合併後的角', [{ ...lyric, syl: 'ten', lane: 1 }], /方位/],
  ])('檢出%s', (_, notes, message) => {
    expect(easy(notes).join()).toMatch(message)
  })
  test('非墨文歌：同一個子音合併後仍落在同一個角', () => {
    const zh = (notes: Note[]) => validateChart({ song: song.id, notes, level: 'easy', language: 'zh' }, song)
    const say = (t: number, onset: string, lane: number): Note => ({ t, lane, type: 'tap', kind: 'lyric', syl: '字', onset })
    expect(zh([say(1, 'g', 0), say(2, 'd', 0), say(3, 'g', 0)])).toEqual([])
    expect(zh([say(1, 'g', 0), say(2, 'g', 2)]).join()).toMatch(/同一個角/)
  })
})
