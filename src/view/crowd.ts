import * as T from 'three'
import type { PartRaw } from './unpack.ts'
import { fragment } from './model.ts'
/** What still stands apart from the baked city, seen from afar: the simplest shape of every moving part and of every standing rest, sixty and more small things of one paint. Here they are one drawing. Every point knows its part, and every part has a place in a small table of numbers. */
export interface Far {
  root: T.Object3D
  mesh: T.Mesh
  part: PartRaw
  colours: number[][]
  /** measured light by group of points; null: that of the ground */ own: (group: number) => readonly number[] | null
}
const WIDE = 64
export class Crowd {
  readonly mesh: T.Mesh
  private all: { f: Far; rows: number[]; shown: boolean }[] = []
  private D: Float32Array
  private table: T.DataTexture
  /** in use: after the opening */ on = false
  private hands: T.Object3D[][] = []
  constructor(list: Far[], lit: <M extends T.Material>(m: M) => M) {
    let nv = 0,
      ni = 0
    for (const f of list) {
      nv += f.part.verts
      ni += f.part.list.length
    }
    const P = new Uint16Array(nv * 4),
      R = new Int8Array(nv * 4),
      W = new Uint16Array(nv * 2),
      I = new Uint32Array(ni),
      paint = new Map<string, number>(),
      paints: number[][] = [],
      lights: (readonly number[] | null)[] = []
    let v0 = 0,
      i0 = 0
    for (const f of list) {
      const p = f.part,
        rows = new Map<string, number>(),
        mine: number[] = [],
        tint = f.colours.map(c => {
          const q = [c[0], c[1], c[2], c[3], c[4], c.length > 6 ? c[6] : c[5]],
            k = q.join()
          let n = paint.get(k)
          if (n === undefined) {
            paint.set(k, (n = paints.length))
            paints.push(q)
          }
          return n
        })
      P.set(p.place, v0 * 4)
      R.set(p.turn, v0 * 4)
      for (let i = 0; i < p.verts; i++) {
        const t = p.place[i * 4 + 3],
          o = f.own(t >> 8),
          k = o ? o.join() : ''
        let r = rows.get(k)
        if (r === undefined) {
          rows.set(k, (r = lights.length))
          lights.push(o)
          mine.push(r)
        }
        P[(v0 + i) * 4 + 3] = tint[t & 255]
        W[(v0 + i) * 2] = r
      }
      for (let i = 0; i < p.list.length; i++) I[i0 + i] = p.list[i] + v0
      v0 += p.verts
      i0 += p.list.length
      this.all.push({ f, rows: mine, shown: false })
      const up: T.Object3D[] = []
      for (let o: T.Object3D | null = f.mesh.parent; o && o.parent; o = o.parent) up.push(o)
      this.hands.push(up)
    }
    const g = new T.BufferGeometry(),
      a = new T.InterleavedBuffer(P, 4),
      b = new T.InterleavedBuffer(R, 4),
      c = new T.InterleavedBuffer(W, 2)
    g.setAttribute('position', new T.InterleavedBufferAttribute(a, 3, 0))
    g.setAttribute('tag', new T.InterleavedBufferAttribute(a, 1, 3))
    g.setAttribute('normal', new T.InterleavedBufferAttribute(b, 3, 0, true))
    g.setAttribute('light', new T.InterleavedBufferAttribute(b, 1, 3, true))
    g.setAttribute('part', new T.InterleavedBufferAttribute(c, 1, 0))
    g.setIndex(new T.BufferAttribute(I, 1))
    g.boundingSphere = new T.Sphere(new T.Vector3(), 1e6)
    const h = Math.ceil(lights.length / WIDE),
      D = (this.D = new Float32Array(WIDE * 4 * h * 4))
    lights.forEach((l, i) => {
      const k = this.row(i)
      D[k + 12] = l ? l[0] : -1
      D[k + 13] = l ? l[1] : 0
      D[k + 14] = l ? l[2] : 0
    })
    this.table = new T.DataTexture(D, WIDE * 4, h, T.RGBAFormat, T.FloatType)
    this.table.needsUpdate = true
    const C = new Float32Array(256 * 4 * 2 * Math.ceil(paints.length / 256))
    paints.forEach((q, i) => {
      const k = ((i >> 8) * 2 * 256 + (i & 255)) * 4
      C.set(q.slice(0, 4), k)
      C.set([q[4], q[5], 0, 0], k + 1024)
    })
    const tint = new T.DataTexture(C, 256, C.length / 1024, T.RGBAFormat, T.FloatType)
    tint.needsUpdate = true
    const m = new T.MeshStandardMaterial({ side: T.FrontSide }),
      dim = { value: 1 }
    m.defines = { ...m.defines, GLOW: '(vSurf.z<.45?0.:1.)', DIM: '', OWNS: '' }
    m.forceSinglePass = true
    m.onBeforeCompile = s => {
      Object.assign(s.uniforms, { table: { value: tint }, parts: { value: this.table }, dim })
      s.vertexShader = s.vertexShader
        .replace(
          '#include <common>',
          '#include <common>\nattribute float tag; attribute float light; attribute float part; uniform highp sampler2D table; uniform highp sampler2D parts; flat varying vec3 vTint; flat varying vec3 vSurf; varying float vLight;',
        )
        .replace(
          '#include <beginnormal_vertex>',
          `int cr=int(part+.5); ivec2 ca=ivec2((cr&${WIDE - 1})*4,cr/${WIDE}); vec4 c0=texelFetch(parts,ca,0), c1=texelFetch(parts,ca+ivec2(1,0),0), c2=texelFetch(parts,ca+ivec2(2,0),0); vec3 ownLight=texelFetch(parts,ca+ivec2(3,0),0).rgb; vec3 objectNormal=vec3(dot(c0.xyz,normal),dot(c1.xyz,normal),dot(c2.xyz,normal));`,
        )
        .replace(
          '#include <begin_vertex>',
          'int ct=int(tag+.5); ivec2 cc=ivec2(ct&255,(ct>>8)*2); vec4 tA=texelFetch(table,cc,0), tB=texelFetch(table,cc+ivec2(0,1),0); vTint=tA.rgb; vSurf=vec3(tA.a,tB.xy); vLight=light; vec4 cp=vec4(position,1.); vec3 transformed=vec3(dot(c0,cp),dot(c1,cp),dot(c2,cp));',
        )
      fragment(s, false, false)
    }
    m.customProgramCacheKey = () => 'crowd'
    this.mesh = new T.Mesh(g, lit(m))
    this.mesh.name = 'crowd'
    this.mesh.frustumCulled = false
    this.mesh.matrixAutoUpdate = false
    this.mesh.visible = false
    /* called when all places of the picture are worked out, before the table is handed over */ this.mesh.onBeforeRender =
      () => this.follow()
  }
  private row(i: number): number {
    return ((i >> 6) * WIDE * 4 + (i & (WIDE - 1)) * 4) * 4
  }
  /** On: the parts of this level are no longer drawn one by one. */
  use(on: boolean): void {
    if (on === this.on) return
    this.on = this.mesh.visible = on
    for (const a of this.all)
      if (on) a.f.mesh.layers.disableAll()
      else a.f.mesh.layers.set(0)
  }
  /** Where every part is now. Handed over only when something has moved. */
  private follow(): void {
    const D = this.D
    let any = false
    for (let n = 0; n < this.all.length; n++) {
      const a = this.all[n]
      let on = a.f.mesh.visible
      if (on)
        for (const o of this.hands[n])
          if (!o.visible) {
            on = false
            break
          }
      if (!on && !a.shown) continue
      const e = a.f.mesh.matrixWorld.elements
      let same = on === a.shown
      const r = this.row(a.rows[0])
      if (same)
        for (let k = 0; k < 12; k++)
          if (D[r + k] !== Math.fround(e[(k & 3) * 4 + (k >> 2)])) {
            same = false
            break
          }
      if (same) continue
      a.shown = on
      any = true
      for (const q of a.rows) {
        const r = this.row(q)
        for (let k = 0; k < 12; k++) D[r + k] = on ? e[(k & 3) * 4 + (k >> 2)] : 0
      }
    }
    if (any) this.table.needsUpdate = true
  }
  /** for checks: names of what is drawn in here now */
  drawn(): string[] {
    return this.on
      ? this.all
          .filter(a => a.shown)
          .flatMap(a => (a.f.mesh.userData.live as string[]).map(n => a.f.root.name + ' ' + n))
      : []
  }
}
