/**
 * 需要美術素材的位置都集中在這裡。值為 null 時介面使用程式畫的版本；
 * 素材到位後只要填網址（相對於網站根目錄、一律 WebP 或 PNG），不必改其他檔案。
 * 素材說明見 public/ui/README.md；白色遮罩的幾張（判定字、邊框、墨團底、rank-wei）由 art.ts 依主題上色。
 */
export type Slot = string | null

export const ART: {
  /** 評級朱印，正方形、透明底、384 像素；wei 是白色遮罩。 */
  rankSeal: Record<import('./stats').RankId, Slot>
  /** 全連、全完美的蓋章，透明底、橫式 480×200。 */
  clearStamp: Record<'fullCombo' | 'allPerfect', Slot>
  /** 毛筆寫的判定字，透明底、各 512×256，白色遮罩。 */
  judgeText: Record<'perfect' | 'great' | 'good' | 'miss', Slot>
  /** 選歌框與結算框的毛筆邊框，九宮格切片用，透明底、768×768。 */
  brushFrame: Slot
  /** 難度等級數字的底（墨團），透明底、256×256。 */
  levelBlot: Slot
} = {
  rankSeal: {
    yi: './ui/rank-yi.webp', shen: './ui/rank-shen.webp', miao: './ui/rank-miao.webp', neng: './ui/rank-neng.webp',
    jia: './ui/rank-jia.webp', pass: './ui/rank-pass.webp', wei: './ui/rank-wei.webp',
  },
  clearStamp: { fullCombo: './ui/stamp-fc.webp', allPerfect: './ui/stamp-ap.webp' },
  judgeText: {
    perfect: './ui/judge-perfect.webp', great: './ui/judge-great.webp', good: './ui/judge-good.webp', miss: './ui/judge-miss.webp',
  },
  brushFrame: './ui/frame.webp',
  levelBlot: './ui/level-blot.webp',
}

