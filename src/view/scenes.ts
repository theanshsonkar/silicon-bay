import * as T from 'three'
import type { Kind, Stories } from '../show/stories.ts'
import type { Folk } from './folk.ts'
import type { Labels } from './labels.ts'
import { box, join, paint } from './shapes.ts'
/** Draws the small scenes: everybody and everything of one kind in one drawing. White parts take the colour of the actor. */
const W = 0xffffff,
  DARK = 0x23262b,
  cyl = (r0: number, r1: number, h: number, n: number, x: number, y: number, z: number, c: number): T.BufferGeometry =>
    paint(new T.CylinderGeometry(r1, r0, h, n).rotateX(Math.PI / 2).translate(x, y, z), c),
  ball = (r: number, x: number, y: number, z: number, c: number): T.BufferGeometry =>
    paint(new T.SphereGeometry(r, 10, 7).translate(x, y, z), c)
const wheel = (r: number, x: number, y: number): T.BufferGeometry =>
  paint(new T.CylinderGeometry(r, r, 0.16, 12).translate(x, y, r), DARK)
const wire = (p: [number, number][], r: number): T.BufferGeometry =>
  paint(
    new T.TubeGeometry(
      new T.CatmullRomCurve3(
        p.map(([y, z]) => new T.Vector3(0, y, z)),
        false,
        'catmullrom',
        0.35,
      ),
      46,
      r,
      7,
    ),
    W,
  )
const eye = (y: number, z: number): T.BufferGeometry[] => [
  ball(0.17, 0.1, y, z, 0xffffff),
  ball(0.08, 0.235, y, z, 0x17191c),
]
const SHAPES: Record<Exclude<Kind, 'person'>, () => T.BufferGeometry> = {
  visor: () =>
    join([
      box(0.14, 0, 1.69, 0.16, 0.34, 0.17, 0x1b1d21),
      box(-0.02, 0, 1.69, 0.36, 0.37, 0.05, 0x3a3e45),
      box(0.225, 0, 1.69, 0.012, 0.26, 0.1, 0x6fb6e8),
    ]),
  post: () =>
    join([
      cyl(0.13, 0.13, 0.95, 10, 0, 0, 0.475, W),
      ball(0.13, 0, 0, 0.95, W),
      cyl(0.137, 0.137, 0.12, 10, 0, 0, 0.72, 0xf4f0e6),
    ]),
  roll: () =>
    join([
      paint(new T.CylinderGeometry(0.42, 0.42, 1.2, 18).translate(0, 0, 0.42), W),
      paint(new T.CylinderGeometry(0.1, 0.1, 1.5, 10).translate(0, 0, 0.42), 0xb57f43),
    ]),
  truck: () =>
    join([
      box(-0.32, 0, 0.48, 1.3, 0.84, 0.1, 0x3a3e45),
      box(-0.32, 0.4, 0.62, 1.3, 0.05, 0.2, W),
      box(-0.32, -0.4, 0.62, 1.3, 0.05, 0.2, W),
      box(-0.96, 0, 0.62, 0.05, 0.84, 0.2, W),
      box(0.62, 0, 0.7, 0.56, 0.84, 0.74, W),
      box(0.915, 0, 0.84, 0.02, 0.66, 0.3, 0x9cc8dc),
      box(0.6, 0.43, 0.84, 0.34, 0.02, 0.28, 0x9cc8dc),
      box(0.6, -0.43, 0.84, 0.34, 0.02, 0.28, 0x9cc8dc),
      wheel(0.2, 0.58, 0.38),
      wheel(0.2, 0.58, -0.38),
      wheel(0.2, -0.6, 0.38),
      wheel(0.2, -0.6, -0.38),
    ]),
  box: () => join([box(0, 0, 0.5, 1, 1, 1, W)]),
  clip: () =>
    join([
      wire(
        [
          [0.34, 0.5],
          [0.34, 1.5],
          [0.2, 1.86],
          [0, 1.96],
          [-0.24, 1.84],
          [-0.36, 1.5],
          [-0.36, 0.5],
          [-0.22, 0.16],
          [0.02, 0.06],
          [0.42, 0.2],
          [0.52, 0.6],
          [0.52, 1.9],
          [0.36, 2.3],
          [0.06, 2.44],
          [-0.3, 2.3],
          [-0.54, 1.9],
          [-0.54, 0.9],
        ],
        0.065,
      ),
      ...eye(-0.16, 1.62),
      ...eye(0.2, 1.62),
      box(0.13, -0.16, 1.88, 0.05, 0.3, 0.06, 0x3a3e45),
      box(0.13, 0.2, 1.92, 0.05, 0.3, 0.06, 0x3a3e45),
    ]),
  drone: () =>
    join([
      box(0, 0, 0, 0.7, 0.5, 0.22, W),
      ...[-1, 1].flatMap(a =>
        [-1, 1].flatMap(b => [
          box(a * 0.5, b * 0.45, 0.05, 0.7, 0.07, 0.07, 0x6b7078),
          cyl(0.42, 0.42, 0.03, 16, a * 0.8, b * 0.5, 0.16, 0xc9d2d8),
          cyl(0.05, 0.05, 0.2, 6, a * 0.8, b * 0.5, 0.08, DARK),
        ]),
      ),
      box(0.36, 0, 0.02, 0.03, 0.2, 0.1, 0x6fd0ff),
      box(0.2, 0.2, -0.08, 0.05, 0.05, 0.06, DARK),
      box(-0.2, -0.2, -0.08, 0.05, 0.05, 0.06, DARK),
    ]),
  sock: () =>
    join([
      box(0, 0, 0.28, 0.16, 0.12, 0.34, W),
      box(0.08, 0, 0.07, 0.3, 0.12, 0.14, W),
      box(0, 0, 0.42, 0.17, 0.13, 0.06, 0xffffff),
    ]),
  tent: () =>
    join([
      paint(
        (() => {
          const s = new T.Shape([new T.Vector2(-1, 0), new T.Vector2(1, 0), new T.Vector2(0, 1.35)]),
            g = new T.ExtrudeGeometry(s, { depth: 2, bevelEnabled: false })
          g.rotateX(Math.PI / 2)
            .rotateZ(Math.PI / 2)
            .translate(-1, 0, 0)
          return g
        })(),
        W,
      ),
      paint(
        (() => {
          const s = new T.Shape([new T.Vector2(-0.42, 0), new T.Vector2(0.42, 0), new T.Vector2(0, 1)]),
            g = new T.ExtrudeGeometry(s, { depth: 0.04, bevelEnabled: false })
          g.rotateX(Math.PI / 2)
            .rotateZ(Math.PI / 2)
            .translate(0.985, 0, 0)
          return g
        })(),
        0x2b2f36,
      ),
    ]),
  umbrella: () =>
    join([
      paint(
        new T.SphereGeometry(1, 12, 5, 0, Math.PI * 2, 0, Math.PI * 0.42)
          .rotateX(Math.PI / 2)
          .scale(1, 1, 0.8)
          .translate(0, 0, 1.52),
        W,
      ),
      paint(
        new T.SphereGeometry(0.97, 12, 4, 0, Math.PI * 2, 0, Math.PI * 0.42)
          .scale(-1, 1, 1)
          .rotateX(Math.PI / 2)
          .scale(1, 1, 0.8)
          .translate(0, 0, 1.52),
        0x8e2a26,
      ),
      cyl(0.025, 0.025, 1.5, 6, 0, 0, 1.6, DARK),
      ball(0.05, 0, 0, 2.36, DARK),
    ]),
  bucket: () => join([cyl(0.13, 0.18, 0.32, 12, 0, 0, 0.16, W), cyl(0.16, 0.16, 0.02, 12, 0, 0, 0.315, 0x4aa3df)]),
  robot: () =>
    join([
      box(0, 0, 0.3, 0.9, 0.7, 0.2, 0x3a3e45),
      wheel(0.16, 0.3, 0.32),
      wheel(0.16, 0.3, -0.32),
      wheel(0.16, -0.3, 0.32),
      wheel(0.16, -0.3, -0.32),
      cyl(0.24, 0.2, 0.3, 12, 0, 0, 0.55, W),
      paint(
        new T.CylinderGeometry(0.09, 0.12, 1, 9)
          .rotateX(Math.PI / 2)
          .rotateY(-0.25)
          .translate(-0.12, 0, 1.15),
        W,
      ),
      ball(0.16, -0.24, 0, 1.66, 0x3a3e45),
      paint(
        new T.CylinderGeometry(0.07, 0.09, 0.9, 9)
          .rotateZ(Math.PI / 2)
          .rotateY(0.15)
          .translate(0.2, 0, 1.64),
        W,
      ),
      box(0.68, 0.13, 1.55, 0.3, 0.05, 0.14, 0x3a3e45),
      box(0.68, -0.13, 1.55, 0.3, 0.05, 0.14, 0x3a3e45),
    ]),
  dog: () =>
    join([
      paint(new T.SphereGeometry(1, 10, 7).scale(0.3, 0.2, 0.3).translate(0, 0, 0.34), W),
      ball(0.17, 0.24, 0, 0.74, W),
      box(0.4, 0, 0.7, 0.16, 0.13, 0.11, W),
      ball(0.04, 0.485, 0, 0.735, DARK),
      box(0.2, 0.17, 0.76, 0.09, 0.04, 0.2, 0x5f4027),
      box(0.2, -0.17, 0.76, 0.09, 0.04, 0.2, 0x5f4027),
      box(0.2, 0.1, 0.15, 0.09, 0.08, 0.3, W),
      box(0.2, -0.1, 0.15, 0.09, 0.08, 0.3, W),
      box(-0.02, 0.16, 0.08, 0.28, 0.1, 0.14, W),
      box(-0.02, -0.16, 0.08, 0.28, 0.1, 0.14, W),
      box(-0.32, 0, 0.3, 0.06, 0.06, 0.26, W),
      ball(0.025, 0.37, 0.08, 0.8, DARK),
      ball(0.025, 0.37, -0.08, 0.8, DARK),
      cyl(0.15, 0.15, 0.05, 10, 0.17, 0, 0.58, 0xc8402f),
    ]),
}
export class Scenes {
  private s: Stories
  private mesh = new Map<Kind, T.InstancedMesh>()
  private n = new Map<Kind, number>()
  private M = new T.Matrix4()
  private Q = new T.Quaternion()
  private E = new T.Euler(0, 0, 0, 'ZYX')
  private P = new T.Vector3()
  private S = new T.Vector3()
  private C = new T.Color()
  private was: Float64Array
  constructor(scene: T.Object3D, s: Stories, mat: T.Material) {
    this.s = s
    const many = new Map<Kind, number>()
    let n = 0
    for (const q of s.list)
      for (const a of q.actors) {
        many.set(a.kind, (many.get(a.kind) ?? 0) + 1)
        n++
      }
    this.was = new Float64Array(n * 3)
    for (const [k, c] of many)
      if (k !== 'person') {
        const m = new T.InstancedMesh(SHAPES[k](), mat, c)
        m.name = `scene ${k}`
        m.frustumCulled = false
        m.instanceMatrix.setUsage(T.DynamicDrawUsage)
        m.setColorAt(0, this.C.set(W))
        m.instanceColor!.setUsage(T.DynamicDrawUsage)
        m.count = 0
        scene.add(m)
        this.mesh.set(k, m)
      }
  }
  get people(): number {
    let n = 0
    for (const q of this.s.list) for (const a of q.actors) if (a.kind === 'person') n++
    return n
  }
  /** sees: is this place in the picture and near enough? points: height of one metre there in picture points */
  update(
    t: number,
    on: boolean,
    sees: (x: number, y: number, r: number) => number,
    folk: Folk,
    L: Labels,
    first: number,
    push: (q: T.InstancedMesh, n: number) => void,
  ): void {
    for (const k of this.mesh.keys()) this.n.set(k, 0)
    let j = 0
    const O = this.was
    for (const q of this.s.list) {
      const size = on ? sees(q.x, q.y, q.long / 2 + 3) : 0
      if (size <= 0) {
        j += q.actors.length
        continue
      }
      q.at(t)
      for (const a of q.actors) {
        const i = j++ * 3
        if (a.sx < 0.02 || a.sz < 0.002) continue
        const x = q.wx(a.u, a.v),
          y = q.wy(a.u, a.v),
          h = q.way(a.h)
        if (a.kind === 'person') {
          const d = Math.hypot(x - O[i], y - O[i + 1])
          if (d < 1) O[i + 2] += d * 2.4
          O[i] = x
          O[i + 1] = y
          folk.add(
            x,
            y,
            a.z,
            h,
            a.pitch,
            1.12 * a.sx,
            d > 0.001 && d < 1 ? 0.55 * Math.sin(O[i + 2]) : 0,
            (j * 7) % 48,
            a.tint,
            size * 1.9,
          )
          continue
        }
        const m = this.mesh.get(a.kind)!,
          n = this.n.get(a.kind)!,
          s = a.kind === 'visor' ? 1.12 : 1
        this.M.compose(
          this.P.set(x, y, a.z),
          this.Q.setFromEuler(this.E.set(0, a.pitch, h)),
          this.S.set(a.sx * s, a.sy * s, a.sz * s),
        )
        m.setMatrixAt(n, this.M)
        m.setColorAt(n, this.C.set(a.tint))
        this.n.set(a.kind, n + 1)
      }
      for (const g of q.signs)
        if (g.alpha > 0.01) L.add(first + g.label, q.wx(g.u, g.v), q.wy(g.u, g.v), g.z, g.size, g.alpha)
    }
    for (const [k, m] of this.mesh) push(m, this.n.get(k)!)
  }
}
