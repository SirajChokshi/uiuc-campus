
import { absent } from '../fields.ts';
import { fitShade, fitStoop, hoodOf } from '../fixes/clearance.ts';
import { porchFit, porchSpan } from '../fixes/porch-fit.ts';
import type { Model, Wall } from '../model.ts';
import type { Shade } from '../place.ts';

interface Cover { s0: number; s1: number; y0: number; y1: number;   rod?: boolean }

const DEPTH = 1.4, UNDER = 0.1, RAIL = 1.1;
const AIR = 0.2;
const HEADROOM = 2;

const covers = new WeakMap<Wall, Cover[]>();

function coversOn(m: Model, w: Wall): Cover[] {
  let out = covers.get(w);
  if (out) return out;
  covers.set(w, (out = []));
  const list = out;
  const put = (s0: number, s1: number, y0: number, y1: number, rod?: boolean) => list.push({ s0, s1, y0, y1, rod });
  const posted = (s0: number, s1: number, floor: number, ceiling: number, top: number, posts: number) =>
    put(s0, s1, posts > DEPTH && ceiling - floor > 3.6 ? ceiling - HEADROOM + RAIL : floor, top);
  const shade = (k: Shade) => put(k.s0, k.s1, k.y, k.y + k.fascia + (k.kind === 'awning' ? Math.min(0.9, k.depth * 0.42) : 0));
  for (const k of w.fit?.shades ?? []) shade(k);
  for (const o of m.doors ?? []) {
    if (o.wall !== w || o.seat || o.cols?.arc) continue;
    const y = o.ground + o.rise, head = y + o.h, K = o.cols, st = w.style, q = m.masses[o.mass];
    if (o.shade) shade(fitShade(m, o));
    switch (o.kind) {
      case 'porch': {
        const r = w.runs.find((r) => o.s >= r.s0 && o.s <= r.s1) ?? w.runs[0];
        if (!r) break;
        const [a, b] = porchSpan(o, r), f = porchFit(m, o, a, b);
        posted(a - 0.2, b + 0.2, o.ground, f.ceiling, f.ceiling + f.beam + Math.max(f.pitch, f.gable), K ? K.out - K.r : o.depth - 0.3);
        break;
      }
      case 'portico':
        if (K) {
          const a = Math.min(K.at[0] - K.r - 0.1, o.s - o.w / 2 - 0.3), b = Math.max(K.at[K.at.length - 1] + K.r + 0.1, o.s + o.w / 2 + 0.3), t = y + Math.max(K.h, o.h + 0.2);
          posted(a, b, o.ground, t, t + Math.min(1, 0.4 + K.r * 1.6) + (K.pediment ? (b - a) * 0.2 : 0), K.out - K.r);
        } else {
          const room = q.y1 - y, t = y + (room < o.h + 1.6 ? o.h + 0.1 : Math.max(o.h + 0.5, Math.min(room - 1.2, o.span > 9 ? 8 : o.h + 1.2)));
          posted(o.s - o.span / 2 - 0.3, o.s + o.span / 2 + 0.3, o.ground, t, t + 1.15 + o.span * 0.2, o.depth - 0.8);
        }
        break;
      case 'canopy':
        if (!o.shade) {
          const k = hoodOf(m, o), posted = !absent(m.b, 'columns') && k.d > 1.8 && o.w > 2.5 && m.seed % 2 === 1;
          put(o.s - k.hw, o.s + k.hw, k.cy, k.cy + k.th);
          if (!k.colonnade && !posted) for (const s of [o.s - k.hw + 0.3, o.s + k.hw - 0.3]) put(s - 0.05, s + 0.05, k.cy + k.th, k.cy + k.th + 1.2, true);
        }
        break;
      case 'recess': { const f = st.arch === 'house' ? 0.2 : 0.35; put(o.s - o.w / 2 - f, o.s + o.w / 2 + f, o.ground, head + f); break; }
      case 'surround': put(o.s - o.w / 2 - 0.45, o.s + o.w / 2 + 0.45, o.ground, head + 0.6); break;
      case 'arch': put(o.s - o.w / 2 - 0.5, o.s + o.w / 2 + 0.5, o.ground, head + o.w / 2 + 0.5); break;
      case 'stoop':
        if (st.arch === 'house' || st.arch === 'shed' || st.arch === 'apartment' || st.arch === 'dorm') {
          const G = fitStoop(m, o);
          put(o.s - o.w / 2 - 0.5, o.s + o.w / 2 + 0.5, head + G.gap, head + G.gap + G.th + G.rise);
        }
        break;
      case 'vestibule': put(o.s - o.w / 2 - 0.6, o.s + o.w / 2 + 0.6, o.ground, head + 0.65); break;
      case 'awning': if (!o.shade) put(o.s - o.w / 2 - 0.4, o.s + o.w / 2 + 0.4, head - 0.1, head + 0.75); break;
      default: put(o.s - o.w / 2 - 0.12, o.s + o.w / 2 + 0.12, o.ground, head + 0.12);
    }
  }
  for (const k of m.columns ?? []) {
    if (k.wall !== w || k.door || k.under || k.path || k.arc || !k.out || !k.at.length) continue;
    const a = k.at[0] - k.r - 0.1, b = k.at[k.at.length - 1] + k.r + 0.1, t = k.y0 + k.h;
    posted(a, b, k.y0, t, t + (k.kind === 'porch_posts' ? 0.25 : Math.min(0.9, k.h * 0.14 + 0.15)) + (k.pediment ? Math.min(4, (b - a) * 0.2) : 0), k.out - k.r);
  }
  return out;
}

export const overEntrance = (m: Model, w: Wall, s: number, hw: number, y: number, air = 0) =>
  coversOn(m, w).some((k) => k.s1 > s - hw - air && k.s0 < s + hw + air && k.y1 > y - UNDER && k.y0 < (k.rod ? y + 0.1 : y + RAIL));

export function balconyBay(m: Model, w: Wall, a: number, bw: number, n: number, i: number, step: number, hw: number, y: number, lone: boolean, free: (s: number) => boolean): number | undefined {
  const at = (j: number) => a + (j + 0.5) * bw;
  if (!overEntrance(m, w, at(i), hw, y)) return at(i);
  if (!lone) return undefined;
  for (const j of [i - 1, i + 1, i + 2, i - 2]) {
    if (j < 0 || j >= n) continue;
    const near = [i - step, i + step].some((k) => k >= 1 && k < n && Math.abs(k - j) < 2);
    if (!near && !overEntrance(m, w, at(j), hw, y, AIR) && free(at(j))) return at(j);
  }
  return undefined;
}
