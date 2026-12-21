import { ART } from './assets'
import { RANKS, type RankId } from './stats'

export const rankName = (id: RankId) => RANKS.find(r => r.id === id)?.name ?? ''

/**
 * 評級朱印的 HTML。有素材時用朱印圖（未及是白色遮罩，背景圖由 art.ts 依主題上色）；
 * 沒有素材時退回程式畫的朱紅字塊。圖都帶品第名稱當替代文字。
 */
export function sealHtml(id: RankId, cls = ''): string {
  const name = rankName(id)
  const url = ART.rankSeal[id]
  if (!url) return `<i class="mini-seal ${cls}" data-rank="${id}">${name}</i>`
  if (id === 'wei') return `<i class="seal-art wei ${cls}" data-rank="${id}" role="img" aria-label="${name}"><b>${name}</b></i>`
  return `<img class="seal-art ${cls}" data-rank="${id}" src="${url}" alt="${name}" width="384" height="384" decoding="async">`
}

const clearName = { fullCombo: '全連', allPerfect: '全完美' }
export function stampHtml(kind: 'fullCombo' | 'allPerfect', cls = ''): string {
  const url = ART.clearStamp[kind]
  return url
    ? `<img class="stamp-art ${cls}" data-clear="${kind}" src="${url}" alt="${clearName[kind]}" width="480" height="200" decoding="async">`
    : `<u class="${cls}" data-clear="${kind}">${clearName[kind]}</u>`
}
