// @ts-nocheck
// drawing side of the baked city
import { Roads } from './road.ts'
import * as T from 'three'
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js'
import { alone, gate, gunzip as unzip, inline, late, NOTES, note, pause, stream, tries } from './open.ts'
import { LEAN_ROOM, List, type Source } from './list.ts'
import { BLOCKS, LIGHT, LIVE, LIVE_PX, SLOTS, frag, skyFrag, skyVert, vert } from './light.ts'

/** The baked city: two draw calls for everything that stands. */
interface Chunk {
  at: number
  bytes: number
  code: string
  count?: number
  stride?: number
}
interface File {
  head: Record<string, any>
  data: Uint8Array
  base: number
}
type Decode = (count: number, size: number, source: Uint8Array, mode: string) => Promise<Uint8Array>
/** notes for the reader of a failed start; a page may show them */
export { NOTES }
const gunzip = async (z: Uint8Array): Promise<ArrayBuffer> => alone(await unzip(z)),
  photos = gate(2),
  depths = gate(2)
/** unpacks beside the page; where the browser gives no answer from its worker, in the page itself */
const DECODE: Decode = (() => {
  let on = false,
    here = false
  const M = MeshoptDecoder as any,
    own = (n: number, z: number, u: Uint8Array, m: string): Uint8Array => {
      const o = new Uint8Array(n * z)
      M.decodeGltfBuffer(o, n, z, u, m)
      return o
    }
  return async (n, z, u, m) => {
    await M.ready
    if (!on) {
      on = true
      try {
        M.useWorkers(1)
      } catch (e) {
        here = true
        note('unpacker: ' + e)
      }
    }
    if (here) return own(n, z, u, m)
    try {
      return await late(M.decodeGltfBufferAsync(n, z, u, m) as Promise<Uint8Array>, 6000, 'unpacker')
    } catch (e) {
      if (!here) note(e)
      here = true
      return own(n, z, u, m)
    }
  }
})()
export interface Head {
  version: number
  light: any
  colours: Record<string, number[]>
  views: string[]
  /** lists for places along a stop: view number of the first, and the places */ spots?: Record<
    string,
    { first: number; at: number[][] }
  >
  blocks: {
    id: string
    tiles: string[]
    companies: string[]
    points: number[]
    triangles: number[]
    bytes: { far: number; side: number; mid: number; near: number }
    rect: number[] | null
  }[]
  things: { file: string }
  wide: { file: string }
  road?: { file: string }
}
/** at[cluster * 12 + level * 3 + part] = first run, the next entry = last. A run: first corner in the file, how many, direction (3), nearest plane, spread; spread 9 = shows both sides */
interface Runs {
  at: Uint32Array
  first: Uint32Array
  n: Uint32Array
  p: Float32Array
}
interface Span {
  at: number
  n: number
}
interface Block {
  /** opening: which groups each cluster has points of, and thing and order of every group (who()) */ gAt: Uint32Array
  gOf: Uint16Array
  gBy: Float32Array
  /** per cluster, in seconds of the opening: the first of it begins, nothing in front of it grows any more */ born: Float32Array | null
  done?: Float32Array | null
  clear: Float32Array | null
  i: number
  id: string
  far?: File['head']
  clusters: Float32Array
  /** per cluster: where the faces lie, and how many, that show when the whole city fills the screen */ whole: Uint32Array | null
  ranges: Uint32Array
  /** places of the points of each file, for runs() */ pos: (Uint16Array | null)[]
  /** road: runs of faces of one direction, per file (see runs()) */ runs: Runs[]
  seen: Uint8Array
  row: number
  nc: number
  np: number
  p0: number
  /** points and indices of far, side, mid, near */ v: (Span | null)[]
  x: (Span | null)[]
  /** on the card and may be drawn */ on: boolean[]
  used: number
  slot: number
  busy: boolean
  want: boolean
  live: { company: string; name: string; light: number[] }[]
}
/** what stands in one picture (or strip of a picture): the list of corners put together for it, and the camera it was made for */
/** fixed room, handed out in pieces */
class Room {
  free: Span[]
  size: number
  constructor(n: number) {
    this.size = n
    this.free = [{ at: 0, n }]
  }
  take(n: number): Span | null {
    n = (n + 63) & ~63
    for (const f of this.free)
      if (f.n >= n) {
        const s = { at: f.at, n }
        f.at += n
        f.n -= n
        return s
      }
    return null
  }
  give(s: Span): void {
    this.free.push({ ...s })
    this.free.sort((a, b) => a.at - b.at)
    for (let i = this.free.length - 1; i > 0; i--) {
      const a = this.free[i - 1],
        b = this.free[i]
      if (a.at + a.n === b.at) {
        a.n += b.n
        this.free.splice(i, 1)
      }
    }
  }
}
const FAR = 0,
  SIDE = 1,
  MID = 2,
  NEAR = 3,
  TIER = ['.far', '.side', '.mid', '.near']
const PORTION = 256 * 1024,
  LINE = 1024,
  /** bytes handed over in one picture. Handing over is quick, the card pays for it later: milliseconds of the page say nothing about it */ MOST =
    1024 * 1024,
  GENTLE = 400_000
type Job = (() => void) & { w?: number }
/** metres round the start of the ride in which every house must be complete before the camera comes down */ export const NEARBY = 350
const heavy = (w: number, f: () => void): Job => Object.assign(f, { w })
/** The repeated things without their finest shape: the corners and points that only it used are gone. The two coarse shapes stay where they are, in front. */
export function slim(
  p: Uint8Array,
  i: Uint32Array,
  above: number[],
  protos: { range: number[][] }[],
): { p: Uint8Array; i: Uint32Array; above: number[] } {
  const parts = protos.map(q => q.range[1]).filter(r => r[1] && r[0] >= above[1]),
    n = parts.reduce((s, r) => s + r[1], above[1]),
    out = new Uint32Array(n),
    to = new Int32Array(p.length >> 4).fill(-1),
    keep: number[] = []
  out.set(i.subarray(0, above[1]))
  let at = above[1],
    next = above[0]
  const seen = new Map<number, number>()
  for (const r of parts) {
    const old = seen.get(r[0])
    if (old !== undefined) {
      r[0] = old
      continue
    }
    const start = at
    for (let k = r[0]; k < r[0] + r[1]; k++) {
      const v = i[k]
      let w = v < above[0] ? v : to[v]
      if (w < 0) {
        w = to[v] = next++
        keep.push(v)
      }
      out[at++] = w
    }
    seen.set(r[0], start)
    r[0] = start
  }
  const q = new Uint8Array(next * 16)
  q.set(p.subarray(0, above[0] * 16))
  keep.forEach((v, k) => q.set(p.subarray(v * 16, v * 16 + 16), (above[0] + k) * 16))
  return { p: q, i: out.slice(0, at), above }
}
const LATE = /^(person|tuft)/
export class CityLayer {
  readonly stat = {
    calls: 0,
    triangles: 0,
    clusters: 0,
    things: 0,
    bytes: 0,
    loaded: 0,
    levels: [0, 0, 0, 0],
    /** how often the standing part was put together again */ rebuilt: 0,
    tris: { standing: 0, things: 0 },
  }
  /** a level is good when its error is smaller than this many points of the screen */ tolerance = 1
  /** light for everything that moves; goes into the uniforms of a material */ readonly uniforms: Record<
    string,
    T.IUniform
  >
  private g: WebGL2RenderingContext
  private r: T.WebGLRenderer
  private head: Head
  private load: (file: string) => Promise<ArrayBuffer>
  private blocks: Block[] = []
  private by = new Map<string, Block>()
  private md: any
  private vb!: WebGLBuffer
  private ib!: WebGLBuffer
  private vao!: WebGLVertexArrayObject
  private tv!: WebGLBuffer
  private ti!: WebGLBuffer
  private tvao!: WebGLVertexArrayObject
  private none!: WebGLVertexArrayObject
  private vr!: Room
  private ir!: Room
  private tex: Record<string, WebGLTexture> = {}
  private kind: Record<string, number> = {}
  private prog: Record<string, { p: WebGLProgram; u: Map<string, WebGLUniformLocation> }> = {}
  private stale = new Set<string>()
  private org = new Float32Array(BLOCKS * 4)
  private stp = new Float32Array(BLOCKS * 4)
  private protos: {
    name: string
    mid: number
    r: number
    error: number[]
    range: number[][]
    up?: (number[][] | null)[]
  }[] = []
  private pid = new Map<string, number>()
  private place = new Float32Array(16384 * 12)
  private pn = 0
  private ownerIds = new Map<string, number>()
  private owners = new Float32Array(2048 * 4).map((_, i) => (i % 4 ? 0 : -1000))
  private ownersNew = true
  private rect = new Float32Array(SLOTS * 4)
  private frame = new Float32Array(SLOTS * 4)
  private z = new Float32Array(SLOTS * 3)
  private slot: (Block | null)[] = Array(SLOTS).fill(null)
  private T: number | null = null
  private viewId: string | null | undefined = undefined
  private pick: number[] = []
  private picked: Uint32Array = new Uint32Array(0)
  private pickedPlaces: Uint32Array = new Uint32Array(0)
  /** corners of the triangles of all loaded files, kept in ordinary memory; what a picture needs is put together from them */ private store32 =
    new Uint32Array(0)
  /** the list of what is drawn, put together ahead */ standing!: List
  /** goes up when something came in */ private state = 0
  /** goes up when something in use had to go at once */ private hard = 0
  /** rooms given up, still in use by the list that is drawn */ private grave: {
    room: Room
    at: Span
    state: number
  }[] = []
  private views = 0
  private tStart = new Int32Array(2048)
  private tCount = new Int32Array(2048)
  private tMany = new Int32Array(2048)
  private list = new Uint16Array(LINE * 18)
  private jobs: Job[] = []
  private planes = new Float32Array(24)
  private m = new T.Matrix4()
  private live: { target: T.WebGLRenderTarget; cam: T.OrthographicCamera; at: T.Vector3 }
  private worker: Worker | null = null
  private alone = false
  private alone0!: (send: (m: any) => void) => (e: any) => Promise<void>
  private asks = new Map<number, (v: any) => void>()
  private askId = 0
  constructor(renderer: T.WebGLRenderer, head: Head, load: (file: string) => Promise<ArrayBuffer>) {
    this.r = renderer
    this.head = head
    this.load = load
    this.roads = new Roads(this.blocks as any, () => {
      this.state++
    })
    this.roads.store = () => this.store32
    const g = (this.g = renderer.getContext() as WebGL2RenderingContext)
    this.md = g.getExtension('WEBGL_multi_draw')
    const L = head.light,
      v = (a: number[]) => new T.Vector3(...a)
    const depth = new T.DepthTexture(LIVE_PX, LIVE_PX, T.UnsignedShortType)
    depth.compareFunction = T.LessEqualCompare
    depth.magFilter = depth.minFilter = T.LinearFilter
    this.live = {
      target: new T.WebGLRenderTarget(LIVE_PX, LIVE_PX, {
        depthTexture: depth,
        format: T.RedFormat,
        type: T.UnsignedByteType,
      }),
      cam: new T.OrthographicCamera(-LIVE / 2, LIVE / 2, LIVE / 2, -LIVE / 2, 0, 80),
      at: new T.Vector3(1e5, 0, 0),
    }
    this.live.cam.matrixAutoUpdate = false
    const U: Record<string, T.IUniform> = (this.uniforms = {
      cSR: { value: v(L.sr) },
      cSU: { value: v(L.su) },
      cSB: { value: v(L.sb) },
      cSunC: { value: v(L.sun) },
      cSky0: { value: v(L.grad.horizon) },
      cSky1: { value: v(L.grad.low) },
      cSky2: { value: v(L.grad.high) },
      cTime: { value: 0 },
      cLiveAt: { value: this.live.at },
      cRect: { value: Array.from({ length: SLOTS }, () => new T.Vector4()) },
      cFrame: { value: Array.from({ length: SLOTS }, () => new T.Vector4()) },
      cZ: { value: Array.from({ length: SLOTS }, () => new T.Vector3()) },
      cRectW: { value: new T.Vector4() },
      cFrameW: { value: new T.Vector4() },
      cZW: { value: new T.Vector3() },
      cLive: { value: depth },
      cWarm: { value: 1 },
    })
    for (const n of [
      'cGround',
      'cSun',
      'cNear',
      'cEnv',
      'cDepth',
      'cGroundW',
      'cSunW',
      'cNearW',
      'cDepthW',
      'cNoise',
      'cTone',
    ])
      U[n] = { value: null }
  }
  // ------------------------------------------------------------------ files
  private open(name: string): Promise<File> {
    return tries(() => this.open_(name))
  }
  private async open_(name: string): Promise<File> {
    const b = await this.load(name),
      n = new DataView(b).getUint32(0, true)
    this.stat.loaded += b.byteLength
    return this.loose({
      head: JSON.parse(new TextDecoder().decode(new Uint8Array(b, 4, n))),
      data: new Uint8Array(b),
      base: 4 + n,
    })
  }
  private raw(f: File, k: string): Uint8Array {
    const c = f.head.chunks[k] as Chunk & { own?: Uint8Array }
    if (c.own) return c.own
    return f.data.subarray(f.base + c.at, f.base + c.at + c.bytes)
  }
  private async gz(f: File, k: string): Promise<ArrayBuffer> {
    return gunzip(this.raw(f, k))
  }
  /** triangles and corners are gzipped on top of their own code: opened once, here */
  private async loose(f: File): Promise<File> {
    for (const k of ['points', 'index']) {
      const c = f.head.chunks[k]
      if (c?.code.endsWith('+gz')) {
        const d = new Uint8Array(await this.gz(f, k))
        f.head.chunks[k] = { ...c, code: c.code.slice(0, -3), at: 0, bytes: d.length, own: d }
      }
    }
    return f
  }
  private async points(f: File): Promise<Uint8Array> {
    const c = f.head.chunks.points as Chunk | undefined
    return c ? DECODE(c.count!, 16, this.raw(f, 'points'), 'ATTRIBUTES') : new Uint8Array(0)
  } // unpacked beside the picture, in a worker
  private async index(f: File): Promise<Uint32Array> {
    const c = f.head.chunks.index as Chunk | undefined
    if (!c) return new Uint32Array(0)
    const o = await DECODE(c.count!, 4, this.raw(f, 'index'), 'TRIANGLES'),
      x = new Uint32Array(o.buffer, o.byteOffset, c.count!)
    if (this.turned)
      for (let i = 0; i + 2 < x.length; i += 3) {
        const l = x[i + 2]
        x[i + 2] = x[i + 1]
        x[i + 1] = x[i]
        x[i] = l
      }
    /* the corner that gives a face its flat values comes first: see start() */ return x
  }
  private photo(f: File, k: string, y = 0, h = 0, w = 0, to?: number[]): Promise<ImageBitmap> {
    return tries(
      n =>
        photos(() =>
          n % 2 || this.blobs > 2
            ? this.plain(this.raw(f, k), y, h, w, to)
            : this.quick(f, k, y, h, w, to).catch(e => {
                this.blobs++
                throw e
              }),
        ),
      8,
    )
  }
  private blobs = 0
  /** the usual way: beside the page. It needs a Blob; where that fails the next try goes the other way */
  private quick(f: File, k: string, y: number, h: number, w: number, to?: number[]): Promise<ImageBitmap> {
    const b = new Blob([this.raw(f, k) as BlobPart], { type: 'image/webp' }),
      o = {
        colorSpaceConversion: 'none',
        premultiplyAlpha: 'none',
        ...(to ? { resizeWidth: to[0], resizeHeight: to[1], resizeQuality: 'medium' } : {}),
      } as ImageBitmapOptions
    const make = h ? createImageBitmap(b, 0, y, w, h, o) : createImageBitmap(b, o)
    return late(make, 8000, 'picture ' + k)
  }
  /** the same without the options some browsers stumble over: through an image and a canvas */
  private async plain(u: Uint8Array, y: number, h: number, w: number, to?: number[]): Promise<ImageBitmap> {
    const im = new Image()
    await late(
      new Promise((ok, no) => {
        im.onload = ok
        im.onerror = () => no(new Error('picture not readable'))
        im.src = inline(u, 'image/webp')
      }),
      8000,
      'plain picture',
    )
    const W = to?.[0] ?? (h ? w : im.naturalWidth),
      H = to?.[1] ?? (h || im.naturalHeight),
      c = document.createElement('canvas')
    c.width = W
    c.height = H
    const x = c.getContext('2d')!
    if (h) x.drawImage(im, 0, y, w, h, 0, 0, W, H)
    else x.drawImage(im, 0, 0, W, H)
    return late(createImageBitmap(c), 8000, 'canvas')
  }
  /** depth picture unpacked beside the main thread; also the nearest thing of every 8 x 8 points with its neighbours */
  private depth(u: Uint8Array, W: number, H: number, half = false): Promise<{ d: Uint16Array; b: Uint16Array }> {
    if (!this.worker && !this.alone) {
      const run = `const unzip=${stream.toString()};onmessage=async e=>{let{id,u,z,W,H,half}=e.data;try{z??=await unzip(u)}catch(x){postMessage({id,bad:String(x)});return}const n=W*H;let d=new Uint16Array(n);for(let y=0,i=0;y<H;y++)for(let x=0;x<W;x++,i++){const a=x?d[i-1]:0,b=y?d[i-W]:0,c=x&&y?d[i-W-1]:0,l=a<b?a:b,h=a<b?b:a;let p=a+b-c;p=p<l?l:p>h?h:p;const q=z[i]|z[n+i]<<8;d[i]=p+(q>>>1^-(q&1))}
if(half){const a=W>>1,b=H>>1,s=new Uint16Array(a*b);for(let y=0;y<b;y++)for(let x=0;x<a;x++){const i=2*y*W+2*x,p=d[i],q=d[i+1],r=d[i+W],t=d[i+W+1],lo=Math.min(p,q,r,t),hi=Math.max(p,q,r,t);s[y*a+x]=hi-lo<24?(p+q+r+t)/4:lo}d=s;W=a;H=b}
const w=W>>3,h=H>>3,t=new Uint16Array(w*h).fill(65535),o=new Uint16Array(w*h);for(let y=0;y<h*8;y++)for(let x=0;x<w*8;x++){const v=d[y*W+x],i=(y>>3)*w+(x>>3);if(v<t[i])t[i]=v}const f=new Float32Array(1),k=new Uint32Array(f.buffer),hf=v=>{if(v<6e-5)return 0;f[0]=v;return(k[0]>>>16&32768)|((k[0]>>>23&255)-112<<10)|(k[0]>>>13&1023)};for(let y=0;y<h;y++)for(let x=0;x<w;x++){let v=16383;for(let j=-1;j<2;j++)for(let i=-1;i<2;i++){const X=x+i,Y=y+j;if(X>=0&&Y>=0&&X<w&&Y<h)v=Math.min(v,t[Y*w+X])}o[y*w+x]=hf(v/16383)}for(let i=0;i<d.length;i++)d[i]=d[i]<<2|d[i]>>12;postMessage({id,d,b:o},[d.buffer,o.buffer])}`
      this.alone0 = new Function('postMessage', 'let onmessage;' + run + ';return onmessage') as any
      try {
        this.worker = new Worker(URL.createObjectURL(new Blob([run], { type: 'text/javascript' })))
      } catch (e) {
        this.alone = true
        note('depth: ' + e)
      }
      if (this.worker) {
        this.worker.onmessage = e => {
          this.asks.get(e.data.id)?.(e.data)
          this.asks.delete(e.data.id)
        }
        this.worker.onerror = e => {
          e.preventDefault()
          this.alone = true
          for (const [id, f] of this.asks) f({ id, bad: 'no thread' })
          this.asks.clear()
        }
      }
    }
    const here = async (): Promise<any> => {
      const z = new Uint8Array(await gunzip(u))
      return new Promise((ok, no) => {
        this.alone0(ok)({ data: { id: 0, z, W, H, half } }).catch(no)
      })
    }
    if (this.alone) return here()
    return depths(() => {
      if (this.alone) return here()
      const id = this.askId++
      return late(
        new Promise<any>((ok, no) => {
          this.asks.set(id, d => (d.bad ? no(new Error('depth: ' + d.bad)) : ok(d)))
          this.worker!.postMessage({ id, u: u.slice(), W, H, half })
        }),
        7000,
        'depth',
      ).catch(e => {
        note(e)
        if (++this.missed > 2) this.alone = true
        return here()
      })
    })
  }
  private missed = 0
  // ------------------------------------------------------------------ pictures on the card
  private store(name: string, kind: number, fmt: number, w: number, h: number, d: number, mips = 1): void {
    const g = this.g
    if (this.tex[name]) g.deleteTexture(this.tex[name])
    const t = g.createTexture()!
    this.tex[name] = t
    this.kind[name] = kind
    g.activeTexture(g.TEXTURE0)
    g.bindTexture(kind, t)
    if (d) g.texStorage3D(kind, mips, fmt, w, h, d)
    else g.texStorage2D(kind, mips, fmt, w, h)
    const size =
      { [g.RGBA8]: 4, [g.R8]: 1, [g.DEPTH_COMPONENT16]: 2, [g.R16F]: 2, [g.RGBA32F]: 16, [g.R16UI]: 2 }[fmt] ?? 4
    this.bytes.set(name, w * h * Math.max(1, d) * size * (mips > 1 ? 1.33 : 1))
    this.set(name, g.LINEAR, mips > 1 ? g.LINEAR_MIPMAP_LINEAR : g.LINEAR, g.CLAMP_TO_EDGE)
    if (fmt === g.DEPTH_COMPONENT16) {
      g.texParameteri(kind, g.TEXTURE_COMPARE_MODE, g.COMPARE_REF_TO_TEXTURE)
      g.texParameteri(kind, g.TEXTURE_COMPARE_FUNC, g.LEQUAL)
    }
  }
  private set(name: string, mag: number, min: number, wrap: number): void {
    const g = this.g,
      k = this.kind[name]
    for (const [a, b] of [
      [g.TEXTURE_MAG_FILTER, mag],
      [g.TEXTURE_MIN_FILTER, min],
      [g.TEXTURE_WRAP_S, wrap],
      [g.TEXTURE_WRAP_T, wrap],
    ])
      g.texParameteri(k, a, b)
  }
  private bind(name: string): number {
    const g = this.g
    g.activeTexture(g.TEXTURE0)
    g.bindTexture(this.kind[name], this.tex[name])
    g.pixelStorei(g.UNPACK_FLIP_Y_WEBGL, false)
    g.pixelStorei(g.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false)
    g.pixelStorei(g.UNPACK_COLORSPACE_CONVERSION_WEBGL, g.NONE)
    g.pixelStorei(g.UNPACK_ALIGNMENT, 1)
    g.bindBuffer(g.PIXEL_UNPACK_BUFFER, null)
    return this.kind[name]
  }
  private outer(name: string, kind: 'a' | '2' | '3'): void {
    const t = (T as any).ExternalTexture ? new (T as any).ExternalTexture(this.tex[name]) : new T.Texture()
    t.isDataArrayTexture = kind === 'a'
    t.isData3DTexture = kind === '3'
    if (/^cDepth/.test(name)) {
      t.isDepthTexture = true
      t.compareFunction = T.LessEqualCompare
    }
    if (kind === 'a') t.isArrayTexture = true
    const p = this.r.properties.get(t) as any
    p.__webglTexture = this.tex[name]
    p.__webglInit = true
    this.uniforms[name].value = t
  }
  // ------------------------------------------------------------------ start
  async start(): Promise<void> {
    /* Flat values of a face come from its LAST corner by the rule of WebGL, from its first by the rule of Apple's graphics. Safari therefore rewrites every index list that is drawn with flat values, each time it has changed: in the growing city about a million indices in nearly every picture, and its memory runs over (on an iPhone the page died at second 4 to 5 of the opening). Where the browser lets us choose the first corner we do, and turn every triangle once when its file is read. Phones only for now. */
    if ((this.lean || this.first) && !this.last) {
      const pv = this.g.getExtension('WEBGL_provoking_vertex') as {
        provokingVertexWEBGL(m: number): void
        FIRST_VERTEX_CONVENTION_WEBGL: number
      } | null
      if (pv) {
        pv.provokingVertexWEBGL(pv.FIRST_VERTEX_CONVENTION_WEBGL)
        this.turned = true
      }
    }
    const g = this.g,
      H = this.head,
      [tf, wf] = await Promise.all([this.open(this.early || 'things.bin'), this.open('wide.bin'), MeshoptDecoder.ready])
    // one room for all standing geometry: the far level of the whole city, and the faces turned away from the camera above of all blocks (6.8 MB for 17 blocks: these stay once they are there, from the road one sees nearly all of them), and a fixed share for the two finer files of the blocks round the visitor. When that is full, what was needed longest ago goes.
    const sum = (k: number, f: (b: Head['blocks'][0]) => number[], u: number) =>
        H.blocks.reduce((s, b) => s + f(b)[k] * u + 64, 0),
      big = (f: (b: Head['blocks'][0]) => number, n: number) =>
        H.blocks
          .map(f)
          .sort((a, b) => b - a)
          .slice(0, n)
          .reduce((s, v) => s + v + 64, 0),
      P = (b: Head['blocks'][0]) => b.points,
      X = (b: Head['blocks'][0]) => b.triangles
    this.vr = new Room(
      sum(0, P, 1) + sum(1, P, 1) + big(b => b.points[2], this.lean ? 3 : 4) + big(b => b.points[3], SLOTS + 1),
    )
    this.ir = new Room(
      sum(0, X, 3) +
        sum(1, X, 3) +
        big(b => b.triangles[2] * 3, this.lean ? 3 : 4) +
        big(b => b.triangles[3] * 3, SLOTS + 1),
    )
    this.store32 = new Uint32Array(this.ir.size)
    this.bytes.set('city', this.vr.size * 16)
    const mk = (n: number, data?: Uint8Array | Uint32Array, idx = false): WebGLBuffer => {
      const b = g.createBuffer()!,
        k = idx ? g.ELEMENT_ARRAY_BUFFER : g.ARRAY_BUFFER
      g.bindBuffer(k, b)
      if (data) g.bufferData(k, data as any, g.STATIC_DRAW)
      else g.bufferData(k, n, g.STATIC_DRAW)
      return b
    }
    const lay = (v: () => WebGLBuffer, i: () => WebGLBuffer): [WebGLVertexArrayObject, WebGLBuffer, WebGLBuffer] => {
      const a = g.createVertexArray()!
      g.bindVertexArray(a)
      const b = v()
      g.enableVertexAttribArray(0)
      g.vertexAttribIPointer(0, 4, g.UNSIGNED_SHORT, 16, 0)
      g.enableVertexAttribArray(1)
      g.vertexAttribIPointer(1, 4, g.UNSIGNED_BYTE, 16, 8)
      g.enableVertexAttribArray(2)
      g.vertexAttribPointer(2, 4, g.UNSIGNED_BYTE, true, 16, 12)
      const x = i()
      g.bindVertexArray(null)
      return [a, b, x]
    }
    ;[this.vao, this.vb, this.ib] = lay(
      () => mk(this.vr.size * 16),
      () => mk(16, undefined, true),
    )
    const tp = await this.points(tf),
      ti = await this.index(tf)
    this.colours(BLOCKS - 1, tf.head.colours)
    ;[this.tvao, this.tv, this.ti] = lay(
      () => mk(16),
      () => mk(16, undefined, true),
    )
    this.none = g.createVertexArray()!
    this.small =
      this.lean && !this.early ? slim(tp, ti, tf.head.above, tf.head.protos) : { p: tp, i: ti, above: tf.head.above }
    this.things(false, true)
    this.protos = tf.head.protos
    this.protos.forEach((p, i) => this.pid.set(p.name, i))
    this.org.set([...tf.head.origin, 0], (BLOCKS - 1) * 4)
    this.stp.set([tf.head.step, tf.head.step, tf.head.step, -1], (BLOCKS - 1) * 4)
    for (let i = 0; i < BLOCKS - 1; i++) this.stp[i * 4 + 3] = -1
    const A = g.TEXTURE_2D_ARRAY,
      D = g.TEXTURE_2D,
      W = wf.head,
      near = { light: [768, 768], sun: [1536, 1536], depth: [1024, 1024] }
    this.wide = wf
    this.slots(false)
    this.store('cGroundW', D, g.RGBA8, W.light[0], W.light[1], 0)
    this.store('cEnv', A, g.RGBA8, this.lean ? 128 : 256, this.lean ? 64 : 128, H.blocks.length, 7)
    g.texParameteri(A, g.TEXTURE_WRAP_S, g.REPEAT)
    this.store('cTone', g.TEXTURE_3D, g.RGBA8, 32, 32, 32)
    this.store('cNoise', D, g.RGBA8, 128, 128, 0, 8)
    this.set('cNoise', g.LINEAR, g.LINEAR_MIPMAP_LINEAR, g.REPEAT)
    for (const [n, f, w, h] of [
      ['groups', g.RGBA32F, 1024, BLOCKS * 4],
      ['owners', g.RGBA32F, 1024, 2],
      ['places', g.RGBA32F, 1024, 48],
      ['list', g.R16UI, 1024, 18],
    ] as [string, number, number, number][]) {
      this.store(n, D, f, w, h, 0)
      this.set(n, g.NEAREST, g.NEAREST, g.CLAMP_TO_EDGE)
    }
    const [gl_, tone] = await Promise.all([this.photo(wf, 'light'), this.gz(wf, 'tone'), this.around(true, true)])
    this.bind('cGroundW')
    g.texSubImage2D(D, 0, 0, 0, g.RGBA, g.UNSIGNED_BYTE, gl_)
    gl_.close()
    if (W.casters) {
      const d = new Uint16Array(await this.gz(wf, 'caster')),
        id = W.casters.names.map((n: string) => {
          let o = this.ownerIds.get(n)
          if (o === undefined) {
            o = this.ownerIds.size
            this.ownerIds.set(n, o)
          }
          return o
        }) as number[]
      for (let i = 0; i < d.length; i++) if (d[i]) d[i] = id[d[i] - 1] + 1
      this.cast = { w: W.casters.size[0], h: W.casters.size[1], d }
    }
    const t3 = new Uint8Array(tone),
      t4 = new Uint8Array(131072)
    for (let i = 0; i < 32768; i++) {
      t4[4 * i] = t3[3 * i]
      t4[4 * i + 1] = t3[3 * i + 1]
      t4[4 * i + 2] = t3[3 * i + 2]
      t4[4 * i + 3] = 255
    }
    deepen(t4)
    this.bind('cTone')
    g.texSubImage3D(g.TEXTURE_3D, 0, 0, 0, 0, 32, 32, 32, g.RGBA, g.UNSIGNED_BYTE, t4)
    this.bind('cNoise')
    g.texSubImage2D(D, 0, 0, 0, 128, 128, g.RGBA, g.UNSIGNED_BYTE, noise())
    g.generateMipmap(D)
    const U = this.uniforms,
      f = W.frame
    U.cRectW.value.set(W.rect[0], W.rect[1], W.rect[2] - W.rect[0], W.rect[3] - W.rect[1])
    U.cFrameW.value.set(...f.c, ...f.size)
    U.cZW.value.set(f.near, f.depth, f.size[0] / W.depth[0])
    this.outer('cEnv', 'a')
    for (const n of ['cGroundW', 'cNoise']) this.outer(n, '2')
    this.outer('cTone', '3')
    H.blocks.forEach((b, i) => {
      const q: Block = {
        i,
        id: b.id,
        clusters: new Float32Array(0),
        whole: null,
        ranges: new Uint32Array(0),
        pos: [],
        runs: [],
        seen: new Uint8Array(0),
        row: 0,
        nc: 0,
        np: 0,
        p0: 0,
        v: [null, null, null, null],
        x: [null, null, null, null],
        on: [false, false, false, false],
        used: 0,
        slot: -1,
        busy: false,
        want: false,
        live: [],
      }
      this.blocks.push(q)
      this.by.set(b.id, q)
    })
    for (const m of [false, true])
      for (const w of [false, true]) this.make((m ? 'many' : 'one') + (w ? '+' : ''), vert(m, w, !!this.md), frag(w))
    this.make('sky', skyVert, skyFrag)
    this.r.resetState()
  }
  private bytes = new Map<string, number>()
  /** set before start: for phones. The finest shape of the repeated things is left out, mirror pictures have half the size, and one block less keeps its middle level */ lean = false
  private small!: { p: Uint8Array; i: Uint32Array; above: number[] }
  private fine = false
  private wide!: File
  private road = false
  private turnNo = 0
  /** changes with every mode(): what was asked for before it is not written any more */ private era = 0
  /** repeated things: from above only their two coarse levels are on the card */
  /** shapes of the repeated things: all levels on the road, the two coarse ones from above. Sent in portions into new buffers, which take over at the end */
  private things(fine: boolean, now = false): void {
    const g = this.g,
      { p, i, above } = this.small,
      P = fine ? p : p.subarray(0, above[0] * 16),
      I = fine ? i : i.subarray(0, above[1]),
      i8 = new Uint8Array(I.buffer, I.byteOffset, I.byteLength),
      V = g.createBuffer()!,
      X = g.createBuffer()!,
      no = ++this.thingNo,
      step = now ? 1e9 : PORTION,
      jobs: Job[] = []
    /* two pictures for laying out the two rooms */ jobs.push(
      heavy(MOST, () => {
        g.bindBuffer(g.ARRAY_BUFFER, V)
        g.bufferData(g.ARRAY_BUFFER, P.length, g.STATIC_DRAW)
      }),
      heavy(MOST, () => {
        g.bindVertexArray(null)
        g.bindBuffer(g.ELEMENT_ARRAY_BUFFER, X)
        g.bufferData(g.ELEMENT_ARRAY_BUFFER, i8.length, g.STATIC_DRAW)
        g.bindBuffer(g.ELEMENT_ARRAY_BUFFER, null)
      }),
    )
    for (let a = 0; a < P.length; a += step)
      jobs.push(
        heavy(step, () => {
          g.bindBuffer(g.ARRAY_BUFFER, V)
          g.bufferSubData(g.ARRAY_BUFFER, a, P, a, Math.min(step, P.length - a))
        }),
      )
    for (let a = 0; a < i8.length; a += step)
      jobs.push(
        heavy(step, () => {
          g.bindVertexArray(null)
          g.bindBuffer(g.ELEMENT_ARRAY_BUFFER, X)
          g.bufferSubData(g.ELEMENT_ARRAY_BUFFER, a, i8, a, Math.min(step, i8.length - a))
          g.bindBuffer(g.ELEMENT_ARRAY_BUFFER, null)
        }),
      )
    jobs.push(() => {
      g.bindVertexArray(this.tvao)
      g.bindBuffer(g.ARRAY_BUFFER, V)
      g.vertexAttribIPointer(0, 4, g.UNSIGNED_SHORT, 16, 0)
      g.vertexAttribIPointer(1, 4, g.UNSIGNED_BYTE, 16, 8)
      g.vertexAttribPointer(2, 4, g.UNSIGNED_BYTE, true, 16, 12)
      g.bindBuffer(g.ELEMENT_ARRAY_BUFFER, X)
      g.bindVertexArray(null)
      g.bindBuffer(g.ARRAY_BUFFER, null)
      g.deleteBuffer(this.tv)
      g.deleteBuffer(this.ti)
      this.tv = V
      this.ti = X
      this.bytes.set('things', P.length + i8.length)
      this.fine = fine
    })
    if (now) for (const f of jobs) f()
    else
      for (const f of jobs)
        this.jobs.push(
          heavy(f.w ?? 0, () => {
            if (no === this.thingNo) f()
            else {
              g.deleteBuffer(V)
              g.deleteBuffer(X)
            }
          }),
        )
  }
  /** set before start: a small file with only the coarse shapes of the repeated things, enough for every picture from above; the others are fetched with complete() */ early =
    ''
  private full: Promise<void> | null = null
  /** the fine shapes of the repeated things, for the road */
  complete(): Promise<void> {
    return this.early
      ? (this.full ??= (async () => {
          const f = await this.open('things.bin'),
            [p, i] = await Promise.all([this.points(f), this.index(f)])
          this.small = this.lean ? slim(p, i, f.head.above, f.head.protos) : { p, i, above: f.head.above }
          this.protos = f.head.protos
          this.early = ''
        })().catch(e => {
          this.full = null
          throw e
        }))
      : Promise.resolve()
  }
  private thingNo = 0
  /** on the road plants change to the next coarser shape at this many points of difference; everything else at one */ green = 1.5
  /** places for the fine pictures of the blocks round the visitor; from above there are none */
  private slots(on: boolean, now = true): void {
    const g = this.g,
      A = g.TEXTURE_2D_ARRAY,
      n = on ? SLOTS : 1,
      z = (v: number): number => (on ? v / this.thin : 1)
    for (const [k, f, s] of [
      ['cGround', g.RGBA8, 768],
      ['cSun', g.R8, 1536],
      ['cDepth', g.DEPTH_COMPONENT16, 1024],
      ['cNear', g.R16F, 128],
    ] as [string, number, number][]) {
      const make = (): void => {
        this.bindFree()
        this.store(k, A, f, z(s), z(s), n)
        if (k === 'cNear') this.set(k, g.NEAREST, g.NEAREST, g.CLAMP_TO_EDGE)
        this.outer(k, 'a')
      }
      if (now) make()
      else this.jobs.push(heavy(MOST, make))
    }
  }
  /** sun of the whole city: sharp from above, half as sharp from the road, where it only serves what is far away */
  private async around(sharp: boolean, now = false): Promise<void> {
    if (this.lean && this.halved) return
    if (this.lean)
      sharp = false /* a phone: half as sharp from above too, a quarter of the memory; a dot of its picture is wider than a point of the sharp one anyway */
    const g = this.g,
      D = g.TEXTURE_2D,
      f = this.wide,
      W = f.head,
      q = sharp ? 1 : 2,
      sw = W.sun[0] / q,
      sh = W.sun[1] / q,
      dw = W.depth[0] / q,
      dh = W.depth[1] / q,
      no = ++this.turnNo,
      [su, dp] = await Promise.all([
        this.photo(f, 'sun', 0, 0, 0, sharp ? undefined : [sw, sh]),
        this.depth(this.raw(f, 'depth'), W.depth[0], W.depth[1], !sharp),
      ])
    if (no !== this.turnNo) {
      su.close()
      return
    }
    const bands = now ? 1 : sharp ? 32 : 8,
      bh = dh / bands,
      bs = Math.ceil(sh / bands),
      cut = now
        ? [su]
        : await late(
            Promise.all(
              Array.from({ length: bands }, (_, i) => createImageBitmap(su, 0, i * bs, sw, Math.min(bs, sh - i * bs))),
            ),
            8000,
            'bands',
          ).then(
            c => {
              su.close()
              return c
            },
            e => {
              note(e)
              return [su]
            },
          )
    if (no !== this.turnNo) {
      cut.forEach(b => b.close())
      return
    }
    // sun and depth picture are written in bands into new pictures, which take the place of the old ones when they are complete
    const fresh = (n: string, fmt: number, w: number, h: number): void => {
        const F = this.fresh
        if (F[n]) g.deleteTexture(F[n])
        const keep = this.tex[n]
        delete (this.tex as any)[n]
        this.store(n, D, fmt, w, h, 0)
        F[n] = this.tex[n]
        if (keep) this.tex[n] = keep
      },
      swap = (n: string): void => {
        if (this.tex[n] !== this.fresh[n]) g.deleteTexture(this.tex[n])
        this.tex[n] = this.fresh[n]!
        this.fresh[n] = null
        this.outer(n, '2')
      },
      to = (n: string): void => {
        g.activeTexture(g.TEXTURE0)
        g.bindTexture(D, this.fresh[n]!)
      }
    const wide: (() => void)[] = [() => fresh('cSunW', g.R8, sw, sh)]
    cut.forEach((b, i) =>
      wide.push(() => {
        to('cSunW')
        g.texSubImage2D(D, 0, 0, i * bs, g.RED, g.UNSIGNED_BYTE, b)
        b.close()
      }),
    )
    wide.push(
      () => swap('cSunW'),
      () => {
        this.store('cNearW', D, g.R16F, dw >> 3, dh >> 3, 0)
        this.set('cNearW', g.NEAREST, g.NEAREST, g.CLAMP_TO_EDGE)
        this.bind('cNearW')
        g.texSubImage2D(D, 0, 0, 0, dw >> 3, dh >> 3, g.RED, g.HALF_FLOAT, dp.b)
        this.outer('cNearW', '2')
      },
      () => fresh('cDepthW', g.DEPTH_COMPONENT16, dw, dh),
    )
    for (let i = 0; i < bands; i++)
      wide.push(() => {
        to('cDepthW')
        g.texSubImage2D(D, 0, 0, i * bh, dw, bh, g.DEPTH_COMPONENT, g.UNSIGNED_SHORT, dp.d, i * bh * dw)
      })
    wide.push(() => {
      swap('cDepthW')
      this.uniforms.cZW.value.z = W.frame.size[0] / dw
      this.halved = !sharp
    })
    for (const f of wide)
      if (now) {
        this.bindFree()
        f()
      } else
        this.jobs.push(
          heavy(MOST / 2, () => {
            if (no === this.turnNo) {
              this.bindFree()
              f()
            } else cut.forEach(b => b.close())
          }),
        )
  }
  private fresh: Record<string, WebGLTexture | null> = {}
  /** a phone once its opening runs: what goes to the card is spread, about GENTLE bytes a picture on average, so that no second gets 50 MB (iPhone: jerks at the dive) */ gentle = false
  private owed = 0
  /** the first corner of a triangle gives the flat values (see start); `first`: also on a computer (#first), `last`: never (#off=first) */ turned = false
  first = false
  last = false
  /** for measurements: the rooms of the lists are laid out once and stay, as on a computer (28 MB), instead of following the need */ firm = false
  /** a phone draws a sixth of the dots of a laptop: the fine light of the blocks round the visitor at half the points each way shows the same there and takes a quarter of the memory and of the sending */ private get thin(): number {
    return this.lean ? 2 : 1
  }
  /** the half-sharp light of the whole city lies on the card: a phone keeps it for road and sky alike, and unpacks nothing at the change */ private halved = false
  private bindFree(): void {
    const g = this.g
    g.pixelStorei(g.UNPACK_FLIP_Y_WEBGL, false)
    g.pixelStorei(g.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false)
    g.pixelStorei(g.UNPACK_COLORSPACE_CONVERSION_WEBGL, g.NONE)
    g.pixelStorei(g.UNPACK_ALIGNMENT, 1)
    g.bindBuffer(g.PIXEL_UNPACK_BUFFER, null)
  }
  /** 'above': opening, whole city, zoom. 'road': the ride, the stops, the last part of the dive. Holds on the card only what this kind of picture needs. Call it before the first near(). */
  /** a device with room: about 30 MB more, for no work at all between sky and street */ ample = false
  private gathered = false
  async mode(m: 'above' | 'road', now = false): Promise<void> {
    const road = m === 'road'
    if (road === this.road) return
    this.road = road
    this.era++
    if (this.ample && !now) {
      // everything for both kinds of picture stays on the card: nothing is decoded or sent at the change, which every flight up and down would feel
      if (!road) {
        for (const b of this.blocks) this.drop(b.id)
        return
      }
      if (!this.gathered) {
        this.gathered = true
        this.slots(true, false)
        const era = this.era
        await tries(() => this.complete(), 99)
        if (!this.fine) this.things(true)
        if (this.era !== era) return
      }
      const era = this.era
      for (const b of this.nearest()) if (b.v[0] && this.era === era) await this.side(b.id)
      return
    }
    if (road) {
      this.slots(true, false)
      if (this.early) {
        const era = this.era
        await tries(() => this.complete(), 99)
        if (this.era !== era) return
      }
      this.things(true, now)
      await this.soon(this.around(false, now), now)
      const era = this.era
      for (const b of this.nearest())
        if (b.v[0] && this.era === era)
          await this.side(b.id, now) /* the sides turned away from the camera above: once, then they stay */
    } else {
      for (const b of this.blocks) this.drop(b.id)
      this.slots(false, false)
      this.things(false, now)
      await this.soon(this.around(true, now), now)
    }
    if (now) this.work(1e9)
  }
  /** the light of the whole city may come late when its file is slow: nobody else waits for it longer than two seconds, and it goes on by itself */
  private soon(p: Promise<void>, now: boolean): Promise<unknown> {
    p = p.catch(e => {
      note(e)
      this.dim = true
    })
    return now ? p : Promise.race([p, pause(2000)])
  }
  private dim = false
  /** Is every block complete for the road? A block without its .side has no walls on one side: never show the road before this is true. (From above nothing is missing, there it only tells whether one may go down.) */
  /** the coarsest form of every block is there: enough for the picture of the whole city from above */ get shaped(): boolean {
    return this.blocks.length > 0 && this.blocks.every(b => b.on[0])
  }
  get whole(): boolean {
    return this.blocks.every(b => b.on[0] && b.on[SIDE])
  }
  /** metres from where the ride begins to a block, 0 inside */ private off(b: Block): number {
    const [x, y] = this.aim ?? this.eyeAt,
      r = this.head.blocks[b.i]?.rect
    return r ? Math.hypot(Math.max(r[0] - x, 0, x - r[2]), Math.max(r[1] - y, 0, y - r[3])) : 0
  }
  /** blocks that are not complete for the road: all of them, and those within so many metres of where the ride begins. The way down needs only the second ones; the others are small and far when the camera arrives, and come behind its back. */ missing(
    m: number,
  ): number[] {
    let all = 0,
      near = 0
    for (const b of this.blocks)
      if (!(b.on[0] && b.on[SIDE])) {
        all++
        if (this.off(b) <= m) near++
      }
    return [all, near]
  }
  /** blocks, the nearest to the last eye first */
  private nearest(): Block[] {
    const [x, y] = (!this.road && this.aim) || this.eyeAt,
      d = (b: Block): number => {
        const r = this.head.blocks[b.i]?.rect
        return r ? Math.hypot(Math.max(r[0] - x, 0, x - r[2]), Math.max(r[1] - y, 0, y - r[3])) : 0
      }
    return [...this.blocks].sort((a, b) => d(a) - d(b))
  }
  private eyeAt = [0, 0]
  private mending = false
  private again = 0
  /** Where the ride will begin or go on: from above the sides are fetched from here outwards. Set it to the cab, and to the company when the visitor clicks one. */ aim:
    number[] | null = null
  /** On the road no block may be without its sides, whatever was asked for in which order, or found no room: what is missing is fetched here, nearest first, until all are there. It begins from above, as soon as the whole city stands in the first form, so that the way down finds every house complete. Their room is reserved and never given to anything else for long: once there, they stay. */
  private mend(): void {
    if (this.mending || performance.now() < this.again) return
    if (this.dim) {
      this.dim = false
      this.again = performance.now() + 500
      void this.soon(this.around(this.ample || !this.road), false)
      return
    }
    if (!this.road && this.jobs.length > 3) return
    const all = this.road || this.blocks.every(b => b.v[0]),
      b = this.nearest().find(
        b =>
          b.v[0] &&
          !b.v[SIDE] &&
          !b.busy &&
          (all ||
            this.off(b) <=
              NEARBY) /* on a slow line the houses round the cab get their sides while the far blocks still come: the way down ends there */,
      )
    if (!b) {
      if (this.early && this.blocks.every(b => b.v[0] && b.v[SIDE]))
        void this.complete().catch(
          () => 0,
        ) /* last of all: the fine shapes of the repeated things, which only the road shows */
      return
    }
    this.mending = true
    void this.side(b.id)
      .then(
        ok => {
          if (!ok) this.again = performance.now() + 500
        },
        () => {
          this.again = performance.now() + 2000
        },
      )
      .finally(() => {
        this.mending = false
      })
  }
  /** waits until nobody else is loading this block */
  private async free_(b: Block): Promise<void> {
    while (b.busy) await new Promise(r => setTimeout(r, 20))
  }
  private make(name: string, v: string, f: string): void {
    const g = this.g,
      p = g.createProgram()!,
      s = [
        [g.VERTEX_SHADER, v],
        [g.FRAGMENT_SHADER, f],
      ].map(([k, t]) => {
        const q = g.createShader(k as number)!
        g.shaderSource(q, t as string)
        g.compileShader(q)
        g.attachShader(p, q)
        return q
      })
    g.linkProgram(p)
    if (!g.getProgramParameter(p, g.LINK_STATUS))
      throw new Error(name + ': ' + s.map(q => g.getShaderInfoLog(q)).join(' | ') + g.getProgramInfoLog(p))
    const u = new Map<string, WebGLUniformLocation>(),
      n = g.getProgramParameter(p, g.ACTIVE_UNIFORMS)
    for (let i = 0; i < n; i++) {
      const q = g.getActiveUniform(p, i)!
      u.set(q.name.replace('[0]', ''), g.getUniformLocation(p, q.name)!)
    }
    this.prog[name] = { p, u }
  }
  // ------------------------------------------------------------------ blocks
  /** Waits until there is room without taking away what the list on the screen still draws: rooms given up are free a few pictures later, when the next list has taken over. Taking them at once would mean a new list in one single picture. */
  private async room(b: Block, k: number, pts: Uint8Array, idx: Uint32Array): Promise<void> {
    for (let i = 0; i < 40; i++) {
      const v = this.vr.take(Math.max(1, pts.length >> 4)),
        x = this.ir.take(Math.max(1, idx.length))
      if (v) this.vr.give(v)
      if (x) this.ir.give(x)
      if ((v && x) || (!this.grave.length && !this.spare(b, k === SIDE))) return
      await new Promise(r => setTimeout(r, 25))
    }
  }
  private put(b: Block, k: number, pts: Uint8Array, idx: Uint32Array, now: boolean): boolean {
    const g = this.g,
      n = pts.length >> 4,
      a = Math.max(1, n),
      c = Math.max(1, idx.length)
    let v = this.vr.take(a),
      x = this.ir.take(c)
    while (!v || !x) {
      if (v) this.vr.give(v)
      if (x) this.ir.give(x)
      if (!this.bury(0, true) && !this.spare(b, k === SIDE)) return false
      v = this.vr.take(a)
      x = this.ir.take(c)
    }
    const H = b.far!,
      u16 = new Uint16Array(pts.buffer, pts.byteOffset, n * 8),
      id = b.i << 11
    for (let i = 0; i < n; i++) u16[i * 8 + 3] |= id
    const n0 = H.points[0],
      n1 = n0 + H.points[1],
      n2 = n1 + H.points[2],
      at = (t: number): number => (t === k ? v! : b.v[t])?.at ?? 0,
      B0 = at(0),
      B1 = at(1) - n0,
      B2 = at(2) - n1,
      B3 = at(3) - n2
    this.runs(b, k, pts, idx.slice(), [n0, n1, n2], now)
    for (let i = 0; i < idx.length; i++) {
      const q = idx[i]
      idx[i] = q + (q < n0 ? B0 : q < n1 ? B1 : q < n2 ? B2 : B3)
    }
    const step = now ? 1e9 : PORTION
    this.store32.set(idx, x.at)
    for (let a = 0; a < pts.length; a += step)
      this.jobs.push(
        heavy(Math.min(step, pts.length - a), () => {
          if (b.v[k] !== v) return
          g.bindVertexArray(null)
          g.bindBuffer(g.ARRAY_BUFFER, this.vb)
          g.bufferSubData(g.ARRAY_BUFFER, v!.at * 16 + a, pts, a, Math.min(step, pts.length - a))
        }),
      )
    b.v[k] = v
    b.x[k] = x
    b.used = ++this.clock
    this.jobs.push(() => {
      if (b.v[k] === v) {
        b.on[k] = true
        this.state++
        if (k === FAR || k === MID) this.came.set(b.id, this.state)
      }
    })
    return true /* rooms are booked at once; a portion of a block given up meanwhile is not written any more */
  }
  /** Finds the runs of faces that look the same way in a file just read, with the nearest plane and the spread of each: what is turned away from the eye is left out on the road. The files have them sorted by direction. */
  private runs(b: Block, k: number, pts: Uint8Array, idx: Uint32Array, cut: number[], now: boolean): void {
    const n = pts.length >> 4,
      u = new Uint16Array(pts.buffer, pts.byteOffset, n * 8),
      q = new Uint16Array(n * 3)
    for (let i = 0; i < n; i++) {
      q[i * 3] = u[i * 8]
      q[i * 3 + 1] = u[i * 8 + 1]
      q[i * 3 + 2] = u[i * 8 + 2]
    }
    b.pos[k] = q
    const R = b.ranges,
      at = new Uint32Array(b.nc * 24),
      first: number[] = [],
      cnt: number[] = [],
      P: number[] = [],
      [ox, oy, oz] = this.org.subarray(b.i * 4, b.i * 4 + 3),
      [sx, sy, sz] = this.stp.subarray(b.i * 4, b.i * 4 + 3),
      pos = b.pos,
      v = new Float64Array(9),
      known = new Map<number, number>(),
      nn: number[] = [],
      me: Runs = { at, first: new Uint32Array(0), n: new Uint32Array(0), p: new Float32Array(0) }
    b.runs[k] = me
    const point = (i: number, o: number): void => {
      const f = i < cut[0] ? 0 : i < cut[1] ? 1 : i < cut[2] ? 2 : 3,
        w = (i - (f ? cut[f - 1] : 0)) * 3,
        Q = pos[f]!
      v[o] = ox + Q[w] * sx
      v[o + 1] = oy + Q[w + 1] * sy
      v[o + 2] = oz + Q[w + 2] * sz
    }
    const some = (c0: number, c1: number): void => {
      for (let c = c0; c < c1; c++)
        for (let l = 0; l < 4; l++)
          for (let h = 0; h < 3; h++) {
            const j = c * 36 + l * 9 + h * 3,
              a = R[j + 1],
              m = a & 0x0fffffff
            if (!m || a >>> 28 !== k) continue
            const z = (c * 12 + l * 3 + h) * 2,
              o = known.get(R[j])
            if (o !== undefined) {
              at[z] = at[o]
              at[z + 1] = at[o + 1]
              continue
            }
            known.set(R[j], z)
            at[z] = first.length
            const one = R[j] + R[j + 2],
              end = R[j] + m
            let i = R[j]
            while (i < one) {
              const s = i
              nn.length = 0
              let ax = 0,
                ay = 0,
                az = 0
              for (; i < one && i - s < 384; i += 3) {
                point(idx[i], 0)
                point(idx[i + 1], 3)
                point(idx[i + 2], 6)
                const a = v[3] - v[0],
                  b = v[4] - v[1],
                  c = v[5] - v[2],
                  d = v[6] - v[0],
                  e = v[7] - v[1],
                  f = v[8] - v[2]
                let x = b * f - c * e,
                  y = c * d - a * f,
                  w = a * e - b * d
                const q = Math.sqrt(x * x + y * y + w * w) || 1
                x /= q
                y /= q
                w /= q
                if (i > s && x * nn[0] + y * nn[1] + w * nn[2] < 0.96) break
                nn.push(x, y, w, v[0], v[1], v[2], v[3], v[4], v[5], v[6], v[7], v[8])
                ax += x
                ay += y
                az += w
              }
              const q = Math.sqrt(ax * ax + ay * ay + az * az) || 1
              ax /= q
              ay /= q
              az /= q
              let c = 1,
                m = 1e9
              for (let g = 0; g < nn.length; g += 12) {
                c = Math.min(c, nn[g] * ax + nn[g + 1] * ay + nn[g + 2] * az)
                for (let t = 3; t < 12; t += 3)
                  m = Math.min(m, nn[g + t] * ax + nn[g + t + 1] * ay + nn[g + t + 2] * az)
              }
              first.push(s)
              cnt.push(i - s)
              P.push(ax, ay, az, m - 0.01, c < 0.5 ? 9 : Math.sqrt(Math.max(0, 1 - c * c)) + 0.002)
            }
            if (one < end) {
              first.push(one)
              cnt.push(end - one)
              P.push(0, 0, 0, 0, 9)
            }
            at[z + 1] = first.length
          }
    }
    const done = (): void => {
      me.first = Uint32Array.from(first)
      me.n = Uint32Array.from(cnt)
      me.p = Float32Array.from(P)
      known.clear()
    }
    if (now) {
      some(0, b.nc)
      done()
      return
    }
    let c0 = 0,
      w = 0
    for (let c = 0; c < b.nc; c++) {
      for (let j = c * 36 + 1; j < c * 36 + 36; j += 3) if (R[j] >>> 28 === k) w += R[j] & 0x0fffffff
      if (w > 9000 || c === b.nc - 1) {
        const a = c0,
          e = c + 1
        this.jobs.push(() => some(a, e))
        c0 = e
        w = 0
      }
    }
    this.jobs.push(done)
  }
  private clock = 0
  /** makes room: the finer files of the block that was needed longest ago */
  private spare(not: Block, must = false): boolean {
    let o: Block | null = null
    for (const b of this.blocks) if (b !== not && !b.want && !b.busy && b.v[MID] && (!o || b.used < o.used)) o = b
    if (!o && must) for (const b of this.blocks) if (b !== not && !b.busy && b.v[MID] && (!o || b.used < o.used)) o = b
    /* a wall that is missing is worse than one that is coarse */ if (!o) return false
    if (this.slot.includes(o)) this.drop(o.id)
    this.free(o, MID)
    return true
  }
  private free(b: Block, from: number): void {
    this.state++
    for (let k = from; k < 4; k++) {
      if (b.v[k]) this.grave.push({ room: this.vr, at: b.v[k]!, state: this.state })
      if (b.x[k]) this.grave.push({ room: this.ir, at: b.x[k]!, state: this.state })
      b.v[k] = b.x[k] = null
      b.on[k] = false
    }
  }
  /** the files up to this one, in their order */
  private async upTo(b: Block, k: number, now: boolean): Promise<boolean> {
    b.used = ++this.clock
    for (let t = SIDE; t <= k; t++) {
      if (b.v[t]) continue
      const f = await this.open(b.id + TIER[t])
      if (b.v[t]) continue
      const [p, x] = await Promise.all([this.points(f), this.index(f)])
      if (!now) await this.room(b, t, p, x)
      if (b.v[t]) continue
      if (!this.put(b, t, p, x, now)) return false
    }
    if (now) this.work(1e9)
    return true
  }
  /** Level 2 and 3 of a block, its places, groups and lists. now: everything at once (first picture). */
  async far(id: string, at: boolean | (() => boolean) = false): Promise<void> {
    const b = this.by.get(id)!,
      f = await this.open(id + '.far'),
      H = f.head,
      g = this.g
    const [c, r, gr, pl, se, im] = await Promise.all([
        this.gz(f, 'clusters'),
        this.gz(f, 'ranges'),
        this.gz(f, 'groups'),
        this.gz(f, 'places'),
        this.gz(f, 'seen'),
        H.chunks.env ? this.photo(f, 'env', 0, 0, 0, this.lean ? [128, 64] : undefined) : null,
      ]),
      [pts, idx] = await Promise.all([this.points(f), this.index(f)])
    if (b.v[0]) return
    const now = typeof at === 'function' ? at() : at
    b.far = H
    b.clusters = new Float32Array(c)
    b.whole = H.chunks.whole ? new Uint32Array(await this.gz(f, 'whole')) : null
    b.ranges = new Uint32Array(r)
    b.seen = new Uint8Array(se)
    b.nc = H.clusters
    b.np = H.places
    b.row = Math.ceil((b.nc + b.np) / 8)
    b.live = H.live
    this.org.set(H.origin, b.i * 4)
    this.stp.set(H.step, b.i * 4)
    const own = H.owners.map((n: string, i: number) => {
      let o = this.ownerIds.get(n)
      if (o === undefined) {
        o = this.ownerIds.size
        this.ownerIds.set(n, o)
      }
      this.owners[o * 4 + 2] = H.last[i]
      return o
    }) as number[]
    this.ownersNew = true
    const G5 = new Float32Array(gr),
      ng = G5.length / 5
    for (const q of this.stand?.[id] ?? []) {
      G5[q[0] * 5 + 1] = q[1]
      if (q.length > 2) G5.set(q.slice(2), q[0] * 5 + 2)
    }
    const tab = new Float32Array(1024 * 4 * 4)
    for (let i = 0; i < ng; i++) {
      const at = (i & 1023) + (i >> 10) * 2048
      tab.set([own[G5[i * 5]], G5[i * 5 + 1], G5[i * 5 + 2], 0], at * 4)
      tab.set([G5[i * 5 + 3], G5[i * 5 + 4], 0, 0], (at + 1024) * 4)
    }
    /* what is only a few dots high from above, and very many: it comes last in the opening, as a wave of its own; before, it cost as much as the houses */ const late =
      (n: string): number => {
        let o = this.ownerIds.get(n)
        if (o === undefined) {
          o = this.ownerIds.size
          this.ownerIds.set(n, o)
        }
        this.owners[o * 4 + 2] = 199
        return o
      }
    this.who(b, pts, idx, G5, own)
    const P = new Float32Array(pl),
      pr = H.protos.map((n: string) => this.pid.get(n) ?? 0) as number[]
    b.p0 = this.pn
    this.pn += b.np
    for (let i = 0; i < b.np; i++) {
      const k = b.p0 + i,
        y = (k >> 10) * 3,
        o = [y, y + 1, y + 2].map(v => (v * 1024 + (k & 1023)) * 4),
        s = i * 12
      this.place.set([P[s], P[s + 1], P[s + 2], P[s + 3]], o[0])
      this.place.set([P[s + 4], P[s + 5], P[s + 6], P[s + 7]], o[1])
      {
        let w = own[P[s + 9]],
          q = P[s + 10]
        if (LATE.test(this.protos[pr[P[s + 11]]].name) && !/^(live|piers|bridge)/.test(H.owners[P[s + 9]])) {
          w = late(/^person/.test(this.protos[pr[P[s + 11]]].name) ? 'late:people' : 'late:grass')
          q = Math.round((Math.hypot(P[s] - 40, P[s + 1] + 30) * 1.3 + ((i * 7) & 15)) % 199)
        }
        this.place.set([P[s + 8], w, q, b.i], o[2])
      }
      this.protoOf[k] = pr[P[s + 11]]
    }
    this.jobs.push(() => {
      this.colours(b.i, H.colours)
      this.bind('groups')
      g.texSubImage2D(g.TEXTURE_2D, 0, 0, b.i * 4, 1024, 4, g.RGBA, g.FLOAT, tab)
      this.bind('places')
      g.texSubImage2D(g.TEXTURE_2D, 0, 0, 0, 1024, 48, g.RGBA, g.FLOAT, this.place)
      if (im) {
        this.bind('cEnv')
        g.texSubImage3D(g.TEXTURE_2D_ARRAY, 0, 0, 0, b.i, im.width, im.height, 1, g.RGBA, g.UNSIGNED_BYTE, im)
        this.stale.add('cEnv')
      }
    })
    if (!this.put(b, 0, pts, idx, now)) throw new Error('no room for ' + id)
    this.jobs.push(() => {
      this.viewId = this.viewId === undefined ? undefined : ((this.redo = true), this.viewId)
    })
    if (now) this.work(1e9)
    if (this.road) await this.side(id, now)
  }
  /** the colours of one block (or of the repeated things): one row of the table, at most 256 */
  private colours(row: number, names: string[]): void {
    const g = this.g,
      d = new Float32Array(2048)
    if (names.length > 256) throw new Error('more than 256 colours in row ' + row)
    names.forEach((n, i) => {
      const c = this.head.colours[n] ?? [1, 0, 1, 1, 0, 0, 0]
      d.set([c[0], c[1], c[2], c[3], c[4], /^(sea|water)/.test(n) ? -1 : c[5], c[6] || 0, 0], i * 8)
    })
    if (!this.tex.pal) {
      this.store('pal', g.TEXTURE_2D, g.RGBA32F, 512, BLOCKS, 0)
      this.set('pal', g.NEAREST, g.NEAREST, g.CLAMP_TO_EDGE)
    }
    this.bind('pal')
    g.texSubImage2D(g.TEXTURE_2D, 0, 0, row, 512, 1, g.RGBA, g.FLOAT, d)
  }
  private protoOf = new Uint16Array(16384)
  private redo = false
  /** The faces of the coarse level that turn away from the camera from above: everything seen from the road, however far. */
  async side(id: string, now = false): Promise<boolean> {
    const b = this.by.get(id)!
    await this.free_(b)
    if (b.v[SIDE]) {
      b.used = ++this.clock
      return true
    }
    if (!b.v[0]) return false
    b.busy = true
    try {
      return await this.upTo(b, SIDE, now)
    } finally {
      b.busy = false
    }
  }
  /** Levels 1 and 2: middle distance on the road, and zoomed in from above. */
  async mid(id: string, now = false): Promise<boolean> {
    const b = this.by.get(id)!
    await this.free_(b)
    if (b.v[MID]) {
      b.used = ++this.clock
      return true
    }
    if (!b.v[0]) return false
    b.busy = true
    try {
      return await this.upTo(b, MID, now)
    } finally {
      b.busy = false
    }
  }
  /** On the road: blocks of which these lists show something (give the pieces of the next seconds); fetches their far sides. */
  async ahead(keys: string[], now = false): Promise<void> {
    const ids = keys.map(k => this.head.views.indexOf(k)).filter(v => v >= 0)
    for (const b of this.blocks)
      if (
        b.far &&
        ids.some(v => {
          for (let i = v * b.row; i < (v + 1) * b.row; i++) if (b.seen[i]) return true
          return false
        })
      )
        await this.side(b.id, now)
  }
  /** Finest level and fine light of a block (needs far and mid). Only in mode 'road'; at most three at a time; the oldest unwanted one makes room. */
  async near(id: string, now = false): Promise<boolean> {
    const b = this.by.get(id)!
    if (!this.road) return false
    b.want = true
    b.used = ++this.clock
    const era = this.era
    await this.free_(b)
    if (this.slot.includes(b)) {
      if (b.v[NEAR]) return true
      this.empty_(b)
    }
    /* the last try broke off: once more from the start */ if (era !== this.era || !b.v[0]) return false
    b.busy = true
    try {
      if (!(await this.upTo(b, MID, now)) || era !== this.era) return false
      let s = this.slot.indexOf(null)
      if (s < 0) {
        const old = this.slot.find(q => q && !q.want && !q.busy)
        if (!old) return false
        s = this.slot.indexOf(old)
        this.drop(old.id)
      }
      this.slot[s] = b
      const f = await this.open(id + '.near'),
        H = f.head,
        g = this.g,
        A = g.TEXTURE_2D_ARRAY
      this.work(now ? 1e9 : 0)
      const q = this.thin,
        lw = H.light[0] / q,
        sw = H.sun[0] / q,
        d = await this.depth(this.raw(f, 'depth'), H.depth[0], H.depth[1], q > 1),
        li0 = await this.photo(f, 'light', 0, 0, 0, q > 1 ? [lw, H.light[1] / q] : undefined),
        N = now ? 1 : 4,
        lh = H.light[1] / N / q,
        li =
          N === 1
            ? [li0]
            : await late(
                Promise.all(Array.from({ length: N }, (_, i) => createImageBitmap(li0, 0, i * lh, lw, lh))),
                8000,
                'bands',
              ).then(
                c => {
                  li0.close()
                  return c
                },
                e => {
                  note(e)
                  return [li0]
                },
              ),
        sh = H.sun[1] / N / q,
        su = await Promise.all(
          Array.from({ length: N }, (_, i) =>
            this.photo(f, 'sun', i * sh * q, sh * q, H.sun[0], q > 1 ? [sw, sh] : undefined),
          ),
        )
      if (era !== this.era) {
        li.forEach(p => p.close())
        su.forEach(p => p.close())
        return false
      }
      const J = {
        push: (f: () => void, off?: () => void): void => {
          this.jobs.push(
            heavy(MOST * 0.9 /* one strip in a picture */, () => {
              if (era === this.era && this.slot[s] === b) f()
              else off?.()
            }),
          )
        },
      }
      li.forEach((p, i) =>
        J.push(
          () => {
            this.bind('cGround')
            g.texSubImage3D(A, 0, 0, i * lh, s, lw, p.height, 1, g.RGBA, g.UNSIGNED_BYTE, p)
            p.close()
          },
          () => p.close(),
        ),
      )
      su.forEach((p, i) =>
        J.push(
          () => {
            this.bind('cSun')
            g.texSubImage3D(A, 0, 0, i * sh, s, sw, sh, 1, g.RED, g.UNSIGNED_BYTE, p)
            p.close()
          },
          () => p.close(),
        ),
      )
      const w = H.depth[0] / q,
        h = H.depth[1] / q,
        hh = h / N
      for (let i = 0; i < N; i++)
        J.push(() => {
          this.bind('cDepth')
          g.texSubImage3D(A, 0, 0, i * hh, s, w, hh, 1, g.DEPTH_COMPONENT, g.UNSIGNED_SHORT, d.d, i * hh * w)
        })
      J.push(() => {
        this.bind('cNear')
        g.texSubImage3D(A, 0, 0, 0, s, w >> 3, h >> 3, 1, g.RED, g.HALF_FLOAT, d.b)
      })
      const [np, nx] = await Promise.all([this.points(f), this.index(f)])
      if (!now) await this.room(b, NEAR, np, nx)
      if (era !== this.era) return false
      const ok = this.put(b, NEAR, np, nx, now)
      J.push(() => {
        const r = H.rect,
          F = H.frame,
          U = this.uniforms
        this.rect.set([r[0], r[1], r[2] - r[0], r[3] - r[1]], s * 4)
        this.frame.set([...F.c, ...F.size], s * 4)
        this.z.set([F.near, F.depth, F.size[0] / w], s * 3)
        U.cRect.value[s].fromArray(this.rect, s * 4)
        U.cFrame.value[s].fromArray(this.frame, s * 4)
        U.cZ.value[s].fromArray(this.z, s * 3)
        b.slot = s
        this.stp[b.i * 4 + 3] = s
      })
      if (now) this.work(1e9)
      return ok
    } catch (e) {
      if (this.slot.includes(b)) this.empty_(b)
      throw e
    } finally {
      b.busy = false
      if (era !== this.era) this.drop(b.id)
    }
  }
  private empty_(b: Block): void {
    for (let i = 0; i < SLOTS; i++) if (this.slot[i] === b) this.slot[i] = null
    b.slot = -1
    this.stp[b.i * 4 + 3] = -1
  }
  /** no longer needed soon: its fine place may go to another block */
  rest(id: string): void {
    this.by.get(id)!.want = false
  }
  drop(id: string): void {
    const b = this.by.get(id)!
    b.want = false
    if (b.busy) return
    this.free(b, NEAR)
    for (let i = 0; i < SLOTS; i++) if (this.slot[i] === b) this.slot[i] = null
    b.slot = -1
    this.stp[b.i * 4 + 3] = -1
  }
  /** Sends at most n portions to the card. draw() does it by itself, two per picture. */
  work(n = 2): boolean {
    let any = false
    while (n-- > 0 && this.jobs.length) {
      const f = this.jobs.shift()!
      try {
        f()
      } catch (e) {
        note(e)
      }
      any = true
    }
    if (this.stale.size) {
      for (const k of this.stale) {
        this.g.generateMipmap(this.bind(k))
      }
      this.stale.clear()
    }
    if (any) this.r.resetState()
    return any
  }
  /** What one picture does for what is still to come: at least one portion, at most so many bytes and milliseconds. */
  private portion(): void {
    if (this.lean) {
      /* a phone: every picture takes its small share, whether a list is on its way or not. Waiting for the lists (as below) let the sides of the houses trickle in for 20 s on the iPhone: the opening stood 10 s at its top and ran at 30 pictures all the while */ let left =
        this.standing?.handing ? MOST / 3 : MOST * 0.75
      for (const t = performance.now(); this.jobs.length && left > 0;) {
        left -= Math.max(4096, this.jobs[0].w ?? 0)
        this.work(1)
        if (performance.now() - t > this.spend) break
      }
      return
    }
    if (this.gentle) {
      this.owed = Math.max(0, this.owed - GENTLE)
      if (this.owed > 0) return
    }
    let left = MOST
    if (this.standing?.handing) {
      if ((this.jobs[0]?.w ?? 0) > MOST / 4 && this.held++ < 7)
        return /* the list of what stands is on its way to the card in this picture: both together would be twice the load. It is done in a few pictures */
      left = MOST / 4
    }
    this.held = 0
    for (const t = performance.now(); this.jobs.length && left > 0;) {
      {
        const w = Math.max(4096, this.jobs[0].w ?? 0)
        left -= w
        this.owed += w
      }
      this.work(1)
      if (performance.now() - t > this.spend) break
      if (left < (this.jobs[0]?.w ?? 0) * 0.5) break
    }
  }
  /** milliseconds that one picture gives at most to what waits for the card */ spend = 2
  private held = 0
  get waiting(): number {
    return this.jobs.length
  }
  // ------------------------------------------------------------------ opening
  /** What is left out in the fixed view from above. covered: faces of what stands that others always hide. headings: faces of trees, people and other repeated things that cannot be seen the way each one stands. quarter: when a point of the screen is 20 cm or more, what is smaller than a quarter of it. Each can be switched off by itself, for tests or if a fault shows */
  private less = { covered: true, headings: true, quarter: true }
  /** a picture broke off: the list being made is thrown away */
  afresh(): void {
    this.standing?.clear()
  }
  leave(what: 'covered' | 'headings' | 'quarter', out: boolean): void {
    this.less[what] = out
    this.state++
  }
  /** When something begins to grow and how long it takes, in seconds of the opening. */
  /** a name whose block is not there yet is remembered: its .far finds start and length when it arrives */ owner(
    name: string,
    start: number,
    length: number,
  ): void {
    let o = this.ownerIds.get(name)
    if (o === undefined) {
      if (this.ownerIds.size >= 2047) return
      o = this.ownerIds.size
      this.ownerIds.set(name, o)
    }
    this.owners[o * 4] = start
    this.owners[o * 4 + 1] = length
    this.ownersNew = true
    this.timed = false
  }
  /** per block: other steps for single things, over the ones in the files */ stand: Record<string, number[][]> | null =
    null
  /** number of the last step in which something of it grows */ lastOf(name: string): number {
    const o = this.ownerIds.get(name)
    return o === undefined ? 0 : this.owners[o * 4 + 2]
  }
  /** Which groups does each cluster have points of? One look at every triangle of the coarse levels, while the page loads. */
  private who(b: Block, pts: Uint8Array, idx: Uint32Array, G5: Float32Array, own: number[]): void {
    const u = new Uint16Array(pts.buffer, pts.byteOffset, pts.length >> 1),
      R = b.ranges,
      seen = new Int32Array(2048).fill(-1),
      at = new Uint32Array(b.nc + 1),
      of: number[] = []
    for (let c = 0; c < b.nc; c++) {
      for (let j = c * 36 + 18; j < c * 36 + 36; j += 3) {
        const a = R[j + 1],
          n = a & 0x0fffffff
        if (a >>> 28) continue
        for (let i = R[j], e = i + n; i < e; i += 3) {
          const g = u[idx[i] * 8 + 3] & 2047
          if (seen[g] !== c) {
            seen[g] = c
            of.push(g)
          }
        }
      }
      at[c + 1] = of.length
    }
    const by = new Float32Array((G5.length / 5) * 2)
    for (let i = 0; i < by.length >> 1; i++) {
      by[i * 2] = own[G5[i * 5]]
      by[i * 2 + 1] = Math.abs(G5[i * 5 + 1])
    }
    b.gAt = at
    b.gOf = Uint16Array.from(of)
    b.gBy = by
    b.born = b.clear = null
    this.timed = false
  }
  /** For the kept picture of the growing city: per square of side s on the picture plane (key "x y") the seconds at which something in it, or something that throws its shadow into it, comes to stand; sorted. */
  settles(plane: (x: number, y: number, z: number, o?: number[]) => number[], s: number): Map<string, number[]> {
    if (!this.timed) this.times()
    const M = new Map<string, number[]>(),
      O = this.owners,
      o = [0, 0],
      when = (w: number, order: number): number => O[w * 4] + ((order + 1) * O[w * 4 + 1]) / (O[w * 4 + 2] + 2),
      mark = (x: number, y: number, z: number, r: number, t: number): void => {
        plane(x, y, z, o)
        for (let j = Math.floor((o[1] - r) / s); j <= Math.floor((o[1] + r) / s); j++)
          for (let i = Math.floor((o[0] - r) / s); i <= Math.floor((o[0] + r) / s); i++) {
            const k = i + ' ' + j,
              a = M.get(k)
            if (a) a.push(t)
            else M.set(k, [t])
          }
      }
    for (const b of this.blocks) {
      const C = b.clusters,
        D = b.done
      if (!D || !C) continue
      for (let c = 0; c < b.nc; c++)
        mark(C[c * 8], C[c * 8 + 1], C[c * 8 + 2], C[c * 8 + 3] + (C[c * 8 + 2] + C[c * 8 + 3]) * 0.8 + 4, D[c])
    }
    const P = this.place
    for (let k = 0; k < this.pn; k++) {
      const y = (k >> 10) * 3,
        x = k & 1023,
        a = (y * 1024 + x) * 4,
        c = ((y + 2) * 1024 + x) * 4
      mark(P[a], P[a + 1], P[a + 2], 14, when(P[c + 1], Math.abs(P[c + 2])))
    }
    for (const a of M.values()) a.sort((p, q) => p - q)
    return M
  }
  private timed = false
  /** per place: the second in which it begins */ private bornP = new Float32Array(0)
  /** seconds of the opening: the last thing begins; the last one stands */ lastBorn = 0
  lastDone = 0
  /** When does every cluster begin to grow, and from when on does everything in front of it stand, so that what it always hides may be left out? */
  private times(): void {
    this.timed = true
    const O = this.owners,
      CELL = 16,
      N = 64,
      /* one map per distance: something d cells nearer to the camera hides only what is not lower than the line of sight, .6 of a metre per metre */ FAR = 6,
      grids = Array.from({ length: FAR }, () => new Float32Array(N * N).fill(-9)),
      cell = (v: number): number => Math.min(N - 1, Math.max(0, Math.floor(v / CELL) + N / 2)),
      mark = (x: number, y: number, r: number, top: number, t: number): void => {
        for (let d = 0; d < FAR && (d < 2 || top > 0.6 * CELL * (d - 1)); d++) {
          const grid = grids[d]
          for (let i = cell(x - r); i <= cell(x + r); i++)
            for (let k = cell(y - r); k <= cell(y + r); k++) if (t > grid[k * N + i]) grid[k * N + i] = t
        }
      },
      when = (o: number, order: number, more: number): number =>
        O[o * 4] + ((order + more) * O[o * 4 + 1]) / (O[o * 4 + 2] + 2)
    this.lastBorn = this.lastDone = -9
    for (const b of this.blocks) {
      if (!b.gAt) continue
      const born = (b.born = new Float32Array(b.nc)),
        done = (b.done = new Float32Array(b.nc))
      for (let c = 0; c < b.nc; c++) {
        let a = 1e9,
          z = -9
        for (let i = b.gAt[c]; i < b.gAt[c + 1]; i++) {
          const g = b.gOf[i] * 2,
            o = b.gBy[g],
            q = b.gBy[g + 1]
          a = Math.min(a, when(o, q, 0))
          z = Math.max(z, when(o, q, 1))
        }
        if (a > 1e8) a = -9
        born[c] = a
        done[c] = z
        mark(
          b.clusters[c * 8],
          b.clusters[c * 8 + 1],
          b.clusters[c * 8 + 3],
          b.clusters[c * 8 + 2] + b.clusters[c * 8 + 3],
          z,
        )
        if (a > this.lastBorn) this.lastBorn = a
        if (z > this.lastDone) this.lastDone = z
      }
    }
    const D = this.place,
      P = (this.bornP = new Float32Array(this.pn))
    for (let k = 0; k < this.pn; k++) {
      const y = (k >> 10) * 3,
        x = k & 1023,
        a = (y * 1024 + x) * 4,
        c = ((y + 2) * 1024 + x) * 4,
        o = D[c + 1],
        q = Math.abs(D[c + 2])
      P[k] = when(o, q, 0)
      const z = when(o, q, 1)
      /* people and tufts of grass hide nothing: what covers has a margin of 21 cm all round, wider than they are. They come last of all, everywhere, and would keep the covered faces of the whole city in the picture until the end */ if (
        !LATE.test(this.protos[this.protoOf[k]].name)
      )
        mark(D[a], D[a + 1], 2, 10, z)
      if (z > this.lastDone) this.lastDone = z
    }
    for (const b of this.blocks) {
      if (!b.born) continue
      const clear = (b.clear = new Float32Array(b.nc))
      for (let c = 0; c < b.nc; c++) {
        const x = b.clusters[c * 8],
          y = b.clusters[c * 8 + 1],
          r = b.clusters[c * 8 + 3]
        let t = -9
        for (let i = cell(x - r); i <= cell(x + r); i++)
          for (let k = cell(y - r); k <= cell(y + r); k++)
            for (let d = 0; d < FAR; d++) {
              const grid = grids[d],
                j = Math.max(0, k - d) * N + Math.min(N - 1, i + d)
              if (grid[j] > t) t = grid[j]
              if (d && i + d - 1 < N) {
                const q = Math.max(0, k - d) * N + i + d - 1
                if (grid[q] > t) t = grid[q]
              }
            }
        clear[c] = t
      }
    }
  }
  get ownerNames(): string[] {
    return [...this.ownerIds.keys()]
  }
  /** Seconds of the opening, or null: everything stands. */
  /** t: second of the opening, null: everything stands. Shadows on the ground and on houses come with the thing that throws them. */
  grown(t: number | null): void {
    this.T = t
    this.casting(t !== null || this.away.size > 0)
  }
  /** A moving part leaves its place (the rocket): how much of its resting shadow on the ground is gone, 0..1. name: 'live:spacex:live_booster'. Costs a little per point only while something is away. */
  gone(name: string, k: number): void {
    const o = this.ownerIds.get(name)
    if (o === undefined) return
    if (k > 0) this.away.add(name)
    else this.away.delete(name)
    this.owners[o * 4 + 3] = k
    this.ownersNew = true
    this.casting(this.T !== null || this.away.size > 0)
  }
  private away = new Set<string>()
  /** sum of what has left its place: 0 = all stands */ get lifted(): number {
    let s = 0
    for (const n of this.away) s += this.owners[this.ownerIds.get(n)! * 4 + 3]
    return s
  }
  private casting(on: boolean): void {
    const g = this.g,
      c = this.cast
    if (on && !this.tex.cCast && c) {
      this.store('cCast', g.TEXTURE_2D, g.R16UI, c.w, c.h, 0)
      this.set('cCast', g.NEAREST, g.NEAREST, g.CLAMP_TO_EDGE)
      this.bind('cCast')
      g.texSubImage2D(g.TEXTURE_2D, 0, 0, 0, c.w, c.h, g.RED_INTEGER, g.UNSIGNED_SHORT, c.d)
      this.bytes.set('cCast', c.d.byteLength)
      this.r.resetState()
    }
    if (!on && !this.ample && this.tex.cCast) {
      g.deleteTexture(this.tex.cCast)
      delete (this.tex as any).cCast
      this.bytes.delete('cCast')
      this.r.resetState()
    }
  }
  private cast: { w: number; h: number; d: Uint16Array } | null = null
  // ------------------------------------------------------------------ what is drawn
  /** Which list: a road piece, 'stop:<company>', 'dive', 'bird' (from above, any zoom), 'grow' (from above while it grows) or null (no list). Several lists at once are allowed. */
  view(key: string | string[] | null): void {
    const k = Array.isArray(key) ? key.join('|') : key
    if (k === this.viewId && !this.redo) return
    this.viewId = k
    this.redo = false
    this.asked = k === null ? null : k.split('|').filter(v => this.head.views.includes(v))
    this.spot.clear()
    this.collect()
    this.roads.view(this.asked)
  }
  /** the far city as it shows from one stretch of the road: road.bin, fetched for the road */ readonly roads: Roads
  get roadNear(): number[] {
    return this.roads.near
  }
  roadHolds(x: number, y: number, z: number): boolean {
    return this.roads.covers(x, y, z)
  }
  /** on the road: the picture is drawn from the lists of this place, none of them still on its way */ get settled(): boolean {
    const s = this.standing
    return (!this.head.road || this.roads.settled) && !!s && !s.busy && s.front.state === this.state
  }
  private roadAsk = false
  private roadFile(): void {
    if (this.roadAsk || !this.head.road) return
    this.roadAsk = true
    this.load(this.head.road.file)
      .then(b => {
        this.stat.loaded += b.byteLength
        this.roads.take(b)
      })
      .catch(() => {
        this.roadAsk = false
      })
  }
  private asked: string[] | null = null
  private spot = new Map<string, number>()
  /** At a stop: the list of the place along the camera's way that is nearest. Away from all places the list of the whole stop holds. */
  private place_(x: number, y: number, z: number): void {
    let moved = false
    for (const v of this.asked ?? []) {
      const q = this.head.spots?.[v]
      if (!q) continue
      const d = (k: number): number => {
          const c = q.at[k]
          return Math.hypot(c[0] - x, c[1] - y, c[2] - z)
        },
        old = this.spot.get(v) ?? -1
      let b = -1,
        m = 5.5
      for (let k = 0; k < q.at.length; k++) {
        const e = d(k)
        if (e < m) {
          m = e
          b = k
        }
      }
      if (b !== old && !(old >= 0 && b >= 0 && d(old) < Math.min(m + 0.5, 5.5))) {
        this.spot.set(v, b)
        moved = true
      }
    }
    if (moved) this.collect()
  }
  private collect(): void {
    this.views++
    const [c, p] = this.gather(
      this.asked === null
        ? null
        : this.asked.map(v => {
            const k = this.spot.get(v) ?? -1
            return k < 0 ? this.head.views.indexOf(v) : this.head.spots![v].first + k
          }),
    )
    this.picked = c
    this.pickedPlaces = p
  }
  /** what the picture from above needs, whatever is on the screen now */ private birds:
    [Uint32Array, Uint32Array] | null = null
  private birdsAt = -1
  private gather(ids: number[] | null): [Uint32Array, Uint32Array] {
    const c: number[] = [],
      p: number[] = []
    for (const b of this.blocks) {
      if (!b.far) continue
      const n = b.nc + b.np
      for (let i = 0; i < n; i++) {
        let s = !ids || !ids.length
        if (ids)
          for (const v of ids)
            if ((b.seen[v * b.row + (i >> 3)] >> (i & 7)) & 1) {
              s = true
              break
            }
        if (s) {
          if (i < b.nc) c.push((b.i << 24) | i)
          else p.push(b.p0 + i - b.nc)
        }
      }
    }
    return [Uint32Array.from(c), Uint32Array.from(p.sort((a, b) => this.protoOf[a] - this.protoOf[b] || a - b))]
  }
  private choose(cam: T.Camera, lines: number, list?: List): void {
    const S = this.stat,
      P = this.planes,
      flat = (cam as T.OrthographicCamera).isOrthographicCamera === true,
      e = cam.matrixWorld.elements,
      ex = e[12],
      ey = e[13],
      ez = e[14],
      pe = cam.projectionMatrix.elements,
      scale = (pe[5] * lines) / 2 / this.tolerance,
      cut = (wide: number, pad: number): void => {
        const w = this.wider.copy(cam.projectionMatrix)
        for (const k of flat ? [0, 5, 12, 13] : [0, 5, 8, 9]) w.elements[k] /= wide
        const m = this.m.multiplyMatrices(w, cam.matrixWorldInverse).elements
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
          P[i * 4 + 3] += pad
        }
      }
    /* how far the rays of this picture lie from the fixed direction of the picture from above, in radians: the first second of the dive still looks almost the same way */ const off =
        flat
          ? 0
          : ez > 1200
            ? Math.acos(Math.min(1, (e[8] - e[9]) * 0.60614 + e[10] * 0.515)) + Math.hypot(1 / pe[0], 1 / pe[5])
            : 9,
      metre = (pe[5] * lines) / 2 / (flat ? 1 : Math.max(1, ez / Math.max(0.2, e[10]))),
      up = flat
        ? e[8] > 0.605 && e[9] < -0.605 && e[10] > 0.514 && e[10] < 0.516
        : off < 0.145 /* faces turned away by less than this show a few centimetres at most */
    if (this.T !== null && !this.timed) this.times()
    if (!list && !flat) {
      this.roadFile()
      this.roads.look()
    }
    this.standing ??= new List(this.g, this as unknown as Source, true, this.lean && !this.firm ? LEAN_ROOM : undefined)
    if (list) list.once(cam, lines, this.tolerance)
    else this.standing.step(cam, lines, this.tolerance, this.square)
    const M = (list ?? this.standing).front
    S.rebuilt = this.standing.made
    this.bytes.set('indices', this.standing.bytes + (this.pieces?.bytes ?? 0))
    if (this.grave.length && !list) this.bury(M.state)
    cut(1, 0)
    S.clusters = M.parts
    S.tris.standing = M.tri
    for (let l = 0; l < 4; l++) S.levels[l] = M.levels[l]
    const tri = M.tri
    let n = 0
    const rough = 1 / M.rough,
      low = this.fine ? (this.lean ? 1 : 0) : 2,
      turn = this.turn,
      L = this.list,
      B = this.pickedPlaces,
      D = this.place,
      cnt = this.cnt
    const T0 = this.T
    let d = 0,
      at = 0,
      tt = 0,
      a = 0
    while (a < B.length) {
      const k = this.protoOf[B[a]],
        p = this.protos[k]
      let z = a
      while (z < B.length && this.protoOf[B[z]] === k) z++
      for (let l = 0; l < 4; l++) cnt[l].length = 0
      const T8 = up && this.less.headings ? p.up : undefined,
        ease = flat || !/^(tree|tuft|shrub|planter|flower)/.test(p.name) ? 1 : this.green
      if (T8) for (const v of turn) v.length = 0
      for (let q = a; q < z; q++) {
        const id = B[q]
        if (T0 !== null && this.bornP[id] > T0) continue
        const o = ((id >> 10) * 3072 + (id & 1023)) * 4,
          s = D[o + 3],
          x = D[o],
          y = D[o + 1],
          h = D[o + 2] + p.mid * s,
          r = p.r * s
        let out = false
        for (let f = 0; f < 24; f += 4)
          if (P[f] * x + P[f + 1] * y + P[f + 2] * h + P[f + 3] < -r) {
            out = true
            break
          }
        if (out) continue
        const X = ex - x,
          Y = ey - y,
          Z = ez - h,
          dist = flat ? 0 : Math.sqrt(X * X + Y * Y + Z * Z),
          w = rough * s * (flat ? scale : scale / Math.max(0.3, dist - r))
        let l = 3
        while (l > low && p.error[l] * w > ease) l--
        if (T8?.[l]) {
          const c = D[o + 4096],
            g = D[o + 4097],
            w = Math.round((Math.atan2(-c * 0.7071 - g * 0.7071, c * 0.7071 - g * 0.7071) * 4) / Math.PI) & 7
          turn[l * 8 + w].push(id)
        } else cnt[l].push(id)
      }
      for (let l = 0; l < (T8 ? 36 : 4); l++) {
        const c = l < 4 ? cnt[l] : turn[l - 4],
          u = l < 4 ? p.range[l] : T8![(l - 4) >> 3]?.[(l - 4) & 7]
        if (!u) continue
        const nu = up && l > 3 && metre <= 5 && this.less.quarter ? (u[2] ?? u[1]) : u[1]
        if (!c.length || !nu) continue
        for (let i = 0; i < c.length; i++) L[2048 + at + i] = c[i]
        L[d] = at
        this.tStart[d] = u[0] * 4
        this.tCount[d] = nu
        this.tMany[d] = c.length
        d++
        at += c.length
        tt += (nu / 3) * c.length
      }
      a = z
    }
    S.bytes = 0
    for (const v of this.bytes.values()) S.bytes += v
    this.draws = d
    this.lines = Math.ceil(at / LINE)
    S.things = at
    S.tris.things = tt
    S.triangles = tri + tt
  }
  /** the picture from above will last; false a moment before the camera leaves it, so that the full list is ready */ square = true
  private get growing(): boolean {
    return this.T !== null || this.away.size > 0
  }
  /** Rooms given up are free again as soon as no list uses them any more. now: at once, the list has to give way. */
  private bury(state: number, now = false): boolean {
    let any = false
    for (let i = this.grave.length - 1; i >= 0; i--) {
      const q = this.grave[i]
      if (!now && q.state > state) continue
      q.room.give(q.at)
      this.grave.splice(i, 1)
      any = true
    }
    if (now && any) this.hard++
    return any
  }
  private wider = new T.Matrix4()
  private cnt: number[][] = [[], [], [], []]
  private turn: number[][] = Array.from({ length: 32 }, () => [])
  private draws = 0
  private lines = 0
  /** Live shadow of what moves: call before draw. scene holds only moving things; centre is followed (34 x 34 m). */
  /** painted dark spots just above the road: they throw no shadow, else it frays where they lie */ readonly spots: T.Object3D[] =
    []
  private seen0: boolean[] = []
  shadows(scene: T.Scene, centre: T.Vector3): void {
    this.spots.forEach((o, i) => {
      this.seen0[i] = o.visible
      o.visible = false
    })
    this.shadows_(scene, centre)
    this.spots.forEach((o, i) => {
      o.visible = this.seen0[i]
    })
  }
  private shadows_(scene: T.Scene, centre: T.Vector3): void {
    const l = this.live,
      U = this.uniforms,
      r = this.r
    l.at.copy(centre)
    l.cam.matrix
      .makeBasis(U.cSR.value, U.cSU.value, U.cSB.value)
      .setPosition(this.v.copy(centre).addScaledVector(U.cSB.value, 40))
    l.cam.matrixWorldNeedsUpdate = true
    const keep = U.cLive.value,
      tone = r.toneMapping
    U.cLive.value = null
    r.setRenderTarget(l.target)
    r.clear()
    const old = scene.overrideMaterial
    scene.overrideMaterial = this.dark
    r.render(scene, l.cam)
    scene.overrideMaterial = old
    r.setRenderTarget(null)
    r.toneMapping = tone
    U.cLive.value = keep
  }
  /** the program for shadows of many equal things, before the first car comes near */
  /** Every program of the city draws three corners once while the page loads: a program costs time at its first use, not only when it is made. */
  touch(/** into the small picture that the cab mirrors */ small = false): void {
    const g = this.g,
      was = this.mirrored
    if (small) this.mirrored = 1
    const M = (this.standing ??= new List(
      g,
      this as unknown as Source,
      true,
      this.lean && !this.firm ? LEAN_ROOM : undefined,
    ))
    const lent: string[] = []
    for (const [n, f] of [
      ['pal', g.RGBA32F],
      ['cCast', g.R16UI],
    ] as [string, number][])
      if (!this.tex[n]) {
        this.store(n, g.TEXTURE_2D, f, 1, 1, 0)
        g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MIN_FILTER, g.NEAREST)
        g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MAG_FILTER, g.NEAREST)
        lent.push(n)
      }
    /* not there yet: something of the same kind stands in, else the draw would be refused */ g.viewport(0, 0, 1, 1)
    /* exactly as paint() draws: with mixing still on, it would be another program for the card, and the right one would come in the middle of the ride (127 ms on an M1 laptop) */ g.disable(
      g.BLEND,
    )
    g.disable(g.SAMPLE_ALPHA_TO_COVERAGE)
    g.colorMask(true, true, true, true)
    g.depthMask(true)
    {
      const q = this.prog.sky
      if (q) {
        g.useProgram(q.p)
        g.disable(g.DEPTH_TEST)
        g.bindVertexArray(this.none)
        g.uniformMatrix4fv(q.u.get('inv')!, false, this.m.elements)
        this.sampler(q, 'cTone', 0)
        g.drawArrays(g.TRIANGLES, 0, 3)
      }
    }
    g.enable(g.DEPTH_TEST)
    g.bindVertexArray(this.vao)
    g.bindBuffer(g.ELEMENT_ARRAY_BUFFER, M.ib)
    for (const k of ['one', 'one+', 'many', 'many+']) {
      const p = this.prog[k]
      if (
        !p ||
        [
          'cGround',
          'cSun',
          'cNear',
          'cEnv',
          'cDepth',
          'cGroundW',
          'cSunW',
          'cNearW',
          'cDepthW',
          'cNoise',
          'cTone',
          'groups',
          'owners',
          'places',
          'list',
          'cCast',
          'pal',
        ].some(n => p.u.has(n) && !this.tex[n])
      )
        continue
      g.useProgram(p.p)
      this.fill(p, [0, 0, 9000, 1])
      if (k[0] === 'm') {
        g.bindVertexArray(this.tvao)
        if (this.md) {
          this.tCount[0] = 3
          this.tStart[0] = 0
          this.tMany[0] = 1
          this.md.multiDrawElementsInstancedWEBGL(
            g.TRIANGLES,
            this.tCount,
            0,
            g.UNSIGNED_INT,
            this.tStart,
            0,
            this.tMany,
            0,
            1,
          )
        } else g.drawElementsInstanced(g.TRIANGLES, 3, g.UNSIGNED_INT, 0, 1)
      } else {
        g.bindVertexArray(this.vao)
        g.drawElements(g.TRIANGLES, 3, g.UNSIGNED_INT, 0)
      }
    }
    this.mirrored = was
    for (const n of lent) {
      g.deleteTexture(this.tex[n])
      delete this.tex[n]
    }
    g.bindVertexArray(null)
    this.r.resetState()
  }
  async warm(): Promise<void> {
    const s = new T.Scene(),
      r = this.r,
      was = r.getRenderTarget()
    const tinted = new T.InstancedMesh(new T.BoxGeometry(), this.dark, 1)
    tinted.setColorAt(0, new T.Color())
    const all = [
      new T.InstancedMesh(new T.BoxGeometry(), this.dark, 1),
      tinted,
      new T.Mesh(new T.BoxGeometry(), this.dark),
      new T.Mesh(new T.BoxGeometry(), this.dark),
    ]
    /* most moving parts carry nothing but their corners */ {
      const q = all[3].geometry
      for (const n of ['normal', 'uv']) q.deleteAttribute(n)
    }
    for (const m of all) {
      m.frustumCulled = false
      s.add(m)
    }
    r.setRenderTarget(this.live.target)
    const p = r.compileAsync(s, this.live.cam)
    r.setRenderTarget(was)
    await p
    r.setRenderTarget(this.live.target)
    r.render(s, this.live.cam)
    r.clear()
    r.setRenderTarget(was)
    for (const m of all) m.geometry.dispose()
  }
  private dark = new T.MeshBasicMaterial({ fog: false, side: T.DoubleSide, colorWrite: false })
  private v = new T.Vector3()
  /** Draws sky (perspective only) and city into the current target. lines: height in real screen points for the choice of levels; without it the height of the window at the screen's full sharpness. */
  draw(cam: T.Camera, time: number, lines = 0, sky = true): void {
    if (!this.did) this.tend(time)
    this.did = false
    this.paint(cam, lines, sky)
  }
  /** What every picture does for the files that still come in. */
  did = false
  tend(time: number): void {
    this.did = true
    this.portion()
    this.mend()
    this.uniforms.cTime.value = time
    if (this.redo || this.viewId === undefined) {
      const k = this.viewId ?? null
      this.viewId = undefined
      this.view(k)
    }
  }
  /** blocks and the state in which their shape for the view from above last changed */ readonly came = new Map<
    string,
    number
  >()
  get news(): number {
    return this.state
  }
  /** corners of a block on the ground: left, bottom, right, top; null: everywhere */ rectOf(
    id: string,
  ): number[] | null {
    return this.head.blocks.find(b => b.id === id)?.rect ?? null
  }
  /** which way the sun stands */ get sun(): T.Vector3 {
    return this.uniforms.cSB.value
  }
  /** A square of the kept picture from above, into the current target. Water lies still there: from above its waves change a colour by one step of 255 (measured). */
  private pieces: List | null = null
  private wet = 1
  /** while the city grows: 1 draws only what stood finished at second settleT, -1 only the rest, 0 everything (see Stage.settle) */ settleT = 0
  settleM = 0
  get cut(): number {
    return this.settleM < 0 ? this.settleT : -1e9
  }
  piece(
    cam: T.Camera,
    lines: number,
    /** only what stood finished at this second of the opening */ stood = Infinity,
  ): void {
    const sm = this.settleM,
      st = this.settleT
    if (stood < 1e9 && this.T !== null) {
      this.settleT = stood
      this.settleM = 1
    } else this.settleM = 0
    if (!this.birds || this.birdsAt !== this.state) {
      const k = this.head.views.indexOf('bird')
      this.birds = this.gather(k < 0 ? null : [k])
      this.birdsAt = this.state
    }
    const was = this.tolerance,
      pk = this.picked,
      pp = this.pickedPlaces
    this.picked = this.birds[0]
    this.pickedPlaces = this.birds[1]
    this.tolerance = 1
    this.wet = 0
    this.pieces ??= new List(this.g, this as unknown as Source, false)
    try {
      this.paint(cam, lines, false, this.pieces)
    } finally {
      this.settleM = sm
      this.settleT = st
      this.tolerance = was
      this.wet = 1
      this.picked = pk
      this.pickedPlaces = pp
    }
  }
  /** A small picture of the street for what mirrors it (view/around.ts): linear light, coded as the baked mirrors are. */
  mirror(cam: T.Camera, lines: number): void {
    const was = this.tolerance,
      x = this.eyeAt[0],
      y = this.eyeAt[1]
    this.tolerance = 4
    this.mirrored = 1
    if (!this.mirrors) {
      this.mirrors = new List(this.g, this as unknown as Source, false)
      this.mirrors.road = false
    }
    try {
      this.paint(cam, lines, true, this.mirrors)
    } finally {
      this.tolerance = was
      this.mirrored = 0
      this.eyeAt[0] = x
      this.eyeAt[1] = y
    }
  }
  private mirrored = 0
  private mirrors: List | null = null
  /** windows near the road mirror the street: its picture, and the place it was taken from */ cube: WebGLTexture | null =
    null
  /** 0 to 1 */ panes = 0
  glass = true
  readonly midAt = [0, 0, 0]
  /** While the kept picture is shown: the list for the picture drawn the usual way gets ready for the moment the camera leaves. */
  ready(cam: T.Camera, lines: number): void {
    this.standing ??= new List(this.g, this as unknown as Source, true, this.lean && !this.firm ? LEAN_ROOM : undefined)
    this.standing.calm(cam, lines, this.tolerance, this.square)
    if (this.grave.length) this.bury(this.standing.front.state)
    let n = 0
    for (const v of this.bytes.values()) n += v
    this.stat.bytes = n
  }
  private paint(cam: T.Camera, lines = 0, sky = true, list?: List): void {
    const g = this.g,
      U = this.uniforms,
      el = this.r.domElement
    cam.updateMatrixWorld()
    if (this.asked && this.head.spots) {
      const e = cam.matrixWorld.elements
      this.place_(e[12], e[13], e[14])
    }
    this.choose(
      cam,
      lines || Math.max(el.height, (el.clientHeight || el.height) * (globalThis.devicePixelRatio || 1)),
      list,
    )
    this.m.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)
    const e = cam.matrixWorld.elements,
      flat = (cam as T.OrthographicCamera).isOrthographicCamera === true,
      eye = (flat || ((this.eyeAt[0] = e[12]), (this.eyeAt[1] = e[13])), flat)
        ? [e[8], e[9], e[10], 0]
        : [e[12], e[13], e[14], 1]
    if (this.ownersNew) {
      this.bind('owners')
      g.texSubImage2D(g.TEXTURE_2D, 0, 0, 0, 1024, 2, g.RGBA, g.FLOAT, this.owners)
      this.ownersNew = false
    }
    if (this.draws) {
      this.bind('list')
      g.texSubImage2D(g.TEXTURE_2D, 0, 0, 0, 1024, 2 + this.lines, g.RED_INTEGER, g.UNSIGNED_SHORT, this.list)
    }
    g.disable(g.BLEND)
    g.disable(g.CULL_FACE)
    g.disable(g.STENCIL_TEST)
    g.disable(g.SCISSOR_TEST)
    g.disable(g.POLYGON_OFFSET_FILL)
    g.colorMask(true, true, true, true)
    let calls = 0
    if (!flat && sky) {
      const p = this.prog.sky
      g.useProgram(p.p)
      g.disable(g.DEPTH_TEST)
      g.depthMask(false)
      g.bindVertexArray(this.none)
      g.uniformMatrix4fv(p.u.get('inv')!, false, this.inv.copy(this.m).invert().elements)
      g.uniform4fv(p.u.get('eye')!, eye)
      for (const n of ['cSky0', 'cSky1', 'cSky2']) g.uniform3fv(p.u.get(n)!, U[n].value.toArray())
      g.uniform1f(p.u.get('raw')!, this.mirrored)
      this.sampler(p, 'cTone', 0)
      g.drawArrays(g.TRIANGLES, 0, 3)
      calls++
    }
    g.enable(g.DEPTH_TEST)
    g.depthFunc(g.LEQUAL)
    g.depthMask(true)
    const from = list ?? this.standing,
      M = from.front
    g.bindVertexArray(this.vao)
    g.bindBuffer(g.ELEMENT_ARRAY_BUFFER, from.ib)
    for (const many of [false, true]) {
      const n = many ? this.draws : M.n
      if (!n) continue
      const p = this.prog[(many ? 'many' : 'one') + (this.T !== null || this.away.size ? '+' : '')]
      g.useProgram(p.p)
      this.fill(p, eye)
      g.bindVertexArray(many ? this.tvao : this.vao)
      if (this.md) {
        if (many)
          this.md.multiDrawElementsInstancedWEBGL(
            g.TRIANGLES,
            this.tCount,
            0,
            g.UNSIGNED_INT,
            this.tStart,
            0,
            this.tMany,
            0,
            n,
          )
        else g.drawElements(g.TRIANGLES, n, g.UNSIGNED_INT, 0)
        calls++
      } else if (!many) {
        g.drawElements(g.TRIANGLES, n, g.UNSIGNED_INT, 0)
        calls++
      } else
        for (let i = 0; i < n; i++) {
          g.uniform1i(p.u.get('draw')!, i)
          g.drawElementsInstanced(g.TRIANGLES, this.tCount[i], g.UNSIGNED_INT, this.tStart[i], this.tMany[i])
          calls++
        }
    }
    // only for measuring: the same blocks once more at other places, as heavy as a full city
    for (const q of this.echo)
      for (const many of [false, true]) {
        const n = many ? this.draws : M.inner
        if (!n || !this.md) continue
        const p = this.prog[many ? 'many' : 'one']
        g.useProgram(p.p)
        this.m.multiply(this.shift.makeTranslation(q[0], q[1], q[2]))
        this.fill(p, eye)
        this.m.multiply(this.shift.makeTranslation(-q[0], -q[1], -q[2]))
        g.bindVertexArray(many ? this.tvao : this.vao)
        if (many)
          this.md.multiDrawElementsInstancedWEBGL(
            g.TRIANGLES,
            this.tCount,
            0,
            g.UNSIGNED_INT,
            this.tStart,
            0,
            this.tMany,
            0,
            n,
          )
        else {
          g.drawElements(g.TRIANGLES, n, g.UNSIGNED_INT, 0)
          this.stat.triangles += n / 3
        }
        if (many) this.stat.triangles += this.stat.tris.things
        calls++
      }
    g.bindVertexArray(null)
    this.stat.calls = calls
    if (!list) this.r.resetState()
  }
  private inv = new T.Matrix4()
  private shift = new T.Matrix4()
  /** only for measuring: draw faces that are turned away too */ both = false
  /** only for measuring: shifts of further copies */ echo: number[][] = []
  private sampler(p: { u: Map<string, WebGLUniformLocation> }, n: string, unit: number): void {
    const u = p.u.get(n)
    if (!u) return
    const g = this.g
    g.activeTexture(g.TEXTURE0 + unit)
    if (n === 'cLive')
      g.bindTexture(
        g.TEXTURE_2D,
        (this.r.properties.get(this.live.target.depthTexture!) as any).__webglTexture ?? this.empty(),
      )
    else g.bindTexture(this.kind[n], this.tex[n])
    g.bindSampler(unit, null)
    g.uniform1i(u, unit)
  }
  private empty(): WebGLTexture {
    if (!this.tex.none) {
      this.store('none', this.g.TEXTURE_2D, this.g.DEPTH_COMPONENT16, 1, 1, 0)
    }
    return this.tex.none
  }
  private four = [0, 0, 0, 0]
  private three = [0, 0, 0]
  private fill(p: { p: WebGLProgram; u: Map<string, WebGLUniformLocation> }, eye: number[]): void {
    const g = this.g,
      U = this.uniforms,
      u = p.u
    let unit = 0
    if (!this.live.target.depthTexture || !(this.r.properties.get(this.live.target.depthTexture) as any).__webglTexture)
      this.empty()
    for (const n of [
      'cGround',
      'cSun',
      'cNear',
      'cEnv',
      'cDepth',
      'cGroundW',
      'cSunW',
      'cNearW',
      'cDepthW',
      'cNoise',
      'cTone',
      'cLive',
      'groups',
      'owners',
      'places',
      'list',
      'cCast',
      'pal',
    ])
      if (u.has(n)) this.sampler(p, n, unit++)
    const f = (n: string, k: '1f' | '3fv' | '4fv', v: any): void => {
      const l = u.get(n)
      if (l) (g as any)['uniform' + k](l, v)
    }
    g.uniformMatrix4fv(u.get('cam')!, false, this.m.elements)
    f('eye', '4fv', eye)
    f('org', '4fv', this.org)
    f('stp', '4fv', this.stp)
    f('T', '1f', this.T ?? 1e6)
    f('settleT', '1f', this.settleT)
    f('settleM', '1f', this.settleM)
    f('wet', '1f', this.wet)
    f('raw', '1f', this.mirrored)
    f('panes', '1f', this.cube && this.glass && !this.mirrored ? this.panes : 0)
    f('aMid', '3fv', this.midAt)
    {
      const l = u.get('aCube')
      if (l) {
        g.activeTexture(g.TEXTURE0 + unit)
        g.bindTexture(g.TEXTURE_CUBE_MAP, this.mirrored ? null : this.cube)
        g.bindSampler(unit, null)
        g.uniform1i(l, unit++)
      }
    }
    f('cTime', '1f', U.cTime.value)
    f('cRect', '4fv', this.rect)
    f('cFrame', '4fv', this.frame)
    f('cZ', '3fv', this.z)
    for (const n of ['cRectW', 'cFrameW']) f(n, '4fv', U[n].value.toArray(this.four))
    for (const n of ['cZW', 'cSR', 'cSU', 'cSB', 'cSunC', 'cLiveAt', 'cSky0', 'cSky1', 'cSky2'])
      f(n, '3fv', U[n].value.toArray(this.three))
  }
  // ------------------------------------------------------------------ for everything that moves
  /** block and fine pictures at a place: [slot, layer of the reflection] */
  at(x: number, y: number): [number, number] {
    let s = -1,
      l = 0,
      best = 1e9
    for (let i = 0; i < SLOTS; i++) {
      const r = this.rect,
        q = i * 4
      if (
        this.slot[i] &&
        this.slot[i]!.slot === i &&
        x > r[q] + 1 &&
        y > r[q + 1] + 1 &&
        x < r[q] + r[q + 2] - 1 &&
        y < r[q + 1] + r[q + 3] - 1
      )
        s = i
    }
    for (const b of this.blocks) {
      const e = b.far?.eye
      if (!e) continue
      const d = (e[0] - x) ** 2 + (e[1] - y) ** 2
      if (d < best) {
        best = d
        l = b.i
      }
    }
    return [s, l]
  }
  /** Gives a three material (Standard, Physical, Lambert, Basic) the light of the city. place: object3D whose position says where it stands; its light is the measured sky light of the ground there, times shade. */
  moving(m: T.Material, place: T.Object3D, shade = 1): T.Material {
    const U = this.uniforms,
      own = { cAt: { value: new T.Vector4(0, 0, -1, 0) }, cShade: { value: shade } }
    m.onBeforeCompile = s => {
      Object.assign(s.uniforms, U, own)
      s.vertexShader = s.vertexShader
        .replace('void main() {', 'varying vec3 cWp; varying vec3 cWn;\nvoid main() {')
        .replace(
          '#include <project_vertex>',
          '#include <project_vertex>\n cWp=(modelMatrix*vec4(transformed,1.)).xyz; cWn=mat3(modelMatrix)*objectNormal;',
        )
      s.fragmentShader = s.fragmentShader
        .replace(
          'void main() {',
          'precision highp sampler2DShadow; precision highp sampler2DArray; precision highp sampler2DArrayShadow; precision highp sampler3D; varying vec3 cWp; varying vec3 cWn; uniform vec4 cAt; uniform float cShade;' +
            LIGHT +
            '\nvoid main() {',
        )
        .replace(
          '#include <opaque_fragment>',
          `{ vec3 N=normalize(cWn), V=normalize(cameraPosition-cWp); if(dot(N,V)<0.) N=-N; float R=.7,M=0.;
#ifdef STANDARD
 R=roughnessFactor; M=metalnessFactor;
#endif
 int sl=int(cAt.z); vec3 g=mix(cSkyAt(cAt.xy,sl),vec3(.50,.47,.47),smoothstep(.15,.7,cAt.w)); /* on the bridge: the measured light lies under it */ float up=N.z*.5+.5, low=clamp((cWp.z-cAt.w)*1.1+.35,0.,1.); vec3 I=mix(vec3(.30,.255,.21)*(g/vec3(.55)),g*1.05,up)*mix(1.,low,1.-up)*cShade; float s=cSunAt(cWp,N,0.,sl); vec4 e=R<.62?vec4(cMirror(reflect(-V,N),R,cAt.w<-1e8?0.:cLayer),1.):vec4(0.); if(M>.3)e.rgb=cWarm(e.rgb,reflect(-V,N),I); vec3 c=cShine(diffuseColor.rgb,R,M,N,V,I,s,e)+totalEmissiveRadiance; gl_FragColor=vec4(cFilm(c),diffuseColor.a); }`,
        )
        .replace('uniform float cShade;', 'uniform float cShade,cLayer;')
        .replace('#include <tonemapping_fragment>', '')
        .replace('#include <colorspace_fragment>', '')
      s.uniforms.cLayer = layer
    }
    const layer = { value: 0 }
    m.onBeforeRender = () => {
      const p = place.matrixWorld.elements,
        [s, l] = this.at(p[12], p[13])
      own.cAt.value.set(p[12], p[13], s, p[14])
      layer.value = l
      ;(m as any).uniformsNeedUpdate = true
    }
    m.customProgramCacheKey = () => 'city'
    m.toneMapped = false
    return m
  }
  /** measured light at the place of a moving part of a company model */
  livePart(company: string, name: string): number[] | null {
    for (const b of this.blocks) for (const p of b.live) if (p.company === company && p.name === name) return p.light
    return null
  }
}
function noise(): Uint8Array {
  const n = 128,
    o = new Uint8Array(n * n * 4)
  let s = 7
  const r = (): number => ((s = (Math.imul(s ^ (s >>> 15), 2246822519) + 0x9e3779b9) | 0), ((s >>> 8) & 65535) / 65535)
  for (let c = 0; c < 4; c++) {
    const f = new Float32Array(n * n)
    for (const [k, w] of [
      [8, 0.5],
      [16, 0.3],
      [32, 0.2],
    ]) {
      const g = Array.from({ length: k * k }, r),
        S = (t: number): number => t * t * (3 - 2 * t)
      for (let y = 0; y < n; y++)
        for (let x = 0; x < n; x++) {
          const u = (x * k) / n,
            v = (y * k) / n,
            a = u | 0,
            b = v | 0,
            p = S(u - a),
            q = S(v - b),
            h = (i: number, j: number): number => g[(j % k) * k + (i % k)]
          f[y * n + x] +=
            w * ((h(a, b) * (1 - p) + h(a + 1, b) * p) * (1 - q) + (h(a, b + 1) * (1 - p) + h(a + 1, b + 1) * p) * q)
        }
    }
    for (let i = 0; i < n * n; i++) o[4 * i + c] = f[i] * 255
  }
  return o
}
/** The look: a little less colour, a little warmth, deeper darks. In the table the film curve is read from, so it costs nothing. */
function deepen(a: Uint8Array): void {
  for (let i = 0; i < a.length; i += 4) {
    const l = 0.3 * a[i] + 0.59 * a[i + 1] + 0.11 * a[i + 2]
    for (let c = 0; c < 3; c++) {
      let v = ((l + (a[i + c] - l) * 0.9) * (c ? (c > 1 ? 0.972 : 1) : 1.012)) / 255
      v += (v * v * (3 - 2 * v) - v) * 0.22
      a[i + c] = Math.max(0, Math.min(255, Math.round(v * 255)))
    }
  }
}
