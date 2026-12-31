// Terreno infinito: una malla que acompaña a la cámara, densa cerca y amplia en el horizonte.
import * as THREE from 'three';
import { COMMON } from './glsl.ts';
import { GRASS_COLOR } from './grass.ts';
import type { Uniforms } from './types.ts';

const VERT = /* glsl */ `
${COMMON}
varying vec3 vW;
void main(){
  vec2 q = position.xz; float r = max(abs(q.x),abs(q.y));
  vec2 w = q*(26.*r*.55 + 1500.*pow(r,4.5) + 14.) ;
  float near = step(r,.55);
  vec2 c = floor(uCam.xz/2.)*2.;
  w += c;
  float h = ground(w).x;
  vW = vec3(w.x, h, w.y);
  gl_Position = projectionMatrix*viewMatrix*vec4(vW,1.);
}`;

const FRAG = /* glsl */ `
${COMMON}
${GRASS_COLOR}
uniform float uCodeGain;
varying vec3 vW;
void main(){
  vec2 w = vW.xz; float dist = distance(vW,uCam);
  vec3 V = normalize(uCam-vW);
  vec3 N = normalize(ground(w).yzw);
  vec4 f = texture(uField, w/TILE), ti = texture(uTint, (w+1.)/TILE);
  vec4 n1 = texture(uNoise, w/2.3), n2 = texture(uNoise, w/37.), n3 = texture(uNoise, w/11.);
  // a distancia, otra escala rotada: rompe la repetición
  #ifndef LITE
  vec2 wr = mat2(.8,.6,-.6,.8)*w; n1 = mix(n1, texture(uNoise, wr/8.7), smoothstep(20.,45.,dist)*.5); n1 = mix(n1, texture(uNoise, wr/61.), smoothstep(70.,160.,dist)*.8);
  #endif
  float far = smoothstep(uReach.x*.22,uReach.x*.92,dist);
  // cerca: tierra y hojarasca; lejos: el color promedio de pasto y flores
  vec3 soil = mix(S(.30,.22,.15), S(.54,.43,.30), n1.r*.7+n1.b*.4)*(.7+.5*n3.r);
  soil = mix(soil, S(.55,.47,.32), smoothstep(.62,.8,n1.b)*.4);
  // grava fina y piedritas del sendero
  float nr = smoothstep(9.,2.,dist); vec4 n4 = texture(uNoise, w/.55);
  float peb = smoothstep(.60,.86,n4.b)*nr; soil *= 1.+(n4.r-.5)*.7*nr; soil = mix(soil, S(.60,.53,.44)*(.7+.6*n4.g), peb*.32);
  float mossy = smoothstep(.35,.7,n3.g+f.r*.2);
  soil = mix(soil, S(.20,.27,.10)*(.6+.8*n1.b), mossy*.6*(1.-f.b*.6)+.38*(1.-f.b));
  vec3 gr = grassColor(f.g*.65+n2.g*.45, .5)*(.62+.5*n1.b)*(.8+.4*n3.r);
  float cov = mix(0.,1.,far)*(1.-f.b*.85);
  vec3 fl = ti.rgb*ti.rgb;
  float speck = smoothstep(.40,.72,n1.b*.6+n1.r*.5);
  vec3 alb = mix(soil, gr, cov);
  alb = mix(alb, fl, far*clamp(ti.a*1.15*mix(speck,.6,smoothstep(90.,220.,dist)),0.,.8)*(1.-f.b));
  float under = mix(mix(.42,1.,f.b), .82, far);
  N = normalize(N + vec3(n1.r-.5,0.,n1.b-.5)*mix(.5,.35,far) + vec3(n4.r-.5,0.,n4.b-.5)*.7*nr);
  float sh = cloudShade(w)*treeShade(vW);
  if(dist<uReach.w) sh *= mapShadow(vW,.0012);
  float nl = dot(N,uSunDir), vl=max(dot(-V,uSunDir),0.);
  // a lo lejos las briznas verticales atrapan luz rasante que el suelo plano no tendría
  float dif = mix(max(nl,0.), max(0.,(nl+.45)/1.45), far);
  vec3 c = alb*(uSunCol*sh*dif*mix(1.,.95,far)*mix(under,1.,.4) + ambient(N)*under);
  c += alb*vec3(1.3,1.2,.6)*uSunCol*sh*far*(.17+.75*pow(vl,4.))*.62;
  float ca = codeAmt(vW);
  if(ca>.001){
    float t = texture(uCodeTex, vec2(-w.y,-w.x)/5.).r;
    c = mix(c, mix(S(.12,.55,.30),fl*1.6,ti.a*far)*(t*.5+.03)*uCodeGain*.5, ca);
  }
  c += vec3(.35,1.,.6)*codeEdge(vW)*uCodeGain*.5;
  gl_FragColor = vec4(applyFog(c,vW),1.);
}`;

export function terrainMesh(n: number): THREE.BufferGeometry {
  const pos: number[] = [], idx: number[] = [];
  for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) pos.push((i / n) * 2 - 1, 0, (j / n) * 2 - 1);
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const a = j * (n + 1) + i, b = a + 1, c = a + n + 1, d = c + 1;
      idx.push(a, c, b, b, c, d);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  return g;
}

export function makeTerrain(U: Uniforms, scene: THREE.Scene, n: number): THREE.Mesh {
  const g = terrainMesh(n);
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, uniforms: U }));
  m.frustumCulled = false;
  m.renderOrder = 5; // casi todo queda tapado por pasto
  scene.add(m);
  return m;
}
