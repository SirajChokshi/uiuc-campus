import type * as THREE from 'three';
import type { Model, Part } from '../../model.ts';
import type { Car } from '../../vehicle.ts';
import { clamp } from './code.ts';
import { BAND, BUILD, SPLIT, type Build } from './heavy-code.ts';

export interface HeavyBody { build: Build; cab: number; body: number; split: number }

export function buildFor(kind: string | undefined, key = ''): Build {
  if (kind === 'bus') return /school/.test(key) ? BUILD.steel : BUILD.fibre;
  if (kind === 'firetruck' || kind === 'ambulance') return BUILD.alloy;
  if (kind === 'truck') return /tow|plow|bucket|garbage|refuse/.test(key) ? BUILD.steel : BUILD.box;
  return BUILD.steel;
}

const S = 19, STATIONS = 16, ROW = 0.1, ROWS = 24;

function flankOf(parts: readonly Part[], hw: number, hl: number): Float32Array {
  const reach = new Float32Array(STATIONS * ROWS);
  const len = (2 * hl) / STATIONS;
  for (const p of parts) {
    const a = p.geo?.attributes?.position as THREE.InterleavedBufferAttribute | undefined, I = p.geo?.index?.array;
    if (p.glass || !a?.data || a.data.stride !== S || !I) continue;
    const b = a.data.array as Float32Array;
    for (let t = 0; t + 2 < I.length; t += 3) {
      const A = I[t] * S, x = b[A];
      if (Math.abs(x) < hw * 0.6 || b[A + 3] * Math.sign(x) < 0.6) continue;
      const code = b[A + 18] % 8;
      if (code > 0.5 && code < 3.5) continue;
      const B = I[t + 1] * S, C = I[t + 2] * S;
      const y0 = Math.min(b[A + 1], b[B + 1], b[C + 1]), y1 = Math.max(b[A + 1], b[B + 1], b[C + 1]);
      if (y0 > ROWS * ROW) continue;
      const z0 = Math.min(b[A + 2], b[B + 2], b[C + 2]), z1 = Math.max(b[A + 2], b[B + 2], b[C + 2]);
      const d = Math.abs(x);
      const cz = Math.floor(((z0 + z1) / 2 + hl) / len), cy = Math.floor((y0 + y1) / 2 / ROW);
      if (cz >= 0 && cz < STATIONS && cy >= 0 && cy < ROWS && d > reach[cz * ROWS + cy]) reach[cz * ROWS + cy] = d;
      const s0 = Math.max(0, Math.ceil((z0 + hl) / len - 0.5)), s1 = Math.min(STATIONS - 1, Math.floor((z1 + hl) / len - 0.5));
      const r0 = Math.max(0, Math.ceil(y0 / ROW - 0.5)), r1 = Math.min(ROWS - 1, Math.floor(y1 / ROW - 0.5));
      for (let s = s0; s <= s1; s++) for (let r = r0; r <= r1; r++) { const i = s * ROWS + r; if (d > reach[i]) reach[i] = d; }
    }
  }
  return reach;
}

export function skirtOf(parts: readonly Part[], hw: number, hl: number, reach = flankOf(parts, hw, hl)): Float32Array {
  const out = new Float32Array(STATIONS).fill(NaN);
  for (let s = 0; s < STATIONS; s++) {
    let top = 0;
    for (let r = 4; r < ROWS; r++) top = Math.max(top, reach[s * ROWS + r]);
    if (top < hw * 0.7) continue;
    for (let r = 1; r < ROWS - 3; r++) {
      const i = s * ROWS + r, near = top - 0.15;
      if (reach[i] > near && reach[i + 1] > near && reach[i + 2] > near && reach[i + 3] > near) { out[s] = r * ROW; break; }
    }
  }
  return out;
}

function floorOf(reach: Float32Array, hw: number, from: number, to: number) {
  const full = (r: number) => { let n = 0; for (let s = from; s < to; s++) if (reach[s * ROWS + r] > hw - 0.2) n++; return n >= (to - from) * 0.85; };
  for (let r = 2; r < ROWS - 3; r++) if (full(r) && full(r + 2) && full(r + 3)) return r * ROW;
  return NaN;
}

function median(a: ArrayLike<number>, from: number, to: number) {
  const l: number[] = [];
  for (let i = Math.max(0, Math.floor(from)); i < Math.min(a.length, Math.ceil(to)); i++) if (a[i] === a[i]) l.push(a[i]);
  l.sort((x, y) => x - y);
  return l.length ? l[l.length >> 1] : NaN;
}

export const bandOver = (skirt: number, base: number) => clamp(Math.max(base, skirt + 0.25), BAND[0], BAND[1]);

const known = new WeakMap<Model, HeavyBody>();

export function heavyBody(v: Car): HeavyBody {
  const m = v.model, had = m && known.get(m);
  if (had) return had;
  const s = v.spec, hl = s.l / 2, r = s.r ?? 0.45, build = buildFor(v.kind, m?.key ?? '');
  const base = clamp(0.78 + (r - 0.4) * 0.5, 0.76, 0.9);
  const seat = (m?.seat ?? s.seat)?.[2] ?? -hl * 0.6;
  let split = clamp((seat + (v.kind === 'firetruck' ? 1.8 : 0.9) + hl) / s.l, SPLIT[0], SPLIT[1]);
  let cab = base, body = build === BUILD.box ? bandOver(r * 2.2, base) : base;
  const parts = m?.lods?.[1] ?? m?.lods?.[0];
  if (parts?.length) {
    const reach = flankOf(parts, s.w / 2, hl), sk = skirtOf(parts, s.w / 2, hl, reach), at = split * STATIONS;
    for (let i = 0; i < STATIONS; i++) {
      const z = ((i + 0.5) / STATIONS) * s.l - hl;
      if (s.axles?.some((a) => Math.abs(a - z) < r + 0.25)) sk[i] = NaN;
    }
    const fore = median(sk, 0, at);
    let aft = median(sk, at + 1, STATIONS - 1);
    if (build === BUILD.box) { const f = floorOf(reach, s.w / 2, Math.ceil(at) + 1, STATIONS - 1); aft = f === f ? Math.max(f, aft || 0) : NaN; }
    if (build === BUILD.fibre) { const all = median(sk, 1, STATIONS - 1); if (all === all) cab = body = bandOver(all, base); }
    else {
      if (fore === fore) cab = Math.min(bandOver(fore, base), base + 0.1);
      if (aft === aft) body = aft > 0.85 || build === BUILD.box ? bandOver(aft, base) : Math.min(bandOver(aft, base), cab + 0.12);
      if (aft > 0.85) {
        const r = Math.min(ROWS - 1, Math.round(aft / ROW) + 4), wide = (i: number) => reach[i * ROWS + r] > s.w / 2 - 0.12;
        for (let i = 2; i < STATIONS / 2; i++) if (wide(i) && wide(i + 1) && wide(i + 2)) { split = clamp(i / STATIONS, SPLIT[0], SPLIT[1]); break; }
      }
    }
  }
  const out = { build, cab, body, split };
  if (m) known.set(m, out);
  return out;
}
