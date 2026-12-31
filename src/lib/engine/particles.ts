// Lo que flota: pétalos, polen a contraluz, luciérnagas y mariposas. Todo se calcula en el shader.
import * as THREE from 'three';
import { COMMON } from './glsl.ts';
import { mulberry } from './noise.ts';
import type { Uniforms } from './types.ts';

function quads(n: number, seed: number): THREE.InstancedBufferGeometry {
  const rng = mulberry(seed), g = new THREE.InstancedBufferGeometry(), a = new Float32Array(n * 4);
  for (let i = 0; i < a.length; i++) a[i] = rng();
  g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, -1, 1, 0, 1, 1, 0], 3));
  g.setIndex([0, 1, 2, 1, 3, 2]);
  g.setAttribute('iR', new THREE.InstancedBufferAttribute(a, 4));
  g.instanceCount = n;
  return g;
}
const add = (scene: THREE.Scene, geo: THREE.BufferGeometry, vertexShader: string, fragmentShader: string, uniforms: Uniforms, o: THREE.ShaderMaterialParameters = {}) => {
  const m = new THREE.Mesh(geo, new THREE.ShaderMaterial({ vertexShader, fragmentShader, uniforms, side: THREE.DoubleSide, ...o }));
  m.frustumCulled = false;
  scene.add(m);
  return m;
};

const WRAP = /* glsl */ `
${COMMON}
attribute vec4 iR;
vec3 wrap(vec3 v, vec3 box){ vec3 c = vec3(uCam.x,0.,uCam.z); vec3 q = iR.xyz*box + v; q.xz = mod(q.xz-c.xz+box.xz*.5, box.xz)-box.xz*.5+c.xz; q.y = mod(q.y,box.y); return q; }
mat3 rot(vec3 a){ vec3 c=cos(a),s=sin(a); return mat3(c.y*c.z,c.y*s.z,-s.y, s.x*s.y*c.z-c.x*s.z,s.x*s.y*s.z+c.x*c.z,s.x*c.y, c.x*s.y*c.z+s.x*s.z,c.x*s.y*s.z-s.x*c.z,c.x*c.y); }
`;

export function makeParticles(U: Uniforms, scene: THREE.Scene): void {
  // pétalos de cerezo; abundan bajo los árboles
  add(scene, quads(900, 5), /* glsl */ `${WRAP}
    varying vec2 vQ; varying vec3 vN,vW; varying float vR;
    void main(){
      float t=uTime, k=iR.w; vec3 v=vec3(WDIR.x*(.7+k*.6),-.32-.25*k,WDIR.y*(.7+k*.6))*t;
      v.xz+=vec2(sin(t*.9+k*50.),cos(t*.7+k*80.))*.35;
      vec3 p=wrap(v,vec3(34.,7.,34.)); float dt=1e9; for(int i=0;i<4;i++) dt=min(dt,distance(p.xz,uTrees[i].xz));
      float dens=mix(.16,1.,smoothstep(16.,4.,dt)); p.y+=ground(p.xz).x;
      float s=.0135*(.7+.6*k)*step(iR.x*.61+iR.z*.39,dens);
      mat3 R=rot(vec3(t*(1.2+k*2.),t*(.8+iR.x*1.7),k*6.)); vec3 q=vec3(position.xy*vec2(.8,1.),0.); q.z=dot(q.xy,q.xy)*.28; 
      vN=R*vec3(0.,0.,1.); vQ=position.xy; vR=k; vW=p+R*q*s; gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.);
    }`, /* glsl */ `${COMMON}
    varying vec2 vQ; varying vec3 vN,vW; varying float vR;
    void main(){ float w=.86*sqrt(max(0.,1.-vQ.y*vQ.y))*(.72+.28*vQ.y); if(abs(vQ.x)>w || vQ.y>.93-.22*exp(-vQ.x*vQ.x*40.)) discard;
      vec3 N=normalize(vN); if(!gl_FrontFacing)N=-N; vec3 V=normalize(uCam-vW); vec3 a=mix(S(.93,.52,.64),S(.99,.86,.90),smoothstep(-1.,.3,vQ.y)+vR*.2);
      float nl=dot(N,uSunDir); vec3 L=uSunCol*cloudShade(vW.xz)*treeShade(vW);
      gl_FragColor=vec4(applyFog(a*(L*(max(nl,0.)+.75*max(-nl,0.)*(1.+pow(max(dot(-V,uSunDir),0.),4.)))+ambient(N)),vW),1.); }`, U);

  // polen de día, luciérnagas de noche
  add(scene, quads(520, 9), /* glsl */ `${WRAP}
    varying vec2 vQ; varying vec3 vC;
    void main(){
      float t=uTime,k=iR.w,fly=step(k,.55); 
      vec3 v=mix(vec3(WDIR.x*.35,.03,WDIR.y*.35)*t+.3*sin(vec3(t*.7,t*.5,t*.6)+iR.xyz*40.), 1.1*sin(vec3(t*.31,t*.43,t*.27)*(.7+k)+iR.zxy*50.)+.25*sin(vec3(t*1.3,t*1.7,t*1.1)+iR.yzx*70.), fly*uNight);
      vec3 p=wrap(v,vec3(26.,mix(3.4,1.7,uNight*fly),26.)); p.y+=ground(p.xz).x+.15;
      float d=distance(p,uCam); vec3 V=(p-uCam)/d; float edge=smoothstep(13.,8.,length(p.xz-uCam.xz))*smoothstep(.35,.9,d);
      float bl=pow(max(0.,sin(t*(.5+k*1.6)+k*200.)),5.);
      float back=pow(max(dot(V,uSunDir),0.),7.);
      vec3 day=uSunCol*(.012+.55*back)*cloudShade(p.xz)*treeShade(p)*(1.-uNight), ngt=vec3(.72,1.,.22)*(.02+bl)*fly*uNight*5.*uCodeGain;
      vC=(day+ngt)*edge; float s=mix(.0042+.004*k,.045*fly,uNight); s=max(s,d*uPix*1.4);
      vQ=position.xy; vec4 e=viewMatrix*vec4(p,1.); e.xy+=position.xy*s; gl_Position=projectionMatrix*e;
    }`.replace('void main', 'uniform float uCodeGain;\n    void main'), /* glsl */ `varying vec2 vQ; varying vec3 vC;
    void main(){ float r=dot(vQ,vQ); if(r>1.) discard; gl_FragColor=vec4(vC*(exp(-r*5.)+3.*exp(-r*60.))*(1.-r),1.); }`, U,
    { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor });

  // mariposas
  const b = new THREE.InstancedBufferGeometry(), rng = mulberry(4), n = 16, r = new Float32Array(n * 4);
  for (let i = 0; i < r.length; i++) r[i] = rng();
  b.setAttribute('position', new THREE.Float32BufferAttribute([0, -1, 1, 1, -1, 1, 0, 1, 1, 1, 1, 1, 0, -1, -1, 1, -1, -1, 0, 1, -1, 1, 1, -1], 3));
  b.setIndex([0, 1, 2, 1, 3, 2, 4, 5, 6, 5, 7, 6]);
  b.setAttribute('iR', new THREE.InstancedBufferAttribute(r, 4));
  b.instanceCount = n;
  add(scene, b, /* glsl */ `${WRAP}
    varying vec2 vQ; varying vec3 vN,vW; varying float vR;
    vec3 path(float t){ float k=iR.w; return wrap(vec3(2.6*sin(t*.23+k*30.)+.9*sin(t*.81+k*70.), 0., 2.6*cos(t*.19+k*50.)+.9*cos(t*.67+k*20.)),vec3(22.,1.,22.)); }
    void main(){
      float t=uTime,k=iR.w; vec3 p=path(t), f=path(t+.12)-p; f.y=0.; f=normalize(f+1e-4); vec3 s=vec3(-f.z,0.,f.x);
      float glide=smoothstep(.3,.8,sin(t*.9+k*40.)); float a=mix(.25+1.15*sin(t*(17.+k*6.)+k*9.),.5,glide*.8);
      p.y=ground(p.xz).x+.75+.3*sin(t*.7+k*60.)+.14*sin(t*2.1+k*33.)+iR.y*.35;
      float z=.036*(.8+.5*iR.x)*(1.-uNight); vec3 side=s*position.z*cos(a)+vec3(0.,1.,0.)*sin(a);
      vW=p+(side*position.x+f*position.y*.95)*z; vN=normalize(cross(f,side))*position.z; vQ=position.xy; vR=k; gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.);
    }`, /* glsl */ `${COMMON}
    varying vec2 vQ; varying vec3 vN,vW; varying float vR;
    void main(){ vec2 q=vQ; float a=length((q-vec2(.46,.34))*mat2(.85,.52,-.52,.85)*vec2(1./.60,1./.40)), b=length((q-vec2(.36,-.42))/vec2(.38,.46)); float m=min(a,b); 
      if(m>1.&&q.x>.05) discard; vec3 N=normalize(vN); if(!gl_FrontFacing)N=-N; vec3 V=normalize(uCam-vW);
      vec3 base=vR<.35?S(.95,.52,.10):(vR<.65?S(.32,.52,.92):S(.96,.93,.82)); float vein=abs(sin(atan(q.y,q.x)*11.));
      vec3 c=mix(base,base*.55,smoothstep(.2,.0,vein)*.6); c=mix(c,S(.09,.06,.05),smoothstep(.72,.86,m)); c=mix(c,vec3(.8),step(m,.95)*step(.86,m)*step(.6,sin(atan(q.y-.1,q.x-.4)*16.)));
      if(q.x<.06) c=S(.12,.09,.07);
      float nl=dot(N,uSunDir); vec3 L=uSunCol*cloudShade(vW.xz)*treeShade(vW); gl_FragColor=vec4(applyFog(c*(L*(max(nl,0.)+.8*max(-nl,0.))+ambient(N)),vW),1.); }`, U);
}
