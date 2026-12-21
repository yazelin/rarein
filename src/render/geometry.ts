export function stageGeometry(w: number, h: number) {
  const radius = Math.min(w, h) * 0.42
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
