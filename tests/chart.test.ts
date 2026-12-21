import { expect, test } from 'vitest'
import { moveLane, validateChart, type Chart, type Note, type Song } from '../src/core/chart'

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
  ['長按', [hold], /長按/],
  ['滑動', [slide], /滑動/],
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
  ['同拍兩個歌詞', [chord(2, 6)[0], ...['kin', 'ten'].map((syl, lane) =>
    ({ ...lyric, syl, lane, t: 6, group: 'a' }))], /歌詞/],
  ['滑動跳角', [{ ...slide, path: [0, 3] }], /相鄰/],
])('檢出%s', (_, notes, message) => {
  expect(check(notes).join()).toMatch(message)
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
