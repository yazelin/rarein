const KEY = 'rarein.tutorial'
/** 儲存被擋（Larch iframe 常見）時的後備：同一次開啟頁面內問過就不再問。 */
let askedInMemory = false
function read() {
  try { return localStorage.getItem(KEY) } catch { return null }
}
function write(value: string) {
  try { localStorage.setItem(KEY, value) } catch { /* 無儲存空間時下次再提示 */ }
}
/** 教學是否已經走完。 */
export function tutorialDone() { return read() === 'done' }
/** 「先玩教學？」只問一次：問過（或已走完）就不再問。 */
export function tutorialAsked() { const v = read(); return askedInMemory || v === 'asked' || v === 'done' }
export function markTutorialAsked() { askedInMemory = true; if (read() !== 'done') write('asked') }
export function markTutorialDone() { write('done') }
