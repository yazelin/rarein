import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { describe, expect, test } from 'vitest'
import { EASY_LANES, easyLane, validateChart, type Chart, type Song } from '../src/core/chart'

const SONGS = ['heichao', 'glitch4kb', 'mana', 'novita', 'jinxi']
type Listed = Song & { charts: Record<string, { level: number; file: string }> }
const read = <T>(id: string, name: string): T => JSON.parse(readFileSync(`songs/${id}/${name}.json`, 'utf8'))

/** 跟 tools/chart_gen.py 的 suggest 同一個算法。 */
function suggest(chart: Chart, seconds: number) {
  const chords = chart.notes.length - new Set(chart.notes.map(n => n.t)).size
  const weight = chart.notes.length + chords + chart.notes.reduce((n, x) => n + (x.type === 'hold' ? 1 : x.type === 'slide' ? 3 : 0), 0)
  return Math.max(1, Math.round(2 + 2 * weight / seconds))
}

describe.each(SONGS)('%s 的簡單譜', id => {
  const song = read<Listed>(id, 'song')
  const easy = read<Chart>(id, 'easy')
  const normal = read<Chart>(id, 'normal')
  const beat = 60 / song.bpm

  test('通過驗證，等級 1～3，與 song.json 一致', () => {
    expect(validateChart(easy, song)).toEqual([])
    expect(easy.level).toBe('easy')
    expect(song.charts.easy).toMatchObject({ file: 'easy.json' })
    expect(song.charts.easy.level).toBe(suggest(easy, song.duration))
    expect(song.charts.easy.level).toBeGreaterThanOrEqual(1)
    expect(song.charts.easy.level).toBeLessThanOrEqual(3)
    expect(easy.notes.length).toBeLessThan(normal.notes.length)
  })

  test('只用五個鍵、全是點按，每拍最多一顆', () => {
    for (const n of easy.notes) {
      expect(EASY_LANES).toContain(n.lane)
      expect(n.type).toBe('tap')
      expect(n.group).toBeUndefined()
    }
    for (let i = 1; i < easy.notes.length; i++) {
      expect(easy.notes[i].t - easy.notes[i - 1].t).toBeGreaterThanOrEqual(beat - 0.011)
    }
  })

  test('歌詞音符都來自普通譜，角照兩兩合併', () => {
    const lyrics = normal.notes.filter(n => n.kind === 'lyric')
    for (const n of easy.notes.filter(n => n.kind === 'lyric')) {
      const source = lyrics.find(m => m.t === n.t && m.syl === n.syl)
      expect(source, `${n.t} ${n.syl}`).toBeDefined()
      expect(n.lane).toBe(easyLane(source!.lane))
    }
  })

  test('中央 S 只在歌詞空檔兩拍以上，兩顆相隔至少兩拍', () => {
    const sung = normal.notes.filter(n => n.kind === 'lyric' || n.kind === 'ha').map(n => n.t)
    const drums = easy.notes.filter(n => n.lane === 8)
    drums.forEach((d, i) => {
      expect(d.kind).toBe('drum')
      const before = sung.filter(t => t <= d.t).at(-1)
      const after = sung.find(t => t > d.t)
      if (before !== undefined && after !== undefined) expect(after - before).toBeGreaterThanOrEqual(2 * beat - 0.011)
      if (i) expect(d.t - drums[i - 1].t).toBeGreaterThanOrEqual(2 * beat - 0.011)
    })
  })
})

test('抽稀先留每行第一個音節與拉長的音節，等級超過 3 會再抽稀', () => {
  const out = execFileSync('python3', ['-c', `
import sys, json
sys.path.insert(0, 'tools')
import chart_gen
song = {'bpm': 120, 'offset': 0, 'duration': 60, 'lines': []}
beat = .5
# 每行四個音節、相隔四分之一拍；第三個音節是拉長的。
normal = []
for line in range(8):
    for k in range(4):
        normal.append(dict(t=line*4 + k*.125, lane=k*2+1, type='tap', kind='lyric', syl='x', line=line, phrase=0, _sustain=(k == 2)))
easy = chart_gen.easy_chart(song, normal, drums=[])
firsts = sum(1 for n in easy if n['t'] % 4 == 0)
print(json.dumps([len(easy), firsts, sorted({n['lane'] for n in easy}), chart_gen.suggest(easy, 60)]))
# 太密：一拍一個音節、一分鐘，等級一定超過 3，要再抽稀。
dense = [dict(t=i*beat, lane=0, type='tap', kind='lyric', syl='x', line=i//8, phrase=0) for i in range(120)]
thin = chart_gen.easy_chart(song, dense, drums=[i*beat for i in range(120)])
print(json.dumps([len(thin), chart_gen.suggest(thin, 60)]))
`]).toString().trim().split('\n').map(line => JSON.parse(line))
  // 每行四個音節擠在半拍內：一拍只能留一顆，留的是每行第一個。
  expect(out[0][0]).toBe(8)
  expect(out[0][1]).toBe(8)
  expect(out[0][2]).toEqual([0])
  expect(out[1][1]).toBeLessThanOrEqual(3)
  expect(out[1][0]).toBeLessThan(120)
}, 30000)

test('同一行裡沒有第一個音節的空間時，拉長的音節優先於一般音節', () => {
  const out = execFileSync('python3', ['-c', `
import sys, json
sys.path.insert(0, 'tools')
import chart_gen
song = {'bpm': 60, 'offset': 0, 'duration': 120, 'lines': []}
# 一拍一秒。第一個音節在 0 秒；後面 1.5、2.0、2.3 秒三個音節彼此不到一拍，只能留一個，留拉長的 2.3。
normal = [
  dict(t=0, lane=0, type='tap', kind='lyric', syl='a', line=0, phrase=0),
  dict(t=1.5, lane=2, type='tap', kind='lyric', syl='b', line=0, phrase=0),
  dict(t=2.0, lane=4, type='tap', kind='lyric', syl='c', line=0, phrase=0),
  dict(t=2.3, lane=6, type='tap', kind='lyric', syl='d', line=0, phrase=0, _sustain=True),
]
print(json.dumps([n['t'] for n in chart_gen.easy_chart(song, normal, drums=[])]))
`]).toString().trim()
  expect(JSON.parse(out)).toEqual([0, 2.3])
}, 30000)
