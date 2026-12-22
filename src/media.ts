/**
 * 歌曲音檔與 MV 的網址。一般建置照舊讀同一個站的 songs/；
 * Larch 版建置時設 VITE_MEDIA_BASE（GitHub Pages 網址），大檔從那裡讀，遊戲包只留程式、譜面與圖。
 */
export const MEDIA_BASE: string = import.meta.env.VITE_MEDIA_BASE || './'

/** 大檔（音檔、影片）的網址。 */
export const mediaUrl = (dir: string, file: string) => MEDIA_BASE + dir + '/' + file

/** 建置時會被拿出遊戲包、改從 MEDIA_BASE 讀的副檔名。 */
export const REMOTE_EXT = ['.mp3', '.mp4']
