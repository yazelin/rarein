import { expect, test } from 'vitest'
import { laneOf, phraseGlyphs, syllableEntry } from '../src/core/lexicon'
import lyrics from './fixtures/lyrics_finale.json'

test('子音決定方位，ha 對應中央', () => {
  expect(['kin', 'ten', 'sa', 'ri', 'va', 'ma', 'da', 'la', 'ha'].map(laneOf))
    .toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8])
  expect(syllableEntry('ha')).toBeNull()
})

test('n 結尾是內側', () => {
  expect(syllableEntry('kin')).toEqual({ dimension: 0, side: 'inner', terminal: 4, zh: '停止' })
  expect(syllableEntry('ki')).toMatchObject({ dimension: 0, side: 'outer', terminal: 4 })
  expect(syllableEntry('ten')).toMatchObject({ side: 'inner', terminal: 3 })
})

test('ai、ei 母音', () => {
  expect(syllableEntry('sai')!.terminal).toBe(6)
  expect(syllableEntry('kei')!.terminal).toBe(7)
  expect(syllableEntry('tain')).toMatchObject({ dimension: 1, side: 'inner', terminal: 6 })
})

test('空筆勢與字典外音節會拋錯', () => {
  for (const s of ['k', 'kn', 'kaa', 'han', '']) expect(() => laneOf(s)).toThrow()
})

test('〈黑潮之刃〉155 個音節全都查得到', () => {
  const all = lyrics.lines.flatMap(l => l.say.replace(/,/g, ' ').split(/\s+/).filter(Boolean))
  expect(all).toHaveLength(155)
  for (const s of all) expect(() => laneOf(s)).not.toThrow()
})

test('ha 只否定下一詞所在的方位', () => {
  const gs = phraseGlyphs(['tei', 'ha', 'le', 'sa'])
  expect(gs).toHaveLength(1)
  expect(gs[0].sectors[7].modifier?.negate).toBe(true)
  expect(gs[0].sectors[2].modifier?.negate).toBeFalsy()
  expect(phraseGlyphs(['ha'])).toEqual([])
})

test('同側可疊壓痕與延伸，內外分開', () => {
  const gs = phraseGlyphs(['ki', 'ka', 'kin', 'kon'])
  expect(gs).toHaveLength(1)
  expect(gs[0].sectors[0]).toMatchObject({
    outer: { press: 1, reach: 4 }, inner: { press: 2, reach: 4 },
  })
})

test('同類衝突就分字，否定跟著下一詞', () => {
  expect(phraseGlyphs(['la', 'la'])).toHaveLength(2)
  const gs = phraseGlyphs(['le', 'ha', 'li'])
  expect(gs).toHaveLength(2)
  expect(gs[0].sectors[7].modifier?.negate).toBeFalsy()
  expect(gs[1].sectors[7].modifier?.negate).toBe(true)
})

test.each([
  { phrase: ['le', 'ha', 'la'], expected: [false, true] },
  { phrase: ['ha', 'le', 'la'], expected: [true, false] },
])('同方位否定狀態不同就分字，只有 ha 後的詞帶否定：$phrase', ({ phrase, expected }) => {
  const gs = phraseGlyphs(phrase)
  expect(gs).toHaveLength(2)
  expect(gs.map(g => g.sectors[7].modifier?.negate ?? false)).toEqual(expected)
})
