import * as T from 'three'
import type { World } from '../sim/world.ts'
import { TOUR } from '../sim/cab.ts'
import { LAMPS } from './model.ts'
const soft = (now: number, want: number, k: number): number => now + (want - now) * k
/** Rear lights of the visitor's cab: brighter when it brakes, turning lights before a bend, and a soft red shine on the road behind it. */
export class Lights {
  readonly shine: T.Mesh
  /** turning light: 0 = not in use, 1 = lit just now, 2 = dark just now */ lit = 0
  private brake = 0
  private side = 0
  private hold = 0
  private t = 0
  private v = 0
  private a = 0
  private h = 0
  private at = new Float64Array(4)
  private p: { value: number }
  private w: World
  constructor(w: World) {
    this.w = w
    const g = new T.PlaneGeometry(4.6, 3.4).translate(-4.1, 0, 0.03),
      m = new T.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: T.AdditiveBlending,
        polygonOffset: true,
        polygonOffsetFactor: -6,
        polygonOffsetUnits: -6,
        uniforms: { p: { value: 0 } },
        vertexShader:
          'varying vec2 k; void main(){ k=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
        fragmentShader:
          'varying vec2 k; uniform float p; void main(){ float d=1.-k.x, s=1.-abs(k.y*2.-1.); gl_FragColor=vec4(vec3(1.,.09,.03)*p*smoothstep(0.,.5,s)*smoothstep(0.,.1,d)*(1.-d)*(1.-d),0.); }',
      })
    this.p = m.uniforms.p
    this.shine = new T.Mesh(g, m)
    this.shine.name = 'red shine'
    this.shine.visible = false
    this.shine.renderOrder = 3
  }
  update(dt: number, h: number, seen: boolean): void {
    if (dt <= 0) return
    const C = this.w.cab,
      v = C.speed,
      k = Math.min(1, dt * 9)
    this.t += dt
    this.a = soft(this.a, (v - this.v) / dt, Math.min(1, dt * 6))
    this.v = v
    const rate = Math.atan2(Math.sin(h - this.h), Math.cos(h - this.h)) / dt
    this.h = h
    this.brake = soft(this.brake, this.a < -0.7 || Math.abs(v) < 0.25 ? 1 : 0, k)
    // which way in the next seconds? On its own the cab knows its way, else the wheel says it
    let turn = 0
    if (C.mode === TOUR && !C.parked) {
      const T = this.w.traffic,
        d = Math.max(9, v * 1.6)
      T.onWay(0, d, this.at)
      const x = this.at[0],
        y = this.at[1]
      T.onWay(0, d + 5, this.at)
      const to = Math.atan2(this.at[1] - y, this.at[0] - x),
        q = Math.atan2(Math.sin(to - h), Math.cos(to - h))
      if (Math.abs(q) > 0.55 && Math.abs(q) < 2.6) turn = Math.sign(q)
    } else if (Math.abs(rate) > 0.35 && Math.abs(v) > 1) turn = Math.sign(rate)
    if (turn) {
      if (!this.side) this.t = 0
      this.side = turn
      this.hold = 1.1
    } else if ((this.hold -= dt) < 0) this.side = 0
    const on = this.side && this.t % 0.72 < 0.4
    this.lit = this.side ? (on ? 1 : 2) : 0
    const tail = 0.34 + 1.3 * this.brake
    LAMPS.value.set(this.brake * 1.6, tail, this.side > 0 ? (on ? 2 : 0) : tail, this.side < 0 ? (on ? 2 : 0) : tail)
    this.p.value = 0.05 + 0.27 * this.brake
    this.shine.visible = seen
  }
}
