import * as T from 'three'
import type { Growth } from '../show/growth.ts'
import { inset, type Park } from '../show/park.ts'
import { house } from './house.ts'
import { box, join, paint, prism } from './shapes.ts'
import type { Folk } from './folk.ts'
/** SILICON BAY: 20 m high while the city grows. As the camera comes down they sink into the ground; what stays is a park: beds in the shape of the letters, readable from above, open to look across from the road. */
const FLOWER = [0xe0301e, 0xe0301e, 0xf0543c, 0xc41f2a, 0xff7a5c, 0xffd9cf],
  TOPS = [0x2f6db3, 0xd98f2b, 0x2f8f83, 0xf3efe6, 0x7a4fa3, 0xcf4d6b]
export class Letters {
  private there: boolean
  private tall: T.Mesh | null = null
  readonly beds: T.Mesh
  private tufts: { m: T.InstancedMesh; x: number; y: number }[] = []
  private park: Park
  private grow: Growth
  private scene: T.Object3D
  private grown: T.Material
  readonly top: number
  readonly low: number
  private x = 0
  private y = 0
  constructor(
    scene: T.Object3D,
    park: Park,
    grow: Growth,
    grown: T.Material,
    plain: T.Material,
    /** beds, flowers, benches and who sits there are in the baked city */ there = false,
  ) {
    this.there = there
    this.scene = scene
    this.park = park
    this.grow = grow
    this.grown = grown
    const L = park.letters
    this.top = L[0]?.height ?? 0
    this.low = L[0]?.low ?? 1.5
    const g: T.BufferGeometry[] = [],
      h = this.low
    if (there) {
      this.beds = new T.Mesh(new T.BufferGeometry(), plain)
      return
    }
    for (const b of L) {
      const lip = prism(b.outline, 0.14, 0, b.holes)
      lip.translate(0, 0, h - 0.14)
      g.push(paint(prism(b.outline, h - 0.14, 0, b.holes), 0xd42c1b), paint(lip, 0xf3eadb))
      const f = prism(
        inset(b.outline, 0.42),
        0.2,
        0,
        b.holes?.map(q => inset(q, -0.42)),
      )
      f.translate(0, 0, h - 0.02)
      g.push(paint(f, 0xdc2f1d))
    }
    for (const q of park.benches) {
      const b = join([
        box(0, 0, 0.46, 0.5, 2.1, 0.07, 0xb98a55),
        box(-0.24, 0, 0.78, 0.06, 2.1, 0.34, 0xb98a55),
        box(0, 0.85, 0.22, 0.42, 0.08, 0.44, 0x3a3e45),
        box(0, -0.85, 0.22, 0.42, 0.08, 0.44, 0x3a3e45),
      ])
      b.rotateZ(q.h).translate(q.x, q.y, 0)
      g.push(b)
    }
    this.beds = new T.Mesh(g.length ? join(g) : new T.BufferGeometry(), plain)
    this.beds.name = 'letter park'
    this.beds.matrixAutoUpdate = false
    if (g.length) this.beds.geometry.computeBoundingSphere()
    scene.add(this.beds)
    const tuft = new T.ConeGeometry(0.42, 0.5, 4, 1, true).rotateX(Math.PI / 2).translate(0, 0, 0.25),
      M = new T.Matrix4(),
      C = new T.Color(),
      mat = new T.MeshLambertMaterial()
    park.flowers.forEach((f, i) => {
      const n = f.length / 4
      if (!n) return
      const m = new T.InstancedMesh(tuft, mat, n)
      for (let k = 0; k < n; k++) {
        const s = f[k * 4 + 2]
        M.makeRotationZ(k * 1.7)
          .scale(new T.Vector3(s, s, s))
          .setPosition(f[k * 4], f[k * 4 + 1], h + 0.16)
        m.setMatrixAt(k, M)
        m.setColorAt(k, C.set(FLOWER[f[k * 4 + 3]]))
      }
      m.computeBoundingSphere()
      const c = m.boundingSphere!.center
      this.x += c.x / L.length
      this.y += c.y / L.length
      m.name = `flowers ${i}`
      this.tufts.push({ m, x: c.x, y: c.y })
      scene.add(m)
    })
  }
  /** g: seconds of the opening, large = long over */
  update(
    g: number,
    low: boolean,
    ex: number,
    ey: number,
    tall: number,
    folk: Folk,
    points: (x: number, y: number) => number,
  ): void {
    const up = this.grow.letters(g),
      big = up > 0.002
    if (big && !this.tall && this.park.letters.length) {
      const S = new Map(this.grow.sites.map(s => [s.building, s]))
      this.tall = new T.Mesh(join(this.park.letters.flatMap((b, i) => house(b, i, S.get(b.id)!))), this.grown)
      this.tall.name = 'letters'
      this.tall.frustumCulled = false
      this.scene.add(this.tall)
    } else if (!big && this.tall) {
      this.scene.remove(this.tall)
      this.tall.geometry.dispose()
      this.tall = null
    }
    if (this.tall) this.tall.position.z = (this.low - this.top) * (1 - up)
    this.beds.visible = !big
    for (const t of this.tufts) t.m.visible = !big && (low ? (t.x - ex) ** 2 + (t.y - ey) ** 2 < 75 * 75 : tall < 75)
    if (big || (low ? (this.x - ex) ** 2 + (this.y - ey) ** 2 > 130 * 130 : tall > 150)) return
    if (this.there) return
    let k = 0
    for (const b of this.park.benches) {
      const c = Math.cos(b.h),
        s = Math.sin(b.h),
        p = points(b.x, b.y)
      for (const o of b.sits) {
        k++
        folk.sits(b.x + c * 0.02 - s * o, b.y + s * 0.02 + c * o, b.h, (k * 11) % 48, TOPS[(k * 5) % 6], p)
      }
    }
  }
}
