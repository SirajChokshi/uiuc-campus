import type { XZ } from '../../../core/data.ts';
import { clamp } from '../geom.ts';
import { clearAt, type Side } from '../looks/site.ts';
import { ART, type Made, type Piece, type Room } from './tpl-f-kit.ts';
import type { Fill, Shape } from './tpl-f-shapes.ts';

const has = (R: Room, re: RegExp) => Array.isArray(R.r.src.furnishings) && R.r.src.furnishings.some((q) => re.test(q?.item ?? ''));
const words = (R: Room) => `${R.r.src.name ?? ''} ${R.r.src.use ?? ''} ${R.f.L.name ?? ''} ${R.f.b.name ?? ''}`.toLowerCase();
const DIRS: XZ[] = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const CLOTHS = [0x6a2430, 0x2a3e66, 0x2e5238, 0x4e3260];

export function emblemOf(R: Room): number {
  const w = words(R);
  if (/unitarian|universalist|channing/.test(w)) return 1;
  if (/christ scien|christian scien/.test(w)) return 2;
  if (/nondenominational|non-denominational|funeral|mausoleum|sorority|fraternity|multi.?faith|interfaith|meditation|reflection|hospital|medical|health/.test(w) || R.f.use === 'medical') return 3;
  return R.f.use === 'worship' || R.f.L.kind === 'worship' || /church|chapel|convent|catholic|lutheran|methodist|baptist|episcopal|saint|christ/.test(w) ? 0 : 3;
}
const liturgical = (R: Room) => /mary|lady|devotion|catholic|convent|episcopal|lutheran|orthodox|saint john|newman/.test(words(R));
const fit = (R: Room, s: Shape, fill: Fill = {}, size?: [number, number, number]) => R.shape(s, fill, size);

function backWall(R: Room, u: number): { s: Side; t: number; v: number } | null {
  const p = R.P(u, 0);
  let best: { s: Side; t: number; v: number } | null = null;
  for (const s of R.sides) {
    if (s.n[0] * R.n[0] + s.n[1] * R.n[1] < 0.97) continue;
    const t = R.along(s, p);
    if (t < 0 || t > s.len) continue;
    const v = R.UV(s.at(t))[1];
    if (v > -3 && v < 1.2 && (!best || Math.abs(v) < Math.abs(best.v))) best = { s, t, v };
  }
  return best;
}
function doorless(R: Room, u: number, half: number) {
  const b = backWall(R, u);
  if (!b) return false;
  for (let k = -half; k <= half + 0.01; k += half / Math.ceil(half / 0.4)) { const q = backWall(R, u + k); if (!q || Math.abs(q.v - b.v) > 0.3) return false; }
  return !R.r.doors.some((d) => {
    if (d.kind === 'window') return false;
    const [du, dv] = R.UV(d.at);
    return Math.abs(dv - b.v) < 0.8 && Math.abs(du - u) < half + d.w / 2 + 0.2;
  });
}

interface Focus { n: XZ; u: number; v: number; w: number; score: number }
function findFocus(R: Room, want: number, least: number, deep: number): Focus | null {
  let best: Focus | null = null;
  const first = R.bestFront();
  for (const n of DIRS) {
    R.face(n);
    if (R.D < deep + 1.2) continue;
    const far = Math.hypot(R.o[0] - R.entry[0], R.o[1] - R.entry[1]) / Math.max(R.W, R.D);
    const base = far * (R.r.area < 90 ? 6 : 3) + ((R.D - R.W) / Math.max(R.W, R.D)) * 4 + (n[0] === first[0] && n[1] === first[1] ? 1 : 0);
    for (let w = Math.min(want, R.W - 0.6); w >= least - 1e-6; w -= Math.max(0.3, want * 0.15)) {
      let found = false;
      for (let k = 0; k <= R.W / 2; k += 0.5) for (const u of k ? [k, -k] : [0]) {
        if (Math.abs(u) + w / 2 > R.W / 2 - 0.2) continue;
        const b = backWall(R, u), v = b ? b.v : 0;
        if (!doorless(R, u, w / 2) || !R.free(R.box(u - w / 2, v + 0.05, u + w / 2, v + deep), 0, 0)) continue;
        const glazed = b!.s.w.cuts.some((c) => c.t0 < b!.t + w / 2 && c.t1 > b!.t - w / 2);
        const score = base + (w / want) * 3 - (Math.abs(u) / R.W) * 6 - (glazed ? 0.8 : 0);
        if (!best || score > best.score) best = { n, u, v, w, score };
        found = true;
      }
      if (found) break;
    }
  }
  R.face(best?.n ?? first);
  return best;
}

function dais(R: Room, u: number, v: number, half: number, depth: number) {
  if (R.W < 7 || R.D < 9 || depth < 1.8) return 0;
  for (const k of [1, 0.8, 0.6]) {
    const w = half * k;
    if (w < 1.6 || !R.free(R.box(u - w, v + 0.1, u + w, v + depth), 0, 0)) continue;
    R.deco.push({ t: 'dais', u0: u - w, v0: v + 0.02, u1: u + w, v1: v + depth, h: 0.18 });
    return w;
  }
  return 0;
}
function raise(R: Room) {
  const d = R.deco.find((q) => q.t === 'dais');
  if (!d || d.t !== 'dais') return;
  for (const it of R.items) {
    if (it.y > 0 || it.h < 0.1 || it.src === 'tpl-f:reredos') continue;
    const [u, v] = R.UV([it.x, it.z]), m = Math.min(it.w, it.d) / 2;
    if (u - m > d.u0 - 0.1 && u + m < d.u1 + 0.1 && v + m < d.v1 + 0.05) it.y = d.h;
  }
}

function pews(R: Room, c: number, v0: number, v1: number, most = 56): { n: number; aisle: boolean; end: number } {
  const full = R.get('pew');
  if (!full) return { n: 0, aisle: false, end: v0 };
  const small = R.r.area < 90, aisle = small ? 1.0 : clamp(R.W * 0.11, 1.2, 1.8), edge = small ? 0.3 : R.W > 10 ? 0.9 : 0.5, pitch = small ? 1.1 : 1.18;
  const room2 = (s: number) => R.W / 2 - edge - s * c - aisle / 2, half = Math.min(room2(1), room2(-1));
  let m: Made = full, cols: number[] = [], centre = true;
  if (half >= 1.6) {
    if (half < full.w) m = { ...full, w: Math.floor(half * 10) / 10 };
    for (const s of [-1, 1]) for (let i = 0, at = 0; ; i++) {
      if (i && i % 2 === 0) at += 1.1;
      if (at + m.w > room2(s) + 0.01) break;
      cols.push(c + s * (aisle / 2 + at + m.w / 2));
      at += m.w + 0.04;
    }
  } else {
    centre = false;
    const room = R.W - 1.3;
    if (room < 1.5) return { n: 0, aisle: false, end: v0 };
    const per = Math.max(1, Math.floor(room / (full.w + 0.04)));
    if (room < full.w) m = { ...full, w: Math.floor(room * 10) / 10 };
    const span = per * (m.w + 0.04), mid = clamp(c, -R.W / 2 + 0.2 + span / 2, Math.max(-R.W / 2 + 0.2 + span / 2, R.W / 2 - 1.0 - span / 2));
    cols = Array.from({ length: per }, (_, i) => mid - span / 2 + (i + 0.5) * (m.w + 0.04));
  }
  let n = 0, end = v0, row = 0;
  for (let v = v0 + m.d / 2; v + m.d / 2 <= v1 && n < most; v += pitch, row++) {
    if (row % 13 === 12) continue;
    for (const u of cols) {
      if (n >= most) break;
      const it = R.at(m, u, v, 0, -1, { gap: 0.01, edge: 0.1 });
      if (!it) continue;
      n++; end = v + m.d / 2;
      if (R.npcs.length < 3 && R.rand() < 0.07) R.sit(it);
    }
  }
  return { n, aisle: centre, end };
}

function chairs(R: Room, c: number, v0: number, v1: number, most: number, seat: Piece = 'woodChair') {
  let n = 0;
  for (let v = v0 + 0.3; v + 0.3 <= v1 && n < most; v += 1.1) for (let i = 0; i < 6; i++) for (const s of [-1, 1]) {
    const u = c + s * (0.85 + i * 0.65);
    if (n < most && Math.abs(u) < R.W / 2 - 0.4 && R.at(seat, u, v, 0, -1, { gap: -0.1 })) n++;
  }
  return n;
}

function dressNave(R: Room, e: number, most: number) {
  const h = clamp(R.r.h - R.low - 0.8, 1.0, 2.8), w = clamp(h * 0.38, 0.55, 1.0), y = Math.max(R.low, 1.2);
  const flanks = (s: Side) => Math.abs(s.n[0] * R.n[0] + s.n[1] * R.n[1]) < 0.2;
  if (e === 0 && R.r.area > 40) R.picNear({ k: 'hymns' }, 0.6, 0.8, R.P(R.W / 2, 1.5), Math.max(R.low, 1.4), 0x3a2618);
  R.spots(R.r.area < 90 ? 2.6 : 3.6, most, (i) => {
    if (i % 3 === 2) {
      const bh = Math.min(h, 1.9), bw = bh * 0.4;
      return { w: bw + 0.1, h: bh, y, put: (s, t) => { R.mark(s, t, bw / 2, y, y + bh); R.deco.push({ t: 'banner', p: s.at(t), n: s.n, y, h: bh, i: e === 0 ? (i + (R.seed % 4)) % 4 : 4 }); } };
    }
    return { w: w + 0.2, h: h + 0.1, y: y - 0.08, put: (s, t) => { R.mark(s, t, w / 2 + 0.1, y - 0.08, y + h); R.deco.push({ t: 'lancet', p: s.at(t), n: s.n, y, w, h, i: (e === 0 ? 0 : 2) + (i % 2) }); } };
  }, R.r.area > 90 ? flanks : undefined);
}

function piano(R: Room, u: number, v: number, off: number) {
  const grand = has(R, /grand_piano/) || (R.r.area > 250 && R.W > 12);
  if (grand) for (const s of [-1, 1]) { const g = R.near('grand', u + s * (off + 1.6), v + 1.2, -s, 0.4, 1, 0.15); if (g) return g; }
  for (const s of [-1, 1]) { const p = Math.abs(u + s * (off + 1.1)) < R.W / 2 - 0.8 && R.near('upright', u + s * (off + 1.1), v + 0.8, -s * 0.3, 1, 1, 0.1); if (p) return p; }
  return R.wall('upright', { goal: R.P(u, v), front: 0.3, gap: 0.05 });
}

export function sanctuary(R: Room) {
  const A = R.r.area, small = A < 90, e = emblemOf(R), cloth = CLOTHS[R.seed % 4];
  const altar = R.get('altar', A < 35 ? 0.7 : small ? 0.85 : 1);
  if (!altar) return;
  const gap = small ? 0.35 : 0.8, deep = 0.3 + gap + altar.d + 0.2;
  const F = findFocus(R, small ? clamp(A / 18, 2, 3.2) : clamp(A / 60, 3.4, 5.5), Math.min(1.5, altar.w), deep);
  const H = Math.min(R.r.h - 0.2, small ? 4.2 : 6.5);
  let u = F?.u ?? 0, v = F?.v ?? 0, a: Made | null;
  const fore = small ? deep + 0.3 : clamp(R.D * 0.2, 3, 4.4), half = F ? dais(R, u, v, Math.min(R.W / 2 - 1.2, 5), fore) : 0;
  const screen = fit(R, 'reredos', { i: e, c: e === 3 ? 0x4a5a66 : cloth }, [F?.w ?? 1.8, H, 0.25]);
  if (F) {
    R.fix(screen, R.P(u, v + 0.16), R.n);
    const b = backWall(R, u)!;
    R.mark(b.s, b.t, F.w / 2, 0, H);
    R.front = b.s;
    a = R.at(altar, u, v + 0.3 + altar.d / 2 + (half ? Math.max(gap, (fore - altar.d) * 0.4 - 0.3) : gap), 0, 1, { gap: 0 });
  } else {
    const s = R.wall(screen, { goal: R.P(0, 0), front: 0, gap: 0.05 });
    a = (s && R.by(s, altar, 0, 0.2 + altar.d / 2, 0)) ?? R.near(altar, 0, 1.2, 0, 1, 2.5) ?? R.wall(altar, { goal: R.P(0, 0) });
    if (a) { [u, v] = R.UV([a.x, a.z]); v -= altar.d / 2 + 0.3; }
    if (!s && e === 0) {
      const h = clamp(R.r.h - 2, 0.8, 2);
      R.spots(1.5, 1, () => ({ w: h * 0.6, h, y: Math.min(1.7, R.r.h - h - 0.2), put: (sd, t) => { const y = Math.min(1.7, R.r.h - h - 0.2); R.mark(sd, t, h * 0.3, y, y + h); R.deco.push({ t: 'cross', p: sd.at(t), n: sd.n, y, h }); } }));
    }
  }
  const av = a ? R.UV([a.x, a.z])[1] : v + 1, off = altar.w / 2;
  const beside = (it: Made | Piece | null, s: number, d: number, dv = 0) => R.near(it, u + s * (off + d), av + dv, 0, 1, 0.5, 0.05);
  for (const s of [-1, 1]) beside(fit(R, 'candles'), s, 0.3, -0.1);
  if (!small || A > 45 || has(R, /lectern/)) {
    const p = fit(R, 'pulpit', { i: e, c: cloth });
    beside(p, 1, 1.0, Math.min(0.8, Math.max(0, v + fore - av - 0.6))) ?? beside(p, -1, 1.0, 0.3) ?? R.wall('lectern', { goal: R.P(u, v) });
  }
  beside(fit(R, 'flowers'), -1, 0.85, 0.1) ?? R.wall(fit(R, 'flowers'), { goal: R.P(u - 2, v), front: 0.2 });
  if (!small) beside(fit(R, 'flowers'), 1, 0.9, -0.7);
  if (has(R, /drum_kit/)) R.near(fit(R, 'kit'), u - off - 2.4, av, 0.3, 1, 1.5);
  const edge = Math.max(half, (F?.w ?? 2) / 2, off + 1.4);
  if (A > 150 && e === 0 && R.r.h > 3.6 && (has(R, /organ/) || (R.seed % 3 === 0 && !has(R, /drum/)))) {
    const ph = Math.min(R.r.h - 0.4, 4.5);
    for (const s of [1, -1]) if (doorless(R, u + s * (edge + 1.5), 1.2) && R.at(fit(R, 'pipes', {}, [2.4, ph, 0.5]), u + s * (edge + 1.5), v + 0.3, 0, 1, { edge: 0 })) break;
  }
  if (!small || has(R, /piano|organ/) || A > 50) piano(R, u, v, edge);
  raise(R);
  const front = Math.max(av + altar.d / 2, half ? v + fore : 0);
  if (e === 0 && (has(R, /baptismal/) || (!small && liturgical(R)))) R.near(fit(R, 'font'), u - edge - 0.6, front + 0.2, 0, 1, 1) ?? R.near(fit(R, 'font'), u + edge + 0.6, front + 0.2, 0, 1, 1);
  if (e === 0 && liturgical(R)) R.wall(fit(R, 'votives'), { goal: R.P(u + off + 2.5, v), front: 0.5 });
  if (has(R, /kitchenette/)) R.wall('kitchenette', { goal: R.P(0, R.D) });

  const v0 = front + (small ? 0.8 : clamp(R.D * 0.08, 1.0, 1.8)), v1 = R.D - (small ? 0.5 : R.D > 14 ? 1.6 : 1.0);
  R.keepWays();
  const P = pews(R, u, v0, v1);
  if (P.n < 2 && chairs(R, u, v0, R.D - 0.3, 16) < 2) for (let i = 0; i < 3; i++) R.wall('woodChair', { goal: R.P(0, R.D / 2), front: 0.4 });
  if (P.aisle && P.n >= 2) { const hw = small ? 0.4 : 0.55; R.deco.push({ t: 'runner', u0: u - hw, v0: front + 0.05, u1: u + hw, v1: P.end, c: 0x7c2f32, edge: 0xb08d4a }); }
  if (R.D > 14 && P.n >= 10) R.spread(R.wall('smallTable', { goal: R.P(R.W / 4, R.D) }), 'altar');
  dressNave(R, e, small ? 3 : 12);
}

export function children(R: Room) {
  const e = emblemOf(R), altar = R.get('altar', 0.6);
  const F = findFocus(R, 1.8, 1.2, 1.4), u = F?.u ?? 0, v = F?.v ?? 0;
  if (F) R.fix(fit(R, 'reredos', { i: e, c: 0x2e5238 }, [F.w, Math.min(R.r.h - 0.2, 3), 0.25]), R.P(u, v + 0.16), R.n);
  R.at(altar, u, v + 0.8, 0, 1) ?? R.near(altar, u, v + 0.9, 0, 1);
  R.near(fit(R, 'flowers'), u + 1.3, v + 0.6, 0, 1, 0.5);
  const c = Math.min(R.D / 2 + 0.3, v + 3.4);
  R.at(R.get('rug', 1.4), u, c, 0, 1);
  R.near('armchair', u, v + 2, 0, 1, 1) ?? R.near('woodChair', u + 1.3, v + 1.6, -0.3, 1, 1);
  for (let i = 0; i < 7; i++) { const g = (i / 6 - 0.5) * 2.6; R.at('plyChair', u + Math.sin(g) * 2, c - 0.6 + Math.cos(g) * 2, -Math.sin(g), -Math.cos(g)); }
  R.wall('toys'); R.wall('homeBooks'); R.wall('upright', { goal: R.P(R.W / 2, 1) });
  dressNave(R, e, 4);
}

export function quiet(R: Room) {
  const t = R.at('smallTable', 0, 0.6, 0, 1) ?? R.wall('smallTable', { goal: R.P(0, 0) });
  R.spread(t, 'altar');
  R.hang(R.art(ART.calm, R.W > 5 ? 1.4 : 1), R.P(0, 0), 1.25);
  for (const sg of [-1, 1]) R.near('plant', sg * 1.3, 0.6, 0, 1, 0.5);
  R.at('rug', 0, Math.min(2.6, R.D / 2), 1, 0);
  if (R.r.area >= 30 && !has(R, /prayer_rug/)) chairs(R, 0, 3.4, Math.min(R.D - 1.2, 10), 28);
  R.wall('armchair', { goal: R.P(R.W / 2, R.D / 2) }); R.wall('armchair', { goal: R.P(-R.W / 2, R.D / 2) });
  R.wall('floorLamp'); R.wall('homeBooks');
  R.line(() => R.fresh(ART.calm), 4, 3);
}

export function mosque(R: Room) {
  const h = Math.min(R.r.h - 0.4, 3.2), s = R.front;
  if (s) for (const d of [0, 0.5, -0.5, 1, -1, 2, -2, 3, -3]) {
    const t = R.along(s, R.P(0, 0)) + d;
    if (!R.bare(s, t, 0.9, 0, h, 0.1)) continue;
    const p = s.at(t), u = R.UV(p)[0];
    R.mark(s, t, 0.9, 0, h); R.deco.push({ t: 'niche', p, n: s.n, w: 1.6, h }); R.hold(R.box(u - 1, 0, u + 1, 1.2));
    break;
  }
  if (R.r.area > 150 && !/women/.test(R.r.src.name?.toLowerCase() ?? '')) R.near('lectern', 2, 1, 0, 1, 1);
  R.deco.push({ t: 'rows', u0: -R.W / 2 + 0.8, v0: 1.3, u1: R.W / 2 - 0.8, v1: R.D - 1.5 });
  for (let i = 0; i < 3; i++) R.wall('homeBooks', { goal: R.P(-R.W / 2 + i * 2, R.D) });
  for (let i = 0; i < 4; i++) R.wall('woodChair', { goal: R.P(R.W / 2, R.D * 0.7), front: 0.5 });
  R.wall('cubbies', { goal: R.entry }); R.wall('cubbies', { goal: R.entry });
}

export function synagogue(R: Room) {
  const F = findFocus(R, 1.6, 1.2, 1.2), u = F?.u ?? 0, v = F?.v ?? 0, ark = fit(R, 'ark', {}, [1.4, Math.min(2.6, R.r.h - 0.2), 0.6]);
  const a = (F && R.at(ark, u, v + 0.4, 0, 1, { edge: 0 })) || R.wall(ark, { goal: R.P(0, 0) });
  if (a) R.by(a, fit(R, 'menorah'), 1.3, 0.1, 0) ?? R.by(a, fit(R, 'menorah'), -1.3, 0.1, 0);
  const t = R.near('smallTable', u, v + 1.9, 0, 1, 1);
  R.spread(t, 'altar');
  R.near('lectern', u + 1.5, v + 1.9, -0.2, 1, 1);
  for (let i = 0; i < 3; i++) R.wall('homeBooks', { goal: R.P(i % 2 ? R.W / 2 : -R.W / 2, R.D * 0.6) });
  chairs(R, u, (t ? R.UV([t.x, t.z])[1] : v + 1) + 1.0, R.D - 0.6, 40);
  dressNave(R, 3, 4);
}

export function seating(R: Room) {
  pews(R, 0, 0.8, R.D - 0.8, 40);
  dressNave(R, emblemOf(R), 6);
}

export function columbarium(R: Room) {
  const crypt = /crypt/.test(words(R)), h = Math.min(2.4, R.r.h - 0.8), pic = { k: 'niches', i: crypt ? 1 : 0 } as const;
  R.wall(fit(R, 'flowers'), { goal: R.P(0, 0), front: 0.3 });
  R.wall(fit(R, 'votives'), { goal: R.P(1, 0), front: 0.4 });
  for (let i = 0; i < clamp(Math.round(R.r.area / 60), 1, 5); i++) R.wall('slatBench', { goal: i ? undefined : R.P(R.W / 2, R.D / 2), front: 0.5, gap: 0.5 });
  if (R.r.area > 100) for (let i = 0; i < 4; i++) { R.anywhere('slatBench', R.n, 2.5); R.wall(fit(R, 'flowers'), { front: 0.3 }); }
  for (const s of R.sides) {
    const cuts = [...s.w.cuts].sort((a, b) => a.t0 - b.t0);
    let t = 0.2;
    for (const c of [...cuts, { t0: s.len + 0.05, t1: s.len }]) {
      const run = c.t0 - 0.25 - t, n = Math.floor(run / 2.4) || (run > 1.1 ? 1 : 0);
      for (let i = 0; i < n; i++) {
        const w = run / n, at = t + (i + 0.5) * w;
        if (clearAt(s.w, at, w / 2, 0.4, 0.4 + h)) R.hangPic(s, at, pic, w - 0.02, h, 0.4, 0x8a8070);
      }
      t = Math.max(t, c.t1 + 0.25);
    }
  }
}
