import { afterEach, describe, expect, it, vi } from 'vitest'
import { keepScreenOn } from '../wakeLock'

/** A browser with the Screen Wake Lock API, stubbed: returns its parts for the test to drive. */
function stubBrowser({ touch = true, supported = true } = {}) {
  const sentinels: { released: boolean; release: () => Promise<void> }[] = []
  const request = vi.fn(async () => {
    const sentinel = {
      released: false,
      release: async () => {
        sentinel.released = true
      },
    }
    sentinels.push(sentinel)
    return sentinel
  })
  let onVisibility: (() => void) | null = null
  const document = {
    visibilityState: 'visible',
    addEventListener: (_: string, fn: () => void) => (onVisibility = fn),
    removeEventListener: () => (onVisibility = null),
  }
  vi.stubGlobal('navigator', supported ? { wakeLock: { request } } : {})
  vi.stubGlobal('document', document)
  vi.stubGlobal('matchMedia', () => ({ matches: touch }))
  return { request, sentinels, document, visibilityChanged: () => onVisibility?.() }
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0))

afterEach(() => vi.unstubAllGlobals())

describe('screen wake lock', () => {
  it('keeps a touch screen on, again after the page was hidden, until stopped', async () => {
    const browser = stubBrowser()
    const stop = keepScreenOn()
    await settle()
    expect(browser.request).toHaveBeenCalledTimes(1)

    // Hidden: the browser releases the lock. Visible again: requested again.
    browser.sentinels[0].released = true
    browser.document.visibilityState = 'hidden'
    browser.visibilityChanged()
    await settle()
    expect(browser.request).toHaveBeenCalledTimes(1)
    browser.document.visibilityState = 'visible'
    browser.visibilityChanged()
    await settle()
    expect(browser.request).toHaveBeenCalledTimes(2)

    stop()
    expect(browser.sentinels[1].released).toBe(true)
  })

  it('does nothing on desktops or without the API', async () => {
    const desktop = stubBrowser({ touch: false })
    keepScreenOn()()
    await settle()
    expect(desktop.request).not.toHaveBeenCalled()
    vi.unstubAllGlobals()
    stubBrowser({ supported: false })
    expect(() => keepScreenOn()()).not.toThrow()
  })
})
