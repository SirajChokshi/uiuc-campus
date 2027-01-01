import * as THREE from 'three/webgpu';
import type { GlassPane, GlassShape, SpareGlass } from '../../player/api.ts';
import type { DamageOpts, Vehicle } from '../api.ts';
import { M, RIG } from '../mesh.ts';
import type { Model, Part } from '../model.ts';

type P3 = [number, number, number];
interface Host { model: Model; health: number; kind: string }

const BIT: Record<GlassPane, number> = { front: 1, rear: 2, left: 4, right: 8 };
const PANES = Object.keys(BIT) as GlassPane[];

interface Cut { shape: GlassShape; tris: Set<number> }
const cuts = new WeakMap<Part, Map<GlassPane, Cut | null>>();
const variants = new Map<Part[], Map<number, Part[]>>();
const broken = new WeakMap<object, { mask: number; health: number }>();
let any = false;
const guards = new WeakMap<object, { held?: boolean; spared?: boolean }>();

export function guard(v: Vehicle, g: { held?: string | null; rules?: DamageOpts | null }) {
  if (!v) return;
  const now = guards.get(v) ?? {};
  if ('held' in g) now.held = !!g.held;
  if ('rules' in g) { const r = g.rules; now.spared = !!r && ((r.floor ?? 0) > 0 || r.scale === 0); }
  guards.set(v, now);
}
export const sheltered = (v: object) => { const g = guards.get(v); return !!g && !!(g.held || g.spared); };

const tagged = new WeakMap<Part, ((i: number) => boolean) | null>();
function glassy(p: Part, m: Model) {
  if (p.glass) return true;
  if (!m.glazed) return false;
  let f = tagged.get(p);
  if (f === undefined) {
    const S = p.geo.attributes.surf;
    const is = (i: number) => Math.abs(S.getX(i) - M.glass.rough) < 1e-4 && Math.abs(S.getY(i) - M.glass.metal) < 1e-4 && Math.abs(S.getZ(i) - 0.99) < 1e-3 && S.getW(i) === 0;
    f = null;
    if (S) for (let i = 0; i < S.count; i++) if (is(i)) { f = is; break; }
    tagged.set(p, f);
  }
  return !!f;
}

function cut(part: Part, pane: GlassPane, m: Model): Cut | null {
  const pos = part.geo.attributes.position, idx = part.geo.index, rig = part.geo.attributes.rig;
  if (!pos || !idx) return null;
  const I = idx.array, count = I.length / 3, C = new Float32Array(count * 6), only = part.glass ? null : tagged.get(part)!;
  const [, sy, sz] = m.seat, side = pane === 'left' ? -1 : pane === 'right' ? 1 : 0, ahead = pane === 'front' ? -1 : 1;
  const pick: number[] = [], doored: number[] = [];
  let edge = -Infinity;
  for (let t = 0; t < count; t++) {
    const a = I[t * 3], b = I[t * 3 + 1], c = I[t * 3 + 2];
    if (only && !only(a)) continue;
    const ax = pos.getX(a), ay = pos.getY(a), az = pos.getZ(a), ux = pos.getX(b) - ax, uy = pos.getY(b) - ay, uz = pos.getZ(b) - az, vx = pos.getX(c) - ax, vy = pos.getY(c) - ay, vz = pos.getZ(c) - az;
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz);
    if (l < 1e-9) continue;
    nx /= l; ny /= l; nz /= l;
    const x = ax + (ux + vx) / 3, y = ay + (uy + vy) / 3, z = az + (uz + vz) / 3, o = t * 6;
    C[o] = x; C[o + 1] = y; C[o + 2] = z; C[o + 3] = nx; C[o + 4] = ny; C[o + 5] = nz;
    if (y < sy + 0.1 || ny * ny > 0.97) continue;
    if (side) {
      if (x * side < 0.3 || Math.abs(nx) < 0.6) continue;
      if (rig && rig.getW(a) ===(RIG.door + (side < 0 ? 0 : 1))) doored.push(t);
      pick.push(t);
    } else if ((z - sz) * ahead > (ahead < 0 ? 0.1 : 0.3) && Math.abs(nz) > 0.3 && Math.abs(nx) < 0.75) {
      pick.push(t);
      if (Math.abs(x) < 0.5) edge = Math.max(edge, z * ahead);
    }
  }
  let keep: number[];
  if (side) {
    if (doored.length > 1) keep = doored;
    else {
      keep = pick.filter((t) => C[t * 6 + 2] > sz - 1.1 && C[t * 6 + 2] < sz + 0.55);
    }
  } else {
    if (edge === -Infinity) return null;
    if (ahead > 0) { let first = Infinity; for (const t of pick) if (Math.abs(C[t * 6]) < 0.5) first = Math.min(first, C[t * 6 + 2]); edge = first + 1.3; }
    keep = pick.filter((t) => C[t * 6 + 2] * ahead > edge - 1.4 && (ahead < 0 ? C[t * 6 + 2] < sz : C[t * 6 + 2] < edge));
  }
  if (keep.length < 2) return null;
  const rx = side ? 0 : -ahead, rz = side ? side : 0;
  let y0 = Infinity, y1 = -Infinity;
  const each = (f: (x: number, y: number, z: number) => void) => { for (const t of keep) for (let k = 0; k < 3; k++) { const i = I[t * 3 + k]; f(pos.getX(i), pos.getY(i), pos.getZ(i)); } };
  each((_, y) => { y0 = Math.min(y0, y); y1 = Math.max(y1, y); });
  if (y1 - y0 < 0.18) return null;
  const band = (y1 - y0) * 0.25;
  const span = (lo: number, hi: number) => {
    let a = Infinity, b = -Infinity, d = 0, n = 0;
    each((x, y, z) => { if (y < lo || y > hi) return; const u = x * rx + z * rz; a = Math.min(a, u); b = Math.max(b, u); d += side ? x : z; n++; });
    return { a, b, d: d / Math.max(1, n) };
  };
  const L = span(y0, y0 + band), H = span(y1 - band, y1);
  if (!(L.b - L.a > 0.25)) return null;
  const at = (u: number, y: number, d: number): P3 => (side ? [d, y, u * rz] : [u * rx, y, d]);
  const corners: GlassShape['corners'] = [at(L.a, y0, L.d), at(L.b, y0, L.d), at(H.b, y1, H.d), at(H.a, y1, H.d)];
  return { shape: quad(corners), tris: new Set(keep) };
}

function cutOf(part: Part, pane: GlassPane, m: Model) {
  let by = cuts.get(part);
  if (!by) cuts.set(part, (by = new Map()));
  if (!by.has(pane)) by.set(pane, cut(part, pane, m));
  return by.get(pane)!;
}

const able = (v: Host) => !!v.model && !v.model.spec.two && v.model.anim === 'drive';

export function glassPane(v: Host, pane: GlassPane): GlassShape | null {
  if (!able(v) || !BIT[pane]) return null;
  for (const l of v.model.lods.slice(0, 2)) for (const p of l ?? []) if (glassy(p, v.model)) { const c = cutOf(p, pane, v.model); if (c) return c.shape; }
  return estimate(v.model, pane);
}

function glassCut(v: Host, pane: GlassPane) {
  return v.model.lods.slice(0, 2).some((l) => l?.some((p) => glassy(p, v.model) && !!cutOf(p, pane, v.model)));
}

const guesses = new WeakMap<Model, Map<GlassPane, GlassShape | null>>();
function estimate(m: Model, pane: GlassPane): GlassShape | null {
  let by = guesses.get(m);
  if (!by) guesses.set(m, (by = new Map()));
  if (by.has(pane)) return by.get(pane)!;
  if (pane === 'rear') return null;
  const parts = m.lods[1] ?? m.lods[0] ?? [], [sx, sy, sz] = m.seat, side = pane === 'left' ? -1 : pane === 'right' ? 1 : 0;
  const A: number[] = [];
  for (const p of parts) {
    const P = p.geo.attributes.position, I = p.geo.index?.array;
    if (!I) continue;
    for (let t = 0; t < I.length; t += 3) {
      if (Math.max(P.getY(I[t]), P.getY(I[t + 1]), P.getY(I[t + 2])) < sy) continue;
      for (let k = 0; k < 3; k++) { const i = I[t + k], x = P.getX(i), z = P.getZ(i); A.push(side ? z * side : x, P.getY(i), side ? -x * side : z - sz); }
    }
  }
  const cast = (i: number, j: number, k: number, x: number, y: number, sign: number) => {
    let d = -Infinity;
    for (let o = 0; o < A.length; o += 9) {
      const ax = A[o + i], ay = A[o + j], bx = A[o + 3 + i] - ax, by = A[o + 3 + j] - ay, cx = A[o + 6 + i] - ax, cy = A[o + 6 + j] - ay, det = bx * cy - cx * by;
      if (Math.abs(det) < 1e-9) continue;
      const px = x - ax, py = y - ay, u = (px * cy - cx * py) / det, w = (bx * py - px * by) / det;
      if (u >= 0 && w >= 0 && u + w <= 1) d = Math.max(d, sign * (A[o + k] + (A[o + 3 + k] - A[o + k]) * u + (A[o + 6 + k] - A[o + k]) * w));
    }
    return d * sign;
  };
  const top = side ? cast(0, 2, 1, sz * side, -sx * side, 1) : cast(0, 2, 1, sx, 0, 1);
  if (!(top > sy + 0.4)) { by.set(pane, null); return null; }
  const y1 = Math.min(top, sy + 1) - 0.1, half = side ? 0.35 : m.spec.w * 0.33, mid = side ? sz * side : 0;
  const depth = (x: number, y: number) => cast(0, 1, 2, x, y, -1);
  const d1 = depth(mid, y1), low = Math.max(sy + 0.3, y1 - (side ? 0.32 : 0.42));
  let y0 = y1, d0 = d1;
  while (y0 - 0.06 > low - 0.01) {
    const d = depth(mid, y0 - 0.06);
    if (!(d < 0) || (!side && d0 - d > 0.24) || d1 - d > 0.9) break;
    y0 -= 0.06; d0 = d;
  }
  const at = (x: number, y: number, d: number): P3 => {
    const own = depth(mid + (x - mid) * 0.8, y === y0 ? y + 0.05 : y - 0.05), e = (Math.abs(own - d) < 0.4 ? Math.min(own, d + 0.1) : d) - 0.03;
    return side ? [-e * side, y, x * side] : [x, y, e + sz];
  };
  let out: GlassShape | null = null;
  if (d0 < -0.3 && d1 < (side ? -0.3 : 0) && y1 - y0 > 0.15) out = { ...quad([at(mid - half, y0, d0), at(mid + half, y0, d0), at(mid + half * 0.85, y1, d1), at(mid - half * 0.85, y1, d1)]), painted: true };
  by.set(pane, out);
  return out;
}

function quad(corners: GlassShape['corners']): GlassShape {
  const e = new THREE.Vector3(...corners[1]).sub(new THREE.Vector3(...corners[0]));
  const n = new THREE.Vector3(...corners[3]).sub(new THREE.Vector3(...corners[0])).cross(e).normalize();
  return { corners, normal: [n.x, n.y, n.z] };
}

export function shatterGlass(v: Host, pane: GlassPane) {
  if (able(v) && BIT[pane] && glassCut(v, pane)) { any = true; broken.set(v, { mask: (broken.get(v)?.mask ?? 0) | BIT[pane], health: v.health }); }
  return false;
}

function without(p: Part, mask: number, m: Model): Part {
  const gone = PANES.filter((k) => mask & BIT[k]).map((k) => cutOf(p, k, m)?.tris).filter((s) => !!s);
  const idx = p.geo.index;
  if (!gone.length || !idx) return p;
  const I = idx.array, out: number[] = [];
  for (let t = 0; t < I.length; t += 3) if (!gone.some((s) => s.has(t / 3))) out.push(I[t], I[t + 1], I[t + 2]);
  const g = new THREE.BufferGeometry();
  for (const k in p.geo.attributes) g.setAttribute(k, p.geo.attributes[k]);
  g.boundingBox = p.geo.boundingBox; g.boundingSphere = p.geo.boundingSphere;
  if (!out.length) out.push(0, 0, 0);
  g.setIndex(out); g.userData.shared = true;
  return { ...p, geo: g };
}

export function glazed(v: Host, parts: Part[]): Part[] {
  if (!any) return parts;
  const b = broken.get(v);
  if (!b) return parts;
  if (v.health > b.health + 0.5) { broken.delete(v); return parts; }
  b.health = v.health;
  let by = variants.get(parts);
  if (!by) variants.set(parts, (by = new Map()));
  let out = by.get(b.mask);
  if (!out) {
    const lods = v.model.lods, far = parts === lods[2] && parts !== lods[1];
    const next = far ? parts : parts.map((p) => (glassy(p, v.model) ? without(p, b.mask, v.model) : p));
    by.set(b.mask, (out = next.some((p, i) => p !== parts[i]) ? next : parts));
  }
  return out;
}

export function mendGlass(v: object) { if (any) broken.delete(v); }

export function glazeVariants(parts: Part[]): Part[][] {
  const by = variants.get(parts);
  if (!by) return [];
  variants.delete(parts);
  return [...by.values()].filter((l) => l !== parts);
}

export const spareGlass: Omit<SpareGlass, 'throwing'> = {
  shape: (v, pane) => glassPane(v as unknown as Host, pane),
  remove: (v, pane) => { shatterGlass(v as unknown as Host, pane); },
  sheltered,
};
