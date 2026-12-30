// @ts-nocheck
import { PHONE } from '../view/steps.ts'
/** The light of the baked city as GLSL: soft sky light and sun come from pictures measured in Blender. Used by the city itself and by everything that moves. World units metres, z up. */
export const SLOTS = 2,
  BLOCKS = 24,
  LIVE = 34,
  /** points of the picture of the moving shadows; on a phone half, on a computer fine enough that no steps show at the cab's shadow */ LIVE_PX =
    PHONE ? 640 : 1280
export const HEAD = `precision highp float; precision highp int; precision highp sampler2DShadow; precision highp sampler2DArray; precision highp sampler2DArrayShadow; precision highp sampler3D;`
/** Everything a shader needs to know about light at a place. Names start with c so that they can live inside three's own shaders. */
export const LIGHT = `
uniform sampler2DArray cGround,cSun,cNear,cEnv; uniform sampler2DArrayShadow cDepth; uniform sampler2D cGroundW,cSunW,cNearW,cNoise; uniform sampler2DShadow cDepthW,cLive; uniform sampler3D cTone;
uniform vec4 cRect[${SLOTS}],cRectW,cFrame[${SLOTS}],cFrameW; uniform vec3 cZ[${SLOTS}],cZW; /* near, depth, metres a point */ uniform vec3 cSR,cSU,cSB,cSunC,cLiveAt,cSky0,cSky1,cSky2; uniform float cTime;
const vec2 cK[12]=vec2[12](vec2(.2041,0.),vec2(-.2609,.2390),vec2(.0400,-.4547),vec2(.3286,.4286),vec2(-.6029,-.1066),vec2(.5722,-.3640),vec2(-.1920,.7106),vec2(-.3681,-.6997),vec2(.7763,.3164),vec2(-.7908,.3050),vec2(.3568,-.8655),vec2(.3131,.9268));
bool cIn(vec2 u,float e){return all(greaterThan(u,vec2(e)))&&all(lessThan(u,vec2(1.-e)));}
/* sun at p, 0..1. slot: pictures of its block, -1 = the wide ones. level: 1 on level ground */
#ifdef CGROW
uniform highp usampler2D cCast; uniform highp sampler2D owners; uniform float T; /* while the city grows: a shadow comes with the thing that throws it */
float cThere(vec3 p){vec2 u=(vec2(dot(p,cSR),dot(p,cSU))-cFrameW.xy)/cFrameW.zw+.5; if(!cIn(u,.001))return 1.; int w=int(texture(cCast,u).r); if(w==0)return smoothstep(1.,4.5,T); /* what threw it is not known: it comes while the green fills up */ w--; vec4 o=texelFetch(owners,ivec2(w&1023,w>>10),0); return smoothstep(.1,.9,(T-o.x)/max(o.y,.001))*(1.-o.w);}
/* the dark that things leave on the ground round them comes slowly while the green fills up: no stains on empty grass */
vec3 cYet(vec3 I){return mix(max(I,vec3(.58,.55,.53)),I,smoothstep(1.,6.5,T));}
#endif
float cSunAt(vec3 p,vec3 n,float level,int slot){vec2 g=clamp(vec2(dot(n,cSR),dot(n,cSU))/max(dot(n,cSB),.05),-9.,9.); float s=1.; bool fine=slot>=0&&cIn((p.xy-cRect[max(slot,0)].xy)/cRect[max(slot,0)].zw,.004);
 if(level>.5){if(fine)s=texture(cSun,vec3((p.xy-cRect[slot].xy)/cRect[slot].zw,float(slot))).r; else s=mix(1.,texture(cSunW,(p.xy-cRectW.xy)/cRectW.zw).r,smoothstep(0.,16.,min(min(p.x-cRectW.x,p.y-cRectW.y),min(cRectW.x+cRectW.z-p.x,cRectW.y+cRectW.w-p.y))));}
 else{vec4 f=fine?cFrame[slot]:cFrameW; vec3 z=fine?cZ[slot]:cZW; float w=fine?.16:.55; vec3 q=p+n*(.03+z.z*w); vec2 a=vec2(dot(q,cSR),dot(q,cSU)),u=(a-f.xy)/f.zw+.5; float d=dot(q,cSB);
  if(cIn(u,.001)){float nr; if(fine)nr=texture(cNear,vec3(u,float(slot))).r; else nr=texture(cNearW,u).r; float b=z.x-nr*z.y-d; if(b>.02){float r=clamp(.0165*b,max(.06,z.z*.9),.75),k=(z.x-d-.04-z.z*(fine?.14:.45)-min(.34,z.z*.5*(abs(g.x)+abs(g.y))))/z.y; vec2 h=vec2(r)/f.zw,e=g*r/z.y; s=0.;
   if(r<=z.z*1.25){ /* the soft edge is no wider than a point of the depth picture (far away, from above, close under what throws it): four reads, each already the mean of four points, spread as wide as the twelve */ for(int i=0;i<4;i++){vec2 c=vec2(i&1,i>>1)-.5; if(fine)s+=texture(cDepth,vec4(u+c*h,float(slot),k+dot(c,e))); else s+=texture(cDepthW,vec3(u+c*h,k+dot(c,e)));} s*=.25;}
   else{if(fine)for(int i=0;i<12;i++)s+=texture(cDepth,vec4(u+cK[i]*h,float(slot),k+dot(cK[i],e))); else for(int i=0;i<12;i++)s+=texture(cDepthW,vec3(u+cK[i]*h,k+dot(cK[i],e))); s/=12.;}}}}
 /* moving shadows: nine places in steps of one point of their picture, weighted 1 2 1, make an edge without steps or dots */ vec3 e=p+n*.06-cLiveAt; vec2 v=vec2(dot(e,cSR),dot(e,cSU))/${LIVE}.+.5; if(cIn(v,.02)){float k=(40.-dot(e,cSB)-.04)/80.,t=0.; vec2 w=g*${LIVE}./80.; for(int i=0;i<9;i++){ivec2 q=ivec2(i%3,i/3)-1; vec2 o=vec2(q)*${LIVE_PX > 700 ? '1.5' : '1.'}/${LIVE_PX}.; t+=float((2-abs(q.x))*(2-abs(q.y)))*texture(cLive,vec3(v+o,k+dot(o,w)));} s*=t/16.;}
#ifdef CGROW
 if(s<1.)s=mix(1.,s,cThere(p)); /* in full sun there is nothing to hold back: no read */
#endif
 return s;}
/* light of the sky on level ground */
vec3 cSkyAt(vec2 p,int slot){vec2 u=slot>=0?(p-cRect[max(slot,0)].xy)/cRect[max(slot,0)].zw:vec2(-1.); vec3 c; if(cIn(u,.004))c=textureLod(cGround,vec3(u,float(slot)),0.).rgb; else c=textureLod(cGroundW,(p-cRectW.xy)/cRectW.zw,0.).rgb; return c*c*2.;}
vec3 cMirror(vec3 d,float r,float layer){vec2 u=vec2(.5+atan(d.x,d.y)*.1591549,.5+asin(clamp(d.z,-1.,1.))*.3183099); vec3 x=textureLod(cEnv,vec3(u,layer),clamp(log2(1.+178.*r*r)-1.,0.,6.)).rgb; return x*x*6.;}
vec3 cHeaven(vec3 d){float t=max(d.z,0.); return t<.16?mix(cSky0,cSky1,t/.16):mix(cSky1,cSky2,min((t-.16)/.44,1.));}
vec3 cFilm(vec3 c){vec3 u=clamp((log2(max(c,1e-6))+10.)/14.5,0.,1.); return textureLod(cTone,u*.96875+.015625,0.).rgb;}
/* what metal in the open mirrors: the city, mixed with a warm soft studio light so that gold stays golden; downwards pale sunlit paving instead of the lane the picture was taken from */
/* gold paint: the mirrored city and a studio sky */ vec3 cGilt(vec3 e,vec3 q,vec3 V){float z=q.z, l=dot(q.xy,normalize(vec2(-V.y,V.x))); /* l: to the side, as the eye sees it: one long bright band, as from a sky between houses */ vec3 w=mix(vec3(1.30,1.18,.98),vec3(.26,.24,.20),smoothstep(.14,.74,z)); w=mix(vec3(.24,.21,.16),w,smoothstep(.0,.15,z)); w=mix(w,vec3(.62,.54,.42),smoothstep(-.04,-.40,z)); w+=vec3(.62,.54,.37)*smoothstep(.24,-.18,l)*smoothstep(-.75,-.20,l)*smoothstep(.05,.4,z); return mix(e*vec3(1.,.92,.76),w,.78);}
vec3 cWarm(vec3 e,vec3 R,vec3 I){e=mix(e,vec3(.44,.39,.33)*(I+cSunC*.3),smoothstep(0.,-.25,R.z)); vec3 w=mix(vec3(1.2,1.07,.90),vec3(.82,.77,.69),smoothstep(.12,.92,R.z)); w=mix(w,vec3(.66,.56,.45),smoothstep(-.05,-.5,R.z)); return mix(e,w,.7);}
/* colour of a surface: soft light I, sun s; r rough, m metal. mirror: what the reflection shows */
vec3 cShine(vec3 col,float r,float m,vec3 N,vec3 V,vec3 I,float s,vec4 env){vec3 L=cSB; float nl=max(dot(N,L),0.),a=r*r; vec3 F0=mix(vec3(.04),col,m),H=normalize(L+V); float nv=max(dot(N,V),.02),nh=max(dot(N,H),0.),vh=max(dot(V,H),0.),a2=max(a*a,.0006),dd=nh*nh*(a2-1.)+1.,D=a2/(3.14159*dd*dd),k=a*.5,G=1./(4.*(nl*(1.-k)+k)*(nv*(1.-k)+k)); vec3 F=F0+(1.-F0)*pow(1.-vh,5.),df=col*(1.-m);
 float oc=min(1.,dot(I,vec3(.6))+.12),q0=.0063+r*(1.8118-.9108*r+nv*(-4.4947+.2095*r+2.7507*nv))+nv*(2.7797+nv*(-1.889+.1002*nv)),q1=exp2(.4102+r*(-5.9717+.9113*r+nv*(12.429-16.8067*r+13.6462*nv))+nv*(-5.963+nv*(-9.4472-3.7184*nv))); vec3 S=clamp(F0*q0+q1,0.,1.); /* mirrored share of light from all sides, fitted to the measured law (rough faces mirror more at a flat angle) */ df*=1.-S.g*(1.-m)*step(.62,r); vec3 c=df*I+(df+3.14159*F*min(D*G,20.))*cSunC*nl*s;
 if(env.w>.5){float q=clamp(dot(I,vec3(.68)),0.,1.); c+=env.rgb*S*mix(oc,q*sqrt(q),smoothstep(.12,.35,r));} else {float up=reflect(-V,N).z*.5+.5; c+=mix(vec3(.32,.43,.60),mix(vec3(.36,.45,.58),vec3(1.12,1.12,1.2),s),smoothstep(.53,.78,up))*S.r*oc;} return c;}`
/** Corners of the city. one: everything that stands. many: repeated things, place looked up by draw and copy number. grow: the opening */
export const vert = (many: boolean, grow: boolean, draws: boolean): string => `#version 300 es
${many && draws ? '#extension GL_ANGLE_multi_draw : require\n' : ''}${HEAD}
layout(location=0) in uvec4 a; layout(location=1) in uvec4 b; layout(location=2) in vec4 c;
uniform mat4 cam; uniform vec4 org[${BLOCKS}],stp[${BLOCKS}]; uniform highp sampler2D groups,owners,places,pal; uniform highp usampler2D list; uniform float T,settleT,settleM; /* settleM 1: only what stood finished at second settleT (for the kept picture of the growing city); -1: only what did not; 0: everything */ ${many && !draws ? 'uniform int draw;' : ''}
uniform sampler2DArray cGround; uniform sampler2D cGroundW; uniform vec4 cRect[${SLOTS}],cRectW;
out vec3 wp; centroid out vec3 wn; flat out vec4 pa; flat out vec4 pb; centroid out vec3 irr; flat out ivec2 bl; /* slot, block */ 
bool cIn(vec2 u,float e){return all(greaterThan(u,vec2(e)))&&all(lessThan(u,vec2(1.-e)));}
float part(vec2 o,float order,float last){return clamp((T-o.x)/max(o.y,.001)*(last+2.)-abs(order),0.,1.);}
void main(){vec3 n=vec3(ivec3(b.xyz)-256*ivec3(greaterThan(b.xyz,uvec3(127u))))/127.; int m=int(b.w)*2,row=${many ? BLOCKS - 1 : 'int(a.w>>11)'}; pa=texelFetch(pal,ivec2(m,row),0); pb=texelFetch(pal,ivec2(m+1,row),0); /* every block has its own 256 colours */ float r=c.a; irr=c.rgb*c.rgb*2.; vec3 fac=vec3(1.);
${
  many
    ? `int dr=${draws ? 'gl_DrawID' : 'draw'}; int at=int(texelFetch(list,ivec2(dr&1023,dr>>10),0).r)+gl_InstanceID; int id=int(texelFetch(list,ivec2(at&1023,2+(at>>10)),0).r); ivec2 q=ivec2(id&1023,(id>>10)*3); vec4 A=texelFetch(places,q,0),B=texelFetch(places,q+ivec2(0,1),0),C=texelFetch(places,q+ivec2(0,2),0);
 vec3 p=(vec3(a.xyz)*stp[${BLOCKS - 1}].xyz+org[${BLOCKS - 1}].xyz)*A.w; int bk=int(C.w);
${grow ? ' vec2 o=texelFetch(owners,ivec2(int(C.y)&1023,int(C.y)>>10),0).xy; float o3=texelFetch(owners,ivec2(int(C.y)&1023,int(C.y)>>10),0).z,t=part(o,C.z,o3),e=t-1.; p*=t<=0.?0.:1.+2.2*e*e*e+1.2*e*e; if(settleM*(clamp((settleT-o.x)/max(o.y,.001)*(o3+2.)-abs(C.z),0.,1.)>=1.?1.:-1.)<0.)p*=0.;' : ''}
 wp=vec3(B.x*p.x-B.y*p.y,B.y*p.x+B.x*p.y,p.z)+A.xyz; wn=vec3(B.x*n.x-B.y*n.y,B.y*n.x+B.x*n.y,n.z); {vec3 q=vec3(B.zw,C.x); irr*=mix(floor(q)*.001,fract(q)*2.,clamp(n.z*.8+.3,0.,1.));} /* light of its sides, of its top */ r=fract(r+float(id)*.618); bl=ivec2(int(stp[bk].w),bk); pb.w=0.;`
    : `int bk=int(a.w>>11); vec3 p=vec3(a.xyz)*stp[bk].xyz+org[bk].xyz; bl=ivec2(int(stp[bk].w),bk); pb.w=dot(c.rgb,vec3(1.))==0.?1.:0.;
${grow ? ` int g=int(a.w&2047u); ivec2 q=ivec2(g&1023,bk*4+(g>>10)*2); vec4 A=texelFetch(groups,q,0),B=texelFetch(groups,q+ivec2(0,1),0); int ow=int(A.x); vec4 o=texelFetch(owners,ivec2(ow&1023,ow>>10),0); float t=part(o.xy,A.y,o.z),e=t-1.; if(settleM*(clamp((settleT-o.x)/max(o.y,.001)*(o.z+2.)-abs(A.y),0.,1.)>=1.?1.:-1.)<0.)t=0.; if(t<=0.){wp=p; wn=n; gl_Position=vec4(2.,2.,2.,1.); return;} /* not there yet */ if(A.y<0.){float s=t<=0.?0.:1.+2.2*e*e*e+1.2*e*e; vec3 v=vec3(B.xy,A.z); p=v+(p-v)*s;} else p.z=A.z+(p.z-A.z)*(1.+e*e*e);` : ''}
 wp=p; wn=n;`
}
 pa.rgb*=max(1.+pb.y*(clamp((r+.55)/.9-.72,-1.,1.)),pb.y<0.?.86:0.); /* water carries -1 here as its mark, not as a strength: with a high chance number a pond became black. .86 is the darkest the bay has */ gl_Position=cam*vec4(wp,1.);}`
export const frag = (grow: boolean): string => `#version 300 es
${grow ? '#define CGROW\n' : ''}${HEAD}
in vec3 wp; centroid in vec3 wn; flat in vec4 pa; flat in vec4 pb; centroid in vec3 irr; flat in ivec2 bl; uniform float wet; uniform float raw,panes; uniform samplerCube aCube; uniform vec3 aMid; uniform vec4 eye; /* place, or direction when w is 0 */ out vec4 o;
${LIGHT}
void main(){vec3 N=normalize(wn); vec3 dx=dFdx(wp),dy=dFdy(wp); if(dot(dx,dx)+dot(dy,dy)>.005){vec3 f=normalize(cross(dx,dy)); float d=dot(f,N); if(abs(d)<.93&&abs(d)>.3)N=d<0.?-f:f;} /* coarse levels: a flat face shows its own direction */ vec3 V=eye.w>.5?eye.xyz-wp:eye.xyz; float far=length(V); V/=far; if(!gl_FrontFacing&&dot(N,V)<0.)N=-N; vec3 col=pa.rgb,I=irr; float r=pa.w,m=pb.x;
 if(pb.w>.5){I=cSkyAt(wp.xy,bl.x);${grow ? ' I=cYet(I);' : ''} if(pb.y>0.){float q=texture(cNoise,wp.xy*.021).r+.5*texture(cNoise,wp.xy*.093).r; col*=1.+pb.y*(q-.75)*1.5;}}
 if(pb.y<0.){vec2 w=wp.xy*.05; vec2 a=texture(cNoise,w+cTime*vec2(.006,.004)).gb+texture(cNoise,w*2.3-cTime*vec2(.007,-.005)).gb-1.; if(eye.w>.5)a+=(texture(cNoise,w*vec2(6.1,6.7)+cTime*vec2(-.02,.013)).gb-.5)*4.*exp(-far*.006); N=normalize(N+vec3(a*(eye.w>.5?.10*exp(-far*.004):.05*wet),0.));}
 /* real branches: written as a choice between two values, both were worked out for every dot, the reads of the mirrored sky too */ float s=0.; if(dot(N,cSB)>0.)s=cSunAt(wp,N,pb.w,bl.x); vec3 R=reflect(-V,N); vec4 e=vec4(0.); if(r<.62)e=vec4(cMirror(R,r,float(bl.y)),1.); if(panes>0.&&raw<.5&&eye.w>.5&&r<.4&&m<.3&&pb.y>=0.&&abs(N.z)<.5){ /* windows near the road mirror the street as it is now */ float k=1.-smoothstep(35.,60.,distance(wp.xy,aMid.xy)); if(k>0.){ vec3 q=textureLod(aCube,R*14.+wp-aMid,1.6+r*5.).rgb; e.rgb=mix(e.rgb,q*q*6.,k*.85*panes); } } if(m>.3){e.rgb=pa.r>pa.b*2.2?cGilt(e.rgb,R,V):cWarm(e.rgb,R,I); if(N.z>.95&&wp.z<.3){e.rgb*=mix(.2,1.,s); I*=mix(.4,1.,s);} /* a manhole cover under a car mirrors its dark side */} if(pb.y<0.&&eye.w>.5){e.rgb=mix(e.rgb,vec3(.50,.38,.22),.9*smoothstep(.20,.03,R.z)); /* water far away mirrors the hills behind it */
  vec2 w=wp.xy*.05+cTime*vec2(.004,.003); float q=(texture(cNoise,w*1.7).g-.5)*exp(-far*.006)+(texture(cNoise,w*4.3).b-.5)*exp(-far*.012)+(texture(cNoise,w*.6).g-.5)*.7; e.rgb*=clamp(vec3(.83,.86,.88)*(1.+1.2*q),.4,1.25);} /* waves tilt towards and away from the eye */ vec3 c=cShine(col,r,m,N,V,I,s,e)+col*pb.z; if(pb.y<0.&&eye.w<=.5&&wp.z>0.){vec2 w=mat2(.8,.6,-.6,.8)*wp.xy*.03; float q=texture(cNoise,w*vec2(1.,3.)).g+.5*texture(cNoise,w*vec2(2.3,6.)).b; c+=vec3(.55,.75,.9)*.2*smoothstep(.62,1.05,q);} /* ponds from above: a few still gleams (still, for the picture is kept) */ o=vec4(raw>.5?sqrt(min(c/6.,vec3(1.))):cFilm(c),1.);}`
export const skyVert = `#version 300 es
out vec2 q; void main(){q=vec2(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.); gl_Position=vec4(q,1.,1.);}`
export const skyFrag = `#version 300 es
${HEAD}
in vec2 q; out vec4 o; uniform mat4 inv; uniform vec4 eye; uniform vec3 cSky0,cSky1,cSky2; uniform float raw; uniform sampler3D cTone; vec3 film(vec3 c){if(raw>.5)return sqrt(c/6.);vec3 u=clamp((log2(max(c,1e-6))+10.)/14.5,0.,1.); return textureLod(cTone,u*.96875+.015625,0.).rgb;}
void main(){vec4 a=inv*vec4(q,1.,1.); float t=max(normalize(a.xyz/a.w-eye.xyz).z,0.); o=vec4(film(t<.16?mix(cSky0,cSky1,t/.16):mix(cSky1,cSky2,min((t-.16)/.44,1.))),1.);}`
