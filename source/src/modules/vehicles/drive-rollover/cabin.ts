import type * as THREE from 'three';
import type { Model, Part } from '../model.ts';
import { layoutOf } from '../wreck/glass/layout.ts';
import { clamp } from './rules.ts';

export interface Cabin {
  belt: number; top: number;
  z0: number; z1: number;
  most: number;
  driver: number; hx: number; hz: number; room: number;
}

interface Size { w: number; h: number; l: number; seat?: ArrayLike<number> }

const BINS = 24;
const cache = new WeakMap<Part[], Cabin>();

function finish(s: Size, belt: number, top: number, z0: number, z1: number, seat = s.seat, eye?: ArrayLike<number>): Cabin {
  belt = clamp(belt, 0.5, top - 0.3);
  if (z1 - z0 < 0.5) { const m = (z0 + z1) / 2; z0 = m - 0.25; z1 = m + 0.25; }
  const hip = seat?.[1] ?? s.h * 0.35, hx = seat?.[0] ?? -0.4, hz = (seat?.[2] ?? 0) + 0.15;
  const most = clamp((top - belt) * 0.6, 0.14, 0.34);
  const crown = Math.max(hip + 0.86, eye ? eye[1] + 0.2 : 0);
  return { belt, top, z0, z1, most, driver: hx > 0.1 ? 1 : -1, hx, hz, room: clamp(top - 0.08 - crown, 0.03, most) };
}

export function guessCabin(s: Size): Cabin {
  const at = s.seat?.[2] ?? 0, hl = s.l / 2;
  return finish(s, s.h * 0.68, s.h, Math.max(-hl, at - 0.35), Math.min(hl - 0.2, at + 0.9));
}

function measure(m: Model, parts: Part[], s: Size): Cabin {
  const hl = s.l / 2, high = new Float32Array(BINS), bin = (z: number) => clamp(Math.floor(((z + hl) / s.l) * BINS), 0, BINS - 1);
  let any = false;
  for (const p of parts) {
    const a = p.geo?.attributes?.position as THREE.InterleavedBufferAttribute | undefined;
    if (!a || p.glass) continue;
    const b = a.isInterleavedBufferAttribute ? (a.data.array as Float32Array) : (a.array as Float32Array), S = a.isInterleavedBufferAttribute ? a.data.stride : 3;
    if (!b) continue;
    const I = p.geo.index?.array, n = I ? I.length : a.count, every = 3 * Math.max(1, Math.floor(n / 30000));
    for (let t = 0; t + 2 < n; t += every) {
      const A = (I ? I[t] : t) * S, B = (I ? I[t + 1] : t + 1) * S, C = (I ? I[t + 2] : t + 2) * S;
      const y = (b[A + 1] + b[B + 1] + b[C + 1]) / 3;
      if (y < s.h * 0.6) continue;
      const x0 = Math.min(b[A], b[B], b[C]), x1 = Math.max(b[A], b[B], b[C]);
      if (x1 < s.w * 0.15 || x0 > s.w * 0.25) continue;
      const i0 = bin(Math.min(b[A + 2], b[B + 2], b[C + 2])), i1 = bin(Math.max(b[A + 2], b[B + 2], b[C + 2]));
      for (let i = i0; i <= i1; i++) if (y > high[i]) high[i] = y;
      any = true;
    }
  }
  const G = guessCabin(s);
  if (!any) return G;
  const L = layoutOf(m, s), real = L && !L.guessed ? L : null;
  const seat = m.seat?.[2] ?? s.seat?.[2] ?? 0;
  let peak = bin(seat);
  for (let i = Math.max(0, peak - 3), e = Math.min(BINS - 1, peak + 4); i <= e; i++) if (high[i] > high[peak]) peak = i;
  let top = high[peak];
  if (top < s.h * 0.6) return G;
  if (real && top > real.y1 + 0.16) top = real.y1 + 0.1;
  const near = top - Math.max(0.16, s.h * 0.11);
  let i0 = peak, i1 = peak;
  while (i0 > 0 && high[i0 - 1] > near) i0--;
  while (i1 < BINS - 1 && high[i1 + 1] > near) i1++;
  const w = s.l / BINS;
  let z0 = -hl + (i0 + 0.5) * w, z1 = -hl + (i1 + 0.5) * w;
  const F = real?.main[0], R = real?.main[1];
  if (F) z0 = Math.min(z0, F.z + F.bz);
  if (R) z1 = Math.max(z1, R.z + R.bz);
  let belt = G.belt;
  if (real) {
    let foot = Infinity;
    for (const p of real.panes) if (p.win >= 2 && p.hw > 0.2) foot = Math.min(foot, p.y - p.by);
    belt = (Number.isFinite(foot) ? foot : real.y0) - 0.04;
  }
  return finish(s, belt, top, z0, z1, m.seat ?? s.seat, m.cabin?.eye);
}

export function cabinOf(m: Model | undefined, s: Size): Cabin {
  const parts = m?.lods?.[1] ?? m?.lods?.[0];
  if (!m || !parts?.length) return guessCabin(s);
  let c = cache.get(parts);
  if (!c) cache.set(parts, (c = measure(m, parts, s)));
  return c;
}
