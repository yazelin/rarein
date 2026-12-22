const KEY = 'rarein.story'
/** 儲存被擋（Larch iframe 常見）時的後備：同一次開啟頁面內看過就不再自動播。 */
let seenInMemory = false
/** 開場故事看過了沒（看完或略過都算）。 */
export function storySeen() {
  if (seenInMemory) return true
  try { return localStorage.getItem(KEY) === 'done' } catch { return false }
}
export function markStorySeen() {
  seenInMemory = true
  try { localStorage.setItem(KEY, 'done') } catch { /* 沒有儲存空間 */ }
}
