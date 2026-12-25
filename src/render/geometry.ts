/** 墨環半徑占畫面短邊的比例：手機短邊小，放大到快貼邊，音符間距比較大、比較不費眼。 */
export const ringRatio = (side: number) => side <= 500 ? 0.455 : 0.42

export function stageGeometry(w: number, h: number) {
  const side = Math.min(w, h)
  const radius = side * ringRatio(side)
  return { cx: w / 2, cy: h / 2, radius, centerRadius: radius * 0.16 }
}

export function lanePoint({ cx, cy, radius }: ReturnType<typeof stageGeometry>, lane: number, progress = 1) {
  const angle = (lane * 45 - 90) * Math.PI / 180
  const d = lane === 8 ? 0 : radius * progress
  return { x: cx + d * Math.cos(angle), y: cy + d * Math.sin(angle) }
}

export function progressOf(age: number, approach: number) {
  return Math.max(0, Math.min(1, 1 + age / approach))
}

/** 中央 S 的墨圈從墨環半徑的這個比例開始往內縮；不從最外圈起，免得和往外飛的音符交錯。 */
export const CENTER_FROM = 0.5
export const centerRing = ({ radius, centerRadius }: ReturnType<typeof stageGeometry>, progress: number) =>
  radius * CENTER_FROM - (radius * CENTER_FROM - centerRadius) * progress

/** 快到拍點的變色：最後 0.32 秒開始轉，0.12 秒轉完，過了拍點維持到消失。回傳 0 到 1。 */
export const NEAR_LEAD = 0.32
export const nearness = (age: number) => Math.max(0, Math.min(1, (age + NEAR_LEAD) / 0.12))
