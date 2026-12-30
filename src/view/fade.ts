import * as T from 'three'
/** The soft change from one picture to a quite different one. The old picture stays on the graphics card, at half the dots on a sharp screen, and lies over the new ones, less and less. (A second canvas of the page did this before: handing the whole picture over to it held everything up for a moment, at the beginning of every change.) */
export class Fade {
  private old: T.WebGLRenderTarget | null = null
  private quad: T.Mesh
  private scene = new T.Scene()
  private cam = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1)
  private look: T.ShaderMaterial
  private over = 0
  constructor() {
    this.look = new T.ShaderMaterial({
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
      transparent: true,
      blending: T.CustomBlending,
      blendSrc: T.SrcAlphaFactor,
      blendDst: T.OneMinusSrcAlphaFactor,
      blendSrcAlpha: T.ZeroFactor,
      blendDstAlpha: T.OneFactor,
      uniforms: { map: { value: null }, much: { value: 0 } },
      vertexShader: 'varying vec2 u; void main(){ u=uv; gl_Position=vec4(position.xy,0.,1.); }',
      fragmentShader:
        'varying vec2 u; uniform sampler2D map; uniform float much; void main(){ gl_FragColor=vec4(texture2D(map,u).rgb,much); }',
    })
    this.quad = new T.Mesh(new T.PlaneGeometry(2, 2), this.look)
    this.quad.frustumCulled = false
    this.scene.add(this.quad)
    this.scene.matrixWorldAutoUpdate = false
  }
  /** bytes on the graphics card */ get bytes(): number {
    return (this.old?.width ?? 0) * (this.old?.height ?? 0) * 4
  }
  /** The picture is on the canvas. snap: keep it, a change begins; ghost: how much of the kept one lies over it, 1 to 0. */
  step(gl: T.WebGLRenderer, snap: boolean, ghost: number): void {
    if (snap) {
      if (this.over)
        this.lay(gl, this.over) /* a change that begins during another one goes on from the mixed picture */
      this.keep(gl)
    } else if (ghost > 0 && this.old) this.lay(gl, ghost)
    this.over = ghost
  }
  private room(gl: T.WebGLRenderer): T.WebGLRenderTarget {
    const c = gl.domElement,
      less = Math.max(1, gl.getPixelRatio()),
      w = Math.max(1, Math.round(c.width / less)),
      h = Math.max(1, Math.round(c.height / less))
    if (this.old && this.old.width === w && this.old.height === h) return this.old
    this.old?.dispose()
    this.old = new T.WebGLRenderTarget(w, h, {
      depthBuffer: false,
      generateMipmaps: false,
      minFilter: T.LinearFilter,
      magFilter: T.LinearFilter,
    })
    gl.initRenderTarget(this.old)
    return this.old
  }
  private keep(gl: T.WebGLRenderer): void {
    const g = gl.getContext() as WebGL2RenderingContext,
      o = this.room(gl),
      c = gl.domElement,
      f = (gl.properties.get(o) as { __webglFramebuffer: WebGLFramebuffer }).__webglFramebuffer
    gl.setRenderTarget(null)
    g.bindFramebuffer(g.READ_FRAMEBUFFER, null)
    g.bindFramebuffer(g.DRAW_FRAMEBUFFER, f)
    g.disable(g.SCISSOR_TEST)
    g.blitFramebuffer(0, 0, c.width, c.height, 0, 0, o.width, o.height, g.COLOR_BUFFER_BIT, g.LINEAR)
    gl.resetState()
    gl.setRenderTarget(null)
  }
  private lay(gl: T.WebGLRenderer, much: number): void {
    const c = gl.domElement,
      r = gl.getPixelRatio(),
      auto = gl.autoClear
    gl.autoClear = false
    gl.setRenderTarget(null)
    gl.setViewport(0, 0, c.width / r, c.height / r)
    this.look.uniforms.map.value = this.old!.texture
    this.look.uniforms.much.value = Math.min(1, much)
    gl.render(this.scene, this.cam)
    gl.autoClear = auto
  }
  /** Everything made and used once before it is needed: nothing of it shows. */
  async warm(gl: T.WebGLRenderer): Promise<void> {
    this.look.uniforms.map.value = this.room(gl).texture
    await gl.compileAsync(this.scene, this.cam)
    this.keep(gl)
    this.lay(gl, 0)
  }
  /** The card has forgotten everything, or the window has another size. */
  free(): void {
    this.old?.dispose()
    this.old = null
    this.over = 0
  }
}
