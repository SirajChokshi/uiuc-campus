import * as THREE from 'three';
import { Bundle, soup } from '../cabinfit/rays.ts';
import { RIG, SECTION } from '../mesh.ts';
import type { Part } from '../model.ts';

type P3 = readonly [number, number, number];
const STEP = 0.04;
const OUT = 0.14, IN = -0.01;

interface Piece { lo: number[]; hi: number[]; area: number; tris: number[]; off: number; on: number; n: number; drop: boolean }

function screen(parts: readonly Part[], e: P3) {
  const glass = parts.filter((q) => q.glass);
  if (!glass.length) return null;
  const S = soup(glass, { at: [0, 0, 0], yaw: 0 }, [-2, e[1] - 1.4, e[2] - 2.6], [2, e[1] + 1.4, e[2] - 0.15]);
  let n = 0, x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  const p = S.p;
  for (let t = 0; t < S.n; t++) {
    const o = t * 9, ux = p[o + 3] - p[o], uy = p[o + 4] - p[o + 1], uz = p[o + 5] - p[o + 2], vx = p[o + 6] - p[o], vy = p[o + 7] - p[o + 1], vz = p[o + 8] - p[o + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, l = Math.hypot(nx, ny, nz);
    if (l < 1e-10 || Math.abs(nz) / l < 0.35 || Math.abs(nx) / l > 0.7) continue;
    for (let k = 0; k < 9; k += 3) {
      x0 = Math.min(x0, p[o + k]); x1 = Math.max(x1, p[o + k]); y0 = Math.min(y0, p[o + k + 1]); y1 = Math.max(y1, p[o + k + 1]); z0 = Math.min(z0, p[o + k + 2]); z1 = Math.max(z1, p[o + k + 2]);
    }
    p.copyWithin(n * 9, o, o + 9); n++;
  }
  if (!n) return null;
  S.n = n;
  const B = new Bundle(S, 0, 1, 2, x0, x1, y0, y1, STEP);
  const at = (x: number, y: number) => {
    const i = Math.round((x - B.u0) / STEP), j = Math.round((y - B.v0) / STEP);
    for (let r = 0; r <= 2; r++) for (let b = j - r; b <= j + r; b++) for (let a = i - r; a <= i + r; a++) {
      if (a < 0 || b < 0 || a >= B.nu || b >= B.nv) continue;
      const c = b * B.nu + a;
      if (B.start[c + 1] > B.start[c]) return B.d[B.start[c]];
    }
    return NaN;
  };
  return { at, x0, x1, y0, y1, z0, z1 };
}

function pieces(g: THREE.BufferGeometry, W: NonNullable<ReturnType<typeof screen>>) {
  const pos = g.attributes.position, rig = g.attributes.rig, I = g.index?.array, out = new Map<number, Piece>();
  if (!pos || !I) return out;
  const near = (i: number) => { const z = pos.getZ(i), y = pos.getY(i); return z > W.z0 - 0.4 && z < W.z1 + 0.3 && y > W.y0 - 0.4 && y < W.y1 + 0.3; };
  const weld = new Map<number, number>(), par: number[] = [], id = new Int32Array(pos.count).fill(-1);
  const node = (i: number) => {
    if (id[i] >= 0) return id[i];
    const k = (Math.round(pos.getX(i) * 400) + 4096) * 2 ** 28 + (Math.round(pos.getY(i) * 400) + 4096) * 2 ** 14 + Math.round(pos.getZ(i) * 400) + 8192;
    let j = weld.get(k);
    if (j === undefined) { weld.set(k, (j = par.length)); par.push(j); }
    return (id[i] = j);
  };
  const find = (a: number) => { while (par[a] !== a) a = par[a] = par[par[a]]; return a; };
  const kept: number[] = [];
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t];
    if (!near(a) && !near(I[t + 1])) continue;
    if (rig && rig.getW(a) % SECTION !== RIG.fixed) continue;
    const r = find(node(a));
    par[find(node(I[t + 1]))] = r; par[find(node(I[t + 2]))] = r;
    kept.push(t);
  }
  for (const t of kept) {
    const r = find(id[I[t]]);
    let c = out.get(r);
    if (!c) out.set(r, (c = { lo: [Infinity, Infinity, Infinity], hi: [-Infinity, -Infinity, -Infinity], area: 0, tris: [], off: 0, on: 0, n: 0, drop: false }));
    c.tris.push(t);
    const a = I[t], b = I[t + 1], d = I[t + 2];
    for (let k = 0; k < 3; k++) {
      const i = I[t + k], x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
      if (x < c.lo[0]) c.lo[0] = x; if (x > c.hi[0]) c.hi[0] = x;
      if (y < c.lo[1]) c.lo[1] = y; if (y > c.hi[1]) c.hi[1] = y;
      if (z < c.lo[2]) c.lo[2] = z; if (z > c.hi[2]) c.hi[2] = z;
    }
    const ax = pos.getX(a), ay = pos.getY(a);
    c.area += Math.abs((pos.getX(b) - ax) * (pos.getY(d) - ay) - (pos.getX(d) - ax) * (pos.getY(b) - ay)) / 2;
    const x = (ax + pos.getX(b) + pos.getX(d)) / 3, y = (ay + pos.getY(b) + pos.getY(d)) / 3, z = (pos.getZ(a) + pos.getZ(b) + pos.getZ(d)) / 3;
    const w = W.at(x, y);
    c.n++;
    if (w === w) { c.on++; c.off += w - z; }
  }
  return out;
}

const size = (c: Piece, k: number) => c.hi[k] - c.lo[k];
const touches = (a: Piece, b: Piece, m = 0.04) => [0, 1, 2].every((k) => a.lo[k] < b.hi[k] + m && b.lo[k] < a.hi[k] + m);

function wiper(c: Piece, W: NonNullable<ReturnType<typeof screen>>) {
  const sx = size(c, 0), sy = size(c, 1), len = Math.hypot(sx, sy), width = W.x1 - W.x0, tall = W.y1 - W.y0;
  if (len < 0.3 || len > 1.4 || c.on < c.n * 0.6 || c.tris.length > 400) return false;
  const off = c.off / c.on;
  if (off < -IN || off > OUT) return false;
  if (c.area / len > 0.16) return false;
  if (sx > width * 0.8 || sy > tall * 0.85) return false;
  if (sx < 0.08 && Math.abs((c.lo[0] + c.hi[0] - W.x0 - W.x1) / 2) < 0.12 && sy > 1) return false;
  if (c.lo[0] < W.x0 + 0.06 && sx < 0.15 || c.hi[0] > W.x1 - 0.06 && sx < 0.15) return false;
  return true;
}

export function cleared(parts: readonly Part[], e: P3): Part[] {
  const W = screen(parts, e);
  if (!W) return parts.slice();
  const all = parts.map((q) => (q.glass ? [] : [...pieces(q.geo, W).values()]));
  const flat = all.flat(), gone = flat.filter((c) => wiper(c, W));
  for (const c of gone) c.drop = true;
  for (const c of flat) {
    if (c.drop || !c.on || Math.max(size(c, 0), size(c, 1), size(c, 2)) > 0.22) continue;
    const off = c.off / c.on;
    if (off >= -IN && off <= OUT && gone.some((g) => touches(g, c))) c.drop = true;
  }
  return parts.map((q, i) => {
    const cut = all[i].filter((c) => c.drop);
    if (!cut.length) return q;
    const src = q.geo, I = src.index!.array as Uint16Array | Uint32Array, skip = new Uint8Array(I.length / 3);
    let n = I.length;
    for (const c of cut) for (const t of c.tris) { skip[t / 3] = 1; n -= 3; }
    const idx = new (I.constructor as Uint32ArrayConstructor)(n);
    for (let t = 0, o = 0; t < I.length; t += 3) if (!skip[t / 3]) { idx[o++] = I[t]; idx[o++] = I[t + 1]; idx[o++] = I[t + 2]; }
    const g = new THREE.BufferGeometry();
    for (const k in src.attributes) g.setAttribute(k, src.attributes[k]);
    g.setIndex(new THREE.BufferAttribute(idx, 1));
    g.boundingBox = src.boundingBox; g.boundingSphere = src.boundingSphere;
    g.userData = { ...src.userData };
    return { ...q, geo: g };
  });
}
