import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { validateChart, type Chart, type Song } from '../src/core/chart'

function read<T>(name: string): T {
  return JSON.parse(readFileSync(join(process.argv[2], name === 'song' ? 'song.json' : name), 'utf8'))
}

const song = read<Song>('song')
for (const level of ['normal', 'hard']) {
  const chart = read<Chart>((song as Song & {charts?:Record<string,{file:string}>}).charts?.[level]?.file ?? level+'.json')
  const errors = validateChart(chart, song)
  if (errors.length) {
    console.error(level, errors)
    process.exitCode = 1
  } else {
    console.log(level, chart.notes.length, '個音符，驗證通過')
  }
}
