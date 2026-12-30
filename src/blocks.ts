/** The baked city as the page carries it: city/blocks/*. Without these files everything is drawn as before. */
import { apart, blocks } from '#files'
import type { Head } from './layer/layer.ts'
import { fetched } from './models.ts'
import { gate, late, note, pause } from './late.ts'
const one = <X>(l: Record<string, X>): X | null => Object.values(l)[0] ?? null,
  off =
    typeof location !== 'undefined' &&
    /(^|,)blocks(,|$)/.test(new URLSearchParams(location.hash.slice(1)).get('off') ?? '')
export const head = off
    ? null
    : one(import.meta.glob<Head>('../city/blocks/city.json', { eager: true, import: 'default' })),
  tiles = off
    ? null
    : one(
        import.meta.glob<{
          baked: number[][]
          open: number[][]
          /** things over the water that belong to a baked block */ over: number[][]
          /** companies whose own model is newer than the baked one */ bare?: string[]
          own?: string[]
        }>('../city/blocks/tiles.json', { eager: true, import: 'default' }),
      )
const url = new Map(Object.entries(blocks).map(([k, v]) => [k.slice(k.lastIndexOf('/') + 1), v]))
/** is there such a file */ export const has = (name: string): boolean => url.has(name)
/** One file of the baked city. Inside the page it is text; the browser itself makes bytes of it, away from the page's own thread. */
/** the line itself: bytes that came, and the time in which something was on its way */ export const line = {
  bytes: 0,
  ms: 0,
  open: 0,
  since: 0,
  /** bytes a second, the time since the last arrival counted too */ get speed(): number {
    const t = this.ms + (this.open ? performance.now() - this.since : 0)
    return this.bytes / Math.max(0.05, t / 1000)
  },
}
const onLine = async <V>(f: () => Promise<V>): Promise<V> => {
  if (!line.open++) line.since = performance.now()
  try {
    return await f()
  } finally {
    if (!--line.open) line.ms += performance.now() - line.since
  }
}
let plain = 0
const few = gate(4)
export async function bytes(name: string): Promise<ArrayBuffer> {
  const s = url.get(name)
  if (!s) throw Error(`no file ${name}`)
  if (!apart) {
    const t = s.slice(s.indexOf(',') + 1),
      n = Math.floor(t.length / 4) * 3 - (t.endsWith('==') ? 2 : t.endsWith('=') ? 1 : 0)
    if (plain < 3)
      try {
        const b = await few(() =>
          plain < 3
            ? late(
                fetch(s).then(r => r.arrayBuffer()),
                6000,
                'data',
              )
            : Promise.reject(Error('given up')),
        )
        if (b.byteLength !== n) throw Error('data: cut off')
        return b
      } catch (e) {
        if (plain++ < 3 && !/no answer/.test(String(e)))
          note(e) /* only slow: the same text is then read in the page itself, nothing is missing */
      }
    const o = new Uint8Array(n)
    for (let f = 0, k = 0, t0 = performance.now(); f < t.length; f += 65536) {
      const b = atob(t.slice(f, f + 65536))
      for (let i = 0; i < b.length; i++) o[k++] = b.charCodeAt(i)
      if (performance.now() - t0 > 2.5) {
        await new Promise(r => setTimeout(r, 0))
        t0 = performance.now()
      }
    }
    return o.buffer
  }
  for (let i = 0; ; i++)
    try {
      const b = await onLine(async () => {
        const r = await fetch(s)
        if (!r.ok) throw Error(`${r.status}`)
        return r.arrayBuffer()
      })
      line.bytes += b.byteLength
      fetched.bytes += b.byteLength
      fetched.files++
      return b
    } catch (e) {
      if (i > 5) throw e
      await pause(600 * 2 ** i)
    }
}
export const inside = (list: number[][], x: number, y: number): boolean => {
  for (const p of list) {
    let c = false
    for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2)
      if (p[i + 1] > y !== p[j + 1] > y && x < ((p[j] - p[i]) * (y - p[i + 1])) / (p[j + 1] - p[i + 1]) + p[i]) c = !c
    if (c) return true
  }
  return false
}
/** The same answer as inside() for every point of a grid, row by row: each side of an outline is met once per row and not once per point (on a phone the plain way took seven seconds). */
export function fill(
  list: number[][],
  grid: Uint8Array,
  x0: number,
  y0: number,
  w: number,
  h: number,
  cell: number,
): void {
  const flip = new Uint8Array(w + 1)
  for (const p of list) {
    let lo = Infinity,
      hi = -Infinity
    for (let i = 1; i < p.length; i += 2) {
      lo = Math.min(lo, p[i])
      hi = Math.max(hi, p[i])
    }
    for (
      let j = Math.max(0, Math.floor((lo - y0) / cell)), e = Math.min(h - 1, Math.ceil((hi - y0) / cell));
      j <= e;
      j++
    ) {
      const y = y0 + j * cell
      let any = false
      for (let i = 0, k = p.length - 2; i < p.length; k = i, i += 2)
        if (p[i + 1] > y !== p[k + 1] > y) {
          const x = ((p[k] - p[i]) * (y - p[i + 1])) / (p[k + 1] - p[i + 1]) + p[i]
          let n = Math.min(w, Math.max(0, Math.ceil((x - x0) / cell)))
          while (n > 0 && !(x0 + (n - 1) * cell < x)) n--
          while (n < w && x0 + n * cell < x) n++
          flip[n] ^= 1
          any = true
        }
      if (any)
        for (let i = w, on = 0; i >= 0; i--) {
          on ^= flip[i]
          flip[i] = 0
          if (on && i > 0) grid[j * w + i - 1] = 1
        }
    }
  }
}
/** Is this place on the ground of a baked block, or in a thing that is baked? */ export const baked = (
  x: number,
  y: number,
): boolean => !!tiles && (inside(tiles.baked, x, y) || inside(tiles.over, x, y))
/** The baked city has real kerbs: road, pavement and forecourt lie at different heights, while the simulation is flat. `d` = metres inside the road, negative beside it. */
const ROAD = 0.05,
  WALK = 0.16,
  CELL = 2
let grid: Uint8Array | null = null,
  gx = 0,
  gy = 0,
  gw = 0,
  gh = 0
/** 0 outside of the baked blocks, 1 inside, soft over two metres at the border */
function share(x: number, y: number): number {
  if (!tiles) return 0
  if (!grid) {
    let a = 1e9,
      b = 1e9,
      c = -1e9,
      e = -1e9
    for (const p of tiles.baked)
      for (let i = 0; i < p.length; i += 2) {
        a = Math.min(a, p[i])
        c = Math.max(c, p[i])
        b = Math.min(b, p[i + 1])
        e = Math.max(e, p[i + 1])
      }
    gx = a - CELL * 2
    gy = b - CELL * 2
    gw = Math.ceil((c - gx) / CELL) + 3
    gh = Math.ceil((e - gy) / CELL) + 3
    grid = new Uint8Array(gw * gh)
    fill(tiles.baked, grid, gx, gy, gw, gh, CELL)
  }
  const u = (x - gx) / CELL,
    v = (y - gy) / CELL,
    i = Math.floor(u),
    j = Math.floor(v)
  if (i < 0 || j < 0 || i >= gw - 1 || j >= gh - 1) return 0
  const s = u - i,
    t = v - j,
    k = j * gw + i
  return (grid[k] * (1 - s) + grid[k + 1] * s) * (1 - t) + (grid[k + gw] * (1 - s) + grid[k + gw + 1] * s) * t
}
/** what a wheel stands on */ export const roadTop = (x: number, y: number): number => ROAD * share(x, y)
/** what a foot stands on */ export function footTop(x: number, y: number, d: number): number {
  const s = share(x, y)
  if (s === 0) return 0
  const up = Math.min(1, Math.max(0, (0.05 - d) / 0.3)),
    out = Math.min(1, Math.max(0, (-d - 2.9) / 0.3))
  return s * ((ROAD + (WALK - ROAD) * up) * (1 - out) + 0.01 * out)
}
/** nothing is left that the page itself would have to draw of the standing city */ export const whole =
  !!tiles && !tiles.open.length
