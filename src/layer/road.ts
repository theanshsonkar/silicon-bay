/** The far city as it shows from one stretch of the road. For about 30 m of road each, road.bin says which faces of the two coarse levels can be seen from there at all; everything else (behind houses, behind walls, turned away) is left out. The shapes are the same, only fewer: nothing changes its form when one list takes over from another. */
import { gunzip, late, stream } from './open.ts'
export interface RoadPart {
  /** per cluster: first corner, how many */ at: Uint32Array
  idx: Uint32Array
}
interface Blk {
  id: string
  ranges: Uint32Array
  nc: number
  on: boolean[]
  x: ({ at: number } | null)[]
  road?: (RoadPart | null)[] | null
}
interface Head {
  version: number
  regions: Record<string, number>
  /** where the eyes of a row stood: cells of 2 m and the highest eye in them (x, y, height in 10 cm) */ eyes: Record<
    string,
    number[]
  >
  /** [level, nearest distance it holds for] */ levels: [number, number][]
  blocks: { id: string; clusters: number; at: number[] }[]
  chunks: Record<string, { at: number; bytes: number }>
}
export class Roads {
  private head: Head | null = null
  private data = new Uint8Array(0)
  private base = 0
  private kept = new Map<number, Uint8Array>()
  private names: string[] = []
  private want: number[] = []
  private key = ''
  private done = ''
  private run = 0
  private got: number[] = []
  private stamp = new Map<string, string>()
  /** metres from which level l may be taken from here */ readonly near = [1e9, 1e9, 1e9, 1e9]
  private blocks: Blk[]
  private changed: () => void
  constructor(blocks: Blk[], changed: () => void) {
    this.blocks = blocks
    this.changed = changed
  }
  get ready(): boolean {
    return this.head !== null
  }
  /** the lists asked for are the ones in use, nothing is being put together */ get settled(): boolean {
    return this.head !== null && this.key === this.done && !this.todo.length
  }
  take(b: ArrayBuffer): void {
    const n = new DataView(b).getUint32(0, true),
      h = JSON.parse(new TextDecoder().decode(new Uint8Array(b, 4, n))) as Head
    if (h.version !== 2 || h.blocks.some((q, i) => this.blocks[i]?.id !== q.id)) return
    this.head = h
    this.data = new Uint8Array(b)
    this.base = 4 + n
    for (const [l, d] of h.levels) this.near[l] = d
    for (const [k, e] of Object.entries(h.eyes)) {
      let a = 1e9,
        b = -1e9,
        c = 1e9,
        d = -1e9
      for (let i = 0; i < e.length; i += 3) {
        a = Math.min(a, e[i])
        b = Math.max(b, e[i])
        c = Math.min(c, e[i + 1])
        d = Math.max(d, e[i + 1])
      }
      this.mid.set(+k.slice(1), [a + b + 1, c + d + 1, Math.hypot(b - a, d - c)])
    }
    this.view(this.names)
  }
  private no(v: string): number {
    return this.head!.regions[v.split('/')[0]] ?? -1
  }
  /** The names of the lists in use; the first is where the eye is. */
  view(names: string[] | null): void {
    this.names = names ?? []
    if (!this.head) return
    const ids = this.names.map(v => this.no(v)),
      ok = ids.length > 0 && !ids.includes(-1)
    this.want = ok ? [...new Set(ids)].sort((a, b) => a - b) : []
    this.key = this.want.join()
    if (!ok) this.off()
    /* what is in use stays until the new is ready; whether it holds for the eye of a picture says covers() */ if (
      ok &&
      this.key === this.done
    )
      this.run++
    else if (ok)
      void this.make().catch(() => {
        this.key = ''
      })
  }
  private off(): void {
    this.done = ''
    this.got = []
    this.todo = []
    this.next.clear()
    this.stamp.clear()
    for (const b of this.blocks) b.road = null
  }
  private todo: Blk[] = []
  private now: number[] = []
  private bitsNow: Uint8Array[] = []
  /** Once in every picture: goes on with the work, at most ms milliseconds of it. What is made of files that are no longer there, or in another place, is made again. */
  look(ms = 1): void {
    if (!this.head) return
    for (const b of this.blocks)
      if (b.road && this.sign(b) !== this.stamp.get(b.id)) {
        b.road[2] = null
        if (this.done && !this.todo.includes(b)) this.todo.push(b)
      }
    if (!this.todo.length) {
      if (++this.idle % 16 === 0) this.ahead()
      return
    }
    const t0 = performance.now()
    while (this.todo.length && performance.now() - t0 < ms) {
      const b = this.todo.shift()!,
        r = this.one(b, this.blocks.indexOf(b), this.bitsNow)
      if (this.done) {
        b.road = r
        this.stamp.set(b.id, this.sign(b))
      } else this.next.set(b, [r, this.sign(b)])
    }
    if (!this.todo.length) {
      if (!this.done) {
        for (const [b, [r, s]] of this.next) {
          b.road = r
          this.stamp.set(b.id, s)
        }
        this.next.clear()
        this.done = this.now.join()
        this.got = this.now
      }
      this.changed()
    }
  }
  private next = new Map<Blk, [(RoadPart | null)[], string]>()
  private idle = 0
  private at = [0, 0]
  private mid = new Map<number, number[]>()
  /** Rows of the stretches and stops round the eye are unpacked in good time. */
  private ahead(): void {
    const [x, y] = this.at
    let r = -1,
      m = 25
    for (const [k, c] of this.mid)
      if (!this.kept.has(k)) {
        const d = Math.hypot(c[0] - x, c[1] - y) - c[2]
        if (d < m) {
          m = d
          r = k
        }
      }
    if (r >= 0)
      void this.bits(r).catch(() => {
        /* later, when it is needed */
      })
  }
  private sign(b: Blk): string {
    return [0, 1, 2].map(k => (b.on[k] ? b.x[k]?.at : -1)).join()
  }
  /** Do the lists in use hold for an eye at this place? Farther than 3 m from every place they were made for: no. */
  covers(x: number, y: number, z: number): boolean {
    this.at = [x, y]
    if (!this.got.length) return false
    const H = this.head!
    for (const r of this.got) {
      const e = H.eyes['r' + r]
      for (let i = 0; i < e.length; i += 3) {
        const dx = Math.max(0, Math.abs(e[i] * 2 + 1 - x) - 1),
          dy = Math.max(0, Math.abs(e[i + 1] * 2 + 1 - y) - 1)
        if (dx * dx + dy * dy < 9 && z < e[i + 2] / 10 + 0.8) return true
      }
    }
    return false
  }
  private async bits(r: number): Promise<Uint8Array> {
    let u = this.kept.get(r)
    if (!u) {
      const c = this.head!.chunks['r' + r]
      {
        const z = this.data.subarray(this.base + c.at, this.base + c.at + c.bytes) as any
        /* not in the queue of the big files of the blocks: after a jump of the cab those are fetched at the same moment, and the picture would stay without its lists until they are through */ u =
          await late(stream(z), 4000, 'unzip').catch(() => gunzip(z))
      }
    }
    this.kept.delete(r)
    this.kept.set(r, u)
    while (this.kept.size > 12) this.kept.delete(this.kept.keys().next().value!)
    return u
  }
  /** The rows are unpacked beside the main thread; from then on every block is put together one by one. What was there before stays in use until all of them are done. */
  private async make(): Promise<void> {
    const me = ++this.run,
      want = this.want,
      B = await Promise.all(want.map(r => this.bits(r)))
    if (me !== this.run) return
    this.bitsNow = B
    this.now = want
    this.done = ''
    this.next.clear()
    this.todo = [...this.blocks]
  }
  private pool = new Uint32Array(1 << 17)
  private one(b: Blk, i: number, B: Uint8Array[]): (RoadPart | null)[] {
    const o: (RoadPart | null)[] = [null, null, null, null],
      R = b.ranges,
      src = this.store(),
      H = this.head!.blocks[i]
    if (H.clusters !== b.nc || !b.on[0] || !b.on[1]) return o
    this.head!.levels.forEach(([l], q) => {
      let bit = H.at[q],
        n = 0,
        P = this.pool
      const at = new Uint32Array(b.nc * 2)
      for (let c = 0; c < b.nc; c++) {
        at[c * 2] = n
        const j0 = c * 36 + l * 9
        for (let j = j0; j < j0 + 9; j += 3) {
          const a = R[j + 1],
            m = (a & 0x0fffffff) / 3,
            f = a >>> 28
          if (!m) continue
          if (!b.on[f]) {
            bit += m
            continue
          }
          if (n + m * 3 > P.length) {
            const w = new Uint32Array(P.length * 2 + m * 3)
            w.set(P)
            this.pool = P = w
          }
          let s = b.x[f]!.at + R[j]
          for (let t = 0; t < m; t++, bit++, s += 3) {
            /* one bit for two triangles */ const k = bit >> 4
            let v = 0
            for (const u of B) v |= u[k]
            if (!v) {
              const z = Math.min(m - t - 1, 15 - (bit & 15))
              t += z
              bit += z
              s += z * 3
              continue
            }
            if ((v >> ((bit >> 1) & 7)) & 1) {
              P[n] = src[s]
              P[n + 1] = src[s + 1]
              P[n + 2] = src[s + 2]
              n += 3
            }
          }
        }
        at[c * 2 + 1] = n - at[c * 2]
      }
      o[l] = l === 3 || b.on[2] ? { at, idx: P.slice(0, n) } : null
    })
    return o
  }
  store: () => Uint32Array = () => new Uint32Array(0)
}
