import * as T from 'three'
import type { TreeDef } from '../sim/mapformat.ts'
import { clamp } from '../sim/geom.ts'
import { KIT } from './look.ts'
import { join, paint } from './shapes.ts'
/** All trees of the city in four drawings: round ones and firs, each near and far. They lie in tiles; which tile is in the picture and how big decides, and only when that changes the lists are filled anew. */
const SIDE = 60,
  MOST = 40_000
interface Tile {
  x: number
  y: number
  r: number
  /** first and number, per kind */ from: [number, number]
  n: [number, number]
  near: boolean
  on: boolean
  grow: number
}
const blob = (r: number, k: number, x: number, y: number, z: number, sq = 0.92): T.BufferGeometry => {
  const g = new T.IcosahedronGeometry(r, k),
    p = g.attributes.position
  for (let i = 0; i < p.count; i++) {
    const a = p.getX(i),
      b = p.getY(i),
      c = p.getZ(i),
      d = 1 + 0.1 * Math.sin(a * 2.3 + x * 3) * Math.cos(b * 2.9 + y) + 0.06 * Math.sin(c * 4.1)
    p.setXYZ(i, a * d + x, b * d + y, c * d * sq + z)
  }
  g.computeVertexNormals()
  return paint(g, 0xffffff)
}
const stem = (r: number, h: number, n: number): T.BufferGeometry =>
  paint(new T.CylinderGeometry(r * 0.75, r, h, n, 1, true).rotateX(Math.PI / 2).translate(0, 0, h / 2), KIT.trunk)
const cone = (r: number, h: number, z: number, n: number): T.BufferGeometry => {
  const g = new T.ConeGeometry(r, h, n, 1, true)
    .rotateX(Math.PI / 2)
    .translate(0, 0, z + h / 2)
    .toNonIndexed()
  g.computeVertexNormals()
  return paint(g, 0xffffff)
}
const SHAPES = [
  [
    () =>
      join([
        stem(0.24, 2.6, 5),
        blob(1.75, 1, 0, 0, 4),
        blob(1.25, 1, 1.15, 0.5, 3.3),
        blob(1.25, 0, -0.5, 1.1, 3.5),
        blob(1.3, 0, -0.6, -1.05, 3.25),
      ]),
    () => join([stem(0.24, 2.6, 3), blob(2.25, 0, 0.1, 0, 3.7)]),
  ],
  [
    () =>
      join([
        stem(0.28, 1.4, 5),
        ...[0, 1, 2, 3, 4].map(i => cone(2.3 * (1 - i / 5.6), 2.7 - 0.18 * i, 1 + i * 1.38, 9)),
      ]),
    () => join([stem(0.28, 1.4, 3), cone(2.35, 4.2, 1, 5), cone(1.5, 5.4, 3.7, 5)]),
  ],
]
export class Forest {
  readonly meshes: T.InstancedMesh[][]
  readonly tiles: Tile[] = []
  private at: Float32Array[]
  private tint: Float32Array[]
  private key: Int8Array
  /** from this height in picture points on a tree has all its leaves; goes up when many are near */ private limit = 36
  private high = new Float32Array(0)
  constructor(scene: T.Object3D, trees: TreeDef[], mat: T.Material) {
    const tile = new Map<string, TreeDef[]>(),
      kind = (t: TreeDef): number => (t.kind === 'cone' || t.kind === 'slim' || t.kind === 'fir' ? 1 : 0),
      c = [0, 0]
    for (const t of trees) {
      c[kind(t)]++
      const k = `${Math.floor(t.at[0] / SIDE)},${Math.floor(t.at[1] / SIDE)}`,
        l = tile.get(k)
      if (l) l.push(t)
      else tile.set(k, [t])
    }
    this.at = c.map(n => new Float32Array(n * 16))
    this.tint = c.map(n => new Float32Array(n * 3))
    const o: [number, number] = [0, 0],
      M = new T.Matrix4(),
      Q = new T.Quaternion(),
      E = new T.Euler(),
      P = new T.Vector3(),
      S = new T.Vector3(),
      C = new T.Color(),
      H = { h: 0, s: 0, l: 0 }
    for (const l of tile.values()) {
      let x = 0,
        y = 0,
        r = 0
      for (const t of l) {
        x += t.at[0] / l.length
        y += t.at[1] / l.length
      }
      for (const t of l) r = Math.max(r, Math.hypot(t.at[0] - x, t.at[1] - y))
      const T0: Tile = { x, y, r: r + 6, from: [o[0], o[1]], n: [0, 0], near: false, on: false, grow: -1 }
      for (const t of l) {
        const k = kind(t),
          i = o[k]++,
          u = Math.abs(Math.sin(t.at[0] * 12.99 + t.at[1] * 78.2) * 43758.5) % 1,
          v = (u * 7.31) % 1,
          s = t.scale * (k ? 0.84 : 0.95) * (0.9 + 0.2 * v)
        T0.n[k]++
        M.compose(P.set(t.at[0], t.at[1], 0), Q.setFromEuler(E.set(0, 0, u * 6.28)), S.set(s, s, s * (0.94 + 0.16 * v)))
        M.toArray(this.at[k], i * 16)
        C.set(k ? KIT.fir : t.kind === 'sage' ? KIT.sage : t.kind !== 'street' && u < 0.5 ? KIT.leaf2 : KIT.leaf)
        C.getHSL(H)
        C.setHSL(H.h + (v - 0.5) * 0.025, H.s, H.l * (0.88 + 0.26 * v))
        C.toArray(this.tint[k], i * 3)
      }
      this.tiles.push(T0)
    }
    this.high = new Float32Array(this.tiles.length)
    this.key = new Int8Array(this.tiles.length).fill(-1)
    this.meshes = SHAPES.map((two, k) =>
      two.map((f, near) => {
        const m = new T.InstancedMesh(f(), mat, Math.max(1, c[k]))
        m.name = `trees ${k ? 'firs' : 'round'} ${near ? 'far' : 'near'}`
        m.frustumCulled = false
        m.instanceMatrix.setUsage(T.DynamicDrawUsage)
        m.instanceColor = new T.InstancedBufferAttribute(new Float32Array(Math.max(1, c[k]) * 3), 3)
        m.instanceColor.setUsage(T.DynamicDrawUsage)
        m.count = 0
        m.visible = false
        scene.add(m)
        return m
      }),
    )
  }
  /** Fills in everything, for the shadow picture. */
  all(): T.Mesh[] {
    this.meshes.forEach((two, k) => {
      const m = two[1]
      m.instanceMatrix.array.set(this.at[k])
      m.count = this.at[k].length / 16
      m.instanceMatrix.clearUpdateRanges()
      m.instanceMatrix.needsUpdate = true
    })
    this.key.fill(-1)
    return this.meshes.map(q => q[1])
  }
  /** when a tile has grown, seconds of the opening */
  private start(t: Tile): number {
    return 1.2 + ((((t.x * 0.013 + t.y * 0.021) % 1) + 1) % 1) * 3
  }
  /** g: seconds of the opening; size: height of a tree in picture points at this place, 0 = not in the picture; most: how many near ones at most */
  update(g: number, done: boolean, size: (x: number, y: number, r: number) => number): void {
    let change = false
    const T0 = this.tiles,
      H = this.high
    let sum = 0
    for (let i = 0; i < T0.length; i++) {
      const t = T0[i]
      H[i] = size(t.x, t.y, t.r)
      if (H[i] > this.limit) sum += t.n[0] * 210 + t.n[1] * 100
    }
    // never more leaves than MOST in one picture: the limit goes up at once and comes down slowly
    for (let r = 0; r < 40 && sum > MOST; r++) {
      this.limit *= 1.1
      sum = 0
      for (let i = 0; i < T0.length; i++) if (H[i] > this.limit) sum += T0[i].n[0] * 210 + T0[i].n[1] * 100
    }
    if (this.limit > 36) {
      const l = Math.max(36, this.limit * 0.985)
      let more = 0
      for (let i = 0; i < T0.length; i++) if (H[i] > l) more += T0[i].n[0] * 210 + T0[i].n[1] * 100
      if (more < MOST * 0.8) this.limit = l
    }
    for (let i = 0; i < T0.length; i++) {
      const t = T0[i],
        h = H[i]
      t.on = h > 0
      if (h > 0) t.near = h > this.limit
      const s = done ? 1 : clamp((g - this.start(t)) * 2.5, 0, 1)
      if (s !== t.grow) {
        t.grow = s
        if (t.on) change = true
      }
      if (s <= 0) t.on = false
      const k = t.on ? (t.near ? 2 : 1) : 0
      if (k !== this.key[i]) {
        this.key[i] = k
        change = true
      }
    }
    if (!change) return
    for (let k = 0; k < 2; k++)
      for (let l = 0; l < 2; l++) {
        const m = this.meshes[k][l],
          A = m.instanceMatrix.array as Float32Array,
          B = m.instanceColor!.array as Float32Array
        let n = 0
        for (const t of T0) {
          if (!t.on || t.near !== (l === 0) || !t.n[k]) continue
          const f = t.from[k],
            c = t.n[k]
          A.set(this.at[k].subarray(f * 16, (f + c) * 16), n * 16)
          B.set(this.tint[k].subarray(f * 3, (f + c) * 3), n * 3)
          if (t.grow !== 1)
            for (let j = n; j < n + c; j++) {
              A[j * 16 + 10] *= t.grow
              const w = Math.min(1, t.grow * 1.6)
              for (const q of [0, 1, 4, 5]) A[j * 16 + q] *= w
            }
          n += c
        }
        m.count = n
        m.visible = n > 0
        if (n) {
          m.instanceMatrix.clearUpdateRanges()
          m.instanceMatrix.addUpdateRange(0, n * 16)
          m.instanceMatrix.needsUpdate = true
          m.instanceColor!.clearUpdateRanges()
          m.instanceColor!.addUpdateRange(0, n * 3)
          m.instanceColor!.needsUpdate = true
        }
      }
  }
}
