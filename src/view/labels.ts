import * as T from 'three'
import { sent } from './sent.ts'
import type { Puff } from '../sim/mapformat.ts'
/** Names and bubbles: every different content is drawn once into one picture; all of them are shown with one draw call and always face the camera. */
const FONT = '"Archivo", "Helvetica Neue", Arial, sans-serif',
  RED = '#e0301e',
  GOLD = '#d9a32a',
  INK = '#2b2622'
type C = CanvasRenderingContext2D
const dot = (c: C, x: number, y: number, r: number, f: string): void => {
  c.fillStyle = f
  c.beginPath()
  c.arc(x, y, r, 0, 7)
  c.fill()
}
const star = (c: C, x: number, y: number, r: number, f: string): void => {
  c.fillStyle = f
  c.beginPath()
  for (let i = 0; i < 10; i++) {
    const a = (i * Math.PI) / 5 - Math.PI / 2,
      q = i % 2 ? r * 0.42 : r
    c.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q)
  }
  c.fill()
}
const ICONS: Record<string, (c: C) => void> = {
  // each in a square from -1 to 1
  pin: c => {
    c.fillStyle = RED
    c.beginPath()
    c.arc(0, -0.25, 0.55, Math.PI * 0.86, Math.PI * 0.14)
    c.quadraticCurveTo(0.3, 0.4, 0, 0.9)
    c.quadraticCurveTo(-0.3, 0.4, -0.5, 0.0)
    c.fill()
    dot(c, 0, -0.25, 0.2, '#fff')
  },
  car: c => {
    c.fillStyle = GOLD
    c.beginPath()
    c.moveTo(-0.9, 0.35)
    c.lineTo(-0.85, -0.02)
    c.lineTo(-0.45, -0.1)
    c.quadraticCurveTo(-0.15, -0.55, 0.2, -0.45)
    c.lineTo(0.55, -0.05)
    c.quadraticCurveTo(0.9, 0, 0.9, 0.35)
    c.fill()
    dot(c, -0.5, 0.38, 0.2, INK)
    dot(c, 0.5, 0.38, 0.2, INK)
  },
  star: c => star(c, 0, 0, 0.8, GOLD),
  stars: c => {
    for (let i = 0; i < 5; i++) star(c, (i - 2) * 0.84, 0, 0.4, GOLD)
  },
  heart: c => {
    c.fillStyle = RED
    c.beginPath()
    c.moveTo(0, 0.7)
    c.bezierCurveTo(-1.3, -0.2, -0.6, -1, 0, -0.35)
    c.bezierCurveTo(0.6, -1, 1.3, -0.2, 0, 0.7)
    c.fill()
  },
  smile: c => {
    dot(c, 0, 0, 0.8, '#ffd21e')
    dot(c, -0.28, -0.18, 0.1, INK)
    dot(c, 0.28, -0.18, 0.1, INK)
    c.strokeStyle = INK
    c.lineWidth = 0.11
    c.beginPath()
    c.arc(0, 0.05, 0.42, 0.25, Math.PI - 0.25)
    c.stroke()
  },
  commit: c => {
    c.strokeStyle = '#2da44e'
    c.lineWidth = 0.17
    c.beginPath()
    c.moveTo(-0.95, 0)
    c.lineTo(0.95, 0)
    c.stroke()
    dot(c, 0, 0, 0.42, '#2da44e')
    dot(c, 0, 0, 0.22, '#fff')
  },
  branch: c => {
    c.strokeStyle = '#8250df'
    c.lineWidth = 0.16
    c.beginPath()
    c.moveTo(-0.45, 0.7)
    c.lineTo(-0.45, -0.7)
    c.moveTo(-0.45, 0.3)
    c.bezierCurveTo(-0.4, -0.2, 0.5, 0.1, 0.5, -0.5)
    c.stroke()
    for (const [x, y] of [
      [-0.45, 0.7],
      [-0.45, -0.7],
      [0.5, -0.55],
    ])
      dot(c, x, y, 0.2, '#8250df')
  },
  spark: c => {
    c.strokeStyle = '#d97757'
    c.lineWidth = 0.16
    c.lineCap = 'round'
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4
      c.beginPath()
      c.moveTo(Math.cos(a) * 0.16, Math.sin(a) * 0.16)
      c.lineTo(Math.cos(a) * 0.78, Math.sin(a) * 0.78)
      c.stroke()
    }
  },
  bubble: c => {
    c.fillStyle = INK
    c.beginPath()
    c.roundRect(-0.75, -0.6, 1.5, 1, 0.3)
    c.fill()
    for (let i = -1; i < 2; i++) dot(c, i * 0.35, -0.1, 0.1, '#fff')
  },
  chip: c => {
    c.fillStyle = '#6aa800'
    c.fillRect(-0.5, -0.5, 1, 1)
    c.strokeStyle = '#6aa800'
    c.lineWidth = 0.1
    for (let i = -1; i < 2; i++)
      for (const s of [-1, 1]) {
        c.beginPath()
        c.moveTo(i * 0.3, s * 0.5)
        c.lineTo(i * 0.3, s * 0.8)
        c.moveTo(s * 0.5, i * 0.3)
        c.lineTo(s * 0.8, i * 0.3)
        c.stroke()
      }
  },
  popcorn: c => {
    c.fillStyle = RED
    c.beginPath()
    c.moveTo(-0.5, -0.1)
    c.lineTo(0.5, -0.1)
    c.lineTo(0.36, 0.8)
    c.lineTo(-0.36, 0.8)
    c.fill()
    for (const [x, y] of [
      [-0.35, -0.25],
      [0, -0.45],
      [0.35, -0.25],
      [-0.12, -0.2],
      [0.18, -0.2],
    ])
      dot(c, x, y, 0.24, '#ffe9a8')
  },
  parcel: c => {
    c.fillStyle = '#c08a4e'
    c.fillRect(-0.65, -0.45, 1.3, 1.05)
    c.fillStyle = '#8c5f30'
    c.fillRect(-0.1, -0.45, 0.2, 1.05)
  },
  bolt: c => {
    c.fillStyle = GOLD
    c.beginPath()
    c.moveTo(0.2, -0.9)
    c.lineTo(-0.5, 0.15)
    c.lineTo(-0.05, 0.15)
    c.lineTo(-0.2, 0.9)
    c.lineTo(0.5, -0.2)
    c.lineTo(0.05, -0.2)
    c.fill()
  },
  key: c => {
    c.strokeStyle = GOLD
    c.lineWidth = 0.18
    c.beginPath()
    c.arc(-0.4, 0, 0.32, 0, 7)
    c.moveTo(-0.08, 0)
    c.lineTo(0.8, 0)
    c.moveTo(0.6, 0)
    c.lineTo(0.6, 0.3)
    c.stroke()
  },
  cloud: c => {
    for (const [x, y, r] of [
      [-0.4, 0.15, 0.34],
      [0, -0.1, 0.42],
      [0.42, 0.15, 0.32],
    ])
      dot(c, x, y, r, '#b9c3cc')
  },
  note: c => {
    c.strokeStyle = INK
    c.lineWidth = 0.14
    c.beginPath()
    c.moveTo(0.2, 0.5)
    c.lineTo(0.2, -0.7)
    c.lineTo(0.6, -0.5)
    c.stroke()
    dot(c, -0.02, 0.5, 0.25, INK)
  },
  wave: c => {
    c.strokeStyle = INK
    c.lineWidth = 0.14
    c.lineCap = 'round'
    ;[0.25, 0.6, 0.9, 0.5, 0.7, 0.3].forEach((h, i) => {
      c.beginPath()
      c.moveTo(i * 0.3 - 0.75, -h * 0.7)
      c.lineTo(i * 0.3 - 0.75, h * 0.7)
      c.stroke()
    })
  },
  wind: c => {
    c.strokeStyle = '#fa7d0f'
    c.lineWidth = 0.15
    c.lineCap = 'round'
    for (const [y, l] of [
      [-0.4, 0.5],
      [0, 0.8],
      [0.4, 0.3],
    ]) {
      c.beginPath()
      c.moveTo(-0.8, y)
      c.bezierCurveTo(-0.2, y - 0.2, 0.1, y + 0.2, l, y)
      c.stroke()
    }
  },
}
export const knownIcons = (): string[] => Object.keys(ICONS)
const S = 64 // picture height of one label
export interface Name {
  text: string
  back: string
  ink: string
}
export class Labels {
  readonly mesh: T.Mesh<T.InstancedBufferGeometry, T.ShaderMaterial>
  private place: T.InstancedBufferAttribute
  private look: T.InstancedBufferAttribute
  private rect: T.InstancedBufferAttribute
  private cut: Float32Array
  n = 0
  readonly puffs: number
  readonly max: number
  constructor(names: Name[], puffs: Puff[], max: number) {
    this.puffs = names.length
    this.max = max
    const cv = document.createElement('canvas'),
      W = 2048,
      all: { w: number; draw: (c: C) => void }[] = []
    cv.width = W
    cv.height = 64
    const c = cv.getContext('2d')!
    for (const n of names) {
      c.font = `600 40px ${FONT}`
      const w = Math.min(W - 4, Math.ceil(c.measureText(n.text).width) + 40)
      all.push({
        w,
        draw: c => {
          c.fillStyle = n.back
          c.beginPath()
          c.roundRect(2, 4, w - 4, S - 8, 8)
          c.fill()
          c.fillStyle = n.ink
          c.font = `600 40px ${FONT}`
          c.textBaseline = 'middle'
          c.fillText(n.text, 20, S / 2 + 2)
        },
      })
    }
    for (const p of puffs) {
      const text = 'text' in p
      c.font = `600 34px ${FONT}`
      const wide = !text && p.icon === 'stars',
        w = text ? Math.ceil(c.measureText(p.text).width) + 44 : wide ? 140 : S
      all.push({
        w,
        draw: c => {
          c.fillStyle = '#fffdf8'
          c.strokeStyle = 'rgba(43,38,34,.28)'
          c.lineWidth = 2
          c.beginPath()
          c.roundRect(3, 3, w - 6, S - 6, (S - 6) / 2)
          c.fill()
          c.stroke()
          if (text) {
            c.fillStyle = INK
            c.font = `600 34px ${FONT}`
            c.textBaseline = 'middle'
            c.fillText(p.text, 22, S / 2 + 2)
          } else {
            c.save()
            c.translate(w / 2, S / 2)
            c.scale(S * 0.33, S * 0.33)
            ;(ICONS[p.icon] ?? ICONS.star)(c)
            c.restore()
          }
        },
      })
    }
    this.cut = new Float32Array(all.length * 4)
    {
      let x = 0,
        rows = 1
      for (const q of all) {
        if (x + q.w > W) {
          x = 0
          rows++
        }
        x += q.w + 4
      }
      cv.height = rows * (S + 4)
    }
    const TALL = cv.height
    let x = 0,
      y = 0
    all.forEach((q, i) => {
      if (x + q.w > W) {
        x = 0
        y += S + 4
      }
      c.save()
      c.translate(x, y)
      q.draw(c)
      c.restore()
      this.cut.set([x / W, 1 - (y + S) / TALL, q.w / W, S / TALL], i * 4)
      x += q.w + 4
    })
    const tex = new T.CanvasTexture(cv)
    tex.colorSpace = T.SRGBColorSpace
    tex.anisotropy = 4
    const g = new T.InstancedBufferGeometry()
    g.setAttribute('position', new T.Float32BufferAttribute([-0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0], 3))
    g.setIndex([0, 1, 2, 0, 2, 3])
    const at = (n: number): T.InstancedBufferAttribute => {
      const a = new T.InstancedBufferAttribute(new Float32Array(max * n), n)
      a.setUsage(T.DynamicDrawUsage)
      return a
    }
    this.place = at(4)
    this.look = at(2)
    this.rect = at(4)
    g.setAttribute('place', this.place)
    g.setAttribute('look', this.look)
    g.setAttribute('rect', this.rect)
    this.mesh = new T.Mesh(
      g,
      new T.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        uniforms: { map: { value: tex }, least: { value: 0 }, most: { value: 1e9 } },
        vertexShader: `attribute vec4 place,rect; attribute vec2 look; varying vec2 u; varying vec2 k; varying float x; uniform float least,most;
void main(){ vec4 c=viewMatrix*vec4(place.xyz,1.); float s=place.w; float m=least*(projectionMatrix[3][3]>.5?1.:-c.z); s*=clamp(m/max(place.w,.001),1.,2.4); float a=rect.z/rect.w*${(W / TALL).toFixed(5)}; /* close by it neither grows for ever nor stands before the road */ float near=1.; if(projectionMatrix[3][3]<.5){ s=min(s,most*-c.z); near=smoothstep(7.,16.,-c.z); } c.xy+=vec2(position.x*s*a,position.y*s); x=position.x+.5; u=rect.xy+vec2(x,position.y)*rect.zw; k=vec2(look.x*near,look.y); gl_Position=projectionMatrix*c; }`,
        fragmentShader: `uniform sampler2D map; varying vec2 u,k; varying float x; void main(){ vec4 c=texture2D(map,u); c.a*=k.x*smoothstep(x-.02,x+.02,k.y*1.04); if(c.a<.01)discard; gl_FragColor=vec4(c.rgb,c.a);
#include <colorspace_fragment>
}`,
      }),
    )
    this.mesh.frustumCulled = false
    this.mesh.renderOrder = 5
  }
  clear(): void {
    this.n = 0
  }
  /** size: height in metres; shown: 0 to 1, how much of it is written already, from left to right */
  add(i: number, x: number, y: number, z: number, size: number, alpha: number, shown = 1): void {
    if (this.n >= this.max) return
    const k = this.n++
    this.place.setXYZW(k, x, y, z, size)
    this.look.setXY(k, alpha, shown)
    const r = this.cut,
      q = i * 4
    this.rect.setXYZW(k, r[q], r[q + 1], r[q + 2], r[q + 3])
  }
  /** least: smallest height of a label in metres (flat camera) or metres per metre of distance; most: greatest height of a label in metres per metre of distance */
  done(least: number, most = 1e9): void {
    this.mesh.geometry.instanceCount = this.n
    if (this.n) {
      sent(this.place, this.n * 4)
      sent(this.look, this.n * 2)
      sent(this.rect, this.n * 4)
    }
    this.mesh.material.uniforms.least.value = least
    this.mesh.material.uniforms.most.value = most
    this.mesh.visible = this.n > 0
  }
}
