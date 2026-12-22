/**
 * 歌曲資料（曲目清單、譜面、音檔、MV、封面）的網址。一般建置照舊讀同一個站的 songs/；
 * Larch 版建置時設 VITE_MEDIA_BASE（GitHub Pages 網址），整個 songs/ 都從那裡讀，
 * 遊戲包只有程式。加歌只要推 GitHub、等 Pages 部署完，Larch 不用重傳。
 */
export const MEDIA_BASE: string = import.meta.env.VITE_MEDIA_BASE || './'

/** songs/ 底下檔案的網址。 */
export const mediaUrl = (dir: string, file: string) => MEDIA_BASE + dir + '/' + file
