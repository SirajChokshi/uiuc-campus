import * as THREE from 'three/webgpu';
import type { Plant } from '../layout.ts';
import { noise2 } from '../site.ts';
import { URN, type Copy } from './planting-beds.ts';

type Ground = (x: number, z: number) => number;
const TOP = 0.05, SINK = -0.06, RIM = 0.22;

export function soil(b: Plant, ground: Ground, under: Copy[], joins: number) {
  const c = Math.cos(b.yaw), s = Math.sin(b.yaw), hx = b.sx / 2, hz = b.sz / 2;
  const run = b.ends !== undefined, openA = run ? !!(b.ends! & 1) : !(joins & 1), openB = run ? !!(b.ends! & 2) : !(joins & 2);
  const lone = !run && !joins;
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], col: number[] = [], idx: number[] = [];
  const xs = run ? [-hx - 0.3, -hx * 0.3, hx * 0.4, hx - RIM, hx + 0.05] : [-hx - 0.05, -hx + RIM, -hx * 0.35, hx * 0.35, hx - RIM, hx + 0.05];
  const n = Math.max(3, Math.ceil(b.sz / 0.5)), zs = [openA ? -hz - 0.05 : -hz];
  const a0 = openA ? -hz + RIM : -hz, a1 = openB ? hz - RIM : hz;
  for (let i = 0; i <= n; i++) { const z = a0 + ((a1 - a0) * i) / n; if (Math.abs(z - zs[zs.length - 1]) > 0.01) zs.push(z); }
  if (openB) zs.push(hz + 0.05);
  for (let j = 0; j < zs.length; j++) for (let i = 0; i < xs.length; i++) {
    const ex = (i === 0 && !run) || i === xs.length - 1, ez = (j === 0 && openA) || (j === zs.length - 1 && openB);
    let lx = xs[i], lz = zs[j];
    const cz = openA && lz < -hz + 0.6 ? -hz + 0.6 : openB && lz > hz - 0.6 ? hz - 0.6 : null, cx = lx > hx - 0.6 ? hx - 0.6 : !run && lx < -hx + 0.6 ? -hx + 0.6 : null;
    if (cz !== null && cx !== null) {
      const dx = lx - cx, dz = lz - cz, k = Math.max(Math.abs(dx), Math.abs(dz)) / (Math.hypot(dx, dz) || 1) * (lone ? 0.95 : 1);
      lx = cx + dx * k; lz = cz + dz * k;
    }
    let x = b.x + lx * c + lz * s, z = b.z - lx * s + lz * c;
    const edge = ex || ez, near = edge || (i === xs.length - 2) || (!run && i === 1);
    if (near) { const w = (noise2(x * 1.3, z * 1.3, 4) - 0.5) * 0.16; x += w * 0.8; z += w * 0.6; }
    const lift = edge ? SINK : TOP + (noise2(x * 2, z * 2, 6) - 0.3) * 0.03;
    pos.push(x, ground(x, z) + lift, z);
    const nx = ex ? Math.sign(lx) * 0.4 : 0, nz = ez ? Math.sign(lz) * 0.4 : 0;
    nor.push(nx * c + nz * s, 1, -nx * s + nz * c);
    uv.push(x, z);
    let k = edge ? 0.85 : 1 - 0.25 * noise2(x / 3, z / 3, 8);
    if (run) k *= 0.6 + 0.4 * Math.min(1, (lx + hx) / 1.2 + 0.2);
    for (const u of under) { const r = (u.kind.startsWith('hedge') ? 0.8 : 0.75 * Math.max(u.sx, 0.6)), d = Math.hypot(u.x - x, u.z - z); k = Math.min(k, 0.4 + 0.6 * Math.min(1, Math.max(0, (d - r * 0.5) / r))); }
    col.push(k, k, k);
    if (i && j) { const e = j * xs.length + i, w = xs.length; idx.push(e - w - 1, e - 1, e, e - w - 1, e, e - w); }
  }
  return { pos, nor, uv, col, idx };
}

export function urnGeometry(seg = 40) {
  const pr: [number, number, number][] = [[0.3, 0.16, 0], [0.3, 0.2, 0], [0.28, 0.22, 0], [0.26, 0.22, 0], [0.25, 0.25, 0], [0.2, 0.28, 0], [0.15, 0.33, 0], [0.14, 0.4, 0], [0.17, 0.42, 0], [0.17, 0.45, 0], [0.16, 0.47, 0],
    [0.24, 0.5, 0.5], [0.33, 0.56, 1], [0.4, 0.64, 1], [0.44, 0.73, 1], [0.455, 0.8, 0.6], [0.46, 0.82, 0], [0.47, 0.84, 0], [0.47, 0.9, 0], [0.5, 0.93, 0], [URN.rim + 0.03, 0.95, 0], [URN.rim + 0.03, 1.0, 0], [URN.rim + 0.01, 1.02, 0], [URN.rim - 0.05, 1.02, 0], [URN.rim - 0.06, URN.top, 0]];
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], col: number[] = [], idx: number[] = [], flutes = 10;
  const fluted = seg >= 40;
  let v = 0;
  const vs = pr.map((p, i) => (v += i ? Math.hypot(p[0] - pr[i - 1][0], p[1] - pr[i - 1][1]) : 0));
  pr.forEach(([r, y, f], i) => {
    const a = pr[Math.max(0, i - 1)], b = pr[Math.min(pr.length - 1, i + 1)], dr = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dr, dy) || 1;
    for (let k = 0; k <= seg; k++) {
      const t = (k / seg) * Math.PI * 2, w = fluted ? Math.abs(Math.sin(t * flutes * 0.5)) ** 0.5 : 0, rr = r - (fluted ? f * 0.025 * w : 0);
      const tilt = fluted ? f * 0.5 * Math.cos(t * flutes) : 0, nx = Math.cos(t) * dy / l - Math.sin(t) * tilt, nz = Math.sin(t) * dy / l + Math.cos(t) * tilt;
      pos.push(Math.cos(t) * rr, y, Math.sin(t) * rr); nor.push(nx, -dr / l, nz); uv.push((t * 0.4), vs[i]);
      const g = (0.62 + 0.38 * Math.min(1, y / 0.6)) * (1 - (fluted ? f * w * 0.25 : 0)) * (r < 0.2 ? 0.8 : 1) * (i === pr.length - 1 ? 0.6 : 1);
      col.push(g, g, g * 0.98);
      if (i && k) { const e = i * (seg + 1) + k, m = seg + 1; idx.push(e - m - 1, e - 1, e, e - m - 1, e, e - m); }
    }
  });
  const mid = pos.length / 3;
  pos.push(0, URN.top, 0); nor.push(0, 1, 0); uv.push(0, 0); col.push(0.08, 0.06, 0.05);
  for (let k = 0; k <= 16; k++) { const t = (k / 16) * Math.PI * 2, r = URN.rim - 0.05; pos.push(Math.cos(t) * r, URN.top - 0.02, Math.sin(t) * r); nor.push(0, 1, 0); uv.push(Math.cos(t) * r, Math.sin(t) * r); col.push(0.08, 0.06, 0.05); if (k) idx.push(mid, mid + k + 1, mid + k); }
  const ring: [number, number][] = [[0.36, -0.2], [0.36, 0.14], [0.34, 0.16]];
  for (let side = 0; side < 4; side++) {
    const a = (side / 4) * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a);
    for (let i = 0; i < 2; i++) {
      const o = pos.length / 3, up = i ? 0.7 : 0;
      for (const [j, e] of [[i, -1], [i, 1], [i + 1, 1], [i + 1, -1]]) {
        const [r, y] = ring[j];
        pos.push(ca * r - sa * e * r, y, sa * r + ca * e * r); nor.push(ca * (1 - up * 0.4), up, sa * (1 - up * 0.4)); uv.push(e * r + side, y); const g = 0.55 + (y + 0.1) * 1.5; col.push(g, g, g * 0.97);
      }
      idx.push(o, o + 3, o + 2, o, o + 2, o + 1);
    }
  }
  const o = pos.length / 3;
  for (const [x, z] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { pos.push(x * 0.34, 0.16, z * 0.34); nor.push(0, 1, 0); uv.push(x * 0.34, z * 0.34); col.push(0.85, 0.85, 0.83); }
  idx.push(o, o + 2, o + 1, o, o + 3, o + 2);
  return geometry({ pos, nor, uv, col, idx });
}

export type Soup = ReturnType<typeof soil>;
export function geometry(...parts: Soup[]) {
  const cat = (k: 'pos' | 'nor' | 'uv' | 'col', n: number) => { const a = new Float32Array(parts.reduce((t, p) => t + p[k].length, 0)); let o = 0; for (const p of parts) { a.set(p[k], o); o += p[k].length; } return new THREE.BufferAttribute(a, n); };
  const idx = new Uint32Array(parts.reduce((t, p) => t + p.idx.length, 0));
  let o = 0, base = 0;
  for (const p of parts) { for (const i of p.idx) idx[o++] = i + base; base += p.pos.length / 3; }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', cat('pos', 3)); g.setAttribute('normal', cat('nor', 3)); g.setAttribute('uv', cat('uv', 2)); g.setAttribute('color', cat('col', 3));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  g.computeBoundingSphere(); g.computeBoundingBox();
  return g;
}

export function joinsOf(beds: Plant[]) {
  const key = (x: number, z: number) => `${Math.round(x * 5)},${Math.round(z * 5)}`, ends = new Map<string, number>();
  const at = (b: Plant, e: number): [number, number] => [b.x + (Math.sin(b.yaw) * b.sz * e) / 2, b.z + (Math.cos(b.yaw) * b.sz * e) / 2];
  for (const b of beds) for (const e of [-1, 1]) { const k = key(...at(b, e)); ends.set(k, (ends.get(k) ?? 0) + 1); }
  const has = (b: Plant, e: number) => {
    const [x, z] = at(b, e); let n = 0;
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) n += ends.get(`${Math.round(x * 5) + i},${Math.round(z * 5) + j}`) ?? 0;
    return n > 1;
  };
  return (b: Plant) => (has(b, -1) ? 1 : 0) | (has(b, 1) ? 2 : 0);
}
