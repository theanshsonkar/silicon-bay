import * as T from 'three'
import type { Tilt } from './tilt.ts'
/** The picture's buffers. The canvas itself is plain; everything is drawn into one buffer with several values a point. From there it goes to the canvas in one step, or, when the edges are to be soft or the picture has fewer dots for a moment, through one plain copy: the canvas is written once and never read back, which is dear on chips that work in tiles (Apple, phones). */
export class Frame {
  private gl: T.WebGLRenderer
  private g: WebGL2RenderingContext
  private target: T.WebGLRenderTarget | null = null
  private fb: WebGLFramebuffer | null = null
  private c: WebGLRenderbuffer | null = null
  private d: WebGLRenderbuffer | null = null
  private w = 0
  private h = 0
  private on = false
  /** the finished picture as something that can be read */ private plain: T.WebGLRenderTarget | null = null
  private idle = 0
  /** smoothing: values per point */ samples: number
  /** share of the dots of the canvas that are really drawn, each way; may change with every picture, nothing is made anew */ share = 1
  /** the largest share that is wanted for now: the buffers are no bigger than that */ private room = 1
  constructor(gl: T.WebGLRenderer, samples: number) {
    this.gl = gl
    this.g = gl.getContext() as WebGL2RenderingContext
    this.most = this.g.getParameter(this.g.MAX_SAMPLES) as number
    this.samples = Math.min(samples, this.most)
    const reset = gl.resetState.bind(gl)
    gl.resetState = () => {
      reset()
      if (this.on) gl.setRenderTarget(this.target)
    } // whoever clears three's memory in the middle of a picture finds its buffer bound again
  }
  private most: number
  /** nothing has been drawn yet */ get new(): boolean {
    return !this.target
  }
  /** The old buffer goes before the new one comes. That takes a moment: never while something moves. */
  fix(samples: number, room = this.room): boolean {
    const s = Math.min(samples, this.most)
    if (s === this.samples && room === this.room) return false
    this.free()
    this.samples = s
    this.room = room
    return true
  }
  /** is it as wanted? */ fits(samples: number, room = 1): boolean {
    return Math.min(samples, this.most) === this.samples && room === this.room
  }
  /** bytes on the card for the canvas (two pictures) and the buffers */
  bytes(W: number, H: number): number {
    return W * H * (8 + (8 * this.samples + (this.plain ? 4 : 0)) * this.room ** 2)
  }
  private make(W: number, H: number): void {
    const g = this.g
    this.free()
    this.w = W
    this.h = H
    const fb = (this.fb = g.createFramebuffer()),
      c = (this.c = g.createRenderbuffer()),
      d = (this.d = g.createRenderbuffer())
    g.bindRenderbuffer(g.RENDERBUFFER, c)
    g.renderbufferStorageMultisample(g.RENDERBUFFER, this.samples, g.RGBA8, W, H)
    g.bindRenderbuffer(g.RENDERBUFFER, d)
    g.renderbufferStorageMultisample(g.RENDERBUFFER, this.samples, g.DEPTH_COMPONENT24, W, H)
    g.bindRenderbuffer(g.RENDERBUFFER, null)
    g.bindFramebuffer(g.FRAMEBUFFER, fb)
    g.framebufferRenderbuffer(g.FRAMEBUFFER, g.COLOR_ATTACHMENT0, g.RENDERBUFFER, c)
    g.framebufferRenderbuffer(g.FRAMEBUFFER, g.DEPTH_ATTACHMENT, g.RENDERBUFFER, d)
    g.bindFramebuffer(g.FRAMEBUFFER, null)
    const t = (this.target = new T.WebGLRenderTarget(W, H))
    ;(t as unknown as { isXRRenderTarget: boolean }).isXRRenderTarget =
      true /* colours are finished as for the canvas */
    t.texture.colorSpace = this.gl.outputColorSpace
    ;(
      this.gl as unknown as { setRenderTargetFramebuffer(t: T.WebGLRenderTarget, f: WebGLFramebuffer): void }
    ).setRenderTargetFramebuffer(t, fb!)
    this.gl.resetState()
  }
  /** dots really drawn at this share */ size(share: number): [number, number] {
    const W = this.gl.domElement.width,
      H = this.gl.domElement.height,
      s = Math.min(this.room, share)
    return s < 1 ? [Math.max(1, Math.round(W * s)), Math.max(1, Math.round(H * s))] : [W, H]
  }
  /** Draws the picture (`part` gets how many rows it has on the canvas: what is chosen by size does not change with the share of dots), then finishes it. tilt: made ready for this picture; it says whether the edges are soft. */
  draw(part: (rows: number) => void, tilt: Tilt): void {
    const gl = this.gl,
      g = this.g,
      W = gl.domElement.width,
      H = gl.domElement.height,
      BW = Math.ceil(W * this.room),
      BH = Math.ceil(H * this.room)
    if (this.w !== BW || this.h !== BH || !this.target) this.make(BW, BH)
    const s = Math.min(this.room, this.share),
      w = s < 1 ? Math.max(1, Math.round(W * s)) : W,
      h = s < 1 ? Math.max(1, Math.round(H * s)) : H,
      over = tilt.soft || w < W || h < H,
      t = this.target!
    t.viewport.set(0, 0, w, h)
    this.on = true
    gl.setRenderTarget(t)
    gl.clear()
    part(H)
    this.on = false
    if (over) {
      this.idle = 0
      if (!this.plain) {
        this.plain = new T.WebGLRenderTarget(BW, BH, {
          depthBuffer: false,
          generateMipmaps: false,
          minFilter: T.LinearFilter,
          magFilter: T.LinearFilter,
        })
        gl.initRenderTarget(this.plain)
      }
    } else if (this.plain && ++this.idle > 120) {
      this.plain.dispose()
      this.plain = null
    }
    const to = over
      ? (gl.properties.get(this.plain!) as { __webglFramebuffer: WebGLFramebuffer }).__webglFramebuffer
      : null
    gl.setRenderTarget(null)
    g.bindFramebuffer(g.READ_FRAMEBUFFER, this.fb)
    g.bindFramebuffer(g.DRAW_FRAMEBUFFER, to)
    g.disable(g.SCISSOR_TEST)
    g.blitFramebuffer(0, 0, w, h, 0, 0, w, h, g.COLOR_BUFFER_BIT, g.NEAREST)
    g.invalidateFramebuffer(g.READ_FRAMEBUFFER, [g.COLOR_ATTACHMENT0, g.DEPTH_ATTACHMENT])
    gl.resetState()
    gl.setRenderTarget(null)
    if (over) tilt.finish(gl, this.plain!.texture, w / BW, h / BH, BW, BH)
  }
  free(): void {
    const g = this.g
    if (this.fb) {
      g.deleteFramebuffer(this.fb)
      g.deleteRenderbuffer(this.c)
      g.deleteRenderbuffer(this.d)
    }
    this.target?.dispose()
    this.plain?.dispose()
    this.target = this.fb = this.c = this.d = this.plain = null
  }
}
