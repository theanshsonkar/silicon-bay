import * as T from 'three'
import { sent } from './sent.ts'
import {
  ARM_LONG,
  ARM_Y,
  ARM_Z,
  armR,
  bird,
  BIRDS,
  board,
  BOOSTER_H,
  Clouds,
  confetti,
  CONFETTI,
  COUNT,
  PAD,
  RADIUS,
  SHIP_H,
  THREE,
  TOWER,
  type Launch,
} from '../show/launch.ts'
import type { Model } from './model.ts'
import { box, join, paint } from './shapes.ts'
/** the countdown screen: width, height, middle above the ground, in metres */ const SCREEN = [9.3, 4.65, 5.75]
/** Placeholder pad, tower and rocket for the launch, with the names of the parts of the real models, so that those can take their places. Reads the pose, decides nothing. */
export class PadView {
  readonly group = new T.Group()
  readonly launch: Launch
  private part: Record<string, T.Object3D> = {}
  private fins: T.Object3D[] = []
  private clouds = new Clouds()
  private puffs: T.InstancedMesh
  private bits: T.InstancedMesh
  private birds: T.InstancedMesh
  private flames: T.Mesh[] = []
  private glow: T.Mesh
  private idle = false
  private M = new T.Matrix4()
  private Q = new T.Quaternion()
  private P = new T.Vector3()
  private S = new T.Vector3()
  private E = new T.Euler()
  private C = new T.Color()
  private o = new Float64Array(5)
  private flags: T.Object3D[] = []
  private steam: T.Object3D[] = []
  /** the words on the countdown board: one small picture, drawn anew only when they change */
  private words = document.createElement('canvas')
  private sign: T.CanvasTexture
  private said = ''
  /** real: the real pad with the same names of parts; then nothing of the placeholder is built */
  constructor(l: Launch, real: Model | null = null) {
    this.launch = l
    const G = this.group,
      mat = new T.MeshLambertMaterial({ vertexColors: true }),
      add = (name: string, g: T.BufferGeometry, x = 0, y = 0, z = 0): T.Mesh => {
        const m = new T.Mesh(g, mat)
        m.name = name
        m.position.set(x, y, z)
        G.add(m)
        this.part[name] = m
        return m
      }
    G.position.set(l.x, l.y, l.z)
    G.rotation.z = l.turn
    const lathe = (p: [number, number][], c: number, n = 28): T.BufferGeometry =>
        paint(
          new T.LatheGeometry(
            p.map(q => new T.Vector2(q[0], q[1])),
            n,
          ).rotateX(Math.PI / 2),
          c,
        ),
      steel = 0xb9bec4,
      dark = 0x23262b,
      red = 0xc8321f,
      yel = 0xe0a81e,
      white = 0xf1ece2
    if (real) {
      for (const n of ['live_booster', 'live_ship', 'live_carriage', 'live_arm_left', 'live_arm_right', 'live_gantry'])
        this.part[n] = real.parts.get(n) ?? new T.Object3D()
      for (const n of ['live_tag', 'live_tag_words', 'live_steam']) {
        const o = real.parts.get(n)
        if (o) (n === 'live_steam' ? this.steam : this.flags).push(o)
      }
      const c = real.parts.get('live_clock')
      if (c) c.scale.setScalar(0.001)
    } else this.simple(add, lathe, { steel, dark, red, yel, white })
    this.words.width = 512
    this.words.height = 256
    this.sign = new T.CanvasTexture(this.words)
    this.sign.colorSpace = T.SRGBColorSpace
    this.sign.anisotropy = 8
    {
      // the countdown screen of the launch site: it stands around the old board on its two posts and glows by itself, readable from both sides
      const D = new T.Group(),
        [W, H, Z] = SCREEN,
        lamp = new T.MeshBasicMaterial({ map: this.sign, toneMapped: false }),
        plane = new T.PlaneGeometry(W, H).rotateX(Math.PI / 2),
        front = new T.Mesh(plane, lamp),
        back = new T.Mesh(plane, lamp)
      D.name = 'countdown'
      D.position.set(-13.6, -10.6, Z)
      front.position.y = -0.62
      back.position.y = 0.62
      back.rotation.z = Math.PI
      D.add(
        new T.Mesh(
          join([
            box(0, 0, 0, W + 0.5, 1.2, H + 0.5, 0x0c0d0f),
            box(0, 0, H / 2 + 0.32, W + 0.7, 1.4, 0.22, 0x34383e),
            box(0, 0, -H / 2 - 0.32, W + 0.7, 1.4, 0.22, 0x34383e),
          ]),
          new T.MeshBasicMaterial({ vertexColors: true }),
        ),
        front,
        back,
      )
      G.add(D)
      this.part.countdown = D
    }
    this.write()
    for (const r of [2.5, 1.2]) {
      const f = new T.Mesh(
        new T.ConeGeometry(r, 1, 14, 1, true).rotateX((Math.PI / 2) * -1).translate(0, 0, -0.5),
        new T.ShaderMaterial({
          transparent: true,
          depthWrite: false,
          blending: T.CustomBlending,
          blendSrc: T.OneFactor,
          blendDst: T.OneMinusSrcAlphaFactor,
          side: T.DoubleSide,
          uniforms: { p: { value: 1 }, far: this.above },
          vertexShader:
            'varying float k; void main(){ k=-position.z; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
          fragmentShader:
            'varying float k; uniform float p, far; void main(){ float a=p*(1.-k)*(1.-k); vec3 c=mix(vec3(1.,.93,.72),vec3(1.,.36,.06),k); a=mix(a,min(1.,a*2.6),far); gl_FragColor=vec4(mix(c,mix(vec3(1.,.8,.35),vec3(1.,.3,.03),smoothstep(0.,.55,k)),far)*a,a*far); }',
        }),
      )
      f.visible = false
      f.position.z = -0.8
      this.part.live_booster.add(f)
      this.flames.push(f)
    }
    this.glow = new T.Mesh(
      new T.CircleGeometry(30, 32),
      new T.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: T.AdditiveBlending,
        polygonOffset: true,
        polygonOffsetFactor: -8,
        polygonOffsetUnits: -8,
        uniforms: { p: { value: 0 } },
        vertexShader:
          'varying vec2 k; void main(){ k=position.xy/30.; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
        fragmentShader:
          'varying vec2 k; uniform float p; void main(){ float d=1.-min(1.,length(k)); gl_FragColor=vec4(1.,.62,.28,p*d*d*.75); }',
      }),
    )
    this.glow.position.set(PAD[0], PAD[1], 0.3)
    G.add(this.glow)
    this.puffs = new T.InstancedMesh(
      new T.IcosahedronGeometry(1, 2),
      new T.MeshLambertMaterial({ transparent: true, opacity: 0.88 }),
      this.clouds.max,
    )
    this.bits = new T.InstancedMesh(
      new T.PlaneGeometry(0.55, 0.34),
      new T.MeshBasicMaterial({ side: T.DoubleSide }),
      CONFETTI,
    )
    for (let i = 0; i < CONFETTI; i++)
      this.bits.setColorAt(i, this.C.set([0xe0301e, 0xd9a32a, 0x2f7fd0, 0x3aa35a, 0xffffff][i % 5]))
    const wing = new T.BufferGeometry()
    wing.setAttribute(
      'position',
      new T.Float32BufferAttribute([0.4, 0, 0, -0.35, 0, 0, -0.1, 1, 0.35, 0.4, 0, 0, -0.1, -1, 0.35, -0.35, 0, 0], 3),
    )
    this.birds = new T.InstancedMesh(wing, new T.MeshBasicMaterial({ color: 0xffffff, side: T.DoubleSide }), BIRDS)
    this.puffs.setColorAt(0, this.C.set(0xffffff))
    for (const m of [this.puffs, this.bits, this.birds]) {
      m.frustumCulled = false
      m.visible = false
      G.add(m)
    }
  }
  /** How large a cloud here may be: none comes before the countdown screen or over it. The road and the usual view from above see it from its two long sides. */
  private room(x: number, y: number, z: number): number {
    const a = Math.max(0, Math.abs(x + 13.6) - 4.9),
      b = Math.max(0, Math.abs(y + 10.6) - 14),
      c = Math.max(0, z - SCREEN[2] - 3)
    return Math.hypot(a, b, c)
  }
  /** the placeholder */
  private simple(
    add: (name: string, g: T.BufferGeometry, x?: number, y?: number, z?: number) => T.Mesh,
    lathe: (p: [number, number][], c: number, n?: number) => T.BufferGeometry,
    { steel, dark, red, yel, white }: Record<string, number>,
  ): void {
    const mat = new T.MeshLambertMaterial({ vertexColors: true })
    // all that never moves is one mesh
    const still: T.BufferGeometry[] = [
      lathe(
        [
          [14.5, 0],
          [14.5, 0.15],
          [0, 0.15],
        ],
        0xcfc6b6,
      ).translate(PAD[0], PAD[1], 0),
      lathe(
        [
          [3.3, 7.1],
          [6.6, 7.1],
          [6.6, 8.8],
          [3.3, 8.8],
          [3.3, 7.1],
        ],
        white,
      ).translate(PAD[0], PAD[1], 0),
    ]
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3 + 0.26
      still.push(box(PAD[0] + 5.8 * Math.cos(a), PAD[1] + 5.8 * Math.sin(a), 3.6, 1.3, 1.3, 7.2, white))
    }
    const [X, Y] = TOWER
    still.push(
      box(X, Y, 0.6, 10.5, 10.5, 1.2, 0xcfc6b6),
      box(X - 0.9, Y + 0.9, 33, 2.2, 2.2, 63, white),
      box(X, Y, 66, 8.4, 8.4, 0.8, dark),
    )
    for (const a of [-3.2, 3.2]) for (const b of [-3.2, 3.2]) still.push(box(X + a, Y + b, 33, 0.85, 0.85, 65, dark))
    for (let i = 0; i < 14; i++)
      for (const s of [-3.2, 3.2])
        still.push(
          box(X, Y + s, 1.4 + i * 4.62, 6.4, 0.42, 0.42, dark),
          box(X + s, Y, 1.4 + i * 4.62, 0.42, 6.4, 0.42, dark),
        )
    still.push(
      box(18.5, 9.75, 6, 17.8, 24.5, 12, 0xf3eee4),
      box(18.5, 9.75, 14.6, 13, 24.5, 5.2, 0xf3eee4),
      box(18.5, -2.6, 5.5, 12, 0.3, 11, dark),
      box(-13.6, -10.6, 5, 9.4, 0.7, 3.3, dark),
      box(-17, -10.5, 1.8, 0.45, 0.45, 3.6, dark),
      box(-10.2, -10.5, 1.8, 0.45, 0.45, 3.6, dark),
    )
    add('still', join(still))
    add(
      'live_booster',
      join([
        lathe(
          [
            [2.7, 0],
            [RADIUS, 0.15],
            [RADIUS, BOOSTER_H - 1.4],
            [2.7, BOOSTER_H - 1.4],
            [2.7, BOOSTER_H - 0.1],
            [RADIUS, BOOSTER_H],
            [0.01, BOOSTER_H],
          ],
          steel,
        ),
        lathe(
          [
            [0.3, 0.2],
            [2.6, -0.9],
            [2.6, 0.3],
          ],
          dark,
        ),
        box(0, 3.5, 25.75, 0.62, 1.5, 0.54, yel),
        box(0, -3.5, 25.75, 0.62, 1.5, 0.54, yel),
      ]),
    )
    for (let i = 0; i < 4; i++) {
      const h = new T.Group()
      h.rotation.z = Math.PI / 4 + (i * Math.PI) / 2
      h.position.z = 28
      this.part.live_booster.add(h)
      const f = new T.Mesh(box(1.7, 0, 0, 2.8, 2.8, 0.35, dark), mat)
      f.position.x = RADIUS - 0.1
      h.add(f)
      this.fins.push(f)
    }
    const nose: [number, number][] = [
      [2.8, 0],
      [RADIUS, 0.1],
      [RADIUS, 12],
    ]
    for (let i = 1; i <= 12; i++)
      nose.push([RADIUS * Math.max(0.01, 1 - (i / 12) ** 2) ** 0.62, 12 + ((SHIP_H - 12) * i) / 12])
    add(
      'live_ship',
      join([
        lathe(nose, steel),
        box(-0.6, 4, 4, 0.5, 2.6, 6.6, dark),
        box(-0.6, -4, 4, 0.5, 2.6, 6.6, dark),
        box(-0.6, 3.4, 15.4, 0.45, 1.8, 3, dark),
        box(-0.6, -3.4, 15.4, 0.45, 1.8, 3, dark),
      ]),
    )
    const ring: T.BufferGeometry[] = []
    for (let i = 0; i < 16; i++) {
      const a = (i * Math.PI) / 8
      ring.push(
        paint(new T.BoxGeometry(0.8, 2.6, 2.6).rotateZ(a).translate(6.25 * Math.cos(a), 6.25 * Math.sin(a), 0), yel),
      )
    }
    add('live_carriage', join(ring), X, Y, ARM_Z)
    for (const [n, s] of [
      ['left', -1],
      ['right', 1],
    ] as const) {
      const g = new T.CylinderGeometry(armR(ARM_LONG), armR(5.4), ARM_LONG - 5.4, 14)
        .rotateZ(-Math.PI / 2)
        .translate((ARM_LONG + 5.4) / 2, s * ARM_Y, 0)
      add(
        'live_arm_' + n,
        join([
          paint(g, red),
          box(PAD[0] - X, s * ARM_Y, armR(16) + 0.12, 9, 0.7, 0.24, dark),
          box(ARM_LONG - 1.2, s * ARM_Y, 0, 2.6, 1.15, 1.15, dark),
        ]),
        X,
        Y,
        ARM_Z,
      )
    }
    add(
      'live_gantry',
      join([box(4.7, 0, 0.7, 9.4, 1.8, 2.8, white), box(9, 0, 0.8, 0.9, 2, 3.2, red)]),
      X + 3.4,
      Y,
      PAD[2] + BOOSTER_H + 3.2,
    )
  }
  private put(
    m: T.InstancedMesh,
    i: number,
    x: number,
    y: number,
    z: number,
    a: number,
    b: number,
    c: number,
    s: number,
    sz = s,
  ): void {
    this.M.compose(this.P.set(x, y, z), this.Q.setFromEuler(this.E.set(a, b, c)), this.S.set(s, s, sz))
    m.setMatrixAt(i, this.M)
  }
  /** flag and steam hang on the waiting rocket and go before it does: the flag with the count, the steam grows while it runs and goes with the fire */
  private small(k: number, t: number): void {
    const f = t < 0 ? k : k * Math.max(0, 1 - Math.max(0, t - THREE) / 0.3),
      s = t < 0 ? k : t > COUNT - 0.3 ? 0 : k * (1 + 0.9 * Math.min(1, Math.max(0, t - THREE) / 2.4))
    for (const o of this.flags) {
      o.visible = f > 0
      o.scale.setScalar(Math.max(0.001, f))
    }
    for (const o of this.steam) {
      o.visible = s > 0
      o.scale.setScalar(Math.max(0.001, s))
    }
  }
  get text(): string {
    return board(this.launch.t)
  }
  private write(): void {
    const s = this.text
    if (s === this.said) return
    this.said = s
    const g = this.words.getContext('2d')!,
      one = s.length < 2,
      c = s === 'CAUGHT!' ? '#63e08a' : one ? '#ffb347' : '#ff9a2e'
    g.setTransform(1, 0, 0, 1, 0, 0)
    g.shadowBlur = 0
    g.fillStyle = '#0b0c0e'
    g.fillRect(0, 0, 512, 256)
    g.textAlign = 'center'
    g.textBaseline = 'alphabetic'
    g.fillStyle = c
    g.shadowColor = 'rgba(255,120,20,.6)'
    g.shadowBlur = one ? 26 : 10
    g.font = `800 ${one ? 312 : 128}px "Archivo","Helvetica Neue",Helvetica,Arial,sans-serif`
    const m = g.measureText(s),
      up = m.actualBoundingBoxAscent,
      low = m.actualBoundingBoxDescent
    g.setTransform(one ? 1.35 : 1, 0, 0, 1, 256, 128 + (up - low) / 2)
    g.fillText(s, 0, 0, 476)
    g.shadowBlur = 0
    g.fillText(s, 0, 0, 476)
    this.sign.needsUpdate = true
  }
  private body(o: T.Object3D, q: Float64Array, seen: number): void {
    o.position.set(q[0], q[1], q[2])
    o.rotation.set(q[3], -q[4], 0)
    o.scale.setScalar(Math.max(0.001, seen * this.launch.fade))
    o.visible = seen > 0
  }
  /** not in the picture: the next picture that shows it sets everything anew */ sleep(): void {
    this.idle = false
  }
  /** 1: seen from above over the bright city. There a flame that only adds light would be white on white, so it covers what is behind it, and it is larger */ private above =
    { value: 0 }
  update(above = false): void {
    this.above.value = above ? 1 : 0
    this.write()
    const l = this.launch,
      on = l.running,
      busy = l.busy
    if (!busy && this.idle && l.fade >= 1) {
      this.small(l.pose.shipSeen, -1)
      this.part.live_ship.visible = l.pose.shipSeen > 0
      this.part.live_ship.scale.setScalar(1)
      return
    }
    this.idle = !busy && l.fade >= 1 // stands still: nothing to do
    const p = l.pose,
      w = Math.max(0, l.t)
    this.small(p.shipSeen * l.fade, l.t)
    this.body(this.part.live_booster, p.booster, p.boosterSeen)
    this.body(this.part.live_ship, p.ship, p.shipSeen)
    const L = this.part.live_arm_left,
      R = this.part.live_arm_right
    this.part.live_carriage.position.z = L.position.z = R.position.z = ARM_Z + p.lift
    L.rotation.z = (-p.open * Math.PI) / 180
    R.rotation.z = (p.open * Math.PI) / 180
    this.part.live_gantry.rotation.z = (p.bridge * Math.PI) / 180
    for (let i = 0; i < this.fins.length; i++) this.fins[i].rotation.x = p.fins * (i % 2 ? 1 : -1)
    const flick = 1 + 0.07 * Math.sin(w * 47) + 0.05 * Math.sin(w * 71)
    for (let i = 0; i < 2; i++) {
      const f = this.flames[i],
        v = i === 0 ? (p.engines > 5 ? p.fire : 0) : p.fire
      f.visible = v > 0.01
      const big = above ? 1.75 : 1
      f.scale.set(big, big, Math.max(0.01, big * (i ? 13 : p.engines === 13 ? 12 : 17) * v * flick))
      ;(f.material as T.ShaderMaterial).uniforms.p.value = Math.min(1, v * 1.4)
    }
    this.glow.visible = p.glow > 0.01
    ;(this.glow.material as T.ShaderMaterial).uniforms.p.value = p.glow
    this.puffs.visible = this.bits.visible = on
    this.birds.visible = on && !l.short /* they are gone since the first one */
    if (!on) return
    const c = this.clouds
    c.update(w, p.glow)
    for (let i = 0; i < c.count; i++) {
      const a = c.look[i * 2],
        g = c.look[i * 2 + 1]
      this.put(
        this.puffs,
        i,
        c.at[i * 4],
        c.at[i * 4 + 1],
        c.at[i * 4 + 2],
        i,
        i * 2,
        0,
        Math.min(
          c.at[i * 4 + 3] * Math.min(1, a * 1.6),
          Math.max(0.01, this.room(c.at[i * 4], c.at[i * 4 + 1], c.at[i * 4 + 2])),
        ),
      )
      this.puffs.setColorAt(i, this.C.setRGB(0.93 + g * 0.3, 0.92 - g * 0.1, 0.9 - g * 0.45))
    }
    this.puffs.count = c.count
    this.puffs.visible = c.count > 0
    if (c.count) {
      sent(this.puffs.instanceMatrix, c.count * 16)
      sent(this.puffs.instanceColor!, c.count * 3)
    }
    let n = 0
    for (let i = 0; i < CONFETTI; i++)
      if (confetti(i, w, this.o)) {
        this.put(this.bits, i, this.o[0], this.o[1], this.o[2], this.o[3], this.o[3] * 0.7, i, 1)
        n = i + 1
      } else this.put(this.bits, i, 0, 0, -50, 0, 0, 0, 0)
    this.bits.count = n
    this.bits.visible = n > 0
    if (n) sent(this.bits.instanceMatrix, n * 16)
    if (!l.short)
      for (let i = 0; i < BIRDS; i++) {
        const here = bird(i, w, this.o)
        this.put(
          this.birds,
          i,
          this.o[0],
          this.o[1],
          this.o[2],
          0,
          0,
          this.o[4],
          here ? 0.8 : 0,
          here ? 0.8 * (w > 0.3 + (i % 4) * 0.15 ? 0.5 + this.o[3] : 0.15) : 0,
        )
      }
    sent(this.birds.instanceMatrix, BIRDS * 16)
  }
}
