import type { AssetEntry } from '../../../../core/assets.ts';
import type { Press } from './press.ts';

export const DIR = 'modules/world/terrainfix/herofit', NAME = 'fit.json', FILE = `${DIR}/${NAME}`;
export const VERSION = 1;

export type Stored = [number, number, number, number, number, string, string];
export interface Fit { id: string; of: string; probe: number[]; press: Stored[] }
export interface Baked { version: number; stamp: string; fits: Fit[] }

const r = (v: number) => Math.round(v * 100);

export function heroKey(e: AssetEntry) {
  const h = (e.extra?.hero ?? {}) as { origin?: number[]; ground?: unknown };
  return [e.extra?.revision ?? '', ...(h.origin ?? []).map(r), ...(e.lods ?? []).map((l) => l?.triangles ?? 0), JSON.stringify(h.ground ?? '').length].join('|');
}
export const landmarkKey = (origin: readonly number[]) => origin.map(r).join('|');

function b64(u: Uint8Array) {
  let s = '';
  for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode(...u.subarray(i, i + 8192));
  return btoa(s);
}
function bytes(s: string) {
  const t = atob(s), u = new Uint8Array(t.length);
  for (let k = 0; k < t.length; k++) u[k] = t.charCodeAt(k);
  return u;
}
export const pack = (p: Press): Stored => [p.i, p.j, p.w, p.h, p.base, b64(p.d), b64(new Uint8Array(p.c.buffer, p.c.byteOffset, p.c.byteLength))];
export function unpack([i, j, w, h, base, s, t]: Stored): Press | null {
  const d = bytes(s), c = bytes(t);
  if (w < 2 || h < 2 || d.length !== w * h || c.length !== w * h * 2) return null;
  return { i, j, w, h, base, d, c: new Int16Array(c.buffer) };
}

export function fresh(b: Baked | null | undefined, keyOf: (id: string) => string | undefined, grade: (x: number, z: number) => number): Press[] {
  if (!b || b.version !== VERSION || !b.stamp || !Array.isArray(b.fits)) return [];
  const out: Press[] = [];
  for (const f of b.fits) {
    if (keyOf(f.id) !== f.of) continue;
    let same = true;
    for (let k = 0; k + 2 < f.probe.length; k += 3) if (!(Math.abs(grade(f.probe[k], f.probe[k + 1]) - f.probe[k + 2]) < 0.02)) same = false;
    if (same) for (const s of f.press) { const p = unpack(s); if (p) out.push(p); }
  }
  return out;
}
