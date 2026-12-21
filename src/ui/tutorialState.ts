const KEY = 'rarein.tutorial'
function read() {
  try { return localStorage.getItem(KEY) } catch { return null }
}
function write(value: string) {
  try { localStorage.setItem(KEY, value) } catch { /* 無儲存空間時下次再提示 */ }
}
/** 教學是否已經走完。 */
export function tutorialDone() { return read() === 'done' }
/** 「先玩教學？」只問一次：問過（或已走完）就不再問。 */
export function tutorialAsked() { const v = read(); return v === 'asked' || v === 'done' }
export function markTutorialAsked() { if (read() !== 'done') write('asked') }
export function markTutorialDone() { write('done') }
