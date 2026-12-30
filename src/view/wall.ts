import * as T from 'three'
import type { BuildingDef, P2 } from '../sim/mapformat.ts'
import { centroid } from '../sim/geom.ts'
import { Commits } from '../show/commits.ts'
/** GitHub's wall of commits: one small picture on one plate, no lights. street: a place in front of the building, for choosing the wall when the data names none */
export class CommitWall {
  readonly c: Commits
  readonly mesh: T.Mesh
  private tex: T.DataTexture
  constructor(q: BuildingDef, street: P2) {
    const f = q.front!
    this.c = new Commits(f.cols, f.rows)
    const tex = (this.tex = new T.DataTexture(this.c.level, f.cols, f.rows, T.RedFormat, T.UnsignedByteType))
    tex.minFilter = tex.magFilter = T.NearestFilter
    tex.unpackAlignment = 1
    const M = centroid(q.outline),
      tx = street[0] - M[0],
      ty = street[1] - M[1],
      n = Math.hypot(tx, ty) || 1
    let A = f.from,
      Z = f.to
    if (!A || !Z) {
      let best = -1
      q.outline.forEach((p, i) => {
        const r = q.outline[(i + 1) % q.outline.length],
          dx = r[0] - p[0],
          dy = r[1] - p[1],
          front = (p[0] + r[0] - 2 * M[0]) * tx + (p[1] + r[1] - 2 * M[1]) * ty > 0,
          v = Math.abs(dy * tx - dx * ty) / n
        if (front && v > best) {
          best = v
          A = p
          Z = r
        }
      })
    }
    const a = A!,
      z = Z!
    let dx = z[0] - a[0],
      dy = z[1] - a[1]
    const l = Math.hypot(dx, dy) || 1
    if ((a[0] - M[0]) * dy - (a[1] - M[1]) * dx < 0) {
      dx = -dx
      dy = -dy
    }
    const w = l * 0.86,
      h = f.h ?? Math.min(q.height * 0.7, (w * f.rows) / f.cols),
      up = f.z ?? Math.max(1.2, q.height - h - 1.2),
      o = 0.3,
      g = new T.PlaneGeometry(w, h)
        .rotateX(Math.PI / 2)
        .rotateZ(Math.atan2(dy, dx))
        .translate((a[0] + z[0]) / 2 + (dy / l) * o, (a[1] + z[1]) / 2 - (dx / l) * o, up + h / 2)
    this.mesh = new T.Mesh(
      g,
      new T.ShaderMaterial({
        side: T.DoubleSide,
        uniforms: { t: { value: tex }, n: { value: new T.Vector2(f.cols, f.rows) } },
        vertexShader:
          'varying vec2 u; void main(){ u=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
        fragmentShader: `uniform sampler2D t; uniform vec2 n; varying vec2 u; void main(){ vec2 c=abs(fract(u*n)-.5); float l=floor(texture2D(t,u).r*255.+.5); vec3 k=l<.5?vec3(.16,.18,.2):l<1.5?vec3(.05,.27,.16):l<2.5?vec3(0.,.43,.2):l<3.5?vec3(.15,.65,.26):l<4.5?vec3(.22,.83,.33):vec3(.75,1.,.7); float w=fwidth(u.x*n.x); k=mix(vec3(.05,.07,.09),k,1.-smoothstep(.4-w,.4+w,max(c.x,c.y))); gl_FragColor=vec4(pow(k,vec3(2.2)),1.);
#include <colorspace_fragment>
}`,
      }),
    )
    this.mesh.name = 'commits ' + q.id
    tex.needsUpdate = true
  }
  /** the same squares for a real model whose every square knows its place in the picture: colours and glow of the model, light of the city */
  cells(lit: ((m: T.MeshStandardMaterial) => T.Material) | null): T.Material {
    const m = new T.MeshStandardMaterial({ roughness: 0.32 }),
      t = { value: this.tex }
    m.onBeforeCompile = s => {
      s.uniforms.cTiles = t
      s.vertexShader = s.vertexShader.replace('void main() {', 'varying vec2 vTileAt;\nvoid main() {\nvTileAt=uv;\n')
      s.fragmentShader = s.fragmentShader
        .replace(
          'void main() {',
          'uniform sampler2D cTiles; varying vec2 vTileAt;\nvoid main() { float l=floor(texture2D(cTiles,vTileAt).r*255.+.5); vec3 paint=l<.5?vec3(0.0685,0.1022,0.0887):l<1.5?vec3(0.0018,0.1441,0.0194):l<2.5?vec3(0.0037,0.3325,0.0343):l<3.5?vec3(0.016,0.552,0.0648):l<4.5?vec3(0.147,0.7682,0.2122):vec3(.52,1.,.45); float shine=l<.5?0.:l<1.5?.9:l<2.5?1.15:l<3.5?1.:l<4.5?.55:.9;',
        )
        .replace('#include <color_fragment>', 'diffuseColor.rgb=paint;')
        .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance+=paint*shine;')
    }
    m.customProgramCacheKey = () => 'cells'
    return lit ? lit(m) : m
  }
  update(t: number): void {
    if (this.c.at(t)) this.tex.needsUpdate = true
  }
}
