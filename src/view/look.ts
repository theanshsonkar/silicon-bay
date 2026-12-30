import * as T from 'three'
import packedTone from './tone32.bin?inline'
/** The light and the picture curve of the rendered pictures, in one place: sun, fill and exposure are the numbers of the Blender scenes (same values as there) and the picture curve is Blender's own as a table of 32 x 32 x 32 colours (tone32.bin; exposure and look are inside, the result is a finished picture colour). */
export const SUN = {
    /** where it stands */ to: [-0.6999, -0.385, 0.6019] as const,
    colour: [1, 0.84, 0.64] as const,
    power: 5,
  },
  FILL = {
    /** light of the sky, and light thrown back by sunny ground, both linear */ up: [1.744, 1.697, 1.744] as const,
    down: [0.95, 0.8, 0.58] as const,
  },
  EXPOSURE = 1.537,
  /** visible sky, linear: at the horizon, at 9 degrees, from 37 degrees up */ SKY = [
    [1.05, 0.9, 0.74],
    [0.8, 0.84, 0.88],
    [0.3, 0.5, 0.78],
  ] as const
/** light on flat open ground for an albedo of 1: from the sun, from the sky */
export const onGround = {
  sun: SUN.colour.map(c => (c * SUN.power * SUN.to[2]) / Math.PI) as [number, number, number],
  sky: FILL.up.map(c => c / Math.PI) as [number, number, number],
}
/** colours of the Blender kit */
export const KIT = {
  lawn: 0x86a350,
  road: 0x3f3b38,
  walk: 0xc3b7a6,
  kerb: 0xddd4c6,
  plaza: 0xb7ab9b,
  line: 0xefe9dc,
  water: 0x4aa3b8,
  leaf: 0x557f3a,
  leaf2: 0x93ac50,
  fir: 0x2d5a36,
  sage: 0x9db592,
  trunk: 0x6d4a33,
  red: 0xc9352b,
  blue: 0x2461b0,
  yellow: 0xf2c12e,
  teal: 0x2f8f8f,
  white: 0xf7f5f0,
  ink: 0x232327,
  pink: 0xe07f9c,
}
const table = ((): T.Data3DTexture => {
  const a = atob(packedTone.slice(packedTone.indexOf(',') + 1)),
    n = a.length / 3,
    o = new Uint8Array(n * 4)
  for (let i = 0; i < n; i++) {
    o[i * 4] = a.charCodeAt(i * 3)
    o[i * 4 + 1] = a.charCodeAt(i * 3 + 1)
    o[i * 4 + 2] = a.charCodeAt(i * 3 + 2)
    o[i * 4 + 3] = 255
  }
  const t = new T.Data3DTexture(o, 32, 32, 32)
  t.minFilter = t.magFilter = T.LinearFilter
  t.wrapS = t.wrapT = t.wrapR = T.ClampToEdgeWrapping
  t.needsUpdate = true
  return t
})()
/** goes into the uniforms of every material of our own that ends with tonemapping_fragment */
export const TONE = { toneTable: { value: table as T.Data3DTexture } }
for (const k of ['basic', 'lambert', 'standard', 'phong', 'physical'] as const)
  T.ShaderLib[k].uniforms.toneTable = TONE.toneTable
// three wants linear light from here and makes the picture colour of it: the table's result goes back once
T.ShaderChunk.tonemapping_pars_fragment = T.ShaderChunk.tonemapping_pars_fragment.replace(
  'vec3 CustomToneMapping( vec3 color ) { return color; }',
  `uniform mediump sampler3D toneTable;
vec3 CustomToneMapping( vec3 color ) { vec3 u=clamp((log2(max(color,1e-6))+10.)/14.5,0.,1.), c=textureLod(toneTable,u*.96875+.015625,0.).rgb; return mix(pow((c+.055)/1.055,vec3(2.4)),c/12.92,vec3(lessThanEqual(c,vec3(.04045)))); }`,
)
/** The soft shine that rough things get from the even sky. n: normal, v: to the eye, r: roughness, day: how much sky reaches the place */
export const SHEEN = `vec3 sheen(vec3 n,vec3 v,float r,float day){ float nv=max(dot(n,v),.02), a=min((1.-r)*(1.-r),exp2(-9.28*nv))*(1.-r)+.0425-.0275*r; return vec3(.86,.83,.80)*max(0.,.04*(-1.04*a+1.04-.572*r)+1.04*a-.04+.022*r)*day; }
`
T.ShaderLib.lambert.fragmentShader = T.ShaderLib.lambert.fragmentShader
  .replace('void main() {', SHEEN + 'void main() {')
  .replace(
    '#include <opaque_fragment>',
    'outgoingLight+=sheen(normal,normalize(vViewPosition),.7,.85);\n#include <opaque_fragment>',
  )
