/**
 * 九鍵示意圖：八個扇形加中央圓，方位與舞台相同（0 在正上方、順時針）。
 * 鍵盤時每片寫著綁定的鍵，觸控時改畫手指圖示。教學用它示範「按哪裡」，也顯示玩家剛按的位置。
 */
const NS = 'http://www.w3.org/2000/svg'
const C = 60, R_IN = 21, R_OUT = 57, GAP = 1.6

function polar(r: number, deg: number) {
  const a = (deg - 90) * Math.PI / 180
  return [C + r * Math.cos(a), C + r * Math.sin(a)]
}
function wedge(lane: number) {
  const mid = lane * 45
  const [x1, y1] = polar(R_OUT, mid - 22.5 + GAP), [x2, y2] = polar(R_OUT, mid + 22.5 - GAP)
  const [x3, y3] = polar(R_IN, mid + 22.5 - GAP * 2), [x4, y4] = polar(R_IN, mid - 22.5 + GAP * 2)
  return `M${x1} ${y1}A${R_OUT} ${R_OUT} 0 0 1 ${x2} ${y2}L${x3} ${y3}A${R_IN} ${R_IN} 0 0 0 ${x4} ${y4}Z`
}
const el = <K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string>, parent?: Element) => {
  const node = document.createElementNS(NS, tag)
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v)
  parent?.append(node)
  return node
}

export type Pad = ReturnType<typeof createPad>
export function createPad() {
  const svg = el('svg', { viewBox: '0 0 120 120', class: 'pad', role: 'img', 'aria-label': '九個按位示意圖' })
  const cells: SVGElement[] = []
  const labels: SVGTextElement[] = []
  for (let lane = 0; lane < 9; lane++) {
    const g = el('g', { class: 'cell', 'data-lane': String(lane) }, svg)
    if (lane === 8) el('circle', { cx: String(C), cy: String(C), r: String(R_IN - 3) }, g)
    else el('path', { d: wedge(lane) }, g)
    const [x, y] = lane === 8 ? [C, C] : polar((R_IN + R_OUT) / 2 + 1, lane * 45)
    const t = el('text', { x: String(x), y: String(y), 'text-anchor': 'middle', 'dominant-baseline': 'central' }, g) as SVGTextElement
    labels.push(t)
    cells.push(g)
  }
  // 手指圖示：圓點加外圈，移到被按的扇形上（觸控示範用）。
  const finger = el('g', { class: 'finger', opacity: '0' }, svg)
  el('circle', { r: '7.5', class: 'f-ring' }, finger)
  el('circle', { r: '3.4', class: 'f-dot' }, finger)
  let touch = false

  function place(lane: number) {
    const [x, y] = lane === 8 ? [C, C] : polar((R_IN + R_OUT) / 2 + 1, lane * 45)
    finger.style.transform = `translate(${x}px, ${y}px)`
  }
  const api = {
    el: svg as unknown as SVGElement,
    /** 傳入九個鍵名顯示在扇形上；觸控時傳 null，改以手指圖示示範。 */
    setKeys(names: string[] | null) {
      touch = names === null
      labels.forEach((t, i) => { t.textContent = names ? names[i].replace(/^(Key|Digit|Numpad)/, '') : '' })
      svg.classList.toggle('touch', touch)
      if (!touch) finger.setAttribute('opacity', '0')
    },
    /** 亮起或熄滅某個位置。觸控時手指圖示跟著最後亮起的位置。 */
    light(lane: number, on: boolean) {
      cells[lane].classList.toggle('lit', on)
      if (on && touch) {
        place(lane)
        finger.setAttribute('opacity', '1')
      }
      if (!on && touch && !cells.some(c => c.classList.contains('lit'))) finger.setAttribute('opacity', '0')
    },
    clear() {
      cells.forEach(c => c.classList.remove('lit'))
      finger.setAttribute('opacity', '0')
    },
    lit() { return cells.flatMap((c, i) => c.classList.contains('lit') ? [i] : []) },
  }
  return api
}
