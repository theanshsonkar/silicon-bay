import * as T from 'three'
import { sent } from './sent.ts'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
/** People: a round one for near the camera, one of a few blocks for far away; both walk with legs and arms. One drawing for all of each kind.
 *  dress: which palette a point takes (0 trousers, 1 top = colour of the instance, 2 skin, 3 hair, 4 shoes); limb: how far it swings and the height it swings about */
const V = (x: number, y: number, z: number): T.Vector3 => new T.Vector3(x, y, z)
function dressed(g: T.BufferGeometry, dress: number, swing = 0, pivot = 0): T.BufferGeometry {
  const q = g.index ? g.toNonIndexed() : g
  q.deleteAttribute('uv')
  const n = q.attributes.position.count,
    a = new Float32Array(n * 3)
  for (let i = 0; i < n; i++) {
    a[i * 3] = dress
    a[i * 3 + 1] = swing
    a[i * 3 + 2] = pivot
  }
  q.setAttribute('part', new T.BufferAttribute(a, 3))
  return q
}
/** a limb from point to point, thinner towards its end */
const limb = (p: T.Vector3[], r0: number, r1: number, sides: number): T.BufferGeometry => {
  const c = new T.CatmullRomCurve3(p),
    n = 4,
    g = new T.TubeGeometry(c, n, 1, sides),
    A = g.attributes.position
  for (let i = 0; i <= n; i++) {
    const m = c.getPointAt(i / n),
      r = r0 + ((r1 - r0) * i) / n
    for (let j = 0; j <= sides; j++) {
      const k = i * (sides + 1) + j
      A.setXYZ(k, m.x + (A.getX(k) - m.x) * r, m.y + (A.getY(k) - m.y) * r, m.z + (A.getZ(k) - m.z) * r)
    }
  }
  return g
}
const ball = (
  x: number,
  y: number,
  z: number,
  a: number,
  b: number,
  c: number,
  w: number,
  h: number,
): T.BufferGeometry =>
  new T.SphereGeometry(1, w, h)
    .rotateX(Math.PI / 2)
    .scale(a, b, c)
    .translate(x, y, z)
const block = (x: number, y: number, z: number, a: number, b: number, c: number): T.BufferGeometry =>
  new T.BoxGeometry(a, b, c).translate(x, y, z)
/** 1.85 m, looks along +x */
function round(): T.BufferGeometry {
  const o: T.BufferGeometry[] = []
  for (const s of [-1, 1]) {
    o.push(
      dressed(
        limb([V(0, s * 0.105, 0.9), V(0.015, s * 0.105, 0.5), V(0, s * 0.105, 0.08)], 0.115, 0.075, 7),
        0,
        s,
        0.86,
      ),
      dressed(ball(0.05, s * 0.105, 0.055, 0.15, 0.08, 0.07, 7, 5), 4, s, 0.86),
    )
    o.push(
      dressed(
        limb([V(0, s * 0.2, 1.36), V(0, s * 0.275, 1.24), V(-0.02, s * 0.29, 1.08)], 0.088, 0.07, 7),
        1,
        -s * 0.8,
        1.36,
      ),
      dressed(limb([V(-0.02, s * 0.29, 1.1), V(0.07, s * 0.27, 0.86)], 0.056, 0.046, 6), 2, -s * 0.8, 1.36),
      dressed(ball(0.075, s * 0.27, 0.84, 0.066, 0.066, 0.066, 6, 4), 2, -s * 0.8, 1.36),
    )
  }
  const body = new T.LatheGeometry(
    [
      [0.1, 0.8],
      [0.19, 0.83],
      [0.2, 1.02],
      [0.235, 1.28],
      [0.225, 1.38],
      [0.16, 1.455],
      [0.06, 1.49],
    ].map(([r, z]) => new T.Vector2(r, z)),
    12,
  )
    .rotateX(Math.PI / 2)
    .scale(0.68, 1, 1)
  if (body.attributes.position.getZ(0) < 0) body.scale(1, 1, -1)
  o.push(
    dressed(body, 1),
    dressed(
      new T.LatheGeometry(
        [
          [0.1, 0.73],
          [0.185, 0.79],
          [0.19, 0.88],
        ].map(([r, z]) => new T.Vector2(r, z)),
        10,
      )
        .rotateX(Math.PI / 2)
        .scale(0.66, 1, 1),
      0,
    ),
    dressed(new T.CylinderGeometry(0.06, 0.06, 0.12, 7, 1, true).rotateX(Math.PI / 2).translate(0, 0, 1.5), 2),
    dressed(ball(0.01, 0, 1.67, 0.17, 0.165, 0.19, 10, 8), 2),
    dressed(ball(-0.035, 0, 1.73, 0.182, 0.185, 0.172, 10, 7), 3),
  )
  return mergeGeometries(o)!
}
/** sits on a bench: seat .5 m above the ground, legs forward */
function seated(): T.BufferGeometry {
  const o: T.BufferGeometry[] = []
  for (const s of [-1, 1])
    o.push(
      dressed(limb([V(-0.05, s * 0.105, 0.56), V(0.24, s * 0.11, 0.58), V(0.42, s * 0.11, 0.54)], 0.11, 0.085, 5), 0),
      dressed(limb([V(0.4, s * 0.11, 0.54), V(0.42, s * 0.11, 0.3), V(0.4, s * 0.11, 0.07)], 0.085, 0.065, 5), 0),
      dressed(ball(0.47, s * 0.11, 0.05, 0.14, 0.07, 0.06, 6, 4), 4),
      dressed(limb([V(-0.04, s * 0.21, 1.02), V(0.03, s * 0.28, 0.86), V(0.1, s * 0.25, 0.72)], 0.08, 0.06, 5), 1),
      dressed(limb([V(0.09, s * 0.25, 0.73), V(0.22, s * 0.19, 0.68), V(0.3, s * 0.15, 0.67)], 0.055, 0.045, 5), 2),
    )
  const body = new T.LatheGeometry(
    [
      [0.1, 0.46],
      [0.18, 0.5],
      [0.19, 0.7],
      [0.23, 0.96],
      [0.22, 1.05],
      [0.15, 1.13],
      [0.06, 1.16],
    ].map(([r, z]) => new T.Vector2(r, z)),
    9,
  )
    .rotateX(Math.PI / 2)
    .scale(0.7, 1, 1)
  if (body.attributes.position.getZ(0) < 0) body.scale(1, 1, -1)
  body.translate(-0.04, 0, 0)
  o.push(
    dressed(body, 1),
    dressed(ball(-0.02, 0, 1.33, 0.165, 0.16, 0.185, 8, 6), 2),
    dressed(ball(-0.065, 0, 1.39, 0.178, 0.18, 0.167, 8, 5), 3),
  )
  return mergeGeometries(o)!
}
function plain(): T.BufferGeometry {
  const o: T.BufferGeometry[] = []
  for (const s of [-1, 1])
    o.push(
      dressed(block(0, s * 0.11, 0.43, 0.19, 0.17, 0.86), 0, s, 0.86),
      dressed(block(0, s * 0.28, 1.1, 0.13, 0.11, 0.54), 1, -s * 0.8, 1.36),
    )
  o.push(
    dressed(block(0, 0, 1.12, 0.3, 0.44, 0.7), 1),
    dressed(block(0.01, 0, 1.66, 0.3, 0.28, 0.34), 2),
    dressed(block(-0.04, 0, 1.79, 0.32, 0.32, 0.16), 3),
  )
  return mergeGeometries(o)!
}
const PAL = {
    legs: [0x34495e, 0x2f3a45, 0x6b5b4a, 0x8c8577],
    skin: [0xf0c5a0, 0xd9a077, 0x9b6a48, 0x6a452f],
    hair: [0x2b211c, 0x5a3a24, 0xb98b4e, 0x8a8a8a],
  },
  list = (c: number[]): T.Color[] => c.map(q => new T.Color(q))
export class Folk {
  readonly near: T.InstancedMesh
  readonly far: T.InstancedMesh
  readonly bench: T.InstancedMesh
  private n = 0
  private m = 0
  private b = 0
  private M = new T.Matrix4()
  private Q = new T.Quaternion()
  private E = new T.Euler(0, 0, 0, 'ZYX')
  private P = new T.Vector3()
  private S = new T.Vector3()
  private C = new T.Color()
  constructor(scene: T.Object3D, max: number, seats: number) {
    const mat = new T.MeshLambertMaterial()
    mat.onBeforeCompile = s => {
      Object.assign(s.uniforms, {
        legs: { value: list(PAL.legs) },
        skin: { value: list(PAL.skin) },
        hair: { value: list(PAL.hair) },
      })
      s.vertexShader = s.vertexShader
        .replace(
          '#include <common>',
          '#include <common>\nattribute vec3 part; attribute vec2 who; uniform vec3 legs[4],skin[4],hair[4]; vec3 pick(vec3 a[4],float k){ return k<1.?a[0]:k<2.?a[1]:k<3.?a[2]:a[3]; }',
        )
        .replace(
          '#include <beginnormal_vertex>',
          '#include <beginnormal_vertex>\nfloat w=who.x*part.y,cw=cos(w),sw=sin(w); objectNormal.xz=vec2(objectNormal.x*cw+objectNormal.z*sw,objectNormal.z*cw-objectNormal.x*sw);',
        )
        .replace(
          '#include <begin_vertex>',
          '#include <begin_vertex>\ntransformed.z-=part.z; transformed.xz=vec2(transformed.x*cw+transformed.z*sw,transformed.z*cw-transformed.x*sw); transformed.z+=part.z;',
        )
        .replace(
          '#include <color_vertex>',
          'float k=who.y; vec3 q=part.x<.5?pick(legs,mod(k,4.)):part.x<1.5?instanceColor:part.x<2.5?pick(skin,mod(floor(k/4.),4.)):part.x<3.5?pick(hair,mod(floor(k/3.),4.)):vec3(.03,.03,.035); vColor=vec4(q,1.);',
        )
    }
    const make = (g: T.BufferGeometry, max: number): T.InstancedMesh => {
      const a = new T.InstancedBufferAttribute(new Float32Array(max * 2), 2)
      a.setUsage(T.DynamicDrawUsage)
      g.setAttribute('who', a)
      const q = new T.InstancedMesh(g, mat, max)
      q.frustumCulled = false
      q.instanceMatrix.setUsage(T.DynamicDrawUsage)
      q.setColorAt(0, this.C.set(0xffffff))
      q.instanceColor!.setUsage(T.DynamicDrawUsage)
      q.count = 0
      scene.add(q)
      return q
    }
    this.near = make(round(), max)
    this.far = make(plain(), max)
    this.bench = make(seated(), Math.max(1, seats))
  }
  /** gets the place of everybody who is big enough in the picture for a shadow at his feet */ foot: (
    x: number,
    y: number,
    z: number,
  ) => void = () => {}
  begin(): void {
    this.n = this.m = this.b = 0
  }
  /** somebody on a bench */ sits(x: number, y: number, h: number, who: number, tint: number, size: number): void {
    const q = this.bench,
      i = this.b
    if (i >= q.instanceMatrix.count || size < 7) return
    this.b++
    this.M.compose(this.P.set(x, y, 0), this.Q.setFromEuler(this.E.set(0, 0, h)), this.S.set(1.12, 1.12, 1.12))
    q.setMatrixAt(i, this.M)
    q.setColorAt(i, this.C.set(tint))
    ;(q.geometry.attributes.who as T.InstancedBufferAttribute).setXY(i, 0, who)
  }
  /** size: height in picture points; stride: swing of the legs in radians; who: any whole number, gives trousers, skin and hair */
  add(
    x: number,
    y: number,
    z: number,
    h: number,
    pitch: number,
    s: number,
    stride: number,
    who: number,
    tint: number,
    size: number,
  ): void {
    const near = size > 44,
      q = near ? this.near : this.far,
      i = near ? this.n++ : this.m++
    if (i >= q.instanceMatrix.count) return
    if (size > 8) this.foot(x, y, z < 0.55 ? Math.min(z, 0.17) : z)
    this.M.compose(this.P.set(x, y, z), this.Q.setFromEuler(this.E.set(0, pitch, h)), this.S.set(s, s, s))
    q.setMatrixAt(i, this.M)
    q.setColorAt(i, this.C.set(tint))
    ;(q.geometry.attributes.who as T.InstancedBufferAttribute).setXY(i, stride, who)
  }
  done(push: (q: T.InstancedMesh, n: number) => void): void {
    for (const [q, n] of [
      [this.near, this.n],
      [this.far, this.m],
      [this.bench, this.b],
    ] as const) {
      const k = Math.min(n, q.instanceMatrix.count)
      push(q, k)
      if (k) sent(q.geometry.attributes.who as T.InstancedBufferAttribute, k * 2)
    }
  }
}
