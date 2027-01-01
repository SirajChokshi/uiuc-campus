import type { XZ } from '../../../core/data.ts';
import { LINE, SHOP_OUT, STRIPE, bandOn, groundAlong, groundOn, storeOf, type Piece, type Side, type Store, type Yard } from '../../world/storefronts/fuel-store.ts';
import type { Extras } from '../build.ts';
import { SURF, edgeAB, type MeshBuf, type P3, type Surf } from '../mesh.ts';
import type { Model } from '../model.ts';
import { material } from '../style.ts';
import { drawWing } from './fuel-leanto.ts';
import { storeLettering } from './fuel-store-lettering.ts';
import { Pen, glow, paint, tone } from './store-pen.ts';

const iron = paint(0x2c2d2f), grey = paint(0x9a9c9e, SURF.metal), concrete = paint(0xb4b1aa, SURF.concrete);
const white = paint(0xeeede8), black = paint(0x18191b), yellow = paint(0xe0b020), lit = glow(0xfff0d8);
const clad = (c: { material: string; color: number }) => material(c.material, `#${c.color.toString(16).padStart(6, '0')}`, paint(c.color));

interface Wall { q: Side; f: Pen; top: number; st: Store }

function reach(st: Store, q: Side): [number, number] {
  const end = (s: Side): XZ => [s.a[0] + s.tx * s.len, s.a[1] + s.tz * s.len], near = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]) < 0.1;
  const ext = (o: Side | undefined, cross: number) => {
    if (!o?.band || cross >= 0) return 0;
    const cos = o.nx * q.nx + o.nz * q.nz;
    return (o.out - q.out * cos) / Math.max(0.3, -cross);
  };
  const l = st.sides.find((o) => o !== q && near(end(o), q.a)), r = st.sides.find((o) => o !== q && near(o.a, end(q)));
  return [l ? ext(l, l.tx * q.tz - l.tz * q.tx) : 0, r ? ext(r, q.tx * r.tz - q.tz * r.tx) : 0];
}

function band({ q, f, top: wallTop, st }: Wall) {
  const top = wallTop, back = -0.3;
  const y = bandOn(st, q), o = q.out, red = paint(st.band.color), [l, r] = reach(st, q), a = -l, b = q.len + r;
  const field = y + STRIPE + LINE;
  f.relief(paint(st.band.stripe), a, b, y, y + STRIPE, 0, o + 0.02);
  f.face(paint(st.band.pin), a, b, y + STRIPE, field, o + 0.01);
  f.relief(red, a, b, field, top, 0, o);
  storeLettering(f, q, st);
  if (f.far) return;
  f.relief(tone(red, 0.7), a - 0.02, b + 0.02, top - 0.07, top + 0.03, back, o + 0.03);
  f.flat(paint(0xdcdad4), a, b, 0, o, y - 0.005, -1);
  if (f.near) {
    const n = Math.max(1, Math.round(q.len / 2.4));
    for (let i = 1; i < n; i++) {
      const s = (q.len * i) / n;
      if (q.sign && Math.abs(s - q.sign.s) < q.sign.w / 2 + 0.2) continue;
      f.face(tone(red, 0.82), s - 0.01, s + 0.01, field, top - 0.07, o + 0.004);
    }
    if (o > 0.4) for (let s = 2; s < q.len - 1; s += 4) f.flat(lit, s - 0.12, s + 0.12, o - 0.3, o - 0.1, y - 0.012, -1);
  }
  if (!q.crown) return;
  const { s, w, peak } = q.crown, c0 = s - w / 2, c1 = s + w / 2, cap = paint(st.trim), hi = top;
  for (const c of [c0, c1]) f.slab(cap, c - 0.12, c + 0.12, field, hi, -0.32, o + 0.08);
  f.ext(cap, [[c0 - 0.12, hi], [c1 + 0.12, hi], [s, hi + peak]], -0.3, o + 0.04, true);
  f.poly(tone(cap, 0.86), [[c0 + 0.5, hi + 0.1], [c1 - 0.5, hi + 0.1], [s, hi + peak - 0.2]], o + 0.05);
  f.beam(cap, [c0 - 0.25, hi - 0.02, o - 0.1], [s, hi + peak + 0.05, o - 0.1], 0.14);
  f.beam(cap, [c1 + 0.25, hi - 0.02, o - 0.1], [s, hi + peak + 0.05, o - 0.1], 0.14);
}

function trims({ q, f, top, st }: Wall, wall: Surf) {
  const cap = paint(st.trim);
  if (!q.band) {
    f.slab(cap, -0.05, q.len + 0.05, top - 0.14, top + 0.03, -0.3, 0.05);
    if (f.near) for (let s = 1.5; s < q.len - 0.5; s += 3) f.relief(tone(cap, 0.92), s - 0.04, s + 0.04, top - 0.14, top + 0.035, 0.05, 0.058);
  }
  const h = st.plinth.h;
  if (h <= 0) return;
  const gaps: [number, number][] = q.pieces.filter((p) => p.kind === 'door').map((p) => [p.s - 0.56, p.s + 0.56]);
  if (q.shop) gaps.push([q.shop.from, q.shop.to]);
  gaps.sort((m, n) => m[0] - n[0]);
  let t = 0;
  for (const [g0, g1] of [...gaps, [q.len, q.len]]) {
    if (g0 - t > 0.1) {
      f.face(wall, t, g0, -1.2, h, 0.04);
      f.quad(wall, [[t, h, 0.04], [g0, h, 0.04], [g0, h + 0.04, 0], [t, h + 0.04, 0]], [0, 1, 1]);
      f.side(wall, t, -1.2, h, 0, 0.04, -1); f.side(wall, g0, -1.2, h, 0, 0.04, 1);
    }
    t = Math.max(t, g1);
  }
}

function serviceDoor(f: Pen, s: number, color: number, ex?: Extras) {
  const g = f.ground(s), frame = paint(0x6f7172), leaf = paint(color), y = g + 0.06, o = 0;
  f.slab(concrete, s - 0.9, s + 0.9, g - 0.5, y, o, o + 1.2, 1);
  f.face(leaf, s - 0.48, s + 0.48, y, y + 2.13, 0.025);
  f.relief(frame, s - 0.56, s - 0.48, y, y + 2.21, 0, 0.09);
  f.relief(frame, s + 0.48, s + 0.56, y, y + 2.21, 0, 0.09);
  f.relief(frame, s - 0.48, s + 0.48, y + 2.13, y + 2.21, 0, 0.09);
  f.slab(paint(0x55585a), s - 0.8, s + 0.8, y + 2.4, y + 2.5, 0, 0.8);
  if (!f.near) return;
  for (const k of [-0.65, 0.65]) f.beam(iron, [s + k, y + 2.5, 0.7], [s + k, y + 2.95, 0], 0.025);
  f.flat(lit, s - 0.15, s + 0.15, 0.3, 0.5, y + 2.39, -1);
  for (const k of [-1, 1]) f.face(paint(0x3c3e3e), s + k * 0.47 - 0.01, s + k * 0.47 + 0.01, y, y + 2.13, 0.035);
  f.relief(grey, s - 0.44, s + 0.44, y + 0.03, y + 0.3, 0.025, 0.035);
  f.disc(grey, s + 0.38, y + 1.0, 0.04, 0.04, 10);
  f.tube(grey, [[s + 0.38, y + 1.0, 0.03], [s + 0.38, y + 1.0, 0.1], [s + 0.25, y + 1.0, 0.1]], 0.014, 6);
  f.disc(grey, s + 0.38, y + 1.18, 0.03, 0.04, 8);
  for (const h of [0.3, 1.05, 1.8]) f.cyl(grey, s - 0.48, 0.09, y + h, y + h + 0.11, 0.014, 0.014, 6);
  f.relief(iron, s + 0.75, s + 0.87, g + 1.2, g + 1.38, 0, 0.05);
  ex?.signs.push({ text: 'EMPLOYEES', lines: ['EMPLOYEES', 'ONLY'], p: f.p(s, y + 1.6, 0.04), nx: f.e.nx, nz: f.e.nz, w: 0.5, h: 0.24, fg: 0xb01828, bg: 0xf2f2ee, serif: false, lit: false });
}

function piece(w: Wall, p: Piece, ex?: Extras) {
  const { q, f, top, st } = w, s = p.s, g = f.ground(s), o = q.shop && s > q.shop.from && s < q.shop.to ? SHOP_OUT : 0;
  const ceil = q.band ? bandOn(st, q) : top - 0.2;
  switch (p.kind) {
    case 'door': serviceDoor(f, s, p.color ?? 0x9c9e99, ex); return;
    case 'bollard': {
      const d = (p.o ?? 0.8) + o, c = paint(p.color ?? 0xe0b020);
      f.solid(s - 0.08, s + 0.08, g, g + 1.05, d - 0.08, d + 0.08);
      if (f.near) f.lathe(c, s, d, [[0.075, g - 0.3], [0.075, g + 0.98], [0.06, g + 1.04], [0, g + 1.06]], 10);
      else f.cyl(c, s, d, g - 0.3, g + 1.05, 0.075, 0.075, 6);
      return;
    }
    case 'spout': {
      const c = paint(p.color ?? st.trim), hi = q.band ? bandOn(st, q) : top - 0.45;
      f.relief(c, s - 0.05, s + 0.05, g + 0.2, hi, 0.02, 0.12);
      if (!f.near) return;
      if (!q.band) f.relief(tone(c, 0.95), s - 0.16, s + 0.16, hi, hi + 0.28, 0, 0.24);
      f.cheek(c, [[0.02, g + 0.3], [0.12, g + 0.3], [0.4, g + 0.12], [0.4, g + 0.04], [0.02, g + 0.2]], s - 0.05, s + 0.05);
      for (let y = g + 0.9; y < hi - 0.3; y += 1.3) f.relief(iron, s - 0.06, s + 0.06, y, y + 0.03, 0, 0.13);
      f.slab(concrete, s - 0.18, s + 0.18, g - 0.3, g + 0.04, 0.1, 0.8, 1);
      return;
    }
    case 'meter': {
      if (!f.near) return;
      for (const k of [-0.25, 0.25]) {
        f.relief(grey, s + k - 0.17, s + k + 0.17, g + 1.2, g + 1.7, 0, 0.14);
        f.tube(paint(0xc4ccd0), [[s + k, g + 1.48, 0.14], [s + k, g + 1.48, 0.26]], 0.1, 10);
        f.disc(paint(0x6d7478), s + k, g + 1.48, 0.1, 0.265, 12);
        f.tube(grey, [[s + k, g - 0.2, 0.07], [s + k, g + 1.2, 0.07]], 0.035, 6);
      }
      f.relief(grey, s - 0.5, s + 0.5, g + 1.75, g + 1.95, 0, 0.16);
      f.tube(grey, [[s + 0.4, g + 1.95, 0.06], [s + 0.4, ceil, 0.06]], 0.03, 6);
      return;
    }
    case 'gas': {
      if (!f.near) return;
      f.tube(yellow, [[s - 0.35, g - 0.2, 0.25], [s - 0.35, g + 0.85, 0.25], [s - 0.12, g + 0.85, 0.25], [s - 0.12, g + 0.7, 0.25]], 0.025, 6);
      f.soft(paint(0x8d9092), s - 0.2, s + 0.2, g + 0.35, g + 0.72, 0.12, 0.38, 0.05, 0);
      f.face(white, s - 0.1, s + 0.1, g + 0.55, g + 0.65, 0.385);
      f.tube(yellow, [[s + 0.12, g + 0.7, 0.25], [s + 0.12, g + 0.95, 0.25], [s + 0.5, g + 0.95, 0.25], [s + 0.5, g + 0.95, 0]], 0.025, 6);
      return;
    }
    case 'vent': {
      const hw = (p.w ?? 0.9) / 2, y = g + (p.y ?? 2.3), h = Math.min(0.6, ceil - y - 0.1);
      if (h < 0.2) return;
      f.relief(grey, s - hw, s + hw, y, y + h, o, o + 0.05);
      f.face(paint(0x55585a, SURF.louver), s - hw + 0.05, s + hw - 0.05, y + 0.05, y + h - 0.05, o + 0.055);
      return;
    }
    case 'ladder': {
      if (!f.near) return;
      for (const k of [s - 0.23, s + 0.23]) {
        f.tube(grey, [[k, g + 2.2, 0.22], [k, top + 0.7, 0.22], [k, top + 0.9, 0.12], [k, top + 0.95, -0.1], [k, top + 0.9, -0.32], [k, top + 0.7, -0.45], [k, top - 0.4, -0.45]], 0.022, 6);
        for (let y = g + 2.5; y < top; y += 1.5) f.beam(grey, [k, y, 0], [k, y, 0.22], 0.035);
      }
      for (let y = g + 2.4; y < top + 0.3; y += 0.3) f.beam(grey, [s - 0.23, y, 0.22], [s + 0.23, y, 0.22], 0.025);
      return;
    }
    case 'camera': {
      if (!f.near) return;
      const y = Math.min(g + (p.y ?? 3), ceil - 0.15);
      f.relief(white, s - 0.07, s + 0.07, y - 0.08, y + 0.08, o, o + 0.05);
      f.tube(white, [[s, y, o + 0.04], [s, y, o + 0.16], [s, y - 0.04, o + 0.22]], 0.022, 6);
      f.tube(white, [[s, y - 0.03, o + 0.18], [s, y - 0.14, o + 0.46]], 0.055, 8);
      f.disc(black, s, y - 0.14, 0.05, o + 0.47, 8);
      return;
    }
    case 'lamp': {
      const y = Math.min(g + (p.y ?? 3), ceil - 0.3);
      f.relief(iron, s - 0.18, s + 0.18, y, y + 0.25, o, o + 0.2);
      f.flat(lit, s - 0.14, s + 0.14, o + 0.04, o + 0.17, y - 0.01, -1);
      return;
    }
    case 'condenser': {
      const body = paint(p.color ?? 0xc9c8c0);
      f.solid(s - 0.45, s + 0.45, g, g + 0.9, 0.3, 1.2);
      f.slab(concrete, s - 0.55, s + 0.55, g - 0.4, g + 0.08, 0.2, 1.3, 1);
      f.slab(paint(0x6a6c6c, SURF.louver), s - 0.42, s + 0.42, g + 0.08, g + 0.85, 0.33, 1.17, 3);
      f.slab(body, s - 0.45, s + 0.45, g + 0.85, g + 0.92, 0.3, 1.2);
      if (f.near) { f.cyl(black, s, 0.75, g + 0.92, g + 0.93, 0.33, 0.33, 12); f.tube(black, [[s + 0.3, g + 0.3, 0.33], [s + 0.3, g + 0.3, 0]], 0.03, 6); }
      return;
    }
    case 'wood': {
      const hw = (p.w ?? 2.2) / 2, d0 = o + 0.08, d1 = o + 0.55, hi = g + (p.h ?? 0.95), bark = paint(p.color ?? 0x6b5540, SURF.wood);
      f.solid(s - hw, s + hw, g, hi, d0, d1);
      f.slab(bark, s - hw + 0.05, s + hw - 0.05, g + 0.12, hi - 0.08, d0, d1 - 0.03, 1);
      for (const k of [-hw, hw]) f.slab(iron, s + k - 0.025, s + k + 0.025, g - 0.1, hi, d0 + 0.2, d0 + 0.25, 1);
      f.slab(iron, s - hw, s + hw, g + 0.08, g + 0.12, d0, d1);
      if (!f.near) return;
      const ends = [paint(0xb08d62), paint(0x9c7a54), paint(0xc09c70)];
      for (let i = 0, y = g + 0.2; y < hi - 0.1; i++, y += 0.14) for (let j = 0, t = s - hw + 0.14 + (i % 2) * 0.07; t < s + hw - 0.1; j++, t += 0.15) f.disc(ends[(i * 7 + j * 3) % 3], t, y, 0.065, d1 - 0.02 + ((i + j * 5) % 4) * 0.01, 6);
      return;
    }
    case 'board': {
      const hw = (p.w ?? 2.2) / 2, h = p.h ?? 0.4, y = Math.min(g + (p.y ?? 2.5), ceil - h - 0.03), c = p.color ?? st.band.stripe;
      f.relief(paint(c), s - hw, s + hw, y, y + h, o, o + 0.06);
      if (p.text && f.near) ex?.signs.push({ text: p.text, p: f.p(s, y + h / 2, o + 0.07), nx: f.e.nx, nz: f.e.nz, w: hw * 2 - 0.1, h: h - 0.06, fg: 0xffffff, bg: c, serif: false, lit: false });
      return;
    }
    default: { const never: never = p.kind; throw never; }
  }
}

function dumpster(f: Pen, s: number, o: number, y: number) {
  const body = paint(0x2f4a3c), rib = tone(body, 0.85);
  f.cheek(body, [[o - 0.7, y + 0.15], [o + 0.5, y + 0.15], [o + 0.72, y + 0.7], [o + 0.72, y + 1.15], [o - 0.7, y + 1.4]], s - 0.95, s + 0.95);
  for (const [p, q] of [[-0.98, -0.01], [0.01, 0.98]]) f.cheek(black, [[o - 0.74, y + 1.4], [o + 0.76, y + 1.14], [o + 0.77, y + 1.2], [o - 0.73, y + 1.46]], s + p, s + q);
  if (!f.near) return;
  for (const k of [-1, 1]) {
    f.slab(rib, s + k * 0.95, s + k * 1.1, y + 0.8, y + 0.98, o - 0.62, o + 0.66);
    for (const q of [-0.55, 0.35]) f.slab(black, s + k * 0.75 - 0.04, s + k * 0.75 + 0.04, y, y + 0.16, o + q - 0.08, o + q + 0.08);
  }
  for (const a of [-0.6, 0, 0.6]) f.relief(rib, s + a - 0.03, s + a + 0.03, y + 0.7, y + 1.12, o + 0.72, o + 0.76);
}

type Run = NonNullable<Yard['runs']>[number]['kind'];
type Ends = [number | null, number | null];
function run(f: Pen, kind: Run, L: number, h: number, color: number | undefined, bed = 0, ends: Ends = [null, null]) {
  const n = Math.max(1, Math.ceil(L / (f.near ? 2.4 : 6)));
  for (let i = 0; i < n; i++) {
    const a = (L * i) / n, b = (L * (i + 1)) / n, g0 = f.ground(a), g1 = f.ground(b), lo = Math.min(g0, g1) - 0.4;
    const t = kind === 'fence' ? 0.03 : 0.14;
    if (f.col) {
      f.solid(a, b, lo, Math.max(g0, g1) + h, -Math.max(t, 0.08), Math.max(t, 0.08, bed));
      if (bed > 0 && !i && (ends[0] ?? 0) > 0) f.solid(a - ends[0]! * bed * 0.6, a, lo, g0 + h, bed * 0.6, bed);
      if (bed > 0 && i === n - 1 && (ends[1] ?? 0) > 0) f.solid(b, b + ends[1]! * bed * 0.6, lo, g1 + h, bed * 0.6, bed);
      continue;
    }
    const c = kind === 'fence' ? paint(color ?? 0x8a6a4c, SURF.wood) : paint(color ?? 0x8a8276, SURF.block_split);
    if (bed > 0) {
      const soil = paint(0x5a4a3a, SURF.gravel), y0 = g0 + h - 0.06, y1 = g1 + h - 0.06, back = bed - 0.5;
      const A = (o: number) => (i ? a : a - (ends[0] ?? 0) * o), B = (o: number) => (i < n - 1 ? b : b + (ends[1] ?? 0) * o);
      f.quad(soil, [[A(t), y0, t], [B(t), y1, t], [B(back), y1, back], [A(back), y0, back]], [0, 1, 0]);
      f.quad(soil, [[A(back), y0, back], [B(back), y1, back], [B(bed + 0.3), lo, bed + 0.3], [A(bed + 0.3), lo, bed + 0.3]], [0, 1, 1]);
      for (const [at, g, on] of [[a, g0, !i && ends[0] === null], [b, g1, i === n - 1 && ends[1] === null]] as const) {
        if (!on) continue;
        f.slab(c, at - t, at + t, lo, g + h, t, bed - 0.3);
        f.flat(concrete, at - t - 0.03, at + t + 0.03, t + 0.03, bed - 0.27, g + h + 0.02);
        f.quad(soil, [[at, lo, bed - 0.3], [at, g + h - 0.06, bed - 0.3], [at, lo, bed + 0.3]], [at ? 1 : -1, 0, 0]);
      }
    }
    const P = (s: number, y: number, k: number): P3 => [s, y, k * t];
    f.quad(c, [P(a, g0 + h, -1), P(b, g1 + h, -1), P(b, g1 + h, 1), P(a, g0 + h, 1)], [0, 1, 0]);
    for (const k of [-1, 1]) f.quad(c, [P(a, lo, k), P(b, lo, k), P(b, g1 + h, k), P(a, g0 + h, k)], [0, 0, k]);
    if (!i) f.side(c, a, lo, g0 + h, -t, t, -1);
    if (i === n - 1) f.side(c, b, lo, g1 + h, -t, t, 1);
    if (kind === 'block') f.quad(concrete, [[a, g0 + h + 0.02, -t - 0.03], [b, g1 + h + 0.02, -t - 0.03], [b, g1 + h + 0.02, t + 0.03], [a, g0 + h + 0.02, t + 0.03]], [0, 1, 0]);
    if (kind !== 'fence' || !f.near) continue;
    const post = tone(paint(color ?? 0x8a6a4c), 0.8);
    f.slab(post, a - 0.06, a + 0.06, lo, g0 + h + 0.08, -0.07, 0.07, 1);
    if (i === n - 1) f.slab(post, b - 0.06, b + 0.06, lo, g1 + h + 0.08, -0.07, 0.07, 1);
    f.beam(post, [a, g0 + h, 0], [b, g1 + h, 0], 0.12);
    for (let s = a + 0.3; s < b - 0.1; s += 0.3) for (const k of [-1, 1]) {
      const g = f.ground(s);
      f.quad(tone(post, 0.7), [[s, g, k * 0.035], [s + 0.02, g, k * 0.035], [s + 0.02, g + h - 0.06, k * 0.035], [s, g + h - 0.06, k * 0.035]], [0, 0, k]);
    }
  }
}

function yard(st: Store, m: MeshBuf, lod: number, col: boolean, ex?: Extras) {
  const line = (a: XZ, b: XZ, ground: number[], kind: Run, h: number, color?: number, bed?: number, ends?: Ends) => {
    const e = edgeAB(a, b);
    run(new Pen(m, e, st.base, lod, col, (s) => groundAlong(ground, e.len, s)), kind, e.len, h, color, bed, ends);
  };
  const stand = (at: XZ, facing: XZ, g: number) => {
    const l = Math.hypot(...facing) || 1;
    return new Pen(m, edgeAB(at, [at[0] + facing[1] / l, at[1] - facing[0] / l]), st.base, lod, col, () => g);
  };
  (st.yard.runs ?? []).forEach((r, i) => {
    const es = r.line.slice(1).map((c, j) => edgeAB(r.line[j], c));
    const mitre = (j: number) => {
      const p = es[j - 1], q = es[j];
      if (!p || !q) return null;
      const cross = p.tx * q.tz - p.tz * q.tx, cos = p.tx * q.tx + p.tz * q.tz;
      return Math.max(-1, Math.min(1, -cross / (1 + Math.max(0, cos))));
    };
    es.forEach((e, j) => line(e.a, e.b, st.runGround[i][j], r.kind, r.h, r.color, r.bed, [mitre(j), mitre(j + 1)]));
  });
  const bush = st.yard.shrubs;
  if (col) bush?.at.forEach((p, i) => {
    const g = st.shrubGround[i] + (bush.y ?? 0), { r, h } = bush, f = stand(p, [0, 1], g);
    f.solid(-r * 0.7, r * 0.7, g, g + h, -r * 0.7, r * 0.7);
  });
  (st.yard.poles ?? []).forEach((r, i) => {
    const g = st.poleGround[i], f = stand(r.at, r.facing, g), c = paint(r.color ?? 0x3b3b3b, SURF.metal), hi = g + r.h;
    f.solid(-0.15, 0.15, g, g + 3, -0.15, 0.15);
    f.cyl(concrete, 0, 0, g - 0.4, g + 0.7, 0.25, 0.25, 10);
    f.cyl(c, 0, 0, g + 0.7, hi, 0.1, 0.07, 8);
    f.slab(c, -0.04, 0.04, hi - 0.2, hi - 0.12, 0, 0.8);
    f.slab(c, -0.2, 0.2, hi - 0.25, hi - 0.1, 0.7, 1.3);
    f.flat(lit, -0.16, 0.16, 0.75, 1.25, hi - 0.26, -1);
    if (r.sign && f.near) {
      f.slab(white, -0.25, 0.25, g + 2, g + 2.5, 0.1, 0.12);
      ex?.signs.push({ text: r.sign.split(' ')[0], lines: r.sign.split(' '), p: f.p(0, g + 2.25, 0.13), nx: f.e.nx, nz: f.e.nz, w: 0.46, h: 0.44, fg: 0xb01828, bg: 0xf2f2ee, serif: false, lit: false });
    }
  });
  if (st.yard.dish && !col) {
    const g = st.height - 0.4, f = stand(st.yard.dish.at, st.yard.dish.facing, g), y = g + 1.3;
    f.cyl(grey, 0, 0, g, y, 0.05, 0.05, 6);
    f.poly(white, Array.from({ length: 14 }, (_, i): [number, number] => [0.7 * Math.cos((i / 14) * 6.2832), y + 0.7 * Math.sin((i / 14) * 6.2832)]), 0.1);
    f.quad(tone(white, 0.85), Array.from({ length: 14 }, (_, i): P3 => [0.7 * Math.cos((i / 14) * 6.2832), y + 0.7 * Math.sin((i / 14) * 6.2832), 0.08]), [0, 0, -1]);
    f.beam(iron, [0, y - 0.6, 0.1], [0, y - 0.1, 0.7], 0.04);
  }
  (st.yard.bins ?? []).forEach((r, i) => {
    const g = st.binGround[i], w = (r.w ?? 4) / 2, d = (r.d ?? 3) / 2, f = stand(r.at, r.facing, g);
    const W = (s: number, o: number): XZ => { const p = f.p(s, 0, o); return [p[0], p[2]]; };
    const kind = r.kind === 'block' ? 'block' : 'fence';
    const flat = [g, g];
    line(W(-w, d), W(-w, -d), flat, kind, 1.9, r.color); line(W(-w, -d), W(w, -d), flat, kind, 1.9, r.color); line(W(w, -d), W(w, d), flat, kind, 1.9, r.color);
    f.solid(-w, w, g, g + 1.4, -d, Math.min(d, -d + 1.8));
    f.slab(concrete, -w, w, g - 0.5, g + 0.05, -d, d + 0.6, 1);
    if (!col) for (const k of w > 2.8 ? [-1.3, 1.3] : [0]) dumpster(f, k, -d + 1, g + 0.05);
  });
  (st.yard.sheds ?? []).forEach((r, i) => {
    const g = st.binGround[(st.yard.bins?.length ?? 0) + i], w = r.w / 2, d = r.d / 2, hi = g + r.h, f = stand(r.at, r.facing, g);
    f.solid(-w, w, g - 0.5, hi, -d, d);
    f.slab(paint(0xcfcac0, SURF.siding), -w, w, g - 0.5, hi - 0.2, -d, d, 3);
    f.cheek(paint(r.color ?? 0x6e5549, SURF.shingle), [[-d - 0.2, hi - 0.25], [d + 0.2, hi - 0.25], [d + 0.2, hi - 0.15], [-d - 0.2, hi + 0.15]], -w - 0.2, w + 0.2);
    f.relief(paint(0x8a8780), -0.9, 0.9, g, g + 2, d, d + 0.04);
    f.face(iron, -0.01, 0.01, g, g + 2, d + 0.045);
  });
}

function draw(model: Model, st: Store, m: MeshBuf, lod: number, col: boolean, ex?: Extras) {
  const q0 = model.masses[0], d0 = model.detail?.[0];
  if (!q0 || !d0) return;
  const top = q0.y1 + d0.style.parapet - st.base, plinth = clad(st.plinth);
  for (const q of st.sides) {
    const e = edgeAB(q.a, [q.a[0] + q.tx * q.len, q.a[1] + q.tz * q.len]);
    const w: Wall = { q, st, top, f: new Pen(m, e, st.base, lod, col, (s) => groundOn(q, s)) };
    if (q.band && !col) band(w);
    if (lod >= 2) continue;
    if (!col) trims(w, plinth);
    for (const p of q.pieces) piece(w, p, ex);
  }
  for (const w of st.leanTos ?? []) drawWing(w, st, clad(w.wall), m, lod, col);
  if (lod < 2) yard(st, m, lod, col, ex);
}

export function dressStore(model: Model, m: MeshBuf, lod: number, ex: Extras) {
  const st = storeOf(model.b);
  if (!st) return;
  m.cuts = null;
  draw(model, st, m, lod, false, ex);
}
export function storeShell(model: Model, col: MeshBuf) {
  const st = storeOf(model.b);
  if (st) draw(model, st, col, 0, true);
}
