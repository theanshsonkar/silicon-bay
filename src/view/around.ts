import * as T from 'three'
import type { CityLayer as Layer } from '../layer/layer.ts'
/** What the cab's paint mirrors: the real street round it, one side of a small cube in every picture. */
const SIDE = 128,
  DIR: [number, number, number, number, number, number][] = [
    [1, 0, 0, 0, -1, 0],
    [-1, 0, 0, 0, -1, 0],
    [0, 1, 0, 0, 0, 1],
    [0, -1, 0, 0, 0, -1],
    [0, 0, 1, 0, -1, 0],
    [0, 0, -1, 0, -1, 0],
  ]
export const AROUND = {
  aCube: { value: null as T.CubeTexture | null },
  aAt: { value: DIR.map(() => new T.Vector3()) },
  aOn: { value: 0 },
}
export class Around {
  readonly U = AROUND
  /** one side in every so many pictures: on a weak computer the mirror is the first that is renewed less often */ every = 3
  private beat = 0
  triangles = 0
  calls = 0
  ms = 0
  readonly bytes = (SIDE * SIDE * 6 * 4 * 4) / 3 + SIDE * SIDE * 4
  private cam = new T.PerspectiveCamera(90, 1, 0.4, 80)
  private next = 0
  private full = 0
  private tex: WebGLTexture | null = null
  private fb: WebGLFramebuffer | null = null
  private rb: WebGLRenderbuffer | null = null
  private r: T.WebGLRenderer
  private layer: Layer
  constructor(r: T.WebGLRenderer, layer: Layer) {
    this.r = r
    this.layer = layer
  }
  /** While the page loads: the picture, its buffers and the room for its lists. */ ready(
    x: number,
    y: number,
    z: number,
  ): void {
    if (!this.tex) this.make()
    this.step(x, y, z, 0)
    this.rest()
    const g = this.r.getContext() as WebGL2RenderingContext
    g.bindFramebuffer(g.FRAMEBUFFER, this.fb)
    this.layer.touch(true)
    g.bindFramebuffer(g.FRAMEBUFFER, null)
    this.r.resetState()
    this.r.setRenderTarget(null)
  }
  private make(): void {
    const g = this.r.getContext() as WebGL2RenderingContext
    this.tex = g.createTexture()
    g.bindTexture(g.TEXTURE_CUBE_MAP, this.tex)
    g.texStorage2D(g.TEXTURE_CUBE_MAP, 8, g.RGBA8, SIDE, SIDE)
    for (const [k, v] of [
      [g.TEXTURE_MIN_FILTER, g.LINEAR_MIPMAP_LINEAR],
      [g.TEXTURE_MAG_FILTER, g.LINEAR],
      [g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE],
      [g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE],
    ] as const)
      g.texParameteri(g.TEXTURE_CUBE_MAP, k, v)
    this.rb = g.createRenderbuffer()
    g.bindRenderbuffer(g.RENDERBUFFER, this.rb)
    g.renderbufferStorage(g.RENDERBUFFER, g.DEPTH_COMPONENT24, SIDE, SIDE)
    this.fb = g.createFramebuffer()
    const t = new T.CubeTexture()
    ;(this.r.properties.get(t) as any).__webglTexture = this.tex
    ;(this.r.properties.get(t) as any).__webglInit = true
    this.U.aCube.value = t
    this.r.resetState()
  }
  /** The cab is not in the picture, or seen from above. */ rest(): void {
    this.full = 0
    this.U.aOn.value = this.layer.panes = 0
  }
  /** One side, seen from the middle of the cab. At the beginning and after a jump the baked mirrors stay until all six sides are there, then the street comes softly. */
  step(x: number, y: number, z: number, dt: number): void {
    const t0 = performance.now(),
      g = this.r.getContext() as WebGL2RenderingContext
    if (!this.tex) this.make()
    const old = this.U.aAt.value[(this.next + 5) % 6],
      far = this.full > 0 && Math.hypot(old.x - x, old.y - y) > 12
    if (far) this.rest()
    if (this.full >= 6) this.U.aOn.value = this.layer.panes = Math.min(1, this.layer.panes + dt * 1.6)
    this.triangles = this.calls = 0
    this.ms = 0
    if (this.full >= 6 && ++this.beat < this.every) return
    this.beat = 0
    const S = this.layer.stat
    {
      const i = this.next,
        d = DIR[i],
        c = this.cam
      this.next = (i + 1) % 6
      this.full = Math.min(6, this.full + 1)
      c.position.set(x, y, z)
      c.up.set(d[3], d[4], d[5])
      c.lookAt(x + d[0], y + d[1], z + d[2])
      c.updateMatrixWorld()
      this.U.aAt.value[i].set(x, y, z)
      g.bindFramebuffer(g.FRAMEBUFFER, this.fb)
      g.framebufferTexture2D(g.FRAMEBUFFER, g.COLOR_ATTACHMENT0, g.TEXTURE_CUBE_MAP_POSITIVE_X + i, this.tex, 0)
      g.framebufferRenderbuffer(g.FRAMEBUFFER, g.DEPTH_ATTACHMENT, g.RENDERBUFFER, this.rb)
      g.viewport(0, 0, SIDE, SIDE)
      g.disable(g.SCISSOR_TEST)
      g.depthMask(true)
      g.colorMask(true, true, true, true)
      g.clearColor(0, 0, 0, 0)
      g.clear(g.COLOR_BUFFER_BIT | g.DEPTH_BUFFER_BIT)
      this.layer.mirror(c, SIDE)
      this.triangles += S.triangles
      this.calls += S.calls
    }
    g.activeTexture(g.TEXTURE0)
    g.bindTexture(g.TEXTURE_CUBE_MAP, this.tex)
    g.generateMipmap(g.TEXTURE_CUBE_MAP)
    g.bindFramebuffer(g.FRAMEBUFFER, null)
    this.r.resetState()
    this.r.setRenderTarget(null)
    this.layer.cube = this.tex
    this.layer.midAt[0] = x
    this.layer.midAt[1] = y
    this.layer.midAt[2] = z
    this.ms = performance.now() - t0
  }
}
