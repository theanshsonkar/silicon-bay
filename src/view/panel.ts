import * as T from 'three'
import { PHONE } from './steps.ts'
import type { World } from '../sim/world.ts'
import type { P2, P3 } from '../sim/mapformat.ts'
import { centroid } from '../sim/geom.ts'
import { TOUR } from '../sim/cab.ts'
import { type Screen } from '../show/screen.ts'
import PICTURE from '../../city/cab/outside.webp?inline'
/** The screen in the cab. The map of the city is one picture that goes to the card once and then only slides under the cab, evenly with every picture; the words are a second picture, drawn anew only when they change. Moments fade in and out by the brightness. */
const W = 1024,
  H = 640,
  SMALL = 0.75,
  MAP = 430,
  AHEAD = 22,
  STEP = 12,
  /** points of the map picture for a metre; a phone, whose tablet is a few fingers wide, gets half (a quarter of 9.5 MB) */ PX =
    PHONE ? 0.625 : 1.25,
  /** points of the map for a point of the screen */ K = PX / 1.25,
  GOLD = '#e3b23c',
  INK = '#f4efe6',
  SOFT = '#9d978c',
  FONT = '"Helvetica Neue",Helvetica,Arial,sans-serif'
/** the button on the screen: left, top, width, height, in points of the screen */ export const BUTTON = [
    464, 432, 536, 176,
  ] as const,
  SIZE = [W, H] as const
export class Panel {
  private cab = new Image()
  private pulse = -1
  readonly material: T.ShaderMaterial
  private c = document.createElement('canvas')
  private g: CanvasRenderingContext2D
  private tex: T.CanvasTexture
  private base = document.createElement('canvas')
  private ox = 0
  private oy = 0
  private w: World
  private s: Screen
  private shown = ''
  private said = ''
  private dim = 0
  private pt = new Float64Array(4)
  private cx = 0
  private cy = 0
  private way = new Float32Array(AHEAD * 2)
  /** how often it was drawn */ draws = 0
  constructor(w: World, s: Screen) {
    this.w = w
    this.s = s
    this.c.width = W * SMALL
    this.c.height = H * SMALL
    this.g = this.c.getContext('2d')!
    this.g.scale(SMALL, SMALL)
    this.tex = new T.CanvasTexture(this.c)
    this.tex.colorSpace = T.SRGBColorSpace
    this.tex.generateMipmaps = false
    this.tex.minFilter = T.LinearFilter
    // the whole city once, turned like the picture from above: up on the screen is up in the picture
    const M = w.net.map,
      q = Math.SQRT1_2
    let a = 1e9,
      b = 1e9,
      c = -1e9,
      d = -1e9
    for (const p of M.area) {
      const x = (p[0] + p[1]) * q,
        y = (p[1] - p[0]) * q
      a = Math.min(a, x)
      b = Math.min(b, y)
      c = Math.max(c, x)
      d = Math.max(d, y)
    }
    this.ox = a - 200
    this.oy = d + 260
    this.base.width = Math.ceil((c - a + 400) * PX)
    this.base.height = Math.ceil((d - b + 520) * PX)
    const g = this.base.getContext('2d')!
    g.fillStyle = '#17181a'
    g.fillRect(0, 0, this.base.width, this.base.height)
    const path = (P: readonly (P2 | P3)[]): void => {
      g.beginPath()
      for (const p of P) g.lineTo(this.X(p[0], p[1]), this.Y(p[0], p[1]))
    }
    g.fillStyle = '#22343d'
    for (const p of M.water) {
      path(p)
      g.fill()
    }
    g.strokeStyle = '#4a4c50'
    g.lineCap = g.lineJoin = 'round'
    for (const r of M.roads) {
      path(r.points)
      if (r.closed) g.closePath()
      g.lineWidth = r.width * PX * 1.1
      g.stroke()
    }
    g.fillStyle = INK
    for (const k of M.buildings)
      if (k.kind === 'company' && k.state !== 'free') {
        const m = centroid(k.outline)
        g.beginPath()
        g.arc(this.X(m[0], m[1]), this.Y(m[0], m[1]), 7 * K, 0, 7)
        g.fill()
      }
    const map = new T.CanvasTexture(this.base)
    map.colorSpace = T.SRGBColorSpace
    map.anisotropy = 4
    this.material = new T.ShaderMaterial({
      uniforms: {
        words: { value: this.tex },
        map: { value: map },
        size: { value: new T.Vector2(this.base.width, this.base.height) },
        cab: { value: new T.Vector2() },
        way: { value: this.way },
        line: { value: 0 },
        page: { value: 0 },
        dim: { value: 0 },
        glow: { value: 0 },
      },
      vertexShader:
        'varying vec2 u; void main(){ u=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: `varying vec2 u; uniform sampler2D words,map; uniform vec2 size,cab; uniform vec2 way[${AHEAD}]; uniform float line,page,dim,glow;
void main(){ vec2 p=vec2(u.x*${W}.,(1.-u.y)*${H}.); vec3 c; if(page<.5||p.x>${MAP}.) c=texture2D(words,u).rgb; else { vec2 q=p-vec2(${MAP / 2}.,${H / 2}.), m=(cab+q*${K.toFixed(3)})/size; c=texture2D(map,vec2(m.x,1.-m.y)).rgb; vec3 gold=vec3(.768,.45,.045); float soft=fwidth(p.x)*.75+.01;
 if(line>.5){ float d=1e9; vec2 a=vec2(0.); for(int i=0;i<${AHEAD};i++){ vec2 b=way[i], e=b-a, f=q-a; d=min(d,distance(f,e*clamp(dot(f,e)/max(dot(e,e),1e-4),0.,1.))); a=b; } c=mix(c,gold,.75*(1.-smoothstep(3.-soft,3.+soft,d))); }
 float r=length(q); c=mix(c,vec3(.004),1.-smoothstep(19.-soft,19.+soft,r)); c=mix(c,gold,1.-smoothstep(13.-soft,13.+soft,r)); }
 if(glow>0.){ vec2 h=vec2(${BUTTON[2] / 2}.,${BUTTON[3] / 2}.), e=abs(p-vec2(${BUTTON[0] + BUTTON[2] / 2}.,${BUTTON[1] + BUTTON[3] / 2}.))-h+26.; float d=length(max(e,0.))+min(max(e.x,e.y),0.)-26.; c+=glow*vec3(.768,.45,.045)*(d>0.?.75*exp(-d*.055):.13+.62*exp(d*.12)); }
 gl_FragColor=vec4(c*dim,1.);
#include <colorspace_fragment>
}`,
    })
    this.draw()
    this.cab.onload = () => {
      this.said = ''
    }
    this.cab.src = PICTURE
  }
  private X(x: number, y: number): number {
    return ((x + y) * Math.SQRT1_2 - this.ox) * PX
  }
  private Y(x: number, y: number): number {
    return (this.oy - (y - x) * Math.SQRT1_2) * PX
  }
  /** both pictures go to the card before the ride needs them */ first(gl: T.WebGLRenderer): void {
    gl.initTexture(this.tex)
    gl.initTexture(this.material.uniforms.map.value as T.Texture)
  }
  update(dt: number, seat: boolean): void {
    if (!seat) return
    const s = this.s,
      w = this.w,
      C = w.cab,
      u = this.material.uniforms,
      change = s.page !== this.shown
    this.dim = Math.max(0, Math.min(1, this.dim + (change ? -dt : dt) * 4))
    u.dim.value = this.dim
    if (s.offer && this.shown === 'map' && this.pulse < 2.4) {
      if (this.pulse < 0) this.pulse = 0
      this.pulse += dt
      u.glow.value = Math.sin(Math.PI * Math.min(1, this.pulse / 2.4)) ** 2
    } else if (this.shown !== 'map') u.glow.value = 0
    if (this.shown === 'map') {
      // slides with every picture
      const x = this.X(C.x, C.y),
        y = this.Y(C.x, C.y),
        far = Math.abs(x - this.cx) + Math.abs(y - this.cy) > 40 * K,
        k = far ? 1 : 1 - Math.exp(-dt * 9)
      this.cx += (x - this.cx) * k
      this.cy += (y - this.cy) * k
      u.cab.value.set(this.cx, this.cy)
      const on = C.mode === TOUR && w.traffic.mode[0] === 0
      u.line.value = on ? 1 : 0
      if (on)
        for (let i = 0; i < AHEAD; i++) {
          w.traffic.onWay(0, (i + 1) * STEP, this.pt)
          this.way[i * 2] = (this.X(this.pt[0], this.pt[1]) - this.cx) / K
          this.way[i * 2 + 1] = (this.Y(this.pt[0], this.pt[1]) - this.cy) / K
        }
    }
    if (change && this.dim > 0) return
    const now = this.key()
    if (now === this.said && !change) return
    this.shown = s.page
    this.said = now
    u.page.value = s.page === 'map' ? 1 : 0
    this.draw()
    this.tex.needsUpdate = true
  }
  /** the way still to go, in steps of ten seconds: a figure that runs all the time only makes work */ private eta(): string {
    const s = this.s,
      e = Math.max(10, Math.round(s.eta / 10) * 10)
    return s.eta >= 0 ? `, ${Math.floor(e / 60)}:${String(e % 60).padStart(2, '0')}` : ''
  }
  private keys: [string, string, string, string, string, string, boolean, number, boolean] = [
    '',
    '',
    '',
    '',
    '',
    '',
    false,
    0,
    false,
  ]
  private made = ''
  private key(): string {
    const s = this.s,
      k = this.keys,
      e = s.eta >= 0 ? Math.max(10, Math.round(s.eta / 10) * 10) : -1
    if (
      k[0] !== s.page ||
      k[1] !== s.word ||
      k[2] !== s.small ||
      k[3] !== s.passing ||
      k[4] !== s.line ||
      k[5] !== s.next ||
      k[6] !== s.steering ||
      k[7] !== e ||
      k[8] !== s.offer
    ) {
      k[8] = s.offer
      k[0] = s.page
      k[1] = s.word
      k[2] = s.small
      k[3] = s.passing
      k[4] = s.line
      k[5] = s.next
      k[6] = s.steering
      k[7] = e
      this.made = k.join('|')
    }
    return this.made
  }
  private text(s: string, x: number, y: number, size: number, color: string, wide: number, weight = 500): number {
    // breaks into lines, smaller when a word is too long
    const g = this.g
    g.fillStyle = color
    g.textBaseline = 'alphabetic'
    do g.font = `${weight} ${size}px ${FONT}`
    while (s.split(' ').some(w => g.measureText(w).width > wide) && (size -= 4) > 20)
    let l = ''
    for (const w of s.split(' ')) {
      const n = l ? `${l} ${w}` : w
      if (g.measureText(n).width > wide && l) {
        g.fillText(l, x, y)
        y += size * 1.12
        l = w
      } else l = n
    }
    g.fillText(l, x, y)
    return y + size * 1.12
  }
  private lines(s: string, size: number, wide: number): number {
    const g = this.g
    g.font = `500 ${size}px ${FONT}`
    let n = 1,
      l = ''
    for (const w of s.split(' ')) {
      const t = l ? `${l} ${w}` : w
      if (g.measureText(t).width > wide && l) {
        n++
        l = w
      } else l = t
    }
    return n
  }
  private draw(): void {
    const g = this.g,
      s = this.s
    this.draws++
    g.fillStyle = '#0d0e10'
    g.fillRect(0, 0, W, H)
    g.textAlign = 'left'
    if (s.page !== 'map') {
      g.textAlign = 'center'
      const big = s.word.length > 14 ? 92 : 128,
        two = s.small,
        stars = s.page === 'end'
      g.font = `600 ${big}px ${FONT}`
      const long = g.measureText(s.word).width > 900
      let y = (two ? 290 : 355) - (long ? big * 0.55 : 0) - (stars ? 70 : 0)
      y = this.text(s.word, W / 2, y, big, s.page === 'rocket' ? GOLD : INK, 900, 600)
      if (two) y = this.text(two, W / 2, y - big * 0.2, 58, SOFT, 940)
      if (stars) for (let i = 0; i < 5; i++) star(g, W / 2 + (i - 2) * 118, Math.max(480, y + 20), 50)
      return
    }
    const L = MAP + 46,
      R = W - L - 30
    if (s.passing) {
      this.text('Now passing', L, 74, 36, SOFT, R)
      const e = this.text(s.passing, L, 152, 80, INK, R, 600)
      if (s.line) {
        let z = 38
        while (z > 30 && this.lines(s.line, z, R) * z * 1.12 > 318 - e) z -= 2
        if (this.lines(s.line, z, R) * z * 1.12 <= 330 - e) this.text(s.line, L, e - 10, z, SOFT, R)
      }
    }
    if (!s.steering && s.next) {
      g.fillStyle = '#2b2d31'
      g.fillRect(L, 336, R, 2)
      this.text(`Next: ${s.next}${this.eta()}`, L, 392, 40, INK, R)
    }
    if (s.offer) {
      const [x, y, w, h] = BUTTON,
        hi = g.createLinearGradient(0, y, 0, y + h)
      hi.addColorStop(0, '#2c2a26')
      hi.addColorStop(1, '#1c1b19')
      g.beginPath()
      g.roundRect(x, y, w, h, 26)
      g.fillStyle = hi
      g.fill()
      g.lineWidth = 3
      g.strokeStyle = GOLD
      g.stroke()
      const c = this.cab
      if (c.complete && c.naturalWidth)
        g.drawImage(
          c,
          x + 14,
          y + (h - (212 * c.naturalHeight) / c.naturalWidth) / 2,
          212,
          (212 * c.naturalHeight) / c.naturalWidth,
        )
      g.fillStyle = INK
      g.font = `600 44px ${FONT}`
      g.fillText('See your cab', x + 238, y + 80, w - 258)
      g.fillText('from outside', x + 238, y + 132, w - 258)
    }
  }
}
function star(g: CanvasRenderingContext2D, x: number, y: number, r: number): void {
  g.fillStyle = GOLD
  g.beginPath()
  for (let i = 0; i < 10; i++) {
    const a = (i * Math.PI) / 5 - Math.PI / 2,
      q = i % 2 ? r * 0.45 : r
    g.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q)
  }
  g.fill()
}
