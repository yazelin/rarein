import type { KeyMap } from './keymap'

export type Handlers = { down(lane: number): void; up(lane: number): void }

export function attachKeyboard(target: EventTarget, getMap: () => KeyMap, on: Handlers) {
  const pressed = new Map<string, number>()
  function handle(event: Event) {
    const { code, repeat } = event as KeyboardEvent
    const lane = getMap().indexOf(code)
    if (lane >= 0) event.preventDefault()
    if (event.type === 'keydown') {
      if (lane < 0 || repeat || pressed.has(code)) return
      pressed.set(code, lane)
      on.down(lane)
    } else {
      const original = pressed.get(code)
      if (original === undefined) return
      pressed.delete(code)
      on.up(original)
    }
  }
  target.addEventListener('keydown', handle)
  target.addEventListener('keyup', handle)
  return () => {
    target.removeEventListener('keydown', handle)
    target.removeEventListener('keyup', handle)
  }
}
