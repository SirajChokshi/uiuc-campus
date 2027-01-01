
import * as THREE from 'three/webgpu';
import type { Steps } from '../hero-pace.ts';
import { CLEAR, HUNG, Picture, SOLID, Soup, gather, paint, type Axes, type Kind } from './walkin-portal-scan.ts';

export interface Box { s0: number; s1: number; y0: number; y1: number }
interface Face { p: number[][]; n: number[] }

const BACK = 0.6, FORE = 0.3;
const INSIDE = [0.8, 1.6];
const CELL = 0.05;
const BAR = 0.14;
const SHARE = 0.3, LEAST = 0.06;
const THIN = 0.12;
export const SHALLOW = 1.2;

const GLASSY = /glass|glaz|window|(^|_)panes?(_|$|\d)|vitr|transom|sidelight|storefront/i;
const NOT_GLASS = /decal|grime|vinyl|poster|sticker|neon|print|frost|opaque|spandrel|mirror|stained|rail|frame|block|ware|bottle|guard|sneeze|acrylic|shadow|glow|shaft|haze|smoke|steam|water|wet|film|halo|flare|fog|dust|spill|pool|occlu/i;

export function frontKind(m: THREE.Mesh): Kind | null {
  const mat = m.material as THREE.MeshPhysicalNodeMaterial, n = mat.name || m.name || '';
  if (m.name === 'casters' || m.name === 'contact' || m.userData.walkinSill || m.userData.walkinSteps || m.userData.walkinLeaf || (m as THREE.InstancedMesh).isInstancedMesh) return null;
  const passes = mat.transmission > 0 || !!mat.transmissionNode;
  if (mat.transparent || passes) {
    if (NOT_GLASS.test(n) || mat.blending !== THREE.NormalBlending) return null;
    return GLASSY.test(n) || passes ? CLEAR : mat.opacity < 0.85 ? null : SOLID;
  }
  return mat.alphaTest > 0 || mat.alphaHash || /film|decal|vinyl|sticker|lettering/i.test(n) ? HUNG : SOLID;
}

export function stripsOf(D: Box, W: Box): Box[] {
  const out: Box[] = [];
  if (W.s0 - D.s0 > 0.03) out.push({ s0: D.s0, s1: Math.min(W.s0, D.s1), y0: D.y0, y1: D.y1 });
  if (D.s1 - W.s1 > 0.03) out.push({ s0: Math.max(W.s1, D.s0), s1: D.s1, y0: D.y0, y1: D.y1 });
  if (D.y1 - W.y1 > 0.03) out.push({ s0: Math.max(W.s0, D.s0), s1: Math.min(W.s1, D.s1), y0: Math.max(W.y1, D.y0), y1: D.y1 });
  return out;
}

const wide = (D: Box, W: Box) => stripsOf(D, W).filter((b) => b.s1 - b.s0 >= THIN && b.y1 - b.y0 >= THIN);

export interface Grid { w: number; h: number; cell: number; k: Uint8Array }

export function glazed(G: Grid): [number, number, number, number] | null {
  const { w, h, cell, k } = G;
  let n = 0;
  for (let c = 0; c < k.length; c++) if (k[c] === 1) n++;
  if (n * cell * cell < LEAST || n < SHARE * w * h) return null;
  const cols = new Int32Array(w), rows = new Int32Array(h);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) if (k[j * w + i] === 1) { cols[i]++; rows[j]++; }
  const span = (v: Int32Array): [number, number] => {
    const least = Math.max(1, Math.max(...v) * 0.25);
    let a = 0, b = v.length - 1;
    while (a < b && v[a] < least) a++;
    while (b > a && v[b] < least) b--;
    const bar = Math.ceil(BAR / cell);
    return [a <= bar ? 0 : a, v.length - 1 - b <= bar ? v.length : b + 1];
  };
  const [i0, i1] = span(cols), [j0, j1] = span(rows);
  if ((i1 - i0) * cell < THIN || (j1 - j0) * cell < THIN) return null;
  return [i0, j0, i1, j1];
}

export function less(b: Box, cut: Box): Box[] {
  const s0 = Math.max(b.s0, cut.s0), s1 = Math.min(b.s1, cut.s1), y0 = Math.max(b.y0, cut.y0), y1 = Math.min(b.y1, cut.y1);
  if (s1 <= s0 || y1 <= y0) return [b];
  const out: Box[] = [];
  if (s0 - b.s0 > 0.005) out.push({ s0: b.s0, s1: s0, y0: b.y0, y1: b.y1 });
  if (b.s1 - s1 > 0.005) out.push({ s0: s1, s1: b.s1, y0: b.y0, y1: b.y1 });
  if (y0 - b.y0 > 0.005) out.push({ s0, s1, y0: b.y0, y1: y0 });
  if (b.y1 - y1 > 0.005) out.push({ s0, s1, y0: y1, y1: b.y1 });
  return out;
}

export function floored(soup: Soup, s: number, a: number, y: number): boolean {
  const T = soup.t;
  for (let t = 0; t < soup.n; t++) {
    if (soup.kind[t] !== SOLID) continue;
    const o = t * 9, a0 = T[o], s0 = T[o + 1], da = T[o + 3] - a0, ds = T[o + 4] - s0, ea = T[o + 6] - a0, es = T[o + 7] - s0, det = da * es - ea * ds;
    if (Math.abs(det) < 1e-6) continue;
    const u = ((a - a0) * es - ea * (s - s0)) / det, v = (da * (s - s0) - (a - a0) * ds) / det;
    if (u < 0 || v < 0 || u + v > 1) continue;
    const h = T[o + 2] + u * (T[o + 5] - T[o + 2]) + v * (T[o + 8] - T[o + 2]);
    if (Math.abs(h - y) < 0.5) return true;
  }
  return false;
}

export function through(soup: Soup, D: Box, W: Box, a: number, room: (s: number) => boolean = () => true): Box[] {
  const strips = wide(D, W);
  if (!strips.length || !soup.n) return [];
  const lo = a - BACK, hi = a + FORE;
  const pic = () => new Picture(D.s0, D.s1, D.y0, D.y1, CELL);
  const glass = paint(pic(), soup, 1, lo, hi, (k) => k === CLEAR);
  if (!glass.d.some((v) => v === v)) return [];
  const solid = paint(pic(), soup, 1, lo, hi, (k) => k === SOLID);
  const out: Box[] = [];
  for (const b of strips) {
    const i0 = glass.col(b.s0 + 1e-3), i1 = glass.col(b.s1 - 1e-3), j0 = glass.row(b.y0 + 1e-3), j1 = glass.row(b.y1 - 1e-3);
    const w = i1 - i0 + 1, h = j1 - j0 + 1, k = new Uint8Array(w * h);
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const c = (j0 + j) * glass.w + i0 + i, g = glass.d[c], s = solid.d[c];
      if (g === g && !(s > g + 0.02)) k[j * w + i] = 1; else if (s === s) k[j * w + i] = 2;
    }
    const r = glazed({ w, h, cell: CELL, k });
    if (!r) continue;
    const o = {
      s0: r[0] === 0 ? b.s0 : glass.s0 + (i0 + r[0]) * CELL, s1: r[2] === w ? b.s1 : glass.s0 + (i0 + r[2]) * CELL,
      y0: r[1] === 0 ? b.y0 : glass.y0 + (j0 + r[1]) * CELL, y1: r[3] === h ? b.y1 : glass.y0 + (j0 + r[3]) * CELL,
    };
    if ([0.25, 0.5, 0.75].filter((k) => room(o.s0 + (o.s1 - o.s0) * k)).length >= 2) out.push(o);
  }
  return out;
}

export function* openings(meshes: readonly THREE.Mesh[], f: Axes, D: Box & { front: number; back: number }, W: Box, a: number): Steps<Box[]> {
  if (D.front - D.back > SHALLOW) return [];
  if (!wide(D, W).length) return [];
  const panes = meshes.filter((m) => frontKind(m) === CLEAR);
  if (!panes.length) return [];
  const R = { a0: a - BACK, a1: a + FORE, s0: D.s0, s1: D.s1, y0: D.y0, y1: D.y1 };
  const soup = yield* gather(panes, f, R, frontKind);
  if (!soup.n) return [];
  soup.face.fill(0, 0, soup.n);
  const rest = meshes.filter((m) => frontKind(m) === SOLID);
  yield* gather(rest, f, R, frontKind, soup);
  yield;
  const floor = yield* gather(rest, f, { a0: a - INSIDE[1] - 0.1, a1: a - INSIDE[0] + 0.1, s0: D.s0, s1: D.s1, y0: W.y0 - 0.5, y1: W.y0 + 0.5 }, frontKind);
  yield;
  return through(soup, D, W, a, (s) => INSIDE.some((d) => floored(floor, s, a - d, W.y0)));
}

export function opened<F extends Face>(faces: readonly F[], open: readonly Box[], a: number): F[] {
  if (!open.length) return faces as F[];
  const out: F[] = [];
  for (const F of faces) {
    if (F.n[2] !== 1 || Math.abs(F.p[0][2] - a) > 0.03) { out.push(F); continue; }
    const S = F.p.map((p) => p[0]), Y = F.p.map((p) => p[1]), z = F.p[0][2];
    const b = { s0: Math.min(...S), s1: Math.max(...S), y0: Math.min(...Y), y1: Math.max(...Y) };
    let parts = [b];
    for (const o of open) {
      if (o.s1 <= b.s0 || o.s0 >= b.s1 || o.y1 <= b.y0 || o.y0 >= b.y1) continue;
      const e = 0.1, c = { s0: o.s0 - b.s0 < e ? b.s0 : o.s0, s1: b.s1 - o.s1 < e ? b.s1 : o.s1, y0: o.y0 - b.y0 < e ? b.y0 : o.y0, y1: b.y1 - o.y1 < e ? b.y1 : o.y1 };
      parts = parts.flatMap((p) => less(p, c));
    }
    if (parts.length === 1 && parts[0] === b) { out.push(F); continue; }
    for (const p of parts) out.push({ ...F, p: [[p.s0, p.y0, z], [p.s1, p.y0, z], [p.s1, p.y1, z], [p.s0, p.y1, z]] });
  }
  return out;
}
