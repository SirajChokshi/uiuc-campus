import type { XZ } from '../../../core/data.ts';
import type { Item } from '../furnish.ts';
import { clamp, inPoly, rCenter, rd, rw } from '../geom.ts';
import { branded } from '../gen/brands.ts';
import { isCirculation, type Kind } from '../kinds.ts';
import type { Finish } from '../looks/stage.ts';
import type { PRoom } from '../plan.ts';
import type { Lit, Shape } from './fixtures-draw.ts';
import { authorship, hash, settingOf, type Setting } from './fixtures-place.ts';
import type { Floor } from './pass.ts';

export interface Scheme { shape: Shape; r: number; y: number; step: number; body: number; over?: boolean; most: number }

const BRONZE = 0x4a3a2a, BRASS = 0xa8843e, BLACK = 0x2c2b2a, NICKEL = 0x9a9a96, WHITE = 0xe6e4de;
const ENAMEL = [0x2f3a34, 0x2c2b2a, 0x8a6a34, 0xe8e0cc, 0x6a3428];
const WORK = new Set<Kind>(['storage', 'mechanical', 'workshop', 'garage', 'stands', 'fitness', 'studio', 'concourse', 'kitchen_pro', 'lab']);

const hangAt = (H: number, want: number, tall: number) => Math.max(Math.min(2.2, H - tall - 0.05), Math.min(want, H - tall - 0.15));

export function schemeFor(f: Floor, r: PRoom, fin: Finish): Scheme | null {
  const H = r.h, ceil = fin.ceil, k = r.kind;
  if (ceil === 'sky' || ceil === 'dome' || H < 2.2 || k === 'gym') return null;
  const s = settingOf(f), raw = String(r.src.kind ?? '').toLowerCase();
  const home = s.home(r) && k !== 'kitchen_pro' && k !== 'garage' && k !== 'mechanical' && k !== 'worship';
  const eatery = k === 'cafe' || k === 'restaurant' || k === 'bar' || (k === 'dining' && !home) || (k === 'counter' && /order/.test(raw));
  const soft = home || eatery || k === 'worship';
  let who = authorship(f, r);
  if (who === 'kept' && soft && !fin.lamp && !r.src.home && branded(r)) who = 'free';
  if (who === 'kept' || (s.place === 'works' && !soft)) return null;
  if (who === 'described') {
    const named = r.src.space?.look?.lamp;
    if (named) {
      const cramped = (named === 'drum' || named === 'pendant' || named === 'chandelier' || named === 'ring') && H < 2.9 && (home || r.area < 12);
      const wrong = (named === 'strip' || named === 'troffer' || named === 'linear') && (home || k === 'worship' || k === 'cafe' || k === 'restaurant');
      if (!cramped && !wrong) return null;
    } else if (!soft) return null;
  } else if (fin.lamp && fin.lamp !== r.look?.lamp && !soft) return null;

  const S = Math.min(rw(r.inner), rd(r.inner)), grow = clamp(H / 4, 1, 2);
  const trim = [BRONZE, BRASS, NICKEL, BLACK][s.seed % 4];
  const flush = (rad = clamp(0.1 + Math.sqrt(r.area) * 0.018, 0.14, 0.24)): Scheme => ({ shape: 'flush', r: Math.min(rad * clamp(H / 3.2, 1, 1.8), S * 0.2), y: H - 0.11, step: 4.6, body: trim, most: 12 });
  const can = (): Scheme => ({ shape: 'can', r: 0.08 * grow, y: H, step: 2.6 * grow, body: WHITE, most: 40 });
  const shade = (rad: number, step = 4.6): Scheme => (H < 2.8 ? flush() : { shape: 'shade', r: Math.min(rad, S * 0.22), y: hangAt(H, Math.max(2.45, Math.min(H - 0.9, 2.5 + Math.max(0, H - 3.2) * 0.5)), 0.35), step, body: trim, most: 20 });
  const chandelier = (rad: number, step: number): Scheme => (H < (home ? 2.7 : 3.2) ? flush(0.26) : { shape: 'chandelier', r: Math.min(rad, S * 0.22), y: hangAt(H, (home ? 2.25 : 2.5) + Math.max(0, H - 3.2) * 0.5, 0.5), step, body: s.seed % 2 ? BRASS : BRONZE, most: 12, over: home });
  const panel = (): Scheme | null => {
    const small = r.area < 9 || S < 1.8;
    return small ? { shape: 'panel', r: 0.3, y: H, step: 2.6, body: WHITE, most: 20 } : null;
  };
  const linear = (): Scheme => ({ shape: 'linear', r: clamp(Math.max(rw(r.inner), rd(r.inner)) * 0.2, 0.5, 1.1), y: H < 3.2 ? H - 0.07 : hangAt(H, Math.max(2.7, H - 0.9), 0.07), step: 3.6 * clamp(H / 4, 1, 1.6), body: ceil === 'open' ? BLACK : WHITE, most: 60 });
  const track = (): Scheme => ({ shape: 'track', r: clamp(Math.max(rw(r.inner), rd(r.inner)) * 0.2, 0.5, 1.1), y: Math.min(H - 0.2, Math.max(2.4, Math.min(H - 0.2, Math.max(3.2, H - 1.2)))), step: 3.6, body: s.seed % 2 ? BLACK : WHITE, most: 30 });
  const strip = (): Scheme => ({ shape: 'strip', r: 0.6, y: ceil === 'open' && H >= 3.1 ? Math.max(2.6, H - 0.6) : H - 0.07, step: 3.6 * clamp(H / 4, 1, 1.6), body: WHITE, most: 80 });
  const highbay = (): Scheme => ({ shape: 'highbay', r: clamp(H * 0.04, 0.25, 0.5), y: H - clamp(H * 0.14, 0.6, 1.8), step: clamp(H * 0.9, 5, 10), body: 0x55585c, most: 80 });

  if (k === 'worship') {
    if (H < 3.2) return shade(0.28, 4);
    const rad = clamp(H * 0.035, 0.16, 0.32);
    return { shape: 'lantern', r: rad, y: hangAt(H, clamp(H * 0.58, 2.6, 6.5), rad * 4.3), step: clamp(H * 0.95, 4.8, 8), body: BRONZE, most: 16 };
  }
  if (home) {
    if (k === 'dining_room' || k === 'dining') return r.area > 60 ? chandelier(0.45, 5.5) : chandelier(clamp(Math.sqrt(r.area) * 0.08, 0.26, 0.4), 5);
    if (H > 4.5) return shade(0.26 * grow, 4.5);
    if (k === 'bathroom' || k === 'restroom' || k === 'hall' || k === 'corridor' || k === 'storage' || k === 'laundry' || k === 'stairs') return { ...flush(clamp(0.11 + S * 0.02, 0.13, 0.18)), step: 3.6 };
    if (k === 'lobby') return r.area > 30 && H > 3 ? chandelier(0.4, 5) : flush(0.2);
    if ((k === 'living' || k === 'lounge') && r.area > 50 && H >= 3.2) return s.place === 'house' ? chandelier(0.38, 5.5) : shade(0.3);
    if (k === 'kitchen' && H >= 2.9 && r.area > 14) return { shape: 'globe', r: 0.13, y: hangAt(H, 2.2, 0.3), step: 3, body: trim, most: 6 };
    return flush();
  }
  if (eatery) {
    if (k === 'dining' && ceil === 'tile' && !r.src.tenant && !/mixed/.test(f.L.kind ?? '') && (s.place === 'public' || s.place === 'works' || s.place === 'dorm') && !/restaurant|cafe/.test(raw)) return panel();
    if (H < 2.5) return fin.lamp === 'pendant' ? null : can();
    const pick = hash(`${r.src.tenant ?? r.src.name ?? ''}${s.seed}`) % 3, body = k === 'bar' ? BLACK : ENAMEL[(s.seed + pick) % ENAMEL.length];
    const big = r.area > 250, y = hangAt(H, big ? 2.7 : 2.4 + Math.max(0, H - 4) * 0.2, 0.3);
    if (big) return shade(clamp(0.28 * grow, 0.3, 0.42), 5.5);
    if (pick === 1) return { shape: 'globe', r: 0.15, y, step: 3.2, body: BRASS, over: true, most: 24 };
    if (pick === 2 && k === 'restaurant') return { ...shade(0.24, 3.4), y, over: true };
    return { shape: 'dome', r: 0.2, y, step: 3.2, body, over: true, most: 24 };
  }
  return shared(s, r, fin, { flush, can, shade, chandelier, panel, linear, track, strip, highbay });
}

type Kit = { flush: (r?: number) => Scheme; can: () => Scheme; shade: (r: number, step?: number) => Scheme; chandelier: (r: number, step: number) => Scheme; panel: () => Scheme | null; linear: () => Scheme; track: () => Scheme; strip: () => Scheme; highbay: () => Scheme };

function shared(s: Setting, r: PRoom, fin: Finish, K: Kit): Scheme | null {
  const k = r.kind, H = r.h, ceil = fin.ceil, raw = String(r.src.kind ?? '').toLowerCase(), grow = clamp(H / 4, 1, 1.8);
  const homely = s.place === 'flats' || s.place === 'hotel' || s.place === 'church';
  const usual = () => (ceil === 'tile' ? K.panel() : ceil === 'open' ? (H > 6 ? K.highbay() : K.linear()) : ceil === 'beam' || fin.deep ? K.shade(0.3 * grow, 4.5) : H > 5 ? K.linear() : K.can());

  if (WORK.has(k)) {
    if (ceil === 'tile') return K.panel();
    if (H > 5.5 && ceil === 'open') return K.highbay();
    if (k === 'fitness' || k === 'studio' || k === 'concourse' || k === 'lab') return ceil === 'open' || H > 4 ? K.linear() : K.can();
    return K.strip();
  }
  switch (k) {
    case 'dorm': return ceil === 'tile' ? K.panel() : K.flush(0.18);
    case 'stairs': case 'elevator': return ceil === 'tile' && !homely ? K.panel() : K.flush(0.18);
    case 'kitchen': return /break/.test(raw) && ceil === 'tile' ? K.panel() : K.flush(0.18);
    case 'lounge': case 'game_room': case 'music':
      if (raw === 'other' && !homely) return usual();
      if (k === 'music' && ceil === 'tile') return K.panel();
      return r.area > 18 ? K.shade(0.28 * grow) : K.flush(0.2);
    case 'ballroom':
      if (ceil === 'open') return K.shade(0.36 * grow, 5);
      return homely || ceil !== 'tile' ? K.chandelier(clamp(0.4 * grow, 0.4, 0.8), 6 * grow) : K.shade(0.36 * grow, 5);
    case 'theater': return ceil === 'open' ? K.linear() : K.can();
    case 'gallery': return K.track();
    case 'shop': return ceil !== 'tile' || (r.area < 160 && !/grocer/.test(raw)) ? K.track() : K.panel();
    case 'salon': return ceil === 'open' ? K.linear() : K.can();
    case 'library': return ceil === 'tile' ? K.panel() : ceil === 'open' ? K.linear() : K.shade(0.26 * grow, 5);
    case 'restroom': return homely || s.place === 'shop' ? K.flush(0.16) : usual();
    default: break;
  }
  if (isCirculation(k)) {
    if (homely) return k === 'lobby' && r.area > 40 ? (s.place === 'flats' ? K.shade(0.34 * grow, 4.5) : K.chandelier(0.42 * grow, 5.5)) : { ...K.flush(k === 'lobby' ? 0.22 : 0.18), step: 3.6, most: 20 };
    if (s.place === 'dorm' && ceil !== 'tile') return K.flush(0.2);
    if (s.place === 'shop') return K.can();
    if (k === 'lobby' && ceil !== 'tile' && r.area > 60 && H >= 3.4) return K.shade(0.36 * grow, 5);
    return usual();
  }
  if (k === 'meeting' && ceil !== 'tile' && r.area < 80) return K.shade(0.3, 4);
  return usual();
}

const TABLES = /^(table|cafe_table|high_table|round_table|conference_table|reading_table|dining_table|pool_table|bar_counter)$/;

export function spotsFor(r: PRoom, q: Scheme, items: Item[], grid?: { x: number; z: number }): { at: XZ[]; step: number } {
  const b = r.box, long = rw(r.inner) >= rd(r.inner), bar = q.shape === 'linear' || q.shape === 'track' || q.shape === 'strip' || q.shape === 'panel';
  const ex = (bar ? (long ? q.r : 0.3) : q.r) + 0.15, ez = (bar ? (long ? 0.3 : q.r) : q.r) + 0.15;
  const fits = (x: number, z: number, k = 1) => inPoly(r.poly, x - ex * k, z - ez * k) && inPoly(r.poly, x + ex * k, z - ez * k) && inPoly(r.poly, x - ex * k, z + ez * k) && inPoly(r.poly, x + ex * k, z + ez * k);
  const low = q.y < r.h - 0.3;
  const tall = low ? items.filter((it) => it.y + it.h > q.y - 0.1 && it.y < r.h) : [];
  const clear = (x: number, z: number) => !tall.some((it) => Math.hypot(it.x - x, it.z - z) < Math.max(it.w, it.d) / 2 + q.r);

  let step = q.step;
  step = Math.max(step, Math.sqrt(r.area / q.most));
  let at: XZ[] = [];
  if (q.over && !grid) {
    const tables = items.filter((it) => TABLES.test(it.kind) && it.y < 0.3 && it.w * it.d > 0.3).sort((m, n) => n.w * n.d - m.w * m.d);
    const gap = q.shape === 'chandelier' ? step * 0.8 : 2.6;
    for (const t of tables) {
      if (at.length >= q.most) break;
      if (fits(t.x, t.z, 0.8) && clear(t.x, t.z) && at.every((p) => Math.hypot(p[0] - t.x, p[1] - t.z) >= gap)) at.push([t.x, t.z]);
    }
    if (q.shape === 'chandelier' && r.area <= 40 && at.length) return { at: at.slice(0, 1), step: Math.max(step, Math.sqrt(r.area)) };
  }
  const over = at.length > 0;
  const axis = (len: number, g?: number) => {
    const n = Math.max(1, Math.round(len / (g ?? step))), every = g ? Math.max(1, Math.round(step / (len / n))) : 1;
    return { n, d: len / n, every, from: ((n - 1) % every) >> 1 };
  };
  const X = axis(rw(b), grid?.x), Z = axis(rd(b), grid?.z);
  step = Math.max(X.d * X.every, Z.d * Z.every);
  const apart = over ? step * 0.9 : 0;
  for (let i = X.from; i < X.n; i += X.every) for (let j = Z.from; j < Z.n; j += Z.every) {
    const x = b.x0 + (i + 0.5) * X.d, z = b.z0 + (j + 0.5) * Z.d;
    if (!fits(x, z) || !clear(x, z)) continue;
    if (over && at.some((p) => Math.hypot(p[0] - x, p[1] - z) < apart)) continue;
    at.push([x, z]);
  }
  if (!at.length) at = [rCenter(r.inner)];
  if (at.length > q.most * 1.3) { const k = at.length / q.most; at = Array.from({ length: q.most }, (_, i) => at[Math.floor(i * k)]); step *= Math.sqrt(k); }
  return { at, step };
}

export const litAt = (q: Scheme, top: number, glow: number): Lit => ({ shape: q.shape, r: q.r, top, y: q.shape === 'flush' || q.shape === 'can' || q.shape === 'panel' ? top - 0.11 : Math.min(q.y, top - (q.shape === 'track' ? 0.2 : 0.07)), body: q.body, glow });

export const tallOf = (q: Scheme) => (q.shape === 'lantern' ? q.r * 4.3 : q.shape === 'globe' ? q.r * 2.2 : q.shape === 'chandelier' ? 0.5 : q.shape === 'shade' ? Math.min(q.r * 0.75, 0.36) : q.shape === 'dome' || q.shape === 'highbay' ? q.r * 0.85 : 0.2);
