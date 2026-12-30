import * as T from 'three'
/** The look of a photographed model: towards the upper and the lower edge the picture gets softly out of focus. The two edges are made small and blurred in two passes; then the canvas is written once, from the picture and the blurred edges together. The middle is never touched. A picture with fewer dots is brought to its full size in the same step. */
const RECT =
  'varying vec2 u; uniform vec2 rows; void main(){ u=vec2(position.x*.5+.5,mix(rows.x,rows.y,position.y*.5+.5)); gl_Position=vec4(position.x,u.y*2.-1.,0.,1.); }'
export class Tilt {
  /** the visitor's or the computer's choice */ on = true
  /** the edges of this picture are soft */ soft = false
  private much = 0
  private low = 0
  private high = 1
  private cam = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1)
  private quad: T.Mesh
  private scene = new T.Scene()
  private a: T.WebGLRenderTarget | null = null
  private b: T.WebGLRenderTarget | null = null
  private c: T.WebGLRenderTarget | null = null
  private less: T.ShaderMaterial
  private blur: T.ShaderMaterial
  private last: T.ShaderMaterial
  private bare: T.ShaderMaterial
  constructor() {
    const make = (fragmentShader: string, u: Record<string, T.IUniform> = {}): T.ShaderMaterial =>
      new T.ShaderMaterial({
        depthTest: false,
        depthWrite: false,
        toneMapped: false,
        vertexShader: RECT,
        fragmentShader,
        uniforms: {
          map: { value: null },
          rows: { value: new T.Vector2(0, 1) },
          step: { value: new T.Vector2() },
          share: { value: new T.Vector2(1, 1) },
          ...u,
        },
      })
    const from =
      'varying vec2 u; uniform sampler2D map; uniform vec2 share,step; vec3 at(vec2 p){ return texture2D(map,min(p,share-step*.5)).rgb; }\n'
    this.less = make(
      `${from}void main(){ vec2 p=u*share; gl_FragColor=vec4(.25*(at(p+step)+at(p-step)+at(p+vec2(step.x,-step.y))+at(p+vec2(-step.x,step.y))),1.); }`,
    )
    this.blur = make(
      'varying vec2 u; uniform sampler2D map; uniform vec2 step; void main(){ gl_FragColor=.2270*texture2D(map,u)+.3162*(texture2D(map,u+step*1.3846)+texture2D(map,u-step*1.3846))+.0703*(texture2D(map,u+step*3.2308)+texture2D(map,u-step*3.2308)); }',
    )
    this.last = make(
      `${from}uniform sampler2D near,wide; uniform float much; uniform vec2 band; void main(){ vec3 c=at(u*share); float d=u.y>.5?(u.y-band.y)/(1.-band.y):(band.x-u.y)/band.x, k=clamp(d,0.,1.)*much; if(k>0.) c=mix(c,mix(texture2D(near,u).rgb,texture2D(wide,u).rgb,smoothstep(.25,1.,k)),smoothstep(0.,.28,k)); gl_FragColor=vec4(c,1.); }`,
      { near: { value: null }, wide: { value: null }, much: { value: 0 }, band: { value: new T.Vector2(0.3, 0.7) } },
    )
    this.bare = make(`${from}void main(){ gl_FragColor=vec4(at(u*share),1.); }`)
    this.quad = new T.Mesh(new T.PlaneGeometry(2, 2), this.less)
    this.quad.frustumCulled = false
    this.scene.add(this.quad)
    this.scene.matrixWorldAutoUpdate = false
  }
  /** bytes on the graphics card */ get bytes(): number {
    return (this.a?.width ?? 0) * (this.a?.height ?? 0) * 12
  }
  /** Before the picture is drawn. want: 0 to 1; low, high: rows of the picture between which everything stays sharp */
  ready(want: number, low: number, high: number, dt: number): void {
    const w = this.on ? want : 0
    this.much += (w - this.much) * (dt > 0 ? Math.min(1, dt * 3) : 1)
    this.low = low
    this.high = high
    this.soft = this.much >= 0.02 && !(low <= 0.012 && high >= 0.988)
    if (this.a && w === 0 && this.much < 0.002) this.free()
  }
  /** From the finished picture (its share of the texture: x, y) to the canvas. */
  finish(
    gl: T.WebGLRenderer,
    from: T.Texture,
    x: number,
    y: number,
    w = gl.domElement.width,
    t = gl.domElement.height,
  ): void {
    // w, t: size of that texture
    const W = gl.domElement.width,
      H = gl.domElement.height,
      auto = gl.autoClear,
      r = gl.getPixelRatio()
    gl.autoClear = false
    gl.setViewport(
      0,
      0,
      W / r,
      H / r,
    ) /* exactly the canvas: three rounds up where the canvas rounds down, and the picture would lie a fraction of a point aside */
    const pass = (
      m: T.ShaderMaterial,
      map: T.Texture,
      sx: number,
      sy: number,
      to: T.WebGLRenderTarget | null,
      r0 = 0,
      r1 = 1,
    ): void => {
      const U = m.uniforms
      U.map.value = map
      U.step.value.set(sx, sy)
      U.share.value.set(x, y)
      U.rows.value.set(r0, r1)
      this.quad.material = m
      if (gl.getRenderTarget() !== to) gl.setRenderTarget(to)
      gl.render(this.scene, this.cam)
    }
    if (!this.soft) pass(this.bare, from, 1 / w, 1 / t, null)
    else {
      if (!this.a || this.a.width !== W >> 2 || this.a.height !== H >> 2) {
        this.free()
        const o = { depthBuffer: false, generateMipmaps: false },
          one = (): T.WebGLRenderTarget => new T.WebGLRenderTarget(Math.max(1, W >> 2), Math.max(1, H >> 2), o)
        this.a = one()
        this.b = one()
        this.c = one()
      }
      const A = this.a,
        B = this.b!,
        C = this.c!,
        h = A.height / 170,
        { low, high } = this,
        d = low > 0.012,
        u = high < 0.988,
        each = (m: T.ShaderMaterial, map: T.Texture, sx: number, sy: number, to: T.WebGLRenderTarget): void => {
          if (d) pass(m, map, sx, sy, to, 0, Math.min(0.5, low + 0.07))
          if (u) pass(m, map, sx, sy, to, Math.max(0.5, high - 0.07), 1)
        } // only the two edges
      each(this.less, from, 1 / w, 1 / t, A)
      each(this.blur, A.texture, (0.55 * h) / A.width, 0, B)
      each(this.blur, B.texture, 0, (0.55 * h) / A.height, A)
      each(this.blur, A.texture, (1.15 * h) / A.width, 0, B)
      each(this.blur, B.texture, 0, (1.15 * h) / A.height, C)
      const U = this.last.uniforms
      U.near.value = A.texture
      U.wide.value = C.texture
      U.much.value = this.much
      U.band.value.set(d ? low : 1e-6, u ? high : 1 - 1e-6)
      pass(this.last, from, 1 / w, 1 / t, null)
    }
    gl.setRenderTarget(null)
    gl.autoClear = auto
  }
  /** Makes the programs before they are needed, each for the kind of target it writes to. */
  async warm(gl: T.WebGLRenderer): Promise<void> {
    const small = new T.WebGLRenderTarget(4, 4, { depthBuffer: false }),
      was = gl.getRenderTarget()
    for (const m of [this.less, this.blur, this.last, this.bare]) {
      this.quad.material = m
      gl.setRenderTarget(m === this.less || m === this.blur ? small : null)
      const p = gl.compileAsync(this.scene, this.cam)
      gl.setRenderTarget(was)
      await p
      /* and drawn once, small: the first use costs time too */ const r = gl.getPixelRatio()
      gl.setRenderTarget(m === this.less || m === this.blur ? small : null)
      if (m === this.last || m === this.bare) gl.setViewport(0, 0, 1 / r, 1 / r)
      gl.render(this.scene, this.cam)
      gl.setRenderTarget(null)
      gl.setViewport(0, 0, gl.domElement.width / r, gl.domElement.height / r)
      gl.setRenderTarget(was)
    }
    small.dispose()
  }
  private free(): void {
    this.a?.dispose()
    this.b?.dispose()
    this.c?.dispose()
    this.a = this.b = this.c = null
  }
}
