import * as T from 'three'
import { SUN } from './look.ts'
import type { Model } from './model.ts'
/** Shadow on the ground for a finished model that is not in the baked city yet: seen from above once, laid down along the sun (red) and straight below what stands (green), then one square of ground that only darkens. */
export class Fallen {
  private quad: T.Mesh
  private side: number
  private done = false
  private model: Model
  private at: T.Vector2
  private U = { map: { value: null as T.Texture | null }, on: { value: 1 }, texel: { value: 1 / 512 } }
  constructor(scene: T.Object3D, model: Model, x: number, y: number, r: number, high: number) {
    this.model = model
    const go = high / SUN.to[2]
    this.side = 2 * r + go * 0.9 + 6
    this.at = new T.Vector2(x - SUN.to[0] * go * 0.45, y - SUN.to[1] * go * 0.45)
    this.quad = new T.Mesh(
      new T.PlaneGeometry(1, 1),
      new T.ShaderMaterial({
        uniforms: this.U,
        transparent: true,
        depthWrite: false,
        blending: T.CustomBlending,
        blendSrc: T.ZeroFactor,
        blendDst: T.SrcColorFactor,
        blendSrcAlpha: T.ZeroFactor,
        blendDstAlpha: T.OneFactor,
        vertexShader:
          'varying vec2 u; void main(){ u=uv; vec4 v=modelViewMatrix*vec4(position,1.); v.z+=.28; gl_Position=projectionMatrix*v; }',
        fragmentShader:
          'varying vec2 u; uniform sampler2D map; uniform float on, texel; void main(){ float s=0., n=0.; for(int i=-2;i<=2;i++)for(int j=-2;j<=2;j++){ vec2 o=vec2(float(i),float(j))*texel; s+=texture2D(map,u+o*.8).r; n+=texture2D(map,u+o*3.).g; } s/=25.; n/=25.; gl_FragColor=vec4(mix(vec3(1.),mix(vec3(1.),vec3(.66,.70,.74),s)*(1.-.22*n),on),1.); }',
      }),
    )
    this.quad.position.set(this.at.x, this.at.y, 0.2)
    this.quad.scale.set(this.side, this.side, 1)
    this.quad.renderOrder = 5
    this.quad.visible = false
    scene.add(this.quad)
  }
  /** on: how far the building has grown, 0 to 1. Before the picture is drawn. */
  update(gl: T.WebGLRenderer, on: number): void {
    this.quad.visible = this.done && on > 0
    this.U.on.value = on
    if (this.done || on < 1 || !this.model.level) return
    const n = 512,
      t = new T.WebGLRenderTarget(n, n, { format: T.RGFormat, depthBuffer: false, generateMipmaps: false }),
      c = new T.OrthographicCamera(-this.side / 2, this.side / 2, this.side / 2, -this.side / 2, 0.1, 400),
      lean = new T.Vector3(),
      tone = new T.Vector3(),
      m = new T.ShaderMaterial({
        side: T.DoubleSide,
        depthTest: false,
        depthWrite: false,
        transparent: true,
        blending: T.CustomBlending,
        blendEquation: T.MaxEquation,
        blendSrc: T.OneFactor,
        blendDst: T.OneFactor,
        uniforms: { lean: { value: lean }, tone: { value: tone } },
        vertexShader:
          'varying float z; uniform vec3 lean; void main(){ vec4 p=modelMatrix*vec4(position,1.); z=p.z; p.xy-=lean.xy*p.z; p.z=0.; gl_Position=projectionMatrix*viewMatrix*p; }',
        fragmentShader:
          'varying float z; uniform vec3 lean, tone; void main(){ if(z<.3||z>lean.z) discard; gl_FragColor=vec4(tone,1.); }',
      })
    c.position.set(this.at.x, this.at.y, 200)
    c.updateMatrixWorld()
    const was = gl.getRenderTarget(),
      clear = gl.autoClear,
      colour = gl.getClearColor(new T.Color()),
      alpha = gl.getClearAlpha(),
      old: [T.Mesh, T.Material | T.Material[], boolean][] = []
    this.model.root.updateMatrixWorld(true)
    this.model.root.traverse(o => {
      const q = o as T.Mesh
      if (q.isMesh) {
        old.push([q, q.material, q.frustumCulled])
        q.material = m
        q.frustumCulled = false
      }
    })
    gl.setRenderTarget(t)
    gl.setClearColor(0, 0)
    gl.autoClear = false
    gl.clear()
    lean.set(SUN.to[0] / SUN.to[2], SUN.to[1] / SUN.to[2], 1e3)
    tone.set(1, 0, 0)
    gl.render(this.model.root, c)
    lean.set(0, 0, 3)
    tone.set(0, 1, 0)
    m.uniformsNeedUpdate = true
    gl.render(this.model.root, c)
    for (const [q, w, f] of old) {
      q.material = w
      q.frustumCulled = f
    }
    gl.setRenderTarget(was)
    gl.autoClear = clear
    gl.setClearColor(colour, alpha)
    m.dispose()
    this.U.map.value = t.texture
    this.done = true
  }
}
