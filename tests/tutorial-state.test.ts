// @vitest-environment jsdom
import { beforeEach, expect, it, vi } from 'vitest'
import { markTutorialAsked, markTutorialDone, tutorialAsked, tutorialDone } from '../src/ui/tutorialState'

beforeEach(() => { try { localStorage.clear() } catch { /* 上一項把儲存換成會拋錯的替身 */ } })

it('先玩教學只問一次：問過之後不再問，走完教學才算完成', () => {
  expect(tutorialAsked()).toBe(false)
  expect(tutorialDone()).toBe(false)
  markTutorialAsked()
  expect(tutorialAsked()).toBe(true)
  expect(tutorialDone()).toBe(false)
  markTutorialDone()
  expect(tutorialDone()).toBe(true)
  markTutorialAsked()
  expect(tutorialDone()).toBe(true)
})

it('儲存空間被擋時不拋錯；同一次開啟頁面內問過就不再問，但不算走完', async () => {
  vi.resetModules()
  const state = await import('../src/ui/tutorialState')
  const blocked = { getItem() { throw new Error('blocked') }, setItem() { throw new Error('blocked') } }
  Object.defineProperty(window, 'localStorage', { value: blocked, configurable: true })
  expect(state.tutorialAsked()).toBe(false)
  expect(() => { state.markTutorialAsked(); state.markTutorialDone() }).not.toThrow()
  expect(state.tutorialAsked()).toBe(true)
  expect(state.tutorialDone()).toBe(false)
})

it('儲存被擋時連續進選歌頁兩次只問一次', async () => {
  vi.resetModules()
  const state = await import('../src/ui/tutorialState')
  const blocked = { getItem() { throw new Error('blocked') }, setItem() { throw new Error('blocked') } }
  Object.defineProperty(window, 'localStorage', { value: blocked, configurable: true })
  let asked = 0
  for (let visit = 0; visit < 2; visit++) if (!state.tutorialAsked()) { state.markTutorialAsked(); asked++ }
  expect(asked).toBe(1)
})
