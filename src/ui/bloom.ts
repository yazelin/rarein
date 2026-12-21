/** 轉場：新畫面從中心像墨一樣暈開（遮罩半徑由 0 長到蓋滿）。不支援自訂屬性動畫時直接淡入。 */
let registered = false
function register() {
  if (registered) return
  registered = true
  try {
    CSS.registerProperty({ name: '--bloom', syntax: '<percentage>', inherits: false, initialValue: '0%' })
  } catch { /* 已註冊或不支援 */ }
}

export function bloom(reduced = matchMedia('(prefers-reduced-motion: reduce)').matches) {
  if (reduced || typeof CSS === 'undefined' || !('registerProperty' in CSS)) return
  register()
  document.querySelector('.bloom')?.remove()
  const el = document.createElement('div')
  if (typeof el.animate !== 'function') return
  el.className = 'bloom'
  document.body.append(el)
  const animation = el.animate([{ '--bloom': '0%' }, { '--bloom': '130%' }], { duration: 780, easing: 'cubic-bezier(.22,.7,.2,1)' })
  const done = () => el.remove()
  animation.onfinish = done
  animation.oncancel = done
}
