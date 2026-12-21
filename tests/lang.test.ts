import { execFileSync } from 'node:child_process'
import { expect, test } from 'vitest'

const py = (code: string) => execFileSync('python3', ['-c', `import sys, json\nsys.path.insert(0, 'tools')\n${code}`]).toString().trim()

test('中文照拼音聲母落角，同一個聲母永遠同一個角', () => {
  const out = JSON.parse(py(`
from lang import zh
print(json.dumps([[s, o, zh.lane(o)] for s, o, *_ in zh.split('格莉奇：我會把你放在心裡，長大 ERROR')], ensure_ascii=False))`))
  expect(out).toEqual([
    ['格', 'g', 0], ['莉', 'l', 7], ['奇', 'q', 6], ['我', 'w', 4], ['會', 'h', 0], ['把', 'b', 4], ['你', 'n', 5],
    ['放', 'f', 4], ['在', 'z', 2], ['心', 'x', 6], ['裡', 'l', 7], ['長', 'zh', 3], ['大', 'd', 1],
    ['E', '', 7], ['RRO', 'r', 3],
  ])
  expect(JSON.parse(py(`from lang import zh\nprint(json.dumps(zh.ONSETS))`))).toEqual({
    g: 0, k: 0, h: 0, d: 1, t: 1, z: 2, c: 2, s: 2, zh: 3, ch: 3, sh: 3, r: 3,
    b: 4, p: 4, f: 4, w: 4, m: 5, n: 5, j: 6, q: 6, x: 6, l: 7, y: 7, '': 7,
  })
})

test('法文照音節開頭的子音音素落角，r 是小舌音歸時間，字尾不發音的 e 不算音節', () => {
  const out = JSON.parse(py(`
from lang import fr
print(json.dumps([[s, o, fr.lane(o)] for s, o, *_ in fr.split("Le soleil brille pour toi ! C'est ton jour, rêve, gens, ignorer")], ensure_ascii=False))`))
  expect(out).toEqual([
    ['le', 'l', 7], ['so', 's', 2], ['leil', 'l', 7], ['brill', 'b', 4], ['pour', 'p', 4], ['toi', 't', 1],
    ['cest', 's', 2], ['ton', 't', 1], ['jour', 'ʒ', 3], ['rêv', 'ʁ', 0], ['gens', 'ʒ', 3],
    ['i', '', 7], ['gno', 'ɲ', 6], ['rer', 'ʁ', 0],
  ])
})

test('正式歌詞配辨識時間：辨識錯字照讀音對到正式歌詞行，重複唱的段落各自對到', () => {
  const out = JSON.parse(py(`
import asr_lyrics, lang
official = asr_lyrics.parse_text('[Verse]\\n戲帳起，莫回頭。\\n[Chorus]\\n鎖麟囊中血淚流\\n禁戲一曲斷魂頭')
w = lambda t0, text: dict(t0=t0, t1=t0 + 1, text=text, words=[[t0, t0 + 1, text]])
segs = [w(1, '細章青莫回頭'), w(5, '火鈴鐺中血淚流'), w(9, '今夕一曲斷魂頭'), w(20, '鎖鈴囊裝血淚流'), w(30, '完全無關的雜音')]
m = asr_lyrics.match_official(segs, official, lang.get('zh'), .4)
print(json.dumps([[x['t0'], x['text'], x['kind']] for x in m], ensure_ascii=False))`))
  expect(out).toEqual([
    [1, '戲帳起，莫回頭。', 'verse'], [5, '鎖麟囊中血淚流', 'chorus'], [9, '禁戲一曲斷魂頭', 'chorus'], [20, '鎖麟囊中血淚流', 'chorus'],
  ])
})
