import { CUTS, FILES, type Cut } from './cuts.ts'
/** Where the sound files come from: name without ending in, content of the mp3 out. */
export type Fetcher = (file: string) => Promise<ArrayBuffer>
/** Static files next to the page. base: folder with a slash at the end */
export const web =
  (base: string): Fetcher =>
  async file => {
    const r = await fetch(`${base}${file}.mp3`)
    if (!r.ok) throw new Error(`${file}: ${r.status}`)
    return r.arrayBuffer()
  }
/** The files inside the page (src/packed.ts), for a page that must be one file. */
export const packed =
  (all: () => Promise<Record<string, string>>): Fetcher =>
  async file => {
    const s = atob((await all())[file]),
      n = s.length,
      b = new Uint8Array(n)
    for (let i = 0; i < n; i++) b[i] = s.charCodeAt(i)
    return b.buffer
  }
/** Lets only so many run at a time, first come first served. */
export class Gate {
  private free: number
  private line: (() => void)[] = []
  constructor(most: number) {
    this.free = most
  }
  async pass<T>(f: () => Promise<T>): Promise<T> {
    if (this.free > 0) this.free--
    else await new Promise<void>(y => this.line.push(y))
    try {
      return await f()
    } finally {
      const n = this.line.shift()
      if (n) n()
      else this.free++
    }
  }
}
/** A piece of a decoded file: from `at`, `len` seconds long. */
export interface Clip {
  b: AudioBuffer
  at: number
  len: number
  gain: number
  loop: boolean
  tone: number
}
/** An mp3 has empty samples in front, 25 to 50 ms. Most browsers take them away, some do not: the first sound in the file tells by how much everything lies later here. */
export function late(b: AudioBuffer, first: number): number {
  const a = b.getChannelData(0),
    c = b.numberOfChannels > 1 ? b.getChannelData(1) : a,
    n = Math.min(a.length, Math.ceil((first + 0.08) * b.sampleRate))
  let i = 0
  while (i < n && Math.abs(a[i]) <= 0.02 && Math.abs(c[i]) <= 0.02) i++
  const d = i / b.sampleRate - first
  return i < n && d > 0.008 && d < 0.07 ? d : 0
}
export function cut(file: string, b: AudioBuffer, into: Map<string, Clip>): void {
  const s = late(b, FILES[file].first)
  for (const n in CUTS) {
    const c: Cut = CUTS[n]
    if (c.file === file)
      into.set(n, {
        b,
        at: c.at + s,
        len: Math.min(c.len, b.duration - c.at - s),
        gain: c.gain,
        loop: !!c.loop,
        tone: c.tone ?? 0,
      })
  }
}
/** Old Safari knows only the form with two functions. */
export const decode = (c: BaseAudioContext, d: ArrayBuffer): Promise<AudioBuffer> =>
  new Promise((yes, no) => {
    const p = c.decodeAudioData(d, yes, no) as Promise<AudioBuffer> | undefined
    p?.then?.(yes, no)
  })
