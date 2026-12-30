import * as T from 'three'
import { GLSL_HEAD } from '../show/rise.ts'
/** Puts the opening into any three.js material. One number per picture (growTime) moves the whole city. When the opening is over, `finish` takes shader and attributes away again. */
export const growTime = { value: 0 }
export function growing<M extends T.Material>(m: M, site?: { site: T.Vector3; at: T.Vector2 }): M {
  const g = m.clone() as M
  g.defines = { ...(g.defines ?? {}), ...(site ? {} : { GROW_SITE_ATTRIBUTE: '' }) }
  g.onBeforeCompile = s => {
    s.uniforms.growTime = growTime
    if (site) {
      s.uniforms.site = { value: site.site }
      s.uniforms.siteAt = { value: site.at }
    }
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>' + GLSL_HEAD)
      .replace('#include <begin_vertex>', 'vec3 transformed=growPlace(position);')
  }
  g.customProgramCacheKey = () => 'growing' + (site ? '1' : '0')
  return g
}
export function finish(mesh: T.Mesh, plain: T.Material): void {
  mesh.material = plain
  for (const a of ['grow', 'site', 'siteAt']) mesh.geometry.deleteAttribute(a)
}
