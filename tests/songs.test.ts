import { readFileSync } from 'node:fs'
import { describe, expect, test } from 'vitest'
import { validateChart, type Chart, type Song } from '../src/core/chart'
import { laneOf } from '../src/core/lexicon'

function read<T>(name: string): T {
  return JSON.parse(readFileSync(`songs/heichao/${name}.json`, 'utf8'))
}

test('黑潮之刃兩份譜都保留完整歌詞與方位', () => {
  const song = read<Song>('song')
  const normal = read<Chart>('normal')
  const hard = read<Chart>('hard')
  const words = song.lines.flatMap(l => l.say.split(/[, ]+/))
  for (const chart of [normal, hard]) {
    expect(validateChart(chart, song)).toEqual([])
    const lyrics = chart.notes.filter(n => n.kind === 'lyric' || n.kind === 'ha')
    expect(lyrics.map(n => n.syl)).toEqual(words)
    expect(lyrics.map(n => n.lane)).toEqual(words.map(laneOf))
    expect(lyrics.map(n => !!n.island)).toEqual(words.map((_, i) => words[i - 1] === 'ha'))
  }
  expect(normal.notes.filter(n => n.kind !== 'inst')).toHaveLength(words.length)
  expect(normal.notes.length).toBeGreaterThanOrEqual(155)
  expect(hard.notes.length).toBeGreaterThan(normal.notes.length * 1.5)
})

test('黑潮之刃困難譜長按最多兩拍', () => {
  const song = read<Song>('song')
  for (const note of read<Chart>('hard').notes) {
    if (note.type !== 'hold') continue
    expect(note.len).toBeLessThanOrEqual(120 / song.bpm)
    expect(note.t + note.len!).toBeLessThanOrEqual(song.lines[note.line!].t1)
  }
})

import { execFileSync } from 'node:child_process'
test('全曲索引、歌曲格式、必要檔案與兩種難度',()=>{
  execFileSync('python3',['tools/catalog.py'])
},30000)

test('缺少作品資料或譜師時拒絕收錄',()=>{
  execFileSync('python3',['-c',`
import json, jsonschema
schema = json.load(open('songs/song.schema.json'))
for field in ['work','author']:
    song = json.load(open('songs/heichao/song.json'))
    del (song if field=='work' else song['charts']['hard'])[field]
    try:
        jsonschema.validate(song, schema)
    except jsonschema.ValidationError as e:
        assert field in e.message
    else:
        raise ValueError(field)
`])
})

test('歌單索引會帶出選填的 mvOffset', () => {
  const out = execFileSync('python3', ['-c', `
import json, shutil, tempfile, pathlib, sys
sys.path.insert(0, 'tools')
import catalog
d = pathlib.Path(tempfile.mkdtemp())/'heichao'
shutil.copytree('songs/heichao', d)
s = json.loads((d/'song.json').read_text()); s['mvOffset'] = 3.5
(d/'song.json').write_text(json.dumps(s))
print(catalog.check(d, batch=True)['mvOffset'])
`]).toString().trim()
  expect(out).toBe('3.5')
}, 30000)

test('歌曲資料接受橫式與直式 MV 影片檔，路徑不得跳出資料夾', () => {
  execFileSync('python3', ['-c', `
import json, jsonschema
schema = json.load(open('songs/song.schema.json'))
base = json.load(open('songs/heichao/song.json'))
assert base['video'] == 'mv.mp4' and base['videoPortrait'] == 'mvv.mp4'
jsonschema.validate(base, schema)
for field, bad in [('video', '../mv.mp4'), ('video', 'mv.webm'), ('videoPortrait', 'a/b.mp4'), ('video', 7)]:
    song = dict(base, **{field: bad})
    try:
        jsonschema.validate(song, schema)
    except jsonschema.ValidationError:
        pass
    else:
        raise ValueError(f'{field}={bad} 不該通過')
`])
})

test('歌單索引帶出影片欄位，影片檔不存在時拒絕收錄', () => {
  const out = execFileSync('python3', ['-c', `
import json, shutil, tempfile, pathlib, sys
sys.path.insert(0, 'tools')
import catalog
d = pathlib.Path(tempfile.mkdtemp())/'heichao'
shutil.copytree('songs/heichao', d, ignore=shutil.ignore_patterns('*.mp4'))
(d/'mv.mp4').write_bytes(b'x')
(d/'mvv.mp4').write_bytes(b'x')
entry = catalog.check(d, batch=True)
print(entry['video'], entry['videoPortrait'])
(d/'mvv.mp4').unlink()
try:
    catalog.check(d, batch=True)
except ValueError as e:
    print('拒絕', 'videoPortrait' in str(e))
`]).toString().trim().split('\n')
  expect(out).toEqual(['mv.mp4 mvv.mp4', '拒絕 True'])
  const index = JSON.parse(readFileSync('songs/index.json', 'utf8'))
  expect(index[0]).toMatchObject({ video: 'mv.mp4', videoPortrait: 'mvv.mp4' })
}, 30000)

test('只有直式影片（沒有橫式 video）也是合法的歌', () => {
  const out = execFileSync('python3', ['-c', `
import json, shutil, tempfile, pathlib, sys
sys.path.insert(0, 'tools')
import catalog
d = pathlib.Path(tempfile.mkdtemp())/'heichao'
shutil.copytree('songs/heichao', d, ignore=shutil.ignore_patterns('*.mp4'))
(d/'mvv.mp4').write_bytes(b'x')
s = json.loads((d/'song.json').read_text()); del s['video']
(d/'song.json').write_text(json.dumps(s))
entry = catalog.check(d, batch=True)
print('video' in entry, entry['videoPortrait'])
`]).toString().trim()
  expect(out).toBe('False mvv.mp4')
}, 30000)

test('作者署名 credits：選填，作者必填、連結限 https、不收多餘欄位；逐行翻譯 translation 選填', () => {
  execFileSync('python3', ['-c', `
import json, jsonschema
schema = json.load(open('songs/song.schema.json'))
base = json.load(open('songs/heichao/song.json'))
jsonschema.validate(base, schema)
ok = dict(base, credits={'author': 'Yapi', 'authorRole': '詞曲', 'work': 'Mana 的搬家日', 'workUrl': 'https://larch.ink/play/market/x', 'videoUrl': 'https://youtu.be/x', 'translator': '憂律'})
jsonschema.validate(ok, schema)
lines = [dict(l, translation='譯文') for l in base['lines']]
jsonschema.validate(dict(base, lines=lines, language='fr', lyricsVerified=True), schema)
for bad in [{'work': 'x'}, {'author': ''}, {'author': 'a', 'workUrl': 'http://x'}, {'author': 'a', 'workUrl': 'javascript:alert(1)'}, {'author': 'a', 'other': 1}]:
    try:
        jsonschema.validate(dict(base, credits=bad), schema)
    except jsonschema.ValidationError:
        continue
    raise ValueError(bad)
for bad in [dict(base, language='de'), dict(base, lyricsVerified='yes')]:
    try:
        jsonschema.validate(bad, schema)
    except jsonschema.ValidationError:
        continue
    raise ValueError('不該通過')
`])
})

describe('Task S 起新收的歌', () => {
  const index = JSON.parse(readFileSync('songs/index.json', 'utf8')) as Array<Song & { charts: Record<string, { level: number }> }>
  const ids = ['glitch4kb', 'mana', 'novita', 'jinxi', 'rocknmove', 'credo', 'foxcat', 'onceupon']
  test('收進曲庫、標了語言與作者，歌詞都已校對（mana 換成 Yapi 給的正式歌詞）', () => {
    expect(index.map(s => s.id)).toEqual(['heichao', ...ids])
    for (const id of ids) {
      const song = index.find(s => s.id === id)!
      expect(song.credits?.author).toBeTruthy()
      expect(['zh', 'fr', 'en']).toContain(song.language)
      expect(song.lyricsVerified).toBe(true)
    }
  })
  test('每個歌詞音符的角照語言模組的子音表，譜面全部驗證通過', () => {
    const out = execFileSync('python3', ['-c', `
import json, sys
sys.path.insert(0, 'tools')
import lang
bad = 0
for sid in ${JSON.stringify(ids)}:
    song = json.load(open(f'songs/{sid}/song.json'))
    m = lang.get(song['language'])
    for level in ('normal', 'hard'):
        chart = json.load(open(f'songs/{sid}/{level}.json'))
        assert chart['language'] == song['language']
        for n in chart['notes']:
            if n['kind'] == 'lyric':
                bad += n['lane'] != m.lane(n['onset'])
            assert n['kind'] != 'ha'
print(bad)
`]).toString().trim()
    expect(out).toBe('0')
    for (const id of ids) {
      const song = JSON.parse(readFileSync(`songs/${id}/song.json`, 'utf8')) as Song
      for (const level of ['normal', 'hard'] as const) {
        const chart = JSON.parse(readFileSync(`songs/${id}/${level}.json`, 'utf8')) as Chart
        expect(validateChart(chart, song)).toEqual([])
      }
    }
  })
  test('笑聲這類不出音符的行照樣在歌詞裡，但沒有音符', () => {
    const song = JSON.parse(readFileSync('songs/jinxi/song.json', 'utf8')) as Song
    const quiet = song.lines.map((l, i) => [l, i] as const).filter(([l]) => l.notes === false)
    expect(quiet.length).toBeGreaterThan(0)
    const notes = (JSON.parse(readFileSync('songs/jinxi/normal.json', 'utf8')) as Chart).notes
    for (const [, i] of quiet) expect(notes.some(n => n.line === i)).toBe(false)
  })
  test('Credo in Tenebris、Little Fox, Little Cat 每行英文都帶中文翻譯', () => {
    for (const id of ['credo', 'foxcat']) {
      const song = JSON.parse(readFileSync(`songs/${id}/song.json`, 'utf8')) as Song
      expect(song.language).toBe('en')
      expect(song.lines.filter(l => !l.translation).map(l => l.text)).toEqual([])
    }
  })
  test('Novita 每行法文都帶中文翻譯', () => {
    const song = JSON.parse(readFileSync('songs/novita/song.json', 'utf8')) as Song
    const missing = song.lines.filter(l => !l.translation).map(l => l.text)
    expect(missing).toEqual(['un nouveau destin'])
  })
})

test('鼓點偵測：拍速穩定的歌，局部相位對拍的結果與全曲單一相位相同（〈黑潮之刃〉沒有重產）', () => {
  const out = execFileSync('python3', ['-c', `
import sys, wave, tempfile, numpy as np
sys.path.insert(0, 'tools')
import drums
sr, bpm = 11025, 120
beat = 60 / bpm
x = np.random.default_rng(1).normal(0, .002, int(sr * 40))
for k in range(int(40 / beat) - 1):
    i = int((0.25 + k * beat) * sr)
    n = np.arange(int(.08 * sr))
    x[i:i + len(n)] += np.sin(2 * np.pi * 60 * n / sr) * np.exp(-n / (.02 * sr)) * (.9 if k % 2 else .6)
path = tempfile.mktemp(suffix='.wav')
with wave.open(path, 'w') as w:
    w.setnchannels(1); w.setsampwidth(2); w.setframerate(sr)
    w.writeframes((x * 32000).astype('<i2').tobytes())
offset, hits, _ = drums.detect(path, bpm)
grid = [abs(((t - offset) / (beat / 2)) - round((t - offset) / (beat / 2))) * beat / 2 for t in hits]
print(len(hits), max(grid) < .002)
`]).toString().trim().split(' ')
  expect(Number(out[0])).toBeGreaterThan(10)
  expect(out[1]).toBe('True')
}, 30000)

test('每首普通譜都有少量長按或滑動，困難譜的中央 S 只在整拍；重跑調整不會再變', () => {
  const index = JSON.parse(readFileSync('songs/index.json', 'utf8')) as Array<{ id: string }>
  for (const { id } of index) {
    const get = <T>(name: string) => JSON.parse(readFileSync(`songs/${id}/${name}.json`, 'utf8')) as T
    const song = get<Song>('song')
    const moves = get<Chart>('normal').notes.filter(n => n.type !== 'tap')
    expect(moves.length, id).toBeGreaterThan(0)
    expect(moves.length, id).toBeLessThanOrEqual(song.duration / 6)
    for (const n of get<Chart>('hard').notes) {
      if (n.kind !== 'drum') continue
      const phase = (n.t - song.offset) * song.bpm / 60
      expect(Math.abs(phase - Math.round(phase)), `${id} ${n.t}`).toBeLessThan(0.25)
    }
  }
  const out = execFileSync('python3', ['-c', `
import json, sys
sys.path.insert(0, 'tools')
import chart_gen
for s in json.load(open('songs/index.json')):
    d = 'songs/' + s['id'] + '/'
    song, normal, hard = (json.load(open(d + n + '.json')) for n in ('song', 'normal', 'hard'))
    assert chart_gen.thin_center(song, hard['notes']) == hard['notes'], s['id']
    assert len(chart_gen.add_moves(song, normal['notes'], hard['notes'])) == len(normal['notes']), s['id']
print('ok')
`]).toString().trim()
  expect(out).toBe('ok')
}, 30000)
