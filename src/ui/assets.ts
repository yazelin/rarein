/**
 * 需要美術素材的位置都集中在這裡。值為 null 時介面使用程式畫的版本；
 * 素材到位後只要填網址（相對於網站根目錄、一律 WebP 或 PNG），不必改其他檔案。
 * 尺寸與樣子見 .superpowers/sdd/plan/task-R-report.md 的「需要的美術素材清單」。
 */
export type Slot = string | null

export const ART: {
  /** 評級朱印，正方形、透明底、512 像素。 */
  rankSeal: Record<import('./stats').RankId, Slot>
  /** 全連、全完美的蓋章，透明底、橫式 480×200。 */
  clearStamp: Record<'fullCombo' | 'allPerfect', Slot>
  /** 毛筆寫的判定字，透明底、各 256×128。 */
  judgeText: Record<'perfect' | 'great' | 'good' | 'miss', Slot>
  /** 選歌框與結算框的毛筆邊框，九宮格切片用，透明底、768×768。 */
  brushFrame: Slot
  /** 難度等級數字的底（墨團），透明底、256×256。 */
  levelBlot: Slot
} = {
  rankSeal: { yi: null, shen: null, miao: null, neng: null, jia: null, pass: null, wei: null },
  clearStamp: { fullCombo: null, allPerfect: null },
  judgeText: { perfect: null, great: null, good: null, miss: null },
  brushFrame: null,
  levelBlot: null,
}
