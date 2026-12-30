import * as T from 'three'
import { lorries } from '../models.ts'
import { tries } from '../late.ts'
/** The trucks with names on them. All six of one level are one drawing: every point knows its truck, and the drawing gets six places. So at most two drawings, however many are in the picture: the near ones fine, the others simpler. */
interface Level {
  mesh: T.Mesh
  at: T.Matrix4[]
  used: number[]
  from: number[]
  to: number[]
  /** how many of each name are in this picture */ more: Uint8Array
}
const NONE = new T.Matrix4().makeScale(0, 0, 0)
/** dots a metre from which on the fine and the middle shape are drawn */ export const FINE = 24,
  MIDDLE = 6
/** so many of one name can be drawn at once */ const TWINS = 2
export class Trucks {
  ready = false
  triangles = 0
  private levels: Level[] = []
  private any = false
  constructor(scene: T.Scene, lit: <M extends T.Material>(m: M) => M, defines: Record<string, number> = {}) {
    void tries(lorries)
      .then(b => {
        this.fill(b, scene, lit, defines)
      })
      .catch(() => 0) // without the file cars drive in their place
  }
  private fill(
    b: Uint8Array,
    scene: T.Scene,
    lit: <M extends T.Material>(m: M) => M,
    defines: Record<string, number>,
  ): void {
    const n = new DataView(b.buffer, b.byteOffset).getUint32(0, true),
      h = JSON.parse(new TextDecoder().decode(b.subarray(4, 4 + n))) as {
        levels: { points: number; corners: number }[]
        names: string[]
      }
    let o = 4 + n
    const N = h.names.length
    for (const l of h.levels) {
      const take = (bytes: number): ArrayBuffer => {
          const q = b.slice(o, o + bytes).buffer as ArrayBuffer
          o += bytes
          return q
        },
        P = new Int16Array(take(l.points * 8)),
        R = new Int8Array(take(l.points * 4)),
        C = new Uint8Array(take(l.points * 4)),
        I = new Uint16Array(take(l.corners * 2)),
        g = new T.InstancedBufferGeometry()
      g.setAttribute('position', new T.BufferAttribute(P, 4))
      g.setAttribute('normal', new T.BufferAttribute(R, 4, true))
      g.setAttribute('paint', new T.BufferAttribute(C, 4, true))
      g.setIndex(new T.BufferAttribute(I, 1))
      g.boundingSphere = new T.Sphere(new T.Vector3(), 1e6)
      const at = Array.from({ length: N * TWINS }, () => new T.Matrix4()),
        from = new Array<number>(N).fill(-1),
        to = new Array<number>(N).fill(0)
      for (let i = 0; i < I.length - (I.length % 3); i++) {
        const t = P[I[i] * 4 + 3]
        if (from[t] < 0) from[t] = i - (i % 3)
        to[t] = Math.max(to[t], i - (i % 3) + 3)
      }
      const m = new T.MeshLambertMaterial({ color: 0xffffff })
      m.defines = { MANY: N * TWINS, KINDS: N, ...defines }
      m.onBeforeCompile = s => {
        s.uniforms.many = { value: at }
        s.vertexShader = s.vertexShader
          .replace('attribute vec3 position;', '')
          .replace(
            '#include <common>',
            '#include <common>\nattribute vec4 paint; uniform mat4 many[MANY]; varying vec3 vPaint; vec3 manyFoot;',
          )
          .replace(
            '#include <beginnormal_vertex>',
            'mat4 one=many[int(truck+.5)+KINDS*gl_InstanceID]; vec3 objectNormal=mat3(one)*normal;',
          )
          .replace(
            '#include <begin_vertex>',
            'vec3 transformed=(one*vec4(position*.001,1.)).xyz; manyFoot=one[3].xyz; vPaint=paint.rgb*paint.rgb;',
          )
        s.vertexShader = 'attribute float truck;\n' + s.vertexShader
        s.fragmentShader = s.fragmentShader
          .replace('#include <common>', '#include <common>\nvarying vec3 vPaint;')
          .replace('#include <color_fragment>', 'diffuseColor.rgb*=vPaint;')
      }
      m.customProgramCacheKey = () => 'trucks'
      // the number of the truck lies in the fourth place of the point: the same buffer, read as a number of its own
      const both = new T.InterleavedBuffer(P, 4)
      g.setAttribute('position', new T.InterleavedBufferAttribute(both, 3, 0))
      g.setAttribute('truck', new T.InterleavedBufferAttribute(both, 1, 3))
      const rr = new T.InterleavedBuffer(R, 4)
      g.setAttribute('normal', new T.InterleavedBufferAttribute(rr, 3, 0, true))
      const mesh = new T.Mesh(g, lit(m))
      mesh.name = 'trucks'
      mesh.frustumCulled = false
      mesh.matrixAutoUpdate = false
      mesh.visible = false
      scene.add(mesh)
      this.levels.push({ mesh, at, used: [], from, to, more: new Uint8Array(N) })
    }
    this.ready = true
  }
  begin(): void {
    this.any = false
    for (const l of this.levels) {
      l.used.length = 0
      l.more.fill(0)
    }
  }
  /** which truck (0 ..), where, dots for one metre there */
  put(truck: number, M: T.Matrix4, dots: number): void {
    const l = this.levels[dots > FINE ? 0 : dots > MIDDLE ? 1 : 2]
    const i = l.more[truck]
    if (i >= TWINS) return
    l.more[truck]++
    l.at[truck + i * l.more.length].copy(M)
    l.used.push(truck)
    this.any = true
  }
  done(): void {
    this.triangles = 0
    for (const l of this.levels) {
      l.mesh.visible = this.any && l.used.length > 0
      if (!l.mesh.visible) continue
      let a = 1e9,
        b = 0,
        n = 0
      for (const k of l.more) n = Math.max(n, k)
      for (const t of l.used) {
        a = Math.min(a, l.from[t])
        b = Math.max(b, l.to[t])
      }
      for (let t = 0; t < l.at.length; t++)
        if (l.more[t % l.more.length] <= Math.floor(t / l.more.length)) l.at[t].copy(NONE)
      l.mesh.geometry.setDrawRange(a, b - a)
      ;(l.mesh.geometry as T.InstancedBufferGeometry).instanceCount = n
      this.triangles += ((b - a) / 3) * n
    }
  }
}
