import type { Handlers } from './keyboard'

export function laneAt(x: number, y: number, cx: number, cy: number, centerRadius: number) {
  const dx = x - cx
  const dy = y - cy
  if (Math.hypot(dx, dy) < centerRadius) return 8
  return (Math.round(Math.atan2(dx, -dy) * 4 / Math.PI) + 8) % 8
}

// 圓心與觸點都用視窗座標（CSS 像素）。
type Geometry = { cx: number; cy: number; centerRadius: number }

export function attachTouch(el: HTMLElement, geometry: () => Geometry, on: Handlers) {
  const fingers = new Map<number, number>()
  const types = ['touchstart', 'touchmove', 'touchend', 'touchcancel'] as const
  function handle(event: TouchEvent) {
    event.preventDefault()
    const { cx, cy, centerRadius } = geometry()
    const ended = event.type === 'touchend' || event.type === 'touchcancel'
    for (const touch of Array.from(event.changedTouches)) {
      const id = touch.identifier
      const old = fingers.get(id)
      const next = ended ? undefined : laneAt(touch.clientX, touch.clientY, cx, cy, centerRadius)
      if (old === next) continue
      fingers.delete(id)
      if (old !== undefined && !Array.from(fingers.values()).includes(old)) on.up(old, event.timeStamp)
      if (next !== undefined) {
        fingers.set(id, next)
        on.down(next, event.timeStamp)
      }
    }
  }
  for (const type of types) el.addEventListener(type, handle, { passive: false })
  return () => {
    for (const type of types) el.removeEventListener(type, handle)
    const lanes = new Set(fingers.values())
    fingers.clear()
    for (const lane of lanes) on.up(lane)
  }
}
