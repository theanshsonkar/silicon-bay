import { gzipSync } from 'node:zlib'
import { afterEach, expect, test, vi } from 'vitest'
/** Reading that never loses anything: the browser's way may fail, hang or give half a file; what comes out is always the whole file. */
const text = new TextEncoder().encode('silicon city '.repeat(5000)),
  z = new Uint8Array(gzipSync(text)),
  real = globalThis.DecompressionStream,
  same = (a: Uint8Array): boolean => a.length === text.length && a.every((v, i) => v === text[i])
const fresh = async (): Promise<typeof import('../src/layer/open.ts')> => {
  vi.resetModules()
  return import('../src/layer/open.ts')
}
afterEach(() => {
  globalThis.DecompressionStream = real
})
test('the browser unpacks without a Blob', async () => {
  const blob = vi.spyOn(globalThis, 'Blob'),
    o = await fresh()
  expect(same(await o.gunzip(z))).toBe(true)
  expect(blob).not.toHaveBeenCalled()
  expect(o.NOTES).toEqual([])
  blob.mockRestore()
})
test('a read that fails, hangs, or gives half a file: the second way gives the whole file, and after three faults the first way is not asked again', async () => {
  for (const kind of ['fail', 'hang', 'half']) {
    let asked = 0
    globalThis.DecompressionStream = class {
      writable = new WritableStream()
      readable = new ReadableStream({
        start(c) {
          asked++
          if (kind === 'fail') c.error(new Error('The I/O read operation failed.'))
          if (kind === 'half') {
            c.enqueue(text.slice(0, 900))
            c.close()
          }
        },
      })
    } as unknown as typeof real
    const o = await fresh()
    for (let i = 0; i < 6; i++) expect(same(await o.gunzip(z, 40)), kind).toBe(true)
    expect(asked).toBe(3)
    expect(o.NOTES.length).toBe(1)
    expect(o.NOTES[0]).toContain('(3 times)')
  }
})
test('no more than the allowed number at once, everybody has a turn, also when some fail', async () => {
  const o = await fresh(),
    g = o.gate(3)
  let now = 0,
    most = 0
  const r = await Promise.allSettled(
    Array.from({ length: 20 }, (_, i) =>
      g(async () => {
        most = Math.max(most, ++now)
        await o.pause(2)
        now--
        if (i % 4 === 0) throw new Error('no')
        return i
      }),
    ),
  )
  expect(most).toBe(3)
  expect(now).toBe(0)
  expect(r.filter(v => v.status === 'fulfilled').length).toBe(15)
})
test('tried again until it works; the last fault is passed on', async () => {
  const o = await fresh()
  let n = 0
  expect(
    await o.tries(
      async () => {
        if (++n < 4) throw new Error('not yet')
        return n
      },
      6,
      1,
    ),
  ).toBe(4)
  await expect(
    o.tries(
      async () => {
        throw new Error('never')
      },
      3,
      1,
    ),
  ).rejects.toThrow('never')
})
