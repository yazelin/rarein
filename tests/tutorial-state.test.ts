// @vitest-environment jsdom
import { beforeEach, expect, it } from 'vitest'
import { markTutorialAsked, markTutorialDone, tutorialAsked, tutorialDone } from '../src/ui/tutorialState'

beforeEach(() => localStorage.clear())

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

it('儲存空間被擋時不拋錯，視為沒問過', () => {
  const blocked = { getItem() { throw new Error('blocked') }, setItem() { throw new Error('blocked') } }
  Object.defineProperty(window, 'localStorage', { value: blocked, configurable: true })
  expect(tutorialAsked()).toBe(false)
  expect(() => { markTutorialAsked(); markTutorialDone() }).not.toThrow()
  expect(tutorialDone()).toBe(false)
})
