import { copyFileSync, existsSync, lstatSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Plugin } from 'vite'
import { validateChart, type Chart, type Song } from './src/core/chart'

function bad(...errors: string[]) {
  return { status: 400, body: { errors } }
}

export function handleSaveChart(
  root: string,
  query: { song?: string; level?: string } | URLSearchParams,
  body: unknown,
) {
  const { song, level } = query instanceof URLSearchParams ? Object.fromEntries(query) : query
  if (!song || !/^[a-z0-9-]+$/.test(song) || (level !== 'easy' && level !== 'normal' && level !== 'hard'))
    return bad('曲目或難度錯誤。')
  const dir = join(root, 'songs', song)
  const file = join(dir, level + '.json')
  const meta = join(dir, 'song.json')
  const backup = file + '.bak'
  const chart = body as Chart
  try {
    if (
      !chart ||
      chart.song !== song ||
      chart.level !== level ||
      !Array.isArray(chart.notes) ||
      chart.notes.some(
        (n) =>
          !['tap', 'hold', 'slide'].includes(n.type) ||
          !['lyric', 'ha', 'drum', 'inst'].includes(n.kind),
      )
    )
      return bad('譜面格式錯誤。')
    for (const path of [join(root, 'songs'), dir, meta, file, backup]) {
      const stat = lstatSync(path, { throwIfNoEntry: false })
      if (stat && (stat.isSymbolicLink() || (stat.isFile() && stat.nlink > 1)))
        return bad('不可使用連結。')
    }
    const data: Song = JSON.parse(readFileSync(meta, 'utf8'))
    const errors = validateChart(chart, data)
    if (errors.length) return bad(...errors)
  } catch {
    return bad('無法讀取曲目或解析譜面。')
  }
  try {
    if (existsSync(file)) copyFileSync(file, backup)
    writeFileSync(file, JSON.stringify(chart, null, 2) + '\n')
    return { status: 200, body: { errors: [] } }
  } catch {
    return { status: 500, body: { errors: ['備份或寫入失敗。'] } }
  }
}

export function saveChart(): Plugin {
  return {
    name: 'save-chart',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const url = new URL(req.url ?? '/', 'http://localhost')
        if (url.pathname !== '/__save-chart') return next()
        if (req.method !== 'POST') return res.writeHead(405).end()
        if (
          req.headers.origin &&
          !['http://' + req.headers.host, 'https://' + req.headers.host].includes(req.headers.origin)
        )
          return res.writeHead(403).end()
        let result = bad('無法解析譜面。')
        try {
          let raw = ''
          req.setEncoding('utf8')
          for await (const chunk of req) raw += chunk
          result = handleSaveChart(server.config.root, url.searchParams, JSON.parse(raw))
        } catch {
          /* 保留格式錯誤訊息 */
        }
        res
          .writeHead(result.status, { 'Content-Type': 'application/json' })
          .end(JSON.stringify(result.body))
      })
    },
  }
}
