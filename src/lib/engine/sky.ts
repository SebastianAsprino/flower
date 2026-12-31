// Atmósfera: dispersión de Rayleigh, Mie y ozono integrada sobre la curvatura del planeta.
// El mismo cálculo corre en la GPU (cielo y niebla) y en la CPU (color del sol y luz ambiente).
import * as THREE from 'three';
import { COMMON } from './glsl.ts';
import type { Uniforms } from './types.ts';

const E_SUN = 20, RG = 6360, RT = 6460;
const BR = [5.802e-3, 13.558e-3, 33.1e-3], BMS = 3.996e-3, BME = 4.44e-3, BO = [0.65e-3, 1.881e-3, 0.085e-3];
const V3 = THREE.Vector3;
type RGB = [r: number, g: number, b: number];

const exitDist = (r: number, mu: number, R: number) => -r * mu + Math.sqrt(Math.max(0, r * r * (mu * mu - 1) + R * R));
const hitsGround = (r: number, mu: number) => mu < 0 && r * r * (mu * mu - 1) + RG * RG >= 0;

function tau(r: number, mu: number, n = 10): RGB {
  const D = exitDist(r, mu, RT), o: RGB = [0, 0, 0];
  for (let i = 0; i < n; i++) {
    const a = (i / n) ** 2, b = ((i + 1) / n) ** 2, t = ((a + b) / 2) * D, dt = (b - a) * D;
    const h = Math.sqrt(r * r + t * t + 2 * r * t * mu) - RG;
    const dr = Math.exp(-h / 8), dm = Math.exp(-h / 1.2), dz = Math.max(0, 1 - Math.abs(h - 25) / 15);
    for (let c = 0; c < 3; c++) o[c] += dt * (BR[c] * dr + BME * dm + BO[c] * dz);
  }
  return o;
}
function sunT(r: number, mu: number): RGB {
  if (hitsGround(r, mu)) return [0, 0, 0];
  const [x, y, z] = tau(r, mu);
  return [Math.exp(-x), Math.exp(-y), Math.exp(-z)];
}
function radiance(d: THREE.Vector3, s: THREE.Vector3, E: number): THREE.Vector3 {
  const r0 = RG + 0.05, mu = Math.max(d.y, 0.01), D = exitDist(r0, mu, RT), n = 14, c = d.dot(s);
  const pr = (3 / (16 * Math.PI)) * (1 + c * c), g = 0.76;
  const pm = ((3 / (8 * Math.PI)) * (1 - g * g) * (1 + c * c)) / ((2 + g * g) * Math.pow(1 + g * g - 2 * g * c, 1.5));
  const od: RGB = [0, 0, 0], L: RGB = [0, 0, 0];
  for (let i = 0; i < n; i++) {
    const a = (i / n) ** 2, b = ((i + 1) / n) ** 2, t = ((a + b) / 2) * D, dt = (b - a) * D;
    const r = Math.sqrt(r0 * r0 + t * t + 2 * r0 * t * mu), h = r - RG;
    const dr = Math.exp(-h / 8), dm = Math.exp(-h / 1.2), dz = Math.max(0, 1 - Math.abs(h - 25) / 15);
    const T = sunT(r, (r0 * s.y + t * c) / r);
    const soft = Math.min(1, Math.max(0, (s.y + 0.16) / 0.2));
    for (let k = 0; k < 3; k++) {
      const e = dt * (BR[k] * dr + BME * dm + BO[k] * dz), Tv = Math.exp(-od[k] - e / 2);
      L[k] += E * Tv * dt * (BR[k] * dr * (pr * T[k] + 0.028 * soft * soft) + BMS * dm * (pm * T[k] + 0.02 * soft * soft));
      od[k] += e;
    }
  }
  return new V3(...L);
}

const LUT_FRAG = /* glsl */ `
varying vec2 vUv; uniform vec3 uSun, uMoon; uniform float uMoonE;
#define PI 3.14159265
const float RG=6360., RT=6460.;
const vec3 BR=vec3(5.802e-3,13.558e-3,33.1e-3), BO=vec3(.65e-3,1.881e-3,.085e-3); const float BMS=3.996e-3, BME=4.44e-3;
float ex(float r,float mu,float R){ return -r*mu+sqrt(max(0.,r*r*(mu*mu-1.)+R*R)); }
vec3 dens(float h){ return vec3(exp(-h/8.),exp(-h/1.2),max(0.,1.-abs(h-25.)/15.)); }
vec3 sunT(float r,float mu){
  if(mu<0.&&r*r*(mu*mu-1.)+RG*RG>=0.) return vec3(0.);
  float D=ex(r,mu,RT); vec3 o=vec3(0.);
  for(int i=0;i<10;i++){ float a=float(i)/10.,b=float(i+1)/10.; a*=a;b*=b; float t=(a+b)*.5*D; vec3 d=dens(sqrt(r*r+t*t+2.*r*t*mu)-RG);
    o+=(b-a)*D*(BR*d.x+BME*d.y+BO*d.z); }
  return exp(-o);
}
vec3 sky(vec3 d, vec3 s, float E){
  float r0=RG+.05, mu=max(d.y,.002), D=ex(r0,mu,RT), c=dot(d,s), g=.76;
  float pr=3./(16.*PI)*(1.+c*c), pm=3./(8.*PI)*(1.-g*g)*(1.+c*c)/((2.+g*g)*pow(1.+g*g-2.*g*c,1.5));
  vec3 od=vec3(0.),L=vec3(0.); float soft=clamp((s.y+.16)/.2,0.,1.); soft*=soft;
  for(int i=0;i<22;i++){ float a=float(i)/22.,b=float(i+1)/22.; a*=a;b*=b; float t=(a+b)*.5*D, dt=(b-a)*D;
    float r=sqrt(r0*r0+t*t+2.*r0*t*mu); vec3 q=dens(r-RG); vec3 T=sunT(r,(r0*s.y+t*c)/r);
    vec3 e=dt*(BR*q.x+BME*q.y+BO*q.z), Tv=exp(-od-e*.5);
    L+=E*Tv*dt*(BR*q.x*(pr*T+.028*soft)+BMS*q.y*(pm*T+.02*soft)); od+=e; }
  return L;
}
void main(){
  float az=(vUv.x-.5)*2.*PI, q=vUv.y*2.-1., el=sign(q)*q*q*PI*.5;
  vec3 d=vec3(cos(az)*cos(el),sin(el),sin(az)*cos(el));
  vec3 c = sky(d,uSun,20.) + sky(d,uMoon,uMoonE)*vec3(.62,.80,1.25) + vec3(.0011,.0016,.0030);
  gl_FragColor=vec4(c,1.);
}`;

const SKY_FRAG = /* glsl */ `
${COMMON}
uniform vec3 uSunReal, uMoonReal; uniform float uCloud, uMoonGlow, uCodeGain;
varying vec3 vD;
float ridge(float az, float f, float s){
  float n = texture(uNoise, vec2(az*f, s)).r*.62 + texture(uNoise, vec2(az*f*3.7, s+.31)).g*.28 + texture(uNoise, vec2(az*f*13., s+.77)).r*.10;
  return n;
}
float crater(vec2 p, float n){
  vec2 q=p*n, i=floor(q); float h=0.;
  for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){
    vec2 c=i+vec2(x,y); float a=h21(c+n*3.1), b=h21(c*1.7+n), k=h21(c*2.3+n+9.);
    if(k<.35) continue; float R=mix(.10,.44,a*a); float d=length(q-c-.2-.6*vec2(a,b))/R;
    h += (smoothstep(1.3,1.,d)*smoothstep(.72,1.,d)*.7 - smoothstep(.95,.55,d)*.55)*R;
  }
  return h/n*5.;
}
float moonH(vec2 p){ return crater(p+3.1,2.6)*.10+crater(p+7.7,5.5)*.11; }
float cloudD(vec2 p){
  vec2 w = WDIR*uTime*.0016;
  float a = textureLod(uNoise, p*.115+w, 0.).r, b = textureLod(uNoise, p*.41+w*1.7, 0.).g, c = textureLod(uNoise, p*1.35+w*2.6, 0.).r;
  return a*.62+b*.27+c*.16;
}
void main(){
  vec3 d = normalize(vD);
  float az = atan(d.z,d.x)/(2.*PI)+.5;
  vec3 c = skyLUT(vec3(d.x,max(d.y,.004),d.z));
  float up = smoothstep(-.01,.12,d.y);
  // estrellas y vía láctea
  if(uNight>.01 && d.y>0.){
    vec3 st=vec3(0.);
    for(int k=0;k<2;k++){
      float g = k==0?95.:190.; vec3 a=abs(d), q=d/max(a.x,max(a.y,a.z)); float face=a.x>a.y&&a.x>a.z?1.:(a.y>a.z?2.:3.);
      vec2 uv=(face<1.5?q.yz:(face<2.5?q.xz:q.xy))*g; vec2 id=floor(uv); float r=h21(id+face*131.+float(k)*17.);
      if(r>.93){ vec2 o=vec2(h21(id+3.),h21(id+8.))*.6+.2; float m=pow((r-.93)/.07,5.)*2.2+.10;
        float s=exp(-dot(fract(uv)-o,fract(uv)-o)*(k==0?70.:34.)); float tw=.75+.25*sin(uTime*(2.+r*9.)+r*800.);
        st+=s*m*tw*mix(vec3(1.,.82,.66),vec3(.72,.84,1.2),h21(id+21.)); }
    }
    vec3 ax=normalize(vec3(.35,.5,.79)); float b=dot(d,ax);
    vec2 mp=vec2(atan(dot(d,normalize(cross(ax,vec3(0,1,0)))),dot(d,cross(ax,normalize(cross(ax,vec3(0,1,0)))))), b);
    float mw=exp(-b*b*22.)*(.25+1.1*pow(textureLod(uNoise,mp*vec2(.32,.55),0.).r,2.))*smoothstep(.75,.3,textureLod(uNoise,mp*vec2(.5,1.6)+.4,0.).g*exp(-b*b*90.)+.1);
    c += (st*.30 + vec3(.55,.62,.95)*mw*.030)*uNight*up;
  }
  // sol
  float cs = dot(d,uSunReal);
  c += uSunCol*(smoothstep(.99990,.99997,cs)*60. + pow(max(cs,0.),900.)*.8)*step(.0,uSunReal.y+.03)*(1.-uNight)*smoothstep(-.005,.01,d.y);
  // luna
  float cm = dot(d,uMoonReal);
  if(uMoonGlow>.001){
    float R=.036;
    c += vec3(.62,.75,1.)*uMoonGlow*(pow(max(cm,0.),1400.)*.10+pow(max(cm,0.),90.)*.012);
    if(cm>cos(R*1.05)){
      vec3 mx=normalize(cross(uMoonReal,vec3(0.,1.,0.))), my=cross(mx,uMoonReal);
      vec2 p=vec2(dot(d,mx),dot(d,my))/sin(R); float r2=dot(p,p); float e=fwidth(p.x)*1.5;
      float m=smoothstep(1.+e,1.-e,sqrt(r2));
      vec3 n=vec3(p,sqrt(max(0.,1.-r2))); vec2 sp=p/(1.+n.z)*1.7;
      float mar=textureLod(uNoise,sp*.17+vec2(.31,.62),0.).r*.75+textureLod(uNoise,sp*.6+.2,0.).g*.25;
      float alb=mix(.42,1.,smoothstep(.40,.60,mar))*(.86+.25*textureLod(uNoise,sp*1.9,0.).r);
      vec2 h=vec2(.012,0.); float h0=moonH(sp); vec2 gr=vec2(moonH(sp+h.xy)-h0,moonH(sp+h.yx)-h0)/h.x;
      float l=clamp(.86+dot(gr,vec2(.55,.45)),.45,1.35)*(.70+.30*n.z);
      c = mix(c, vec3(1.,.96,.88)*alb*l*.60*uMoonGlow, m*up);
    }
  }
  // nubes
  if(d.y>.0){
    vec2 p = d.xz/(d.y+.10)*1.15; float D=cloudD(p)-.07*uNight;
    float lo=mix(.66,.40,uCloud), k=smoothstep(lo,lo+.20,D)*smoothstep(.0,.16,d.y);
    vec2 sd=normalize(uSunDir.xz+1e-3)*.22/(uSunDir.y+.35); float D2=cloudD(p+sd);
    float lit=exp(-max(0.,(D2-lo)*5.2))*(.55+.45*exp(-k*1.4)); float ph=max(dot(d,uSunDir),0.);
    float sc=mix(1.,.16,uNight), disc=uMoonGlow*smoothstep(.0009,.0004,1.-cm);
    vec3 cl=uSunCol*sc*(.16+.36*lit+1.9*pow(ph,10.)*lit*(1.-k*.75))+uAmbSky*(.62+.25*(1.-k))*mix(1.,.55,uNight)+c*.25;
    // cirros altos
    vec2 cp=d.xz/(d.y+.22); float ci=textureLod(uNoise,vec2(dot(cp,WDIR)*.10,dot(cp,vec2(-WDIR.y,WDIR.x))*.42)+uTime*.0004,0.).r;
    float cik=smoothstep(.50,.90,ci)*.42*smoothstep(.02,.25,d.y);
    c = mix(c, uSunCol*sc*(.22+.8*pow(ph,6.))+uAmbSky*.5+c*.35, cik*(.35+.65*uCloud)*(1.-disc)*mix(1.,.45,uNight));
    c = mix(c, cl, k*.88*(1.-disc*.75));
  }
  // cordillera
  float a2=az*1.; vec3 hz=skyLUT(normalize(vec3(d.x,.035,d.z)));
  for(int i=0;i<3;i++){
    float fi=float(i); float hgt=(ridge(a2,3.-fi*0.,.13+fi*.29)-.28)*(.150-.040*fi)+.012-.004*fi;
    float e=fwidth(d.y)*1.; float m=smoothstep(hgt+e,hgt-e,d.y);
    vec3 rock=(S(.20,.27,.22)*(uAmbSky*.9+uSunCol*.10)); c=mix(c,mix(hz,rock,.20+.21*fi)*mix(1.,.94,fi*.5),m);
  }
  if(uCode.w>.01){ float k=uCode.w*smoothstep(60.,130.,uCode.z);
    float t=texture(uCodeTex,vec2(az*7.,asin(d.y)*1.9)).r; c=mix(c,c*.10+vec3(.10,.5,.28)*t*uCodeGain*.09*smoothstep(0.,.25,d.y),k*.93); }
  gl_FragColor=vec4(c,1.);
}`;

const smooth = THREE.MathUtils.smoothstep, lerp = THREE.MathUtils.lerp;

export class Sky {
  exposure = 1;

  private readonly rt = new THREE.WebGLRenderTarget(256, 128, { type: THREE.HalfFloatType, depthBuffer: false });
  private readonly u = {
    uSunReal: { value: new V3(0, 1, 0) }, uMoonReal: { value: new V3(0, 1, 0) },
    uCloud: { value: 0.45 }, uMoonGlow: { value: 0 },
  };
  private readonly uMoonE = { value: 0 };
  private readonly quad: THREE.Mesh;
  private readonly cam = new THREE.OrthographicCamera();
  private hour = -1;

  constructor(private readonly U: Uniforms, scene: THREE.Scene) {
    this.rt.texture.wrapS = THREE.RepeatWrapping;
    U.uSky.value = this.rt.texture;
    const lut = new THREE.ShaderMaterial({
      vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }',
      fragmentShader: LUT_FRAG, depthTest: false, depthWrite: false,
      uniforms: { uSun: this.u.uSunReal, uMoon: this.u.uMoonReal, uMoonE: this.uMoonE },
    });
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), lut);
    this.quad.frustumCulled = false;
    const dome = new THREE.Mesh(
      new THREE.PlaneGeometry(2, 2),
      new THREE.ShaderMaterial({
        vertexShader: `varying vec3 vD; void main(){ vec4 p=vec4(position.xy,1.,1.);
          vec3 v=vec3(position.x/projectionMatrix[0][0], position.y/projectionMatrix[1][1], -1.);
          vD=transpose(mat3(viewMatrix))*v; gl_Position=vec4(position.xy,.999999,1.); }`,
        fragmentShader: SKY_FRAG, depthWrite: false, uniforms: Object.assign(this.u, U),
      }),
    );
    dome.frustumCulled = false;
    dome.renderOrder = 10; // al final: solo pinta donde no hay nada
    scene.add(dome);
  }

  /** hora 0–24. El sol se pone hacia -x, donde está el árbol grande. */
  set(hour: number, renderer: THREE.WebGLRenderer): void {
    if (Math.abs(hour - this.hour) < 1e-4) return;
    this.hour = hour;
    const U = this.U, a = ((hour - 6) / 12) * Math.PI;
    const sun = this.u.uSunReal.value.set(Math.cos(a), Math.sin(a) * 0.86, 0.44 + 0.10 * Math.sin(a)).normalize();
    // la luna cruza despacio por encima del árbol
    const mh = ((hour - 21.4 + 36) % 24) - 12;
    const maz = Math.PI + 0.24 + mh * 0.16, mel = 0.33 + mh * 0.055 - Math.abs(mh) ** 2 * 0.007;
    const moon = this.u.uMoonReal.value.set(Math.cos(maz) * Math.cos(mel), Math.sin(mel), Math.sin(maz) * Math.cos(mel)).normalize();

    const day = smooth(sun.y, -0.10, 0.02), night = 1 - smooth(sun.y, -0.24, -0.06);
    const moonE = 0.5 * night * smooth(moon.y, -0.02, 0.1);
    this.uMoonE.value = moonE;
    U.uNight.value = night;
    this.u.uMoonGlow.value = night * smooth(moon.y, -0.03, 0.05);

    const sT = sunT(RG + 0.05, Math.max(sun.y, 0.012)), dir = U.uSunDir.value, col = U.uSunCol.value;
    const sunK = smooth(sun.y, -0.035, 0.03) * E_SUN / Math.PI;
    if (sunK > 0.0001 || night < 0.02) {
      dir.copy(sun); dir.y = Math.max(dir.y, 0.035); dir.normalize();
      col.set(sT[0], sT[1], sT[2]).multiplyScalar(sunK * 1.15);
    } else {
      const mT = sunT(RG + 0.05, Math.max(moon.y, 0.03));
      dir.copy(moon); dir.y = Math.max(dir.y, 0.06); dir.normalize();
      col.set(mT[0] * 0.70, mT[1] * 0.86, mT[2] * 1.2).multiplyScalar((moonE * 5.5) / Math.PI);
    }

    const at = (x: number, y: number, z: number) => {
      const d = new V3(x, y, z).normalize();
      return radiance(d, sun, E_SUN).add(radiance(d, moon, moonE).multiply(new V3(0.62, 0.8, 1.25))).add(new V3(0.0011, 0.0016, 0.003));
    };
    const top = at(0, 1, 0.01), s1 = at(sun.x, 0.3, sun.z), s2 = at(-sun.x, 0.35, -sun.z), s3 = at(-sun.z, 0.4, sun.x);
    U.uAmbSky.value.copy(top).add(s1.clone().multiplyScalar(0.55)).add(s2).add(s3).multiplyScalar(0.40);
    U.uAmbSun.value.copy(s1).sub(s2).multiplyScalar(0.34).max(new V3());
    const amb = U.uAmbSky.value;
    U.uAmbGround.value.copy(amb).multiplyScalar(0.55).add(col.clone().multiplyScalar(0.5 * Math.max(0.1, dir.y))).multiply(new V3(0.16, 0.19, 0.075));

    const lum = (c: THREE.Vector3) => c.x * 0.2126 + c.y * 0.7152 + c.z * 0.0722;
    const L = lum(amb) * 0.55 + lum(col) * (0.10 + 0.25 * dir.y);
    this.exposure = (0.47 / Math.pow(L + 0.004, 0.66)) * lerp(1, 0.92, night);
    U.uFog.value = lerp(0.0011, 0.0019, 1 - day);
    U.uMist.value = 0.55 * Math.exp(-(((hour - 6.6) / 1.5) ** 2)) + 0.28 * night + 0.07;
    U.uCloudSh.value = 0.75;
    U.uCodeGain.value = 0.85 / this.exposure;

    const prev = renderer.getRenderTarget();
    renderer.setRenderTarget(this.rt);
    renderer.render(this.quad, this.cam);
    renderer.setRenderTarget(prev);
  }
}
