import { expect, test } from 'vitest'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { handleSaveChart } from '../vite-plugin-save-chart'

const query = { song: 'demo', level: 'normal' }
const chart = { ...query, notes: [{ lane: 1, t: 1, type: 'tap', kind: 'inst' }] }

test('拒絕跨目錄寫入', () => {
  expect(handleSaveChart('.', { ...query, song: '../x' }, chart).status).toBe(400)
})

test('驗譜通過才備份並寫入', ({ onTestFinished }) => {
  const root = mkdtempSync(join(tmpdir(), 'rarein-'))
  onTestFinished(() => rmSync(root, { recursive: true }))
  const dir = join(root, 'songs/demo')
  mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, 'song.json'), '{"duration":3,"sections":[]}')
  const file = join(dir, 'normal.json')
  writeFileSync(file, 'old')
  writeFileSync(file + '.bak', 'older')
  const invalid = handleSaveChart(root, query, { ...chart, notes: [...chart.notes, ...chart.notes] })
  expect(invalid.status).toBe(400)
  expect(JSON.stringify(invalid.body)).toContain('不可同時按')
  expect(readFileSync(file + '.bak', 'utf8')).toBe('older')
  expect(handleSaveChart(root, query, chart).status).toBe(200)
  expect(JSON.parse(readFileSync(file, 'utf8'))).toEqual(chart)
  expect(readFileSync(file + '.bak', 'utf8')).toBe('old')
})
