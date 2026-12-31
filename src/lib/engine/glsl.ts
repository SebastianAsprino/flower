// GLSL compartido por todo el mundo: viento, atmósfera, sombras y luz.
export const COMMON = /* glsl */ `
uniform float uTime, uWind, uFog, uMist, uCloudSh, uNight, uPix;
uniform vec3 uCam, uPlayer, uSunDir, uSunCol, uAmbSky, uAmbSun, uAmbGround;
uniform vec4 uStage; // xy grupo más cercano, z golpe del bombo, w alcance
uniform vec4 uCode; // xy centro, z radio, w cantidad
uniform vec4 uReach; // según el perfil: alcance del pasto, de las flores, grosor de brizna y alcance de sombras
uniform vec4 uTrees[4];
uniform sampler2D uNoise, uSky, uHeight, uField, uTint, uCodeTex;
uniform highp sampler2DShadow uShadow;
uniform mat4 uShadowMat;
const vec2 WDIR = vec2(0.86, 0.51);
#define TILE 512.0
#define PI 3.14159265

vec3 S(float r, float g, float b){ return pow(vec3(r,g,b), vec3(2.2)); }
float h11(float p){ p = fract(p*.1031); p *= p+33.33; return fract(p*(p+p)); }
float h21(vec2 p){ vec3 q = fract(vec3(p.xyx)*.1031); q += dot(q, q.yzx+33.33); return fract((q.x+q.y)*q.z); }

vec4 ground(vec2 p){ return textureLod(uHeight, (p+0.5)/TILE, 0.0); }

// ráfagas que cruzan el campo + temblor local
vec2 windAt(vec2 p, float seed){
  float g = textureLod(uNoise, p/70.0 - WDIR*uTime*0.055, 0.0).r;
  float g2 = textureLod(uNoise, p/19.0 - WDIR*uTime*0.12, 0.0).g;
  float a = (0.10 + 1.25*smoothstep(0.35,0.85,g))*(0.55+0.9*g2);
  float f = sin(uTime*(3.1+seed*2.3)+seed*40.0+p.x*1.7)*0.09*(0.4+a);
  return (WDIR*a + vec2(-WDIR.y,WDIR.x)*f)*uWind;
}
vec2 pushAt(vec2 p, float y){
  vec2 d = p - uPlayer.xz; float l = length(d)+1e-4;
  return d/l*smoothstep(0.75,0.1,l)*0.55*smoothstep(2.2,1.2,uPlayer.y-y);
}

vec2 skyUV(vec3 d){
  float e = asin(clamp(d.y,-1.,1.))/(PI*.5);
  return vec2(atan(d.z,d.x)/(2.*PI)+.5, .5+.5*sign(e)*sqrt(abs(e)));
}
vec3 skyLUT(vec3 d){ return textureLod(uSky, skyUV(d), 0.0).rgb; }

vec3 applyFog(vec3 c, vec3 wp){
  vec3 v = wp-uCam; float d = length(v); v /= d;
  float low = exp(-max(wp.y+2.5,0.)*.32);
  float m = d*uFog + uMist*low*(1.-exp(-d*.03));
  float f = 1.-exp(-m);
  vec3 fc = skyLUT(normalize(vec3(v.x, max(v.y,0.)+.035, v.z)));
  return mix(c, fc*.92, f);
}

float cloudShade(vec2 p){
  float n = textureLod(uNoise, p/460. + uTime*vec2(.0020,.0008), 0.).r;
  return mix(1., mix(.3,1.,smoothstep(.62,.46,n)), uCloudSh);
}
float treeShade(vec3 p){
  float s = 1.;
  #ifdef LITE
  for(int i=0;i<1;i++){ // el más cercano
  #else
  for(int i=0;i<4;i++){
  #endif
    vec3 c = uTrees[i].xyz-p; float r = uTrees[i].w;
    float t = dot(c,uSunDir); if(t<0.) continue;
    float d = length(c-uSunDir*t);
    s *= mix(1., .16, smoothstep(r*1.05, r*.5, d));
  }
  return s;
}
#ifdef LITE
float mapShadow(vec3 p, float bias){ return 1.; }
float mapShadow1(vec3 p, float bias){ return 1.; }
#else
float mapShadow(vec3 p, float bias){
  vec3 q = (uShadowMat*vec4(p,1.)).xyz;
  vec2 e = abs(q.xy-.5);
  float k = smoothstep(.5,.42,max(e.x,e.y));
  if(k<=0.||q.z>1.) return 1.;
  float s = 0.; float o = .75/float(textureSize(uShadow,0).x);
  s += textureLod(uShadow, vec3(q.xy+vec2(-o,-o),q.z-bias),0.);
  s += textureLod(uShadow, vec3(q.xy+vec2( o,-o),q.z-bias),0.);
  s += textureLod(uShadow, vec3(q.xy+vec2(-o, o),q.z-bias),0.);
  s += textureLod(uShadow, vec3(q.xy+vec2( o, o),q.z-bias),0.);
  return mix(1., s*.25, k);
}
float mapShadow1(vec3 p, float bias){
  vec3 q = (uShadowMat*vec4(p,1.)).xyz; vec2 e = abs(q.xy-.5);
  float k = smoothstep(.5,.42,max(e.x,e.y));
  if(k<=0.||q.z>1.) return 1.;
  return mix(1., textureLod(uShadow, vec3(q.xy,q.z-bias),0.), k);
}
#endif
vec3 ambient(vec3 n){
  return mix(uAmbGround,uAmbSky,n.y*.5+.5) + uAmbSun*max(0.,dot(n,normalize(vec3(uSunDir.x,.25,uSunDir.z))));
}
float ggx(vec3 N, vec3 V, vec3 L, float r){
  vec3 H = normalize(V+L); float a=r*r, nh=max(dot(N,H),0.), d=nh*nh*(a*a-1.)+1.;
  float f = .04+.96*pow(1.-max(dot(V,H),0.),5.);
  return a*a/(d*d)*f*.25*max(dot(N,L),0.);
}

// modo código: las superficies se vuelven texto de su propio código fuente
float codeAmt(vec3 wp){
  if(uCode.w<=0.) return 0.;
  float d = distance(wp.xz,uCode.xy) + (textureLod(uNoise,wp.xz/9.,0.).r-.5)*3.;
  return uCode.w*smoothstep(uCode.z, uCode.z-1.2, d);
}
float codeEdge(vec3 wp){
  if(uCode.w<=0.) return 0.;
  float d = distance(wp.xz,uCode.xy) + (textureLod(uNoise,wp.xz/9.,0.).r-.5)*3.;
  return exp(-abs(d-uCode.z)*2.2)*step(.01,uCode.z)*step(uCode.z,130.);
}
`;
