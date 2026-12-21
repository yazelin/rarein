import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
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
  expect(normal.notes).toHaveLength(words.length)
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
