import STAND_ from '../../city/stand.json' with { type: 'json' }
import * as T from 'three'
import { AROUND } from './around.ts'
import type { World } from '../sim/world.ts'
import type { Rig } from '../cam/rig.ts'
import { LEAVE, READY, PAD, TITLE_TO, type Growth } from '../show/growth.ts'
import { step, counted, far, note } from '../late.ts'
import { apart } from '#files'
import { fetched } from '../models.ts'
import { CityLayer } from '../layer/layer.ts'
import { LIGHT, SLOTS } from '../layer/light.ts'
import { bytes, has, head, tiles } from '../blocks.ts'
import { PHONE } from './steps.ts'
import { block } from './shapes.ts'
/** The baked city in the page: decides which blocks are fetched, which list of visible things is used, and gives its light to everything that moves. */

/** metres before the cab for which the finest level is fetched */ const AHEAD = 120
/** The lists of what can be seen belong to the files. As long as they were not made for these cameras, everything in the picture is drawn: right, only dearer. */ const LISTS = true
interface One {
  id: string
  tiles: string[]
  rect: number[] | null
  far: boolean
  mid: boolean
  near: boolean
  busy: boolean
  idle: number
  /** seconds until it is asked for again */ hold: number
}
/** what the shaders of moving things need to know beside the light itself */
/** where the cab stands (x, y, z, direction), for the light in it */ export const CABIN = new T.Vector4()
export const HERE = {
  cEnds: { value: [] as T.Vector2[] },
  cSlot: { value: -1 },
  cLayer: { value: 0 },
  cCabin: { value: CABIN },
}
const STANDS = STAND_ as unknown as Record<string, number[][]>
/** The cab as its shadow sees it: closed all round, a hair inside the real body. Cuts across it from back to front: x, lower edge, belt, roof, half width at the belt and at the roof. */
const hull = (): T.BufferGeometry => {
  const K = [
      [-2.08, 0.24, 0.62, 0.9, 0.8, 0.72],
      [-1.8, 0.19, 0.72, 0.98, 0.84, 0.62],
      [-1.3, 0.18, 0.84, 1.15, 0.84, 0.56],
      [-0.5, 0.18, 0.87, 1.35, 0.84, 0.5],
      [0.2, 0.18, 0.87, 1.31, 0.84, 0.5],
      [1.15, 0.18, 0.8, 0.95, 0.84, 0.6],
      [1.75, 0.19, 0.6, 0.73, 0.82, 0.6],
      [2.08, 0.26, 0.42, 0.55, 0.72, 0.5],
    ],
    P: number[] = [],
    I: number[] = []
  for (const [x, a, b, c, w, t] of K) P.push(x, w - 0.04, a, x, w, b, x, t, c, x, -t, c, x, -w, b, x, -w + 0.04, a)
  for (let k = 0; k + 1 < K.length; k++)
    for (let i = 0; i < 6; i++) {
      const a = k * 6 + i,
        b = k * 6 + ((i + 1) % 6)
      I.push(a, a + 6, b, b, a + 6, b + 6)
    }
  for (let i = 1; i < 5; i++) {
    const e = (K.length - 1) * 6
    I.push(0, i, i + 1, e, e + i + 1, e + i)
  }
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(P, 3))
  g.setIndex(I)
  return g
}
/** points of the screen: the largest error of a level in the ride */ const UTMOST = 3.2
export class Blocks {
  readonly layer: CityLayer
  readonly list: One[]
  private state: 'above' | 'road' = 'above'
  private turning = false
  private sun: T.Vector3
  private U: Record<string, T.IUniform>
  private world: World
  private rig: Rig
  private names: string[] = []
  private piece = -2
  private version = -1
  private free = false
  private ids: string[]
  /** longest call on the page's own thread while loading, in milliseconds */ longest = 0
  private casters = new T.Scene()
  private cars: T.InstancedMesh
  private folk: T.InstancedMesh
  private body: T.Mesh
  private n = 0
  private m = 0
  private M = new T.Matrix4()
  private c = new T.Vector3()
  constructor(gl: T.WebGLRenderer, world: World, rig: Rig) {
    this.world = world
    this.rig = rig
    this.layer = new CityLayer(gl, head!, bytes)
    this.layer.stand = STANDS
    this.layer.lean = PHONE
    this.U = this.layer.uniforms
    this.sun = (this.U.cSunC.value as T.Vector3).clone()
    this.list = head!.blocks.map(b => ({
      id: b.id,
      tiles: b.tiles,
      rect: b.rect,
      far: false,
      mid: false,
      near: false,
      busy: false,
      idle: 0,
      hold: 0,
    }))
    this.ids = world.net.pieces.map(p => p.id)
    // shapes that only throw a shadow: a car one metre long and wide, a person, the cab
    const many = (g: T.BufferGeometry, n: number): T.InstancedMesh => {
        const q = new T.InstancedMesh(g, undefined, n)
        q.frustumCulled = false
        q.instanceMatrix.setUsage(T.DynamicDrawUsage)
        q.count = 0
        return q
      },
      one = block(1, 1)
    this.cars = many(one, 40)
    this.folk = many(new T.CapsuleGeometry(0.2, 1.35, 2, 6).rotateX(Math.PI / 2).translate(0, 0, 0.9), 60)
    this.body = new T.Mesh(hull())
    this.body.matrixAutoUpdate = false
    this.body.frustumCulled = false
    this.casters.add(this.cars, this.folk, this.body)
  }
  /** What the first picture needs: the whole city in its simplest form. */
  async first(
    growth: Growth,
    order: (id: string) => string,
    road: boolean,
    /** second of the opening in which a piece of ground (left, bottom, right, top) comes into the picture */ seen:
      ((r: readonly number[]) => number) | null = null,
  ): Promise<void> {
    const slow = apart && !road && !!seen,
      t0 = performance.now(),
      b0 = fetched.bytes
    if (slow && has('things.first')) this.layer.early = 'things.first'
    step('light of the city')
    await this.layer.start()
    far(0.14)
    step('shape of the city')
    this.state = road ? 'road' : 'above'
    await this.layer.mode(this.state, true)
    if (!slow)
      await counted(
        0.14,
        road ? 0.5 : 0.62,
        this.list.map(b =>
          this.layer.far(b.id, true).then(() => {
            b.far = true
          }),
        ),
      )
    if (road) {
      await counted(
        0.5,
        0.62,
        this.list.map(b => this.layer.side(b.id, true)),
      )
      while (this.layer.waiting) this.layer.work(20)
    } // who starts on the road sees the turned-away sides at once
    const start = (): void => {
      const at = new Map(growth.sites.map(s => [s.building, s])),
        P = growth.sites.find(s => s.rocket),
        cape = new Set(
          P
            ? this.list
                .filter(b => b.rect && P.x > b.rect[0] && P.x < b.rect[2] && P.y > b.rect[1] && P.y < b.rect[3])
                .flatMap(b => b.tiles)
            : [],
        )
      for (const n of this.layer.ownerNames) {
        const [kind, id] = n.split(':'),
          s = at.get(kind === 'plot' || kind === 'live' ? id : kind === 'building' ? order(id) : n)
        if (s) this.layer.owner(n, s.start, s.seconds)
        else if (kind === 'trees') {
          let h = 0
          for (const c of id ?? '') h = (h * 31 + c.charCodeAt(0)) % 97
          this.layer.owner(n, id && cape.has(id) ? PAD - 0.6 + (h / 97) * 1.6 : -0.4 + (h / 97) * 4.4, 0.5)
        } else if (kind === 'late') this.layer.owner(n, id === 'people' ? 6.9 : 7.1, id === 'people' ? 1.4 : 1.2)
        else if (n === 'park') this.layer.owner(n, TITLE_TO, 0.4) /* under the big letters, once they stand */
        else if (n === 'houses') this.layer.owner(n, 2.2, 3.2)
        else this.layer.owner(n, -1, 0.5)
      }
    }
    if (slow) await this.stream(seen!, start, t0, b0)
    start()
    for (const id of tiles?.own ?? []) {
      this.layer.owner('plot:' + id, 1e12, 1)
      this.layer.gone('plot:' + id, 1)
    } // the page has a newer model: the baked one never starts and throws no shadow
  }
  /** From a web address: only what the opening shows in its first seconds has to be here before it begins. The rest comes while it runs, in the order in which it comes into the picture, and the opening begins when, at the speed measured so far, every block will be here in time. */
  /** what the first picture still needs goes first; then go() lets the rest of the blocks come */ private rushed = true
  go = (): void => {
    /* nothing waits */
  }
  /** bytes that had come when the opening could begin */ begun = 0
  private stream(seen: (r: readonly number[]) => number, start: () => void, t0: number, b0: number): Promise<void> {
    const size = new Map(head!.blocks.map(b => [b.id, b.bytes.far])),
      when = new Map(this.list.map(b => [b, b.rect ? seen(b.rect) : 0])),
      left = [...this.list].sort((a, b) => when.get(a)! - when.get(b)!),
      todo = [...left]
    let going = false,
      run = 0
    return new Promise((ok, no) => {
      const enough = (): void => {
        if (going) return
        const speed = (fetched.bytes - b0) / Math.max(0.05, (performance.now() - t0) / 1000)
        let sum = 3e5 /* cab and small moving parts */
        for (const b of left) {
          if (b.far) continue
          sum += size.get(b.id) ?? 5e5
          if (when.get(b)! < (sum / speed) * 1.4 + 1.2) return
        }
        going = true
        this.begun = fetched.bytes
        ok()
      }
      const next = (): void => {
        while (run < (going ? (this.rushed ? 0 : 2) : 4) && todo.length) {
          const b = todo.shift()!
          run++
          this.layer
            .far(b.id, () => !going)
            .then(
              () => {
                b.far = true
                if (going) start()
                else far(0.14 + (0.48 * left.filter(b => b.far).length) / left.length)
              },
              e => {
                if (going) {
                  note(e)
                  setTimeout(() => {
                    todo.push(b)
                    next()
                  }, 3000)
                } else no(e)
              },
            )
            .finally(() => {
              run--
              enough()
              next()
            })
        }
        /* the fine shapes of the repeated things come after the sides of the houses (layer.mend): on a slow line they took the line from them */
      }
      this.go = () => {
        this.rushed = false
        next()
      }
      next()
    })
  }
  /** Every block has its turned-away sides on the card: before that no picture from the road is whole. */
  get whole(): boolean {
    return this.layer.whole
  }
  private aim = [0, 0]
  /** metres from a place to a block, 0 inside; the wide surroundings come last */ private away(
    p: One,
    x: number,
    y: number,
  ): number {
    const r = p.rect
    return r ? Math.hypot(Math.max(r[0] - x, 0, x - r[2]), Math.max(r[1] - y, 0, y - r[3])) : 140
  }
  private near(p: One, x: number, y: number, more: number): boolean {
    const r = p.rect
    return !!r && x > r[0] - more && x < r[2] + more && y > r[1] - more && y < r[3] + more
  }
  /** Fetches what will be needed and lets go what is far behind. dots: real points of the screen per metre, from above. */
  fetch(dt: number, on: boolean, dots: number): void {
    const R = this.rig,
      L = this.layer,
      W = this.world.watch,
      P = this.world.net.pieces,
      flat = R.flat
    L.aim = this.aim
    if (R.visit) {
      this.aim[0] = R.lx
      this.aim[1] = R.ly
    } else {
      this.aim[0] = this.world.cab.x
      this.aim[1] = this.world.cab.y
    } // what is fetched first: round the cab, or round what is being shown
    // two states of the card: from above (sharp sun of the whole city, no fine pictures) and on the road (two fine blocks)
    if (!this.turning) {
      const want = flat ? 'above' : 'road'
      if (want !== this.state && (on || !flat)) {
        this.state = want
        this.turning = true
        this.piece = -2
        for (const b of this.list) b.near = false
        void L.mode(want)
          .catch(() => 0)
          .finally(() => {
            this.turning = false
          })
      }
    }
    if (this.turning && this.state !== 'road') return
    const busy = this.list.some(b => b.busy)
    if (flat) {
      if (on && dots > 5 && !busy)
        for (const b of this.list)
          if (!b.mid && (!b.rect || this.near(b, R.lx, R.ly, R.tall * R.aspect * 0.6 + 20))) {
            this.get(b, 'mid')
            break
          }
      return
    }
    let want: One | null = null
    const look = (x: number, y: number): void => {
      for (const b of this.list)
        if (this.near(b, x, y, 0)) {
          b.idle = 0
          if (!b.near && !want) want = b
        }
    }
    if (W.now >= 0) look(P[W.now].at[0], P[W.now].at[1])
    if (R.visit) look(R.lx, R.ly)
    for (let i = 0; i < W.count; i++) if (W.dist[i] < AHEAD) look(P[W.next[i]].at[0], P[W.next[i]].at[1])
    const now = want as One | null
    if (!busy) {
      // the own street first, then the nearest block that is not fine enough yet; one that found no room waits a while
      if (now && now.hold <= 0) {
        {
          let old: One | null = null,
            n = 0
          for (const b of this.list)
            if (b.near) {
              n++
              if (b.idle > 1 && (!old || b.idle > old.idle)) old = b
            }
          if (n >= SLOTS && old) {
            L.rest(old.id)
            old.near = false
          }
          this.get(now, 'near')
        }
      } else if (L.waiting < 8) {
        let q: One | null = null,
          d = 1e9
        for (const b of this.list) {
          if (b.hold > 0) continue
          const m = this.away(b, R.ex, R.ey)
          if (m < d && m < 150 && !b.mid) {
            d = m
            q = b
          }
        }
        if (q) this.get(q, 'mid')
      } /* the turned-away sides come from the layer too, but in a fixed order: the nearest are asked for here */
    }
    for (const b of this.list) {
      b.idle += dt
      b.hold -= dt
      if (b.idle > 12) {
        if (b.near) {
          L.rest(b.id)
          b.near = false
        }
        if (b.idle > 45)
          b.mid = false /* the layer throws it out itself when the room is short; asked for again it costs nothing if it is still there */
      }
    }
  }
  /** What stands at this place is on the card in its fine form (or finds no room there). */
  here(x: number, y: number): boolean {
    if (this.state !== 'road' || this.turning || !this.layer.whole) return false
    for (const b of this.list) if (this.near(b, x, y, 0) && !b.near && b.hold <= 0) return false
    return true
  }
  private get(b: One, what: 'mid' | 'near'): void {
    b.busy = true
    const L = this.layer
    void L[what](b.id)
      .then((ok: boolean) => {
        if (ok) {
          b[what] = true
          if (what === 'near') b.mid = true
        } else b.hold = 3
      })
      .catch(() => {
        b.hold = 2
      })
      .finally(() => {
        b.busy = false
      })
  }
  /** Which list holds for this camera: a piece of road (with the next ones while the visitor steers), a stop with its flight there, both on the flight back, the way down, from above. null: no list was made for it. */
  /** for comparing: with or without the lists */ lists = LISTS
  private stop = ''
  private with = ''
  private high = false
  private rows = new Set<string>(head?.views ?? [])
  private count = 0
  private within(d: number): number {
    const W = this.world.watch
    let n = 0
    while (n < W.count && W.dist[n] < d) n++
    return n
  }
  /** the turning circle the cab is at, -1 = none: it has a list of its own */ private circle(): number {
    const C = this.world.cab,
      G = this.world.net.map.gates
    for (let i = 0; i < G.length; i++) {
      const t = G[i].turn
      if (t?.list && (t.at[0] - C.x) ** 2 + (t.at[1] - C.y) ** 2 < 900) return i
    }
    return -1
  }
  private round = -1
  /** The camera is well beside all places its list was made for (another shape of window, a way that has changed since): there everything is drawn. */
  private astray(stop: string): boolean {
    const q = head?.spots?.[stop],
      R = this.rig
    if (!q) return false
    let m = 1e9
    for (const c of q.at) m = Math.min(m, (c[0] - R.ex) ** 2 + (c[1] - R.ey) ** 2 + (c[2] - R.ez) ** 2)
    return m > 81
  }
  private view(open: boolean): string | string[] | null {
    const R = this.rig,
      W = this.world.watch
    if (!this.lists) return null
    if (R.flat) return open ? 'grow' : 'bird'
    if (R.play === 'intro') return 'dive'
    if (R.play !== 'tour' || R.aloft) return null // between sky and street no list holds: with the street's list half the city would be missing
    const v = R.visit
    if (v) {
      this.stop = 'stop:' + v.def.at
      return this.astray(this.stop) ? null : this.stop
    }
    if (!R.flying) this.stop = ''
    if (this.stop && this.astray(this.stop)) return null
    if ((!['seat', 'behind', 'wheel', 'drone'].includes(R.showing) && !R.flying) || R.showing === 'rocket' || W.now < 0)
      return null
    const free = this.world.cab.mode !== 0,
      soon = free ? 16 : 5 /* the list of the next piece comes in good time: it is put together ahead */,
      count = this.within(soon),
      high = R.showing === 'drone' || (R.flying && !this.stop),
      round = this.circle()
    if (
      this.round !== round ||
      this.high !== high ||
      this.piece !== W.now ||
      this.free !== free ||
      (free && this.version !== W.version) ||
      this.count !== count ||
      this.with !== this.stop
    ) {
      this.round = round
      this.high = high
      this.piece = W.now
      this.free = free
      this.version = W.version
      this.count = count
      this.with = this.stop
      this.names = [this.ids[W.now]]
      if (this.stop) this.names.push(this.stop)
      for (let i = 0; i < W.count && W.dist[i] < soon; i++) this.names.push(this.ids[W.next[i]])
      if (round >= 0 && this.rows.has(this.world.net.map.gates[round].turn!.list!))
        this.names.push(this.world.net.map.gates[round].turn!.list!)
      if (high)
        for (let i = 0, n = this.names.length; i < n; i++)
          if (this.rows.has(this.names[i] + '/drone')) this.names.push(this.names[i] + '/drone')
    }
    return this.names
  }
  /** Shadows of what moves near the cab: first `begin`, then everything with its place, then `draw`. */
  begin(x: number, y: number, z: number): void {
    this.n = this.m = 0
    this.c.set(x, y, z)
  }
  /** close enough for a real shadow? */ private by(x: number, y: number): boolean {
    return (x - this.c.x) ** 2 + (y - this.c.y) ** 2 < 225
  }
  /** true: this thing has its shadow now and needs no dark patch */
  car(m: T.Matrix4, l: number, w: number, h: number): boolean {
    const e = m.elements
    if (!this.by(e[12], e[13]) || this.n >= 40) return false
    this.M.makeScale(l, w, h).premultiply(m)
    this.cars.setMatrixAt(this.n++, this.M)
    return true
  }
  person(x: number, y: number, z: number): boolean {
    if (!this.by(x, y) || this.m >= 60) return false
    this.M.makeTranslation(x, y, z)
    this.folk.setMatrixAt(this.m++, this.M)
    return true
  }
  /** The rocket has left: its shadow goes with it. k: 0 = it stands, 1 = it is high up */
  gone(part: string, k: number): void {
    const q = k < 0.01 ? 0 : k > 0.99 ? 1 : k
    if (this.off.get(part) === q) return
    this.off.set(part, q)
    this.layer.gone('live:' + part, q)
  }
  private off = new Map<string, number>()
  /** Has anything that throws a moving shadow another place than in the picture of the shadows that is there? At a stop with nobody near nothing has, and that picture stays. */
  private cast = new Float32Array(21 + 100 * 16).fill(NaN)
  private moved(cabAt: T.Matrix4 | null): boolean {
    const B = this.cast
    let i = 0,
      other = false
    const put = (v: number): void => {
      const w = Math.fround(v)
      if (B[i] !== w) {
        B[i] = w
        other = true
      }
      i++
    }
    put(this.c.x)
    put(this.c.y)
    put(this.c.z)
    put(this.n)
    put(this.m)
    const e = cabAt?.elements
    for (let k = 0; k < 16; k++) put(e ? e[k] : 0)
    const A = this.cars.instanceMatrix.array,
      F = this.folk.instanceMatrix.array
    for (let k = 0; k < this.n * 16; k++) put(A[k])
    for (let k = 0; k < this.m * 16; k++) put(F[k])
    return other
  }
  /** The city itself, into the empty picture; everything of the page's own comes after it, into the same depth. light: how strong the sun is (the opening) */
  before(gl: T.WebGLRenderer, grown: number | null, light: number, cabAt: T.Matrix4 | null): void {
    const R = this.rig,
      L = this.layer
    const [s, l] = L.at(R.showing === 'visit' ? R.lx : this.c.x, R.showing === 'visit' ? R.ly : this.c.y)
    HERE.cSlot.value = R.flat ? -1 : s
    HERE.cLayer.value = l
    ;(this.U.cSunC.value as T.Vector3).copy(this.sun).multiplyScalar(light)
    L.grown(grown)
    L.view(this.view(grown !== null))
    if (!R.flat) {
      for (const [q, n] of [
        [this.cars, this.n],
        [this.folk, this.m],
      ] as const) {
        q.count = n
        q.visible = n > 0
        if (n) {
          q.instanceMatrix.clearUpdateRanges()
          q.instanceMatrix.addUpdateRange(0, n * 16)
          q.instanceMatrix.needsUpdate = true
        }
      }
      this.body.visible = !!cabAt
      if (cabAt) {
        this.body.matrix.copy(cabAt)
        this.body.matrixWorldNeedsUpdate = true
      }
      if (this.moved(cabAt)) {
        const auto = gl.autoClear
        gl.autoClear = true
        L.shadows(this.casters, this.c)
        gl.autoClear = auto
      }
    } else if (this.c.x < 1e4) {
      this.c.set(1e5, 0, 0)
      this.body.visible = this.cars.visible = this.folk.visible = false
      this.cast.fill(NaN)
      L.shadows(this.casters, this.c)
    }
    this.calls = this.triangles = 0
  }
  /** One strip of the picture. lines: how many real rows of the screen it has. */
  draw(cam: T.Camera, time: number, lines: number): void {
    const t = performance.now(),
      L = this.layer
    L.square = this.still()
    L.draw(cam, time, lines, !this.rig.flat)
    this.calls += L.stat.calls
    this.triangles += L.stat.triangles
    this.longest = Math.max(this.longest, performance.now() - t)
  }
  /** the fixed look from above, for a while yet; just before the way down begins its list is put together */ private still(): boolean {
    const R = this.rig
    return R.square && !(R.play === 'intro' && R.clock > LEAVE - READY)
  }
  /** The same for a picture whose city is laid down from what was kept: only what the files still need, and the list for the way down. */
  calmly(cam: T.Camera, lines: number): void {
    const L = this.layer
    L.square = this.still()
    L.ready(cam, lines)
  }
  calls = 0
  triangles = 0
  get bytes(): number {
    return this.layer.stat.bytes
  }
  /** Too much in the picture? Then the city may be a hair coarser: a level counts as good up to two real points of the screen instead of one, and up to UTMOST where there would still be more than `hard`. Slowly, so that nobody sees it. */
  ease(all: number, most: number, hard = Infinity): void {
    const L = this.layer,
      S = this.soft,
      t = this.coarse ? this.fine || L.tolerance : L.tolerance
    let n = t
    if (all > hard ? t >= S : t > S)
      n = all > hard ? Math.min(Math.max(S, UTMOST), t * 1.02) : all < hard * 0.88 ? Math.max(S, t * 0.99) : t
    else if (all > most) n = Math.min(S, t * 1.03)
    else if (all < most * 0.88) n = Math.max(this.least, t * 0.99)
    if (n < this.least) n = this.least
    if (!this.coarse) {
      L.tolerance = n
      return
    }
    this.fine = n
    if (Math.abs(n - L.tolerance) >= 0.3) L.tolerance = Math.round(n * 2) / 2
  }
  /** up to here the city gets coarser by itself when a picture holds many triangles (points of the picture). A phone with sharp dots has 3: a point is a third of what the eye resolves there. */ soft = 2
  /** a phone: the fineness moves in half steps. Every other value makes all lists anew, and it changed by a hundredth in nearly every picture: 8 MB of lists a second on the ride (iPhone). */ coarse = false
  private fine = 0
  /** the finest the city is ever drawn, in points of the picture: a phone with half as many dots again each way as before gets 1.5, which is the same shapes as before and not half as many triangles again */ least = 1
  /** which levels are loaded */ said(): string {
    const n = (k: 'far' | 'mid' | 'near'): number => this.list.filter(b => b[k]).length
    return `${this.state}: blocks far ${n('far')}, sides ${this.layer.whole ? 'all' : 'coming'}, mid ${n('mid')}, near ${n('near')} of ${this.list.length}`
  }
  /** The ground the page still has to paint itself: a picture, white where no baked block lies. */
  mask(box: readonly number[], size: number): Uint8Array {
    const c = document.createElement('canvas')
    c.width = c.height = size
    const g = c.getContext('2d', { willReadFrequently: true })!,
      [a, b, x, y] = box
    g.fillStyle = '#000'
    g.fillRect(0, 0, size, size)
    const put = (l: number[][], f: string, line: number): void => {
      g.fillStyle = g.strokeStyle = f
      g.lineWidth = line
      for (const p of l) {
        g.beginPath()
        for (let i = 0; i < p.length; i += 2) g.lineTo(((p[i] - a) / (x - a)) * size, ((p[i + 1] - b) / (y - b)) * size)
        g.closePath()
        g.fill()
        if (line) g.stroke()
      }
    }
    put(tiles!.open, '#fff', 4)
    put(tiles!.baked, '#000', 0)
    const d = g.getImageData(0, 0, size, size).data,
      o = new Uint8Array(size * size)
    for (let i = 0; i < o.length; i++) o[i] = d[i * 4]
    return o
  }
  /** Gives a material the light of the baked city. Its colour, roughness and metal stay its own. */
  lit<M extends T.Material>(m: M): M {
    return lit(m, this.U)
  }
}
const VAR = 'varying vec3 cWp; varying vec3 cWn; flat varying vec3 cFoot; flat varying vec3 cMine;'
/** The same sums as `moving()` of the layer, but for many copies in one drawing: every copy stands where its own matrix says. */
export function lit<M extends T.Material>(m: M, U: Record<string, T.IUniform>): M {
  const before = m.onBeforeCompile,
    key = m.customProgramCacheKey,
    std = (m as unknown as T.MeshStandardMaterial).isMeshStandardMaterial === true,
    place = (m.userData.place ??= { value: new T.Vector4(0, 0, 0, 0) }),
    own = (m.userData.own ??= { value: new T.Vector3(-1, 0, 0) })
  m.toneMapped = false
  ;(m as unknown as T.MeshLambertMaterial).fog = false
  if (std) (m as unknown as T.MeshStandardMaterial).envMap = null
  m.onBeforeCompile = (s, r) => {
    before.call(m, s, r)
    Object.assign(s.uniforms, U, HERE, AROUND, { cPlace: place, cOwn: own })
    s.vertexShader = s.vertexShader
      .replace(
        'void main() {',
        `${VAR} uniform vec4 cPlace; uniform vec3 cOwn;
#ifdef ENDS
uniform vec2 cEnds[ENDS]; flat varying float cEnd;
#endif
#ifdef DIM
precision highp sampler2DShadow; precision highp sampler2DArray; precision highp sampler2DArrayShadow; precision highp sampler3D; uniform int cSlot; uniform float dim; uniform vec4 cCabin; flat varying float cCab;${LIGHT}
#endif
void main() {
#ifdef DIM
/* inside the cab: one brightness of the sun for all of it, over four metres of road, so that the shadow of a pylon comes and goes softly; reckoned per corner, which costs almost nothing */ cCab=1.; if(dim<.99){ vec3 a=vec3(cos(cCabin.w),sin(cCabin.w),0.)*.55, c=cCabin.xyz+vec3(0.,0.,1.75); cCab=.25*(cSunAt(c-a*3.,cSB,0.,cSlot)+cSunAt(c-a,cSB,0.,cSlot)+cSunAt(c+a,cSB,0.,cSlot)+cSunAt(c+a*3.,cSB,0.,cSlot)); }
#endif`,
      )
      .replace(
        '#include <project_vertex>',
        `#include <project_vertex>
#ifdef OWNS
cMine=ownLight;
#else
cMine=cOwn;
#endif
{ mat4 cM=modelMatrix;
#ifdef USE_INSTANCING
 cM=modelMatrix*instanceMatrix; cFoot=cM[3].xyz;
#else
 cFoot=cPlace.w>.5?cPlace.xyz:vec3((cM*vec4(transformed,1.)).xy,0.);
#endif
#ifdef MANY
 cFoot=manyFoot;
#endif
#ifdef ENDS
 cEnd=1.; for(int i=0;i<ENDS;i++) cEnd=min(cEnd,smoothstep(1.5,20.,distance(cFoot.xy,cEnds[i])));
#endif
 cWp=(cM*vec4(transformed,1.)).xyz; mat3 q=mat3(cM); cWn=q*(objectNormal/vec3(dot(q[0],q[0]),dot(q[1],q[1]),dot(q[2],q[2]))); }`,
      )
    s.fragmentShader = s.fragmentShader
      .replace(
        'void main() {',
        `precision highp sampler2DShadow; precision highp sampler2DArray; precision highp sampler2DArrayShadow; precision highp sampler3D; ${VAR} uniform int cSlot; uniform float cLayer; uniform vec4 cCabin; flat varying float cCab;${LIGHT}\n#ifdef CAB\nuniform samplerCube aCube; uniform vec3 aAt[6]; uniform float aOn; vec3 aSee(vec3 d,float r){ vec3 a=abs(d); int i=a.x>a.y&&a.x>a.z?(d.x>0.?0:1):a.y>a.z?(d.y>0.?2:3):(d.z>0.?4:5); vec3 p=d*9.+cWp-aAt[i]; vec3 x=textureLod(aCube,p,clamp(1.2+r*8.4,.4,5.5)).rgb; return x*x*6.; }\n#endif\n#ifdef ENDS\nflat varying float cEnd;\n#endif\nvoid main() {\n#ifdef ENDS\n if(cEnd<fract(52.98*fract(dot(gl_FragCoord.xy,vec2(.06711,.005837))))) discard; /* where a road leaves the city, cars come and go softly */\n#endif\n`,
      )
      .replace(
        '#include <opaque_fragment>',
        `{ vec3 N=normalize(cWn), V=normalize(isOrthographic?vec3(viewMatrix[0][2],viewMatrix[1][2],viewMatrix[2][2]):cameraPosition-cWp); if(dot(N,V)<0.) N=-N; float R=.7,M=0.,day=1.;
#ifdef STANDARD
 R=roughnessFactor; M=metalnessFactor;
#endif
#ifdef DIM
 day=dim;
#endif
 float high=max(cFoot.z,distance(cFoot.xy,cCabin.xy)<4.?cCabin.z:0.); vec3 g=cMine.x>=0.?cMine:mix(cSkyAt(cFoot.xy,cSlot),vec3(.50,.47,.47),smoothstep(.15,.7,high)); /* on the bridge the measured light lies under it */ float up=N.z*.5+.5, low=clamp((cWp.z-cFoot.z)*1.1+.35,0.,1.); vec3 I=mix(vec3(.30,.255,.21)*(g/vec3(.55)),g*1.05,up)*mix(1.,low,1.-up)*day; 
#ifdef BARE
 float s=max(0.,sign(dot(N,cSB)))*day;
#else
 float s;
#ifdef DIM
 if(dim<.99){ s=cCab*day*.8; I*=1.35; } else
#endif
 s=cSunAt(cWp,N,0.,cSlot)*day;
#endif
 vec4 e=R<.62?vec4(cMirror(reflect(-V,N),R,cLayer),1.):vec4(0.); 
#ifdef CAB
#define GILT M>.3
#else
#define GILT M>.3&&diffuseColor.r>diffuseColor.b*2.2
#endif
 /* paint of the cab, and of the same cabs on the lift and in the yard of their maker: the mirrored city and a sky with a dark top, a bright rim and dark ground under it; the difference between them is what makes it look like metal */
 if(GILT)e.rgb=cGilt(e.rgb,reflect(-V,N),V);
#ifndef CAB
 else if(M>.3)e.rgb=cWarm(e.rgb,reflect(-V,N),I);
#else
 if(aOn>0.&&R<.62) { /* the street as it is now; metal gives it its own colour, and keeps the golden light of the studio */ vec3 q=aSee(reflect(-V,N),R); e.rgb=mix(e.rgb,M>.3?mix(q*vec3(1.42,1.02,.58),e.rgb*vec3(1.12,1.,.84),.4):q,aOn); e.w=1.; }
#endif
 vec3 c=cShine(diffuseColor.rgb,R,M,N,V,I,s,e)+totalEmissiveRadiance; gl_FragColor=vec4(cFilm(c),diffuseColor.a);
#ifdef CAB
 /* the film curve would turn a bright red into salmon */ if(vSurf.z<-.005) gl_FragColor.rgb=pow(min(vTint*(.95-vSurf.z*.9),vec3(1.)),vec3(.4545));
#endif
 }`,
      )
      .replace('#include <tonemapping_fragment>', '')
      .replace('#include <colorspace_fragment>', '')
      .replace('#include <fog_fragment>', '')
  }
  m.customProgramCacheKey = () => 'lit ' + key.call(m)
  return m
}
