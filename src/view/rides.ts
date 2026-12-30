import * as T from 'three'
import { sent } from './sent.ts'
import { others } from '../models.ts'
import { tries } from '../late.ts'
import { MIDDLE } from './trucks.ts'
/** What drives besides the cab and the trucks: the ordinary car, tinted, and four rides with moving parts (coach, robotaxi, the truck with money and its two founders, scooter). Three shapes of each. The finest one only within NEAR metres and for at most MOST vehicles at a time; it comes and goes softly, both shapes together leave no hole. */
interface Part {
  name: string
  ride: string
  from: number
  to: number
  at: number[]
  glass?: true
}
/** metres to the eye (on the road) for the finest shape */ export const NEAR = 30
/** so many at a time */ export const MOST = 3
/** dots a metre from which on the finest shape may be used from above */ const ABOVE = 60
/** seconds of the soft change */ const SOFT = 0.35
const TWINS = 2,
  WHO = ['shuttle', 'robotaxi', 'vc-money', 'scooter'] as const
/** metres of road for one round of a founder's legs: so far go the feet back while they stand (measured on the pose: 4.4 m, not 3.0) */ export const STRIDE = 4.4
interface One {
  c: number
  /** 0 .. 3 a ride, 4 a car */ who: number
  M: T.Matrix4
  dots: number
  d: number
  tint: T.Color
  twin: number
}
interface Level {
  parts: Part[]
  of: Map<string, number>
  at: T.Matrix4[]
  mesh: T.Mesh[]
  cars: T.InstancedMesh[]
  fade: T.InstancedBufferAttribute
  n: number
  more: Uint8Array
  seven: number[]
  people: number[][]
}
const NONE = new T.Matrix4().makeScale(0, 0, 0),
  D = Math.PI / 180,
  ease = (v: number): number => v * v * (3 - 2 * v),
  clamp = (v: number, a: number, b: number): number => (v < a ? a : v > b ? b : v)
export interface Switches {
  near: boolean
  glass: boolean
  rides: boolean
}
export class Rides {
  ready = false
  triangles = 0
  calls = 0
  /** how many in the finest shape */ fine = 0
  readonly on: Switches = { near: true, glass: true, rides: true }
  private L: Level[] = []
  private list: One[]
  private n = 0
  /** how far each vehicle has changed to its finest shape */ private f: Float32Array
  private want: Uint8Array
  private near = new Int32Array(MOST)
  private t = 0
  private A = new T.Matrix4()
  private B = new T.Matrix4()
  private H = new T.Matrix4()
  private Q = new T.Quaternion()
  private V = new T.Vector3()
  private S = new T.Vector3()
  private E = new T.Euler()
  /** what each ride does: running (0..1), way, wheel */ private run = new Float32Array(TWINS * 4)
  private way = new Float64Array(TWINS * 4)
  private wheel = new Float32Array(TWINS * 4)
  private drift = new Float32Array(TWINS * 4)
  constructor(
    scene: T.Scene,
    most: number,
    lit: <M extends T.Material>(m: M) => M,
    defines: Record<string, number> = {},
  ) {
    this.list = Array.from({ length: most }, () => ({
      c: 0,
      who: 0,
      M: new T.Matrix4(),
      dots: 0,
      d: 0,
      tint: new T.Color(),
      twin: 0,
    }))
    this.f = new Float32Array(most + 200)
    this.want = new Uint8Array(most + 200)
    void tries(others)
      .then(b => this.fill(b, scene, most, lit, defines))
      .catch(e => {
        console.warn('rides', e)
      }) // without the file the simple cars drive in their place
  }
  private fill(
    b: Uint8Array,
    scene: T.Scene,
    most: number,
    lit: <M extends T.Material>(m: M) => M,
    defines: Record<string, number>,
  ): void {
    const n = new DataView(b.buffer, b.byteOffset).getUint32(0, true),
      h = JSON.parse(new TextDecoder().decode(b.subarray(4, 4 + n))) as {
        levels: { points: number; corners: number; parts: Part[] }[]
      }
    let o = 4 + n
    const GRAIN = '#include <common>\nvarying vec4 vPaint; flat varying float vSoft;',
      CUT =
        'if(vSoft<1.5){ float n=fract(52.98*fract(dot(gl_FragCoord.xy,vec2(.06711,.005837)))); if(vSoft>=0.?n>=vSoft:n<-vSoft) discard; }'
    h.levels.forEach((l, k) => {
      const take = (bytes: number): ArrayBuffer => {
          const q = b.slice(o, o + bytes).buffer as ArrayBuffer
          o += bytes
          return q
        },
        P = new T.InterleavedBuffer(new Int16Array(take(l.points * 8)), 4),
        R = new T.InterleavedBuffer(new Int8Array(take(l.points * 4)), 4),
        C = new T.BufferAttribute(new Uint8Array(take(l.points * 4)), 4, true),
        I = new T.BufferAttribute(new Uint16Array(take(l.corners * 2)), 1),
        own = l.parts.filter(p => p.ride !== 'car').length,
        twins = k ? TWINS : 1
      const shape = (g: T.BufferGeometry, from: number, to: number): T.BufferGeometry => {
        g.setAttribute('position', new T.InterleavedBufferAttribute(P, 3, 0))
        g.setAttribute('part', new T.InterleavedBufferAttribute(P, 1, 3))
        g.setAttribute('normal', new T.InterleavedBufferAttribute(R, 3, 0, true))
        g.setAttribute('paint', C)
        g.setIndex(I)
        g.boundingSphere = new T.Sphere(new T.Vector3(), 1e6)
        g.setDrawRange(from, to - from)
        return g
      }
      const at = Array.from({ length: own * twins }, () => NONE.clone()),
        glassy = (m: T.MeshLambertMaterial, yes: boolean): T.MeshLambertMaterial => {
          if (yes) {
            m.transparent = true
            m.opacity = 0.42
            m.depthWrite = false
          }
          return m
        }
      const many = (glass: boolean): T.Material => {
        const m = glassy(new T.MeshLambertMaterial({ color: 0xffffff }), glass)
        m.defines = { MANY: own * twins, KINDS: own, ...defines }
        m.onBeforeCompile = s => {
          s.uniforms.many = { value: at }
          s.vertexShader =
            'attribute float part;\n' +
            s.vertexShader
              .replace(
                '#include <common>',
                '#include <common>\nattribute vec4 paint; uniform mat4 many[MANY]; varying vec4 vPaint; flat varying float vSoft; vec3 manyFoot;',
              )
              .replace(
                '#include <beginnormal_vertex>',
                `mat4 one=many[int(part+.5)${k ? '+KINDS*gl_InstanceID' : ''}]; vec3 objectNormal=mat3(one)*normal;`,
              )
              .replace(
                '#include <begin_vertex>',
                'vec3 transformed=(one*vec4(position*.001,1.)).xyz; manyFoot=vec3(one[1][3],one[2][3],one[3][3]-1.); vPaint=vec4(paint.rgb*paint.rgb,0.); vSoft=one[0][3];',
              )
          s.fragmentShader = s.fragmentShader
            .replace('#include <common>', GRAIN)
            .replace('#include <color_fragment>', `${CUT} diffuseColor.rgb*=vPaint.rgb;`)
        }
        m.customProgramCacheKey = () => `rides ${k ? 1 : 0}${glass}`
        return lit(m)
      }
      const tinted = (glass: boolean): T.Material => {
        const m = glassy(new T.MeshLambertMaterial({ color: 0xffffff }), glass)
        m.defines = { ...defines }
        m.onBeforeCompile = s => {
          s.vertexShader = s.vertexShader
            .replace(
              '#include <common>',
              '#include <common>\nattribute vec4 paint; attribute vec4 hue; varying vec4 vPaint; flat varying float vSoft;',
            )
            .replace(
              '#include <begin_vertex>',
              'vec3 transformed=position*.001; vPaint=vec4(paint.rgb*paint.rgb*mix(vec3(1.),hue.rgb,paint.a),0.); vSoft=hue.a;',
            )
          s.fragmentShader = s.fragmentShader
            .replace('#include <common>', GRAIN)
            .replace('#include <color_fragment>', `${CUT} diffuseColor.rgb*=vPaint.rgb;`)
        }
        m.customProgramCacheKey = () => `ride cars ${glass}`
        return lit(m)
      }
      const mesh: T.Mesh[] = [],
        cars: T.InstancedMesh[] = [],
        span = (ride: string, glass: boolean): [number, number] => {
          const q = l.parts.filter(p => p.ride === ride && !!p.glass === glass)
          return q.length ? [q[0].from, q[q.length - 1].to] : [0, 0]
        },
        add = (m: T.Mesh, name: string, last: boolean): void => {
          m.name = name
          m.frustumCulled = false
          m.matrixAutoUpdate = false
          m.visible = false
          if (last) m.renderOrder = 3
          scene.add(m)
        }
      if (k) {
        const g = new T.InstancedBufferGeometry()
        shape(g, 0, 0)
        const m = new T.Mesh(g, many(false))
        add(m, `rides ${k}`, false)
        mesh.push(m)
      } else
        for (const glass of [false, true]) {
          const mat = many(glass)
          for (const w of WHO) {
            const [a, z] = span(w, glass),
              m = new T.Mesh(shape(new T.BufferGeometry(), a, z), mat)
            add(m, `ride ${w}${glass ? ' glass' : ''}`, glass)
            mesh.push(m)
          }
        }
      const count = k ? most : MOST,
        fade = new T.InstancedBufferAttribute(new Float32Array(count * 4), 4).setUsage(
          T.DynamicDrawUsage,
        ) as T.InstancedBufferAttribute,
        place = new T.InstancedBufferAttribute(new Float32Array(count * 16), 16).setUsage(
          T.DynamicDrawUsage,
        ) as T.InstancedBufferAttribute
      for (const glass of k ? [false] : [false, true]) {
        const [a, z] = span('car', glass),
          g = shape(new T.BufferGeometry(), a, z)
        g.setAttribute('hue', fade)
        const m = new T.InstancedMesh(g, tinted(glass), count)
        m.instanceMatrix = place
        m.count = 0
        add(m, `ride car ${k}${glass ? ' glass' : ''}`, glass)
        cars.push(m)
      }
      const of = new Map(l.parts.map((p, i) => [p.name, i]))
      this.L.push({
        parts: l.parts,
        of,
        at,
        mesh,
        cars,
        fade,
        n: 0,
        more: new Uint8Array(4),
        seven: l.parts.flatMap((p, i) => (p.name.startsWith('note') ? [i] : [])),
        people: [1, 2].map(i =>
          ['founder_#', 'leg_#L', 'shin_#L', 'leg_#R', 'shin_#R', 'arm_#L', 'forearm_#L', 'arm_#R', 'forearm_#R'].map(
            q => of.get(q.replace('#', '' + i)) ?? -1,
          ),
        ),
      })
    })
    this.ready = true
  }
  begin(): void {
    this.n = 0
  }
  /** c: a number of its own for every vehicle. who: 0 .. 3 a ride, 4 a car. d: metres to the eye, from above to the middle of the picture. twin: which of the two alike. */
  put(c: number, who: number, M: T.Matrix4, dots: number, d: number, tint: T.Color | null, twin = 0): void {
    if (this.n >= this.list.length) return
    const o = this.list[this.n++]
    o.c = c
    o.who = who
    o.M.copy(M)
    o.dots = dots
    o.d = d
    o.twin = twin
    if (tint) o.tint.copy(tint)
  }
  /** How a ride moves: metres driven, speed, how far its wheel is turned. i: which of its twins. */
  moves(who: number, i: number, way: number, v: number, wheel: number): void {
    const k = who + 4 * i
    this.way[k] = way
    this.run[k] = v
    this.wheel[k] = wheel
  }
  private speed = new Float32Array(TWINS * 4)
  done(dt: number, low: boolean): void {
    this.triangles = this.calls = this.fine = 0
    if (!this.ready) return
    this.t += dt
    for (let k = 0; k < 8; k++) {
      this.speed[k] = clamp(
        this.speed[k] + clamp(clamp(this.run[k] / 2, 0, 1) - this.speed[k], -dt / 0.5, dt / 0.5),
        0,
        1,
      )
      this.drift[k] = (this.drift[k] + dt * (0.1 + 0.045 * Math.min(14, this.run[k])) * this.speed[k]) % 1
    }
    // who gets the finest shape: the nearest, and who has it keeps it a little longer; a place is free only when the one before has faded
    const near = this.near.fill(-1),
      list = this.list
    if (this.on.near)
      for (let i = 0; i < this.n; i++) {
        const o = list[i],
          had = this.f[o.c] > 0
        if (low ? o.d > (had ? NEAR + 2 : NEAR) : o.dots < (had ? ABOVE * 0.9 : ABOVE)) continue
        let e = i,
          d = o.d - (had ? 2 : 0)
        for (let k = 0; k < MOST; k++) {
          if (near[k] < 0) {
            near[k] = e
            break
          }
          const q = list[near[k]],
            qd = q.d - (this.f[q.c] > 0 ? 2 : 0)
          if (d < qd) {
            const x = near[k]
            near[k] = e
            e = x
            d = qd
          }
        }
      }
    let used = 0
    for (let i = 0; i < this.n; i++) if (this.f[list[i].c] > 0) used++
    this.want.fill(0)
    for (let k = 0; k < MOST; k++)
      if (near[k] >= 0) {
        const o = list[near[k]]
        if (this.f[o.c] > 0) this.want[o.c] = 1
        else if (used < MOST) {
          let twin = false
          if (o.who < 4)
            for (let i = 0; i < this.n; i++)
              if (i !== near[k] && list[i].who === o.who && this.f[list[i].c] > 0) twin = true
          if (!twin) {
            this.want[o.c] = 1
            used++
          }
        }
      }
    for (const l of this.L) {
      l.n = 0
      l.more.fill(0)
    }
    for (let i = 0; i < this.n; i++) {
      const o = list[i]
      let f = this.f[o.c]
      f = clamp(f + (this.want[o.c] ? dt : -dt) / SOFT, 0, 1)
      this.f[o.c] = f
      const e = ease(f),
        coarse = o.dots > (o.who < 4 ? MIDDLE * 1.4 : MIDDLE) ? 1 : 2
      if (f > 0) this.one(0, o, f < 1 ? e : 2)
      if (f < 1) this.one(coarse, o, f > 0 ? -e : 2)
    }
    for (let c = 0; c < this.f.length; c++)
      if (this.f[c] > 0) {
        let here = false
        for (let i = 0; i < this.n; i++)
          if (list[i].c === c) {
            here = true
            break
          }
        if (!here) this.f[c] = 0
      }
    this.fine = this.L[0].n
    for (const m of this.more_(0)) this.fine += m
    this.L.forEach((l, k) => {
      l.cars.forEach((m, g) => {
        m.count = l.n
        m.visible = l.n > 0 && (!g || this.on.glass)
        if (m.visible) {
          this.calls++
          this.triangles += (m.geometry.drawRange.count / 3) * l.n
        }
      })
      if (l.n) {
        sent(l.fade, l.n * 4)
        sent(l.cars[0].instanceMatrix, l.n * 16)
      }
      if (!k)
        l.mesh.forEach((m, i) => {
          m.visible = l.more[i % 4] > 0 && (i < 4 || this.on.glass) && m.geometry.drawRange.count > 0
          if (m.visible) {
            this.calls++
            this.triangles += m.geometry.drawRange.count / 3
          }
        })
      else {
        const m = l.mesh[0],
          g = m.geometry as T.InstancedBufferGeometry
        let a = 1e9,
          z = 0,
          n = 0
        for (let w = 0; w < 4; w++)
          if (l.more[w]) {
            n = Math.max(n, l.more[w])
            for (const p of l.parts)
              if (p.ride === WHO[w]) {
                a = Math.min(a, p.from)
                z = Math.max(z, p.to)
              }
          }
        m.visible = n > 0
        if (n) {
          const own = l.at.length / TWINS
          for (let i = 0; i < l.at.length; i++) {
            const w = WHO.indexOf(l.parts[i % own].ride as 'scooter')
            if (l.more[w] <= Math.floor(i / own)) l.at[i].copy(NONE)
          }
          g.setDrawRange(a, z - a)
          g.instanceCount = n
          this.calls++
          this.triangles += ((z - a) / 3) * n
        }
      }
    })
  }
  private more_(k: number): Uint8Array {
    return this.L[k].more
  }
  private one(k: number, o: One, soft: number): void {
    const l = this.L[k]
    if (o.who === 4) {
      if (l.n >= l.fade.count) return
      const i = l.n++
      l.cars[0].instanceMatrix.array.set(o.M.elements, i * 16)
      l.fade.setXYZW(i, o.tint.r, o.tint.g, o.tint.b, soft)
      return
    }
    const i = l.more[o.who]
    if (i >= (k ? TWINS : 1)) return
    l.more[o.who]++
    const own = k ? l.at.length / TWINS : l.at.length,
      base = i * own,
      at = l.at,
      F = o.M.elements,
      put = (part: number, M: T.Matrix4): void => {
        const e = at[base + part].copy(M).elements
        e[3] = soft
        e[7] = F[12]
        e[11] = F[13]
        e[15] = 1 + F[14]
      }
    for (let p = 0; p < l.parts.length; p++)
      if (l.parts[p].ride === WHO[o.who]) {
        const a = l.parts[p].at
        put(p, this.A.copy(o.M).multiply(this.B.makeTranslation(a[0], a[1], a[2])))
      }
    const j = o.who + 4 * o.twin // its own way and speed
    if (o.who === 1) {
      const s = l.of.get('sensor')!,
        a = l.parts[s].at
      put(
        s,
        this.A.copy(o.M).multiply(this.B.makeRotationZ((this.t * 5.2) % (2 * Math.PI)).setPosition(a[0], a[1], a[2])),
      )
      const w = l.of.get('steering')
      if (w !== undefined) {
        const q = l.parts[w].at
        put(
          w,
          this.A.copy(o.M).multiply(
            this.B.makeRotationAxis(this.V.set(0.498, 0, 0.867), clamp(this.wheel[j], -2.5, 2.5)).setPosition(
              q[0],
              q[1],
              q[2],
            ),
          ),
        )
      }
    }
    if (o.who !== 2) return
    for (let q = 0; q < l.seven.length; q++) {
      // the notes: out of the safe, up over whoever drives behind, away
      const p = l.seven[q],
        a = l.parts[p].at,
        u = (this.drift[j] + q / l.seven.length) % 1,
        size = clamp(u * 7, 0, 1) * clamp((1 - u) * 5, 0, 1),
        x = -1.15 - 6.2 * u,
        z = 1.75 + 1.5 * (1 - (1 - Math.min(1, u * 2)) ** 2) + 0.16 * Math.sin(q * 2.4 + this.t * 2.1),
        y = a[1] * clamp(u * 3, 0.35, 1.25) + 0.05 * Math.sin(this.t * 1.7 + q * 1.9)
      put(
        p,
        this.A.copy(o.M).multiply(
          this.B.compose(
            this.V.set(x, y, z),
            this.Q.setFromEuler(
              this.E.set(
                0.5 * Math.sin(this.t * 2.3 + q),
                0.5 * Math.sin(this.t * 1.9 + 2 * q) + (this.speed[j] - 1) * 0.2,
                q * 0.9 + this.t * 0.6 * this.speed[j],
              ),
            ),
            this.S.setScalar(size),
          ),
        ),
      )
    }
    for (let q = 0; q < l.people.length; q++) this.founder(q, l.people[q], j, o.M, put)
  }
  /** The two who run after their money; between standing and running every angle is mixed. */
  private founder(
    q: number,
    parts: number[],
    j: number,
    M: T.Matrix4,
    put: (part: number, M: T.Matrix4) => void,
  ): void {
    if (parts[0] < 0) return
    const r = ease(this.speed[j]),
      p = (this.way[j] / STRIDE) * 2 * Math.PI + q * 2.2,
      sin = Math.sin(p),
      cos = Math.cos(p),
      b = Math.sin(2 * Math.PI * 0.7 * this.t + q * 1.3),
      mix = (stand: number, run: number): number => (stand + (run - stand) * r) * D,
      H = 0.992 + (1.01 + 0.05 * Math.abs(cos) - 0.992) * r,
      X = q ? -3 : -1.9,
      Y = q ? 0.14 : -0.5 /* so far apart that one sees both from behind, and the net */
    const bend = (o: T.Matrix4, x: number, y: number, z: number, a: number): T.Matrix4 =>
        o.makeRotationY(-a).setPosition(x, y, z),
      body = this.H.copy(M)
        .multiply(bend(this.B, X, Y, H, mix(-(34 + 3 * b), -20)))
        .multiply(this.B.makeRotationZ(mix(0, 7 * sin)))
    put(parts[0], body)
    if (parts[1] < 0) return
    for (let side = 0; side < 2; side++) {
      const s = side ? -sin : sin,
        c = side ? -cos : cos,
        y = side ? -0.115 : 0.115
      this.A.copy(M).multiply(bend(this.B, X, Y + y, H, mix(9, 14 + 46 * s)))
      put(parts[1 + side * 2], this.A)
      this.A.multiply(bend(this.B, 0, 0, -0.46, mix(-14, -(18 + 80 * Math.max(0, c) ** 1.3))))
      put(parts[2 + side * 2], this.A)
      const free = parts[6 + side * 2] >= 0
      this.A.copy(body).multiply(
        bend(this.B, 0, side ? -0.285 : 0.285, 0.62, free ? mix(62, 12 - 48 * s) : mix(-14 + 2 * b, -14 + 6 * sin)),
      )
      put(parts[5 + side * 2], this.A)
      if (free) {
        this.A.multiply(bend(this.B, 0, 0, -0.31, mix(8, 85)))
        put(parts[6 + side * 2], this.A)
      }
    }
  }
}
