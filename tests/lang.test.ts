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

test('正體破音字先轉簡體再查拼音：銀行、行業、人參、乾淨', () => {
  const out = JSON.parse(py(`
from lang import zh
print(json.dumps([[s, o, zh.lane(o), zh.key(s)] for w in ('銀行', '行業', '人參', '乾淨', '行走') for s, o, *_ in zh.split(w)], ensure_ascii=False))`))
  expect(out).toEqual([
    ['銀', 'y', 7, 'yin'], ['行', 'h', 0, 'xing'], ['行', 'h', 0, 'xing'], ['業', 'y', 7, 'ye'],
    ['人', 'r', 3, 'ren'], ['參', 'sh', 3, 'can'], ['乾', 'g', 0, 'gan'], ['淨', 'j', 6, 'jing'],
    ['行', 'x', 6, 'xing'], ['走', 'z', 2, 'zou'],
  ])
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

test('英文照音節開頭的子音音素落角，字尾不發音的 e、ed 不算音節，拉丁文照例外表', () => {
  const out = JSON.parse(py(`
from lang import en
print(json.dumps([[s, o, en.lane(o)] for s, o, *_ in en.split("Little fox, I kneel; who smiled? Credo in te, Domine meus, the angels")], ensure_ascii=False))`))
  expect(out).toEqual([
    ['Lit', 'l', 7], ['tle', 't', 1], ['fox', 'f', 4], ['I', '', 7], ['kneel', 'n', 5], ['who', 'h', 0],
    ['smiled', 's', 2], ['Cre', 'k', 0], ['do', 'd', 1], ['in', '', 7], ['te', 't', 1],
    ['Do', 'd', 1], ['mi', 'm', 5], ['ne', 'n', 5], ['me', 'm', 5], ['us', '', 7],
    ['the', 'θ', 1], ['an', '', 7], ['gels', 'dʒ', 3],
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

test('對時：單調動態規劃替每個音節選人聲起音，不重複、不倒序、至少相隔 0.1 秒，附近沒有起音就保留估計', () => {
  const out = JSON.parse(py(`
import numpy as np, words
onsets = np.array([1.0, 1.05, 1.5, 2.02, 3.5])
rows = [dict(t=t, _trust=True) for t in (1.02, 1.04, 1.48, 2.0, 2.9)]
words.assign(rows, onsets)
print(json.dumps([[r['t'], r['_snapped']] for r in rows]))`))
  // 1.02 與 1.04 都最靠近 1.0／1.05：各拿一個，不搶同一個；2.9 附近 0.25 秒內沒有起音，保留原時間。
  expect(out).toEqual([[1.0, true], [1.1, false], [1.5, true], [2.02, true], [2.9, false]])
})

test('對時：人聲起音定義與命中率（同一把尺）', () => {
  const out = JSON.parse(py(`
import numpy as np, words
level = np.full(400, -80.0)
for start in (100, 250):
    level[start:start + 60] = -20.0
on = words.vocal_onsets(level=level)
print(json.dumps([on.tolist(), words.hit_rate([1.01, 2.47, 3.3], on)]))`))
  // 30 毫秒窗的上升量在階梯前 20 毫秒就到頂，同一段平台只算一個起音。
  expect(out[0]).toEqual([0.98, 2.48])
  expect(out[1]).toBeCloseTo(2 / 3)
})
