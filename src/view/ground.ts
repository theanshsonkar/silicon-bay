import * as T from 'three'
import { onGround, SHEEN, SKY, SUN, TONE } from './look.ts'
import type { P2 } from '../sim/mapformat.ts'
/** Everything flat in one drawing: lawn, water, plots, pavements, roads, lines. Painted one over the other in the order they were put in, nothing written into the depth, so nothing can flicker; then one invisible sheet a hand below takes the depth, so that cellars stay hidden.
 *  The light on it: sun and sky as in the rendered pictures, and the shadows of all houses and trees from one picture that is made once at the start (no cost per thing and per picture). */
export const WET = 1,
  LAWN = 2
const DARK = 2048,
  BORN = 512
export class Ground {
  /** the whole city is baked: this ground is neither made nor drawn */ readonly none: boolean
  readonly mesh: T.Mesh
  readonly deep: T.Mesh
  private need: Uint8Array | null
  private pos: number[][] = []
  private col: number[] = []
  private n: number[] = []
  private U: Record<string, T.IUniform>
  private box: [number, number, number, number]
  private soft: T.WebGLRenderTarget | null = null
  private born: T.WebGLRenderTarget | null = null
  /** bytes of the shadow picture on the graphics card */ bytes = 0
  constructor(
    box: [number, number, number, number],
    /** white where this ground is still needed; everywhere else the baked city lies */ mask: Uint8Array | null = null,
  ) {
    this.need = mask
    this.none = mask !== null && mask.every(v => v <= 60)
    this.box = box
    const [a, b, c, d] = box
    this.U = T.UniformsUtils.merge([
      T.UniformsLib.fog,
      {
        sun: { value: new T.Vector3(...onGround.sun) },
        sky: { value: new T.Vector3(...onGround.sky) },
        dark: { value: null },
        born: { value: null },
        box: { value: new T.Vector4(a, b, 1 / (c - a), 1 / (d - b)) },
        time: { value: 0 },
        grown: { value: 99 },
        day: { value: 1 },
        have: { value: 0 },
      },
    ])
    this.U.toneTable = TONE.toneTable
    const cut = mask ? 'uniform sampler2D open; ' : '',
      gone = mask
        ? '{ vec2 o=(at-box.xy)*box.zw; if(o.x<0.||o.y<0.||o.x>1.||o.y>1.||texture2D(open,o).r<.5) discard; } '
        : ''
    if (mask) {
      const n = Math.sqrt(mask.length),
        t = new T.DataTexture(mask, n, n, T.RedFormat)
      t.minFilter = t.magFilter = T.LinearFilter
      t.unpackAlignment = 1
      t.needsUpdate = true
      this.U.open = { value: t }
      this.bytes = mask.length
    }
    const m = new T.ShaderMaterial({
      depthWrite: false,
      fog: true,
      uniforms: this.U,
      vertexShader: `attribute vec4 ink; varying vec3 vInk; flat varying float kind; varying vec2 at;
#include <fog_pars_vertex>
void main(){ vInk=pow(ink.rgb,vec3(2.2)); kind=floor(ink.a*255.+.5); at=position.xy; vec4 mvPosition=viewMatrix*vec4(position,1.); gl_Position=projectionMatrix*mvPosition;
#include <fog_vertex>
}`,
      fragmentShader: `${cut}uniform vec3 sun,sky; uniform sampler2D dark,born; uniform vec4 box; uniform float time,grown,day,have; varying vec3 vInk; flat varying float kind; varying vec2 at;
#include <common>
#include <fog_pars_fragment>
${SHEEN}void main(){ ${gone}vec3 c=vInk; vec2 q=(at-box.xy)*box.zw; vec3 s=vec3(0.,0.,0.); if(have>.5&&q.x>0.&&q.y>0.&&q.x<1.&&q.y<1.) s=vec3(texture2D(dark,q).rg,texture2D(born,q).r);
  float there=smoothstep(-.5,.2,grown-s.b*12.), thrown=s.r*there, near=s.g*there; vec3 more=vec3(0.);
  if(kind>.5&&kind<1.5){ // water: long soft ripples and a few sparks, only sines
    vec2 p=at*.42; float w=sin(p.x*1.7+p.y*.6+time*.9+1.3*sin(p.y*.9-time*.35))+sin(p.y*2.1-p.x*.8-time*.7+1.1*sin(p.x*1.1+time*.3)), f=1./(1.+dot(fwidth(p),vec2(2.2))); vec2 e=at*vec2(.55,1.9)+vec2(.8*sin(at.y*.31+time*.2),.5*sin(at.x*.23)); float g=sin(e.x+time*.55)*sin(e.y-time*.8)*sin(e.x*.37-e.y*.21+time*.31); c*=1.+.05*w*f+.07*g*f; more=vec3(1.,.95,.85)*.10*smoothstep(.62,.98,g)*f*(1.-thrown); near*=.4; thrown*=.62; }
  else if(kind>1.5){ vec2 p=at*.05; c*=1.+.05*sin(p.x*2.3+1.7*sin(p.y*1.9))+.05*sin(p.y*3.1+1.3*sin(p.x*2.7)); }
  vec3 eye=normalize(cameraPosition-vec3(at,0.)); if(kind<.5||kind>1.5) more+=sheen(vec3(0.,0.,1.),eye,.88,1.-.6*near);
  gl_FragColor=vec4((c*(sun*(1.-thrown)+sky*(1.-.62*near))+more)*day,1.);
#include <tonemapping_fragment>
#include <colorspace_fragment>
#include <fog_fragment>
}`,
    })
    this.mesh = new T.Mesh(new T.BufferGeometry(), m)
    this.mesh.name = 'ground'
    this.mesh.renderOrder = -10
    this.mesh.frustumCulled = false
    this.mesh.matrixAutoUpdate = false
    this.deep = new T.Mesh(
      new T.PlaneGeometry(3000, 3000).translate((a + c) / 2, (b + d) / 2, -0.12),
      mask
        ? new T.ShaderMaterial({
            colorWrite: false,
            uniforms: { box: this.U.box, open: this.U.open },
            vertexShader:
              'varying vec2 at; void main(){ at=position.xy; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
            fragmentShader: `${cut}uniform vec4 box; varying vec2 at; void main(){ ${gone}gl_FragColor=vec4(0.); }`,
          })
        : new T.MeshBasicMaterial({ colorWrite: false }),
    )
    this.deep.name = 'depth of the ground'
    this.deep.renderOrder = -9
    this.deep.frustumCulled = false
    this.deep.matrixAutoUpdate = false
  }
  /** One more layer on top of what is there. points: x y of every corner, three for a triangle */
  put(points: number[], colour: number, kind = 0): void {
    if (this.none) return
    this.pos.push(points)
    this.col.push(colour, kind)
    this.n.push(points.length / 2)
  }
  shape(p: P2[], colour: number, kind = 0): void {
    if (this.none) return
    const f = T.ShapeUtils.triangulateShape(
        p.map(q => new T.Vector2(q[0], q[1])),
        [],
      ),
      o: number[] = []
    for (const t of f) {
      const [a, b, c] = t.map(i => p[i]),
        up = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) > 0
      o.push(...a, ...(up ? b : c), ...(up ? c : b))
    }
    this.put(o, colour, kind)
  }
  geometry(g: T.BufferGeometry, colour: number, kind = 0): void {
    if (this.none) return
    const a = (g.index ? g.toNonIndexed() : g).attributes.position.array,
      o: number[] = []
    for (let i = 0; i < a.length; i += 9) {
      const up = (a[i + 3] - a[i]) * (a[i + 7] - a[i + 1]) - (a[i + 4] - a[i + 1]) * (a[i + 6] - a[i]) > 0
      o.push(a[i], a[i + 1])
      for (const k of up ? [3, 6] : [6, 3]) o.push(a[i + k], a[i + k + 1])
    }
    this.put(o, colour, kind)
  }
  /** Is this ground needed at some place of the triangle? Looked at every metre and a half in the picture that also cuts it out. */
  private used(ax: number, ay: number, bx: number, by: number, cx: number, cy: number): boolean {
    const M = this.need!,
      w = Math.round(Math.sqrt(M.length)),
      [a, b, c, d] = this.box,
      n = Math.max(
        2,
        Math.ceil(
          Math.max(Math.hypot(bx - ax, by - ay), Math.hypot(cx - bx, cy - by), Math.hypot(ax - cx, ay - cy)) / 1.5,
        ),
      )
    for (let i = 0; i <= n; i++)
      for (let j = 0; j <= n - i; j++) {
        const u = i / n,
          v = j / n,
          x = Math.floor(((ax + (bx - ax) * u + (cx - ax) * v - a) / (c - a)) * w),
          y = Math.floor(((ay + (by - ay) * u + (cy - ay) * v - b) / (d - b)) * w)
        if (x >= 0 && y >= 0 && x < w && y < w && M[y * w + x] > 60) return true
      }
    return false
  }
  /** All layers are in: makes the one mesh. */
  done(): void {
    if (this.none) {
      this.mesh.visible = this.deep.visible = false
      this.bytes = 0
    }
    if (this.need) {
      // nothing of this is drawn, not even unseen, where the baked city lies: a triangle goes when no place of it is needed
      for (let l = 0; l < this.pos.length; l++) {
        const q = this.pos[l],
          o: number[] = []
        for (let i = 0; i < q.length; i += 6)
          if (this.used(q[i], q[i + 1], q[i + 2], q[i + 3], q[i + 4], q[i + 5]))
            for (let k = 0; k < 6; k++) o.push(q[i + k])
        this.pos[l] = o
        this.n[l] = o.length / 2
      }
    }
    const n = this.n.reduce((a, b) => a + b, 0),
      p = new Float32Array(n * 3),
      k = new Uint8Array(n * 4)
    let o = 0
    this.pos.forEach((q, l) => {
      const c = this.col[l * 2],
        w = this.col[l * 2 + 1]
      for (let i = 0; i < q.length; i += 2, o++) {
        p[o * 3] = q[i]
        p[o * 3 + 1] = q[i + 1]
        k[o * 4] = c >> 16
        k[o * 4 + 1] = (c >> 8) & 255
        k[o * 4 + 2] = c & 255
        k[o * 4 + 3] = w
      }
    })
    const g = this.mesh.geometry
    g.setAttribute('position', new T.BufferAttribute(p, 3))
    g.setAttribute('ink', new T.BufferAttribute(k, 4, true))
    this.pos = []
    this.col = []
    this.n = []
  }
  update(time: number, grown: number, day: number): void {
    this.U.time.value = time % 3600
    this.U.grown.value = grown
    this.U.day.value = day
  }
  /** Draws the shadows of these things once: every point is pushed along the light down to the ground (red), and without the light for the dark at the foot (green). blue: when the thing has grown. */
  bake(
    gl: T.WebGLRenderer,
    things: {
      mesh: T.Mesh
      /** seconds of the opening after which it stands, or an attribute with start and length */ at: number
    }[],
  ): void {
    if (this.none) return
    const [a, b, c, d] = this.box,
      o = {
        type: T.UnsignedByteType,
        format: T.RGBAFormat,
        depthBuffer: false,
        stencilBuffer: false,
        generateMipmaps: false,
      },
      one = new T.WebGLRenderTarget(DARK, DARK, o),
      two = new T.WebGLRenderTarget(DARK, DARK, o)
    this.soft ??= new T.WebGLRenderTarget(DARK, DARK, { ...o, format: T.RGFormat, minFilter: T.LinearFilter })
    /* when a thing has grown is needed in the opening only, and coarsely */ this.born ??= new T.WebGLRenderTarget(
      BORN,
      BORN,
      { ...o, format: T.RedFormat, minFilter: T.LinearFilter },
    )
    const cam = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1),
      U = {
        map: { value: new T.Vector4(a, b, 2 / (c - a), 2 / (d - b)) },
        way: { value: new T.Vector2() },
        at: { value: 0 },
        ink: { value: new T.Vector2() },
        cut: { value: 999 },
      }
    const make = (site: boolean): T.ShaderMaterial =>
      new T.ShaderMaterial({
        uniforms: { ...U, at: { value: 0 } },
        side: T.DoubleSide,
        depthTest: false,
        depthWrite: false,
        blending: T.CustomBlending,
        blendEquation: T.MaxEquation,
        blendSrc: T.OneFactor,
        blendDst: T.OneFactor,
        defines: site ? { SITE: '' } : {},
        vertexShader: `uniform vec4 map; uniform vec2 way; uniform float at; varying float high; varying float when;
#ifdef SITE
attribute vec3 site;
#endif
void main(){ vec4 p=vec4(position,1.);
#ifdef USE_INSTANCING
p=instanceMatrix*p;
#endif
p=modelMatrix*p; high=p.z; when=at;
#ifdef SITE
when=site.x+site.y;
#endif
vec2 q=p.xy+way*max(p.z,0.); gl_Position=vec4((q-map.xy)*map.zw-1.,0.,1.); }`,
        fragmentShader:
          'uniform vec2 ink; uniform float cut; varying float high; varying float when; void main(){ if(high>cut) discard; gl_FragColor=vec4(ink,clamp(when/12.,0.,1.),1.); }',
      })
    const mats = [make(false), make(true)],
      keep = gl.getRenderTarget(),
      clear = gl.getClearColor(new T.Color()),
      alpha = gl.getClearAlpha(),
      auto = gl.autoClear
    gl.autoClear = false
    gl.setRenderTarget(one)
    gl.setClearColor(0, 0)
    gl.clear()
    for (const pass of [0, 1]) {
      U.way.value.set(pass ? 0 : -SUN.to[0] / SUN.to[2], pass ? 0 : -SUN.to[1] / SUN.to[2])
      U.ink.value.set(pass ? 0 : 1, pass ? 1 : 0)
      U.cut.value = pass ? 4.5 : 999
      for (const t of things) {
        const m = mats[t.mesh.geometry.attributes.site ? 1 : 0],
          s = new T.Scene(),
          was = t.mesh.material,
          par = t.mesh.parent,
          vis = t.mesh.visible,
          cull = t.mesh.frustumCulled
        m.uniforms.at.value = t.at
        t.mesh.updateWorldMatrix(true, false)
        t.mesh.material = m
        t.mesh.visible = true
        t.mesh.frustumCulled = false
        s.matrixWorldAutoUpdate = false
        s.children = [t.mesh]
        gl.render(s, cam)
        t.mesh.material = was
        t.mesh.parent = par
        t.mesh.visible = vis
        t.mesh.frustumCulled = cull
        s.children = []
      }
    }
    // red a little soft, green widely soft; the time comes from the places that are dark at all
    const quad = new T.Mesh(
        new T.PlaneGeometry(2, 2),
        new T.ShaderMaterial({
          depthTest: false,
          depthWrite: false,
          uniforms: { from: { value: null }, step: { value: new T.Vector2() }, born: { value: false } },
          vertexShader: 'varying vec2 u; void main(){ u=uv; gl_Position=vec4(position.xy,0.,1.); }',
          fragmentShader:
            'uniform sampler2D from; uniform vec2 step; uniform bool born; varying vec2 u; void main(){ float r=0.,g=0.,w=0.,v=0.,t=0.; for(int i=-8;i<=8;i++){ float k=float(i); vec3 s=texture2D(from,u+step*k).rgb; float a=exp(-k*k/3.2), b=exp(-k*k/26.); r+=s.r*a; w+=a; g+=s.g*b; v+=b; if(born||abs(k)<4.) t=max(t,s.b); } gl_FragColor=born?vec4(t,t,t,1.):vec4(r/w,g/v,t,1.); }',
        }),
      ),
      S = new T.Scene()
    S.add(quad)
    const Q = (quad.material as T.ShaderMaterial).uniforms
    Q.from.value = one.texture
    Q.step.value.set(1 / DARK, 0)
    gl.setRenderTarget(two)
    gl.render(S, cam)
    Q.from.value = two.texture
    Q.step.value.set(0, 1 / DARK)
    gl.setRenderTarget(this.soft)
    gl.render(S, cam)
    Q.born.value = true
    gl.setRenderTarget(this.born)
    gl.render(S, cam)
    gl.setRenderTarget(keep)
    gl.setClearColor(clear, alpha)
    gl.autoClear = auto
    one.dispose()
    two.dispose()
    quad.geometry.dispose()
    ;(quad.material as T.Material).dispose()
    for (const m of mats) m.dispose()
    this.U.dark.value = this.soft.texture
    this.U.have.value = 1
    this.U.born.value = this.born.texture
    this.bytes =
      DARK * DARK * 2 +
      BORN * BORN +
      ((this.U.open?.value as T.DataTexture | undefined) ? (this.U.open.value as T.DataTexture).image.data!.length : 0)
  }
}
/** The sky: warm at the horizon, blue above. One ball round the eye, drawn first. */
export function sky(): T.Mesh {
  const v = (c: readonly number[]): string => `vec3(${c.map(x => x.toFixed(3)).join()})`,
    m = new T.Mesh(
      new T.SphereGeometry(500, 24, 16),
      new T.ShaderMaterial({
        side: T.BackSide,
        depthWrite: false,
        depthTest: false,
        uniforms: { ...TONE },
        vertexShader:
          'varying vec3 d; void main(){ d=position; gl_Position=projectionMatrix*vec4(mat3(viewMatrix)*position,1.); }',
        fragmentShader: `varying vec3 d; void main(){ float h=max(0.,normalize(d).z); vec3 c=mix(mix(${v(SKY[0])},${v(SKY[1])},smoothstep(0.,.156,h)),${v(SKY[2])},smoothstep(.12,.62,h)); gl_FragColor=vec4(c,1.);
#include <tonemapping_fragment>
#include <colorspace_fragment>
}`,
      }),
    )
  m.name = 'sky'
  m.renderOrder = -20
  m.frustumCulled = false
  m.matrixAutoUpdate = false
  return m
}
