export function inLarch(win: Window): boolean {
  return win.self !== win.top || new URLSearchParams(win.location.search).get('larch') === '1'
}
