import * as T from 'three'
import type { World } from '../sim/world.ts'
import type { Show } from '../show/show.ts'
import { centroid } from '../sim/geom.ts'
import { pulse } from '../show/beat.ts'
import type { SignCrane } from '../show/crane.ts'
import type { Tank } from '../show/tank.ts'
import { CACTI } from '../show/dino.ts'
import { box, join, paint } from './shapes.ts'
const DINO = [
  '..........######',
  '.........##.#####',
  '.........########',
  '.........########',
  '.........#####...',
  '.........#######.',
  '#.......#####....',
  '#......######....',
  '##...#########...',
  '###.########.#...',
  '############.....',
  '###########......',
  '.##########......',
  '..########.......',
  '...######........',
]
const pixels = (rows: string[], s: number, c: number, x0: number, z0: number): T.BufferGeometry => {
  const g: T.BufferGeometry[] = []
  rows.forEach((r, j) => {
    for (let i = 0; i < r.length; i++)
      if (r[i] === '#') {
        let n = 1
        while (r[i + n] === '#') n++
        g.push(box((i + n / 2) * s + x0, 0, z0 + (rows.length - j - 0.5) * s, n * s, s * 3, s, c))
        i += n
      }
  })
  return join(g)
}
/** Three simple own pictures side by side: a cat, a rocket, a gold cab. */
function pictures(): T.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = 2048
  c.height = 288
  const g = c.getContext('2d')!
  g.scale(2, 2)
  const D = (f: string, ...p: number[]): void => {
      g.fillStyle = f
      g.beginPath()
      for (let i = 0; i < p.length; i += 2) g.lineTo(p[i], p[i + 1])
      g.fill()
    },
    O = (f: string, x: number, y: number, r: number, s = r): void => {
      g.fillStyle = f
      g.beginPath()
      g.ellipse(x, y, r, s, 0, 0, 7)
      g.fill()
    }
  g.fillStyle = '#f7c65b'
  g.fillRect(0, 0, 256, 144)
  D('#5b4a42', 88, 62, 92, 20, 118, 44)
  D('#5b4a42', 168, 62, 164, 20, 138, 44)
  O('#5b4a42', 128, 84, 46, 42)
  O('#fff', 111, 78, 10)
  O('#fff', 145, 78, 10)
  O('#222', 113, 79, 5)
  O('#222', 143, 79, 5)
  O('#f08a8a', 128, 95, 5, 4)
  g.fillStyle = '#1d2b4f'
  g.fillRect(256, 0, 256, 144)
  for (let i = 0; i < 26; i++) O('#fff', 262 + ((i * 97) % 246), 6 + ((i * 53) % 132), 1.3)
  D('#ff8a2a', 372, 112, 396, 112, 384, 140)
  O('#dfe3e8', 384, 66, 16, 48)
  D('#c8321f', 369, 82, 352, 112, 372, 108)
  D('#c8321f', 399, 82, 416, 112, 396, 108)
  O('#5fb0e0', 384, 52, 7)
  g.fillStyle = '#9fd0dc'
  g.fillRect(512, 0, 256, 144)
  g.fillStyle = '#4b4743'
  g.fillRect(512, 104, 256, 40)
  D('#d9a32a', 556, 104, 554, 82, 590, 76, 620, 54, 660, 52, 706, 76, 726, 88, 726, 104)
  D('#23262b', 600, 76, 623, 59, 657, 57, 692, 76)
  O('#23262b', 588, 104, 14)
  O('#23262b', 694, 104, 14)
  // and what comes before every film
  g.fillStyle = '#1f5fd0'
  g.fillRect(768, 0, 256, 144)
  g.save()
  g.beginPath()
  g.rect(768, 0, 256, 144)
  g.clip()
  O('#f2a72e', 800, 100, 78)
  g.restore()
  g.fillStyle = '#fff'
  g.font = '700 32px "Helvetica Neue",Helvetica,Arial,sans-serif'
  g.textAlign = 'center'
  g.fillText('Ad 1 of 97', 902, 74)
  g.fillStyle = '#17191c'
  g.fillRect(926, 98, 88, 24)
  g.fillStyle = '#fff'
  g.font = '700 12px "Helvetica Neue",Helvetica,Arial,sans-serif'
  g.fillText('Skip in 59:59', 970, 114)
  g.fillStyle = '#ffffff66'
  g.fillRect(778, 131, 236, 4)
  g.fillStyle = '#e8372a'
  g.fillRect(778, 131, 22, 4)
  const t = new T.CanvasTexture(c)
  t.colorSpace = T.SRGBColorSpace
  t.anisotropy = 4
  return t
}
/** own short pictures in turn, for a big screen */
const FILM = (): T.ShaderMaterialParameters => ({
  side: T.DoubleSide,
  uniforms: {
    t: { value: pictures() },
    a: { value: 0 },
    b: { value: 1 },
    k: { value: 0 },
    /* 1 = the wall counts its picture from the top, as the finished models do */ down: { value: 0 },
  },
  vertexShader:
    'uniform float down; varying vec2 u; void main(){ u=vec2(uv.x,mix(uv.y,1.-uv.y,down)); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
  fragmentShader:
    'uniform sampler2D t; uniform float a,b,k; varying vec2 u; void main(){ gl_FragColor=mix(texture2D(t,vec2((a+u.x)/4.,u.y)),texture2D(t,vec2((b+u.x)/4.,u.y)),k);\n#include <colorspace_fragment>\n}',
})
/** Placeholder eggs, waves and dinosaur. Real files bring their own parts with the same names; only the movement stays. */
export class LivesView {
  readonly group = new T.Group()
  /** the film for a building's screen; a finished model shows it on its own part live_screen */ readonly films =
    new Map<string, T.ShaderMaterial>()
  /** only those without a finished model */ private eggs: World['eggs']
  private cup: T.InstancedMesh
  private lid: T.InstancedMesh
  private waves: { mesh: T.Mesh; k: number; bpm?: number }[] = []
  private show: Show
  private o = new Float64Array(2)
  private M = new T.Matrix4()
  private A = new T.Matrix4()
  private rest = -1
  private dinos: ({ body: T.Object3D; legs: T.Object3D[]; cacti: T.Object3D[] } | null)[] = []
  constructor(w: World, show: Show, mat: T.Material, real: (id: string) => boolean) {
    this.show = show
    const n = Math.max(
        1,
        (this.eggs = w.eggs.filter(e => !real(e.building))).reduce((a, e) => a + e.count, 0),
      ),
      prof = (a: number, b: number): T.Vector2[] =>
        Array.from({ length: 9 }, (_, i) => {
          const u = (a + ((b - a) * i) / 8) * Math.PI
          return new T.Vector2(
            Math.max(0.001, Math.sin(u) * 0.62 * (1 + 0.12 * Math.cos(u))),
            0.82 - Math.cos(u) * 0.82,
          )
        }),
      shell = (a: number, b: number, c: number, s: number): T.BufferGeometry =>
        paint(new T.LatheGeometry(prof(a, b), 18).rotateX(Math.PI / 2).scale(s, s, 1), c)
    this.cup = new T.InstancedMesh(
      join([shell(0, 0.52, 0xfaf4e6, 1), paint(new T.CircleGeometry(0.6, 18).translate(0, 0, 0.86), 0x5a3d28)]),
      mat,
      n,
    )
    this.lid = new T.InstancedMesh(join([shell(0.52, 1, 0xfaf4e6, 1), shell(0.52, 0.6, 0xf26522, 1.03)]), mat, n)
    for (const m of [this.cup, this.lid]) {
      m.frustumCulled = false
      m.visible = this.eggs.length > 0
      this.group.add(m)
    }
    for (const b of w.net.map.buildings)
      if (b.pulse && b.state !== 'free' && !real(b.id)) {
        const c = centroid(b.outline),
          r = Math.sqrt(Math.max(...b.outline.map(p => (p[0] - c[0]) ** 2 + (p[1] - c[1]) ** 2))) * 0.5
        for (let k = 0; k < (b.pulse.waves ?? 3); k++) {
          const m = new T.Mesh(
            new T.RingGeometry(r * (0.36 + k * 0.3), r * (0.5 + k * 0.3), 24, 1, Math.PI * 0.22, Math.PI * 0.56),
            new T.MeshBasicMaterial({ color: 0x1ed760, side: T.DoubleSide }),
          )
          m.name = `live_wave_${k + 1}`
          m.rotation.z = Math.PI / 4
          m.position.set(c[0] + r * 0.3, c[1] - r * 0.3, b.height + 0.75)
          this.group.add(m)
          this.waves.push({ mesh: m, k, bpm: b.pulse.bpm })
        }
      }
    for (const d of show.dinos) {
      if (real(d.building)) {
        this.dinos.push(null)
        continue
      }
      const g = new T.Group(),
        s = 0.42,
        grey = 0x535353,
        add = (name: string, q: T.BufferGeometry, to: T.Object3D = g): T.Mesh => {
          const m = new T.Mesh(q, mat)
          m.name = name
          to.add(m)
          return m
        }
      g.position.set(d.x, d.y, d.z)
      g.rotation.z = d.h
      add('track', box(0, 0, 0.06, d.long, 3, 0.12, 0xe9e4d8))
      const body = add('live_dino', pixels(DINO, s, grey, -7 * s, 2 * s))
      this.dinos.push({
        body,
        legs: [-3.6, 0.4].map((x, i) =>
          add(
            `live_leg_${i + 1}`,
            join([
              box(x * s + s, 0, s, s * 1.2, s * 2, s * 2, grey),
              box(x * s + s * 1.6, 0, s * 0.4, s * 2.2, s * 2, s * 0.8, grey),
            ]),
            body,
          ),
        ),
        cacti: Array.from({ length: CACTI }, (_, i) =>
          add(
            `live_cactus_${i + 1}`,
            join([
              box(0, 0, 1.1, 0.55, 0.55, 2.2, 0x4f7a4a),
              box(0.55, 0, 1.3, 0.35, 0.4, 0.9, 0x4f7a4a),
              box(-0.55, 0, 1.05, 0.35, 0.4, 0.8, 0x4f7a4a),
              box(0, 0, 1, 1.1, 0.35, 0.3, 0x4f7a4a),
            ]),
          ),
        ),
      })
      this.group.add(g)
    }
    this.campusParts(mat, real)
    for (const k of show.tanks)
      if (real(k.building)) this.tanks.push(null)
      else this.tankParts(k, mat)
    for (const k of show.cranes) if (!real(k.building)) this.craneParts(k, mat)
  }
  private tanks: ({ gauge: T.Object3D; truck: T.Object3D; hose: T.Object3D } | null)[] = []
  private signs: {
    k: SignCrane
    crane: T.Object3D
    sign: T.Object3D
    rope: T.Object3D
    letter: T.Object3D
    caret: T.Object3D
  }[] = []
  /** crane on the roof, its new sign, and a crooked letter and a blinking caret of the old one */
  private craneParts(k: SignCrane, mat: T.Material): void {
    const g = new T.Group(),
      yellow = 0xe0a81e,
      dark = 0x23262b,
      a = -Math.PI / 4
    g.position.set(k.x + 4, k.y - 4, k.high)
    g.rotation.z = -a
    const crane = new T.Group()
    crane.name = 'live_crane'
    crane.position.set(-9, 3, 0)
    crane.add(
      new T.Mesh(
        join([
          box(0, 0, 7, 0.7, 0.7, 14, yellow),
          box(4, 0, 13.6, 17, 0.55, 0.55, yellow),
          box(-3.6, 0, 13, 1.6, 1.2, 1.1, dark),
          box(0.6, 0, 12.6, 1.2, 1.1, 1.2, 0xf6f5f2),
        ]),
        mat,
      ),
    )
    const sign = new T.Group()
    sign.name = 'live_newsign'
    sign.position.set(9, 0, 0)
    const c = document.createElement('canvas')
    c.width = 512
    c.height = 128
    const x = c.getContext('2d')!
    x.fillStyle = '#f6f5f2'
    x.fillRect(0, 0, 512, 128)
    x.fillStyle = '#17191c'
    x.font = '700 78px "Helvetica Neue",Helvetica,Arial,sans-serif'
    x.textAlign = 'center'
    x.textBaseline = 'middle'
    x.fillText(k.text, 256, 68)
    const t = new T.CanvasTexture(c)
    t.colorSpace = T.SRGBColorSpace
    t.anisotropy = 4
    const face = new T.MeshBasicMaterial({ map: t }),
      front = new T.Mesh(new T.PlaneGeometry(8.6, 2.15).rotateX(Math.PI / 2).translate(0, -0.16, 1.2), face),
      behind = new T.Mesh(
        new T.PlaneGeometry(8.6, 2.15)
          .rotateX(Math.PI / 2)
          .rotateZ(Math.PI)
          .translate(0, 0.16, 1.2),
        face,
      )
    sign.add(front, behind, new T.Mesh(box(0, 0, 1.2, 8.8, 0.3, 2.3, dark), mat))
    const rope = new T.Mesh(join([box(-3, 0, 0.5, 0.07, 0.07, 1, dark), box(3, 0, 0.5, 0.07, 0.07, 1, dark)]), mat)
    sign.add(rope)
    crane.add(sign)
    g.add(crane)
    // the place the sign is meant for: the old word stands there, with a caret behind it
    const letter = new T.Mesh(box(0, 0, 0.8, 0.9, 0.3, 1.6, 0xf6f5f2), mat),
      caret = new T.Mesh(box(0, 0, 0.95, 0.22, 0.3, 1.9, 0xf54e00), mat)
    letter.name = 'live_letter'
    caret.name = 'live_caret'
    letter.position.set(3.2, 1.2, 0)
    caret.position.set(4.6, 1.2, 0)
    g.add(letter, caret)
    this.group.add(g)
    this.signs.push({ k, crane, sign, rope, letter, caret })
  }
  /** water tower and truck; where a real building brings live_gauge, only the numbers are used */
  private tankParts(k: Tank, mat: T.Material): void {
    const g = new T.Group(),
      white = 0xf1ece2,
      dark = 0x3a3f45,
      still: T.BufferGeometry[] = [
        paint(new T.CylinderGeometry(2.75, 2.75, 0.4, 28).rotateX(Math.PI / 2).translate(0, 0, 7), white),
        paint(new T.CylinderGeometry(0.3, 2.8, 1.5, 28).rotateX(Math.PI / 2).translate(0, 0, 13.05), 0x10a37f),
        paint(new T.CylinderGeometry(0.28, 0.28, 7, 10).rotateX(Math.PI / 2).translate(0, 0, 3.5), 0x9aa4ab),
      ]
    for (let i = 0; i < 4; i++) {
      const a = Math.PI / 4 + (i * Math.PI) / 2
      still.push(box(2 * Math.cos(a), 2 * Math.sin(a), 3.5, 0.35, 0.35, 7, white))
      still.push(box(2.62 * Math.cos(a), 2.62 * Math.sin(a), 9.8, 0.22, 0.22, 5.2, white))
    }
    g.position.set(k.x, k.y, k.z)
    g.add(new T.Mesh(join(still), mat))
    const gauge = new T.Mesh(
      paint(new T.CylinderGeometry(2.5, 2.5, 5, 28).rotateX(Math.PI / 2).translate(0, 0, 2.5), 0x2f9fe0),
      mat,
    )
    gauge.name = 'live_gauge'
    gauge.position.z = 7.2
    g.add(gauge)
    const back = new T.Mesh(
      new T.CylinderGeometry(2.6, 2.6, 5.1, 28, 1, true).rotateX(Math.PI / 2).translate(0, 0, 9.75),
      new T.MeshBasicMaterial({ color: 0xdff1f7, transparent: true, opacity: 0.3, depthWrite: false }),
    )
    back.renderOrder = 21
    g.add(back)
    this.group.add(g)
    const hose = new T.Mesh(
      join([box(0, 0.9, 3.6, 0.3, 0.3, 7.2, 0x2f6fae), box(0, 2.6, 1.3, 0.3, 3.6, 0.3, 0x2f6fae)]),
      mat,
    )
    hose.name = 'live_hose'
    hose.position.set(k.x, k.y + 1.7, k.z)
    this.group.add(hose)
    const truck = new T.Mesh(
      join([
        box(-0.7, 0, 1.75, 4.4, 1.9, 0.3, dark),
        paint(new T.CapsuleGeometry(1.05, 2.4, 6, 14).rotateZ(Math.PI / 2).translate(-0.8, 0, 2.1), 0x4fb0e0),
        box(2.35, 0, 1.35, 1.3, 2, 1.9, white),
        box(2.6, 0, 1.75, 0.9, 2.04, 0.7, dark),
        ...[-2.2, 0, 2.3].flatMap(x =>
          [-1, 1].map(s => paint(new T.CylinderGeometry(0.45, 0.45, 0.3, 12).translate(x, s * 0.92, 0.45), 0x1b1b1b)),
        ),
      ]),
      mat,
    )
    truck.name = 'live_truck'
    this.group.add(truck)
    this.tanks.push({ gauge, truck, hose })
  }
  private campus: ({ head: T.Object3D; arm: T.Object3D; star: T.Mesh } | null)[] = []
  /** Android-like figure, star and screen: the parts keep the names of the model. */
  private campusParts(mat: T.Material, real: (id: string) => boolean): void {
    for (const c of this.show.campuses) {
      const film = new T.ShaderMaterial(FILM())
      this.films.set(c.building, film)
      if (real(c.building)) {
        this.campus.push(null)
        continue
      }
      const g = new T.Group(),
        green = 0x8bc34a,
        add = (name: string, q: T.BufferGeometry, to: T.Object3D = g): T.Mesh => {
          const m = new T.Mesh(q, mat)
          m.name = name
          to.add(m)
          return m
        },
        pill = (r: number, l: number): T.BufferGeometry =>
          paint(new T.CapsuleGeometry(r, l, 4, 12).rotateX(Math.PI / 2), green),
        F = c.figure
      g.position.set(F[0], F[1], F[2])
      g.rotation.z = F[3]
      add(
        'body',
        join([
          paint(new T.CylinderGeometry(2, 2, 4, 20).rotateX(Math.PI / 2).translate(0, 0, 3.6), green),
          pill(0.6, 1.6).translate(0, 0.9, 1),
          pill(0.6, 1.6).translate(0, -0.9, 1),
          pill(0.55, 2.4).translate(0, -2.75, 3.9),
        ]),
      )
      const arm = add('live_arm', pill(0.55, 2.4).translate(0, 0, -1.3))
      arm.position.set(0, 2.75, 5.2)
      const head = add(
        'live_head',
        join([
          paint(new T.SphereGeometry(2, 20, 8, 0, Math.PI * 2, 0, Math.PI / 2).rotateX(Math.PI / 2), green),
          paint(new T.CircleGeometry(2, 20).rotateX(Math.PI), green),
          box(1.72, 0.7, 0.85, 0.3, 0.34, 0.34, 0xffffff),
          box(1.72, -0.7, 0.85, 0.3, 0.34, 0.34, 0xffffff),
          box(0, 1, 2, 0.14, 0.14, 1.4, green),
          box(0, -1, 2, 0.14, 0.14, 1.4, green),
        ]),
      )
      head.position.z = 5.9
      this.group.add(g)
      const S = new T.Shape()
      for (let i = 0; i < 4; i++) {
        const a = (i * Math.PI) / 2,
          b = a + Math.PI / 4
        if (!i) S.moveTo(3.4, 0)
        S.quadraticCurveTo(
          Math.cos(b) * 0.8,
          Math.sin(b) * 0.8,
          Math.cos(a + Math.PI / 2) * 3.4,
          Math.sin(a + Math.PI / 2) * 3.4,
        )
      }
      const star = new T.Mesh(
        new T.ExtrudeGeometry(S, { depth: 0.9, bevelEnabled: false }).translate(0, 0, -0.45).rotateX(Math.PI / 2),
        new T.MeshBasicMaterial({ color: 0x4a7dff }),
      )
      star.name = 'live_star'
      star.position.set(...c.star)
      this.group.add(star)
      const W = c.screen,
        screen = film,
        wall = new T.Mesh(new T.PlaneGeometry(10.6, 6).rotateX(Math.PI / 2).rotateZ(Math.PI / 2), screen),
        back = new T.Mesh(box(-0.25, 0, 0, 0.4, 11.2, 6.6, 0x22252a), mat)
      wall.name = 'live_screen_wall'
      for (const m of [wall, back]) {
        m.position.set(W[0], W[1], W[2] + 4.2)
        m.rotation.z = W[3]
        this.group.add(m)
      }
      this.campus.push({ head, arm, star })
    }
  }
  private hold: { g: T.Group; at: T.Vector3; r: number }[] | null = null
  /** Shows only the things that are in the picture and big enough to be made out. */
  cull(
    see: (x: number, y: number, z: number, r: number) => boolean,
    dots: ((x: number, y: number) => number) | null = null,
  ): void {
    if (!this.hold) {
      const b = new T.Box3()
      this.hold = []
      for (const c of [...this.group.children]) {
        if (c === this.cup || c === this.lid) continue
        b.setFromObject(c)
        const g = new T.Group(),
          at = b.getCenter(new T.Vector3()),
          r = b.isEmpty() ? 1 : b.getSize(new T.Vector3()).length() / 2
        g.add(c)
        this.group.add(g)
        this.hold.push({ g, at, r })
      }
    }
    for (const h of this.hold) h.g.visible = see(h.at.x, h.at.y, h.at.z, h.r + 1)
    // the little parts of the dinosaur game are drawn only where they are more than a few dots big
    if (dots)
      this.show.dinos.forEach((d, i) => {
        const v = this.dinos[i]
        if (!v) return
        const fine = dots(d.x, d.y) > 4
        for (const l of v.legs) l.visible = fine
        if (!fine) for (const c of v.cacti) c.visible = false
      })
  }
  update(t: number, shown: boolean): void {
    this.group.visible = shown
    if (!shown) return
    for (const w of this.waves) {
      const p = pulse(t, w.k, w.bpm)
      w.mesh.scale.setScalar(1 + 0.1 * p)
      ;(w.mesh.material as T.MeshBasicMaterial).color.setRGB(0.012 + 0.05 * p, 0.45 + 0.4 * p, 0.1 + 0.12 * p)
    }
    this.show.dinos.forEach((d, i) => {
      const v = this.dinos[i]
      d.at(t)
      if (!v) return
      v.body.position.z = 0.12 + d.up
      for (let k = 0; k < 2; k++) v.legs[k].position.z = d.leg === 2 || d.leg === k ? 0 : 0.5
      for (let k = 0; k < CACTI; k++) {
        const c = v.cacti[k]
        c.position.x = d.cactus[k * 2]
        c.scale.setScalar(Math.max(0.001, d.cactus[k * 2 + 1]))
        c.visible = d.cactus[k * 2 + 1] > 0.02
      }
    })
    this.show.campuses.forEach((c, i) => {
      const U = this.films.get(c.building)!.uniforms
      U.a.value = (c.now + 3) % 4
      U.b.value = (c.next + 3) % 4
      U.k.value = c.mix
      const v = this.campus[i]
      if (!v) return
      v.head.rotation.z = c.head
      v.arm.rotation.x = c.arm * 2.55 + c.swing
      v.star.rotation.z = c.starTurn
      ;(v.star.material as T.MeshBasicMaterial).color.setRGB(0.1 + 0.25 * c.glow, 0.25 + 0.3 * c.glow, 0.95)
    })
    for (const { k, crane, sign, rope, letter, caret } of this.signs) {
      k.at(t)
      crane.rotation.z = k.turn
      sign.position.z = k.up
      sign.rotation.y = k.sway
      rope.position.z = 2.35
      rope.scale.z = Math.max(0.1, 13.4 - k.up - 2.35)
      letter.rotation.y = k.letter * 0.22
      caret.visible = k.caret
    }
    this.show.tanks.forEach((k, i) => {
      const v = this.tanks[i]
      if (!v) return
      k.at(t)
      v.gauge.scale.z = Math.max(0.01, k.level)
      v.hose.visible = k.hose > 0
      v.hose.scale.setScalar(Math.max(0.01, k.hose))
      v.truck.visible = k.seen > 0
      v.truck.scale.setScalar(Math.max(0.01, k.seen))
      v.truck.position.set(k.tx, k.ty, 0)
      v.truck.rotation.z = k.th
    })
    let i = 0,
      busy = 0
    if (!this.eggs.length) return
    for (const e of this.eggs) busy += e.which * 1000 + (t - e.since < 8 ? t : 0)
    if (busy === this.rest) return
    this.rest = busy // nothing opens: nothing to send
    for (const e of this.eggs)
      for (let k = 0; k < e.count; k++, i++) {
        e.pose(k, t, this.o)
        this.M.makeRotationZ(e.at[k * 3 + 2]).setPosition(e.at[k * 3], e.at[k * 3 + 1], 0.02)
        this.A.makeRotationX(this.o[0])
        this.M.multiply(this.A)
        this.cup.setMatrixAt(i, this.M)
        this.A.makeTranslation(-0.6, 0, 0.87)
        this.M.multiply(this.A)
        this.A.makeRotationY(-this.o[1] * 1.9)
        this.M.multiply(this.A)
        this.A.makeTranslation(0.6, 0, -0.87)
        this.M.multiply(this.A)
        this.lid.setMatrixAt(i, this.M)
      }
    this.cup.instanceMatrix.needsUpdate = this.lid.instanceMatrix.needsUpdate = true
  }
}
