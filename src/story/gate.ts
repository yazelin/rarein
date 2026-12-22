/** 故事的準備中畫面（沒有其他相依，獨立預覽頁的 index.html 直接嵌入同一份，頁面一打開就是這個樣子）。 */
// 準備中：墨暈三圈（各自一層、錯開時間往外滲）、墨心（呼吸）、一筆乾筆進度線。每一層是獨立的 HTML 元素，動畫只用 transform／opacity。
const GATE_DEFS = `<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs>
  <filter id="g-dry" x="-10%" y="-30%" width="120%" height="160%"><feTurbulence type="fractalNoise" baseFrequency="0.6 0.05" numOctaves="2" seed="7"/><feDisplacementMap in="SourceGraphic" scale="3"/></filter>
  <filter id="g-rag" x="-20%" y="-20%" width="140%" height="140%"><feTurbulence type="fractalNoise" baseFrequency="0.09" numOctaves="3" seed="4"/><feDisplacementMap in="SourceGraphic" scale="9"/></filter>
  <radialGradient id="g-bleed"><stop offset="0" stop-color="#141414" stop-opacity=".55"/><stop offset=".55" stop-color="#141414" stop-opacity=".22"/><stop offset="1" stop-color="#141414" stop-opacity="0"/></radialGradient></defs></svg>`
const HALO_SVG = `<svg viewBox="-60 -60 120 120" aria-hidden="true"><circle r="56" fill="url(#g-bleed)" filter="url(#g-rag)"/></svg>`
const CORE_SVG = `<svg viewBox="-60 -60 120 120" aria-hidden="true"><g filter="url(#g-rag)" fill="#141414">
  <path d="M-15 -6 C -14 -19, 4 -22, 13 -14 C 21 -7, 20 8, 11 15 C 2 21, -13 19, -17 9 C -19 4, -17 -1, -15 -6 Z"/>
  <circle cx="22" cy="-17" r="2.6"/><circle cx="-25" cy="13" r="1.8"/><circle cx="27" cy="9" r="1.4"/><circle cx="-6" cy="-27" r="1.5"/></g></svg>`
const LINE_PATH = 'M3 14 C 40 9, 120 8, 200 10 C 260 11, 310 13, 337 12 C 340 14, 336 18, 330 18 C 260 19, 160 19, 80 18 C 40 18, 12 19, 4 18 C 1 17, 1 15, 3 14 Z'
const LINE_SVG = (cls: string) => `<svg class="${cls}" viewBox="0 0 340 26" preserveAspectRatio="none" aria-hidden="true"><path d="${LINE_PATH}" fill="#141414" filter="url(#g-dry)"/></svg>`
export const GATE_HTML = `<div class="st-gate" role="status" aria-live="polite">${GATE_DEFS}<div class="g-box">
  <div class="g-drop"><div class="g-halo a">${HALO_SVG}</div><div class="g-halo b">${HALO_SVG}</div><div class="g-halo c">${HALO_SVG}</div><div class="g-core">${CORE_SVG}</div></div>
  <div class="g-line">${LINE_SVG('g-track')}${LINE_SVG('g-fill')}</div>
  <p>準備中</p><small></small></div></div>`
