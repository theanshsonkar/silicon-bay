import * as T from 'three'
import type { CityLayer } from './layer.ts'
/** The picture from above, kept. The camera there looks in one fixed direction, without perspective: what stands looks the same wherever the picture is moved to. So everything that stands is drawn once, with its depth, in squares like those of a map, and each picture only lays the squares down; what moves is drawn onto them and is hidden by the right houses. Dragging draws only the new squares at the edge, zooming scales the old ones until the new ones are there. */

/** dots of a square each way; one dot all round belongs to its neighbours, so that a scaled square has no seam */ export const SIDE = 256,
  INNER = SIDE - 2
const NEAR = -400,
  DEEP = 1600,
  /** seconds in which a new square comes over an old one */ FADE = 0.12,
  /** share of the dots of the picture of the whole city that lies below everything else */ COARSE = 0.5
/** a cut of the picture plane: middle (metres to the right and up), size in dots, metres per dot */ export interface Cut {
  a: number
  b: number
  w: number
  h: number
  px: number
}
interface Shelf {
  n: number
  colour: WebGLTexture | null
  deep: WebGLTexture | null
  room: number[]
}
interface Tile {
  px: number
  x: number
  y: number
  layer: number
  /** 0 to 1: how far it has come in */ a: number
  base: boolean
  /** state of the city it shows */ state: number
  stale: boolean
  /** the next second at which something in it comes to stand: until then it need not be made again */ until: number
  /** it holds what stood finished at this second of the opening (Infinity: everything) */ t: number
}
const VERT = `#version 300 es
layout(location=0) in vec4 q; layout(location=1) in vec4 m; uniform vec4 at; out vec3 u; flat out float k; void main(){vec2 c=vec2(gl_VertexID&1,gl_VertexID>>1),g=mix(q.xy,q.zw,c); u=vec3((1.+c*${INNER}.)/${SIDE}.,m.x); k=m.y; gl_Position=vec4((g-at.xy)*at.zw,0.,1.);}`
const FRAG = `#version 300 es
precision highp float; precision highp sampler2DArray; uniform sampler2DArray colour,deep; uniform float off,sharp; in vec3 u; flat in float k; out vec4 o;
void main(){vec4 c=texture(colour,u); float z=textureLod(deep,u,0.).r; gl_FragDepth=z>=1.?1.:z+off;
 if(sharp>0.){vec2 d=vec2(.75/${SIDE}.); vec3 m=(texture(colour,u+vec3(d,0.)).rgb+texture(colour,u+vec3(-d,0.)).rgb+texture(colour,u+vec3(d.x,-d.y,0.)).rgb+texture(colour,u+vec3(-d.x,d.y,0.)).rgb)*.25; c.rgb=clamp(c.rgb+sharp*(c.rgb-m),0.,1.);} /* a reduced square: what the reading between its dots took away */
 o=vec4(c.rgb,k);}`
export class Kept {
  /** the picture on the screen comes from the squares */ on = false
  /** new squares hold only what stood finished at this second of the opening; squares of an earlier second are made anew */ settle =
    Infinity
  /** The growing city is to be kept: the squares of the finished city are of no use for it. */ begin(t: number): void {
    this.settle = t
  }
  /** fineness (metres a dot) of the squares that lie under the growing city; they stay until the stage lets them go, also while squares of another fineness are being made. 0: none */ shown = 0
  /** how much a reduced square is sharpened */ sharp = 0.35
  /** at most so many milliseconds of making squares in one picture */ ms = Infinity
  /** at most so many squares made in one picture */ cap = Infinity
  /** when what comes to stand in each square (layer.settles), for the fineness `dueFor` */ due: Map<
    string,
    number[]
  > | null = null
  dueFor = 0
  /** shelves laid out since the page began */ rooms = 0
  private next(x: number, y: number, t: number): number {
    const a = this.due?.get(x + ' ' + y)
    if (!a || !this.due) return this.due ? Infinity : -Infinity
    for (const v of a) if (v > t) return v
    return Infinity
  }
  /** squares that do not hold the whole city go (the opening was left) */ forget(): void {
    for (const q of [...this.tiles]) if (!q.base && q.t < Infinity) this.drop(q)
    this.shown = 0
    this.settle = Infinity
  }
  private held(q: Tile): boolean {
    return this.shown > 0 && q.px === this.shown && this.px !== this.shown
  }
  /** the earliest second of the squares under this cut, -1 if one is missing or useless */ covered(
    now: Cut,
    px = this.px,
    /** nothing is ever made outside of this (metres) */ whole?: number[],
  ): number {
    const s = px * INNER,
      W = (now.w * now.px) / 2,
      H = (now.h * now.px) / 2
    let m = Infinity,
      l = now.a - W,
      r = now.a + W,
      b = now.b - H,
      t = now.b + H
    if (!s) return -1
    if (whole) {
      l = Math.max(l, whole[0])
      b = Math.max(b, whole[1])
      r = Math.min(r, whole[2])
      t = Math.min(t, whole[3])
    }
    for (let y = Math.floor(b / s + 1e-4); y * s < t - s * 1e-4; y++)
      for (let x = Math.floor(l / s + 1e-4); x * s < r - s * 1e-4; x++) {
        const q = this.index.get(this.key(px, x, y, false))
        if (!q || q.t < 0) return -1
        if (q.t < m) m = q.t
      }
    return m
  }
  /** for the readings: squares made in this picture, their drawings and triangles */ readonly stat = {
    made: 0,
    calls: 0,
    triangles: 0,
    laid: 0,
    missing: 0,
  }
  private g: WebGL2RenderingContext
  private r: T.WebGLRenderer
  private layer: CityLayer
  /** two shelves of squares: the coarse picture of everything, which stays there also during the ride, and the fine ones, which go soon after the view from above */ private shelf: Shelf[] =
    [
      { n: 0, colour: null, deep: null, room: [] },
      { n: 0, colour: null, deep: null, room: [] },
    ]
  private fb!: WebGLFramebuffer
  private to!: WebGLFramebuffer
  private rc: WebGLRenderbuffer | null = null
  private rd: WebGLRenderbuffer | null = null
  private p: WebGLProgram | null = null
  private at = new Map<string, WebGLUniformLocation | null>()
  private va!: WebGLVertexArrayObject
  private vb!: WebGLBuffer
  private quads = new Float32Array(8 * 512)
  private tiles: Tile[] = []
  private index = new Map<string, Tile>()
  private cam = new T.OrthographicCamera(-1, 1, 1, -1, NEAR, NEAR + DEEP)
  private px = 0
  private still = 0
  private wish = 0
  private seen = -1
  private basePx = 0
  X = new T.Vector3()
  private Y = new T.Vector3()
  private Z = new T.Vector3()
  private ax = 0
  private ay = 0
  private samples: number
  constructor(r: T.WebGLRenderer, layer: CityLayer, samples = 4) {
    this.r = r
    this.g = r.getContext() as WebGL2RenderingContext
    this.layer = layer
    this.samples = Math.min(samples, this.g.getParameter(this.g.MAX_SAMPLES) as number)
  }
  get bytes(): number {
    return (this.shelf[0].n + this.shelf[1].n) * SIDE * SIDE * 8 + (this.rc ? SIDE * SIDE * 8 * this.samples : 0)
  }
  private key(px: number, x: number, y: number, base: boolean): string {
    return `${base ? 'b' : px.toFixed(7)} ${x} ${y}`
  }
  /** room for squares, as a multiple of what one picture needs */ spare = 1.4
  /** triangles of a square of late, for judging whether one more fits into this picture */ private each = 0
  /** triangles of the squares made in the last picture */ private much = 0
  /** how many squares a picture of that size needs at most */ private count(w: number, h: number): number {
    return (Math.ceil(w / INNER) + 1) * (Math.ceil(h / INNER) + 1)
  }
  private make(k: number, n: number): void {
    const g = this.g,
      h = this.shelf[k]
    this.clear(k)
    h.n = n
    this.rooms++
    const tex = (f: number, near: boolean): WebGLTexture => {
      const t = g.createTexture()!
      g.bindTexture(g.TEXTURE_2D_ARRAY, t)
      g.texStorage3D(g.TEXTURE_2D_ARRAY, 1, f, SIDE, SIDE, n)
      for (const [a, b] of [
        [g.TEXTURE_MAG_FILTER, near ? g.NEAREST : g.LINEAR],
        [g.TEXTURE_MIN_FILTER, near ? g.NEAREST : g.LINEAR],
        [g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE],
        [g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE],
      ])
        g.texParameteri(g.TEXTURE_2D_ARRAY, a, b)
      return t
    }
    g.activeTexture(g.TEXTURE0)
    h.colour = tex(g.RGBA8, false)
    h.deep = tex(g.DEPTH_COMPONENT24, true)
    g.bindTexture(g.TEXTURE_2D_ARRAY, null)
    h.room = Array.from({ length: n }, (_, i) => n - 1 - i)
    if (this.rc) return
    const buf = (f: number): WebGLRenderbuffer => {
      const b = g.createRenderbuffer()!
      g.bindRenderbuffer(g.RENDERBUFFER, b)
      g.renderbufferStorageMultisample(g.RENDERBUFFER, this.samples, f, SIDE, SIDE)
      return b
    }
    this.rc = buf(g.RGBA8)
    this.rd = buf(g.DEPTH_COMPONENT24)
    g.bindRenderbuffer(g.RENDERBUFFER, null)
    this.fb = g.createFramebuffer()!
    g.bindFramebuffer(g.FRAMEBUFFER, this.fb)
    g.framebufferRenderbuffer(g.FRAMEBUFFER, g.COLOR_ATTACHMENT0, g.RENDERBUFFER, this.rc)
    g.framebufferRenderbuffer(g.FRAMEBUFFER, g.DEPTH_ATTACHMENT, g.RENDERBUFFER, this.rd)
    this.to = g.createFramebuffer()!
    g.bindFramebuffer(g.FRAMEBUFFER, null)
  }
  /** the program and its buffer; early, so that nothing waits for it later */
  start(): void {
    if (this.p) return
    const g = this.g,
      p = (this.p = g.createProgram()!)
    for (const [k, s] of [
      [g.VERTEX_SHADER, VERT],
      [g.FRAGMENT_SHADER, FRAG],
    ] as const) {
      const x = g.createShader(k)!
      g.shaderSource(x, s)
      g.compileShader(x)
      g.attachShader(p, x)
    }
    g.linkProgram(p)
    for (const n of ['at', 'colour', 'deep', 'off', 'sharp']) this.at.set(n, g.getUniformLocation(p, n))
    if (!g.getProgramParameter(p, g.LINK_STATUS) && !g.isContextLost())
      throw new Error('kept picture: ' + g.getProgramInfoLog(p))
    this.va = g.createVertexArray()!
    this.vb = g.createBuffer()!
    g.bindVertexArray(this.va)
    g.bindBuffer(g.ARRAY_BUFFER, this.vb)
    g.bufferData(g.ARRAY_BUFFER, this.quads.byteLength, g.DYNAMIC_DRAW)
    for (const i of [0, 1]) {
      g.enableVertexAttribArray(i)
      g.vertexAttribPointer(i, 4, g.FLOAT, false, 32, i * 16)
      g.vertexAttribDivisor(i, 1)
    }
    g.bindVertexArray(null)
    g.bindBuffer(g.ARRAY_BUFFER, null)
  }
  /** empties one shelf */ private clear(k: number): void {
    const g = this.g,
      h = this.shelf[k]
    if (h.colour) {
      g.deleteTexture(h.colour)
      g.deleteTexture(h.deep)
    }
    h.colour = h.deep = null
    h.n = 0
    h.room.length = 0
    for (const q of [...this.tiles])
      if (q.base === !k) {
        this.tiles.splice(this.tiles.indexOf(q), 1)
        const i = this.key(q.px, q.x, q.y, q.base)
        if (this.index.get(i) === q) this.index.delete(i)
      }
    if (k) this.px = 0
    else {
      this.basePx = 0
      this.on = false
    }
  }
  /** Lays the shelves out for a picture of this size now, so that nothing is laid out later. True: it did. */ shelfFor(
    w: number,
    h: number,
  ): boolean {
    const g = this.g,
      n = Math.min(g.getParameter(g.MAX_ARRAY_TEXTURE_LAYERS) as number, Math.ceil(this.count(w, h) * this.spare) + 2)
    if (n <= this.shelf[1].n && n >= this.shelf[1].n * 0.7) return false
    this.make(1, n)
    this.r.resetState()
    return true
  }
  /** every square the picture wants is there */ get ready(): boolean {
    return this.on && this.fine && this.stat.missing <= 0
  }
  /** The visitor has left the view from above: the fine squares go. all: the coarse ones too (memory is short, the city is gone). */
  free(all = false): void {
    const g = this.g
    if (this.shelf[1].n) this.clear(1)
    if (!all) return
    if (this.shelf[0].n) this.clear(0)
    if (this.rc) {
      g.deleteRenderbuffer(this.rc)
      g.deleteRenderbuffer(this.rd)
      g.deleteFramebuffer(this.fb)
      g.deleteFramebuffer(this.to)
      this.rc = this.rd = null
    }
    this.on = false
    this.seen = -1
  }
  /** During the ride: a square of the coarse picture now and then, so that it is there when the visitor goes up. */
  early(cam: T.Camera, whole: number[], w: number, h: number, tall: number): void {
    if (this.whole && this.seen === this.layer.news && this.ofPx === tall / h) return
    const c = this.nowhere
    c.a = (whole[0] + whole[2]) / 2
    c.b = (whole[1] + whole[3]) / 2
    c.w = w
    c.h = h
    c.px = this.ofPx = tall / h
    this.whole = false
    this.work(cam, c, c, whole, c.px, 0.1, 1, true)
    this.whole = this.wants.length === 0
  }
  private nowhere: Cut = { a: 0, b: 0, w: 1, h: 1, px: 1 }
  private ofPx = 0
  private whole = false
  /** are there fine squares to give back? */ get fine(): boolean {
    return this.shelf[1].n > 0
  }
  /** Something that stands has changed inside this cut of the picture plane (metres: left, bottom, right, top). */
  change(l: number, b: number, r: number, t: number): void {
    for (const q of this.tiles) {
      const s = q.px * INNER
      if (q.x * s < r && (q.x + 1) * s > l && q.y * s < t && (q.y + 1) * s > b) q.stale = true
    }
  }
  /** the place of a point of the city on the picture plane */ plane(
    x: number,
    y: number,
    z: number,
    o: number[] = [0, 0],
  ): number[] {
    o[0] = x * this.X.x + y * this.X.y + z * this.X.z
    o[1] = x * this.Y.x + y * this.Y.y + z * this.Y.z
    return o
  }
  /** Before the picture: makes what is missing, at most so many triangles. cam: gives the direction. now: what the picture shows. goal: where it is going. whole: everything that can ever be shown (metres), px of the picture of all of it. True: the squares can fill the picture. */
  work(
    cam: T.Camera,
    now: Cut,
    goal: Cut,
    whole: number[],
    wholePx: number,
    dt: number,
    most: number,
    coarse = false,
  ): boolean {
    const g = this.g,
      st = this.stat
    st.made = st.calls = st.triangles = 0
    this.start()
    this.quat.setFromRotationMatrix(cam.matrixWorld)
    this.cam.quaternion.copy(this.quat)
    cam.matrixWorld.extractBasis(this.X, this.Y, this.Z)
    // the coarse picture of everything
    const bp = wholePx / COARSE,
      bx0 = Math.floor(whole[0] / (bp * INNER)),
      by0 = Math.floor(whole[1] / (bp * INNER)),
      bx1 = Math.floor(whole[2] / (bp * INNER)),
      by1 = Math.floor(whole[3] / (bp * INNER)),
      nb = (bx1 - bx0 + 1) * (by1 - by0 + 1),
      n = coarse
        ? 0
        : Math.min(
            g.getParameter(g.MAX_ARRAY_TEXTURE_LAYERS) as number,
            Math.ceil(this.count(now.w, now.h) * this.spare) + 2,
          )
    if (this.shelf[0].n !== nb + 2) this.make(0, nb + 2)
    if (n > this.shelf[1].n || (n && n < this.shelf[1].n * 0.7)) this.make(1, n)
    if (this.basePx !== bp) {
      for (const q of [...this.tiles]) if (q.base) this.drop(q)
      this.basePx = bp
    }
    // which fineness: the one the picture is going to; while a hand still zooms, in steps
    if (Math.abs(goal.px / this.wish - 1) < 1e-4) this.still += dt
    else {
      this.still = 0
      this.wish = goal.px
    }
    if (this.px === 0 || (this.px !== goal.px && (this.still > 0.05 || Math.abs(Math.log(goal.px / this.px)) > 0.2)))
      this.px = goal.px
    // a block came in a finer form
    if (this.layer.news !== this.seen) {
      for (const [id, s] of this.layer.came)
        if (s > this.seen) {
          const r = this.layer.rectOf(id)
          if (!r) {
            for (const q of this.tiles) if (q.state < s) q.stale = true
          } else {
            let l = 1e9,
              b = 1e9,
              x = -1e9,
              t = -1e9
            for (let i = 0; i < 8; i++) {
              const [u, v] = this.plane(r[i & 1 ? 2 : 0], r[i & 2 ? 3 : 1], i & 4 ? 60 : 0)
              l = Math.min(l, u)
              x = Math.max(x, u)
              b = Math.min(b, v)
              t = Math.max(t, v)
            }
            for (const q of this.tiles)
              if (q.state < s) {
                const z = q.px * INNER
                if (q.x * z < x && (q.x + 1) * z > l && q.y * z < t && (q.y + 1) * z > b) q.stale = true
              }
          }
        }
      this.seen = this.layer.news
    }
    for (const q of this.tiles) if (q.a < 1) q.a = Math.min(1, q.a + dt / FADE)
    // what is wanted, nearest to the middle first; what nothing else covers comes before what only gets finer
    const s = this.px * INNER,
      W = (now.w * now.px) / 2,
      H = (now.h * now.px) / 2,
      gw = (goal.w * goal.px) / 2,
      gh = (goal.h * goal.px) / 2,
      vx = (now.a - this.ax) * 24,
      vy = (now.b - this.ay) * 24,
      pan = Math.abs(vx) < W && Math.abs(vy) < H
    this.ax = now.a
    this.ay = now.b
    const same = Math.abs(goal.px / now.px - 1) < 1e-3
    let l = goal.a - gw,
      r = goal.a + gw,
      b = goal.b - gh,
      t = goal.b + gh
    if (same) {
      l = Math.min(l, now.a - W)
      r = Math.max(r, now.a + W)
      b = Math.min(b, now.b - H)
      t = Math.max(t, now.b + H)
      if (pan) {
        const f = s * 1.25 /* ahead in the direction of the movement, at most a good square */
        if (vx < 0) l += Math.max(vx, -f)
        else r += Math.min(vx, f)
        if (vy < 0) b += Math.max(vy, -f)
        else t += Math.min(vy, f)
      }
    }
    l = Math.max(l, whole[0])
    b = Math.max(b, whole[1])
    r = Math.min(r, whole[2])
    t = Math.min(t, whole[3])
    const list = this.wants
    list.length = 0
    const add = (base: boolean, px: number, x: number, y: number, more: number): void => {
      const q = this.index.get(this.key(px, x, y, base))
      if (q && !q.stale && (base || q.t >= this.settle)) return
      if (q && !q.stale && !base && q.t >= 0 && (q.until > this.settle || q.until === Infinity)) {
        q.t = this.settle
        return
      }
      /* nothing in it has come to stand since: it is the same picture */ const z = px * INNER,
        inside = x * z < now.a + W && (x + 1) * z > now.a - W && y * z < now.b + H && (y + 1) * z > now.b - H
      list.push({
        base,
        px,
        x,
        y,
        old: q ?? null,
        inside,
        rank:
          more +
          (inside ? 0 : 50) +
          (q ? 20 : 0) +
          Math.hypot((x + 0.5) * z - now.a, (y + 0.5) * z - now.b) / Math.hypot(W, H),
      })
    }
    for (let y = by0; y <= by1; y++) for (let x = bx0; x <= bx1; x++) add(true, bp, x, y, this.on ? 30 : -100)
    st.missing = 0
    if (!coarse)
      for (let y = Math.floor(b / s); y * s < t; y++)
        for (let x = Math.floor(l / s); x * s < r; x++) {
          const n0 = list.length
          add(false, this.px, x, y, 0)
          if (list.length > n0 && list[n0].inside && !list[n0].old) st.missing++
        }
    list.sort((p, q) => p.rank - q.rank)
    if (!coarse) this.tidy(now, l, b, r, t)
    const ROOM = this.shelf
    const paused = this.on && this.much > 80_000,
      t0 = performance.now()
    this.much = 0
    let begun = false
    for (const w of list) {
      if (st.made >= this.cap || (st.made && performance.now() - t0 > this.ms)) break
      if (paused && (!w.inside || !most) && !st.made)
        break /* what only lies ahead never comes in two pictures one after the other: spread thinly, no picture is late */
      if (
        (st.made &&
          st.triangles + this.each * (w.inside ? 0.6 : 1) > (w.inside && !w.old && this.on ? most * 1.3 : most)) ||
        st.made >= (this.on ? 5 : 12)
      )
        break
      let L = -1
      if (w.old && !(w.inside && this.on && w.old.state >= 0 && ROOM[w.base ? 0 : 1].room.length > (w.base ? 0 : 2)))
        L = w.old.layer
      else {
        const R = ROOM[w.base ? 0 : 1].room
        if (!R.length && (w.base || !this.make_(now))) {
          if (w.base) continue
          break
        }
        L = R.pop()!
      }
      if (!begun) {
        begun = true
        this.open()
      }
      this.square(w, L)
    }
    this.much = st.triangles
    if (begun) this.close()
    const full = !list.some(w => w.base && !this.index.get(this.key(w.px, w.x, w.y, true)))
    /* the coarse picture is enough to begin with: the fine squares come over it within a few pictures, those in the middle first */ if (
      !this.on &&
      full &&
      !coarse
    ) {
      this.on = true
      for (const q of this.tiles) if (q.base) q.a = 1
    }
    if (coarse) this.px = 0
    return this.on && full
  }
  private quat = new T.Quaternion()
  private wants: {
    base: boolean
    px: number
    x: number
    y: number
    old: Tile | null
    inside: boolean
    rank: number
  }[] = []
  private drops: Tile[] = []
  private drop(q: Tile): void {
    const i = this.tiles.indexOf(q)
    if (i < 0) return
    this.tiles.splice(i, 1)
    this.shelf[q.base ? 0 : 1].room.push(q.layer)
    const k = this.key(q.px, q.x, q.y, q.base)
    if (this.index.get(k) === q) this.index.delete(k)
  }
  /** is this place all under finished squares of the present fineness? */ private under(q: Tile): boolean {
    const z = q.px * INNER,
      s = this.px * INNER,
      e = s * 1e-3
    for (let y = Math.floor((q.y * z + e) / s); y * s < (q.y + 1) * z - e; y++)
      for (let x = Math.floor((q.x * z + e) / s); x * s < (q.x + 1) * z - e; x++) {
        const n = this.index.get(this.key(this.px, x, y, false))
        if (!n || n === q || n.a < 1) return false
      }
    return true
  }
  private apart(q: Tile, l: number, b: number, r: number, t: number): boolean {
    const z = q.px * INNER
    return q.x * z > r || (q.x + 1) * z < l || q.y * z > t || (q.y + 1) * z < b
  }
  /** Squares that nobody needs any more give their room back. */
  private tidy(now: Cut, l: number, b: number, r: number, t: number): void {
    const D = this.drops,
      W = (now.w * now.px) / 2,
      H = (now.h * now.px) / 2
    D.length = 0
    for (const q of this.tiles) {
      if (!q.base && this.held(q)) continue
      if (q.base) {
        if (
          this.index.get(this.key(q.px, q.x, q.y, true)) !== q &&
          this.index.get(this.key(q.px, q.x, q.y, true))!.a >= 1
        )
          D.push(q)
        continue
      }
      const cur = q.px === this.px,
        own = cur && this.index.get(this.key(q.px, q.x, q.y, false)) === q
      if (
        own
          ? this.shelf[1].room.length < 12 &&
            this.apart(q, l, b, r, t) &&
            this.apart(q, now.a - W, now.b - H, now.a + W, now.b + H)
          : this.apart(q, now.a - W, now.b - H, now.a + W, now.b + H) ||
            (cur ? this.index.get(this.key(q.px, q.x, q.y, false))!.a >= 1 : this.under(q))
      )
        D.push(q)
    }
    for (const q of D) this.drop(q)
  }
  /** No room left: the old square whose place matters least goes. */
  private make_(now: Cut): boolean {
    let best: Tile | null = null,
      far = -1
    for (const q of this.tiles) {
      if (
        q.base ||
        this.held(q) ||
        (q.px === this.px &&
          this.index.get(this.key(q.px, q.x, q.y, false)) === q &&
          !this.apart(
            q,
            now.a - (now.w * now.px) / 2,
            now.b - (now.h * now.px) / 2,
            now.a + (now.w * now.px) / 2,
            now.b + (now.h * now.px) / 2,
          ))
      )
        continue
      const z = q.px * INNER,
        d = Math.hypot((q.x + 0.5) * z - now.a, (q.y + 0.5) * z - now.b)
      if (d > far) {
        far = d
        best = q
      }
    }
    if (!best) return false
    this.drop(best)
    return true
  }
  private open(): void {
    const g = this.g
    g.disable(g.SCISSOR_TEST)
    g.viewport(0, 0, SIDE, SIDE)
  }
  private square(w: Kept['wants'][0], L: number): void {
    const g = this.g,
      h = this.shelf[w.base ? 0 : 1],
      c = this.cam,
      z = w.px,
      S = this.layer.stat
    c.left = (w.x * INNER - 1) * z
    c.right = c.left + SIDE * z
    c.bottom = (w.y * INNER - 1) * z
    c.top = c.bottom + SIDE * z
    c.updateProjectionMatrix()
    c.position.copy(this.Z).multiplyScalar(300)
    c.updateMatrixWorld()
    g.bindFramebuffer(g.FRAMEBUFFER, this.fb)
    g.colorMask(true, true, true, true)
    g.depthMask(true)
    g.clear(g.COLOR_BUFFER_BIT | g.DEPTH_BUFFER_BIT)
    this.layer.piece(c, SIDE, w.base ? Infinity : this.settle)
    this.stat.made++
    this.stat.calls += S.calls
    this.stat.triangles += S.triangles
    this.each += (S.triangles - this.each) * 0.3
    g.bindFramebuffer(g.READ_FRAMEBUFFER, this.fb)
    g.bindFramebuffer(g.DRAW_FRAMEBUFFER, this.to)
    g.framebufferTextureLayer(g.DRAW_FRAMEBUFFER, g.COLOR_ATTACHMENT0, h.colour, 0, L)
    g.framebufferTextureLayer(g.DRAW_FRAMEBUFFER, g.DEPTH_ATTACHMENT, h.deep, 0, L)
    g.blitFramebuffer(0, 0, SIDE, SIDE, 0, 0, SIDE, SIDE, g.COLOR_BUFFER_BIT | g.DEPTH_BUFFER_BIT, g.NEAREST)
    g.invalidateFramebuffer(g.READ_FRAMEBUFFER, [g.COLOR_ATTACHMENT0, g.DEPTH_ATTACHMENT])
    const k = this.key(z, w.x, w.y, w.base),
      old = this.index.get(k)
    if (old && old.layer === L) {
      old.state = this.layer.news
      old.stale = false
      old.t = w.base ? Infinity : this.settle
      old.until = w.base || this.dueFor !== z ? -Infinity : this.next(w.x, w.y, this.settle)
    } else {
      const q: Tile = {
        t: w.base ? Infinity : this.settle,
        until: w.base || this.dueFor !== z ? -Infinity : this.next(w.x, w.y, this.settle),
        px: z,
        x: w.x,
        y: w.y,
        layer: L,
        a: w.inside && (this.on || !w.base) ? 0 : 1,
        base: w.base,
        state: this.layer.news,
        stale: false,
      }
      this.tiles.push(q)
      this.index.set(k, q)
    }
  }
  private close(): void {
    this.g.bindFramebuffer(this.g.FRAMEBUFFER, null)
    this.r.resetState()
    this.r.setRenderTarget(null)
  }
  /** Lays the squares into the current target, colour and depth. cam: the camera of this picture, with the same direction. */
  lay(
    cam: T.OrthographicCamera,
    now: Cut,
    /** under the growing city: only the present squares, at once and whole; the rest of the picture is drawn over them */ under = false,
  ): void {
    const g = this.g,
      Q = this.quads,
      W = (now.w * now.px) / 2,
      H = (now.h * now.px) / 2
    let n = 0,
      base = 0
    const put = (q: Tile): void => {
      if (n >= 512 || this.apart(q, now.a - W, now.b - H, now.a + W, now.b + H)) return
      const z = q.px * INNER
      Q.set([q.x * z, q.y * z, (q.x + 1) * z, (q.y + 1) * z, q.layer, under ? 1 : q.a, 0, 0], n++ * 8)
    }
    const s = this.px * INNER
    let whole = true
    if (!under)
      for (let y = Math.floor((now.b - H) / s + 1e-4); whole && y * s < now.b + H - s * 1e-4; y++)
        for (let x = Math.floor((now.a - W) / s + 1e-4); x * s < now.a + W - s * 1e-4; x++) {
          const q = this.index.get(this.key(this.px, x, y, false))
          if (!q || q.a < 1) {
            whole = false
            break
          }
        }
    if (!whole && !under) {
      for (const q of this.tiles) if (q.base) put(q)
      base = n
      const old = this.drops
      old.length = 0
      for (const q of this.tiles)
        if (!q.base && (q.px !== this.px || this.index.get(this.key(q.px, q.x, q.y, false)) !== q)) old.push(q)
      old.sort((a, b) => Math.abs(Math.log(b.px / this.px)) - Math.abs(Math.log(a.px / this.px)))
      for (const q of old) put(q)
      old.length = 0
    }
    for (const q of this.tiles)
      if (
        !q.base &&
        q.px === (under ? this.shown : this.px) &&
        this.index.get(this.key(q.px, q.x, q.y, false)) === q &&
        (!under || q.t >= 0)
      )
        put(q)
    this.stat.laid = n
    const p = cam.position,
      off = (p.x * this.Z.x + p.y * this.Z.y + p.z * this.Z.z - 300) / DEEP,
      U = this.at
    g.useProgram(this.p)
    g.bindVertexArray(this.va)
    g.bindBuffer(g.ARRAY_BUFFER, this.vb)
    g.bufferSubData(g.ARRAY_BUFFER, 0, Q, 0, n * 8)
    g.bindSampler(0, null)
    g.uniform1i(U.get('colour')!, 0)
    g.bindSampler(1, null)
    g.uniform1i(U.get('deep')!, 1)
    g.uniform4f(U.get('at')!, now.a, now.b, 1 / W, 1 / H)
    g.uniform1f(U.get('off')!, off)
    g.uniform1f(U.get('sharp')!, under ? this.sharp : 0)
    g.enable(g.DEPTH_TEST)
    g.depthFunc(g.ALWAYS)
    g.depthMask(true)
    g.colorMask(true, true, true, true)
    g.disable(g.CULL_FACE)
    g.disable(g.SCISSOR_TEST)
    g.disable(g.STENCIL_TEST)
    g.disable(g.POLYGON_OFFSET_FILL)
    g.enable(g.BLEND)
    g.blendEquation(g.FUNC_ADD)
    g.blendFuncSeparate(g.SRC_ALPHA, g.ONE_MINUS_SRC_ALPHA, g.ONE, g.ONE)
    for (const [k, from, many] of [
      [0, 0, base],
      [1, base, n - base],
    ]) {
      if (!many || !this.shelf[k].colour) continue
      g.activeTexture(g.TEXTURE0)
      g.bindTexture(g.TEXTURE_2D_ARRAY, this.shelf[k].colour)
      g.activeTexture(g.TEXTURE1)
      g.bindTexture(g.TEXTURE_2D_ARRAY, this.shelf[k].deep)
      for (const i of [0, 1]) g.vertexAttribPointer(i, 4, g.FLOAT, false, 32, from * 32 + i * 16)
      g.drawArraysInstanced(g.TRIANGLE_STRIP, 0, 4, many)
    }
    g.disable(g.BLEND)
    g.depthFunc(g.LEQUAL)
    g.bindVertexArray(null)
    this.r.resetState()
  }
}
