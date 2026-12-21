import type { KeyMap } from './keymap'

export type Handlers = { down(lane: number, timeStamp?: number): void; up(lane: number, timeStamp?: number): void }

export function attachKeyboard(target: EventTarget, getMap: () => KeyMap, on: Handlers) {
  const pressed = new Map<string, number>()
  function releaseAll() {
    const lanes = [...pressed.values()]
    pressed.clear()
    for (const lane of lanes) on.up(lane)
  }
  function handle(event: Event) {
    const { code, repeat, ctrlKey, metaKey, altKey } = event as KeyboardEvent
    // 先按遊戲鍵再按修飾鍵時，仍須處理原按鍵的放開事件。
    const lane = ctrlKey || metaKey || altKey ? -1 : getMap().indexOf(code)
    if (lane >= 0) event.preventDefault()
    if (event.type === 'keydown') {
      if (lane < 0 || repeat || pressed.has(code)) return
      pressed.set(code, lane)
      on.down(lane, event.timeStamp)
    } else {
      const original = pressed.get(code)
      if (original === undefined) return
      pressed.delete(code)
      on.up(original, event.timeStamp)
    }
  }
  const view = typeof window === 'undefined' ? target : window
  view.addEventListener('blur', releaseAll)
  target.addEventListener('keydown', handle)
  target.addEventListener('keyup', handle)
  return () => {
    view.removeEventListener('blur', releaseAll)
    target.removeEventListener('keydown', handle)
    target.removeEventListener('keyup', handle)
  }
}
