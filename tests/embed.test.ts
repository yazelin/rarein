import { expect, it } from 'vitest'
import { inLarch } from '../src/embed'

it.each([
  [false, '', false],
  [true, '', true],
  [false, '?larch=1', true],
  [false, '?larch=0', false],
] as const)('iframe=%s search=%s', (iframe, search, expected) => {
  const self = {}
  expect(inLarch({ self, top: iframe ? {} : self, location: { search } } as Window)).toBe(expected)
})
