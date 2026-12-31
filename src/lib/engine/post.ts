// Revelado: exposición, resplandor, rayos de sol, enfoque y grano, como una foto.
import * as THREE from 'three';
import type { Perfil } from './quality.ts';
import type { Uniforms } from './types.ts';
import type { World } from './world.ts';

const VERT = 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }';
// un solo píxel NaN o infinito contaminaría todo el resplandor
const BAD = 'varying vec2 vUv;\nbool bad(vec3 c){ return any(isnan(c)) || any(isinf(c)) || !(dot(c,c) < 1e9); }\n';
/** Un material de pantalla completa que recuerda el tipo de cada uno de sus uniformes. */
type Pass<T> = THREE.ShaderMaterial & { uniforms: T };
const pass = <T extends Record<string, THREE.IUniform>>(frag: string, uniforms: T) =>
  new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: BAD + frag, uniforms, depthTest: false, depthWrite: false }) as Pass<T>;
const u = <T>(value: T): THREE.IUniform<T> => ({ value });
const tex = () => u<THREE.Texture | null>(null);
const px = () => u(new THREE.Vector2());
const LEVELS = 6; // máximo de escalones del resplandor

const LIN = 'uniform float uNear,uFar; float lin(float z){ return uNear*uFar/(uFar-z*(uFar-uNear)); }\n';
const HF = { type: THREE.HalfFloatType, depthBuffer: false };
const target = () => new THREE.WebGLRenderTarget(4, 4, HF);

/** Los materiales de cada paso del revelado. */
function materials(U: Uniforms) {
  const nf = { uNear: u(0.04), uFar: u(4000) };
  return {
    nf,
    mFocus: pass(`${LIN} uniform sampler2D uD,uPrev; uniform float uK;
      void main(){ float d=1e4; for(int i=0;i<9;i++){ vec2 o=vec2(float(i%3)-1.,float(i/3)-1.)*.012; d=min(d,lin(texture(uD,vec2(.5,.5)+o).r)); }
      float p=texture(uPrev,vec2(.5)).r; float v=log2(clamp(d,.12,400.)); gl_FragColor=vec4(!(abs(p)<20.)||p==0.?v:mix(p,v,uK),0.,0.,1.); }`,
      { ...nf, uD: tex(), uPrev: tex(), uK: u(0.05) }),
    // desenfoque de lente: primero color + círculo de confusión, luego un disco en espiral áurea
    mPre: pass(`${LIN} uniform sampler2D uT,uD,uF; uniform float uAp;
      void main(){ float f=exp2(texture(uF,vec2(.5)).r), z=lin(texture(uD,vUv).r); vec3 c=texture(uT,vUv).rgb; if(bad(c)) c=vec3(0.);
        gl_FragColor=vec4(min(c,vec3(40.)), clamp(uAp*(z-f)/(z*f),-1.,1.)); }`,
      { ...nf, uT: tex(), uD: tex(), uF: tex(), uAp: u(0.02) }),
    mDof: pass(`uniform sampler2D uT; uniform vec2 uPx;
      void main(){ vec4 q0=texture(uT,vUv); float c=q0.a, R=13.; vec4 a=vec4(q0.rgb,1.); float m=abs(c);
        float n=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))*6.283;
        for(int i=1;i<N;i++){ float r=sqrt(float(i)/float(N)), t=float(i)*2.39996+n;
          vec4 q=texture(uT,vUv+vec2(cos(t),sin(t))*r*R*uPx); float s=q.a>c?min(abs(q.a),abs(c)*1.6):abs(q.a);
          float w=smoothstep(r-.14,r+.06,s); a+=vec4(q.rgb,1.)*w; m=max(m,w*s*step(q.a,c)); }
        gl_FragColor=vec4(a.rgb/a.a, m); }`, { uT: tex(), uPx: px() }),
    mDown: pass(`uniform sampler2D uT; uniform vec2 uPx; uniform float uFirst;
      vec3 s(vec2 o){ vec3 c=texture(uT,vUv+o*uPx).rgb; if(bad(c)) c=vec3(0.); if(uFirst>0.) c/=1.+max(c.r,max(c.g,c.b))*uFirst*.05; return c; }
      void main(){ gl_FragColor=vec4(s(vec2(0.))*.5+(s(vec2(1.))+s(vec2(-1.))+s(vec2(1.,-1.))+s(vec2(-1.,1.)))*.125,1.); }`,
      { uT: tex(), uPx: px(), uFirst: u(0) }),
    mUp: pass(`uniform sampler2D uT,uB; uniform vec2 uPx; 
      vec3 s(float x,float y){ return texture(uT,vUv+vec2(x,y)*uPx).rgb; }
      void main(){ vec3 c=s(0.,0.)*4.+2.*(s(1.,0.)+s(-1.,0.)+s(0.,1.)+s(0.,-1.))+s(1.,1.)+s(-1.,1.)+s(1.,-1.)+s(-1.,-1.);
      gl_FragColor=vec4(mix(texture(uB,vUv).rgb,c/16.,.62),1.); }`, { uT: tex(), uB: tex(), uPx: px() }),
    mRays: pass(`uniform sampler2D uT,uD; uniform vec2 uS; uniform float uExp;
      void main(){ vec2 d=(uS-vUv)/30.; vec2 p=vUv; vec3 a=vec3(0.); float w=1.;
        float n=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715)))); p+=d*n;
        for(int i=0;i<30;i++){ vec2 q=clamp(p,.001,.999); float k=step(.99999,texture(uD,q).r); vec3 c=texture(uT,q).rgb*k; a+=min(c,vec3(6./uExp))*w; w*=.955; p+=d; }
        gl_FragColor=vec4(a/30.,1.); }`, { uT: tex(), uD: tex(), uS: px(), uExp: u(1) }),
    mOut: pass(`uniform sampler2D uT,uDof,uBloom,uRays; uniform vec2 uPx; uniform float uDbg,uExp,uTime,uNight,uRay,uDofOn,uFade; 
      vec3 agx(vec3 v){
        const mat3 A=mat3(.842479062253094,.0423282422610123,.0423756549057051,.0784335999999992,.878468636469772,.0784336,.0792237451477643,.0791661274605434,.879142973793104);
        v=clamp((log2(max(A*v,1e-10))+12.47393)/(4.026069+12.47393),0.,1.);
        vec3 x2=v*v,x4=x2*x2; return 15.5*x4*x2-40.14*x4*v+31.96*x4-6.868*x2*v+.4298*x2+.1191*v-.00232; }
      vec3 agxOut(vec3 v){ const mat3 B=mat3(1.19687900512017,-.0528968517574562,-.0529716355144438,-.0980208811401368,1.15190312990417,-.0980434501171241,-.0990297440797205,-.0989611768448433,1.15107367264116); return B*v; }
      void main(){
        vec2 q=vUv-.5; vec3 c=texture(uT,vUv).rgb; bool nan0=bad(c); if(nan0) c=vec3(0.);
        // nitidez suave en lo enfocado
        vec3 b4=(texture(uT,vUv+uPx*vec2(1.,0.)).rgb+texture(uT,vUv-uPx*vec2(1.,0.)).rgb+texture(uT,vUv+uPx*vec2(0.,1.)).rgb+texture(uT,vUv-uPx*vec2(0.,1.)).rgb)*.25;
        vec3 sh=max(c+clamp((c-b4)*.16,-c*.12,c*.12),0.);
        c=sh; if(uDofOn>.5){ vec4 d=texture(uDof,vUv); c=mix(sh,d.rgb,smoothstep(.06,.24,d.a)); }
        vec3 bl=texture(uBloom,vUv).rgb; c=mix(c,bl,.055+.045*uNight);
        c+=texture(uRays,vUv).rgb*uRay;
        c*=uExp*(1.-dot(q,q)*.75);
        if(bad(c)) c=vec3(0.);
        c=agx(c);
        // revelado: contraste, saturación, sombras frías y luces cálidas
        float l=dot(c,vec3(.2126,.7152,.0722)); c=max(l+(c-l)*mix(1.34,1.18,uNight),0.);
        c=pow(c,vec3(1.06)); c*=mix(vec3(.985,1.,1.03),vec3(1.025,1.,.965),smoothstep(.1,.7,l));
        c=agxOut(c);
        float g=fract(sin(dot(gl_FragCoord.xy+fract(uTime)*91.,vec2(12.9898,78.233)))*43758.5453)-.5; c+=g*.018*(1.-l*.6);
        gl_FragColor=vec4(clamp(c,0.,1.)*uFade,1.); if(nan0&&uDbg>0.) gl_FragColor=vec4(1.,0.,1.,1.); }`,
      { uT: tex(), uDof: tex(), uBloom: tex(), uRays: tex(), uPx: px(), uExp: u(1), uTime: U.uTime, uNight: U.uNight, uRay: u(0), uDofOn: u(1), uFade: u(1), uDbg: u(0) }),
  };
}

export class Post {
  readonly quad = new THREE.Mesh<THREE.PlaneGeometry, THREE.Material>(new THREE.PlaneGeometry(2, 2));
  readonly cam = new THREE.OrthographicCamera();
  /** Donde se dibuja el mundo, con su profundidad. */
  readonly main = new THREE.WebGLRenderTarget(4, 4, { type: THREE.UnsignedInt101111Type, format: THREE.RGBFormat, samples: 2 });

  private readonly m: ReturnType<typeof materials>;
  private readonly pre = target();
  private readonly dof = target();
  private readonly rays = target();
  private readonly focus = [0, 1].map(() => new THREE.WebGLRenderTarget(1, 1, { ...HF, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }));
  private readonly mips = Array.from({ length: LEVELS }, target);
  private readonly ups = Array.from({ length: LEVELS - 1 }, target);
  private samples = 18; // del desenfoque de lente
  private dofOn = true;
  private raysOn = true;
  private levels = LEVELS;
  private w = 4;
  private h = 4;

  constructor(U: Uniforms) {
    this.quad.frustumCulled = false;
    this.main.depthTexture = new THREE.DepthTexture(4, 4, THREE.UnsignedIntType);
    this.m = materials(U);
    this.m.mDof.defines = { N: this.samples };
  }

  setQuality({ msaa, foco, lite, brillo }: Perfil): void {
    this.dofOn = !!foco;
    if (foco && foco !== this.samples) { this.samples = foco; this.m.mDof.defines = { N: foco }; this.m.mDof.needsUpdate = true; }
    this.raysOn = !lite;
    this.levels = brillo;
    if (this.main.samples !== msaa) { this.main.dispose(); this.main.samples = msaa; }
  }

  /** Materiales que usa el perfil actual, con el destino donde se pintan. */
  get used(): [THREE.ShaderMaterial, THREE.WebGLRenderTarget | null][] {
    const { mDown, mUp, mFocus, mPre, mDof, mRays, mOut } = this.m;
    const out: [THREE.ShaderMaterial, THREE.WebGLRenderTarget | null][] = [[mDown, this.mips[0]], [mUp, this.ups[0]]];
    if (this.dofOn) out.push([mFocus, this.focus[0]], [mPre, this.pre], [mDof, this.dof]);
    if (this.raysOn) out.push([mRays, this.rays]);
    out.push([mOut, null]);
    return out;
  }

  resize(w: number, h: number): void {
    this.w = w; this.h = h;
    this.main.setSize(w, h);
    // lo que el perfil no usa queda en 4 px: no gasta memoria
    for (const t of [this.pre, this.dof]) if (this.dofOn) t.setSize(w >> 1, h >> 1); else t.setSize(4, 4);
    if (this.raysOn) this.rays.setSize(w >> 2, h >> 2); else this.rays.setSize(4, 4);
    this.mips.forEach((m, i) => m.setSize(Math.max(2, w >> (i + 1)), Math.max(2, h >> (i + 1))));
    this.ups.forEach((m, i) => m.setSize(Math.max(2, w >> (i + 1)), Math.max(2, h >> (i + 1))));
  }

  private draw(r: THREE.WebGLRenderer, mat: THREE.Material, to: THREE.WebGLRenderTarget | null): void {
    this.quad.material = mat;
    r.setRenderTarget(to);
    r.render(this.quad, this.cam);
  }

  render(r: THREE.WebGLRenderer, world: World): void {
    const T = this.main.texture, D = this.main.depthTexture, cam = world.camera, M = this.m;
    M.nf.uNear.value = cam.near; M.nf.uFar.value = cam.far;
    if (this.dofOn) {
      const f = M.mFocus.uniforms;
      f.uD.value = D; f.uPrev.value = this.focus[1].texture;
      this.draw(r, M.mFocus, this.focus[0]);
      this.focus.reverse();
      const p = M.mPre.uniforms, d = M.mDof.uniforms;
      p.uT.value = T; p.uD.value = D; p.uF.value = this.focus[1].texture; p.uAp.value = world.aperture;
      this.draw(r, M.mPre, this.pre);
      d.uT.value = this.pre.texture; d.uPx.value.set(1 / (this.w >> 1), 1 / (this.h >> 1)).multiplyScalar(this.h / 1080);
      this.draw(r, M.mDof, this.dof);
    }
    const dn = M.mDown.uniforms;
    let src = this.main;
    this.mips.slice(0, this.levels).forEach((m, i) => {
      dn.uT.value = src.texture; dn.uPx.value.set(1 / src.width, 1 / src.height); dn.uFirst.value = i ? 0 : world.sky.exposure;
      this.draw(r, M.mDown, m);
      src = m;
    });
    const up = M.mUp.uniforms;
    for (let i = this.levels - 2; i >= 0; i--) {
      up.uT.value = src.texture; up.uB.value = this.mips[i].texture; up.uPx.value.set(1 / src.width, 1 / src.height);
      this.draw(r, M.mUp, this.ups[i]);
      src = this.ups[i];
    }
    const s = world.U.uSunDir.value.clone().multiplyScalar(1000).add(cam.position).project(cam);
    const facing = cam.getWorldDirection(new THREE.Vector3()).dot(world.U.uSunDir.value);
    const k = Math.max(0, Math.min(1, (facing - 0.25) / 0.5)) * Math.max(0, 1 - world.U.uSunDir.value.y * 1.6);
    const o = M.mOut.uniforms;
    o.uRay.value = 0;
    if (k > 0.01 && this.raysOn) {
      const q = M.mRays.uniforms;
      q.uT.value = this.mips[1].texture; q.uD.value = D; q.uS.value.set(s.x * 0.5 + 0.5, s.y * 0.5 + 0.5); q.uExp.value = world.sky.exposure;
      this.draw(r, M.mRays, this.rays);
      o.uRay.value = k * 0.16;
    }
    o.uT.value = T; o.uDof.value = this.dof.texture; o.uBloom.value = src.texture; o.uRays.value = this.rays.texture;
    o.uPx.value.set(1 / this.w, 1 / this.h); o.uExp.value = world.sky.exposure; o.uDofOn.value = this.dofOn ? 1 : 0;
    this.draw(r, M.mOut, null);
  }
}
