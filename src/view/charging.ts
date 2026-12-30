import * as T from 'three'
import { sent } from './sent.ts'
import type { ChargerDef, P2 } from '../sim/mapformat.ts'
import type { Charger } from '../sim/charger.ts'
import { CHARGING } from '../sim/charger.ts'
import { box, join, paint } from './shapes.ts'
/** Simple charging place: ground, bays, posts, a roof. The green bar on a post grows while its car charges. A real file for it replaces everything but the bars and the cars. */
export class ChargingView {
  readonly group = new T.Group()
  readonly def: ChargerDef
  private c: Charger
  private bars: T.InstancedMesh
  private M = new T.Matrix4()
  private hi: number
  /** cars that stay: x, y, heading, colour (-1 = gold cab) */ readonly parked: {
    x: number
    y: number
    h: number
    tint: number
  }[]
  /** real: ground, posts, roof, signs and the cars that stay come out of a file */ private real: boolean
  constructor(c: Charger, mat: T.Material, real = false) {
    this.real = real
    const d = (this.def = c.def),
      g: T.BufferGeometry[] = [],
      q = d.bays[0].heading,
      n: P2 = [Math.cos(q), Math.sin(q)]
    this.c = c
    const a: number[] = []
    for (let i = 0; i < d.drive.length; i++) {
      const p = d.drive[i],
        b = d.drive[Math.max(0, i - 1)],
        e = d.drive[Math.min(d.drive.length - 1, i + 1)],
        L = Math.hypot(e[0] - b[0], e[1] - b[1]) || 1,
        u = (-(e[1] - b[1]) / L) * 2.1,
        v = ((e[0] - b[0]) / L) * 2.1
      a.push(p[0] + u, p[1] + v, p[0] - u, p[1] - v)
    }
    const strip = new T.BufferGeometry(),
      pos: number[] = [],
      ix: number[] = []
    for (let i = 0; i < a.length; i += 2) pos.push(a[i], a[i + 1], 0.045)
    for (let i = 0; i + 3 < a.length / 2; i += 2) ix.push(i, i + 1, i + 2, i + 1, i + 3, i + 2)
    strip.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
    strip.setIndex(ix)
    strip.computeVertexNormals()
    {
      const m = strip.attributes.normal
      for (let i = 0; i < m.count; i++) m.setXYZ(i, 0, 0, 1)
    }
    const flat = paint(strip, 0x4b4743),
      both = paint(strip.clone().setIndex(ix.map((_, i) => ix[i - (i % 3) + (2 - (i % 3))])), 0x4b4743)
    g.push(flat, both)
    let x0 = 1e9,
      y0 = 1e9,
      x1 = -1e9,
      y1 = -1e9
    for (const b of d.bays) {
      x0 = Math.min(x0, b.at[0])
      y0 = Math.min(y0, b.at[1])
      x1 = Math.max(x1, b.at[0])
      y1 = Math.max(y1, b.at[1])
    }
    const far = 9,
      w = 1.6
    {
      const e = [x0 - w - Math.max(0, n[0]) * 1.4 - Math.max(0, -n[0]) * 1.4, x1 + w + 1.4 - n[0] * far * 0.5],
        f = [y0 - w - Math.max(0, n[1]) * far, y1 + w - Math.min(0, n[1]) * far]
      g.push(box((e[0] + e[1]) / 2, (f[0] + f[1]) / 2, 0.02, e[1] - e[0], f[1] - f[0], 0.045, 0x4b4743))
    }
    for (const b of d.bays)
      for (const s of [-1.5, 1.5])
        g.push(
          box(
            b.at[0] - n[1] * s,
            b.at[1] + n[0] * s,
            0.05,
            Math.abs(n[0]) * 5 + 0.1,
            Math.abs(n[1]) * 5 + 0.1,
            0.012,
            0xf4f0e6,
          ),
        )
    for (const p of d.posts)
      g.push(box(p[0], p[1], 0.95, 0.42, 0.62, 1.9, 0xf6f5f2), box(p[0], p[1], 1.86, 0.46, 0.66, 0.14, 0xc8241f))
    if (d.roof) {
      const [rx, ry, qx, qy, z0, z1] = d.roof
      g.push(box((rx + qx) / 2, (ry + qy) / 2, (z0 + z1) / 2, qx - rx, qy - ry, 0.22, 0xf1efea))
      for (const y of [ry + 1, (ry + qy) / 2, qy - 1]) g.push(box(rx + 0.5, y, z0 / 2, 0.24, 0.24, z0, 0xd8d6d0))
    }
    if (!real) this.group.add(new T.Mesh(join(g), mat))
    this.hi = 1.35
    this.bars = new T.InstancedMesh(
      new T.BoxGeometry(0.1, 0.16, 1).translate(0, 0, 0.5),
      new T.MeshBasicMaterial({ color: 0x3ee07a }),
      d.bays.length,
    )
    this.bars.frustumCulled = false
    this.group.add(this.bars)
    this.parked = d.bays.flatMap((b, i) =>
      b.car && (!real || b.car === 'cybercab')
        ? [
            {
              x: b.at[0],
              y: b.at[1],
              h: b.heading,
              tint: b.car === 'cybercab' ? -1 : b.car === 'white' ? 1 : b.car === 'blue' ? 2 : i % 2 ? 3 : 0,
            },
          ]
        : [],
    )
    this.group.updateMatrixWorld(true)
    this.group.matrixAutoUpdate = false
  }
  /** the green bar follows the charge softly */ private shown = 0
  update(t: number): void {
    const d = this.def
    for (let i = 0; i < d.bays.length; i++) {
      const b = d.bays[i],
        p = d.posts[i] ?? d.posts[0],
        u = b.car
          ? (t / 540 + i * 0.37) % 1
          : this.c.bay === i && this.c.state === CHARGING
            ? (this.shown += (this.c.charge - this.shown) * (Math.abs(this.c.charge - this.shown) > 0.2 ? 1 : 0.12))
            : 0
      this.M.makeScale(1, 1, u > 0 ? Math.max(0.03, u * this.hi) : 0.0001)
      this.M.setPosition(
        p[0] - Math.cos(b.heading) * (this.real ? 0.37 : 0.22),
        p[1] - Math.sin(b.heading) * (this.real ? 0.37 : 0.22) + (this.real ? 0.2 : 0),
        this.real ? 0.5 : 0.35,
      )
      this.bars.setMatrixAt(i, this.M)
    }
    sent(this.bars.instanceMatrix, d.bays.length * 16)
  }
}
