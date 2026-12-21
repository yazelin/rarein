import { volumeLabel, type Settings } from '../settings'

/**
 * 打擊音效音量滑桿：練習與設定、暫停選單共用同一個設定值。
 * 拖動時立刻寫回設定並存檔；放開時 preview 播一聲讓玩家聽到大小。音量 0 時旁邊顯示「關」。
 */
export function volumeControl(settings: Settings, save: () => void, preview?: () => void) {
  const label = document.createElement('label')
  label.className = 'volume'
  const range = document.createElement('input')
  Object.assign(range, { type: 'range', min: '0', max: '100', step: '1', value: String(Math.round(settings.hitVolume * 100)) })
  range.setAttribute('aria-label', '打擊音效音量')
  const output = document.createElement('output')
  const show = () => { output.value = volumeLabel(range.valueAsNumber / 100) }
  show()
  range.oninput = () => { settings.hitVolume = range.valueAsNumber / 100; show(); save() }
  range.onchange = () => { if (settings.hitVolume > 0) preview?.() }
  label.append('打擊音效音量', range, output)
  return label
}
