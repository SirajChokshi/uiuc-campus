import { MeshoptSimplifier as M } from 'three/addons/libs/meshopt_simplifier.module.js';

export const simplifierReady: Promise<boolean> = M.supported ? M.ready.then(() => true, () => false) : Promise.resolve(false);

export function reduce(index: Uint32Array, pos: Float32Array, attrs: Float32Array, weights: number[], tris: number): Uint32Array | null {
  const target = Math.max(1, Math.floor(tris)) * 3;
  if (index.length <= target) return index;
  for (const flags of [[], ['Prune', 'Permissive']] as ('Prune' | 'Permissive')[][]) {
    const [out] = M.simplifyWithAttributes(index, pos, 3, attrs, weights.length, weights, null, target, 1, flags);
    if (out.length && out.length <= target) return out;
  }
  return null;
}

export const PART_STRAY = 0.04;

export function reducePart(index: Uint32Array, pos: Float32Array, attrs: Float32Array, weights: number[], tris: number): Uint32Array | null {
  const target = Math.max(1, Math.floor(tris)) * 3;
  if (index.length <= target) return index;
  let best: Uint32Array | null = null;
  for (const flags of [['Sparse', 'LockBorder'], ['Sparse'], ['Sparse', 'Prune']] as ('Sparse' | 'LockBorder' | 'Prune')[][]) {
    const [out] = M.simplifyWithAttributes(index, pos, 3, attrs, weights.length, weights, null, target, PART_STRAY, [...flags, 'ErrorAbsolute']);
    if (out.length && out.length <= target) return out;
    if (out.length && (!best || out.length < best.length)) best = out;
  }
  return best ?? index;
}

export function thin(index: Uint32Array, pos: Float32Array, attrs: Float32Array, weights: number[], tris: number): Uint32Array {
  const target = Math.floor(tris) * 3;
  return index.length <= target ? index : M.simplifyWithAttributes(index, pos, 3, attrs, weights.length, weights, null, target, 1, ['LockBorder'])[0];
}

export type Indices = Uint16Array | Uint32Array;
interface Look { normal: Float32Array; uv: Float32Array; surf?: Float32Array; fine?: Uint8Array; metres?: number }
export interface Cut {
  index: Indices; pos: Float32Array;
  look?: Look;
  hero?: { stray: number[]; shell?: boolean };
}
export const CAST_STRAY = 0.002;
export const SEEN_STRAY = [0.001, 0.002];
const LOOK = 7;
const EYE = 8;
const WEIGHTS = [0.01, 0.01, 0.01, 0.5, 0.5, 0.05, 0.02];

function metresPerUv(I: Indices, P: Float32Array, U: Float32Array) {
  let a3 = 0, a2 = 0;
  for (let t = 0; t + 2 < I.length; t += 3 * Math.max(1, Math.floor(I.length / 3000))) {
    const i = I[t] * 3, j = I[t + 1] * 3, k = I[t + 2] * 3, u = I[t] * 2, v = I[t + 1] * 2, w = I[t + 2] * 2;
    const ax = P[j] - P[i], ay = P[j + 1] - P[i + 1], az = P[j + 2] - P[i + 2], bx = P[k] - P[i], by = P[k + 1] - P[i + 1], bz = P[k + 2] - P[i + 2];
    a3 += Math.hypot(ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx);
    a2 += Math.abs((U[v] - U[u]) * (U[w + 1] - U[u + 1]) - (U[w] - U[u]) * (U[v + 1] - U[u + 1]));
  }
  return a2 > 1e-9 ? Math.sqrt(a3 / a2) : 1;
}

export function lookOf({ index, pos }: Cut, { normal: N, uv: U, surf: S, metres }: Look) {
  const k = Math.min(4, Math.max(0.2, metres ?? metresPerUv(index, pos, U))), n = pos.length / 3, out = new Float32Array(n * LOOK);
  for (let i = 0, o = 0; i < n; i++, o += LOOK) {
    out[o] = N[i * 3]; out[o + 1] = N[i * 3 + 1]; out[o + 2] = N[i * 3 + 2];
    out[o + 3] = U[i * 2] * k; out[o + 4] = U[i * 2 + 1] * k;
    if (S) { out[o + 5] = S[i * 4]; out[o + 6] = S[i * 4] === EYE ? S[i * 4 + 1] * 4 : S[i * 4 + 2]; }
  }
  return out;
}

export const DELICATE = 0.4;
const HERO_DELICATE = 0.2;
const word = (b: number) => (b === 0x80000000 ? 0 : b);

function split(index: Uint32Array, pos: Float32Array, { fine, surf }: Look): [Uint32Array, Uint32Array, Uint8Array | null] {
  const n = pos.length / 3, mark = new Uint8Array(n);
  if (fine) mark.set(fine);
  if (surf) for (let v = 0; v < n; v++) if (surf[v * 4] === EYE) mark[v] = 1;
  const rest = new Uint32Array(index.length), part = new Uint32Array(index.length);
  let r = 0, q = 0;
  for (let t = 0; t < index.length; t += 3) {
    const a = index[t], b = index[t + 1], c = index[t + 2];
    if (mark[a] || mark[b] || mark[c]) { part[q++] = a; part[q++] = b; part[q++] = c; } else { rest[r++] = a; rest[r++] = b; rest[r++] = c; }
  }
  if (!q) return [index, part.subarray(0, 0), null];
  if (!r) return [rest.subarray(0, 0), index, null];
  const bits = new Uint32Array(pos.buffer, pos.byteOffset, pos.length), at = new Map<number, number>();
  const hash = (v: number) => Math.imul(word(bits[v * 3]), 73856093) ^ Math.imul(word(bits[v * 3 + 1]), 19349663) ^ Math.imul(word(bits[v * 3 + 2]), 83492791);
  const note = (list: Uint32Array, len: number, bit: number) => { const done = new Uint8Array(n); for (let i = 0; i < len; i++) { const v = list[i]; if (!done[v]) { done[v] = 1; const h = hash(v); at.set(h, (at.get(h) ?? 0) | bit); } } };
  note(rest, r, 1); note(part, q, 2);
  const seam = new Uint8Array(n);
  for (let v = 0; v < n; v++) if (at.get(hash(v)) === 3) seam[v] = 1;
  return [rest.subarray(0, r), part.subarray(0, q), seam];
}

export function cutLighter(c: Cut): (Indices | null)[] {
  const { index: was, pos, look } = c, index = was instanceof Uint32Array ? was : Uint32Array.from(was);
  if (c.hero?.shell && look?.surf) return cutShell(c, index, look, c.hero.stray);
  const cut = (out: Uint32Array): Indices | null => (out.length && out.length < was.length * 0.8 ? (was instanceof Uint16Array ? Uint16Array.from(out) : out.slice()) : null);
  const target = Math.floor(index.length / 15) * 3;
  const cast = cut(M.simplify(index, pos, 3, target, CAST_STRAY, ['ErrorAbsolute'])[0]);
  if (!look) return [cast];
  const keep = lookOf(c, look), [rest, part, seam] = split(index, pos, look), flags: ('ErrorAbsolute' | 'Sparse')[] = seam ? ['ErrorAbsolute', 'Sparse'] : ['ErrorAbsolute'];
  const trim = (list: Uint32Array, e: number) => (list.length ? M.simplifyWithAttributes(list, pos, 3, keep, LOOK, WEIGHTS, seam, Math.floor(list.length / 15) * 3, e, flags)[0] : list);
  return [cast, ...(c.hero?.stray ?? SEEN_STRAY).map((e) => {
    if (!part.length) return cut(trim(rest, e));
    const a = trim(rest, e), b = trim(part, e * (c.hero ? HERO_DELICATE : DELICATE)), out = new Uint32Array(a.length + b.length);
    out.set(a); out.set(b, a.length);
    return cut(out);
  })];
}

const SHELL = 1.6;

function cutShell(c: Cut, index: Uint32Array, look: Look, stray: number[]): (Indices | null)[] {
  const S = look.surf!, on = (i: number) => Math.abs(Math.hypot(S[i * 4], S[i * 4 + 1], S[i * 4 + 2]) - SHELL) < 0.1;
  const shell: number[] = [], rest: number[] = [];
  for (let t = 0; t < index.length; t += 3) (on(index[t]) && on(index[t + 1]) && on(index[t + 2]) ? shell : rest).push(index[t], index[t + 1], index[t + 2]);
  if (!shell.length) return [null];
  const part = Uint32Array.from(shell), keep = lookOf(c, { ...look, surf: undefined });
  for (let v = 0; v < S.length / 4; v++) keep[v * LOOK + 6] = S[v * 4 + 3];
  return [null, ...stray.map((e) => {
    const [out] = M.simplifyWithAttributes(part, c.pos, 3, keep, LOOK, WEIGHTS, null, Math.floor(part.length / 15) * 3, e, ['ErrorAbsolute', 'Sparse', 'LockBorder']);
    if (!out.length || out.length + rest.length > index.length * 0.8) return null;
    const all = c.index instanceof Uint16Array ? new Uint16Array(out.length + rest.length) : new Uint32Array(out.length + rest.length);
    all.set(out); all.set(rest, out.length);
    return all;
  })];
}
