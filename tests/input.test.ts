// @vitest-environment jsdom
import { expect, test } from 'vitest'
import { DEFAULT_KEYS, NUMPAD_KEYS, rebind } from '../src/input/keymap'
import { attachKeyboard } from '../src/input/keyboard'
import { attachTouch, laneAt } from '../src/input/touch'

test('換鍵保留原設定', () => {
  expect(rebind(DEFAULT_KEYS, 0, 'KeyE').slice(0, 2)).toEqual(['KeyE', 'KeyW'])
  expect(DEFAULT_KEYS).toEqual([...'WEDCXZAQS'].map(c => 'Key' + c))
  expect(NUMPAD_KEYS).toEqual([...'896321475'].map(c => 'Numpad' + c))
})

function record() {
  const log: string[] = []
  return { log, down: (i: number) => log.push('+' + i), up: (i: number) => log.push('-' + i) }
}

test('忽略重複按鍵，保留未設定的快捷鍵', () => {
  const el = document.createElement('div')
  const on = record()
  const detach = attachKeyboard(el, () => DEFAULT_KEYS, on)
  const send = (type: string, code: string, repeat = false) =>
    el.dispatchEvent(new KeyboardEvent(type, { code, repeat, cancelable: true }))
  expect(send('keydown', 'KeyW')).toBe(false)
  send('keydown', 'KeyW', true)
  send('keyup', 'KeyW')
  expect(send('keydown', 'Tab')).toBe(true)
  detach()
  send('keydown', 'KeyW')
  expect(on.log).toEqual(['+0', '-0'])
})

test('八方與中央', () => {
  const at = (x: number, y: number) => laneAt(x, y, 0, 0, 20)
  expect([at(0, -100), at(100, 0), at(-70, -70), at(0, 19)]).toEqual([0, 2, 7, 8])
})

test('滑入、取消與兩指共按', () => {
  const el = document.createElement('div')
  const on = record()
  const detach = attachTouch(el, () => ({ cx: 0, cy: 0, centerRadius: 20 }), on)
  function send(type: string, identifier: number, clientX = 0) {
    const touch = { identifier, clientX, clientY: -100 } as Touch
    el.dispatchEvent(new TouchEvent(type, { changedTouches: [touch] }))
  }
  send('touchstart', 1)
  send('touchmove', 1, 100)
  send('touchcancel', 1)
  expect(on.log).toEqual(['+0', '-0', '+1', '-1'])
  send('touchstart', 2)
  send('touchstart', 3)
  send('touchend', 2)
  expect(on.log.at(-1)).toBe('+0')
  send('touchcancel', 3)
  detach()
  send('touchstart', 4)
  expect(on.log.at(-1)).toBe('-0')
})

test('視窗失焦放開所有鍵，回來可重新按下', () => {
  const el = document.createElement('div')
  const on = record()
  const detach = attachKeyboard(el, () => DEFAULT_KEYS, on)
  const down = (code: string) => el.dispatchEvent(new KeyboardEvent('keydown', { code }))
  down('KeyW')
  down('KeyE')
  window.dispatchEvent(new Event('blur'))
  down('KeyW')
  detach()
  expect(on.log).toEqual(['+0', '+1', '-0', '-1', '+0'])
})

test('保留瀏覽器組合鍵', () => {
  const el = document.createElement('div')
  const on = record()
  const detach = attachKeyboard(el, () => DEFAULT_KEYS, on)
  const allowed = []
  for (const modifier of ['ctrlKey', 'metaKey', 'altKey']) {
    for (const type of ['keydown', 'keyup']) {
      allowed.push(el.dispatchEvent(new KeyboardEvent(type, {
        code: 'KeyW', [modifier]: true, cancelable: true,
      })))
    }
  }
  detach()
  expect(allowed.every(Boolean)).toBe(true)
  expect(on.log).toEqual([])
})

test('移除觸控監聽時每個仍按住的方位只放開一次', () => {
  const el = document.createElement('div')
  const on = record()
  const detach = attachTouch(el, () => ({ cx: 0, cy: 0, centerRadius: 20 }), on)
  const changedTouches = [0, 0, 100].map((clientX, identifier) =>
    ({ identifier, clientX, clientY: -100 } as Touch))
  el.dispatchEvent(new TouchEvent('touchstart', { changedTouches }))
  detach()
  detach()
  expect(on.log).toEqual(['+0', '+0', '+1', '-0', '-1'])
})
