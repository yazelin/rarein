import type { Level, Song } from './core/chart'
import { MEDIA_BASE } from './media'

export type ListedSong = Song & { dir: string; cover: string; preview: { from: number; to: number }; charts: Record<Level, {level:number;file:string;author:string}> }

export async function read(path: string) {
  const response = await fetch(MEDIA_BASE + path)
  if (!response.ok) throw new Error(path)
  return response
}

export async function listSongs(): Promise<ListedSong[]> {
  const index: ListedSong[] = await (await read('songs/index.json')).json()
  return index.map(s=>({...s,lines:[],levels:{easy:s.charts.easy?.level,normal:s.charts.normal.level,hard:s.charts.hard.level}}))
}
