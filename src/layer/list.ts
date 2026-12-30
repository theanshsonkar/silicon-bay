import * as T from 'three'
/** The list of corners that a picture draws of everything that stands. It holds for a while, because it has a margin all round. The next one is put together ahead, a little in every picture, handed to the card in portions and only then taken: no picture has to wait for it. Only after a cut, or when something had to give way at once, is it made in one go. */
interface Runs {
  at: Uint32Array
  first: Uint32Array
  n: Uint32Array
  p: Float32Array
}
export interface ListBlock {
  id: string
  clusters: Float32Array
  ranges: Uint32Array
  /** per cluster the faces that show when the whole city fills the screen: where, how many */ whole: Uint32Array | null
  /** opening (layer.ts, times()) */ born?: Float32Array | null
  done?: Float32Array | null
  clear?: Float32Array | null
  on: boolean[]
  x: ({ at: number } | null)[]
  runs: (Runs | null | undefined)[]
  /** per level what of it shows from this stretch of the road, see road.ts */ road?:
    ({ at: Uint32Array; idx: Uint32Array } | null)[] | null
}
export interface Source {
  blocks: ListBlock[]
  store32: Uint32Array
  picked: Uint32Array
  /** goes up when something was added */ state: number
  /** goes up when something in use was taken away */ hard: number
  views: number
  both: boolean
  growing: boolean
  /** what stood finished at this second of the opening is in the kept picture and need not be listed; -1e9: nothing */ cut?: number
  /** second of the opening; null: everything stands */ T: number | null
  lastBorn: number
  lastDone: number
  /** what is left out in the fixed view from above */ less: { covered: boolean; quarter: boolean }
  /** metres from which a level may be taken from the lists of the road */ roadNear: number[]
  roadHolds(x: number, y: number, z: number): boolean
}
/** what one list was made for */
interface Made {
  /** opening: what stood finished at this second is left out, it lies in the kept picture */ cut: number
  /** opening: seconds between which this list holds */ from: number
  till: number
  flat: boolean
  up: boolean
  high: boolean
  grow: boolean
  state: number
  view: number
  lines: number
  tol: number
  /** made in a flight close over the ground: coarser, for everything rushes past */ rough: number
  /** made in any flight: put together and handed over twice as fast */ haste: boolean
  /** how much the lens may close or open */ near: number
  out: number
  /** distance to the ground in the middle */ dist: number
  hard: number
  n: number
  inner: number
  tri: number
  parts: number
  levels: number[]
  size: number
  aspect: number
  mv: number
  swing: number
  wide: number
  reach: number
  eye: Float64Array
  look: Float64Array
  side: Float64Array
  vp: T.Matrix4
}
const fresh = (): Made => ({
  cut: -1e9,
  from: -99,
  till: 1e9,
  flat: false,
  up: false,
  high: false,
  grow: false,
  state: -1,
  view: -1,
  lines: 0,
  tol: 0,
  rough: 1,
  haste: false,
  near: 0.08,
  out: 0.04,
  dist: 1,
  hard: -1,
  n: 0,
  inner: 0,
  tri: 0,
  parts: 0,
  levels: [0, 0, 0, 0],
  size: 1,
  aspect: 1,
  mv: 1,
  swing: 1,
  wide: 1.1,
  reach: 1,
  eye: new Float64Array(3),
  look: new Float64Array(3),
  side: new Float64Array(3),
  vp: new T.Matrix4(),
})
/** bytes for the card in one picture, milliseconds for putting together */ const /** the opening, seconds: a new list so often, each holds what begins until then */ RENEW = 0.35,
  AHEAD = 0.8,
  STEADY = 54 * 262144,
  HAND = 1536 * 1024,
  SPEND = 1.5,
  /** in a flight the next list is wanted sooner */ HASTE = 2
/** bytes that a list made in one go handed over since the last look */ let sent = 0
/** bytes of each room of a list on a phone, whose pictures hold fewer triangles (the most counted there: 8 MB at the dive); a list that needs more still gets it. Laying a room out anew while the city grows is what a phone bears worst. */
/** bytes of a list that go to the card in one picture. A phone gets a third: at the dive a second then carries about 25 MB instead of 53 (iPhone: 43 pictures in those seconds). */
export const PACE = {
  hand: 1536 * 1024,
  /** phones: what is put together goes to the card while the rest is still being put together: it is there some pictures sooner, and the whole rest has to go over in one picture less often, in the seconds in which the camera comes down */ ahead: false,
}
export const LEAN_ROOM = 36 * 262144
export class List {
  /** drawn now */ front = fresh()
  private next = fresh()
  private g: WebGL2RenderingContext
  ib: WebGLBuffer
  private room = 0
  private ib2: WebGLBuffer
  private room2 = 0
  private src: Source
  private out: Uint32Array<ArrayBuffer> = new Uint32Array(1 << 19)
  private n = 0
  private q = 0
  private stage: 'none' | 'making' | 'handing' = 'none'
  private handed = 0
  private A: Uint32Array = new Uint32Array(0)
  private P = new Float64Array(24)
  private end = -1
  private from = 0
  private last: ListBlock | null = null
  private scale = 1
  /** how much of the margin is used, how fast that goes, and how many pictures the last list took */ private used = 0
  private pace = 0
  /** what the camera uses up in one picture: share of the picture at the edges, angle under which things are seen, metres, turning */ private rate =
    [0, 0, 0, 0]
  private age = 0
  private took = 3
  private since = 0
  private idle = 0
  private was = new Float64Array(3)
  private speed = new Float64Array(3)
  /** turning of the last pictures, the most of it */ private turn = 0
  /** metres a picture, and how much faster that gets with every picture */ private pace3 = 0
  private held = 0
  private gain = 0
  private saw = new Float64Array(3)
  /** what used it up: place or edge, turning or facing, size */ readonly why = [0, 0, 0]
  /** for the readings: lists in all, and those made in one go */ made = 0
  sudden = 0
  private m = new T.Matrix4()
  private v = new T.Vector4()
  private inv = new T.Matrix4()
  /** steady: both rooms on the card are laid out once, large enough for the whole city, and stay. Laying out ten megabytes anew is felt in the one picture in which it happens. Otherwise (phones) they follow the need. */ private steady: boolean
  constructor(
    g: WebGL2RenderingContext,
    src: Source,
    steady = true,
    /** bytes of each room when steady */ room = STEADY,
  ) {
    this.g = g
    this.src = src
    this.steady = steady
    if (steady)
      this.out = new Uint32Array(
        room >> 2,
      ) /* the whole room at once: growing in the middle of the dive meant copying four megabytes in one picture */
    this.ib = g.createBuffer()!
    this.ib2 = g.createBuffer()!
    if (steady) {
      this.size(false, room)
      this.size(true, room)
    }
  }
  /** One list for just this picture, at once: a square of the kept picture from above (kept.ts). The room on the card only grows. */
  once(cam: T.Camera, lines: number, tolerance: number): void {
    this.steady = true
    this.square = this.exact(cam.matrixWorld.elements)
    this.stage = 'none'
    this.tight = true
    this.begin(cam, true, false, lines, tolerance, 0)
    this.tight = false
    this.go(true)
    sent += this.n * 4
  }
  private tight = false
  /** false: this list is for a mirror picture, seen from an eye that the lists of the road do not know */ road = true
  /** While something else fills the picture: gets ready for this camera, a little at a time, and never in one go. */
  calm(cam: T.Camera, lines: number, tolerance: number, square: boolean): void {
    const S = this.src,
      flat = (cam as T.OrthographicCamera).isOrthographicCamera === true,
      e = cam.matrixWorld.elements
    for (let k = 0; k < 3; k++) {
      this.speed[k] = 0
      this.was[k] = e[12 + k]
    }
    this.square = flat && square && this.exact(e)
    this.since++
    const busy = sent > HAND / 3
    sent = 0
    if (this.stage !== 'none') {
      if (busy && this.stage === 'handing' && this.held++ < 6)
        return /* a square of the kept picture was on its way in this one: the two take turns */
      this.held = 0
      this.go(false)
      return
    }
    const M = this.front
    if (
      this.worn(M, cam, flat) > 0.5 ||
      M.state !== S.state ||
      M.view !== S.views ||
      M.lines !== lines ||
      M.tol !== tolerance ||
      M.up !== this.square
    )
      this.begin(cam, flat, !flat && e[14] > (this.brisk ? 57 : 60), lines, tolerance, 0)
  }
  /** a fast flight begins: the first lists get its margin at once, for there is nothing to learn from yet */ brisk = false
  get busy(): boolean {
    return this.stage !== 'none'
  }
  get handing(): boolean {
    return this.stage === 'handing' || (this.stage === 'making' && this.handed > 0)
  }
  get bytes(): number {
    return this.room + this.room2
  }
  /** Everything from the start: after a change of mode, or when the card has forgotten all. */
  clear(): void {
    this.stage = 'none'
    this.front.hard = -1
  }
  /** the fixed direction from above, and it will last */ private square = false
  private exact(e: ArrayLike<number>): boolean {
    return e[8] > 0.605 && e[9] < -0.605 && e[10] > 0.514 && e[10] < 0.516
  }
  /** 0: just made for this camera, 1: its margin is used up; above that something could be missing */
  private worn(M: Made, cam: T.Camera, flat: boolean): number {
    const S = this.src
    if (
      M.hard !== S.hard ||
      (S.growing && !M.grow) /* the list of the growing city holds everything the standing one needs */ ||
      S.both
    )
      return 9
    if (M.grow && (S.T === null ? M.till < S.lastBorn : (S.T > M.till && M.till < S.lastBorn) || S.T < M.from - 0.02))
      return 9 /* something has begun that it does not hold */
    const e = cam.matrixWorld.elements
    if (M.up && (!flat || !this.exact(e)))
      return 9 /* made for the fixed picture from above: it lacks what only that never shows */
    const pe = cam.projectionMatrix.elements,
      dx = e[12] - M.eye[0],
      dy = e[13] - M.eye[1],
      dz = e[14] - M.eye[2],
      look = e[8] * M.look[0] + e[9] * M.look[1] + e[10] * M.look[2],
      size = pe[5],
      aspect = pe[0] / pe[5]
    if (Math.abs(aspect / M.aspect - 1) > 0.02) return 9
    if (
      !flat &&
      !M.flat &&
      !(M.high && e[14] > 25) /* one made high up is judged that way until the ground is near */
    ) {
      const turned = Math.min(look, e[0] * M.side[0] + e[1] * M.side[1] + e[2] * M.side[2]),
        z = size / M.size - 1
      const o = this.why
      o[0] = Math.hypot(dx, dy, dz) / M.mv
      o[1] = Math.acos(Math.min(1, turned)) / M.swing
      o[2] = z > 0 ? z / M.near : -z / M.out
      return Math.max(o[0], o[1], o[2])
    }
    // from high above: where do the edges of the picture lie in the one the list was made for?
    if (flat !== M.flat && look < (flat || !M.mv ? 0.9995 : 0.995)) return 9
    this.inv.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse).invert()
    let far = 1,
      mid = 1,
      midM = 1
    const V = this.v,
      I = this.inv.elements,
      B = M.vp.elements
    for (let i = 0; i < 10; i++) {
      const sx = i > 7 ? 0 : i & 1 ? 1 : -1,
        sy = i > 7 ? 0 : i & 2 ? 1 : -1,
        h = i & 4 ? 40 : 0
      let ax = I[0] * sx + I[4] * sy - I[8] + I[12],
        ay = I[1] * sx + I[5] * sy - I[9] + I[13],
        az = I[2] * sx + I[6] * sy - I[10] + I[14],
        w = I[3] * sx + I[7] * sy - I[11] + I[15]
      ax /= w
      ay /= w
      az /= w
      let bx = -e[8],
        by = -e[9],
        bz = -e[10]
      if (!flat) {
        bx = ax - e[12]
        by = ay - e[13]
        bz = az - e[14]
        const l = Math.hypot(bx, by, bz)
        bx /= l
        by /= l
        bz /= l
      }
      const t = bz < -0.001 ? Math.min(3000 + e[14] * 3, (h - az) / bz) : 3000
      V.set(ax + bx * t, ay + by * t, az + bz * t, 1)
      const x = B[0] * V.x + B[4] * V.y + B[8] * V.z + B[12],
        y = B[1] * V.x + B[5] * V.y + B[9] * V.z + B[13],
        q = B[3] * V.x + B[7] * V.y + B[11] * V.z + B[15]
      if (q <= 0) return 9
      if (i > 7) {
        mid = flat ? 1 : Math.hypot(V.x - e[12], V.y - e[13], V.z - e[14])
        midM = M.flat ? 1 : q
      } else far = Math.max(far, Math.abs(x / q), Math.abs(y / q))
    }
    const zoom = Math.log(size / mid / (M.size / midM)),
      along = dx * e[8] + dy * e[9] + dz * e[10],
      off = Math.sqrt(Math.max(0, dx * dx + dy * dy + dz * dz - along * along)),
      wide = Math.hypot(1 / pe[0], 1 / pe[5])
    // turned-away sides: seen from another place, other faces look towards the eye
    const face =
      flat && M.flat
        ? 0
        : flat !== M.flat
          ? (Math.acos(Math.min(1, look)) + (flat ? Math.hypot(1 / (M.size * M.aspect), 1 / M.size) : wide)) /
            (flat ? M.mv / M.dist + 0.05 : 0.075 + M.mv)
          : (off + Math.abs(along) * wide * 0.5) / M.mv
    const o = this.why
    o[0] = (far - 1) / (M.wide - 1)
    o[1] = face
    o[2] =
      zoom > 0.8
        ? 9
        : zoom > 0
          ? Math.min(0.99, zoom / 0.3)
          : -zoom /
            (this.brisk
              ? 0.6
              : 0.3) /* in the dive of the opening things may stay a little coarser: they rush towards one */
    return Math.max(o[0], o[1], o[2])
  }
  private learn(): void {
    const M = this.front,
      w = this.why,
      q = this.rate,
      a = Math.max(1, this.age),
      low = !M.flat && !M.high,
      one = (k: number, v: number): void => {
        q[k] = Math.max(q[k] * 0.92, v / a)
      }
    one(0, low ? w[1] * M.swing * 1.3 : w[0] * (M.wide - 1))
    one(1, low ? (w[0] * M.mv) / M.dist : M.high ? (w[1] * M.mv) / M.dist : 0)
    one(2, low ? w[0] * M.mv : Math.hypot(this.speed[0], this.speed[1], this.speed[2]) * a)
    one(3, low ? w[1] * M.swing : 0)
  }
  /** Called for every picture before it is drawn. */
  step(cam: T.Camera, lines: number, tolerance: number, square = true): void {
    const S = this.src,
      flat = (cam as T.OrthographicCamera).isOrthographicCamera === true,
      e = cam.matrixWorld.elements,
      high = !flat && e[14] > (this.brisk ? 57 : 60),
      before = this.used
    {
      const s = this.saw,
        d = Math.acos(Math.min(1, e[8] * s[0] + e[9] * s[1] + e[10] * s[2]))
      this.turn = Math.max(this.turn * 0.9, d < 0.1 ? d : 0)
      s[0] = e[8]
      s[1] = e[9]
      s[2] = e[10]
    }
    for (let k = 0; k < 3; k++) {
      const d = e[12 + k] - this.was[k]
      this.speed[k] =
        Math.abs(d) < (high ? 3 + 0.08 * Math.abs(e[14]) : 3) + 3 * Math.abs(this.speed[k])
          ? this.speed[k] * 0.5 + d * 0.5
          : 0 /* a cut; the dive of the opening begins 2900 m up and makes up to fifty metres in a picture */
      this.was[k] = e[12 + k]
    }
    {
      const v = Math.hypot(this.speed[0], this.speed[1], this.speed[2])
      this.gain = Math.max(this.gain * 0.7, v - this.pace3)
      this.pace3 = v
    }
    this.square = flat && square && this.exact(e)
    let r = this.worn(this.front, cam, flat)
    this.used = r
    this.since++
    this.age++
    const more = r - before
    if (more > 0 && more < 3) this.pace = Math.max(more, this.pace * 0.85)
    else this.pace *= 0.95
    if (r < 2.5) this.learn()
    if (r > 1) {
      // it cannot wait
      this.sudden++
      if (this.stage !== 'none') {
        this.go(true)
        r = this.worn(this.front, cam, flat)
      }
      if (r > 1) {
        this.begin(cam, flat, high, lines, tolerance, 0)
        this.go(true)
        r = this.worn(this.front, cam, flat)
      }
      this.used = Math.min(r, 1)
      return
    }
    if (this.stage !== 'none') {
      this.go(false)
      if (!this.busy) this.used = this.worn(this.front, cam, flat)
      return
    }
    const M = this.front,
      changed =
        M.state !== S.state ||
        M.grow !== S.growing ||
        M.cut > (S.cut ?? -1e9) /* it leaves out what the kept picture no longer holds */ ||
        M.view !== S.views ||
        M.lines !== lines ||
        M.tol !== tolerance ||
        M.up !== this.square ||
        (M.grow && S.T !== null && M.from <= S.lastDone && S.T > M.from + RENEW) ||
        (M.high && !high && !flat) ||
        (M.rough > 1 && Math.hypot(this.speed[0], this.speed[1], this.speed[2]) < 0.3)
    if (this.pausing > 0) this.pausing--
    if ((changed && !this.pausing) || (r > 0.15 && r + this.pace * (this.took + 2) > 0.9)) {
      this.begin(cam, flat, high, lines, tolerance, this.took)
      this.idle = 0
      this.go(false)
    } else if (++this.idle === 150 && this.room2 > 4 && !this.steady) this.size(true, 4) // at rest one list is enough
  }
  private size(back: boolean, bytes: number): void {
    const g = this.g
    g.bindVertexArray(null)
    g.bindBuffer(g.ELEMENT_ARRAY_BUFFER, back ? this.ib2 : this.ib)
    g.bufferData(g.ELEMENT_ARRAY_BUFFER, bytes, g.DYNAMIC_DRAW)
    if (back) this.room2 = bytes
    else this.room = bytes
  }
  private begin(cam: T.Camera, flat: boolean, high: boolean, lines: number, tol: number, ahead: number): void {
    const S = this.src,
      M = this.next,
      e = cam.matrixWorld.elements,
      pe = cam.projectionMatrix.elements
    M.flat = flat
    M.high = high
    M.up = this.square
    M.grow = S.growing
    M.cut = S.cut ?? -1e9
    {
      const soon = !this.tight && S.T !== null
      M.from = soon ? S.T! : -99
      M.till = soon ? S.T! + AHEAD : 1e9
    }
    M.state = S.state
    M.hard = S.hard
    M.view = S.views
    M.lines = lines
    M.tol = tol
    M.size = pe[5]
    M.aspect = pe[0] / pe[5]
    M.eye.set([e[12], e[13], e[14]])
    M.look.set([e[8], e[9], e[10]])
    M.side.set([e[0], e[1], e[2]])
    const fast = Math.hypot(this.speed[0], this.speed[1], this.speed[2]),
      hurry = fast > 0.5 && !(high && fast < e[14] * 0.0004) /* metres in one picture: a flight, no ride */,
      wait = this.took + 2
    M.dist = e[14] / Math.max(0.2, e[10])
    const q = this.rate,
      /** it is getting faster, a flight begins: nothing learned yet from the slower pictures (the cab never does that) */ sprint =
        this.brisk || this.gain < 0.015 || fast < 0.1
          ? 0
          : Math.min(2 + e[14] * 0.8, (fast + this.gain * wait) * wait * 1.2),
      room = (k: number, least: number, most: number): number =>
        Math.min(
          most,
          Math.max(least, (k === 3 ? Math.max(q[3], hurry ? this.turn : 0) : q[k]) * wait * 1.7),
        ) /* as much margin as the camera will need until the list after this one is there */
    M.mv = flat
      ? this.brisk && !this.square
        ? 0.18 /* made for the first pictures of the dive, whose rays are no longer all alike: walls turned away by so many radians are in it */
        : 0
      : high
        ? Math.max(2, M.dist * room(1, this.brisk ? 0.08 : 0.06, 0.4))
        : hurry
          ? Math.max(room(2, 2, 2 + e[14] * (this.brisk ? 0.95 : 0.8)), sprint)
          : Math.max(2, sprint)
    M.near = hurry
      ? 0.4
      : fast > 0.1 && !this.brisk
        ? 0.22 /* the lens closes at the beginning and at the end of a flight */
        : 0.08
    M.out = hurry ? (this.brisk ? 0.6 : 0.3) : 0.04
    M.swing =
      flat || high
        ? 0.05
        : !hurry
          ? room(3, Math.min(0.07, 0.1 / Math.max(pe[0], pe[5])), this.brisk ? 0.3 : 0.14)
          : room(3, Math.min(0.12, 0.17 / Math.max(pe[0], pe[5])), this.brisk ? 0.27 : 0.35)
    M.wide =
      flat || high
        ? 1 + room(0, this.brisk ? 0.3 : 0.12, 1.2)
        : (1 + M.swing * Math.max(pe[0] + 1 / pe[0], pe[5] + 1 / pe[5])) * (hurry ? 1.25 : 1)
    if (!flat && !high) {
      const most = hurry && !this.brisk ? Math.max(1.2, M.mv * 0.5) : 1.2,
        d =
          hurry && !this.brisk && !ahead
            ? most /* made at once: its margin lies ahead of the camera */
            : Math.min(fast * ahead, most),
        f = fast > 0 ? d / fast : 0
      for (let k = 0; k < 3; k++) M.eye[k] += this.speed[k] * f
    } // made for where the eye will be when it is ready
    if (this.tight) M.wide = 1
    M.vp.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)
    const w = this.m.copy(cam.projectionMatrix),
      P = this.P
    for (const k of flat ? [0, 5, 12, 13] : [0, 5, 8, 9]) w.elements[k] /= M.wide
    const m = w.multiply(cam.matrixWorldInverse).elements,
      pad = flat || high ? 0 : M.mv,
      sx = M.eye[0] - e[12],
      sy = M.eye[1] - e[13],
      sz = M.eye[2] - e[14]
    for (let i = 0; i < 6; i++) {
      const s = i & 1 ? -1 : 1,
        k = i >> 1
      let l = 0
      for (let j = 0; j < 4; j++) {
        const v = m[j * 4 + 3] + s * m[j * 4 + k]
        P[i * 4 + j] = v
        if (j < 3) l += v * v
      }
      l = 1 / Math.sqrt(l)
      for (let j = 0; j < 4; j++) P[i * 4 + j] *= l
      P[i * 4 + 3] += pad - (P[i * 4] * sx + P[i * 4 + 1] * sy + P[i * 4 + 2] * sz)
    }
    M.rough =
      !hurry || flat
        ? 1
        : high
          ? Math.min(
              3.5,
              1 + (160 * fast) / M.dist,
            ) /* in step with the way things move, so that one does not see it begin */
          : this.brisk
            ? Math.min(3.5, 2.2 + Math.max(0, e[14] - 14) * 0.04)
            : 2.2 /* a flight high up shows the whole city for a second: from there everything stands wide in the picture and rushes by */
    M.haste = hurry
    this.scale = (pe[5] * lines) / 2 / tol / M.rough
    this.A = S.picked
    this.n = this.q = this.handed = this.saved = 0
    this.end = -1
    this.from = 0
    this.last = null
    M.tri = M.parts = M.inner = 0
    M.levels.fill(0)
    this.stage = 'making'
    this.since = 0
    this.made++
  }
  /** corners for the card in one picture */ private portion(M: Made): number {
    return (M.haste ? PACE.hand * 1.5 : PACE.hand) >> 2
  }
  /** portions that went over while the list was still being put together */ private saved = 0
  /** and so many pictures the next one waits when only something small has changed: ready sooner must not mean made more often */ private pausing = 0
  private give(c: number): void {
    const g = this.g
    g.bindVertexArray(null)
    g.bindBuffer(g.ELEMENT_ARRAY_BUFFER, this.ib2)
    g.bufferSubData(g.ELEMENT_ARRAY_BUFFER, this.handed * 4, this.out, this.handed, c)
    this.handed += c
  }
  /** Goes on with the next list; all: until it is there. */
  private go(all: boolean): void {
    const M = this.next
    if (this.stage === 'making') {
      if (!this.make(all ? Infinity : M.haste ? SPEND * HASTE : SPEND)) {
        const c = Math.min(this.n - this.handed, this.portion(M))
        if (PACE.ahead && this.steady && c > 32768 && (this.handed + c) * 4 <= this.room2) {
          this.give(c)
          this.saved++
        }
        return
      }
      M.n = this.n
      this.stage = 'handing'
      const need = this.n * 4
      if (this.room2 < need || (!this.steady && this.room2 > need * 3 + 1e6)) {
        this.size(true, Math.max(4, Math.ceil((need * 1.12) / 262144) * 262144))
        this.handed = 0
      }
      if (!all) {
        if (!this.saved) return /* a small list, as on the ride: as ever */
        this.saved++
      }
    }
    const left = this.n - this.handed,
      c = all ? left : Math.min(left, this.portion(M))
    if (c > 0) this.give(c)
    if (this.handed < this.n) return
    this.next = this.front
    this.front = M
    this.age = this.since
    const b = this.ib,
      r = this.room
    this.ib = this.ib2
    this.room = this.room2
    this.ib2 = b
    this.room2 = r
    this.stage = 'none'
    this.pausing = all ? 0 : this.saved
    if (!all)
      this.took = Math.max(
        this.since +
          1 +
          this
            .saved /* the margins stay as wide as before: narrower ones would mean more lists, and more bytes, on the whole ride */,
        this.took * 0.9,
      )
  }
  private flush(): void {
    const c = this.end - this.from
    if (c <= 0) return
    const src = this.src.store32
    let out: Uint32Array<ArrayBuffer> = this.out,
      n = this.n
    if (n + c > out.length) {
      const q = new Uint32Array(Math.max(out.length * 2, n + c))
      q.set(out.subarray(0, n))
      this.out = q
      out = q
    }
    if (c < 48) for (let i = this.from; i < this.end; i++) out[n++] = src[i]
    else {
      out.set(src.subarray(this.from, this.end), n)
      n += c
    }
    this.n = n
    this.next.parts++
  }
  private add(src: Uint32Array, from: number, c: number): void {
    let out: Uint32Array<ArrayBuffer> = this.out,
      n = this.n
    if (n + c > out.length) {
      const q = new Uint32Array(Math.max(out.length * 2, n + c))
      q.set(out.subarray(0, n))
      this.out = q
      out = q
    }
    if (c < 48) for (let i = from; i < from + c; i++) out[n++] = src[i]
    else {
      out.set(src.subarray(from, from + c), n)
      n += c
    }
    this.n = n
    this.next.parts++
  }
  /** One pass over the clusters, at most ms milliseconds of it; true: done. */
  private make(ms: number): boolean {
    const t0 = performance.now(),
      M = this.next,
      S = this.src,
      A = this.A,
      P = this.P,
      flat = M.flat,
      up = M.up,
      mv = M.mv,
      scale = this.scale,
      ex = M.eye[0],
      ey = M.eye[1],
      ez = M.eye[2],
      e8 = M.look[0],
      e9 = M.look[1],
      e10 = M.look[2],
      grow = M.grow && M.from > -99,
      most = up ? (M.grow || !S.less.covered ? 2 : 1) : 3,
      coarse =
        up && !M.grow && S.less.quarter && (M.size * M.lines) / 2 <= 5 /* a point of the screen is 20 cm or more */,
      /** the same while the city grows, for what has nothing in front of it that still grows: there the picture is the one of the standing city */ coarseG =
        up && grow && S.less.quarter && (M.size * M.lines) / 2 <= 5
    let last = this.last,
      on = last
        ? (last.on[0] ? 1 : 0) | (last.on[1] ? 2 : 0) | (last.on[2] ? 4 : 0) | (last.on[3] ? 8 : 0)
        : 0 /* asked again: since the last piece of the list a level may have come or gone */,
      C = last ? last.clusters : S.blocks[0].clusters,
      R = last ? last.ranges : S.blocks[0].ranges,
      q = this.q,
      tri = M.tri
    const roads = this.road && !flat && !up && !M.high && !M.grow && !S.both && S.roadHolds(ex, ey, ez)
    const has = (k: number): boolean => {
      const a = R[k + 1]
      return !(a & 0x0fffffff) || ((on >> (a >>> 28)) & 1) === 1
    }
    for (; q < A.length; q++) {
      if ((q & 127) === 127 && performance.now() - t0 > ms) {
        this.last = last
        this.q = q
        M.tri = tri
        return false
      }
      const v = A[q],
        b = S.blocks[v >>> 24],
        c0 = v & 0xffffff,
        i = c0 * 8
      if (b !== last) {
        last = b
        C = b.clusters
        R = b.ranges
        on = (b.on[0] ? 1 : 0) | (b.on[1] ? 2 : 0) | (b.on[2] ? 4 : 0) | (b.on[3] ? 8 : 0)
        if (b.id === 'wide') {
          this.flush()
          this.from = this.end = -1
          M.inner = this.n
        }
      }
      if (!on) continue
      if (grow && b.born && b.born[c0] > M.till) continue
      if (b.done && b.done[c0] <= M.cut) continue /* it stands in the kept picture */
      const parts_ = grow && up && S.less.covered && b.clear && b.clear[c0] <= M.from ? 1 : most
      const x = C[i],
        y = C[i + 1],
        z = C[i + 2],
        r = C[i + 3]
      let off = false
      for (let k = 0; k < 24; k += 4)
        if (P[k] * x + P[k + 1] * y + P[k + 2] * z + P[k + 3] < -r) {
          off = true
          break
        }
      if (off) continue
      const X = ex - x,
        Y = ey - y,
        Z = ez - z,
        dist = Math.sqrt(X * X + Y * Y + Z * Z),
        w = flat ? scale : scale / Math.max(0.3, dist - r)
      let l = 3
      while (l > 0 && C[i + 4 + l] * w > 1) l--
      const j0 = c0 * 36
      while (l < 3 && !(has(j0 + l * 9) && has(j0 + l * 9 + 6))) l++
      const rd = roads && l > 1 && dist - r > S.roadNear[l] + mv ? b.road : null,
        rp = rd ? rd[l] : null
      if (rp) {
        const n = rp.at[c0 * 2 + 1]
        if (n) {
          this.flush()
          this.from = this.end = -1
          this.add(rp.idx, rp.at[c0 * 2], n)
          M.levels[l] += n / 3
          tri += n / 3
        }
        continue
      }
      const far = dist + r,
        big = (coarse || (coarseG && parts_ === 1)) && l === 3 && b.whole !== null
      for (let h = 0; h < parts_; h++) {
        const j = j0 + l * 9 + h * 3,
          a = R[j + 1],
          c = big && !h ? b.whole![c0 * 2 + 1] : a & 0x0fffffff,
          f = a >>> 28
        if (!c || !((on >> f) & 1)) continue
        const at = b.x[f]!.at
        if (
          up ||
          S.both ||
          !(
            on & 2
          ) /* its turned-away sides are not there yet: show the inside of the walls opposite, so that the house stays closed */
        ) {
          const s = at + R[j] + (big && !h ? b.whole![c0 * 2] : 0)
          M.levels[l] += c / 3
          tri += c / 3
          if (s !== this.end) {
            this.flush()
            this.from = s
          }
          this.end = s + c
          continue
        }
        const u = b.runs[f]!,
          p = u.p
        for (let k = u.at[(c0 * 12 + l * 3 + h) * 2], z1 = u.at[(c0 * 12 + l * 3 + h) * 2 + 1]; k < z1; k++) {
          const o = k * 5,
            sn = p[o + 4]
          if (sn < 9) {
            if (
              flat
                ? (p[o] * e8 + p[o + 1] * e9 + p[o + 2] * e10) * Math.sqrt(1 - sn * sn) + sn < -0.001 - mv
                : (p[o] * ex + p[o + 1] * ey + p[o + 2] * ez - p[o + 3]) * Math.sqrt(1 - sn * sn) + far * sn < -mv
            )
              continue
          }
          const c = u.n[k],
            s = at + u.first[k]
          M.levels[l] += c / 3
          tri += c / 3
          if (s !== this.end) {
            this.flush()
            this.from = s
          }
          this.end = s + c
        }
      }
    }
    this.flush()
    this.from = this.end = -1
    this.last = last
    this.q = q
    M.tri = tri
    return true
  }
}
