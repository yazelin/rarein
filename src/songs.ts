import type { Song } from './core/chart'

export type ListedSong = Song & { dir: string; cover: string; preview: { from: number; to: number }; charts: Record<'normal'|'hard', {level:number;file:string;author:string}> }

export async function read(path: string) {
  const response = await fetch('./' + path)
  if (!response.ok) throw new Error(path)
  return response
}

export async function listSongs(): Promise<ListedSong[]> {
  const index: ListedSong[] = await (await read('songs/index.json')).json()
  return index.map(s=>({...s,lines:[],levels:{normal:s.charts.normal.level,hard:s.charts.hard.level}}))
}
