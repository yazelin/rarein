import type { Song } from './core/chart'

export type ListedSong = Song & { dir: string }

export async function read(path: string) {
  const response = await fetch('./' + path)
  if (!response.ok) throw new Error(path)
  return response
}

export async function listSongs(): Promise<ListedSong[]> {
  const index: { id: string; dir: string }[] = await (await read('songs/index.json')).json()
  return Promise.all(index.map(async entry => {
    const song: Song = await (await read(entry.dir + '/song.json')).json()
    return { ...song, ...entry }
  }))
}
