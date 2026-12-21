/**
 * 沒有封面的歌：墨畫八角環加歌名首字。八角環是遊戲舞台的形狀，一眼認得出是墨律的歌。
 * 回傳 SVG 字串（16:9），顏色全用 currentColor 與 CSS 變數，隨主題換。
 */
const escape = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!))
const octagon = (r: number) => Array.from({ length: 8 }, (_, i) => {
  const a = (i * 45 - 67.5) * Math.PI / 180
  return `${(80 + Math.cos(a) * r).toFixed(1)},${(45 + Math.sin(a) * r).toFixed(1)}`
}).join(' ')

export function coverInk(title: string): string {
  const first = escape([...title.trim()][0] ?? '墨')
  return `<svg class="cover-ink" viewBox="0 0 160 90" preserveAspectRatio="xMidYMid slice" role="img" aria-label="${escape(title)}（沒有封面）">
    <rect width="160" height="90" style="fill:var(--paper)"/>
    <rect width="160" height="90" style="fill:currentColor" opacity="0.09"/>
    <g filter="url(#ink-rough)" fill="none" stroke-linejoin="round">
      <polygon points="${octagon(41)}" style="stroke:currentColor" stroke-width="5.5" opacity="0.88"/>
      <polygon points="${octagon(33)}" style="stroke:var(--red)" stroke-width="1.4" opacity="0.9"/>
    </g>
    <text x="80" y="47" text-anchor="middle" dominant-baseline="central" style="font-family:var(--serif);fill:currentColor" font-weight="900" font-size="38" filter="url(#ink-rough)">${first}</text>
  </svg>`
}
