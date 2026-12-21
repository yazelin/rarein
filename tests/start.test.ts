// @vitest-environment jsdom
import { expect, it, vi } from 'vitest'

vi.mock('../src/screens/play', () => ({}))
vi.mock('../src/screens/practice', () => ({}))
vi.mock('../src/songs', () => ({ listSongs: async () => [] }))

it('點開始才啟用鍵盤、建立並恢復音訊，讓畫布取得焦點', async () => {
  document.body.innerHTML = '<canvas tabindex="-1"></canvas><main id="app"><button id="start"></button></main>'
  const resume = vi.fn()
  const Audio = vi.fn(function () { return { resume } })
  vi.stubGlobal('AudioContext', Audio)
  vi.stubGlobal('matchMedia', () => ({ matches: false }))
  const listen = vi.spyOn(window, 'addEventListener')
  try {
    await import('../src/main')
    expect(Audio).not.toHaveBeenCalled()
    expect(resume).not.toHaveBeenCalled()
    expect(listen.mock.calls.map(([type]) => type)).not.toContain('keydown')
    document.querySelector('button')!.click()
    expect(Audio).toHaveBeenCalledTimes(1)
    expect(resume).toHaveBeenCalledTimes(1)
    expect(document.activeElement).toBe(document.querySelector('canvas'))
  } finally {
    listen.mockRestore()
    vi.unstubAllGlobals()
  }
})
