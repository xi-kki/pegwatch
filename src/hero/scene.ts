import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { buildDots, type Dots, type Xf } from './dots';

export interface HeroEls {
  hero: HTMLElement;
  page: HTMLElement;
  stage: HTMLElement;
  loader: HTMLElement;
  ring: SVGElement;
  count: HTMLElement;
  label: HTMLElement;
}
export interface HeroApi {
  setTheme(light: boolean): void;
}

const VERT = /* glsl */ `
uniform float uTime, uAssemble, uSize, uGlint, uShine, uRingRadius, uVis, uFadeY, uGain;
uniform vec2 uHead; uniform vec3 uLight; uniform vec3 uRingCenter;
attribute float aRand; attribute vec2 aShade; attribute float aPart; attribute float aTone;
varying float vB; varying float vA; varying float vLens; varying float vGlint; varying float vShine;
mat3 rotY(float a){float c=cos(a),s=sin(a);return mat3(c,0.,-s, 0.,1.,0., s,0.,c);}
mat3 rotX(float a){float c=cos(a),s=sin(a);return mat3(1.,0.,0., 0.,c,s, 0.,-s,c);}
void main(){
  vec3 home=position; vec3 n=normal;
  float head=smoothstep(-1.3,-0.6,home.y);
  vec3 pv=vec3(0.,-1.,0.);
  mat3 R=rotY(uHead.x*(0.25+0.75*head))*rotX(uHead.y*head);
  vec3 p=R*(home-pv)+pv; n=normalize(R*n);
  p+=n*sin(uTime*1.4+aRand*60.)*0.006;
  float r2=fract(sin(aRand*91.7)*43758.5453);
  float t=clamp((uAssemble-aRand*0.45)/0.55,0.,1.);
  float e=t<0.5?4.*t*t*t:1.-pow(-2.*t+2.,3.)/2.;
  float ang=aRand*6.2831853;
  vec3 start=uRingCenter+vec3(cos(ang),sin(ang),0.)*uRingRadius*(1.+(r2-0.5)*0.06);
  vec3 arc=vec3(sin(aRand*40.+uTime*0.3),cos(aRand*31.),0.9+r2*1.4)*sin(e*3.14159265)*0.45;
  vec3 w=mix(start,p,e)+arc;
  vec3 toL=uLight-w;
  float lit=max(dot(n,normalize(toL)),0.)/(1.+dot(toL,toL)*0.32);
  float key=max(dot(n,normalize(vec3(-0.5,0.6,0.7))),0.);
  vec4 mv=modelViewMatrix*vec4(w,1.);
  float facing=normalize(normalMatrix*n).z;
  float rim=pow(1.-abs(facing),3.);
  float b=0.3+key*0.22+lit*1.5+rim*0.14;
  b*=mix(0.55,1.,smoothstep(-0.3,0.25,facing));
  float ridge=aShade.x, thin=aShade.y;
  b*=ridge>0.?1.+ridge*0.7:1.+ridge*0.5;
  b+=thin*(0.26+key*0.3);
  if(aPart>0.5&&aPart<1.5)b*=0.9;
  if(aPart>1.5)b*=0.78*uGain;
  if(aPart>2.5)b*=0.7;
  b*=(0.7+r2*0.5)*(0.3+aTone*1.4);
  float gl=aPart>0.5?smoothstep(0.09,0.,abs(home.x-uGlint)):0.;
  b+=gl*1.2;
  float band=p.y-p.x*0.5-uShine;
  float sh=exp(-band*band*4.);
  b+=sh*1.3;
  vB=b; vLens=aPart>2.5?1.:0.; vGlint=gl; vShine=sh;
  vA=mix(0.75,1.,e)*uVis*smoothstep(uFadeY-0.5,uFadeY,w.y);
  gl_PointSize=uSize*(0.45+r2*r2*1.3)*(1.+sh*0.6)/(-mv.z);
  gl_Position=projectionMatrix*mv;
}`;
const FRAG = /* glsl */ `
uniform vec3 uInk, uBlue, uCream, uInkL; uniform float uDark;
varying float vB; varying float vA; varying float vLens; varying float vGlint; varying float vShine;
void main(){
  float r=length(gl_PointCoord-0.5); if(r>0.5)discard;
  float a=exp(-16.*r*r)*vA;
  vec3 ink=mix(uInk,uCream,vShine*0.6);
  ink=mix(ink,uBlue,0.6*vLens);
  ink=mix(ink,uBlue,vGlint*0.7);
  if(uDark>0.5){ gl_FragColor=vec4(ink*vB*a,1.); }
  else { gl_FragColor=vec4(mix(uInkL,uBlue*0.55,vLens*0.6+vGlint*0.5),clamp(vB*a*0.95,0.,1.)); }
}`;
const LIGHT_VERT = /* glsl */ `
uniform float uSize, uOn; uniform vec3 uPos; varying float vOn;
void main(){ vec4 mv=viewMatrix*vec4(uPos,1.); vOn=uOn; gl_PointSize=240.*uSize*uOn/(-mv.z); gl_Position=projectionMatrix*mv; }`;
const LIGHT_FRAG = /* glsl */ `
varying float vOn; uniform float uDark;
void main(){ float r=2.*length(gl_PointCoord-0.5); if(r>1.)discard;
  float core=smoothstep(0.14,0.08,r); float glow=exp(-4.*r)*0.45+exp(-12.*r)*0.7;
  float v=(core+glow)*vOn; if(uDark>0.5){ gl_FragColor=vec4(vec3(v),1.); } else { gl_FragColor=vec4(0.07,0.09,0.05,clamp(v*0.8,0.,0.9)); } }`;
const DUST_VERT = /* glsl */ `
uniform float uTime, uSize, uOn; attribute float aRand; varying float vV;
void main(){
  vec3 p=position; p.y=mod(p.y+uTime*(0.03+aRand*0.05)+6.,12.)-6.; p.x+=sin(uTime*0.2+aRand*40.)*0.15;
  vec4 mv=modelViewMatrix*vec4(p,1.); vV=(0.1+aRand*0.18)*uOn;
  gl_PointSize=uSize*(0.5+aRand)/(-mv.z); gl_Position=projectionMatrix*mv; }`;
const DUST_FRAG = /* glsl */ `
uniform vec3 uInk, uInkL; uniform float uDark; varying float vV;
void main(){ float r=length(gl_PointCoord-0.5); if(r>0.5)discard; float a=exp(-16.*r*r)*vV;
  if(uDark>0.5){ gl_FragColor=vec4(uInk*a,1.); } else { gl_FragColor=vec4(uInkL,a*0.8); } }`;

const ease = (k: number) => (k < 0.5 ? 4 * k * k * k : 1 - (-2 * k + 2) ** 3 / 2);
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

interface Bust {
  pts: THREE.Points;
  mat: THREE.ShaderMaterial;
  dots: Dots;
}

export function startHero(els: HeroEls, initialLight: boolean): HeroApi {
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const mobile = matchMedia('(max-width: 700px), (orientation: portrait)').matches;
  const nav = navigator as Navigator & {
    deviceMemory?: number;
    connection?: { saveData?: boolean };
  };
  const saveData = Boolean(nav.connection?.saveData);
  // Budget phones: few cores or little memory, or data saver on. Fewer dots, 1x pixels, no dust.
  const low =
    mobile &&
    (saveData || (nav.deviceMemory ?? 4) <= 4 || (navigator.hardwareConcurrency || 4) <= 4);
  const total = low ? 18000 : mobile ? 30000 : 66000;
  const cand = low ? 2 : mobile ? 3 : 5;
  els.label.textContent = `${total.toLocaleString('en-US')} dots`;
  const setPhase = (p: string) => (els.page.dataset.phase = p);

  // ring loader
  const NS = 'http://www.w3.org/2000/svg';
  const ringDots: SVGCircleElement[] = [];
  for (let i = 0; i < 96; i++) {
    const a = (i / 96) * Math.PI * 2 - Math.PI / 2;
    const c = document.createElementNS(NS, 'circle');
    c.setAttribute('cx', (92 * Math.cos(a)).toFixed(2));
    c.setAttribute('cy', (92 * Math.sin(a)).toFixed(2));
    c.setAttribute('r', '1.6');
    els.ring.appendChild(c);
    ringDots.push(c);
  }
  const setProgress = (p: number) => {
    const v = clamp(p, 0, 1);
    ringDots.forEach((c, i) =>
      i / 96 < v ? c.setAttribute('data-on', '') : c.removeAttribute('data-on'),
    );
    const n = Math.round(v * 100);
    els.count.textContent = String(n).padStart(3, '0');
    els.loader.setAttribute('aria-valuenow', String(n));
  };

  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
  } catch {
    els.count.textContent = 'Search below';
    els.label.textContent = '3D view unavailable';
    setPhase('ready');
    return { setTheme: () => undefined };
  }
  const dpr = Math.min(window.devicePixelRatio || 1, low ? 1 : mobile ? 1.5 : 2);
  renderer.setPixelRatio(dpr);
  els.stage.appendChild(renderer.domElement);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 100);
  const target = new THREE.Vector3(0, -0.15, 0);

  let light = initialLight;
  const colors = {
    ink: new THREE.Color('#c9d4b8'),
    blue: new THREE.Color('#7fa8a3'),
    cream: new THREE.Color('#f0e5c8'),
    inkL: new THREE.Color('#2a3321'),
  };
  const sizeU = 26 * dpr * (low ? 1.35 : mobile ? 1.1 : 1);
  const shared = {
    uTime: { value: 0 },
    uAssemble: { value: 0 },
    uSize: { value: sizeU },
    uGlint: { value: -9 },
    uShine: { value: 99 },
    uHead: { value: new THREE.Vector2() },
    uLight: { value: new THREE.Vector3(-1.4, 1.2, 1.6) },
    uRingCenter: { value: new THREE.Vector3(0, -0.15, 0) },
    uRingRadius: { value: 1 },
    uDark: { value: light ? 0 : 1 },
    uInk: { value: colors.ink },
    uBlue: { value: colors.blue },
    uCream: { value: colors.cream },
    uInkL: { value: colors.inkL },
  };
  const mats: THREE.ShaderMaterial[] = [];
  const blend = () => (light ? THREE.NormalBlending : THREE.AdditiveBlending);

  const makeBust = (d: Dots, fadeY: number, gain = 1): Bust => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(d.pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(d.nor, 3));
    g.setAttribute('aRand', new THREE.BufferAttribute(d.rand, 1));
    g.setAttribute('aShade', new THREE.BufferAttribute(d.shade, 2));
    g.setAttribute('aPart', new THREE.BufferAttribute(d.part, 1));
    g.setAttribute('aTone', new THREE.BufferAttribute(d.tone, 1));
    const mat = new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: FRAG,
      transparent: true,
      depthWrite: false,
      blending: blend(),
      uniforms: {
        ...shared,
        uAssemble: { value: 0 },
        uVis: { value: 1 },
        uFadeY: { value: fadeY },
        uGain: { value: gain },
        uGlint: { value: -9 },
        uShine: { value: 99 },
      },
    });
    const pts = new THREE.Points(g, mat);
    pts.frustumCulled = false;
    pts.visible = false;
    scene.add(pts);
    mats.push(mat);
    return { pts, mat, dots: d };
  };

  // light sprite + dust
  const lightMat = new THREE.ShaderMaterial({
    vertexShader: LIGHT_VERT,
    fragmentShader: LIGHT_FRAG,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uSize: { value: dpr },
      uOn: { value: 0 },
      uPos: { value: new THREE.Vector3(-1.4, 1.2, 1.6) },
      uDark: { value: light ? 0 : 1 },
    },
  });
  const lg = new THREE.BufferGeometry();
  lg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(3), 3));
  const lightPts = new THREE.Points(lg, lightMat);
  lightPts.frustumCulled = false;
  scene.add(lightPts);
  const dustN = low ? 0 : mobile ? 450 : 900;
  const dp = new Float32Array(dustN * 3);
  const dr = new Float32Array(dustN);
  for (let i = 0; i < dustN; i++) {
    dp[i * 3] = (Math.random() * 2 - 1) * 9;
    dp[i * 3 + 1] = (Math.random() * 2 - 1) * 6;
    dp[i * 3 + 2] = Math.random() * 8 - 6;
    dr[i] = Math.random();
  }
  const dg = new THREE.BufferGeometry();
  dg.setAttribute('position', new THREE.BufferAttribute(dp, 3));
  dg.setAttribute('aRand', new THREE.BufferAttribute(dr, 1));
  const dustMat = new THREE.ShaderMaterial({
    vertexShader: DUST_VERT,
    fragmentShader: DUST_FRAG,
    transparent: true,
    depthWrite: false,
    blending: blend(),
    uniforms: {
      uTime: { value: 0 },
      uSize: { value: 22 * dpr },
      uOn: { value: 0 },
      uInk: { value: colors.ink },
      uInkL: { value: colors.inkL },
      uDark: { value: light ? 0 : 1 },
    },
  });
  const dustPts = new THREE.Points(dg, dustMat);
  dustPts.frustumCulled = false;
  scene.add(dustPts);

  const applyTheme = () => {
    renderer.setClearColor(light ? 0xf3f1ea : 0x0f110d);
    const d = light ? 0 : 1;
    shared.uDark.value = d;
    for (const m of mats) {
      m.uniforms.uDark!.value = d;
      m.blending = blend();
      m.needsUpdate = true;
    }
    lightMat.uniforms.uDark!.value = d;
    lightMat.blending = blend();
    lightMat.needsUpdate = true;
    dustMat.uniforms.uDark!.value = d;
    dustMat.blending = blend();
    dustMat.needsUpdate = true;
  };
  applyTheme();

  // size / camera
  let ringWorld = 1;
  const resize = () => {
    const w = Math.max(1, els.hero.clientWidth);
    const h = Math.max(1, els.hero.clientHeight);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    const t15 = Math.tan(Math.PI / 12);
    const portrait = camera.aspect < 0.9;
    target.y = portrait ? 0.3 : -0.15;
    shared.uRingCenter.value.set(0, target.y, 0);
    const dist = Math.max(2.35 / t15, 1.7 / (t15 * camera.aspect)) * (portrait ? 0.9 : 1);
    camera.position.set(0, target.y, dist);
    camera.lookAt(target);
    camera.updateProjectionMatrix();
    ringWorld = 92 * ((2 * dist * t15) / h);
    shared.uRingRadius.value = ringWorld;
    for (const m of mats) {
      m.uniforms.uRingRadius!.value = ringWorld;
    }
  };
  new ResizeObserver(resize).observe(els.hero);
  resize();

  // loading
  const loader = new GLTFLoader();
  const parse = (buf: ArrayBuffer) =>
    new Promise<THREE.BufferGeometry>((res, rej) => {
      loader.parse(
        buf,
        '',
        (gltf) => {
          let m: THREE.Mesh | undefined;
          gltf.scene.traverse((o) => {
            if (!m && (o as THREE.Mesh).isMesh) {
              m = o as THREE.Mesh;
            }
          });
          if (!m) {
            rej(new Error('no mesh'));
            return;
          }
          m.updateWorldMatrix(true, false);
          const g = m.geometry.clone().applyMatrix4(m.matrixWorld);
          if (!g.attributes.normal) {
            g.computeVertexNormals();
          }
          res(g);
        },
        rej,
      );
    });
  const download = async (url: string, onP?: (p: number) => void) => {
    const r = await fetch(url);
    if (!r.ok || !r.body) {
      throw new Error('fetch failed');
    }
    const len = Number(r.headers.get('content-length')) || 0;
    const reader = r.body.getReader();
    const parts: Uint8Array[] = [];
    let got = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) {
        break;
      }
      parts.push(value);
      got += value.length;
      onP?.(len ? got / len : Math.min(0.95, got / 1.5e6));
    }
    const out = new Uint8Array(got);
    let o = 0;
    for (const p of parts) {
      out.set(p, o);
      o += p.length;
    }
    return out.buffer;
  };

  const busts: Record<'female' | 'male', Bust | undefined> = { female: undefined, male: undefined };
  const fxFemale: Xf = { s: 2.8, oy: -0.68 };
  let active: 'female' | 'male' = 'female';
  let started = false;

  // state
  const pointer = { x: 0, y: 0, active: false, last: 0 };
  const head = new THREE.Vector2();
  const lightPos = new THREE.Vector3(-1.4, 1.2, 1.6);
  const plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), -2.6);
  const ray = new THREE.Raycaster();
  window.addEventListener('pointermove', (e) => {
    const r = els.stage.getBoundingClientRect();
    if (e.clientY < r.top || e.clientY > r.bottom) {
      return;
    }
    pointer.x = ((e.clientX - r.left) / r.width) * 2 - 1;
    pointer.y = -(((e.clientY - r.top) / r.height) * 2 - 1);
    pointer.active = true;
    pointer.last = performance.now();
  });
  window.addEventListener('pointerleave', () => (pointer.active = false));

  let visible = true;
  let away = false;
  let swap: { phase: 'out' | 'in'; t: number; to: 'female' | 'male' } | undefined;
  let tAssemble = 0;
  let uOn = 0;
  let dustOn = 0;
  let shineStart = -1;
  const glintStart = 4.6;
  let clock = 0;
  let govFrames = 0;
  let govSlow = 0;
  let last = performance.now();
  let raf = 0;

  const tick = (now: number) => {
    raf = 0;
    if (!visible || document.hidden) {
      return;
    }
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    clock += dt;
    const cur = busts[active];
    if (cur) {
      const u = cur.mat.uniforms;
      if (!swap) {
        tAssemble += dt;
        u.uAssemble!.value = reduce ? 1 : Math.min(1, tAssemble / 2.6);
      } else if (swap.phase === 'out') {
        swap.t += dt / 0.9;
        const k = clamp(swap.t, 0, 1);
        u.uAssemble!.value = 1 - ease(k);
        u.uVis!.value = 1 - clamp((k - 0.4) / 0.6, 0, 1);
        if (k >= 1) {
          cur.pts.visible = false;
          const nxt = busts[swap.to]!;
          active = swap.to;
          nxt.pts.visible = true;
          nxt.mat.uniforms.uAssemble!.value = 0;
          nxt.mat.uniforms.uVis!.value = 1;
          tAssemble = 0;
          shineStart = -1;
          swap = { phase: 'in', t: 0, to: swap.to };
        }
      }
    }
    const a = busts[active];
    if (a && swap?.phase === 'in') {
      tAssemble += dt;
      a.mat.uniforms.uAssemble!.value = reduce ? 1 : Math.min(1, tAssemble / 2.4);
      if (tAssemble >= 2.4) {
        swap = undefined;
      }
    }
    const assemble = a ? (a.mat.uniforms.uAssemble!.value as number) : 0;
    // frame-rate fallback: if the first seconds run slow, drop to 1x pixels and hide dust
    if (assemble >= 1 && govFrames < 120) {
      govFrames++;
      if (dt > 0.04) {
        govSlow++;
      }
      if (govFrames === 120 && govSlow > 60) {
        renderer.setPixelRatio(1);
        dustPts.visible = false;
        resize();
      }
    }
    const time = reduce ? 0 : clock;
    shared.uTime.value = time;
    for (const m of mats) {
      m.uniforms.uTime = shared.uTime;
    }
    dustMat.uniforms.uTime!.value = time;
    uOn += (Math.min(1, 1.6 * assemble) - uOn) * (1 - Math.exp(-dt * 4));
    dustOn += (1 - dustOn) * (1 - Math.exp(-dt * 0.8));
    lightMat.uniforms.uOn!.value = reduce ? 1 : uOn;
    dustMat.uniforms.uOn!.value = reduce ? 1 : dustOn;

    if (assemble > 0.55 && els.page.dataset.phase !== 'ready') {
      setPhase('ready');
    }
    // shine and glint
    if (!reduce && a) {
      if (shineStart < 0 && assemble > 0.9) {
        shineStart = clock;
      }
      let sh = 99;
      if (shineStart >= 0) {
        const s = (clock - shineStart) / 2.2;
        if (s >= 0 && s <= 1) {
          sh = 2.8 - (1 - (1 - s) * (1 - s)) * 7.4;
        }
      }
      let gl = -9;
      const gT = clock - glintStart;
      if (gT >= 0) {
        const ph = gT % 4.2;
        if (ph < 0.9) {
          const lo = a.dots.glintMin - 0.15;
          const hi = a.dots.glintMax + 0.15;
          gl = lo + (hi - lo) * (ph / 0.9);
        }
      }
      a.mat.uniforms.uShine!.value = sh;
      a.mat.uniforms.uGlint!.value = gl;
    }
    // pointer and head
    const idle = !pointer.active || performance.now() - pointer.last > 1500;
    let tx: number;
    let ty: number;
    let hx: number;
    let hy: number;
    if (!idle) {
      ray.setFromCamera(new THREE.Vector2(pointer.x, pointer.y), camera);
      const hit = new THREE.Vector3();
      ray.ray.intersectPlane(plane, hit);
      tx = hit.x;
      ty = hit.y;
      hx = 0.5 * pointer.x;
      hy = 0.18 * pointer.y;
    } else {
      tx = 1.9 * Math.sin(0.45 * time);
      ty = 0.5 + 0.8 * Math.cos(0.33 * time);
      hx = 0.35 * Math.sin(0.45 * time);
      hy = 0.12 * Math.cos(0.33 * time);
    }
    if (reduce) {
      lightPos.set(tx, ty, 2.6);
      head.set(hx, hy);
    } else {
      const f = 1 - Math.exp(-dt * (idle ? 1.5 : 5));
      lightPos.x += (tx - lightPos.x) * f;
      lightPos.y += (ty - lightPos.y) * f;
      lightPos.z += (2.6 - lightPos.z) * f;
      const fh = 1 - Math.exp(-dt * (idle ? 1.5 : 3));
      head.x += (hx - head.x) * fh;
      head.y += (hy - head.y) * fh;
    }
    shared.uLight.value.copy(lightPos);
    lightMat.uniforms.uPos!.value.copy(lightPos);
    shared.uHead.value.set(head.x, -head.y);
    renderer.render(scene, camera);
    raf = requestAnimationFrame(tick);
  };
  const kick = () => {
    if (!raf && visible && !document.hidden) {
      last = performance.now();
      raf = requestAnimationFrame(tick);
    }
  };

  // visibility: pause off screen, swap bust after scrolling away and back
  const io = new IntersectionObserver(
    (en) => {
      const r = en[0]!.intersectionRatio;
      visible = r > 0;
      if (r < 0.3) {
        away = true;
      }
      if (r > 0.85 && away) {
        away = false;
        const to = active === 'female' ? 'male' : 'female';
        if (!swap && busts[to] && busts[active]) {
          swap = { phase: 'out', t: 0, to };
        }
      }
      kick();
    },
    { threshold: [0, 0.15, 0.3, 0.5, 0.7, 0.85, 1] },
  );
  io.observe(els.hero);
  document.addEventListener('visibilitychange', kick);

  const begin = async () => {
    try {
      const buf = await download('/models/avatar-female.glb', setProgress);
      const geo = await parse(buf);
      const d = buildDots(geo, 'plain', total, fxFemale, cand, 11);
      busts.female = makeBust(d, -99);
      setProgress(1);
      await new Promise((r) => setTimeout(r, reduce ? 0 : 380));
      busts.female.pts.visible = true;
      started = true;
      kick();
      // second bust in the background once the first has landed
      window.setTimeout(async () => {
        try {
          if (saveData) {
            return;
          }
          const hb = await download('/models/avatar-male.glb');
          const hg = await parse(hb);
          busts.male = makeBust(buildDots(hg, 'plain', total, fxFemale, cand, 29), -99, 1);
          busts.male.mat.uniforms.uRingRadius!.value = ringWorld;
        } catch {
          /* the second bust is optional */
        }
      }, 3500);
    } catch {
      els.count.textContent = 'Could not load';
      els.label.textContent = 'Refresh to try again';
      setPhase('ready');
    }
  };
  void begin();
  void started;

  return {
    setTheme(l: boolean) {
      light = l;
      applyTheme();
    },
  };
}
