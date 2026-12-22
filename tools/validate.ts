import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { validateChart, type Chart, type Song } from '../src/core/chart'

if (!process.argv[2]) throw Error('請指定歌曲資料夾')
for (const folder of process.argv.slice(2)) {
  function read<T>(name: string): T {
    return JSON.parse(readFileSync(join(folder, name === 'song' ? 'song.json' : name), 'utf8'))
  }

  const song = read<Song>('song')
  const charts = (song as Song & { charts?: Record<string, { file: string }> }).charts
  for (const level of charts ? Object.keys(charts) : ['normal', 'hard']) {
    const chart = read<Chart>(
      charts?.[level]?.file ?? level + '.json',
    )
    const errors = validateChart(chart, song)
    if (errors.length) {
      console.error(folder, level, errors)
      process.exitCode = 1
    } else {
      console.log(level, chart.notes.length, '個音符，驗證通過')
    }
  }
}
