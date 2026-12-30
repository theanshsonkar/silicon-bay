import { gunzipSync } from 'three/examples/jsm/libs/fflate.module.js'
/** Reading that never loses anything. Bytes that are in memory already are handed over directly, never through a Blob: some browsers read those back from a file, and under pressure that fails. Everything has a time limit, a second way that needs nothing from the browser, and only a few run at once. */
/** what did not work as it should, for the reader of a failed start; every sentence once, with how often */
export const NOTES: string[] = []
const often = new Map<string, number>()
export function note(e: unknown): void {
  const s = String(e),
    n = (often.get(s) ?? 0) + 1,
    i = NOTES.findIndex(v => v === s || v.startsWith(s + ' ('))
  often.set(s, n)
  if (i >= 0) NOTES[i] = `${s} (${n} times)`
  else if (NOTES.length < 12) NOTES.push(s)
}
export const late = <V>(p: Promise<V>, ms: number, what: string): Promise<V> =>
  new Promise((ok, no) => {
    const h = setTimeout(() => no(new Error(`${what}: no answer`)), ms)
    p.then(
      v => {
        clearTimeout(h)
        ok(v)
      },
      e => {
        clearTimeout(h)
        no(e as Error)
      },
    )
  })
export const pause = (ms: number): Promise<void> => new Promise(r => setTimeout(r, ms))
/** lets only n run at the same time; the others wait for their turn */
export function gate(n: number): <V>(f: () => Promise<V>) => Promise<V> {
  let free = n
  const wait: (() => void)[] = []
  return async f => {
    if (free > 0) free--
    else await new Promise<void>(r => wait.push(r))
    try {
      return await f()
    } finally {
      const w = wait.shift()
      if (w) w()
      else free++
    }
  }
}
/** Again and again, with longer and longer pauses, until it works. After the last try the fault goes to who asked. */
export async function tries<V>(f: (n: number) => Promise<V>, most = 6, first = 250): Promise<V> {
  for (let i = 0; ; i++)
    try {
      return await f(i)
    } catch (e) {
      note(e)
      if (i + 1 >= most) throw e
      await pause(Math.min(4000, first * 2 ** i))
    }
}
/** Text of the browser's own unpacking, without a Blob; also sent into threads. Compares with the length the file says it has: half a file is a fault, not a file. */
export async function stream(z: Uint8Array): Promise<Uint8Array<ArrayBuffer>> {
  const d = new DecompressionStream('gzip'),
    w = d.writable.getWriter(),
    r = d.readable.getReader(),
    n = z.length,
    size = (z[n - 4] | (z[n - 3] << 8) | (z[n - 2] << 16) | (z[n - 1] << 24)) >>> 0,
    o = new Uint8Array(size)
  w.write(z as Uint8Array<ArrayBuffer>).catch(() => 0)
  w.close().catch(() => 0)
  let at = 0
  for (;;) {
    const { done, value } = await r.read()
    if (done) break
    if (at + value.length > size) throw new Error('unzip: too long')
    o.set(value, at)
    at += value.length
  }
  if (at !== size) throw new Error('unzip: cut off')
  return o
}
let faults = 0
const few = gate(3)
/** gzip -> bytes: by the browser beside the page; a file it fails on, by ourselves; after three faults always by ourselves */
export async function gunzip(z: Uint8Array, ms = 5000): Promise<Uint8Array<ArrayBuffer>> {
  if (faults < 3)
    try {
      return await few(() => (faults < 3 ? late(stream(z), ms, 'unzip') : Promise.reject(new Error('unzip: given up'))))
    } catch (e) {
      faults++
      if (!String(e).includes('given up')) note(e)
    }
  return gunzipSync(z) as Uint8Array<ArrayBuffer>
}
/** the bytes alone in a buffer of their own */ export const alone = (o: Uint8Array): ArrayBuffer =>
  (o.byteOffset || o.length !== o.buffer.byteLength ? o.slice().buffer : o.buffer) as ArrayBuffer
/** bytes -> an address with the bytes in it, for pictures where a Blob fails */
export function inline(u: Uint8Array, type: string): string {
  let s = ''
  for (let i = 0; i < u.length; i += 32768)
    s += String.fromCharCode.apply(null, u.subarray(i, i + 32768) as unknown as number[])
  return `data:${type};base64,${btoa(s)}`
}
