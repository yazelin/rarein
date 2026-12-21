const KEY = 'rarein.tutorial'
export function tutorialDone() {
  try { return localStorage.getItem(KEY) === 'done' } catch { return false }
}
export function markTutorialDone() {
  try { localStorage.setItem(KEY, 'done') } catch { /* 無儲存空間時下次再提示 */ }
}
