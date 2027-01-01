import type { Model } from '../../model.ts';
import { clamp, hash2, hashStr, lerp, noise, smooth } from '../../util.ts';
import type { Sink } from '../types.ts';
import { crossing } from './crossing.ts';
import { BED, FLUSH, GAUGE, PLATE, SECTION, TIE } from './dims.ts';
import { along, mkAt, walk, type At, type Course, type Grade, type Diamond, type Span, type Track, type Turnout } from './net.ts';
import { rail, type Detail, type Finish, type St } from './rails.ts';
import { Frame, foul, quad, tint } from './shape.ts';
import { TIES, iron, plainTie, tiePaint, type TieKind } from './ties.ts';
import { cribRows, tieLook, tieTone } from '../../terrainfix/bridges/track-wear.ts';

type C3 = [number, number, number];
interface Style { bed: C3; oil: number; shoulder: number; toe: number; rough: number;   sink: number; fin: Finish; skew: number; weeds: number;   fringe: number }
export const STYLE: Record<Grade, Style> = {
  main: { bed: [1, 1, 1], oil: 1, shoulder: 1.65, toe: 2.6, rough: 0.008, sink: 0, fin: { iron: [0.95, 0.98, 1.02], shine: 0.75 }, skew: 0.009, weeds: 0, fringe: 0.45 },
  branch: { bed: [0.88, 0.83, 0.78], oil: 0.7, shoulder: 1.55, toe: 2.45, rough: 0.015, sink: 0.012, fin: { iron: [1.05, 1, 0.98], shine: 0.55 }, skew: 0.016, weeds: 0.18, fringe: 0.5 },
  siding: { bed: [0.76, 0.71, 0.63], oil: 0.8, shoulder: 1.5, toe: 2.35, rough: 0.02, sink: 0.02, fin: { iron: [1.1, 1, 0.96], shine: 0.35 }, skew: 0.025, weeds: 0.9, fringe: 0.7 },
  dead: { bed: [0.58, 0.58, 0.46], oil: 0.3, shoulder: 1.45, toe: 2.2, rough: 0.03, sink: 0.03, fin: { iron: [1.3, 1.12, 1.02], shine: 0 }, skew: 0.04, weeds: 1.8, fringe: 1 },
};
const A = mkAt(), B = mkAt(), f = new Frame();

export function tieAt(t: Track, s: number): TieKind {
  const special = t.laps.some((l) => s > l.s0 - 8 && s < l.s1 + 8) || t.diamonds.some((d) => Math.abs(d.s - s) < 8);
  switch (t.look.grade) {
    case 'main': {
      const declared = t.tags['railway:tie'] ?? t.tags['railway:sleeper'];
      const block = Math.floor(t.mile(s) / 900);
      const conc = declared ? t.look.concrete : (t.look.mph >= 70 || !t.look.mph) && (block + (hashStr(t.name || 'main') % 3)) % 3 === 0;
      return conc && !special && !(t.bridge && t.len < 60) ? 'concrete' : 'clip';
    }
    case 'branch': return 'spike';
    case 'siding': return 'spike';
    case 'dead': return 'old';
    default: { const never: never = t.look.grade; return never; }
  }
}
const VARIANT: Record<TieKind, [TieKind, number]> = { clip: ['clip2', 0.22], clip2: ['clip', 0], spike: ['old', 0.35], old: ['spike', 0.15], concrete: ['concrete', 0] };

export const fills = new WeakMap<Model, (t: Track, x: number, z: number, g: number) => number | undefined>();

const carriedAt = (t: Track, s: number) => t.carried?.find((c) => s >= c.s0 && s <= c.s1);

export function sideY(M: Model, t: Track, s: number, off: number, x: number, z: number) {
  const g = M.t.at(x, z);
  if (t.carried && carriedAt(t, s)) return Math.max(g, t.y(s));
  if (!t.st.prof || t.bare) return g;
  const q = (s * t.e.line.len) / t.len, d = M.L.deck(t.st, q), a = Math.abs(off);
  if (t.bridge) return d;
  if (a <= 2) return Math.max(g, d);
  const shaped = fills.get(M)?.(t, x, z, g);
  if (shaped !== undefined) return shaped;
  const way = off > 0 ? 1 : -1, toe = toeOf(M, t, q, way);
  if (a >= toe) return g;
  const [tx, tz] = t.e.line.pt(q, way * toe);
  return Math.max(g, lerp(d + 0.12, M.t.at(tx, tz) - 0.25, (a - 2) / (toe - 2)));
}

const toes = new WeakMap<Track, Float32Array>();
function toeOf(M: Model, t: Track, q: number, way: number) {
  let c = toes.get(t);
  if (!c) toes.set(t, (c = new Float32Array((Math.ceil(t.e.line.len / 4) + 1) * 2)));
  const i = Math.round(clamp(q, 0, t.e.line.len) / 4), j = i * 2 + (way > 0 ? 1 : 0);
  return c[j] || (c[j] = M.L.toe(t.st, Math.min(i * 4, t.e.line.len), way));
}

const tieY = (t: Track, a: At) => a.y + TIE + t.lift - a.dip;

function frameOn(t: Track, s: number) {
  t.at(s, A);
  const y0 = t.y(s - 1) - t.dip(s - 1), y1 = t.y(s + 1) - t.dip(s + 1);
  return f.set(A.x, tieY(t, A), A.z, A.rx, A.rz, (y1 - y0) / 2);
}

function stations(t: Track, s0: number, s1: number, step: number, extra: number[] = []) {
  const L = t.line, out = [s0];
  const pts = [s1, ...extra.filter((x) => x > s0 + 0.05 && x < s1 - 0.05)];
  for (let i = L.seg(s0) + 1; i < L.p.length && L.s[i] < s1 - 0.05; i++) if (L.s[i] > s0 + 0.05) pts.push(L.s[i]);
  pts.sort((a, b) => a - b);
  const gap = Math.min(step * 0.15, 0.6);
  for (const p of pts) {
    const a = out[out.length - 1];
    if (p - a < gap && p !== s1) continue;
    if (p === s1 && p - a < gap && out.length > 1) out.pop();
    const b = out[out.length - 1], n = Math.max(1, Math.ceil((p - b) / step - 0.01));
    for (let k = 1; k <= n; k++) out.push(lerp(b, p, k / n));
  }
  return out;
}
const ramps = (t: Track) => [...t.spans, ...t.beyond].flatMap((p) => [2, 5, 8, 11, 14].flatMap((d) => [p.s0 - d, p.s1 + d])).concat(t.carried?.flatMap((c) => [c.s0 - 0.7, c.s0, c.s1, c.s1 + 0.7]) ?? []);

function open(t: Track, s0: number, s1: number, pad = 0): [number, number][] {
  const out: [number, number][] = [];
  let a = s0;
  for (const p of t.spans) {
    if (p.s1 + pad <= a || p.s0 - pad >= s1) continue;
    if (p.s0 - pad > a + 0.05) out.push([a, p.s0 - pad]);
    a = Math.max(a, p.s1 + pad);
  }
  if (s1 > a + 0.05) out.push([a, s1]);
  return out;
}

function roomAt(t: Track, s: number, side: number): [number, boolean] {
  if (!t.room.length) return [0, false];
  const q = clamp(s / t.ds, 0, t.n - 1), i = Math.min(t.n - 2, Math.floor(q)), o = side > 0 ? 1 : 0, r0 = t.room[i * 2 + o], r1 = t.room[i * 2 + 2 + o];
  if (!r0 || !r1) { const j = q - i < 0.5 ? i : i + 1; return [t.room[j * 2 + o], !!t.under[j * 2 + o]]; }
  return [lerp(r0, r1, q - i), !!t.under[i * 2 + o]];
}

function bedY(t: Track, a: At) {
  const top = BED + t.lift - STYLE[t.look.grade].sink;
  if (!a.dip) return a.y + top;
  const k = a.dip / (TIE + PLATE + SECTION + t.lift - FLUSH);
  return a.y + top + (FLUSH - 0.012 - top) * Math.pow(k, 2.4);
}
const oilAt = (t: Track, m: number) => STYLE[t.look.grade].oil * (0.45 + 0.6 * noise(m / 23, 3.1, t.grain)) * (0.75 + 0.5 * noise(m / 5, 7.7, 2));
function toeAt(M: Model, t: Track, s: number, a: At, g: number) {
  const S = STYLE[t.look.grade], m = t.mile(s), k = t.grain + (g * t.sense > 0 ? 40 : 80);
  const rag = (noise(m / 5, 1.5, k) - 0.45) * 1.1 + (noise(m / 1.1, 4.5, k) - 0.5) * 0.5 + (hash2(Math.round(m * 0.9), k + 3, 7) - 0.5) * 0.3;
  const free = Math.max(S.shoulder + 0.55, S.toe + rag), o = g * S.toe, x = a.x + a.rx * o, z = a.z + a.rz * o, drop = a.y - sideY(M, t, s, o, x, z);
  const deck = t.carried && carriedAt(t, s);
  if (deck) return clamp(deck.wide, S.shoulder + 0.3, S.toe);
  const out = free + clamp(drop * 1.5, 0, 1.5);
  if (!t.shaped) return out;
  const rise = a.y - M.t.at(x, z);
  return lerp(out, S.toe + clamp(rag * 0.3, -0.25, 0.1), smooth(0.15, 0.5, rise));
}
function bedTone(t: Track, m: number, u: number, fade: number, oil = oilAt(t, m)): C3 {
  const S = STYLE[t.look.grade], [r, g, b] = foul(u, oil), brown = noise(m / 60, 1.3, t.grain + 9) * 0.18, soil = fade * (t.rank ? 0.6 : 0.3) + brown;
  const d = (1 - soil * 0.35) * (0.92 + 0.14 * noise(m / 9, u, 3));
  return [S.bed[0] * r * d, S.bed[1] * g * d * (1 - soil * 0.1), S.bed[2] * b * d * (1 - soil * 0.25)];
}

function bed(M: Model, o: Sink, t: Track, s0: number, s1: number) {
  const k = o.flat, S = STYLE[t.look.grade], lod = o.lod, plain = lod > 0 || o.quality === 'low';
  const narrow = t.bridge && !t.wide, lap = narrow ? 1.7 : S.shoulder, far = t.wide ? 2.4 : S.toe;
  const inner = plain ? [0, lap] : [0, 0.3, 0.55, 0.76, 1.05, 1.38, lap], outer = plain ? [1] : [0.3, 0.65, 1];
  const half: number[][] = [...inner.map((v) => [v, 0]), ...outer.map((v) => [v, 1])];
  const cols = [...half.slice(1).reverse().map(([v, w]) => [-1, v, w]), ...half.map(([v, w]) => [1, v, w])];
  const ss = stations(t, s0, s1, lod ? 14 : plain ? 8 : t.bridge ? 4 : 1.1, ramps(t));
  const rows = ss.map((s) => {
    t.at(s, A);
    const m = t.mile(s), top = bedY(t, A), oil = oilAt(t, m);
    const L = roomAt(t, s, -1), R = roomAt(t, s, 1), lead = L[1] && (!R[1] || L[0] < R[0]) ? -1 : R[1] ? 1 : 0, gap = lead < 0 ? L[0] : lead ? R[0] : 99;
    const deck = plain && t.carried ? carriedAt(t, s) : undefined;
    const toes = deck ? [clamp(deck.wide, S.shoulder + 0.3, S.toe), clamp(deck.wide, S.shoulder + 0.3, S.toe)] : narrow ? [1.95, 1.95] : t.wide || plain ? [far, far] : [toeAt(M, t, s, A, -1), toeAt(M, t, s, A, 1)];
    return cols.map(([g, v, out]) => {
      const [room, under] = g < 0 ? L : R;
      let u = out ? (v < 0.5 && !t.bridge ? lerp(lap, Math.min(S.toe, toes[g > 0 ? 1 : 0]), v) : lerp(lap, toes[g > 0 ? 1 : 0], v)) : v, y = top, fade = out ? v : 0;
      if (out) {
        const x = A.x + A.rx * u * g, z = A.z + A.rz * u * g, ground = sideY(M, t, s, u * g, x, z);
        const foot = t.bridge ? A.y + 0.02 : plain ? Math.min(top - 0.05, ground - (lod ? 0.3 : 0.07)) : ground - 0.025;
        y = plain || t.wide ? (t.wide ? lerp(top, foot, v) : foot) : v < 0.5 ? Math.max(lerp(top, foot, 0.45), Math.min(top - 0.02, ground + 0.06)) : v < 1 ? Math.max(lerp(top, foot, 0.8), ground + 0.03) : foot;
      }
      if (room && room < 8 && !narrow) {
        const fill = 1 - smooth(6.8, 8, room);
        u = lerp(u, Math.min(u, under ? Math.max(0, room - 1.2) : Math.max(lap, room / 2 + 0.6)), fill);
        y = lerp(y, Math.max(y, top - 0.04 - fade * (0.03 + Math.max(0, room - 4) * 0.03)), fill);
        fade *= 1 - fill;
      }
      if (lead) {
        const lim = 1.2 - gap;
        if (-g * lead * u < lim) { u = -g * lead * lim; y = Math.min(top, Math.max(y, top - 0.04)); }
        y -= 0.025;
      }
      if (!plain && !t.bridge && A.dip < 0.2) y += S.rough * (noise(m / 1.7, u * g * 0.8, 5) - (u < 1.3 ? 1.2 : 0.5)) * 2 * (1 - fade * 0.6);
      const x = A.x + A.rx * u * g, z = A.z + A.rz * u * g;
      if (fade < 1 && !t.bridge) y = Math.max(y, M.t.at(x, z) + (fade ? 0.025 : 0.02));
      return [x, y, z, u * g, fade, oil, m];
    });
  });
  k.paint('ballast', 0xffffff, 1, 0.1);
  const T = tieAt(t, (s0 + s1) / 2) === 'concrete' ? [1.1, 1.1, 1.1] : [0.75, 0.68, 0.62];
  let prev: number[] = [];
  rows.forEach((row, i) => {
    const c0 = rows[Math.max(0, i - 1)], c1 = rows[Math.min(rows.length - 1, i + 1)];
    const cur = row.map(([x, y, z, u, fade, oil, m], j) => {
      const a = row[Math.max(0, j - 1)], b = row[Math.min(row.length - 1, j + 1)], c = c0[j], d = c1[j];
      const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = d[0] - c[0], vy = d[1] - c[1], vz = d[2] - c[2];
      let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, l = Math.hypot(nx, ny, nz);
      if (l < 1e-6) { nx = 0; ny = 1; nz = 0; l = 1; } else if (ny < 0) l = -l;
      const [r, g, bl] = bedTone(t, m, u, fade, oil), q = lod && !fade ? 0.6 : 0, under = plain || Math.abs(u) > 1.4 ? 1 : 0.8;
      tint(k, lerp(r * under, r * T[0], q), lerp(g * under, g * T[1], q), lerp(bl * under, bl * T[2], q));
      return k.v(x, y, z, nx / l, ny / l, nz / l, x, z);
    });
    if (i) for (let j = 0; j < cur.length - 1; j++) { k.up(prev[j], prev[j + 1], cur[j + 1]); k.up(prev[j], cur[j + 1], cur[j]); }
    prev = cur;
  });
}

export function drawTrack(M: Model, o: Sink, t: Track, s0: number, s1: number) {
  for (const [a, b] of open(t, s0, s1)) {
    bed(M, o, t, a, b);
    rails(o, t, a, b);
    if (o.lod) continue;
    ties(o, t, a, b);
    if (o.near) { joints(o, t, a, b); litter(M, o, t, a, b); }
    if (t.bridge) guards(o, t, a, b);
  }
  for (const p of t.spans) if (p.s0 >= s0 && (p.s0 < s1 || s1 >= t.len)) crossing(M, o, t, p, STYLE[t.look.grade].fin.shine);
  for (const e of [0, 1] as const) if ((e ? s1 >= t.len : s0 <= 0) && t.ends[e] === 'stop' && !t.span(e ? t.len : 0, 1)) bedEnd(M, o, t, e);
}

function bedEnd(M: Model, o: Sink, t: Track, e: 0 | 1) {
  const S = STYLE[t.look.grade], k = o.flat, s = e ? t.len : 0, g = e ? 1 : -1, N = o.lod ? 4 : 10;
  t.at(s, A);
  const top = bedY(t, A);
  k.paint('ballast');
  let prev: number[] = [];
  for (const q of [0, 0.5, 1]) {
    const row = Array.from({ length: N + 1 }, (_, i) => {
      const an = (i / N) * Math.PI, u = -Math.cos(an) * lerp(S.shoulder, S.toe, q), w = Math.sin(an) * lerp(0.02, 1.8, q) * g;
      const x = A.x + A.rx * u + A.rz * w, z = A.z + A.rz * u - A.rx * w, d = lerp(0.95, 0.65, q);
      tint(k, S.bed[0] * d, S.bed[1] * d * 0.96, S.bed[2] * d * 0.9);
      return k.v(x, lerp(top, Math.min(top - 0.05, sideY(M, t, s, u, x, z) - 0.07), q), z, 0, 1, 0, x, z);
    });
    if (q) for (let i = 0; i < N; i++) { k.up(prev[i], prev[i + 1], row[i + 1]); k.up(prev[i], row[i + 1], row[i]); }
    prev = row;
  }
}

const yawOf = (rx: number, rz: number) => Math.atan2(-rz, rx);

const CRIB_U = [-1.42, -1.28, -0.8, -0.42, 0.42, 0.8, 1.28, 1.42];
function crib(o: Sink, t: Track, s: number, F: Frame, w: number, pitch: number, lo = -1.42, hi = 1.42) {
  const k = o.fine(F.x, F.z), m = t.mile(s), oil = oilAt(t, m), r = hash2(Math.round(m * 2), t.grain, 31);
  t.at(s, B);
  const y = bedY(t, B) - F.y;
  if (y > 0.004) return;
  k.paint('ballast', 0xffffff, 1, 0.1);
  const us = lo === -1.42 && hi === 1.42 ? CRIB_U : Array.from({ length: 7 }, (_, i) => lerp(lo, hi, i / 6));
  const rows = cribRows(w, pitch, r);
  let prev: number[] = [];
  us.forEach((u, i) => {
    const end = i === 0 || i === us.length - 1, [cr, cg, cb] = bedTone(t, m + pitch / 2, u, 0, oil);
    const row = rows.map(([q, up, ao]) => {
      const x = F.X(u, q), z = F.Z(u, q), c = end ? 0.85 : ao;
      tint(k, cr * c, cg * c, cb * c);
      return k.v(x, F.Y(u, y + (end ? -0.03 : up), q), z, 0, 1, 0, x, z);
    });
    if (i) { quad(k, prev[0], row[0], row[1], prev[1]); quad(k, prev[1], row[1], row[2], prev[2]); }
    prev = row;
  });
}

function ties(o: Sink, t: Track, s0: number, s1: number) {
  const S = STYLE[t.look.grade], m0 = t.mile(s0), m1 = t.mile(s1), lo = Math.min(m0, m1), hi = Math.max(m0, m1);
  const pitches = new Set<number>();
  for (let s = s0; s < s1 + 4; s += 4) pitches.add(TIES[tieAt(t, Math.min(s, s1))].pitch);
  for (const pitch of pitches) for (let i = Math.ceil(lo / pitch); i * pitch < hi; i++) {
    const s = (i * pitch - t.off) * t.sense, kind = tieAt(t, s);
    if (TIES[kind].pitch !== pitch || t.span(s, 0.12) || t.diamonds.some((d) => d.low && Math.abs(d.s - s) < d.d.reach + 1)) continue;
    const r = hash2(i, t.grain, 11), r2 = hash2(i, t.grain, 12), r3 = hash2(i, t.grain, 13);
    const [alt, share] = VARIANT[kind], use = r < (t.look.grade === 'siding' ? 0.7 : share) ? alt : kind, m = tieTone(kind, r2), H = TIES[use].half, w = TIES[use].width / 2;
    frameOn(t, s);
    const lap = t.laps.find((l) => s >= l.s0 && s <= l.s1), dia = t.diamonds.find((d) => !d.low && Math.abs(d.s - s) < d.d.reach + 1.5);
    if (lap) { if (lap.host) longTie(o, t, s, lap.t, use, m, r3, pitch); continue; }
    if (dia) {
      const h = dia.d.reach + 0.9;
      plainTie(o.flat, f, use, m, -h, h, false);
      if (o.near) crib(o, t, s, f, w, pitch, -h, h);
      continue;
    }
    if (t.look.grade === 'dead' && r3 < 0.05) continue;
    const [rl, ul] = roomAt(t, s, -1), [rr, ur] = roomAt(t, s, 1), tight = ul && rl < 2.62 ? -1 : ur && rr < 2.62 ? 1 : 0;
    if (tight) {
      const h = (tight < 0 ? rl : rr) - H - 0.03;
      if (h > 0.9) plainTie(o.flat, f, use, m, tight < 0 ? -h : -H, tight < 0 ? H : h, false);
    } else if (!o.near) plainTie(o.flat, f, use, m, -H, H, false);
    else {
      const sk = (r3 - 0.5) * 2 * S.skew * (kind === 'concrete' ? 0.4 : 1), c = Math.cos(sk), n = Math.sin(sk), y = f.y - hash2(i, t.grain, 14) * (kind === 'concrete' ? 0.003 : 0.006);
      if (!t.span(s + pitch, 0.05) && s + pitch < t.len + 0.3) crib(o, t, s, f, w, pitch);
      f.set(A.x, y, A.z, A.rx * c - A.rz * n, A.rz * c + A.rx * n);
      o.put(tieLook(use, i, t.grain), f.x, f.y, f.z, yawOf(f.rx, f.rz) + (r3 * 10 % 1 < 0.5 ? Math.PI : 0), 1, m);
      plainTie(o.flat, f, use, m);
    }
  }
}

function lapD(T: Turnout, t: Track, s: number) {
  let c: Course = T.host, d = 0;
  for (let i = 0; i < 12; i++) {
    if (c.t === t && (s - c.s) * c.dir > -0.5) return d + (s - c.s) * c.dir;
    d += c.dir > 0 ? c.t.len - c.s : c.s;
    const n = c.t.next[c.dir > 0 ? 1 : 0];
    if (!n) break;
    c = { t: n.t, s: n.end ? n.t.len : 0, dir: n.end ? -1 : 1 };
  }
  return 0;
}
const sample = (a: Float32Array, d: number) => { const q = clamp(d, 0, a.length - 1.001), i = Math.floor(q); return lerp(a[i], a[i + 1], q - i); };
const sepAt = (T: Turnout, d: number) => sample(T.sep, d);

function longTie(o: Sink, t: Track, s: number, T: Turnout, kind: TieKind, m: number, r: number, pitch: number) {
  const d = lapD(T, t, s), sep = sepAt(T, d), g = T.side * walk(T.host, Math.max(0, d)).dir;
  const H = headsOf(T), head = d > H[0] - 0.05 && d < H[1] + 0.05, u0 = head ? -STAND - 0.5 : -TIES.clip.half, u1 = TIES.clip.half + Math.ceil(sep / 0.3) * 0.3;
  const F = new Frame().set(f.x, f.y, f.z, f.rx, f.rz, f.rise);
  tiePaint(o.flat, kind, m);
  F.slab(o.flat, Math.min(g * u0, g * u1), Math.max(g * u0, g * u1), -0.115, 0.115, head ? -0.2 : -0.1, 0, 0.015, 0.4, r * 5, r * 3);
  if (!o.near) return;
  crib(o, t, s, F, 0.115, pitch, g > 0 ? -1.42 : -u1, g > 0 ? u1 : 1.42);
  const k = o.fine(f.x, f.z), at = [-GAUGE, GAUGE, sep - GAUGE, sep + GAUGE].sort((p, q) => p - q);
  const put = (p: number, q: number, w: number, h0: number, h1: number, w0 = 0) => F.slab(k, Math.min(g * p, g * q), Math.max(g * p, g * q), w0 - w, w0 + w, h0, h1, 0.008);
  for (let i = 0; i < 4;) {
    let j = i;
    while (j < 3 && at[j + 1] - at[j] < 0.42) j++;
    iron(k, (d < T.blade + 1 ? 0.6 : 0.85) * (0.85 + ((r * 7 + i * 0.37) % 1) * 0.3));
    put(at[i] - 0.18, at[j] + 0.18, 0.09, -0.005, PLATE);
    iron(k, 0.7);
    put(at[i] - 0.14, at[i] - 0.085, 0.03, PLATE, PLATE + 0.028, 0.02 + r * 0.03);
    put(at[j] + 0.085, at[j] + 0.14, 0.03, PLATE, PLATE + 0.028, -0.05 + r * 0.03);
    i = j + 1;
  }
}

const railSt = (t: Track, s: number, u: number): St => {
  t.at(s, A);
  return { x: A.x + A.rx * u, y: tieY(t, A) + PLATE, z: A.z + A.rz * u, rx: A.rx, rz: A.rz, s: t.mile(s) };
};
const frogHalf = (T: Turnout) => clamp(0.09 / slopeOf(T), 0.6, 1.6);
const slopeOf = (T: Turnout) => Math.max(0.04, (sepAt(T, T.frog + 3) - sepAt(T, T.frog - 1)) / 4);
export const STAND = 2.4;

const TIP = 0.7;

function inner(t: Track, s: number, side: number): { cut: boolean; w: number; off: number; hug: number } | null {
  for (const l of t.laps) {
    if (s < l.s0 - 0.01 || s > l.s1 + 0.01) continue;
    const T = l.t, d = l.host ? lapD(T, t, s) : (s - T.branch.s) * T.branch.dir, way = l.host ? walk(T.host, Math.max(0, d)).dir : T.branch.dir;
    if (side !== (l.host ? T.side : -T.side) * way) continue;
    const fr = l.host ? T.frog : sample(T.onB, T.frog), fh = frogHalf(T) * 0.8;
    const off = l.host ? 0 : -side * 0.1 * (1 - smooth(1.2, T.blade * 1.1, d));
    return { cut: d < TIP || Math.abs(d - fr) < fh, w: lerp(0.35, 1, smooth(0.7, T.blade, d)), off, hug: side * 0.037 };
  }
  return null;
}

function rails(o: Sink, t: Track, s0: number, s1: number) {
  const det: Detail = o.lod ? 'far' : o.near ? 'full' : 'low', fin = STYLE[t.look.grade].fin, extra = ramps(t), tips: number[] = [];
  for (const l of t.laps) {
    for (let d = 0; d <= l.s1 - l.s0 + 2; d += o.lod ? 6 : o.near ? 2 : 4) extra.push(l.s0 + d);
    if (o.lod) continue;
    const back = l.host ? lapD(l.t, t, l.s1) < lapD(l.t, t, l.s0) : l.t.branch.dir < 0, fr = l.host ? l.t.frog : sample(l.t.onB, l.t.frog), fh = frogHalf(l.t) * 0.8;
    const start = back ? l.s1 : l.s0, d0 = l.host ? lapD(l.t, t, start) : 0;
    for (const d of [TIP - 0.02, TIP + 0.02, TIP + 1, fr - fh - 0.02, fr - fh + 0.02, fr + fh - 0.02, fr + fh + 0.02]) tips.push(start + (d - d0) * (back ? -1 : 1));
  }
  if (!o.lod) for (const e of [0, 1]) if (t.ends[e] === 'join') extra.push(e ? t.len - 2 : 2, e ? t.len - 4 : 4);
  const cuts = tips.filter((x) => x > s0 + 0.01 && x < s1 - 0.01), ss = [...stations(t, s0, s1, o.lod ? 20 : o.near ? 4 : 10, extra).filter((x) => x === s0 || x === s1 || !cuts.some((c) => Math.abs(c - x) < 0.3)), ...cuts].sort((p, q) => p - q);
  for (const side of [-1, 1]) {
    let run: St[] = [], capped = s0 <= 0.01 && t.ends[0] === 'stop';
    const emit = (end: boolean) => {
      if (run.length > 1) rail(o.mid, run, det, fin, ((capped ? 1 : 0) | (end ? 2 : 0)) as 0 | 1 | 2 | 3);
      run = []; capped = true;
    };
    for (const s of ss) {
      const c = o.lod || !t.laps.length ? null : inner(t, s, side);
      if (c?.cut) { emit(true); continue; }
      const q = railSt(t, s, side * GAUGE + (c?.off ?? 0));
      if (c) { q.w = c.w; q.sh = c.hug; }
      run.push(q);
    }
    emit(s1 >= t.len - 0.01 && t.ends[1] === 'stop');
  }
}

function guards(o: Sink, t: Track, s0: number, s1: number) {
  if (t.len < 15 || t.look.grade === 'dead') return;
  const ss = stations(t, s0, s1, 8, [3, t.len - 3]);
  for (const g of [-1, 1]) rail(o.mid, ss.map((s) => railSt(t, s, g * lerp(0.06, 0.5, Math.min(1, Math.min(s, t.len - s) / 3)))), 'low', { iron: [1.2, 1.05, 0.95], shine: 0 }, 3);
}

function splice(o: Sink, t: Track, q: St, yaw = yawOf(q.rx, q.rz)) { o.put(t.look.welded ? 'rail.splice' : 'rail.joint', q.x, q.y, q.z, yaw); }

function joints(o: Sink, t: Track, s0: number, s1: number) {
  const pitch = t.look.welded ? 420 : 11.9, lo = Math.min(t.mile(s0), t.mile(s1)), hi = Math.max(t.mile(s0), t.mile(s1));
  for (const side of [-1, 1]) {
    const shift = t.look.welded ? 150 : side > 0 ? pitch / 2 : 0;
    for (let i = Math.ceil((lo - shift) / pitch); i * pitch + shift < hi; i++) {
      const s = (i * pitch + shift - t.off) * t.sense;
      if (t.span(s, 1) || t.laps.some((l) => s > l.s0 - 1 && s < l.s1 + 1) || t.diamonds.some((d) => Math.abs(d.s - s) < 3)) continue;
      splice(o, t, railSt(t, s, side * GAUGE));
    }
  }
  if (t.look.welded) for (const p of t.spans) for (const s of [p.s0 - 12, p.s1 + 12]) if (s >= s0 && s < s1) for (const side of [-1, 1]) splice(o, t, railSt(t, s, side * GAUGE));
}

function litter(M: Model, o: Sink, t: Track, s0: number, s1: number) {
  if (t.bridge) return;
  const S = STYLE[t.look.grade];
  const busy = (s: number) => !!t.span(s, 2) || t.laps.some((l) => s > l.s0 - 3 && s < l.s1 + 2) || t.diamonds.some((d) => Math.abs(d.s - s) < 6);
  const put = (name: string, s: number, u: number, sc: number, m: number, yaw: number) => {
    t.at(s, A);
    const g = u > 0 ? 1 : -1, toe = toeAt(M, t, s, t.at(s, B), g), x = A.x + A.rx * u, z = A.z + A.rz * u, top = bedY(t, A), ground = sideY(M, t, s, u, x, z);
    const v = clamp((Math.abs(u) - S.shoulder) / (toe - S.shoulder), 0, 1.2);
    const y = v <= 0 ? top : v >= 1 ? ground : v > 0.7 ? Math.max(lerp(top, ground, 0.9), ground + 0.02) : lerp(top, ground, v * 1.25);
    o.put(name, x, y - 0.005, z, name === 'rail.stones' ? yawOf(A.rx * g, A.rz * g) + yaw : yaw, sc, m);
  };
  const held = (s: number) => busy(s) || !!(t.carried && carriedAt(t, s)) || (t.shaped && t.y(s) - M.t.at(...t.pt(s)) > 0.3);
  for (const g of [-1, 1]) {
    for (let i = Math.ceil(s0 / 0.8); i * 0.8 < s1; i++) {
      const h = hash2(i, t.seed, 40 + g), s = (i + h) * 0.8, drift = noise(t.mile(s) / 6, g * 9, t.grain + 50);
      if (h > 0.3 + drift * 0.6 || roomAt(t, s, g)[0] > 0 || held(s)) continue;
      const q = hash2(i, t.seed, 44 + g);
      put('rail.stones', s, g * (q < 0.12 ? S.shoulder - 0.15 : toeAt(M, t, s, t.at(s, B), g) - 0.4 + q * 0.3), 0.8 + hash2(i, g + 8) * 0.5, S.bed[0] * (0.85 + (q * 9 % 1) * 0.3), (q - 0.5) * 0.8);
    }
    for (let i = Math.ceil(s0 / 0.7); i * 0.7 < s1; i++) {
      const h = hash2(i, t.seed, 50 + g), s = (i + hash2(i, t.seed, 58 + g)) * 0.7, clump = smooth(0.5, 0.8, noise(t.mile(s) / 7, g * 5, t.grain + 60));
      const q = hash2(i, t.seed, 54 + g);
      if (h > S.fringe * (0.06 + clump * 1.2) || roomAt(t, s, g)[0] > 0 || held(s)) continue;
      const dry = hash2(i, 11, g + 3) < 0.25 + 0.5 * noise(t.mile(s) / 13, g * 2, t.grain + 61);
      put(dry ? 'rail.stalks' : 'rail.weeds', s, g * (toeAt(M, t, s, t.at(s, B), g) - 0.5 + q * 0.8), 0.6 + hash2(i, 9, g + 3) * 0.7 + clump * 0.3 + t.rank * 0.08, 0.85 + ((q * 7) % 1) * 0.3, q * 60);
    }
  }
  if (!S.weeds) return;
  for (let i = Math.ceil(s0 / 0.6); i * 0.6 < s1; i++) {
    const s = i * 0.6, h = hash2(i, t.seed, 22), u = (h - 0.5) * 4.4, au = Math.abs(u);
    if (hash2(i, t.seed, 21) > S.weeds * smooth(0.25, 0.75, noise(t.mile(s) / 9, 2.2, t.grain + 4)) || Math.abs(au - GAUGE) < 0.16 || busy(s)) continue;
    if (roomAt(t, s, u)[1] && au > roomAt(t, s, u)[0] - 1.4) continue;
    const q = hash2(i, 6, t.seed), lush = t.look.grade === 'dead' || au > 1.5;
    put(q < (lush ? 0.3 : 0.5) ? 'rail.stalks' : 'rail.weeds', s + q * 0.5, u, (lush ? 0.85 : 0.6) + hash2(i, 5, t.seed) * 0.6, 0.85 + ((q * 7) % 1) * 0.3, h * 50);
  }
}

function headsOf(T: Turnout): [number, number] {
  if (T.heads) return T.heads;
  const { t, s, dir } = walk(T.host, 0.5), p = TIES[tieAt(t, s)].pitch, q = t.mile(s) / p;
  const a = 0.5 + Math.abs((dir * t.sense > 0 ? Math.ceil(q) : Math.floor(q)) - q) * p;
  return (T.heads = [a, a + p]);
}
export const midway = (T: Turnout) => { const h = headsOf(T); return (h[0] + h[1]) / 2; };

function headBlocks(M: Model, o: Sink, T: Turnout) {
  const mid = midway(T), { t, s, dir } = walk(T.host, mid), g = -T.side;
  const [room] = roomAt(t, s, g * dir);
  if (t.bridge || (room && room < 6) || t.span(s, 2)) return;
  along(T.host, mid, B);
  const F = new Frame().set(B.x, tieY(t, B), B.z, B.rx, B.rz), out = STAND + 0.5;
  iron(o.mid, 0.75);
  F.slab(o.mid, Math.min(g * (STAND - 0.38), g * (STAND + 0.36)), Math.max(g * (STAND - 0.38), g * (STAND + 0.36)), -0.4, 0.4, -0.005, 0.022, 0.006);
  if (o.near) { const q = o.fine(F.x, F.z); iron(q, 0.6); for (const a of [-0.32, 0.3]) for (const w of [-0.25, 0.25]) F.slab(q, g * (STAND + a) - 0.022, g * (STAND + a) + 0.022, w - 0.022, w + 0.022, 0.02, 0.045, 0.006); }
  const k = o.flat, S = STYLE[t.look.grade], top = bedY(t, B) - 0.05;
  k.paint('ballast', 0xffffff, 1, 0.1);
  const C = (u: number, w: number, y: number, c: number) => { const x = F.X(g * u, w), z = F.Z(g * u, w); tint(k, S.bed[0] * c, S.bed[1] * c, S.bed[2] * c * 0.97); return k.v(x, y, z, 0, 1, 0, x, z); };
  const N = 10, ring = (e: number, down: number, c: number) => Array.from({ length: N + 1 }, (_, i) => {
    const a = (i / N - 0.5) * Math.PI, ca = Math.cos(a), sa = Math.sin(a), rag = (hash2(i, t.seed, 3) - 0.5) * 0.3 * down;
    const U = 1.3 + Math.min(1, ca * 1.5) * (out - 1.0 + e * 0.7 + rag), W = sa * (0.85 + e * 1.8 + rag), x = F.X(g * U, W), z = F.Z(g * U, W);
    return C(U, W, lerp(top, Math.min(top - 0.05, sideY(M, t, s, g * U * dir, x, z) - 0.06), down), c);
  });
  const a = ring(0, 0, 0.85), b = ring(0.4, 0.55, 0.78), c = ring(0.9, 1, 0.65);
  const ctr = C(2.2, 0, top, 0.7);
  for (let i = 0; i < N; i++) { k.up(ctr, a[i], a[i + 1]); quad(k, a[i], a[i + 1], b[i + 1], b[i]); quad(k, b[i], b[i + 1], c[i + 1], c[i]); }
}

export function drawTurnout(M: Model, o: Sink, T: Turnout) {
  if (o.lod) return;
  headBlocks(M, o, T);
  const host = T.host.t, fin = STYLE[host.look.grade].fin, g = T.side, k = o.mid, det: Detail = o.near ? 'full' : 'low';
  const st = (d: number, u: number, w = 1, lift = 0): St => {
    along(T.host, d, B);
    return { x: B.x + B.rx * g * u, y: tieY(walk(T.host, d).t, B) + PLATE + lift, z: B.z + B.rz * g * u, rx: B.rx, rz: B.rz, s: d, w };
  };
  const range = (a: number, b: number, n: number) => Array.from({ length: n + 1 }, (_, i) => lerp(a, b, i / n));
  const other = (d: number) => sepAt(T, d) - GAUGE, slope = slopeOf(T), fh = frogHalf(T), wing = Math.min(fh * 2.2, T.clear - T.frog);
  const flared = (d: number, a: number, b: number) => 0.07 * (1 - smooth(0, 0.6, Math.min(d - a, b - d)));
  for (const e of [1, -1]) {
    const a = T.frog - fh, b = T.frog + wing;
    rail(k, range(a, b, 10).map((d) => {
      const edge = e > 0 ? Math.max(GAUGE, other(d)) : Math.min(GAUGE, other(d));
      return st(d, edge + e * (0.1 * smooth(a, T.frog, d) + flared(d, a - 1, b)), 1, -0.003);
    }), det, { iron: fin.iron, shine: fin.shine * 0.6 }, 3);
  }
  rail(k, range(T.frog + 0.02, T.frog + fh, 6).map((d) => st(d, (GAUGE + other(d)) / 2, clamp(((d - T.frog) * slope) / 0.075 + 0.3, 0.3, 2.2), 0.002)), det, fin, 1);
  for (const e of [-1, 1]) {
    const a = T.frog - 2.2, b = Math.min(T.frog + 1.6, T.clear);
    rail(k, range(a, b, 10).map((d) => st(d, (e < 0 ? -GAUGE : sepAt(T, d) + GAUGE) - e * (0.122 + flared(d, a, b)))), det, { iron: fin.iron, shine: 0 }, 3);
  }
  const bar = (d: number, u0: number, u1: number, y: number, h: number, w: number) => { const q = st(d, 0); f.set(q.x, q.y + y, q.z, q.rx, q.rz); f.box(k, (g * (u0 + u1)) / 2, 0, 0, Math.abs(u1 - u0) / 2, h, w); };
  iron(k, 0.6);
  for (const d of [1, 2]) bar(midway(T) + d, -GAUGE + 0.1, GAUGE - 0.02, 0.045, 0.03, 0.012);
  bar(midway(T), -GAUGE + 0.1, GAUGE, 0.02, 0.02, 0.02);
  if (o.near) for (const e of [0, 1]) for (const d of [T.blade + 0.7, T.frog - fh - 1, Math.min(T.frog + wing + 1, T.clear)]) {
    const q = st(d, e ? other(d) : GAUGE), q2 = st(d + 1, e ? other(d + 1) : GAUGE);
    splice(o, host, q, Math.atan2(q.x - q2.x, q.z - q2.z));
  }
}

export function drawDiamond(M: Model, o: Sink, D: Diamond) {
  diamondBed(M, o, D);
  if (o.lod) return;
  const fin = STYLE[D.a.look.grade].fin, det: Detail = o.near ? 'full' : 'low', R = D.reach + 2.5;
  for (const [t, s] of [[D.a, D.sa], [D.b, D.sb]] as const) for (const g of [-1, 1]) {
    rail(o.mid, [-R, -R + 0.8, 0, R - 0.8, R].map((d) => railSt(t, s + d, g * (GAUGE - (Math.abs(d) === R ? 0.2 : 0.125)))), det, { iron: fin.iron, shine: 0 }, 3);
    if (o.near) for (const e of [-1, 1]) splice(o, D.a, railSt(t, s + e * (R + 0.6), g * GAUGE));
  }
  D.a.at(D.sa, A); D.b.at(D.sb, B);
  f.set(A.x, tieY(D.a, A) + PLATE + SECTION * 0.42, A.z, A.rx, A.rz);
  iron(o.mid, 0.7);
  for (const u of [-1, 1]) for (const v of [-1, 1]) {
    const det2 = A.rx * B.rz - A.rz * B.rx, u1 = u * GAUGE, u2 = v * GAUGE;
    if (Math.abs(det2) < 0.1) continue;
    const x = (u1 * B.rz - u2 * A.rz) / det2, z = (A.rx * u2 - B.rx * u1) / det2;
    f.box(o.mid, x * A.rx + z * A.rz, 0, x * A.rz - z * A.rx, 0.24, SECTION * 0.42, 0.24, 0.02);
  }
}

function diamondBed(M: Model, o: Sink, D: Diamond) {
  D.a.at(D.sa, A);
  const k = o.flat, S = STYLE[D.a.look.grade], top = bedY(D.a, A) - 0.015, N = 16, R = D.reach + 2.4;
  k.paint('ballast', 0xffffff, 1, 0.15);
  const C = k.v(A.x, top, A.z, 0, 1, 0, A.x, A.z);
  let prev: number[] = [];
  [[R * 0.8, 0], [R, 0.05], [R + 1.6, 1]].forEach(([r, q]) => {
    tint(k, S.bed[0] * (1 - q * 0.3), S.bed[1] * (1 - q * 0.33), S.bed[2] * (1 - q * 0.38));
    const row = Array.from({ length: N }, (_, i) => {
      const an = (i / N) * 6.2832, w = r * (0.92 + 0.12 * Math.cos(an * 4)), x = A.x + Math.cos(an) * w, z = A.z + Math.sin(an) * w;
      return k.v(x, lerp(top, Math.min(top - 0.05, M.t.at(x, z) - 0.06), q), z, 0, 1, 0, x, z);
    });
    for (let i = 0; i < N; i++) { const j = (i + 1) % N; if (!prev.length) k.up(C, row[i], row[j]); else { k.up(prev[i], prev[j], row[j]); k.up(prev[i], row[j], row[i]); } }
    prev = row;
  });
}
