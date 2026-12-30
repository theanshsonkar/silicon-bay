/** The baked city as triangles, for questions like "what stands between the camera and the name?". Reads city/blocks at the coarsest level (error under 19 cm). Moving things (cars, walkers, live_ parts) are not in it. */
import { readFileSync, readdirSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { MeshoptDecoder as M } from 'three/examples/jsm/libs/meshopt_decoder.module.js'
interface Chunk {
  at: number
  bytes: number
  code: string
  count: number
  stride: number
}
interface Blob0 {
  head: any
  get(k: string): Uint8Array
}
export const open = (u: URL): Blob0 => {
  const d = readFileSync(u),
    n = d.readUInt32LE(0),
    head = JSON.parse(d.toString('utf8', 4, 4 + n))
  return {
    head,
    get: k => {
      const c = head.chunks[k] as Chunk
      let r: Uint8Array = d.subarray(4 + n + c.at, 4 + n + c.at + c.bytes)
      if (c.code.endsWith('gz')) r = gunzipSync(r)
      if (c.code.startsWith('va') || c.code.startsWith('ix')) {
        const o = new Uint8Array(c.count * c.stride)
        ;(M as any).decodeGltfBuffer(o, c.count, c.stride, r, c.code.startsWith('va') ? 'ATTRIBUTES' : 'TRIANGLES')
        return o
      }
      return r.slice()
    },
  }
}
export interface Hit {
  t: number
  what: string
  x: number
  y: number
  z: number
}
const CELL = 2,
  SIDE = 4096,
  HALF = 2048
export class Baked {
  private p: Float32Array = new Float32Array(9 << 18)
  n = 0
  private who: Int32Array = new Int32Array(1 << 18)
  private cells = new Map<number, number[]>()
  readonly names: string[] = []
  private id = new Map<string, number>()
  private mark: Int32Array = new Int32Array(0)
  private turn = 0
  private name(s: string): number {
    let i = this.id.get(s)
    if (i === undefined) {
      i = this.names.length
      this.names.push(s)
      this.id.set(s, i)
    }
    return i
  }
  private add(q: ArrayLike<number>, a: number, b: number, c: number, who: number): void {
    if (this.n * 9 + 9 > this.p.length) {
      const p = new Float32Array(this.p.length * 2)
      p.set(this.p)
      this.p = p
      const w = new Int32Array(this.who.length * 2)
      w.set(this.who)
      this.who = w
    }
    const o = this.n * 9,
      P = this.p
    for (let k = 0; k < 3; k++) {
      P[o + k] = q[a * 3 + k]
      P[o + 3 + k] = q[b * 3 + k]
      P[o + 6 + k] = q[c * 3 + k]
    }
    this.who[this.n] = who
    const x0 = Math.floor(Math.min(P[o], P[o + 3], P[o + 6]) / CELL),
      x1 = Math.floor(Math.max(P[o], P[o + 3], P[o + 6]) / CELL),
      y0 = Math.floor(Math.min(P[o + 1], P[o + 4], P[o + 7]) / CELL),
      y1 = Math.floor(Math.max(P[o + 1], P[o + 4], P[o + 7]) / CELL)
    if (Math.max(P[o + 2], P[o + 5], P[o + 8]) < 0.12) return // level ground is in nobody's way
    for (let x = x0; x <= x1; x++)
      for (let y = y0; y <= y1; y++) {
        const k = (x + HALF) * SIDE + y + HALF,
          l = this.cells.get(k)
        if (l) l.push(this.n)
        else this.cells.set(k, [this.n])
      }
    this.n++
  }
  static async read(
    dir: URL,
    /** only what lies in here: [x0, y0, x1, y1] */ keep: (x: number, y: number, r: number) => boolean = () => true,
  ): Promise<Baked> {
    await M.ready
    const B = new Baked(),
      T = open(new URL('things.bin', dir)),
      tv = T.get('points'),
      ti = new Uint32Array(T.get('index').buffer),
      tdv = new DataView(tv.buffer),
      protos = new Map<string, { range: number[][]; r: number }>(T.head.protos.map((p: any) => [p.name, p])),
      at3 = (dv: DataView, i: number, o: number[], s: number[], out: number[] | Float64Array, to: number): void => {
        for (let k = 0; k < 3; k++) out[to + k] = o[k] + dv.getUint16(i * 16 + k * 2, true) * s[k]
      }
    for (const f of readdirSync(dir).filter(f => f.endsWith('.far') && f !== 'wide.far')) {
      const F = open(new URL(f, dir)),
        S = open(new URL(f.replace('.far', '.side'), dir)),
        h = F.head,
        pts = [F.get('points'), S.get('points')],
        idx = [F.get('index'), S.get('index')].map(q => new Uint32Array(q.buffer, q.byteOffset, q.byteLength / 4)),
        n0 = pts[0].length / 16,
        all = new Float64Array((n0 + pts[1].length / 16) * 3),
        grp = new Uint16Array(all.length / 3)
      pts.forEach((q, j) => {
        const dv = new DataView(q.buffer, q.byteOffset, q.byteLength)
        for (let i = 0; i < q.length / 16; i++) {
          const g = i + (j ? n0 : 0)
          at3(dv, i, h.origin, h.step, all, g * 3)
          grp[g] = dv.getUint16(i * 16 + 6, true)
        }
      })
      const G = new Float32Array(F.get('groups').buffer),
        owner: number[] = []
      for (let g = 0; g < G.length / 5; g++) owner.push(B.name(h.owners[G[g * 5]]))
      const C = new Float32Array(F.get('clusters').buffer),
        R = new Uint32Array(F.get('ranges').buffer)
      for (let c = 0; c < h.clusters; c++) {
        if (!keep(C[c * 8], C[c * 8 + 1], C[c * 8 + 3])) continue
        for (let part = 0; part < 3; part++) {
          const o = c * 36 + 27 + part * 3,
            first = R[o],
            n = R[o + 1] & 0xfffffff,
            file = R[o + 1] >>> 28
          if (!n) continue
          const I = idx[file]
          if (!I) throw Error(`${f}: coarsest level in file ${file}`)
          for (let i = first; i < first + n; i += 3) B.add(all, I[i], I[i + 1], I[i + 2], owner[grp[I[i]]] ?? B.name(f))
        }
      }
      const P = new Float32Array(F.get('places').buffer),
        q = new Float64Array(9)
      for (let i = 0; i < h.places; i++) {
        const o = i * 12,
          name = h.protos[P[o + 11]] as string,
          p = protos.get(name)!
        if (!keep(P[o], P[o + 1], p.r * P[o + 3] + 3)) continue
        const who = B.name(name),
          [a, n] = p.range[3],
          s = P[o + 3],
          cs = P[o + 4],
          sn = P[o + 5]
        for (let k = a; k < a + n; k += 3) {
          for (let e = 0; e < 3; e++) {
            at3(tdv, ti[k + e], T.head.origin, [T.head.step, T.head.step, T.head.step], q, e * 3)
            const x = q[e * 3] * s,
              y = q[e * 3 + 1] * s
            q[e * 3] = P[o] + x * cs - y * sn
            q[e * 3 + 1] = P[o + 1] + x * sn + y * cs
            q[e * 3 + 2] = P[o + 2] + q[e * 3 + 2] * s
          }
          B.add(q, 0, 1, 2, who)
        }
      }
    }
    B.mark = new Int32Array(B.n)
    return B
  }
  /** nearest thing on the way from e in direction d (length 1), or null */
  ray(ex: number, ey: number, ez: number, dx: number, dy: number, dz: number, far: number, from = 0): Hit | null {
    this.turn++
    let cx = Math.floor(ex / CELL),
      cy = Math.floor(ey / CELL),
      t = 0,
      best = far,
      hit = -1
    const sx = dx > 0 ? 1 : -1,
      sy = dy > 0 ? 1 : -1,
      kx = dx ? CELL / Math.abs(dx) : Infinity,
      ky = dy ? CELL / Math.abs(dy) : Infinity
    let tx = dx ? ((cx + (dx > 0 ? 1 : 0)) * CELL - ex) / dx : Infinity,
      ty = dy ? ((cy + (dy > 0 ? 1 : 0)) * CELL - ey) / dy : Infinity
    const P = this.p
    while (t < best) {
      const l = this.cells.get((cx + HALF) * SIDE + cy + HALF)
      if (l)
        for (const n of l) {
          if (this.mark[n] === this.turn) continue
          this.mark[n] = this.turn
          const o = n * 9,
            ax = P[o],
            ay = P[o + 1],
            az = P[o + 2],
            ux = P[o + 3] - ax,
            uy = P[o + 4] - ay,
            uz = P[o + 5] - az,
            vx = P[o + 6] - ax,
            vy = P[o + 7] - ay,
            vz = P[o + 8] - az,
            px = dy * vz - dz * vy,
            py = dz * vx - dx * vz,
            pz = dx * vy - dy * vx,
            D = ux * px + uy * py + uz * pz
          if (Math.abs(D) < 1e-12) continue
          const wx = ex - ax,
            wy = ey - ay,
            wz = ez - az,
            u = (wx * px + wy * py + wz * pz) / D
          if (u < 0 || u > 1) continue
          const qx = wy * uz - wz * uy,
            qy = wz * ux - wx * uz,
            qz = wx * uy - wy * ux,
            v = (dx * qx + dy * qy + dz * qz) / D
          if (v < 0 || u + v > 1) continue
          const s = (vx * qx + vy * qy + vz * qz) / D
          if (s > from && s < best) {
            best = s
            hit = n
          }
        }
      if (tx < ty) {
        t = tx
        tx += kx
        cx += sx
      } else {
        t = ty
        ty += ky
        cy += sy
      }
    }
    return hit < 0
      ? null
      : { t: best, what: this.names[this.who[hit]], x: ex + dx * best, y: ey + dy * best, z: ez + dz * best }
  }
}
/** axes of a camera at e that looks at l: forward, right, up */
export function axes(e: ArrayLike<number>, l: ArrayLike<number>): number[][] {
  let f = [l[0] - e[0], l[1] - e[1], l[2] - e[2]]
  const n = Math.hypot(...f)
  f = f.map(v => v / n)
  const h = Math.hypot(f[0], f[1]),
    r = [f[1] / h, -f[0] / h, 0],
    u = [r[1] * f[2], -r[0] * f[2], r[0] * f[1] - r[1] * f[0]]
  return [f, r, u]
}
