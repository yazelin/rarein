import type { ListedSong } from '../songs'
import { mediaUrl } from '../media'

/** tools/larch_meta.py 存的 songs/<代號>/larch.json：Larch 上的作者與作品資料，圖已下載成本地檔。 */
export type LarchMeta = {
  source: 'game' | 'creator'
  author: { name: string; handle?: string; url?: string; headline?: string }
  work?: { id: string; title: string; url: string }
  tags: string[]
  genres: string[]
  updatedAt?: string
  /** 相對於歌曲資料夾的圖檔：avatar 頭像，cover 作品封面，banner 作者頁橫幅（只有作者、沒有作品時）。 */
  images: Partial<Record<'avatar' | 'cover' | 'banner', string>>
}

/** Larch 的作品類型代碼 → 中文。沒列到的照原文顯示。 */
const genreNames: Record<string, string> = {
  drama: '劇情', healing: '療癒', fantasy: '奇幻', scifi: '科幻', horror: '恐怖', mystery: '懸疑',
  adventure: '冒險', romance: '愛情', comedy: '喜劇', action: '動作', thriller: '驚悚', suspense: '懸疑',
  'slice-of-life': '日常', sliceoflife: '日常', daily: '日常', puzzle: '解謎', music: '音樂', rhythm: '節奏',
  history: '歷史', historical: '歷史', school: '校園', sports: '運動', war: '戰爭', wuxia: '武俠',
  education: '教育', simulation: '模擬', strategy: '策略', rpg: '角色扮演', 'visual-novel': '視覺小說',
}
export const genreName = (code: string) => genreNames[code.toLowerCase()] ?? code

/** 讀這首歌的 larch.json；song.json 沒設 Larch 欄位、檔案不在或格式不對時回傳 null，照舊顯示手寫資料。 */
export async function loadLarchMeta(song: Pick<ListedSong, 'dir' | 'credits'>, signal?: AbortSignal): Promise<LarchMeta | null> {
  if (!song.credits?.larchGameId && !song.credits?.larchCreator) return null
  try {
    const response = await fetch(mediaUrl(song.dir, 'larch.json'), { signal })
    if (!response.ok) return null
    const meta = await response.json() as LarchMeta
    return meta?.author?.name ? { ...meta, tags: meta.tags ?? [], genres: meta.genres ?? [], images: meta.images ?? {} } : null
  } catch {
    return null
  }
}
