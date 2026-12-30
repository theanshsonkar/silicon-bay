import { Trucks } from './trucks.ts'
import { sent } from './sent.ts'
import { Fade } from './fade.ts'
import { Rides } from './rides.ts'
import type { BuildingDef, P2 } from '../sim/mapformat.ts'
import * as T from 'three'
import type { World } from '../sim/world.ts'
import { EL, PLANE, type Rig } from '../cam/rig.ts'
import { centroid, clamp, project, wrap } from '../sim/geom.ts'
import { AWAY } from '../sim/charger.ts'
import { deckHalf, LOOP } from '../sim/net.ts'
import { GONE, KINDS } from '../sim/traffic.ts'
import { GLIDE, LEAVE, P, PARTS, READY, STAND, TITLE_TO } from '../show/growth.ts'
import { Districts } from '../show/districts.ts'
import { MOST } from '../show/flock.ts'
import BIRD from './bird.json'
import type { Screen } from '../show/screen.ts'
import type { Show } from '../show/show.ts'
import { finish, growing, growTime } from './growing.ts'
import { house } from './house.ts'
import { CommitWall } from './wall.ts'
import { ChargingView } from './charging.ts'
import { Feed } from './feed.ts'
import { ease } from '../cam/board.ts'
import { daylight, FRONT, Model } from './model.ts'
import { Reals, SMALL } from './real.ts'
import { has, shape } from '../models.ts'
import { Folk } from './folk.ts'
import { Letters } from './letters.ts'
import { Park } from '../show/park.ts'
import { Scenes } from './scenes.ts'
import { LivesView } from './lives.ts'
import { Panel } from './panel.ts'
import { Lights } from './lights.ts'
import { PadView } from './pad.ts'
import { Labels, type Name } from './labels.ts'
import { SEAT } from '../cam/seat.ts'
import { bridge, spans } from './bridge.ts'
import { block, box, cab, join, strip } from './shapes.ts'
import { Ground, LAWN, sky, WET } from './ground.ts'
import { fill, outlines } from './outline.ts'
import { Tilt } from './tilt.ts'
import { Forest } from './forest.ts'
import { FILL, KIT, SUN } from './look.ts'
import { pause, step, counted, far, mark } from '../late.ts'
import { alone } from './unpack.ts'
import { NOTES as LAYER } from '../layer/layer.ts'
import { baked, footTop, head, roadTop } from '../blocks.ts'
import { Blocks, CABIN, HERE } from './blocks.ts'
import { Around } from './around.ts'
import { PHONE } from './steps.ts'
import { Frame } from './frame.ts'
import { Kept, type Cut, INNER } from '../layer/kept.ts'

/** Shows the city with simple placeholder shapes. Reads the simulation, never changes it: another picture side (rendered pictures or baked light) can take its place. */
/** triangles in one picture, all together: near the ground, and from above, where all the companies are to be seen */ const ROOM = 238_000,
  ABOVE = 460_000,
  /** the finished models that are not baked yet always get this much, the baked city gives way (its ease) */ SHARE = 70_000
/** The light measured for a moving part. Where the measuring point lay inside the thing itself (the ghost of Snapchat, Duolingo's head) hardly any came in: it gets at least what a shaded place in the open has. */
const airy = (l: number[] | null): number[] | null => {
  if (!l) return l
  const more = Math.max(0, 0.36 - (0.3 * l[0] + 0.6 * l[1] + 0.1 * l[2]))
  return more ? [l[0] + more, l[1] + more * 0.95, l[2] + more * 0.86] : l
}
const COL = { road: KIT.road, walk: KIT.walk, line: KIT.line },
  FAR = 260,
  HIGH = 60
/** where the founders run behind the money, metres from its middle */ const BEHIND = [
    [-1.9, -0.5],
    [-3, 0.14],
  ] as const,
  /** height of the shadow: car, truck, coach, robotaxi, money, scooter */ TALL = [1, 1.6, 1.95, 1.15, 1.6, 0.95]
/** the colours of the ordinary cars: calm, so that the city and the special ones stand out */ const CARS = [
    0xe8e5dd, 0x93a5ae, 0xc6bda8, 0x5c6f7b, 0xa9b39e, 0xb4796a, 0x474f57, 0xd2c08d,
  ],
  CLOTHES = [KIT.red, KIT.blue, KIT.yellow, KIT.teal, KIT.white, KIT.pink, 0xee8a1f, KIT.ink]
/** The entry of a building with its lowest real body instead of the whole plot. */
const solidPart = (q: BuildingDef): BuildingDef => {
  const b = q.body?.[0]
  return b
    ? {
        ...q,
        height: b.top,
        outline: (
          [
            [-1, -1],
            [1, -1],
            [1, 1],
            [-1, 1],
          ] as const
        ).map(([u, v]) => [b.at[0] + (u * b.size[0]) / 2, b.at[1] + (v * b.size[1]) / 2] as P2),
      }
    : q
}
/** what a metre to the back, and a metre up, are in the picture from above */ const SLOPE = Math.sin(EL),
  RISE = Math.cos(EL)
/** second of the opening from which the finished part of the growing city is kept : before it, light that comes with the green still changes everywhere */ const SETTLE = 4.5,
  /** how much finer than the last picture of the opening the squares under the growing city are (the camera is nearer by 25 % at second 4.5) */ FINE = 1.25
export class Stage {
  readonly gl: T.WebGLRenderer
  readonly scene = new T.Scene()
  readonly districts: Districts
  readonly pads: { view: PadView; site: number }[] = []
  readonly walls = new Map<string, CommitWall>()
  private poked = 0
  private flat = new T.OrthographicCamera(-1, 1, 1, -1, 20, 900)
  private lens = new T.PerspectiveCamera(50, 1, 0.12, 1100)
  readonly world: World
  private rig: Rig
  private show: Show
  private plain = new T.MeshLambertMaterial({ vertexColors: true })
  private grown = growing(this.plain)
  private houses: T.Mesh[] = []
  private growingNow = true
  private siteOf: Int32Array
  private G = new Float32Array(PARTS)
  private cars: T.InstancedMesh[]
  private slot: Int32Array
  readonly trucks: Trucks | null = null
  /** the ordinary cars and the rides */ readonly rides: Rides | null = null
  private ridesAt = 0
  private folk: Folk
  private scenes: Scenes
  private letters: Letters
  private shade: T.InstancedMesh
  readonly tilt = new Tilt()
  readonly fade = new Fade()
  private dark = 0
  private air = sky()
  readonly forest: Forest
  readonly ground: Ground
  private baked = -1
  private built = false
  readonly cab = new T.Group()
  readonly body = new T.Group()
  readonly reals: Reals
  readonly feed: Feed
  private golds: ReturnType<Model['many']> | null = null
  private real: Model | null = null
  private charging: ChargingView[] = []
  private rest = 110_000
  private rolled = 0
  private within = false
  private steer = 0
  private last = new Float64Array(3)
  private doors: T.Mesh[] = []
  private panes: T.Mesh[] = []
  private cranes: T.InstancedMesh
  private blue: T.InstancedMesh
  private flap: T.InstancedBufferAttribute
  /** the baked city, as far as it is there */ readonly blocks: Blocks | null = null
  private free = true
  /** only for measuring: real points of the screen per point of the page */ screen = 0
  /** paint of everything that moves */ private alive: T.MeshLambertMaterial = this.plain
  readonly frame: Frame
  readonly panel: Panel
  readonly lights: Lights
  private lives: LivesView
  private gameOver = -1
  private labels: Labels
  /** half width of every roof */ private roof: number[] = []
  private nameOf: { i: number; label: number }[] = []
  private sun: T.DirectionalLight
  private sky: T.HemisphereLight
  private fog = new T.Fog(0xe9ddcb, FAR, 1000)
  private M = new T.Matrix4()
  private M1 = new T.Matrix4()
  private M2 = new T.Matrix4()
  private Q = new T.Quaternion()
  private V = new T.Vector3()
  private S = new T.Vector3()
  private E = new T.Euler()
  private tint = new T.Color()
  w = 1
  h = 1
  /** what the last picture cost */ calls = 0
  triangles = 0
  constructor(
    canvas: HTMLCanvasElement,
    world: World,
    rig: Rig,
    show: Show,
    screen: Screen,
    keep = false,
    /** values per point, strips of the picture; null: by itself, from above 4 and 2, on the road 2 and 1 */ smooth:
      number[] | null = null,
  ) {
    this.world = world
    this.rig = rig
    this.show = show
    const N = world.net,
      m = N.map,
      B = m.buildings,
      vc = this.plain,
      tint = this.tint
    this.gl = new T.WebGLRenderer({
      canvas,
      antialias: false,
      depth: false,
      stencil: false,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: keep,
    })
    this.gl.setClearColor(0xe9ddcb)
    this.gl.toneMapping = T.CustomToneMapping
    this.scene.fog = this.fog
    this.frame = new Frame(this.gl, smooth?.[0] ?? 4)
    this.free = !smooth
    if (head) {
      this.blocks = new Blocks(this.gl, world, rig)
      rig.top = roadTop
      this.alive = this.blocks.lit(new T.MeshLambertMaterial({ vertexColors: true }))
    }
    const alive = this.alive,
      hidden = (x: number, y: number): boolean => this.blocks !== null && baked(x, y)
    this.sky = new T.HemisphereLight(0, 0, 1)
    this.sky.color.setRGB(...FILL.up)
    this.sky.groundColor.setRGB(...FILL.down)
    this.sun = new T.DirectionalLight(0, SUN.power)
    this.sun.color.setRGB(...SUN.colour)
    this.sun.position.set(...SUN.to).multiplyScalar(100)
    this.scene.add(this.sky, this.sun)
    // decks of raised roads without a model of their own have a height; everything else is one flat painting
    const deck = (g: T.BufferGeometry, c: number): void => {
      const q = new T.Mesh(
        g,
        new T.MeshLambertMaterial({
          color: c,
          side: T.DoubleSide,
          polygonOffset: c === COL.line,
          polygonOffsetFactor: -2,
          polygonOffsetUnits: -4,
        }),
      )
      q.renderOrder = 5
      q.matrixAutoUpdate = false
      this.scene.add(q)
    }
    // ground: bigger than the city, so that no edge shows from the seat
    let a = 1e9,
      b = 1e9,
      c = -1e9,
      d = -1e9
    for (const p of m.area) {
      a = Math.min(a, p[0])
      b = Math.min(b, p[1])
      c = Math.max(c, p[0])
      d = Math.max(d, p[1])
    }
    let u0 = 1e9,
      v0 = 1e9,
      u1 = -1e9,
      v1 = -1e9
    for (const q of B)
      for (const p of q.outline) {
        u0 = Math.min(u0, p[0])
        v0 = Math.min(v0, p[1])
        u1 = Math.max(u1, p[0])
        v1 = Math.max(v1, p[1])
      }
    const mid = [(u0 + u1) / 2, (v0 + v1) / 2],
      half = Math.max(u1 - u0, v1 - v0) / 2 + 45,
      G = (this.ground = new Ground(
        [mid[0] - half, mid[1] - half, mid[0] + half, mid[1] + half],
        this.blocks?.mask([mid[0] - half, mid[1] - half, mid[0] + half, mid[1] + half], 1024) ?? null,
      ))
    G.shape(
      [
        [a - 800, b - 800],
        [c + 800, b - 800],
        [c + 800, d + 800],
        [a - 800, d + 800],
      ],
      KIT.lawn,
      LAWN,
    )
    for (const w of m.water) G.shape(w, KIT.water, WET)
    const decks = spans(N),
      onDeck = new Map(decks.map(q => [q.road, q])),
      skip = (p: number, x: number, y: number): boolean => {
        const q = p >= 0 ? onDeck.get(N.pieces[p].road) : undefined
        if (!q) return false
        const [s, o] = project(N.roads[q.road].line, x, y),
          e = Math.min(s - q.from, q.to - s)
        return e > 1.5 && (e > 4 || Math.abs(o) < deckHalf(N.roads[q.road], s, Math.sign(o)) - 0.3)
      }
    for (const b of B) if (has(b.id, 'far') || has(b.id, 'tiny')) G.shape(b.outline, KIT.plaza) // the real buildings bring no ground of their own
    const skipEnds = (q: { road: number; from: number; to: number }, x: number, y: number): boolean => {
      const s = project(N.roads[q.road].line, x, y)[0]
      return s < q.from || s > q.to
    }
    const net = {
      d: Float32Array.from(N.field.d),
      w: N.field.w,
      h: N.field.h,
      x0: N.field.x0,
      y0: N.field.y0,
      cell: N.field.cell,
    }
    for (let j = 0, k = 0; j < net.h; j++)
      for (let i = 0; i < net.w; i++, k++)
        if (
          !i ||
          !j ||
          i === net.w - 1 ||
          j === net.h - 1 ||
          skip(N.field.piece[k], net.x0 + i * net.cell, net.y0 + j * net.cell)
        )
          net.d[k] = -99
    for (const [edge, c] of [
      [-m.defaults.walk, KIT.walk],
      [-0.16, KIT.kerb],
      [0, KIT.road],
      [0.34, KIT.line],
      [0.46, KIT.road],
    ] as const)
      G.put(fill(outlines(net, edge, 0.015)), c)
    /** is this raised road drawn by a real model? Then nothing here draws it too */ const own = (q: {
      road: number
      from: number
      to: number
    }): boolean => {
      const l = N.roads[q.road].line,
        k = Math.round((q.from + q.to) / 2 / l.step)
      return (
        hidden(l.x[k], l.y[k]) ||
        (m.things ?? []).some(t => has(t.id, 'tiny') && Math.hypot(t.at[0] - l.x[k], t.at[1] - l.y[k]) < 12)
      )
    }
    for (const q of decks) {
      if (own(q)) continue
      const d = bridge(N, q),
        l = N.roads[q.road].line,
        red = 0xb5402c,
        g = [...d.rail, ...d.slab]
      deck(d.road, COL.road)
      if (d.walk.length) deck(join(d.walk), COL.walk)
      for (let s = q.from + 14; s < q.to - 13; s += 14) {
        const k = Math.round(s / l.step),
          z = l.z[k]
        if (z > 1.5) {
          const q = box(l.x[k], l.y[k], z / 2 - 0.35, 1.2, 1.2, z - 0.5, red)
          q.deleteAttribute('color')
          g.push(q)
        }
      }
      deck(join(g), red)
    }
    for (const z of N.zebras) {
      const w = z.def.width / 2
      for (let s = 0.5; s < z.line.len - 0.5; s += 1)
        if (N.field.at(z.line.x[Math.round(s / z.line.step)], z.line.y[Math.round(s / z.line.step)]) > 0.2)
          G.geometry(strip(z.line, s, s + 0.5, -w, w, 0, 1), KIT.line)
    }
    const dash: T.BufferGeometry[] = []
    for (const e of N.edges)
      for (let s = e.trimA; s < e.line.len - e.trimB - 2; s += 5) {
        const q = onDeck.get(e.road),
          k = Math.round((s + 1.1) / e.line.step),
          up = q !== undefined && !skipEnds(q, e.line.x[k], e.line.y[k])
        if (up && own(q!)) continue
        const g = strip(e.line, s, s + 2.2, -0.08, 0.08, up ? 0.004 : 0, 0.55)
        if (up) dash.push(g)
        else G.geometry(g, KIT.line)
      }
    if (dash.length) deck(join(dash), COL.line)
    G.done()
    this.scene.add(this.air, G.mesh, G.deep)
    this.districts = new Districts(N, B)
    const at = new Map(show.growth.sites.map((s, i) => [s.building, i]))
    this.siteOf = Int32Array.from(B, q => at.get(q.id) ?? 0)
    this.cranes = new T.InstancedMesh(
      join([
        box(0, 0, 0.5, 0.5, 0.5, 1, 0xe0a81e),
        box(3.5, 0, 0.97, 11, 0.4, 0.03, 0xe0a81e),
        box(-2.4, 0, 0.955, 1.5, 0.8, 0.06, 0x55504a),
      ]),
      alive,
      40,
    )
    this.cranes.count = 0
    this.cranes.frustumCulled = false
    this.scene.add(this.cranes)
    // cars, people, trees
    /** where a road leaves the city, its cars come and go softly */ const N0 = world.net,
      ends = Array.from({ length: N0.links }, (_, l) => l)
        .filter(l => N0.kind[l] === LOOP && !N0.open.has(l))
        .map(l => {
          const a = N0.lines[N0.fromLane[l]],
            b = N0.lines[N0.toLane[l]]
          return new T.Vector2((a.x[a.n - 1] + b.x[0]) / 2, (a.y[a.n - 1] + b.y[0]) / 2)
        }),
      ENDS: Record<string, number> = ends.length && this.blocks ? { ENDS: ends.length } : {}
    HERE.cEnds.value = ends
    this.softly = ENDS
    this.ends = ends
    /** one material for one thing or for many: shared, three.js would change its program in every picture */ const crowd =
        this.blocks
          ? this.blocks.lit(Object.assign(new T.MeshLambertMaterial({ vertexColors: true }), { defines: ENDS }))
          : alive.clone(),
      many = (g: T.BufferGeometry, n: number, mat: T.Material = crowd): T.InstancedMesh => {
        const q = new T.InstancedMesh(g, mat, n)
        q.frustumCulled = false
        q.instanceMatrix.setUsage(T.DynamicDrawUsage)
        q.setColorAt(0, tint.set(0xffffff))
        q.instanceColor!.setUsage(T.DynamicDrawUsage)
        q.count = 0
        this.scene.add(q)
        return q
      }
    this.charging = world.chargers.map(c => new ChargingView(c, alive, has('chargers', 'far')))
    for (const c of this.charging) {
      c.group.name = 'charging'
      this.scene.add(c.group)
    }
    /* one simple shape, only for as long as the real ones are not here (rides.ts) */ this.cars = [
      many(block(2.15, 0.9), world.traffic.n + 24),
    ]
    this.cars.forEach((q, i) => {
      q.name = `cars ${i + 1}`
    })
    this.slot = new Int32Array(this.cars.length)
    if (this.blocks) {
      this.trucks = new Trucks(this.scene, m => this.blocks!.lit(m), ENDS)
      this.rides = new Rides(this.scene, world.traffic.n + 24, m => this.blocks!.lit(m), ENDS)
    }
    const park = new Park(world.net)
    this.scenes = new Scenes(this.scene, show.stories, alive)
    this.folk = new Folk(
      this.scene,
      world.people.count + this.scenes.people,
      park.benches.reduce((n, b) => n + b.sits.length, 0),
    )
    this.blocks?.lit(this.folk.near.material as T.Material)
    this.letters = new Letters(
      this.scene,
      park,
      show.growth,
      this.grown,
      this.plain,
      !!park.letters.length && hidden(...centroid(park.letters[0].outline)),
    )
    this.folk.foot = (x, y, z) => {
      if (this.low) this.blocks?.person(x, y, z)
      if (this.dark < this.shade.instanceMatrix.count) {
        this.M.makeScale(0.36, 0.36, 1).setPosition(x + 0.1, y + 0.06, z)
        this.shade.setMatrixAt(this.dark++, this.M)
      }
    }
    // a soft dark patch under every car, so that it stands on the road
    this.shade = new T.InstancedMesh(
      new T.PlaneGeometry(2.7, 2.7).translate(0, 0, 0.025),
      new T.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -4,
        polygonOffsetUnits: -4,
        vertexShader:
          'varying vec2 k; void main(){ k=position.xy/1.35; gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.); }',
        fragmentShader:
          'varying vec2 k; void main(){ vec2 q=max(vec2(0.),abs(k)-.5)/.5; float a=1.-min(1.,length(q)); gl_FragColor=vec4(.02,.02,.03,.8*a*a*(3.-2.*a)); }',
      }),
      world.traffic.n + 24 + world.people.count + this.scenes.people + 60,
    )
    this.shade.name = 'patches'
    this.shade.frustumCulled = false
    this.shade.renderOrder = 6
    this.shade.instanceMatrix.setUsage(T.DynamicDrawUsage)
    this.scene.add(this.shade)
    this.forest = new Forest(this.scene, this.blocks ? m.trees.filter(t => !baked(t.at[0], t.at[1])) : m.trees, vc)
    // real buildings and the real cab, where the files are there
    const env = daylight(this.gl)
    this.feed = new Feed(this.gl)
    const lit = this.blocks
    this.reals = new Reals(
      world,
      show,
      env,
      this.scene,
      this.feed,
      lit
        ? id => ({
            lit: m => lit.lit(m),
            own: n =>
              airy(
                lit.layer.livePart(id, n) ??
                  lit.layer.livePart(id, n.replace(/\.\d+$/, '')) ??
                  lit.layer.livePart(
                    id,
                    n + '.001',
                  ) /* several with one name: Blender counts them live_x, live_x.001, ... */ ??
                  lit.layer.livePart(
                    id,
                    n.replace(/_(\d)$/, (_, d) => (+d > 1 ? '.00' + (+d - 1) : '')),
                  ),
              ),
          })
        : null,
    )
    this.scene.add(this.cab)
    this.cab.add(this.body)
    this.panel = new Panel(world, screen)
    this.lights = new Lights(world)
    this.cab.add(this.lights.shine)
    if (has('cab', 'ride'))
      this.real = new Model(
        'cab',
        daylight(this.gl, true),
        this.feed,
        null,
        lit ? { lit: m => lit.lit(m), own: () => null, cab: true } : null,
      )
    else this.dummy(vc)
    this.lives = new LivesView(world, show, alive, id => !!this.reals.of(id) && !shape(id))
    this.lives.group.name = 'lives'
    this.reals.films = this.lives.films
    this.scene.add(this.lives.group)
    // blue birds: one mesh, the wings beat in the shader
    const bird = new T.BufferGeometry(),
      side = new Float32Array(BIRD.w)
    bird.setAttribute(
      'position',
      new T.BufferAttribute(
        Float32Array.from(BIRD.p, v => v / 100),
        3,
      ),
    )
    bird.setAttribute('color', new T.BufferAttribute(Uint8Array.from(BIRD.c), 3, true))
    bird.setAttribute('wing', new T.BufferAttribute(side, 1))
    bird.computeVertexNormals()
    this.flap = new T.InstancedBufferAttribute(new Float32Array(MOST * 2), 2)
    this.flap.setUsage(T.DynamicDrawUsage)
    bird.setAttribute('flap', this.flap)
    // the wings turn about the shoulders; a bird that sits lays them back along its body
    const J = BIRD.joint[1],
      blue = new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide })
    blue.onBeforeCompile = s => {
      s.vertexShader = s.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec2 flap; attribute float wing;')
        .replace(
          '#include <begin_vertex>',
          `vec3 transformed=position; if(wing!=0.){ vec3 q=transformed-vec3(${J[1].toFixed(3)},wing*${J[2].toFixed(3)},${J[3].toFixed(3)}); float a=wing*sin(flap.x)*.85*flap.y, c=cos(a), s=sin(a); q.yz=vec2(c*q.y-s*q.z,s*q.y+c*q.z); float f=min(1.,flap.y*6.); vec3 h=vec3(-abs(q.y)*.75+q.x*.4,wing*.05+q.y*.08,q.z-abs(q.y)*.12); transformed=mix(h,q,f)+vec3(${J[1].toFixed(3)},wing*${J[2].toFixed(3)},${J[3].toFixed(3)}); }`,
        )
    }
    this.blue = many(bird, MOST, this.blocks?.lit(blue) ?? blue)
    // names and bubbles
    const names: Name[] = []
    B.forEach((q, i) => {
      if ((q.kind === 'company' || q.kind === 'garage') && q.name) {
        const light = q.kind === 'garage' || q.state === 'free'
        this.nameOf.push({ i, label: names.length })
        this.tone.push(0)
        names.push({ text: q.name, back: light ? '#f7efe2' : '#2b2622', ink: light ? '#2b2622' : '#fffdf8' })
      }
    })
    if (show.dinos.length) {
      this.gameOver = names.length
      names.push({ text: 'GAME OVER', back: '#f7f7f7', ink: '#535353' })
    }
    this.roof = B.map(q => {
      let a = 1e9,
        b = 1e9,
        c = -1e9,
        d = -1e9
      for (const p of q.outline) {
        a = Math.min(a, p[0])
        c = Math.max(c, p[0])
        b = Math.min(b, p[1])
        d = Math.max(d, p[1])
      }
      return Math.hypot(c - a, d - b) * 0.42
    })
    this.labels = new Labels(
      names,
      [...show.chimneys.labels, ...show.stories.labels],
      names.length + show.chimneys.max + show.stories.list.reduce((n, q) => n + q.signs.length, 0) + 4,
    )
    this.scene.add(this.labels.mesh)
  }
  /** the city can be looked at from the road */ get whole(): boolean {
    return !this.blocks || (this.blocks.whole && !this.blocks.layer.early)
  }
  /** Unpacks what the first picture needs. */
  async first(road: boolean, intro = false): Promise<void> {
    const r = this.real
    await this.blocks?.first(
      this.show.growth,
      i => `filler-${i}`,
      road,
      road || !intro ? null : r => this.rig.enters(r),
    )
    if (LAYER.some(n => /^(Error: )?unpacker/.test(n))) alone()
    step('companies and cab')
    await counted(0.62, 0.8, [
      ...this.reals.list.map(q => q.model.ask(SMALL(q.id))),
      Promise.resolve(r?.ask('ride')),
      Promise.resolve(r?.ask('small')),
    ])
    this.feed.step(true)
    if (this.blocks && !this.plainParts) {
      const c = this.reals.gather(m => this.blocks!.lit(m))
      if (c) this.scene.add(c.mesh)
    }
    this.blocks?.go()
    if (this.blocks) this.reals.steps(n => this.blocks!.layer.lastOf(n))
    this.reals.opening(true)
    if (r) {
      this.body.add(r.root)
      this.golds = r.many('small', this.world.traffic.n + 24, this.scene, this.softly)
      for (const l of ['ride', 'small'] as const) {
        const m = r.piece(l, 'screen')
        if (m) m.material = this.panel.material
      }
      r.show('ride')
    }
    const at = new Map(this.show.growth.sites.map((s, i) => [s.building, i]))
    for (const l of this.show.launches) {
      const view = new PadView(l, this.reals.of(l.building))
      view.group.name = 'pad'
      this.scene.add(view.group)
      this.pads.push({ view, site: at.get(l.building) ?? 0 })
    }
  }
  /** a simple cab as long as there is no file */
  private dummy(vc: T.Material): void {
    const C = cab()
    this.body.add(new T.Mesh(C.body, vc))
    for (const s of [1, -1]) {
      const flip = (o: T.BufferGeometry): T.BufferGeometry => {
          const g = o.index ? o.toNonIndexed() : o.clone()
          if (s < 0) {
            g.scale(1, -1, 1)
            const p = g.attributes.position.array as Float32Array
            for (let i = 0; i < p.length; i += 9)
              for (let k = 0; k < 3; k++) {
                const x = p[i + 3 + k]
                p[i + 3 + k] = p[i + 6 + k]
                p[i + 6 + k] = x
              }
            g.computeVertexNormals()
          }
          return g
        },
        q = new T.Mesh(flip(C.door), vc),
        w = new T.Mesh(flip(C.glass), vc)
      q.add(w)
      q.position.set(C.hinge[0], C.hinge[1] * s, C.hinge[2])
      this.body.add(q)
      this.doors.push(q)
      this.panes.push(w)
    }
    const face = new T.Mesh(
      new T.PlaneGeometry(SEAT.half * 2, SEAT.tall * 2).rotateX(Math.PI / 2 - SEAT.lean).rotateZ(-Math.PI / 2),
      this.panel.material,
    )
    face.name = 'live_screen'
    face.position.set(SEAT.sx, 0, SEAT.sz)
    this.body.add(face)
  }
  /** Soft fade: the last picture lies as a copy over the new one and goes away. No second drawing of the city, no black moment. */
  /** more triangles than this on the road, and distant things get simpler still */ hard = 420_000
  /** only for measuring: choose the levels as for so many dots per point */ as = 0
  private low = false
  /** where booster and ship stand at rest */ private rest0: number | null = null
  private rest1: number | null = null
  private nearFor = 0
  /** per building: can it be seen from this piece of road? null = everything */ list: Uint8Array | null = null
  private inTile: number[][] = []
  private plainParts = false
  private softly: Record<string, number> = {}
  private ends: T.Vector2[] = []
  private cull = true
  private eye = new T.Frustum()
  private ball = new T.Sphere()
  /** Switches single savings off, to measure what they bring (link parameter off=cull,list,ahead,threads,warm). */
  /** each part of the look has its own switch (link: off=mirror,contact,panes,rides,near,glass) */ contacts = true
  windows = true
  /** one side of the mirror in every so many pictures */ mirrorEvery = 1
  /** What the gold and the windows near the road mirror; null: the baked mirrors stay. */ around: Around | null = null
  private contact: T.Mesh | null = null
  /** the street as it is now in gold and glass */ mirror = true
  /** the dark that the cab leaves under and beside itself, softer outwards */
  private under(): T.Mesh {
    const m = new T.Mesh(
      new T.PlaneGeometry(5.4, 3).translate(0, 0, 0.03),
      new T.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -5,
        polygonOffsetUnits: -5,
        vertexShader:
          'varying vec2 k; void main(){ k=position.xy; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
        fragmentShader:
          'varying vec2 k; void main(){ vec2 q=abs(k)-vec2(1.7,.6); float d=length(max(q,0.)); float a=.36*(1.-smoothstep(-.1,.3,d)); vec2 w=abs(k)-vec2(1.32,.74); a=max(a,.5*(1.-smoothstep(.02,.3,length(max(abs(w)-vec2(.14,.06),0.))))); gl_FragColor=vec4(.03,.026,.024,a); }',
      }),
    )
    m.renderOrder = 2
    m.name = 'contact'
    this.cab.add(m)
    return m
  }
  without(off: Set<string>): void {
    this.above = !off.has('kept')
    this.mirror = !off.has('mirror')
    this.contacts = !off.has('contact')
    this.windows = !off.has('panes')
    this.cull = !off.has('cull')
    this.plainParts = off.has('crowd')
    this.reals.ahead = !off.has('ahead')
    Model.threads = !off.has('threads')
    if (this.rides)
      Object.assign(this.rides.on, { rides: !off.has('rides'), near: !off.has('near'), glass: !off.has('glass') })
  }
  /** between these rows of the picture (0 below, 1 above) everything stays sharp at a stop: the whole lot of the company, with the jokes on it, and the house to its top */ private bandLow = 0.13
  private bandHigh = 0.9
  private lot(id: string, cam: T.Camera): void {
    const b = this.world.net.map.buildings.find(b => b.id === id)
    if (!b) {
      this.bandLow = 0.13
      this.bandHigh = 0.9
      return
    }
    let lo = 1,
      hi = 0
    for (const p of b.outline)
      for (let k = 0; k < 2; k++) {
        this.V.set(p[0], p[1], k ? b.height : 0).applyMatrix4(cam.matrixWorldInverse)
        if (this.V.z > -1) {
          if (!k) lo = 0
          continue
        }
        this.V.applyMatrix4(cam.projectionMatrix)
        const y = this.V.y * 0.5 + 0.5
        lo = Math.min(lo, y)
        hi = Math.max(hi, y)
      }
    this.bandLow = clamp(lo - 0.015, 0, 0.16)
    this.bandHigh = clamp(hi + 0.015, 0.86, 1)
  }
  /** picture points for one metre at this place */
  private pointsAt(x: number, y: number, pix: number, flat: boolean): number {
    return flat ? pix : pix / Math.max(1, Math.hypot(x - this.rig.ex, y - this.rig.ey))
  }
  /** Is this thing in the picture, seen from the present camera? */
  private inside(x: number, y: number, z: number, r: number): boolean {
    if (!this.cull) return true
    this.ball.center.set(x, y, z)
    this.ball.radius = r
    return this.eye.intersectsSphere(this.ball)
  }
  /** Every shader that is needed after the opening is made while the opening still plays, in the background, so that the first ride does not stumble. */
  async warm(): Promise<void> {
    const g = new T.Group()
    for (const r of this.reals.list) r.model.samples(g)
    this.real?.samples(g)
    if (this.reals.crowd) {
      const q = new T.Mesh(this.reals.crowd.mesh.geometry, this.reals.crowd.mesh.material)
      q.frustumCulled = false
      g.add(q)
    }
    const one = new T.Mesh(new T.BufferGeometry(), this.plain)
    for (const m of this.houses.slice(0, 1)) {
      const q = m.geometry.clone()
      for (const k of Object.keys(q.attributes)) if (!['position', 'normal', 'color'].includes(k)) q.deleteAttribute(k)
      one.geometry = q
      g.add(one)
    }
    for (const m of [...this.lives.films.values()]) g.add(new T.Mesh(new T.PlaneGeometry(), m))
    try {
      mark('warm: programs of the models')
      await this.gl.compileAsync(g, this.lens, this.scene)
      this.contact ??= this.under()
      mark('warm: programs of the scene')
      await this.gl.compileAsync(this.scene, this.lens)
      await this.tilt.warm(this.gl)
      await this.fade.warm(this.gl)
      mark('warm: programs of the city')
      await this.blocks?.layer.warm()
      far(0.88)
      mark('warm: first use of ' + (this.gl.info.programs?.length ?? 0) + ' programs')
      let made = 0
      const all = this.gl.info.programs?.length ?? 1
      /* what three.js asks of a program at its first use takes long too: one after the other, between the pictures */ for (const p of [
        ...(this.gl.info.programs ?? []),
      ]) {
        const q = p as unknown as {
          getUniforms(): unknown
          getAttributes(): unknown
          destroy(): void
          program?: WebGLProgram
        }
        if (!q.program) continue
        q.getUniforms()
        q.getAttributes()
        far(0.88 + (0.08 * ++made) / all)
        await pause(12)
      }
      const seen = new Set<T.Texture>(),
        take = (v: unknown): void => {
          const t = v as T.Texture | null
          if (
            t?.isTexture &&
            !(t as unknown as { isRenderTargetTexture: boolean }).isRenderTargetTexture &&
            t.image &&
            !(t as T.DepthTexture).isDepthTexture
          )
            seen.add(t)
        }
      /* the same for pictures that would only be handed over when they are first seen */ for (const top of [
        this.scene,
        g,
      ])
        top.traverse(o => {
          const m = (o as T.Mesh).material
          for (const q of Array.isArray(m) ? m : m ? [m] : []) {
            for (const v of Object.values(q)) take(v)
            for (const u of Object.values((q as T.ShaderMaterial).uniforms ?? {})) take(u?.value)
          }
        })
      mark('warm: ' + seen.size + ' pictures')
      for (const t of seen) {
        this.gl.initTexture(t)
        await pause(12)
      }
      if (this.above && this.blocks) this.upper().start()
      await pause(12)
      mark('warm: one draw of each kind')
      this.once(g)
      mark('warm: squares')
      await this.laying()
      mark('warm: done')
    } catch {
      /* then they are made when they are needed */
    }
  }
  /** Every program draws once, far outside the picture, while the page still loads: the graphics card finishes a program only when it draws for the first time, and that takes long enough to be seen in the ride. One thing of every kind is enough. */
  private once(samples: T.Object3D): void {
    const kinds = new Map<string, T.Mesh>(),
      back: (() => void)[] = [],
      S = this.scene
    S.add(samples)
    S.traverse(o => {
      const m = o as T.InstancedMesh
      if (!m.isMesh || !m.geometry.attributes.position?.count) return
      const l = Array.isArray(m.material) ? m.material : [m.material],
        k =
          l.map(q => q.uuid).join() +
          (m.isInstancedMesh ? 'i' + (m.instanceColor ? 'c' : '') : '') +
          ((m as unknown as T.SkinnedMesh).isSkinnedMesh ? 's' : '')
      if (!kinds.has(k)) kinds.set(k, m)
    })
    const mine = new Set<T.Object3D>(kinds.values())
    S.traverse(o => {
      if ((o as T.Light).isLight) return
      const v = o.visible,
        c = o.frustumCulled
      back.push(() => {
        o.visible = v
        o.frustumCulled = c
      })
      const m = o as T.InstancedMesh
      if (m.isMesh || (o as T.Points).isPoints || (o as T.Line).isLine) {
        o.visible = mine.has(o)
        if (!o.visible) return
        o.frustumCulled = false
        const G = m.geometry as T.InstancedBufferGeometry,
          a = G.drawRange.start,
          n = G.drawRange.count
        G.setDrawRange(0, 3)
        back.push(() => G.setDrawRange(a, n))
        if (m.isInstancedMesh && !m.count) {
          m.count = 1
          back.push(() => {
            m.count = 0
          })
        }
        if (G.isInstancedBufferGeometry && !G.instanceCount) {
          G.instanceCount = 1
          back.push(() => {
            G.instanceCount = 0
          })
        }
      } else o.visible = true
    })
    const c = this.lens.clone()
    c.position.set(0, 0, 9000)
    c.lookAt(0, 0, 99999)
    c.updateMatrixWorld()
    try {
      this.frame.draw(() => {
        this.gl.render(S, c)
        this.blocks?.layer.touch()
      }, this.tilt)
      if (this.mirror && this.blocks)
        (this.around ??= new Around(this.gl, this.blocks.layer)).ready(
          this.cab.position.x,
          this.cab.position.y,
          this.cab.position.z + 0.95,
        )
    } finally {
      for (const f of back.reverse()) f()
      S.remove(samples)
    }
  }
  /** for measuring: a fixed way, 0 = by itself again */
  /** share of the dots while measuring */ dots = 1
  /** how fine the picture is, from outside: share of the dots while something moves, four values a point */ share = 1
  /** the same from above */ high = 1
  fine = true
  /** there is time for all the dots while the camera shows a company */ rich = false
  /** share of the dots while the camera glides over the growing city */ glide = 0.85
  /** seconds the whole city has not been moved; then it gets all its dots, whatever the time */ private still = 0
  private seenAt = [0, 0, 0]
  get resting(): boolean {
    return this.still > 0.35
  }
  private finer(dt: number): void {
    const R = this.rig,
      s = this.seenAt
    if (
      R.flat &&
      !R.flying &&
      Math.hypot(R.lx - s[0], R.ly - s[1]) < R.tall * 1e-4 &&
      Math.abs(R.tall / s[2] - 1) < 1e-4
    )
      this.still += dt
    else {
      this.still = 0
      s[0] = R.lx
      s[1] = R.ly
      s[2] = R.tall
    }
    if (!this.free) {
      this.frame.share = this.dots
      return
    }
    const n = this.fine ? 4 : 2,
      room = PHONE ? this.share : 1 /* a phone keeps no more memory than the picture has dots */
    if (!this.frame.fits(n, room) && (this.still > 1.2 || this.frame.new || R.snap)) this.frame.fix(n, room)
    this.frame.share = R.flat
      ? this.resting
        ? 1
        : this.high *
          (R.play === 'intro' && R.clock < GLIDE
            ? this.glide
            : 1) /* the camera glides over the growing city: nobody counts dots there */
      : R.visit && !R.flying && this.rich
        ? 1
        : this.share * (1 - 0.15 * R.rush)
  }
  /** The resting shadow of the rocket goes and comes with it: the squares it lies on are drawn anew in small steps, each fades over the last. */
  private lifted(x: number, y: number, k: number): void {
    if (Math.abs(k - this.up0) < 0.1 && (k === this.up0 || (k > 0.01 && k < 1.99))) return
    this.up0 = k
    const K = this.kept!,
      s = this.blocks!.layer.sun,
      h = 70
    let l = 1e9,
      b = 1e9,
      r = -1e9,
      t = -1e9
    for (let i = 0; i < 16; i++) {
      const f = i & 8 ? h / s.z : 0,
        [u, v] = K.plane(x - s.x * f + (i & 1 ? 12 : -12), y - s.y * f + (i & 2 ? 12 : -12), i & 4 ? 45 : 0)
      l = Math.min(l, u)
      r = Math.max(r, u)
      b = Math.min(b, v)
      t = Math.max(t, v)
    }
    K.change(l, b, r, t)
  }
  private up0 = 0
  /** see Step.kept */ spare = 1.4
  /** From above the standing city is drawn once and then only laid down (layer/kept.ts). Off: everything in every picture, as before */ above = true
  kept: Kept | null = null
  private now: Cut = { a: 0, b: 0, w: 1, h: 1, px: 1 }
  private aim: Cut = { a: 0, b: 0, w: 1, h: 1, px: 1 }
  private aimAt = [0, 0, 1]
  private away = 0
  /** Is the kept picture wanted for this one? From above, once the city stands. On the way up it gets ready. */
  private ridden = 0
  private keeps(done: boolean): boolean {
    const R = this.rig
    return (
      this.above &&
      this.round < 0 &&
      !!this.blocks &&
      !this.blocks.layer.both &&
      ((done && R.play === 'tour' && (R.flat || R.rising)) ||
        (R.play === 'intro' &&
          R.flat &&
          this.standing(R.clock) &&
          (this.kept?.fine ?? false))) /* the squares were made while the page loaded */
    )
  }
  /** the opening: nothing grows any more, the city is the one that stays */ private standing(g: number): boolean {
    const L = this.blocks?.layer
    return !!L && L.lastDone > 0 && g > L.lastDone + 0.05
  }
  /** Puts the camera from above exactly onto the dots of the kept picture: it moves by whole dots, so that nothing crawls. */
  private onDots(c: T.OrthographicCamera): void {
    const R = this.rig,
      N = this.now,
      A = this.aim,
      [w, h] = this.frame.size(1),
      g =
        R.play === 'intro'
          ? R.wholeShot() /* nearer in the last moment before the dive: the same squares, only larger */
          : R.goalAt(this.aimAt)
    A.w = N.w = w
    A.h = N.h = h
    A.px = g[2] / h
    A.a = Math.round(g[0] / A.px - w / 2) * A.px + (w / 2) * A.px
    A.b = Math.round(g[1] / A.px - h / 2) * A.px + (h / 2) * A.px
    if (!R.flat) {
      N.a = A.a
      N.b = A.b
      N.px = A.px
      return
    }
    const [X, Y] = PLANE,
      a = R.ex * X[0] + R.ey * X[1],
      b = R.ex * Y[0] + R.ey * Y[1] + R.ez * Y[2]
    let px = R.tall / h
    if (Math.abs(px / A.px - 1) < 3e-5) px = A.px
    N.px = px
    N.a = (Math.round(a / px - w / 2) + w / 2) * px
    N.b = (Math.round(b / px - h / 2) + h / 2) * px
    c.left = N.a - a - (w / 2) * px
    c.right = N.a - a + (w / 2) * px
    c.bottom = N.b - b - (h / 2) * px
    c.top = N.b - b + (h / 2) * px
    c.updateProjectionMatrix()
  }
  private up = ((): T.OrthographicCamera => {
    const c = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1)
    c.matrixWorldAutoUpdate = false
    c.matrixWorld.makeBasis(new T.Vector3(...PLANE[0]), new T.Vector3(...PLANE[1]), new T.Vector3(...PLANE[2]))
    return c
  })()
  /** While the page loads: the picture of the finished city, square by square. From the moment the last house of the opening stands it is only laid down. */
  private async laying(): Promise<void> {
    const R = this.rig,
      L = this.blocks?.layer
    if (!this.above || !L?.shaped || R.play !== 'intro') return
    const [w, h] = this.frame.size(1),
      [x, y, tall] = R.wholeShot(),
      N = this.now,
      px = tall / h
    N.w = w
    N.h = h
    N.px = px
    N.a = (Math.round(x / px - w / 2) + w / 2) * px
    N.b = (Math.round(y / px - h / 2) + h / 2) * px
    const K = this.upper()
    for (let i = 0; i < 200; i++) {
      K.work(this.up, N, N, R.extent(), R.widest() / h, 1, 400_000)
      if (K.ready) break
      await pause(4)
    }
  }
  /** #settle, computers: while the city grows, what stands finished is kept in the squares too, and only the rest is drawn in every picture. The squares are those of the last picture of the opening, so until then they are shown a little enlarged. */ settle =
    !PHONE
  /** 1: the older way (squares of the last picture, shown enlarged; all of them anew every 0.7 s, five a picture) */ settleOld = false
  /** the second of the opening the squares are being made for; -1: not in use */ private round = -1
  private liveT = -1
  private settled = false
  private hybrid(dt: number): boolean {
    const R = this.rig,
      L = this.blocks?.layer,
      K = L ? this.upper() : null,
      [w0, h0] = this.frame.size(1),
      stop = (): boolean => {
        if (this.round >= 0 && K)
          K.forget() /* left in the middle: the squares of the half city must never be laid as the whole one */
        this.round = -1
        return false
      }
    if (!this.settle || !this.above || !L || !K || R.play !== 'intro' || !R.flat || L.lastDone <= 0 || L.both)
      return stop()
    if (R.clock < SETTLE) {
      this.settled = false
      stop()
      if (R.clock > SETTLE - 1.5) {
        K.spare = Math.max(K.spare, this.spare + (this.settleOld ? 0 : FINE * FINE - 0.65))
        K.shelfFor(w0, h0) /* the room is laid out in the calm seconds before */
      }
      return false
    }
    if (this.settled) return stop()
    const N = this.now,
      A = this.aim,
      F = this.fineCut,
      [w, h] = this.frame.size(1),
      g = R.wholeShot(),
      [X, Y] = PLANE
    A.w = N.w = w
    A.h = N.h = h
    A.px = g[2] / h
    A.a = Math.round(g[0] / A.px - w / 2) * A.px + (w / 2) * A.px
    A.b = Math.round(g[1] / A.px - h / 2) * A.px + (h / 2) * A.px
    N.px = R.tall / h
    N.a = R.ex * X[0] + R.ey * X[1]
    N.b = R.ex * Y[0] + R.ey * Y[1] + R.ez * Y[2]
    /* the squares under the growing city are finer than the last picture of the opening needs: the camera is nearer now, and they are only ever reduced */ const FINER =
      this.settleOld ? 1 : FINE
    F.px = A.px / FINER
    F.a = A.a
    F.b = A.b
    F.w = w * FINER
    F.h = h * FINER
    K.sharp = this.settleOld ? 0 : 0.35
    if (!this.settleOld && K.dueFor !== F.px && K.X.lengthSq() > 0) {
      K.due = L.settles((x, y, z, o) => K.plane(x, y, z, o), F.px * INNER)
      K.dueFor = F.px
    }
    if (this.settleOld) {
      K.due = null
      K.dueFor = 0
    }
    const last = this.round === Infinity
    if (this.round < 0) {
      this.round = R.clock
      this.settleStat.length = 0
      K.begin(R.clock)
      K.spare = Math.max(K.spare, this.spare + (this.settleOld ? 0 : FINE * FINE - 0.65))
    } else if (K.covered(N, F.px, R.extent()) >= this.round) {
      /* every square of this round is there: the next one */ if (last) {
        this.settled = true
        this.round = -1
        K.shown = 0
        return false /* the squares hold the whole city: from here on it is only laid down, as always, and the squares of the last picture come over these as after a zoom */
      }
      K.shown = F.px
      if (R.clock > L.lastDone + 0.05) this.round = K.settle = Infinity
      else if (R.clock - this.round > 0.7)
        this.round = K.settle =
          R.clock /* a shadow of a growing neighbour on kept ground is never older than one round */
    }
    K.ms = this.settleOld ? Infinity : this.settleMs
    K.cap = this.settleOld
      ? 5
      : dt > 0.021
        ? 1 /* after a late picture only one: with none, a slow growth would never get its squares */
        : this.settleCap
    const r0 = K.rooms
    K.work(this.up, N, F, R.extent(), R.widest() / h, dt, 60_000)
    K.ms = Infinity
    K.cap = Infinity
    {
      const i = Math.floor(R.clock * 2),
        S = (this.settleStat[i] ??= [0, 0, 0, 0])
      S[0]++
      S[1] += K.stat.made
      S[2] += K.rooms - r0
      S[3] += dt
      ;(globalThis as { settleNote?: string }).settleNote =
        'Keeping in the growth, per half second of the opening from ' +
        (this.settleStat.findIndex(v => v) / 2).toFixed(1) +
        ' on, pictures a second / squares made / shelves laid out: ' +
        this.settleStat
          .filter(v => v)
          .map(v => `${Math.round(v[0] / Math.max(0.001, v[3]))}/${v[1]}/${v[2]}`)
          .join(' ')
    }
    this.liveT = K.shown ? K.covered(N, K.shown, R.extent()) : -1
    return this.liveT >= 0
  }
  /** milliseconds a picture for making squares under the growing city: no picture is late for them */ settleMs = 4
  /** squares a picture under the growing city */ settleCap = 2
  private settleStat: number[][] = []
  private fineCut: Cut = { a: 0, b: 0, w: 1, h: 1, px: 1 }
  private beats = 0
  private upper(): Kept {
    if (!this.kept) {
      this.kept = new Kept(this.gl, this.blocks!.layer)
      this.kept.spare = this.settle
        ? this.spare +
          (this.settleOld
            ? 0
            : FINE * FINE -
              0.65) /* the finer squares, and room for those of the last picture to come over them; given back before the dive */
        : this.spare
    }
    return this.kept
  }
  /** true: the city of this picture is laid down */
  private lay(dt: number, on: boolean): boolean {
    const R = this.rig,
      B0 = this.blocks!
    this.ridden = R.play === 'tour' ? this.ridden + dt : 0
    if (this.kept && R.play !== 'intro') this.kept.spare = this.spare
    if (!on) {
      if (this.kept?.fine && !(R.play === 'intro' && R.clock < LEAVE) && (this.away += dt) > 1.2 && !R.rising)
        this.kept.free()
      if (
        this.above &&
        B0.layer.whole &&
        this.ridden > 10 /* not while the cab sets off after the opening */ &&
        !R.flying &&
        !R.flat &&
        !(++this.beats & 7)
      ) {
        const [w, h] = this.frame.size(1)
        this.upper().early(this.up, R.extent(), w, h, R.widest())
      }
      return false
    }
    this.away = 0
    this.upper()
    if (!R.flat && !B0.layer.whole) return false
    const down = R.flying && !R.rising
    return (
      this.kept!.work(
        this.up,
        this.now,
        down ? this.now : this.aim,
        R.extent(),
        R.widest() / this.now.h,
        dt,
        down ? 0 : !R.flat ? 40_000 : this.kept!.on ? 85_000 : 120_000,
      ) && R.flat
    )
  }
  smoothing(samples: number): void {
    this.free = !samples
    if (samples) this.frame.fix(samples)
  }
  /** Bytes on the graphics card by our own count: geometry, instances, the picture itself. */
  bytes(): number {
    let n = this.feed.bytes
    const seen = new Set<object>()
    this.scene.traverse(o => {
      const m = o as T.InstancedMesh
      if (!m.geometry || seen.has(m.geometry)) return
      seen.add(m.geometry)
      if (m.geometry.userData.bytes) return
      for (const a of Object.values(m.geometry.attributes)) n += (a as T.BufferAttribute).array?.byteLength ?? 0
      n += m.geometry.index?.array?.byteLength ?? 0
      if (m.isInstancedMesh) n += m.instanceMatrix.array.byteLength + (m.instanceColor?.array.byteLength ?? 0)
    })
    const c = this.gl.domElement
    return (
      n +
      (this.blocks?.bytes ?? 0) +
      this.ground.bytes +
      this.tilt.bytes +
      this.fade.bytes +
      this.frame.bytes(c.width, c.height) +
      (this.kept?.bytes ?? 0)
    )
  }
  size(w: number, h: number, dpr: number): void {
    this.w = w
    this.h = h
    this.gl.setPixelRatio(dpr)
    this.gl.setSize(w, h, false)
    this.rig.aspect = w / h
  }
  /** What the last picture was made of, dearest first: name, drawings, triangles (for measuring). */
  parts(): string {
    const l: [string, number, number][] = []
    const go = (o: T.Object3D, of: string): void => {
      if (!o.visible) return
      const m = o as T.InstancedMesh,
        name = o.parent === this.scene ? o.name || (o as T.Mesh).geometry?.type || o.type : of
      if (m.isMesh) {
        this.ball.copy(m.geometry.boundingSphere ?? this.ball).applyMatrix4(m.matrixWorld)
        if (!m.frustumCulled || !m.geometry.boundingSphere || this.eye.intersectsSphere(this.ball)) {
          const n =
              ((m.geometry.index?.count ?? m.geometry.attributes.position?.count ?? 0) / 3) *
              (m.isInstancedMesh ? m.count : 1),
            q = l.find(q => q[0] === name)
          if (n > 0) {
            if (q) {
              q[1]++
              q[2] += n
            } else l.push([name, 1, n])
          }
        }
      }
      for (const c of o.children) go(c, name)
    }
    for (const c of this.scene.children) go(c, '')
    return l
      .sort((a, b) => b[2] - a[2])
      .map(q => `${q[0]} ${q[1]}/${Math.round(q[2])}`)
      .join('; ')
  }
  /** The picture with the shadows of everything that stands still. Made when the houses are there, once. */
  private shadows(): void {
    const S = this.show.growth.sites,
      end = (i: number): number => S[i].start + S[i].seconds,
      all: { mesh: T.Mesh; at: number }[] = []
    for (const m of this.houses) all.push({ mesh: m, at: 0 })
    for (const r of this.reals.list)
      if (!this.blocks || !baked(r.x, r.y))
        r.model.root.traverse(o => {
          const m = o as T.Mesh
          if (m.isMesh && m.visible) all.push({ mesh: m, at: end(r.site) })
        })
    for (const m of this.forest.all()) all.push({ mesh: m, at: 4.6 })
    if (this.letters.beds.geometry.attributes.position) all.push({ mesh: this.letters.beds, at: 12 })
    this.ground.bake(this.gl, all)
  }
  /** Builds everything of one district as one mesh. The real picture side would fetch and unpack its data here. */
  private build(i: number): void {
    const N = this.world.net,
      D = this.districts.list[i],
      B = N.map.buildings,
      all: T.BufferGeometry[] = []
    D.state = 2
    for (const k of D.buildings) {
      const q = B[k]
      if (q.kind === 'title') continue
      const here = centroid(q.outline),
        gone = this.blocks !== null && baked(here[0], here[1])
      if (!this.reals.of(q.id) && !gone) all.push(...house(q, k, this.show.growth.sites[this.siteOf[k]]))
      if (q.front && !this.walls.has(q.id)) {
        const s = N.stops.find(s => s.building === q.id),
          L = s && N.lines[s.lane],
          j = s && L ? Math.round(s.s / L.step) : 0,
          w = new CommitWall(solidPart(q), L ? [L.x[j], L.y[j]] : centroid(q.outline))
        this.walls.set(q.id, w)
        const real = this.reals.of(q.id)
        if (real) {
          real.squares(w.cells(this.blocks ? m => this.blocks!.lit(m) : null))
          w.mesh.removeFromParent()
        } else this.scene.add(w.mesh)
      }
    }
    if (!all.length) return
    const m = new T.Mesh(join(all), this.grown)
    if (!this.growingNow) finish(m, this.plain)
    m.matrixAutoUpdate = false
    m.geometry.computeBoundingSphere()
    m.name = `houses ${D.id}`
    this.houses.push(m)
    this.inTile.push(D.buildings)
    this.scene.add(m)
  }
  /** Starts or ends the opening. Ended, its shader and its attributes are gone. */
  private opening(on: boolean): void {
    if (on === this.growingNow) return
    this.growingNow = on
    this.reals.opening(on)
    if (on) {
      for (const m of this.houses) {
        this.scene.remove(m)
        m.geometry.dispose()
      }
      this.houses = []
      this.inTile = []
      for (const D of this.districts.list) D.state = D.buildings.length ? 0 : 2
    } else {
      for (const m of this.houses) finish(m, this.plain)
      this.cranes.count = 0
    }
  }
  /** The house the camera will show next: its full detail is fetched while the cab still drives there. */
  private coming(): string {
    const C = this.world.cab,
      N = this.world.net,
      v = this.rig.visit
    if (v) return v.def.show[this.rig.shown + 1]?.id ?? ''
    if (C.parked) return N.stops[C.order[C.parked.goal]].building
    return C.nextVisit >= 0 && C.nextIn < 170 ? N.map.visits![C.nextVisit].show[0].id : ''
  }
  /** The real cab: detail, glass, doors, wheels. */
  private early = 0
  private ride(inside: boolean, pix: number): void {
    const r = this.real
    if (!r) return
    const p = this.cab.position,
      C = this.world.cab,
      d = this.rig.flat ? 1 : Math.hypot(p.x - this.rig.ex, p.y - this.rig.ey, p.z - this.rig.ez),
      size = this.rig.flat ? pix : pix / d,
      by = !inside && size > 230 && !this.rig.visit,
      film = this.rig.play === 'intro' && this.rig.clock > 2 && !inside,
      first =
        film &&
        this.rig.flat &&
        r.ready('show') &&
        this.early < 4 /* once in small, long before one sees it: nothing is new when the camera is there */,
      close = first || (film && !this.rig.flat) || (by && this.nearFor > 6)
    if (first) this.early++
    FRONT.value =
      this.rig.play === 'intro'
        ? 0.03 + 0.97 * ease((this.rig.clock - 15.5) / 0.4) /* they come on as the camera passes */
        : 1
    this.nearFor = by ? this.nearFor + 1 : 0 /* right after a cut the houses must first give way */
    if (close || film || C.door > 0) {
      if (!r.has('show')) {
        void r.ask('show').then(() => {
          const m = r.piece('show', 'screen')
          if (m) m.material = this.panel.material
        })
      }
    }
    const small = !inside && size <= 34
    r.show(!inside && (close || (C.door > 0 && size > 60)) && r.ready('show') ? 'show' : small ? 'small' : 'ride')
    r.glass(inside, inside || C.door > 0.02)
    r.dim(inside ? 0.42 : 1)
    CABIN.set(this.cab.position.x, this.cab.position.y, this.cab.position.z, this.cab.rotation.z)
    const h = this.cab.rotation.z,
      L = this.last,
      go = (p.x - L[0]) * Math.cos(h) + (p.y - L[1]) * Math.sin(h),
      turn = Math.atan2(Math.sin(h - L[2]), Math.cos(h - L[2]))
    L[0] = p.x
    L[1] = p.y
    L[2] = h
    if (Math.abs(go) < 3) {
      this.rolled = (this.rolled + go / 0.351) % (Math.PI * 2)
      if (go > 0.004)
        this.steer += (clamp(Math.atan((2.59 * turn) / go), -0.6, 0.6) - this.steer) * Math.min(1, go * 1.5)
    }
    for (const [n, s] of WHEELS) {
      const w = r.moves.get(n),
        a = r.rest.get(n)
      if (w && a) {
        w.makeRotationFromEuler(this.E.set(0, this.rolled, s ? this.steer : 0, 'ZYX')).premultiply(a)
        this.E.order = 'XYZ'
      }
    }
    for (const n of DOORS) {
      const w = r.moves.get(n),
        a = r.rest.get(n)
      if (w && a)
        w.makeRotationZ(
          ((small ? 0 /* the simplest one keeps its doors shut */ : C.door) * 66.1 * Math.PI) / 180,
        ).premultiply(a)
    }
  }
  /** g: seconds of the opening (large = long over) */
  /** where the mouse is, in shares of the picture height from the middle; NaN: not over the city */ readonly mouse = {
    x: NaN,
    y: NaN,
  }
  private tone: number[] = []
  /** From above: the name nearest to the pointer, if it is on that place or a finger's breadth beside it; -1: none. */
  /** The company whose name or roof from above is at this place of the picture. */
  named(px: number, py: number): string {
    if (!this.rig.flat) return ''
    const m = this.mouse,
      x = m.x,
      y = m.y
    m.x = px
    m.y = py
    const k = this.near()
    m.x = x
    m.y = y
    return k < 0 ? '' : this.world.net.map.buildings[this.nameOf[k].i].id
  }
  private near(): number {
    const R = this.rig,
      B = this.world.net.map.buildings,
      grow = this.show.growth,
      mx = this.mouse.x * R.tall,
      my = this.mouse.y * R.tall,
      gap = (24 / this.h) * R.tall
    let best = 0,
      k = -1
    if (!(mx === mx)) return -1
    for (let j = 0; j < this.nameOf.length; j++) {
      const i = this.nameOf[j].i,
        q = B[i],
        S = grow.sites[this.siteOf[i]],
        dx = S.x - R.lx,
        dy = S.y - R.ly,
        r = this.roof[i],
        up = q.launch ? 20 : (q.state === 'free' ? 0 : q.height) / 2,
        x = (dx + dy) * Math.SQRT1_2 - mx,
        y = (dy - dx) * Math.SQRT1_2 * SLOPE + up * RISE - my,
        a = r + gap,
        b = r * SLOPE + up * RISE + gap,
        d = 1 - (x * x) / (a * a) - (y * y) / (b * b)
      if (d > best) {
        best = d
        k = j
      }
    }
    return k
  }
  /** what else moves at a company beside the named parts of its model (for the check of the finished page) */
  extras(id: string): [string, T.Object3D, number[]?][] {
    const o: [string, T.Object3D, number[]?][] = [],
      w = this.walls.get(id)
    const F = this.show.flocks.find(f => f.building === id),
      v = this.show.chimneys.vents.find(v => v.building === id)
    if (F) o.push(['birds', this.blue])
    if (w && !this.reals.of(id)) o.push(['commits', w.mesh])
    if (v) o.push(['bubbles', this.labels.mesh, [v.x, v.y, v.z + 4, 9]])
    this.show.launches.forEach((l, i) => {
      if (l.building === id) o.push(['pad and fire', this.pads[i].view.group])
    })
    return o
  }
  draw(g: number, calm: boolean, dt = 0): void {
    const W = this.world,
      R = this.rig,
      N = W.net,
      k = W.blend,
      B = N.map.buildings,
      grow = this.show.growth,
      done = g >= STAND + 1.5,
      t = W.now,
      low = (this.low = !R.flat && R.ez < HIGH),
      ex = R.ex,
      ey = R.ey
    this.feed.step()
    this.opening(!done)
    growTime.value = g
    for (let i = done ? 1 : 99; i > 0; i--) {
      const q = this.districts.wanted(W.watch, low ? W.cab.x : R.lx, low ? W.cab.y : R.ly)
      this.built = q < 0
      if (q < 0) break
      this.build(q)
    } // one district per picture, only the opening needs all
    /** pixels per metre: from above, or at one metre distance */ const pix = R.flat
      ? this.h / R.tall
      : this.h / 2 / Math.tan(R.fov / 2)
    let cam: T.Camera
    if (R.flat) {
      const h = R.tall / 2,
        c = this.flat
      c.top = h
      c.bottom = -h
      c.left = -h * R.aspect
      c.right = h * R.aspect
      c.near = -400 /* hills in front of the city are not cut open */
      c.far = 1200
      c.updateProjectionMatrix()
      if (this.keeps(done)) this.onDots(c)
      cam = c
    } else {
      const c = this.lens
      c.fov = (R.fov * 180) / Math.PI
      c.aspect = R.aspect
      c.near = low ? (this.within ? 0.05 : 0.15) : Math.max(2, R.ez * 0.12)
      c.far = low ? 1100 : R.ez * 6 + 900
      c.updateProjectionMatrix()
      cam = c
    }
    this.air.visible = low && !this.blocks
    this.fog.near = low ? (this.blocks ? 500 : FAR) : 50000
    this.fog.far = low ? (this.blocks ? 2500 : 900) : 90000
    cam.up.set(0, 0, 1)
    cam.position.set(ex, ey, R.ez)
    cam.lookAt(R.lx, R.ly, R.lz)
    cam.updateMatrixWorld()
    this.M.multiplyMatrices((cam as T.PerspectiveCamera).projectionMatrix, cam.matrixWorldInverse)
    this.eye.setFromProjectionMatrix(this.M)
    const L = grow.light(g, calm)
    this.sun.intensity = SUN.power * L
    this.sky.intensity = 0.5 + 0.5 * L
    this.ground.update(t, done ? 99 : g, L)
    if (!done) {
      let cr = 0
      for (let i = 0; i < B.length && cr < 40; i++) {
        const q = B[i]
        if ((q.kind !== 'company' && q.kind !== 'title') || q.launch || q.state === 'free') continue
        const s = this.siteOf[i],
          S = grow.sites[s]
        if (!grow.at(s, g, this.G)) continue
        const cz = this.G[P.crane]
        if (cz > 0.02) {
          this.M.compose(
            this.V.set(S.x + S.r * 0.55, S.y - S.r * 0.3, 0),
            this.Q.setFromEuler(this.E.set(0, 0, g * 1.1 + i)),
            this.S.set(1.2, 1.2, cz * (q.height + 9)),
          )
          this.cranes.setMatrixAt(cr++, this.M)
        }
      }
      this.cranes.count = cr
      this.cranes.instanceMatrix.needsUpdate = true
    }
    this.forest.update(g, done, (x, y, r) => {
      if (!this.inside(x, y, 4, r + 4)) return 0
      if (!low) return (8 * pix) / (R.flat ? 1 : Math.max(1, R.ez))
      const d = Math.hypot(x - ex, y - ey)
      return d - r > 420 ? 0 : (8 * pix) / Math.max(6, d - r * 0.5)
    })
    // cars and people: only those the simulation calls seen, and in the street views only near ones
    const C0 = W.traffic,
      far = (x: number, y: number): boolean => low && (x - ex) ** 2 + (y - ey) ** 2 > FAR * FAR
    this.dark = 0
    let gold = 0
    const B0 = this.blocks
    {
      const p = this.cab.position
      B0?.begin(p.x, p.y, p.z)
    }
    this.slot.fill(0)
    this.trucks?.begin()
    const O0 = this.rides?.ready && this.rides.on.rides ? this.rides : null
    this.rides?.begin()
    for (let c = 1; c < C0.n; c++) {
      if (
        !C0.seen[c] ||
        (C0.mode[c] !== AWAY &&
          (C0.mode[c] !== 0 || (N.kind[C0.path[c * 12 + 1]] === LOOP && !N.open.has(C0.path[c * 12 + 1]))))
      )
        continue
      const x = C0.PX[c] + (C0.X[c] - C0.PX[c]) * k,
        y = C0.PY[c] + (C0.Y[c] - C0.PY[c]) * k
      if (far(x, y) || !this.inside(x, y, 1, C0.half[c] + 2.2)) continue
      const s = done ? 1 : clamp((g - 1.2 - (c % 17) * 0.3) * 3, 0, 1),
        dots = this.pointsAt(x, y, pix, R.flat) * (this.screen || devicePixelRatio || 1),
        K = KINDS[C0.kind[c]],
        ride = C0.ride[c] - 1,
        lorry = C0.truck[c] && this.trucks?.ready ? C0.truck[c] : 0,
        own = this.golds !== null && C0.kind[c] === 1 && C0.tint[c] % 4 === 1,
        i = own || lorry || O0 ? 0 : this.slot[0]++,
        q = this.cars[0]
      this.M.compose(
        this.V.set(x, y, C0.PZ[c] + (C0.Z[c] - C0.PZ[c]) * k + (B0 && low ? roadTop(x, y) : 0)),
        this.Q.setFromEuler(
          this.E.set(0, -(C0.PN[c] + (C0.N[c] - C0.PN[c]) * k), C0.PH[c] + (C0.H[c] - C0.PH[c]) * k, 'ZYX'),
        ),
        this.S.set(s, s, s),
      )
      if (own) this.golds!.put(gold++, this.M)
      else if (lorry) this.trucks!.put(lorry - 1, this.M, dots)
      else if (O0) {
        if (ride >= 0) {
          const v = C0.v[c]
          O0.moves(
            ride,
            C0.twin[c],
            C0.odo[c] - (v / 30) * (1 - k),
            v,
            v > 0.5 ? ((wrap(C0.H[c] - C0.PH[c]) * 30) / v) * 40 : 0,
          )
        }
        O0.put(
          c,
          ride < 0 ? 4 : ride,
          this.M,
          dots,
          low ? Math.hypot(x - ex, y - ey) : Math.hypot(x - R.lx, y - R.ly),
          this.tint.set(CARS[C0.tint[c] % CARS.length]),
          C0.twin[c],
        )
      } else {
        q.setMatrixAt(i, this.M1.copy(this.M).scale(this.V.set(K.l / 2.15, K.w / 0.9, 1)))
        q.setColorAt(i, this.tint.set(CARS[C0.tint[c] % CARS.length]))
      }
      if (ride === 2) {
        /* the money: the truck is shorter than the whole, the two founders behind it stand on their own feet */ for (const [
          a,
          b,
        ] of BEHIND)
          if (this.dark < this.shade.instanceMatrix.count) {
            this.M1.copy(this.M).multiply(this.M2.makeScale(0.36, 0.36, 1).setPosition(a, b, 0))
            this.shade.setMatrixAt(this.dark++, this.M1)
          }
        this.M.multiply(this.M2.makeTranslation(0.49, 0, 0))
      }
      const long = ride === 2 ? 3.16 : K.l,
        wide = ride === 3 ? 0.4 : K.w
      if (low) B0?.car(this.M, long, wide, TALL[Math.max(0, C0.kind[c] - 3)])
      let f = 1
      for (const e of this.ends) {
        const d = Math.abs(e.x - x) + Math.abs(e.y - y)
        if (d < 20) f = Math.min(f, clamp((d - 2) / 14, 0, 1))
      }
      this.M.scale(this.V.set(long * f, wide * f, 1))
      this.shade.setMatrixAt(this.dark++, this.M)
    }
    let no = 0
    for (const h of this.charging) {
      h.group.visible = done || g > 6
      if (!h.group.visible) continue
      h.update(t)
      for (const p of h.parked) {
        no++
        if (far(p.x, p.y) || !this.inside(p.x, p.y, 1, 3)) continue
        this.M.compose(this.V.set(p.x, p.y, 0.05), this.Q.setFromEuler(this.E.set(0, 0, p.h)), this.S.set(1, 1, 1))
        if (p.tint < 0 && this.golds) this.golds.put(gold++, this.M)
        else {
          this.tint.set(CARS[p.tint < 0 ? 4 : p.tint])
          if (O0)
            O0.put(
              C0.n + 100 + no,
              4,
              this.M,
              this.pointsAt(p.x, p.y, pix, R.flat) * (this.screen || devicePixelRatio || 1),
              low ? Math.hypot(p.x - ex, p.y - ey) : Math.hypot(p.x - R.lx, p.y - R.ly),
              this.tint,
            )
          else {
            const i = this.slot[0]++
            this.cars[0].setMatrixAt(i, this.M)
            this.cars[0].setColorAt(i, this.tint)
          }
        }
        this.M.scale(this.V.set(2.15, 0.9, 1))
        this.shade.setMatrixAt(this.dark++, this.M)
      }
    }
    this.trucks?.done()
    this.rides?.done(clamp(t - this.ridesAt, 0, 0.1), low)
    this.ridesAt = t
    this.golds?.count(gold)
    for (let m = 0; m < this.cars.length; m++) push(this.cars[m], this.slot[m])
    const O = W.people,
      F = this.folk
    let n = 0
    F.begin()
    for (let p = 0; p < O.count; p++) {
      if (!O.seen[p]) continue
      const x = O.PX[p] + (O.X[p] - O.PX[p]) * k,
        y = O.PY[p] + (O.Y[p] - O.PY[p]) * k
      if (far(x, y) || !this.inside(x, y, 1, 1.6)) continue
      const s = done ? 1.12 : 1.12 * clamp((g - 2 - (p % 23) * 0.22) * 3, 0, 1),
        go = Math.hypot(O.X[p] - O.PX[p], O.Y[p] - O.PY[p]) * 30
      if (s <= 0) continue
      let jump = Math.abs(Math.sin(O.phase[p])) * 0.04 * Math.min(1, go)
      for (const l of this.show.launches)
        if (l.pose.cheer > 0 && (x - l.x) ** 2 + (y - l.y) ** 2 < 8100)
          jump += l.pose.cheer * Math.abs(Math.sin(t * 7 + p)) * 0.35
      F.add(
        x,
        y,
        O.Z[p] + jump + (B0 && low && O.Z[p] < 0.3 ? footTop(x, y, W.net.field.at(x, y)) : 0),
        O.PH[p] + (O.H[p] - O.PH[p]) * k,
        0,
        s,
        0.5 * Math.sin(O.phase[p]) * Math.min(1, go),
        (p * 7) % 48,
        CLOTHES[O.tint[p] % CLOTHES.length],
        this.pointsAt(x, y, pix, R.flat) * 1.9,
      )
    }
    this.letters.update(g, low, ex, ey, R.tall, F, (x, y) =>
      far(x, y) || !this.inside(x, y, 1, 1.6) ? 0 : this.pointsAt(x, y, pix, R.flat) * 1.9,
    )
    // the cab
    const C = W.cab,
      cs = (low ? 1 : C.fade) * (done ? 1 : clamp((g - 8.6) * 2, 0, 1))
    this.cab.visible = cs > 0.01
    if (!low || ((C0.mode[0] !== GONE || C.parked) && !R.snap)) {
      this.cab.position.set(
        C0.PX[0] + (C0.X[0] - C0.PX[0]) * k,
        C0.PY[0] + (C0.Y[0] - C0.PY[0]) * k,
        C0.PZ[0] + (C0.Z[0] - C0.PZ[0]) * k,
      )
      if (B0) this.cab.position.z += roadTop(this.cab.position.x, this.cab.position.y)
      this.cab.rotation.set(0, -(C0.PN[0] + (C0.N[0] - C0.PN[0]) * k), C0.PH[0] + (C0.H[0] - C0.PH[0]) * k, 'ZYX')
    }
    this.cab.scale.setScalar(Math.max(0.01, cs))
    {
      const dx = ex - this.cab.position.x,
        dy = ey - this.cab.position.y
      this.within = !R.flat && dx * dx + dy * dy < 0.8
      /* the leaning body grows in as the camera leaves it */ const lean = R.flat
        ? 1
        : 0.2 + 0.8 * clamp((Math.hypot(dx, dy) - 0.3) / 1.7, 0, 1)
      this.body.rotation.set(C.roll * lean, C.pitch * lean, 0)
    }
    this.real?.stands(this.cab.position.x, this.cab.position.y, this.cab.position.z)
    if (cs > 0.5) {
      this.M.compose(this.cab.position, this.Q.setFromEuler(this.cab.rotation), this.S.set(2.05, 0.9, 1))
      this.shade.setMatrixAt(this.dark++, this.M)
    }
    if (this.doors.length) {
      this.doors[0].rotation.set(C.door * 0.5, -C.door * 1.15, 0)
      this.doors[1].rotation.set(-C.door * 0.5, -C.door * 1.15, 0)
    }
    for (const p of this.panes) p.visible = !this.within
    this.ride(this.within, pix) // from inside one looks through the glass
    {
      const real = this.as || this.gl.getPixelRatio()
      this.reals.levels(
        R.flat,
        pix * real,
        ex,
        ey,
        R.ez,
        !done,
        dt,
        R.flat ? 0 : (this.h * real) / 2 / Math.tan(0.55),
        (x, y, z, r) => this.inside(x, y, z, r),
        Math.max(
          this.blocks ? SHARE : 0,
          (R.flat || R.play === 'intro' ? ABOVE : ROOM) -
            this.rest -
            (this.cab.visible ? (this.real?.triangles ?? 0) : 0),
        ),
        R.visit ? id => R.visit!.def.show[R.shown]?.id === id : null,
        this.coming(),
      )
      this.reals.update(t, g, done, this.list)
      this.reals.shadows(this.gl, g, done)
      for (let i = 0; i < this.houses.length; i++) {
        let on = !done || !this.list
        if (!on)
          for (const b of this.inTile[i])
            if (this.list![b]) {
              on = true
              break
            }
        this.houses[i].visible = on
      }
    }
    for (const p of this.pads) {
      const S = grow.sites[p.site],
        u = done
          ? 1
          : this.reals.of(p.view.launch.building)
            ? p.view.launch.running
              ? 1
              : clamp((g - S.start - S.seconds) * 4, 0, 1)
            : clamp((g - S.start) / S.seconds, 0, 1)
      p.view.group.scale.z = Math.max(0.001, u)
      const l0 = p.view.launch,
        sight = !done || this.inside(l0.x, l0.y, 115, 135)
      p.view.group.visible = u > 0 && sight
      if (!sight) {
        p.view.sleep()
        continue
      }
      /* out of the picture the flight goes on as a number, nothing else */ p.view.update(R.flat)
      if (this.blocks) {
        const l = p.view.launch,
          q = l.pose
        this.rest0 ??= q.booster[2]
        const up = (z: number, seen: number): number => (seen > 0 ? clamp((z - this.rest0!) / 40, 0, 1) : 1)
        this.blocks.gone(l.building + ':live_booster', up(q.booster[2], q.boosterSeen))
        this.blocks.gone(l.building + ':live_ship', up(q.ship[2] - (this.rest1 ??= q.ship[2]) + this.rest0, q.shipSeen))
        if (this.kept?.bytes) this.lifted(l.x, l.y, this.blocks.layer.lifted)
      }
    }
    n = 0
    if (done)
      for (const f of this.show.flocks) {
        f.update(t)
        for (let i = 0; i < f.count && n < MOST; i++, n++) {
          const s = 1.15 * f.look[i * 3 + 2]
          this.M.compose(
            this.V.set(f.at[i * 4], f.at[i * 4 + 1], f.at[i * 4 + 2] + 0.1),
            this.Q.setFromEuler(this.E.set(0, 0, f.at[i * 4 + 3])),
            this.S.set(s, s, s),
          )
          this.blue.setMatrixAt(n, this.M)
          this.blue.setColorAt(n, this.tint.set(0xffffff))
          this.flap.setXY(n, f.look[i * 3], f.look[i * 3 + 1])
        }
      }
    push(this.blue, n)
    if (n) sent(this.flap, n * 2)
    this.panel.update(dt, seated(R))
    this.lights.update(dt, this.cab.rotation.z, !this.within && !R.flat)
    this.lives.update(t, done)
    if (done)
      this.lives.cull(
        (x, y, z, r) =>
          this.inside(x, y, z, r) &&
          this.pointsAt(x, y, pix, R.flat) * r > (R.visit?.def.launch ? 24 : R.flat ? 9 : 14),
        R.flat ? null : (x, y) => this.pointsAt(x, y, pix, false),
      )
    // signs, bubbles, commits
    // from above the models speak for themselves: only what the pointer is on, or right next to, says its name; none in the opening
    const Y = this.labels,
      over = R.flat && R.play === 'tour' ? this.near() : -1
    Y.clear()
    if (R.play === 'tour')
      for (let j = 0; j < this.nameOf.length; j++) {
        const { i, label } = this.nameOf[j],
          q = B[i],
          S = grow.sites[this.siteOf[i]],
          tone = (this.tone[j] = R.flat ? clamp(this.tone[j] + (j === over ? dt * 8 : -dt * 5), 0, 1) : 0),
          seen = R.flat ? tone : 1
        if (seen <= 0 || (R.visit && q.state === 'free')) continue
        /* a building that shows its own name needs no label where that name can be read */ if (
          done &&
          low &&
          (this.reals.of(q.id) || (this.blocks && q.state === 'free')) /* its board says it */
        )
          continue
        if (low && (S.x - ex) ** 2 + (S.y - ey) ** 2 > 22500) continue
        const top = (q.launch ? 20 : q.state === 'free' ? 1.5 : q.height) + 0.6,
          r = this.roof[i]
        /* seen from below, the edge of the roof would hide it */ const up = R.flat
          ? 0
          : Math.min(9, (Math.max(0, top - R.ez) * r) / Math.max(r * 0.7, Math.hypot(S.x - ex, S.y - ey) - r))
        /* from above the rocket would stand before its name */ const by = q.launch && R.flat ? 40 : 0
        if (R.flat) {
          /* clear of the roof, and so far towards the camera that nothing stands before it: from above that does not move it in the picture */ const m =
              clamp((S.y - ey - (S.x - ex)) * Math.SQRT1_2 * RISE + R.ez * SLOPE + 300, 0, 150),
            k = m * RISE * Math.SQRT1_2
          Y.add(
            label,
            S.x + by * 0.7 + k,
            S.y - by - k,
            (by ? 2.5 : top + 9 / pix) + m * SLOPE,
            q.kind === 'garage' ? 1.5 : 2.6,
            seen,
          )
        } else Y.add(label, S.x + by * 0.7, S.y - by, by ? 2.5 : top + up, q.kind === 'garage' ? 1.5 : 2.6, seen)
      }
    if (done) for (const d of this.show.dinos) if (d.over) Y.add(this.gameOver, d.x, d.y, d.z + 8.6, 1.6, 1)
    if (g > TITLE_TO + 1) {
      /* the jokes come after the opening, and from above only where they are large enough to read */ const Z =
          this.show.chimneys,
        come = clamp(g - TITLE_TO - 1, 0, 1) * (R.play === 'intro' ? 0 : R.flat ? clamp(pix / 2.5 - 1.6, 0, 1) : 1)
      Z.at(t)
      if (come > 0)
        for (let i = 0; i < Z.count; i++)
          if (!low || (Z.X[i] - ex) ** 2 + (Z.Y[i] - ey) ** 2 < 5200) {
            const e = Math.hypot(Z.X[i] - ex, Z.Y[i] - ey, Z.Z[i] - R.ez),
              near = R.flat
                ? 1
                : Math.min(
                    (e - 14) / 14,
                    (72 - e) / 12,
                  ) /* further off, houses hide the chimney and the bubbles would hang in the sky without a reason */
            /* gone before the edge of the picture cuts it */ const rim =
              R.showing === 'visit'
                ? clamp(
                    (0.94 -
                      this.V.set(Z.X[i], Z.Y[i], Z.Z[i] + 2.2 + 1.2 * Z.size[i])
                        .applyMatrix4(cam.matrixWorldInverse)
                        .applyMatrix4(cam.projectionMatrix).y) /
                      0.1,
                    0,
                    1,
                  )
                : 1
            if (near > 0 && rim > 0)
              Y.add(
                Y.puffs + Z.label[i],
                Z.X[i],
                Z.Y[i],
                Z.Z[i] + 2.2,
                2.3 * Z.size[i],
                Z.alpha[i] * Math.min(1, near) * rim * come,
              )
          }
    }
    this.scenes.update(
      t,
      done && (low || R.tall < 230),
      (x, y, r) => (far(x, y) || !this.inside(x, y, 3, r) ? 0 : this.pointsAt(x, y, pix, R.flat)),
      F,
      Y,
      Y.puffs + this.show.chimneys.labels.length,
      push,
    )
    F.done(push)
    Y.done(R.flat ? (R.tall / this.h) * 17 : ((2 * Math.tan(R.fov / 2)) / this.h) * 15, 2 * Math.tan(R.fov / 2) * 0.042)
    for (; this.poked < this.show.commits.length; this.poked++) {
      const e = this.show.commits[this.poked]
      this.walls.get(e.building)?.c.add(e.at)
    }
    for (const q of this.walls.values()) {
      q.mesh.visible = done
      q.update(t)
    }
    if (R.visit) {
      this.lot(R.visit.def.show[R.shown]?.id ?? '', cam)
      /* where the upper edge is sky there is nothing to blur but a balloon */ const e = cam.matrixWorld.elements,
        z = e[6] / cam.projectionMatrix.elements[5] - e[10]
      this.bandHigh = Math.max(this.bandHigh, 1 - 0.14 * (1 - clamp((z + 0.06) / 0.08, 0, 1)))
    }
    push(this.shade, this.dark)
    if (this.baked !== this.houses.length && this.built) {
      this.baked = this.houses.length
      this.shadows()
    }
    this.gl.info.autoReset = false
    this.gl.info.reset()
    if (B0) {
      this.cab.updateMatrixWorld()
      const real = this.screen || devicePixelRatio || 1
      if (B0.layer?.standing) B0.layer.standing.brisk = R.play === 'intro' && R.clock > LEAVE - READY
      B0.fetch(dt, done, pix * real)
      {
        if (!B0.layer.spots.length) B0.layer.spots.push(this.shade, (this.contact ??= this.under()))
        const ride =
          done &&
          !R.flat &&
          this.cab.visible &&
          this.mirror &&
          Math.hypot(R.ex - this.cab.position.x, R.ey - this.cab.position.y, R.ez) < 45
        if (ride) {
          this.around ??= new Around(this.gl, B0.layer)
          this.around.every = this.mirrorEvery
          const p = this.cab.position
          this.around.step(p.x, p.y, p.z + 0.95, dt)
        } else this.around?.rest()
        this.contact!.visible = low && this.contacts
        B0.layer.glass = this.windows
      }
      B0.before(this.gl, done || this.standing(g) ? null : g, L, this.cab.visible && low ? this.cab.matrixWorld : null)
    }
    this.gl.autoClear = false
    {
      const real = (this.screen || devicePixelRatio || 1) / this.gl.getPixelRatio()
      /* on the way up the change waits until it has arrived */ this.finer(dt)
      const hy = this.hybrid(dt),
        keep = this.keeps(done)
      if (keep) B0!.layer.tend(t)
      if (keep && !R.flat) this.onDots(this.flat)
      const laid = this.lay(dt, keep)
      {
        /* from above: a slight strip at both edges while the whole city is in the picture, none near the houses */ const I =
            R.play === 'intro',
          k = clamp((260 - R.tall) / 160, 0, 1),
          m = clamp((R.tall / R.widest() - 0.5) / 0.4, 0, 1)
        this.tilt.ready(
          R.flat
            ? I
              ? 0.45 + 0.15 * k
              : 0.42 *
                m *
                m *
                (3 - 2 * m) *
                clamp(
                  (R.fits - 0.9) / 0.08,
                  0,
                  1,
                ) /* a very wide window: companies stand at the edges, nothing is soft there */
            : R.showing === 'visit' && !R.flying
              ? R.visit?.def.launch
                ? 0.3
                : 0.6
              : 0,
          /* sharp over the companies, soft only at the edges */ R.flat ? (I ? 0.07 + 0.09 * k : 0.07) : this.bandLow,
          R.flat ? (I ? 0.965 - 0.125 * k : 0.965 /* no company in the soft edge */) : this.bandHigh,
          dt,
        )
      }
      this.frame.draw(rows => {
        if (laid) {
          B0!.layer.did = false
          this.kept!.lay(cam as T.OrthographicCamera, this.now)
          if (R.flying || this.resting || (R.play === 'intro' && R.clock > LEAVE - READY)) B0!.calmly(cam, rows * real)
          B0!.calls = this.kept!.stat.calls + 1
          B0!.triangles = this.kept!.stat.triangles + this.kept!.stat.laid * 2
        } else {
          const L = B0?.layer
          if (hy && L) {
            this.kept!.lay(cam as T.OrthographicCamera, this.now, true)
            L.settleT = this.liveT
            L.settleM = -1
          }
          B0?.draw(cam, t, rows * real)
          if (L) L.settleM = 0
        }
        this.gl.render(this.scene, cam)
      }, this.tilt)
    }
    this.gl.autoClear = true
    this.fade.step(this.gl, R.snap, R.ghost)
    this.calls = this.gl.info.render.calls + (B0?.calls ?? 0)
    this.triangles = this.gl.info.render.triangles + (B0?.triangles ?? 0)
    B0?.ease(
      this.triangles,
      R.flat || R.play === 'intro' ? 480_000 : 290_000,
      R.flat || R.play === 'intro' ? Infinity : this.hard,
    )
    {
      const other = Math.max(
        40_000,
        this.triangles - this.reals.shownTriangles() - (this.cab.visible ? (this.real?.triangles ?? 0) : 0),
      )
      this.rest = other > this.rest ? other : this.rest + (other - this.rest) * 0.1
    }
  }
}
const WHEELS = [
    ['wheel_FL', true],
    ['wheel_FR', true],
    ['wheel_RL', false],
    ['wheel_RR', false],
  ] as const,
  DOORS = ['door_L', 'door_R'] as const
/** Does the visitor see the screen in the cab? */
export const seated = (r: Rig): boolean =>
  r.play === 'tour'
    ? r.showing === 'seat'
    : r.play === 'intro' &&
      r.clock > 18.2 /* the screen lights up as it comes into the picture: a dark one looks dead */
/** Only what is used goes to the graphics card. */
const push = (q: T.InstancedMesh, n: number): void => {
  q.count = n
  q.visible = n > 0
  if (!n) return
  sent(q.instanceMatrix, n * 16)
  const c = q.instanceColor
  if (c) sent(c, n * 3)
}
