import rules from './glass-rules.json' with { type: 'json' };
import { hash } from './windows.ts';

export type Painted = 'window' | 'card' | 'far' | 'glass';
export interface Rules { materials: Record<string, string>;   far: Record<string, FarFix>;   halls?: Record<string, number[][]>;   revisions?: Record<string, (number | string)[]>;   variants?: Record<string, string[]> }
export interface HeroRules { revisions?: (number | string)[]; variants?: HeroRules[]; materials?: Record<string, string>; far?: Record<string, FarFix>;   halls?: number[][] }
export interface FarFix { keep?: number[][]; glass?: number[][]; mixed?: number[][]; cols?: number; rows?: number; cell?: [number, number]; frame?: number; lit?: number; max?: number; above?: number; gain?: number; even?: boolean; tint?: [number, number, number]; dark?: number }
export const gridded = (f: FarFix) => !!(f.rows || f.cell || f.frame || f.even || f.above || f.tint || f.dark || f.lit !== undefined);
const OPENING = 4.5;
const WALL = 10, BAY = [12, 9];

function listed(): Record<string, HeroRules> {
  try { return import.meta.glob<HeroRules>('./glass-rules/*.json', { eager: true, import: 'default' }); } catch {
    const fs = (globalThis as { process?: { getBuiltinModule?(m: string): { readdirSync(d: URL): string[]; readFileSync(f: URL, e: string): string } } }).process?.getBuiltinModule?.('node:fs');
    const dir = new URL('./glass-rules/', import.meta.url);
    return fs ? Object.fromEntries(fs.readdirSync(dir).filter((f) => f.endsWith('.json')).sort().map((f) => [`./glass-rules/${f}`, JSON.parse(fs.readFileSync(new URL(f, dir), 'utf8'))])) : {};
  }
}

export function gather(shared: Rules, files: Record<string, HeroRules>): Rules {
  const out: Rules = { materials: { ...shared.materials }, far: { ...shared.far } };
  const lay = (id: string, r: HeroRules) => {
    for (const [m, v] of Object.entries(r.materials ?? {})) out.materials[`${id}/${m}`] = v;
    for (const [k, v] of Object.entries(r.far ?? {})) out.far[`${id}/${k}`] = v;
    if (r.halls) (out.halls ??= {})[id] = r.halls;
    if (r.revisions) (out.revisions ??= {})[id] = r.revisions;
  };
  for (const [file, r] of Object.entries(files)) {
    const id = file.slice(file.lastIndexOf('/') + 1).replace(/\.json$/, '');
    lay(id, r);
    if (r.variants) (out.variants ??= {})[id] = r.variants.map((v, i) => { const k = `${id}@${i + 1}`; lay(k, { ...v, revisions: v.revisions ?? [] }); return k; });
  }
  return out;
}
export const RULES = gather(rules as Rules, listed());

const holds = (k: string, revision?: unknown) => { const only = RULES.revisions?.[k]; return !only || only.some((r) => r === revision); };
const sets = (id: string) => [id, ...(RULES.variants?.[id] ?? [])];
export function ruled(id = '', revision?: unknown) { return sets(id).find((k) => holds(k, revision)); }

export function paintedKind(name: string, id = '', level?: number, revision?: unknown): Painted | null {
  const of = (k: string) => RULES.materials[`${k}/${level}/${name}`] ?? RULES.materials[`${k}/${name}`], k = ruled(id, revision);
  const said = (k === undefined ? undefined : of(k)) ?? RULES.materials[`*/${name}`];
  if (said) return said === 'keep' ? null : (said as Painted);
  if (k === undefined && sets(id).some((s) => ['keep', 'far'].includes(of(s)))) return null;
  const n = name.toLowerCase();
  if (/^(emissive_)?window/.test(n)) return /stain|leaded|mosaic|rose|frost|shoji|spandrel|skylight|glass_?block/.test(n) ? null : 'window';
  return null;
}

export function isCard(pos: ArrayLike<number>, idx: ArrayLike<number>) {
  let all = 0, flat = 0;
  for (let i = 0; i + 2 < idx.length; i += 3) {
    const a = idx[i] * 3, b = idx[i + 1] * 3, c = idx[i + 2] * 3;
    const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2], vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, l = Math.hypot(nx, ny, nz);
    all += l; if (Math.abs(ny) > 0.7 * l) flat += l;
  }
  return all > 0 && flat < all * 0.1 && all / 2 / (idx.length / 3) > 0.15;
}

export interface Island { verts: number[]; tris: number[]; lo: number[]; hi: number[]; uv: number[] }

function weld(pos: ArrayLike<number>, uv: ArrayLike<number>, up: Int32Array): boolean {
  const n = up.length, key = new Float64Array(n * 5);
  let size = 16; while (size < n * 2) size *= 2;
  const slots = new Int32Array(size).fill(-1), mask = size - 1;
  for (let i = 0, k = 0; i < n; i++, k += 5) {
    key[k] = Math.round(pos[i * 3] * 100); key[k + 1] = Math.round(pos[i * 3 + 1] * 100); key[k + 2] = Math.round(pos[i * 3 + 2] * 100);
    key[k + 3] = Math.round(uv[i * 2] * 2000); key[k + 4] = Math.round(uv[i * 2 + 1] * 2000);
    let h = 0;
    for (let c = 0; c < 5; c++) { const v = key[k + c]; if (!(v > -1e15 && v < 1e15)) return false; h = Math.imul(h ^ (v | 0), 0x9e3779b1); h ^= h >>> 15; }
    up[i] = i;
    for (let s = h & mask; ; s = (s + 1) & mask) {
      const o = slots[s];
      if (o < 0) { slots[s] = i; break; }
      const q = o * 5;
      if (key[q] === key[k] && key[q + 1] === key[k + 1] && key[q + 2] === key[k + 2] && key[q + 3] === key[k + 3] && key[q + 4] === key[k + 4]) { up[i] = o; break; }
    }
  }
  return true;
}

export function islands(pos: ArrayLike<number>, uv: ArrayLike<number>, idx: ArrayLike<number>): Island[] {
  const n = pos.length / 3, up = new Int32Array(n);
  const find = (i: number): number => { while (up[i] !== i) { up[i] = up[up[i]]; i = up[i]; } return i; };
  const join = (a: number, b: number) => { a = find(a); b = find(b); if (a !== b) up[b] = a; };
  if (!weld(pos, uv, up)) for (let i = 0, seen = new Map<string, number>(); i < n; i++) {
    up[i] = i;
    const k = `${Math.round(pos[i * 3] * 100)},${Math.round(pos[i * 3 + 1] * 100)},${Math.round(pos[i * 3 + 2] * 100)},${Math.round(uv[i * 2] * 2000)},${Math.round(uv[i * 2 + 1] * 2000)}`, o = seen.get(k);
    if (o === undefined) seen.set(k, i); else up[i] = o;
  }
  for (let i = 0; i + 2 < idx.length; i += 3) { join(idx[i], idx[i + 1]); join(idx[i], idx[i + 2]); }
  const of: (Island | undefined)[] = new Array(n), out: Island[] = [];
  for (let t = 0; t + 2 < idx.length; t += 3) {
    const r = find(idx[t]);
    let s = of[r];
    if (!s) { of[r] = (s = { verts: [], tris: [], lo: [Infinity, Infinity, Infinity], hi: [-Infinity, -Infinity, -Infinity], uv: [Infinity, Infinity, -Infinity, -Infinity] }); out.push(s); }
    s.tris.push(idx[t], idx[t + 1], idx[t + 2]);
  }
  for (let i = 0; i < n; i++) {
    const s = of[find(i)];
    if (!s) continue;
    s.verts.push(i);
    for (let k = 0; k < 3; k++) { const v = pos[i * 3 + k]; if (v < s.lo[k]) s.lo[k] = v; if (v > s.hi[k]) s.hi[k] = v; }
    const u = uv[i * 2], v = uv[i * 2 + 1];
    s.uv[0] = Math.min(s.uv[0], u); s.uv[1] = Math.min(s.uv[1], v); s.uv[2] = Math.max(s.uv[2], u); s.uv[3] = Math.max(s.uv[3], v);
  }
  return out;
}

export function farPanes(pos: ArrayLike<number>, uv: ArrayLike<number>, idx: ArrayLike<number>, fix: FarFix, grid?: Float32Array, shade?: (i: number) => number): Float32Array | null {
  if (!fix.glass && !fix.mixed) return null;
  const out = new Float32Array((pos.length / 3) * 4), list = islands(pos, uv, idx), gain = (fix.lit === undefined ? 0.8 : 1) * (fix.gain ?? 1);
  const within = (s: Island, rects: number[][] = []) => { const u = (s.uv[0] + s.uv[2]) / 2, v = (s.uv[1] + s.uv[3]) / 2; return rects.some((q) => u >= q[0] && v >= q[1] && u <= q[2] && v <= q[3]); };
  const fit = (len: number, size: number) => Math.max(1, Math.round(len / size));
  const split = (n: number, len: number, size: number) => {
    if (!fix.frame) return [n, 1];
    const want = fit(len, size);
    let best = [1, n], cost = Infinity;
    for (let l = 1; l <= Math.min(n, want * 2); l++) { const each = fit(n, l), k = Math.abs(l * each - n) / n * 10 + Math.abs(l - want) / want; if (k < cost) { cost = k; best = [l, each]; } }
    return best;
  };
  for (const s of list) {
    if (within(s, fix.keep) || (fix.dark && !(shade && shade(s.verts[0]) <= fix.dark))) continue;
    const c = within(s, fix.glass) ? [1, gain] : within(s, fix.mixed) ? [-1, gain] : null;
    if (!c || c[1] <= 0) continue;
    const dx = s.hi[0] - s.lo[0], dz = s.hi[2] - s.lo[2], w = Math.max(Math.hypot(dx, dz), 1e-3), h = Math.max(s.hi[1] - s.lo[1], 1e-3);
    if (fix.max && Math.max(w, h) > fix.max) continue;
    let lean = 0;
    for (const i of s.verts) lean += (pos[i * 3] - (s.lo[0] + s.hi[0]) / 2) * (pos[i * 3 + 2] - (s.lo[2] + s.hi[2]) / 2);
    const sign = lean < 0 ? -1 : 1;
    const wall = !!fix.frame && Math.max(w, h) > WALL;
    const foot = s.lo[1] + h * (fix.above ?? 0), tall = h * (1 - (fix.above ?? 0));
    const [cols, nx] = split(fix.cols || fit(w, fix.cell?.[0] || 2.6), w, wall ? BAY[0] : OPENING), [rows, ny] = split(fix.rows || (fix.cell?.[1] ? fit(tall, fix.cell[1]) : 1), tall, wall ? BAY[1] : OPENING);
    const seed = Math.min(hash(Math.round(s.lo[0] * 2), Math.round(s.lo[1] * 2), Math.round(s.lo[2] * 2)), 0.999) + (wall ? 1 : 0);
    const half = (fix.frame ?? 0) / 2, fx = Math.min(0.25, (half * cols * nx) / w), fy = Math.min(0.25, (half * rows * ny) / tall);
    for (const i of s.verts) {
      const t = ((pos[i * 3] - s.lo[0]) * dx + (sign > 0 ? pos[i * 3 + 2] - s.lo[2] : s.hi[2] - pos[i * 3 + 2]) * dz) / (w * w);
      out.set([t * cols, ((pos[i * 3 + 1] - foot) / tall) * rows, seed, c[0] * c[1]], i * 4);
      grid?.set([nx, ny, fx, fy], i * 4);
    }
  }
  return out;
}
