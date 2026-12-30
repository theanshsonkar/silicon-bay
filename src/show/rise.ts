/** How the parts of a building shoot up. The same sums once in script (tests, signs) and once as shader text.
 *  Every vertex carries two numbers: its group (0 = ground plate, then from below to above, letters and people last) and the height of the foot of its part.
 *  Every building has a start, a length and a number of groups. */
export const SHARE = 0.34,
  AMOUNT = 1.6,
  THIN = 0.07
/** 0 = not there, 1 = in place, a little over 1 on the way. u: 0 to 1 over the time of the building */
export function rise(u: number, group: number, groups: number): number {
  const a = groups > 1 ? (group / (groups - 1)) * (1 - SHARE) : 0,
    k = Math.min(1, Math.max(0, (u - a) / SHARE)),
    q = k - 1
  return k <= 0 ? 0 : 1 + (AMOUNT + 1) * q * q * q + AMOUNT * q * q
}
/** The moving parts of a building that stands in the baked city: they count in the same steps as the city itself (layer/light.ts: a step lasts seconds / (last + 2), number n begins with step n), so each comes when what it stands on is there, out of the middle of its foot, with the same bounce. site = start, seconds, last + 2 */
export const SOONEST = 0.3
export const GLSL_LIVE = `
uniform float growTime; uniform vec3 site; uniform vec3 mid;
vec3 livePlace(vec3 p,float step_,vec3 foot){ float one=site.y/site.z, k=clamp((growTime-site.x-min(abs(step_),site.z-1.)*one)/max(one,${SOONEST.toFixed(2)}),0.,1.), q=k-1.; return foot+(p-foot)*(k<=0.?0.:1.+${(AMOUNT + 1).toFixed(3)}*q*q*q+${AMOUNT.toFixed(3)}*q*q); }`
/** attribute vec2 grow = group, foot. site = start, seconds, groups; siteAt = middle on the ground: per vertex, or as uniforms when a building is a mesh of its own */
export const GLSL_HEAD = `
attribute vec2 grow; uniform float growTime;
#ifdef GROW_SITE_ATTRIBUTE
attribute vec3 site; attribute vec2 siteAt;
#else
uniform vec3 site; uniform vec2 siteAt;
#endif
vec3 growPlace(vec3 p){
  float u=(growTime-site.x)/site.y, a=site.z>1.?grow.x/(site.z-1.)*${(1 - SHARE).toFixed(3)}:0., k=clamp((u-a)/${SHARE.toFixed(3)},0.,1.), q=k-1.;
  float r=k<=0.?0.:1.+${(AMOUNT + 1).toFixed(3)}*q*q*q+${AMOUNT.toFixed(3)}*q*q; // over the mark, then back
  float w=smoothstep(0.,.08,k)*(1.-${THIN.toFixed(3)}*sin(3.14159*clamp(k*1.6,0.,1.))+${(THIN * 0.6).toFixed(3)}*sin(3.14159*clamp((k-.55)/.4,0.,1.))); // thin while it shoots up, a little broad when it lands
  return vec3(siteAt+(p.xy-siteAt)*w,grow.y+(p.z-grow.y)*r);
}`
