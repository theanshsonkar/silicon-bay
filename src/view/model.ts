import * as T from 'three'
import { has, LEVELS, packed, type Level } from '../models.ts'
import { GLSL_HEAD, GLSL_LIVE } from '../show/rise.ts'
import './look.ts'
import type { Feed } from './feed.ts'
import { growTime } from './growing.ts'
import { unpack, type Raw } from './unpack.ts'
import type { Far } from './crowd.ts'

/** Real things. The graphics card gets 12 bytes per vertex: place, colour number, group number, normal, light. Colours (with roughness, metal, glow) and groups (order, foot) are looked up in a small table.
 *  A thing with `moves` (the cab) is one drawing: its group number says which part a point belongs to, and every part has a matrix. */
const VERT = `
attribute vec4 tag; attribute vec4 light; uniform highp sampler2D table; uniform float cell; uniform vec3 base; flat varying vec3 vTint; flat varying vec3 vSurf; varying float vLight;
#ifdef MOVES
uniform mat4 moves[MOVES]; uniform vec4 lamps; uniform float front;
#endif`
const NORMAL = `
int tagI=int(tag.w+.5);
#ifdef MOVES
objectNormal=mat3(moves[tagI>>8])*objectNormal;
#endif`
const PLACE = `
vec4 tA=texelFetch(table,ivec2(tagI&255,0),0), tB=texelFetch(table,ivec2(tagI&255,1),0); vTint=tA.rgb; vSurf=vec3(tA.a,tB.xy); vLight=light.w; vec3 transformed=position;
#ifdef OWNS
vec3 ownLight=texelFetch(table,ivec2(tagI>>8,3),0).rgb;
#endif
#ifdef MOVES
if(tB.z>6.5&&tB.z<7.5){ vTint*=front; vSurf.z*=front; } /* the front lights of the visitor's cab */ else if(tB.z>8.5){ /* the gap between two sheets: soft dark brown, and from further away, where it is thinner than a dot, nearly the gold beside it: a hard black line would break into dots */ vTint=mix(vec3(.085,.052,.024),vec3(.30,.19,.075),smoothstep(3.5,15.,distance(cameraPosition,modelMatrix[3].xyz))); } else if(tB.z>.5){ float lamp=dot(lamps,vec4(equal(vec4(tB.z),vec4(1.,2.,3.,4.)))); /* the brake light is dark until somebody brakes */ if(tB.z<1.5)vTint=mix(vTint,vec3(1.,.05,.012),min(1.,lamp)); else vTint*=mix(.16,1.,clamp(lamp*2.5-.1,0.,1.)); vSurf.z=-.01-lamp; /* below nought: a lamp, its colour is written after the film */ }
transformed=((moves[tagI>>8]*vec4(position*cell+base,1.)).xyz-base)/cell;
#endif`
const GROW = `
{ vec2 grow=texelFetch(table,ivec2(tagI>>8,2),0).xy; transformed=(growPlace(position*cell+base,grow)-base)/cell; }`
const GROW_LIVE = `
{ vec4 g=texelFetch(table,ivec2(tagI>>8,2),0);
#ifdef TOGETHER
vec3 foot=vec3(g.zw,g.y);
#else
vec3 foot=vec3(mid.xy,g.y>0.?g.y:mid.z);
#endif
transformed=(livePlace(position*cell+base,g.x,foot)-base)/cell; }`
/** How a point of a real thing gets its colour, the same for all of them. */
export function fragment(s: { fragmentShader: string }, moves: boolean, glass: boolean): void {
  s.fragmentShader = s.fragmentShader
    .replace(
      '#include <lights_fragment_maps>',
      T.ShaderChunk.lights_fragment_maps.replace(/i\w*rradiance \+= getIBLIrradiance\( geometryNormal \);/, ''),
    )
    .replace(
      '#include <common>',
      '#include <common>\nflat varying vec3 vTint; flat varying vec3 vSurf; varying float vLight; uniform float dim;',
    )
    .replace(
      '#include <color_fragment>',
      `diffuseColor.rgb=${moves ? 'diffuseColor.rgb*mix(vTint,vTint*GOLD,vSurf.y)' : 'min(diffuseColor.rgb*vTint,vec3(1.))'};${glass ? 'diffuseColor.a=vSurf.z;' : ''}`,
    )
    .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=vSurf.x;')
    .replace('#include <metalnessmap_fragment>', 'float metalnessFactor=vSurf.y;')
    .replace(
      '#include <emissivemap_fragment>',
      glass ? '' : 'totalEmissiveRadiance+=min(vTint*diffuse,vec3(1.))*vSurf.z*GLOW;',
    )
    .replace(
      '#include <aomap_fragment>',
      `#include <aomap_fragment>
reflectedLight.indirectDiffuse*=vLight*dim; reflectedLight.indirectSpecular*=vLight*dim; reflectedLight.directDiffuse*=dim; reflectedLight.directSpecular*=dim;`,
    )
}
/** The one material of all real things. */
function material(
  table: T.Texture,
  grid: number,
  base: T.Vector3,
  site: T.Vector3 | null,
  glass: boolean,
  env: T.Texture | null,
  moves: T.Matrix4[] | null,
  by: Light | null = null,
  name = '',
  lone = false,
  mid: T.Vector3 | null = null,
  lamps = OTHERS,
): T.MeshStandardMaterial {
  const m = new T.MeshStandardMaterial({
      envMap: env,
      envMapIntensity: moves ? LOOK.gold : LOOK.env,
      transparent: glass,
      depthWrite: !glass,
      side: moves ? T.DoubleSide : T.FrontSide,
    }),
    dim = { value: 1 }
  m.userData.dim = dim
  m.forceSinglePass = true /* else three.js looks its program up twice in every picture; both sides of the glass have the same colour, so the order does not show */
  m.defines = { ...m.defines, GLOW: '(vSurf.z<.45?0.:1.)' }
  if (moves) m.defines = { ...m.defines, MOVES: moves.length, GOLD: by ? 'vec3(1.)' : 'vec3(.68,.67,.66)' }
  if (by) m.defines.DIM = ''
  if (by?.cab) m.defines.CAB = ''
  if (lone) m.defines.TOGETHER = ''
  const live = site && by && mid
  if (by && lone) m.defines.OWNS = ''
  if (by?.bare) m.defines.BARE = '' /* many moving parts in one drawing, each with the light of its own place */
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, { table: { value: table }, cell: { value: grid }, base: { value: base }, dim })
    if (moves) {
      s.uniforms.moves = { value: moves }
      s.uniforms.lamps = lamps
      s.uniforms.front = lamps === LAMPS ? FRONT : LIT
    }
    if (site)
      Object.assign(s.uniforms, { growTime, site: { value: site }, siteAt: { value: ZERO }, mid: { value: mid } })
    s.vertexShader = s.vertexShader
      .replace(
        '#include <common>',
        '#include <common>' +
          VERT +
          (live
            ? GLSL_LIVE
            : site
              ? GLSL_HEAD.replace('attribute vec2 grow;', '').replace(
                  'growPlace(vec3 p)',
                  'growPlace(vec3 p,vec2 grow)',
                )
              : ''),
      )
      .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>' + NORMAL)
      .replace('#include <begin_vertex>', PLACE + (live ? GROW_LIVE : site ? GROW : ''))
    fragment(s, !!moves, glass)
  }
  m.customProgramCacheKey = () =>
    `real${live ? 'l' : site ? 'g' : ''}${lone ? 'o' : ''}${glass ? 't' : ''}${moves?.length ?? 0}`
  if (!by) return m
  const l = by.own(name)
  if (l) (m.userData.own ??= { value: new T.Vector3() }).value.set(l[0], l[1], l[2])
  return by.lit(m)
}
const ZERO = new T.Vector2()
/** brightness of the cab's lights: brake, tail, turning left, turning right. The visitor's cab, and all others */ export const LAMPS =
    { value: new T.Vector4(0, 0.7, 0.7, 0.7) },
  /** front lights of the visitor's cab, 1 = on, as always but in the opening */ FRONT = { value: 1 },
  LIT = { value: 1 }
const OTHERS = { value: new T.Vector4(0, 0.7, 0.7, 0.7) }
/** what makes the page look like the rendered pictures; one place for all */ export const LOOK = { env: 0.8, gold: 1 }
/** The light of the baked city for things that move in it; own: the light that was measured at the place of a named part. */ export interface Light {
  lit: <M extends T.Material>(m: M) => M
  own: (part: string) => readonly number[] | null
  /** no shadow of the baked city on it */ bare?: boolean
  /** the visitor's cab: gold paint and red lamps */ cab?: boolean
}
interface Piece {
  name: string
  kind: string
  mesh: T.Mesh
  at: T.Matrix4
  grown: T.MeshStandardMaterial | null
  plain: T.MeshStandardMaterial
  /** the same without any movement, for the many copies */ calm: () => T.MeshStandardMaterial
}
/** One detail level on the graphics card. */
class Layer {
  readonly parts: Piece[] = []
  readonly points: Raw['points']
  triangles = 0
  bytes = 0
  ready = false
  private table: T.DataTexture
  private feed: Feed
  constructor(
    h: Raw,
    site: T.Vector3 | null,
    env: T.Texture | null,
    feed: Feed,
    mover: (name: string, at: number[]) => T.Matrix4,
    by: Light | null,
  ) {
    this.feed = feed
    this.points = h.points
    if (site && !by) site.z = h.groups + 2
    const moves = h.moves?.map(m => mover(m.name, m.at)) ?? null
    const w = Math.max(h.colours.length, h.foot.length, 1),
      t = new Float32Array(w * 4 * 4)
    h.colours.forEach((c, i) => {
      t.set([c[0], c[1], c[2], c[3]], i * 4)
      t.set([c[4], c.length > 6 ? c[6] : c[5], c[7] ?? (moves && c[5] > 4 ? 7 : 0), 0], (w + i) * 4)
    })
    h.foot.forEach((f, i) => {
      const c = f[2] !== undefined ? h.loneAt?.[f[2]] : undefined
      t.set(c ? [f[0], c[2], c[0], c[1]] : [f[0], f[1], 0, 0], (2 * w + i) * 4)
    })
    if (h.lone && by)
      h.foot.forEach((f, i) => t.set((f[2] !== undefined && by.own(h.lone![f[2]])) || [-1, 0, 0], (3 * w + i) * 4))
    this.table = new T.DataTexture(t, w, 4, T.RGBAFormat, T.FloatType)
    this.table.needsUpdate = true
    let todo = h.parts.length
    for (const p of h.parts) {
      const g = feed.geometry(p.place, p.turn, p.list, () => {
          if (--todo === 0) this.ready = true
        }),
        [x, y, z] = p.max
      this.bytes += g.userData.bytes
      if (p.uv)
        g.setAttribute(
          'uv',
          new T.Float32BufferAttribute(
            p.uv.map((v, i) => (i % 2 ? 1 - v : v)),
            2,
          ),
        )
      g.boundingBox = new T.Box3(new T.Vector3(), new T.Vector3(x, y, z))
      g.boundingSphere = new T.Sphere(
        new T.Vector3(x / 2, y / 2, z / 2),
        Math.hypot(x, y, z) * 0.5 * (site ? 1.15 : 1) + (moves ? 1.5 / h.grid : 0),
      )
      const base = new T.Vector3(p.min[0], p.min[1], p.min[2]).multiplyScalar(h.grid),
        glass = p.kind === 'glass' || p.kind === 'inside',
        plain = material(this.table, h.grid, base, null, glass, env, moves, by, p.name, !!h.lone, null, LAMPS),
        grown = site
          ? material(
              this.table,
              h.grid,
              base,
              site,
              glass,
              env,
              moves,
              by,
              p.name,
              !!h.lone,
              new T.Vector3(base.x + (x * h.grid) / 2, base.y + (y * h.grid) / 2, base.z),
            )
          : null,
        mesh = new T.Mesh(g, plain)
      mesh.name = p.name || 'still'
      /* which moving parts this drawing shows, for checks */ mesh.userData.live = p.name
        ? [p.name]
        : (h.lone ?? []).map(n => n.replace(/\.\d+$/, ''))
      mesh.position.copy(base)
      mesh.scale.setScalar(h.grid)
      mesh.updateMatrix()
      mesh.matrixAutoUpdate = false
      if (glass) mesh.renderOrder = 20
      const rest = h.moves?.map(m => new T.Matrix4().fromArray(m.at)) ?? null
      this.parts.push({
        name: p.name,
        kind: p.kind,
        mesh,
        at: new T.Matrix4().fromArray(p.at),
        grown,
        plain,
        calm: () => (rest ? material(this.table, h.grid, base, null, glass, env, rest, by, p.name, !!h.lone) : plain),
      })
      this.triangles += p.index / 3
    }
  }
  /** With or without the shader of the opening. */
  grow(on: boolean, cells: T.Material | null = null): void {
    for (const p of this.parts)
      if (p.grown) p.mesh.material = on ? p.grown : p.kind === 'cells' && cells ? cells : p.plain
  }
  dim(k: number): void {
    for (const p of this.parts) p.plain.userData.dim.value = k
  }
  dispose(): void {
    for (const p of this.parts) {
      p.mesh.removeFromParent()
      this.feed.dispose(p.mesh.geometry)
      p.grown?.dispose()
      p.plain.dispose()
    }
    this.table.dispose()
  }
}
/** A real thing with its detail levels. Parts with names hang in holders that stay the same whatever level is shown, so whoever moves them need not know about levels. */
export class Model {
  readonly root = new T.Group()
  readonly parts = new Map<string, T.Group>()
  /** matrices of a thing in one drawing */ readonly moves = new Map<string, T.Matrix4>()
  /** rest place of the named parts */ readonly rest = new Map<string, T.Matrix4>()
  readonly points: Record<string, number[]> = {}
  private layers = new Map<Level, Layer>()
  private asked = new Set<Level>()
  private on: Level | null = null
  readonly id: string
  private site: T.Vector3 | null
  private env: T.Texture | null
  private feed: Feed
  private growing = false
  static threads = true
  private by: Light | null
  constructor(
    id: string,
    env: T.Texture | null,
    feed: Feed,
    site: { start: number; seconds: number } | null = null,
    by: Light | null = null,
  ) {
    this.by = by
    this.id = id
    this.env = env
    this.feed = feed
    this.site = site ? new T.Vector3(site.start, site.seconds, 1) : null
  }
  get level(): Level | null {
    return this.on
  }
  get triangles(): number {
    return this.on ? this.layers.get(this.on)!.triangles : 0
  }
  ready(l: Level): boolean {
    return !!this.layers.get(l)?.ready
  }
  /** Fetches a level in the background. true: it is there or on its way */
  async ask(l: Level): Promise<void> {
    if (this.asked.has(l) || !has(this.id, l)) return
    this.asked.add(l)
    const raw = await packed(this.id, l)
      .then(b => unpack(b, Model.threads))
      .catch(() => null)
    if (!raw) {
      setTimeout(() => this.asked.delete(l), 2000)
      return
    } /* asked for again after a while */
    if (!this.asked.has(l)) return // not wanted any more
    const L = new Layer(
      raw,
      this.site,
      this.env,
      this.feed,
      (n, at) => {
        let m = this.moves.get(n)
        if (!m) {
          m = new T.Matrix4().fromArray(at)
          this.moves.set(n, m)
          this.rest.set(n, m.clone())
        }
        return m
      },
      this.by,
    )
    L.grow(this.growing, this.cells)
    L.dim(this.shade)
    if (!L.parts.length) L.ready = true /* nothing of it moves: all of it is in the baked city */
    this.layers.set(l, L)
    Object.assign(this.points, L.points)
    if (l === 'tiny') this.simple = raw
    for (const p of L.parts) {
      let h: T.Object3D = this.root
      if ((p.name && p.kind !== 'screen') || (p.name && !this.moves.size)) {
        let g = this.parts.get(p.name)
        if (!g) {
          g = new T.Group()
          g.name = p.name
          p.at.decompose(g.position, g.quaternion, g.scale)
          this.parts.set(p.name, g)
          this.rest.set(p.name, p.at)
          this.root.add(g)
        }
        h = g
      } else if (p.name) {
        p.mesh.matrix.premultiply(p.at)
      }
      p.mesh.visible = false
      h.add(p.mesh)
    }
  }
  get asking(): boolean {
    for (const l of this.asked) if (!this.ready(l)) return true
    return false
  }
  /** Takes a level off the graphics card. */
  drop(l: Level): void {
    if (l === this.on) return
    this.asked.delete(l)
    this.layers.get(l)?.dispose()
    this.layers.delete(l)
  }
  has(l: Level): boolean {
    return this.asked.has(l)
  }
  /** Shows this level, or the nearest one that is on the card already. */
  show(want: Level): void {
    let l: Level | null = null
    const i = LEVELS.indexOf(want as 'near')
    if (i < 0) l = this.ready(want) ? want : null
    else
      for (let d = 0; d < LEVELS.length && !l; d++)
        for (const k of [i + d, i - d]) if (!l && LEVELS[k] && this.ready(LEVELS[k])) l = LEVELS[k]
    if (l === this.on || !l) return
    if (this.on) for (const p of this.layers.get(this.on)!.parts) p.mesh.visible = false
    for (const p of this.layers.get(l)!.parts) p.mesh.visible = true
    this.on = l
  }
  /** Moving parts that would be smaller than about two dots across are not drawn. dots: per metre of the thing, here and now. */
  trim(dots: number): void {
    if (this.on)
      for (const p of this.layers.get(this.on)!.parts)
        if (p.name && p.kind === '') {
          const b = p.mesh.geometry.boundingSphere
          p.mesh.visible =
            !b || b.radius * p.mesh.scale.x * (this.rest.get(p.name)?.getMaxScaleOnAxis() ?? 1) * dots > 1
        }
  }
  /** for checks: the moving parts of a level that is on the card, and those that are too small to be drawn now */
  contents(l: Level): string[] {
    return this.ready(l) ? this.layers.get(l)!.parts.flatMap(p => p.mesh.userData.live as string[]) : []
  }
  small(): string[] {
    return this.on
      ? this.layers
          .get(this.on)!
          .parts.filter(p => p.name && p.kind === '' && !p.mesh.visible)
          .map(p => p.name)
      : []
  }
  piece(l: Level, kind: string): T.Mesh | null {
    return this.layers.get(l)?.parts.find(p => p.kind === kind)?.mesh ?? null
  }
  /** Which glass is shown: from outside it is dark, from inside one looks through. */
  glass(inside: boolean, screen = true): void {
    if (this.on)
      for (const p of this.layers.get(this.on)!.parts)
        if (p.kind === 'glass') p.mesh.visible = !inside
        else if (p.kind === 'inside') p.mesh.visible = inside
        else if (p.kind === 'screen') p.mesh.visible = screen
  }
  private shade = 1
  /** Where the thing stands, for the light that comes from the ground (baked city). */
  stands(x: number, y: number, z: number): void {
    for (const L of this.layers.values())
      for (const p of L.parts) (p.plain.userData.place?.value as T.Vector4 | undefined)?.set(x, y, z, 1)
  }
  /** Darker or lighter as a whole: inside a car there is less light than outside. */
  dim(k: number): void {
    if (k === this.shade) return
    this.shade = k
    for (const L of this.layers.values()) L.dim(k)
  }
  /** paint of the squares that change (commits) */ private cells: T.Material | null = null
  squares(m: T.Material): void {
    this.cells = m
    for (const L of this.layers.values()) L.grow(this.growing, m)
  }
  /** how many steps the building has that it belongs to (baked city) */ steps(n: number): void {
    if (this.site && this.by) this.site.z = n + 2
  }
  opening(on: boolean): void {
    this.growing = on
    for (const L of this.layers.values()) L.grow(on, this.cells)
  }
  /** its simplest level, piece by piece, for the one drawing of all of them (crowd.ts) */
  far(): Far[] {
    const L = this.layers.get('tiny'),
      raw = this.simple,
      by = this.by
    if (!L || !raw || !by || by.bare) return []
    return L.parts.flatMap((p, i): Far[] =>
      p.kind !== '' || p.name === 'live_screen' || p.name === 'live_ready'
        ? []
        : [
            {
              root: this.root,
              mesh: p.mesh,
              part: raw.parts[i],
              colours: raw.colours,
              own: g => {
                const f = raw.foot[g]
                return raw.lone ? (f?.[2] !== undefined ? by.own(raw.lone[f[2]]) : null) : by.own(p.name)
              },
            },
          ],
    )
  }
  private simple: Raw | null = null
  /** One mesh for every kind of shader this thing uses after the opening. */
  samples(to: T.Object3D): void {
    for (const L of this.layers.values())
      for (const p of L.parts)
        if (p.kind !== 'screen') {
          const m = new T.Mesh(p.mesh.geometry, p.plain)
          m.frustumCulled = false
          to.add(m)
        }
  }
  /** The same thing many times (one level, nothing on it moves): one drawing for its body, one for its glass. `put` places number i. */
  many(
    l: Level,
    n: number,
    to: T.Object3D,
    defines: Record<string, number> = {},
  ): { put: (i: number, m: T.Matrix4) => void; count: (n: number) => void } {
    const L = this.layers.get(l)!,
      all = L.parts
        .filter(p => p.kind === '' || p.kind === 'glass')
        .map(p => {
          const paint = p.calm()
          if (paint !== p.plain) paint.defines = { ...paint.defines, ...defines }
          const m = new T.InstancedMesh(p.mesh.geometry, paint, n)
          m.frustumCulled = false
          m.renderOrder = p.mesh.renderOrder
          m.instanceMatrix.setUsage(T.DynamicDrawUsage)
          m.count = 0
          to.add(m)
          return { m, at: p.mesh.matrix }
        }),
      M = new T.Matrix4()
    return {
      put: (i, q) => {
        for (const a of all) a.m.setMatrixAt(i, M.multiplyMatrices(q, a.at))
      },
      count: k => {
        for (const a of all) {
          a.m.count = k
          a.m.visible = k > 0
          if (k) {
            a.m.instanceMatrix.clearUpdateRanges()
            a.m.instanceMatrix.addUpdateRange(0, k * 16)
            a.m.instanceMatrix.needsUpdate = true
          }
        }
      },
    }
  }
}
/** Light from all around for metal and glass: a small painted sky, worked out once at the start. */
export function daylight(gl: T.WebGLRenderer, gold = false): T.Texture {
  const s = new T.Scene(),
    m = new T.ShaderMaterial({
      side: T.BackSide,
      vertexShader:
        'varying vec3 d; void main(){ d=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: `varying vec3 d; void main(){ vec3 n=normalize(d); vec3 up=mix(vec3(.80,.78,.74),vec3(.40,.50,.66),smoothstep(0.,.75,n.z)), dn=mix(vec3(.4,.36,.3),vec3(.2,.18,.15),smoothstep(0.,.6,-n.z)); vec3 c=n.z>0.?up:dn; ${gold ? 'float a=atan(n.y,n.x), town=.10+.05*sin(a*5.)+.04*sin(a*11.+1.); c=n.z>0.?mix(vec3(.92,.86,.76),vec3(.13,.135,.14),smoothstep(.12,.62,n.z)):mix(vec3(.15,.13,.115),vec3(.05,.045,.04),smoothstep(0.,.5,-n.z)); if(n.z>0.) c=mix(vec3(.20,.17,.14),c,smoothstep(town-.03,town+.03,n.z));' : ''} float s=max(0.,dot(n,normalize(vec3(-.7,-.38,.6)))); c+=vec3(1.,.86,.62)*(pow(s,24.)*3.+pow(s,4.)*.35); gl_FragColor=vec4(c,1.); }`,
    }),
    ball = new T.Mesh(new T.SphereGeometry(5, 32, 16), m)
  s.add(ball)
  const p = new T.PMREMGenerator(gl),
    t = p.fromScene(s, gold ? 0.008 : 0.02).texture
  p.dispose()
  ball.geometry.dispose()
  m.dispose()
  return t
}
