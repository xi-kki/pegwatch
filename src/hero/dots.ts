import * as THREE from 'three';
import { MeshSurfaceSampler } from 'three/addons/math/MeshSurfaceSampler.js';

export interface Dots {
  pos: Float32Array;
  nor: Float32Array;
  rand: Float32Array;
  shade: Float32Array;
  part: Float32Array;
  tone: Float32Array;
  count: number;
  glintMin: number;
  glintMax: number;
}
export interface Xf {
  s: number;
  oy: number;
}
type Kind = 'botanist' | 'head' | 'plain';
interface Pt {
  x: number;
  y: number;
  z: number;
  nx: number;
  ny: number;
  nz: number;
  part: number;
}

function rngOf(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Height map of the front of the face, used so the eyewear sits on the surface. */
function heightMap(
  c: { x: Float32Array; y: Float32Array; z: Float32Array; nz: Float32Array },
  cell: number,
  box: number[],
) {
  const [x0, x1, y0, y1] = box as [number, number, number, number];
  const w = Math.ceil((x1 - x0) / cell) + 1;
  const h = Math.ceil((y1 - y0) / cell) + 1;
  const g = new Float32Array(w * h).fill(-1e9);
  for (let i = 0; i < c.x.length; i++) {
    if (c.nz[i]! < 0.2) {
      continue;
    }
    const x = c.x[i]!;
    const y = c.y[i]!;
    if (x < x0 || x > x1 || y < y0 || y > y1) {
      continue;
    }
    const k = Math.floor((y - y0) / cell) * w + Math.floor((x - x0) / cell);
    if (c.z[i]! > g[k]!) {
      g[k] = c.z[i]!;
    }
  }
  return (x: number, y: number) => {
    let best = -1e9;
    const cx = Math.floor((x - x0) / cell);
    const cy = Math.floor((y - y0) / cell);
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const ix = cx + dx;
        const iy = cy + dy;
        if (ix >= 0 && ix < w && iy >= 0 && iy < h) {
          best = Math.max(best, g[iy * w + ix]!);
        }
      }
    }
    return best;
  };
}

type Cands = {
  x: Float32Array;
  y: Float32Array;
  z: Float32Array;
  nx: Float32Array;
  ny: Float32Array;
  nz: Float32Array;
};

/** The botanist's wraparound visor, exactly as specified (model units). */
function makeVisor(c: Cands, rnd: () => number): Pt[] {
  const face = heightMap(c, 0.01, [-0.32, 0.32, 0.2, 0.45]);
  const W = 0.215;
  const clr = 0.028;
  const top = (x: number) => 0.378 - 0.022 * (x / W) ** 2;
  const low = (x: number) => 0.282 + 0.032 * Math.exp(-((x / 0.034) ** 2)) + 0.026 * (x / W) ** 4;
  let front = -1e9;
  for (let x = -0.06; x <= 0.06; x += 0.01) {
    for (let y = 0.3; y <= 0.36; y += 0.01) {
      front = Math.max(front, face(x, y));
    }
  }
  front += clr;
  let wrap = Infinity;
  for (let x = -W; x <= W; x += 0.01) {
    if (Math.abs(x) < 0.05) {
      continue;
    }
    let need = -1e9;
    for (let y = low(x); y <= top(x); y += 0.01) {
      need = Math.max(need, face(x, y));
    }
    wrap = Math.min(wrap, (front - need - 0.7 * clr) / (x * x));
  }
  if (!Number.isFinite(wrap) || wrap <= 0) {
    wrap = 2.4;
  }
  const lz = (x: number) => front - wrap * x * x;
  const out: Pt[] = [];
  const add = (x: number, y: number, z: number, part: number) => {
    const nx = 2 * wrap * x;
    const l = Math.hypot(nx, 1);
    out.push({
      x: x + (rnd() - 0.5) * 0.003,
      y: y + (rnd() - 0.5) * 0.003,
      z: z + (rnd() - 0.5) * 0.003,
      nx: nx / l,
      ny: 0,
      nz: 1 / l,
      part,
    });
  };
  for (let i = 0; i < 950; i++) {
    const x = (rnd() * 2 - 1) * W;
    add(x, top(x) - rnd() * rnd() * 0.016, lz(x) + 0.004, 2);
  }
  for (let i = 0; i < 380; i++) {
    const x = (rnd() * 2 - 1) * W;
    add(x, low(x), lz(x) + 0.002, 2);
  }
  for (const sg of [-1, 1]) {
    for (let i = 0; i < 70; i++) {
      const x = sg * W;
      add(x, low(x) + rnd() * (top(x) - low(x)), lz(x), 2);
    }
    for (let i = 0; i < 70; i++) {
      const t = rnd();
      add(sg * (W + 0.03 * t), top(W) - 0.008, lz(W) - 0.15 * t, 2);
    }
  }
  for (let i = 0; i < 1500; i++) {
    const x = (rnd() * 2 - 1) * W;
    add(x, low(x) + rnd() * (top(x) - low(x)), lz(x), 3);
  }
  return out;
}

/** Round dotted glasses for the male head, fitted to the face surface (model units of the head scan). */
function makeGlasses(c: Cands, rnd: () => number): Pt[] {
  const face = heightMap(c, 0.1, [-5, 5, -1, 5]);
  const eyeY = 1.4;
  const eyeX = 1.3;
  const r = 0.95;
  const clr = 0.3;
  const zAt = (x: number, y: number) => face(x, y) + clr;
  const out: Pt[] = [];
  const add = (x: number, y: number, z: number, part: number, nx = 0) => {
    out.push({
      x: x + (rnd() - 0.5) * 0.03,
      y: y + (rnd() - 0.5) * 0.03,
      z: z + (rnd() - 0.5) * 0.03,
      nx,
      ny: 0,
      nz: 1,
      part,
    });
  };
  for (const sg of [-1, 1]) {
    for (let i = 0; i < 1100; i++) {
      const a = rnd() * Math.PI * 2;
      const x = sg * eyeX + Math.cos(a) * r;
      const y = eyeY + Math.sin(a) * r * 0.92;
      add(x, y, zAt(x, y), 2, Math.cos(a) * 0.3);
    }
    for (let i = 0; i < 600; i++) {
      const a = rnd() * Math.PI * 2;
      const d = Math.sqrt(rnd()) * (r - 0.06);
      const x = sg * eyeX + Math.cos(a) * d;
      const y = eyeY + Math.sin(a) * d * 0.92;
      add(x, y, zAt(x, y) + 0.01, 3);
    }
    for (let i = 0; i < 140; i++) {
      const t = rnd();
      const x = sg * (eyeX + r + 0.05 + 1.0 * t);
      const z = zAt(sg * (eyeX + r), eyeY) * (1 - t) - 0.4 * t;
      add(x, eyeY + 0.55 * 0.9 * r * 0.4, z + clr * (1 - t), 2);
    }
  }
  for (let i = 0; i < 120; i++) {
    const t = rnd();
    const x = (t * 2 - 1) * (eyeX - r + 0.15);
    add(x, eyeY + 0.35 - 0.25 * (1 - (x / (eyeX - r + 0.15)) ** 2), zAt(x, eyeY + 0.2), 2);
  }
  return out;
}

export function buildDots(
  geo: THREE.BufferGeometry,
  kind: Kind,
  total: number,
  xf: Xf,
  cand: number,
  seed: number,
): Dots {
  const rnd = rngOf(seed);
  geo.computeBoundingBox();
  const bb = geo.boundingBox!;
  const k = (bb.max.y - bb.min.y) / 1.9;
  const sampler = new MeshSurfaceSampler(new THREE.Mesh(geo)).build();
  const N = total * cand;
  const tone = new Float32Array(N).fill(0.5);
  const hasColor = Boolean(geo.attributes.color);
  const col = new THREE.Color();
  const c: Cands = {
    x: new Float32Array(N),
    y: new Float32Array(N),
    z: new Float32Array(N),
    nx: new Float32Array(N),
    ny: new Float32Array(N),
    nz: new Float32Array(N),
  };
  const p = new THREE.Vector3();
  const n = new THREE.Vector3();
  for (let i = 0; i < N; i++) {
    sampler.sample(p, n, col);
    tone[i] = hasColor ? col.r : 0.5;
    c.x[i] = p.x;
    c.y[i] = p.y;
    c.z[i] = p.z;
    c.nx[i] = n.x;
    c.ny[i] = n.y;
    c.nz[i] = n.z;
  }

  const extras =
    kind === 'botanist' ? makeVisor(c, rnd) : kind === 'head' ? makeGlasses(c, rnd) : [];
  const isLeaf = (i: number) =>
    kind === 'botanist' &&
    c.x[i]! > 0.13 &&
    c.y[i]! > 0.6 &&
    (c.x[i]! - 0.02) ** 2 + (c.z[i]! + 0.06) ** 2 > 0.035;

  const leaf: number[] = [];
  for (let i = 0; i < N; i++) {
    if (isLeaf(i)) {
      leaf.push(i);
    }
  }
  const leafKeep = leaf.slice(0, Math.floor(leaf.length * 0.6));
  const need = total - extras.length - leafKeep.length;

  const vox = 0.022 * k;
  const key = (i: number) =>
    (Math.floor(c.x[i]! / vox) * 73856093) ^
    (Math.floor(c.y[i]! / vox) * 19349663) ^
    (Math.floor(c.z[i]! / vox) * 83492791);
  const cells = new Map<number, number[]>();
  for (let i = 0; i < N; i++) {
    if (isLeaf(i)) {
      continue;
    }
    const kk = key(i);
    const arr = cells.get(kk);
    if (arr) {
      arr.push(i);
    } else {
      cells.set(kk, [i]);
    }
  }
  const sizes = [...cells.values()].map((a) => a.length);
  let lo = 1;
  let hi = Math.max(...sizes);
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    let s = 0;
    for (const z of sizes) {
      s += Math.min(z, mid);
    }
    if (s >= 1.8 * need) {
      hi = mid;
    } else {
      lo = mid + 1;
    }
  }
  const pool: number[] = [];
  for (const a of cells.values()) {
    for (let j = 0; j < Math.min(a.length, lo); j++) {
      pool.push(a[j]!);
    }
  }
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [pool[i], pool[j]] = [pool[j]!, pool[i]!];
  }
  const bust = pool.slice(0, Math.max(0, need));
  const picked = [...bust, ...leafKeep];

  const count = picked.length + extras.length;
  const R = 0.03 * k;
  const grid = new Map<string, number[]>();
  const half = Math.floor(N / 2);
  const cellKey = (x: number, y: number, z: number) =>
    `${Math.floor(x / R)},${Math.floor(y / R)},${Math.floor(z / R)}`;
  for (let i = 0; i < half; i++) {
    const kk = cellKey(c.x[i]!, c.y[i]!, c.z[i]!);
    const a = grid.get(kk);
    if (a) {
      a.push(i);
    } else {
      grid.set(kk, [i]);
    }
  }
  const ridge = new Float32Array(picked.length);
  const cnt = new Float32Array(picked.length);
  for (let q = 0; q < picked.length; q++) {
    const i = picked[q]!;
    const cx = Math.floor(c.x[i]! / R);
    const cy = Math.floor(c.y[i]! / R);
    const cz = Math.floor(c.z[i]! / R);
    let sx = 0;
    let sy = 0;
    let sz = 0;
    let m = 0;
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        for (let dz = -1; dz <= 1; dz++) {
          const a = grid.get(`${cx + dx},${cy + dy},${cz + dz}`);
          if (!a) {
            continue;
          }
          for (const j of a) {
            const ox = c.x[j]! - c.x[i]!;
            const oy = c.y[j]! - c.y[i]!;
            const oz = c.z[j]! - c.z[i]!;
            if (ox * ox + oy * oy + oz * oz <= R * R) {
              sx += ox;
              sy += oy;
              sz += oz;
              m++;
            }
          }
        }
      }
    }
    cnt[q] = m;
    ridge[q] = m ? -((sx * c.nx[i]! + sy * c.ny[i]! + sz * c.nz[i]!) / m / R) : 0;
  }
  const absR = [...ridge].map(Math.abs).sort((a, b) => a - b);
  const p90 = absR[Math.floor(absR.length * 0.9)] || 1;
  const med = [...cnt].sort((a, b) => a - b)[Math.floor(cnt.length / 2)] || 1;

  const out: Dots = {
    pos: new Float32Array(count * 3),
    nor: new Float32Array(count * 3),
    rand: new Float32Array(count),
    shade: new Float32Array(count * 2),
    part: new Float32Array(count),
    tone: new Float32Array(count),
    count,
    glintMin: 9,
    glintMax: -9,
  };
  const put = (
    q: number,
    x: number,
    y: number,
    z: number,
    nx: number,
    ny: number,
    nz: number,
    part: number,
    r: number,
    t: number,
  ) => {
    out.pos[q * 3] = x * xf.s;
    out.pos[q * 3 + 1] = y * xf.s + xf.oy;
    out.pos[q * 3 + 2] = z * xf.s;
    out.nor[q * 3] = nx;
    out.nor[q * 3 + 1] = ny;
    out.nor[q * 3 + 2] = nz;
    out.part[q] = part;
    out.rand[q] = rnd();
    out.shade[q * 2] = Math.max(-1, Math.min(1, r / p90));
    out.shade[q * 2 + 1] = Math.max(0, Math.min(1, t));
    if (part > 0.5) {
      out.glintMin = Math.min(out.glintMin, x * xf.s);
      out.glintMax = Math.max(out.glintMax, x * xf.s);
    }
  };
  out.tone.fill(0.5);
  picked.forEach((i, q) => {
    out.tone[q] = tone[i]!;
    const leafPart = q >= bust.length ? 1 : 0;
    put(
      q,
      c.x[i]!,
      c.y[i]!,
      c.z[i]!,
      c.nx[i]!,
      c.ny[i]!,
      c.nz[i]!,
      leafPart,
      ridge[q]!,
      1 - cnt[q]! / (0.55 * med),
    );
  });
  extras.forEach((e, j) => {
    const l = Math.hypot(e.nx, e.ny, e.nz) || 1;
    put(picked.length + j, e.x, e.y, e.z, e.nx / l, e.ny / l, e.nz / l, e.part, 0, 0);
  });
  return out;
}
