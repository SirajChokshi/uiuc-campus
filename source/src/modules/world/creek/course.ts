import { clamp, lerp, smooth } from '../util.ts';
import { COURSE } from './course-data.ts';
import { SEAMS, surveyed } from './seams.ts';
import type { BankAt, BankSpec, EdgeKind, Finish, Mode, Profile, Segment, Side, StepSpec, Tier, XZ } from './types.ts';

export interface ReachData { id: string; ways: string[]; edge: EdgeKind; kind: 'creek' | 'canal'; speed: number; parts: { key: string; i0: number; i1: number }[]; rows: number[][] }

const GROUND = [-2, 0, 2, 4, 6, 8];
export const SIDES: Side[] = ['left', 'right'];
export const POINTS = 9, FOOT = 1, SHORE = 2, RIM = 8;

export interface Station {
  i: number; s: number; x: number; z: number;
  nx: number; nz: number;
  level: number;
  half: [number, number]; raw: [number, number]; extent: [number, number]; room: [number, number];
  pond: boolean;
  g: number[];
}
export interface Reach { id: string; ways: string[]; edge: EdgeKind; kind: 'creek' | 'canal'; speed: number; st: Station[]; parts: Stretch[] }
export interface Stretch { key: string; reach: Reach; i0: number; i1: number; index: number; prev?: Stretch; next?: Stretch }

export interface Half {
  side: Side; edge: EdgeKind;
  o: number[]; y: number[];
  fin: Finish[];
  riser: boolean[];
  bare: boolean;
}
export interface Fall { s: number; run: number; drop: number; kind: 'weir' | 'step' | 'riffle'; upper: number; lower: number; crest?: Finish | null }
export interface Section { st: Station; s: number; level: number; halves: [Half, Half]; seam: number;   fall?: Fall }

let reaches: Reach[] | undefined;
export function course(): Reach[] {
  if (reaches) return reaches;
  reaches = COURSE.map((r) => {
    const st = r.rows.map((q, i): Station => ({ i, s: q[0], x: q[1], z: q[2], nx: q[3], nz: q[4], level: q[5], half: [q[6], q[7]], raw: [q[8], q[9]], extent: [q[10], q[11]], room: [q[12], q[13]], pond: !!q[14], g: q.slice(15) }));
    const reach: Reach = { id: r.id, ways: r.ways, edge: r.edge, kind: r.kind, speed: r.speed, st, parts: [] };
    reach.parts = r.parts.map((p) => ({ ...p, reach, index: 0 }));
    reach.parts.forEach((p, i) => { const n = reach.parts[i + 1]; if (n && n.i0 === p.i1) { p.next = n; n.prev = p; } });
    return reach;
  });
  const seen = new Map<string, number>();
  for (const r of reaches) for (const p of r.parts) { p.index = seen.get(p.key) ?? 0; seen.set(p.key, p.index + 1); }
  return reaches;
}
export const stretchesOf = (key: string) => course().flatMap((r) => r.parts.filter((p) => p.key === key));

export const sign = (side: number) => (side ? 1 : -1);
export const across = (st: Station, o: number): XZ => [st.x + st.nx * o, st.z + st.nz * o];
export function groundAt(st: Station, side: number, o: number) {
  const d = clamp(o - st.half[side], GROUND[0], GROUND[GROUND.length - 1]), k = Math.min(GROUND.length - 2, Math.floor((d - GROUND[0]) / 2)), b = side * GROUND.length + k;
  return lerp(st.g[b], st.g[b + 1], (d - GROUND[k]) / 2);
}
export const soft = (e: EdgeKind) => e === 'natural' || e === 'mown';

export const LOOK: Record<EdgeKind, { face: Finish; top: Finish; bed: Finish }> = {
  natural: { face: { layer: 'turf', ground: 'grass' }, top: { layer: 'turf', ground: 'grass' }, bed: { layer: 'earth', k: 0.8 } },
  mown: { face: { layer: 'turf', ground: 'grass' }, top: { layer: 'turf', ground: 'grass' }, bed: { layer: 'earth', k: 0.8 } },
  stone: { face: { layer: 'stone', tint: 0xf2e6cc, k: 1.15, wear: 0.35 }, top: { layer: 'tinted', tint: 0xc8bca4, k: 1, wear: 0.3 }, bed: { layer: 'ballast', k: 0.7 } },
  concrete: { face: { layer: 'concrete', wear: 0.45 }, top: { layer: 'concrete', k: 1.05, wear: 0.3 }, bed: { layer: 'ballast', k: 0.7 } },
  sheet: { face: { layer: 'rust', k: 0.9, wear: 0.5 }, top: { layer: 'rust', k: 0.8, wear: 0.5 }, bed: { layer: 'earth', k: 0.75 } },
};

export const edgeOf = (r: Reach, st: Station): EdgeKind => (st.pond ? 'mown' : r.edge);
export const depthOf = (st: Station) => (st.pond ? 1.2 : clamp((st.half[0] + st.half[1]) * 0.1, 0.3, 0.6));

export function fixedProfile(r: Reach, st: Station, side: number, mode: Mode): Profile {
  const edge = edgeOf(r, st);
  if (mode === 'grade') return { edge };
  const known = surveyed(r.id, st.x, side, (d) => groundAt(st, side, st.half[side] + Math.min(d, st.room[side])) - st.level);
  if (known) return known;
  if (r.id === 'scott' || r.id === 'mcc-b') return { edge: 'sheet', run: 0.2 };
  if (r.id === 'mcc-a' || r.id === 'sixth') return r.id === 'sixth' && !side ? { edge: 'sheet', run: 0.3, top: LOOK.concrete.top } : { edge: 'concrete' };
  if (r.id === 'third') return { edge, shift: Math.min(0, 1.2 - st.half[side]), run: 6 };
  if (r.id === 'race' && st.x > 1540 && st.x < 1559) return { edge: 'concrete' };
  const drop = groundAt(st, side, st.half[side]) - st.level;
  if (edge === 'stone' && drop < 0.9) return { edge: 'natural' };
  if (edge === 'stone' && drop > 1.5) return { edge, tiers: [{ rise: 1, tread: 1.2 }, { rise: 1, tread: 1.2 }, { rise: 1, tread: 0.4 }], top: { layer: 'earth', ground: 'mulch' } };
  if (!soft(edge) && drop > 1.9) return { edge, tiers: [{ rise: 1, tread: 0.9 }, { rise: 1, tread: 0.4 }] };
  return { edge };
}

const SLOPE: [number, number][] = [[0, 0], [0.14, 0.1], [0.32, 0.32], [0.52, 0.58], [0.72, 0.8], [0.88, 0.94], [1, 1]];

export function halfOf(st: Station, side: number, p: Profile, mode: Mode, depth: number, live?: { ground(o: number): number; water(o: number): number }): Half {
  const edge = p.edge ?? 'natural', look = LOOK[edge], isSoft = soft(edge);
  const face = p.face ?? look.face, top = p.top ?? (p.face && isSoft ? p.face : look.top), bed = p.bed ?? look.bed;
  const o: number[] = [], y: number[] = [], riser: boolean[] = new Array(RIM).fill(false), fin: Finish[] = [];
  const G = live ? live.ground : (d: number) => groundAt(st, side, d);
  let tiers = p.tiers?.slice(0, 3);
  if (mode === 'lowered') {
    const L = st.level, room = st.half[side] + st.room[side];
    const shore = clamp(st.half[side] + (p.shift ?? 0), Math.min(0.6, st.half[side]), Math.max(st.half[side], room - 0.4));
    const drop = Math.max(0.3, G(shore) - L);
    if (!tiers && !isSoft) tiers = [{ rise: 1, tread: p.run ?? (edge === 'sheet' ? 0.2 : 0.4) }];
    const most = Math.max(0.15, room - shore), shape = p.shape?.length ? p.shape.slice(0, 6) : undefined;
    const want = shape ? shape[shape.length - 1][0] : tiers ? tiers.reduce((t, q) => t + (q.batter ?? 0) + (q.tread ?? 0), 0) : p.run ?? clamp(drop * (edge === 'mown' ? 2.4 : 2), 0.8, 8);
    const run = Math.min(most, Math.max(0.15, want));
    const rim = shore + run, crest = Math.max(L + 0.3, G(rim) + (p.lip ?? 0));
    o.push(0, isSoft ? Math.max(0.2, shore - Math.min(shore * 0.6, depth * 3)) : shore, shore);
    y.push(L - depth, L - (isSoft ? depth : Math.max(depth, 0.35)), L);
    if (shape) {
      tiers = undefined;
      const k = run / Math.max(want, 1e-3);
      let d = 0, h = L;
      for (let i = 0; i < 6; i++) {
        const q = shape[i];
        if (q) {
          d = Math.max(d, q[0] * k);
          h = q[1] === null ? crest : clamp(L + q[1], L + 0.05, Math.max(crest, L + (p.lip ?? 0)));
          riser[o.length - 1] = q[2] ?? (!isSoft && q[0] - (i ? shape[i - 1][0] : 0) < 0.1);
        }
        o.push(shore + d); y.push(h);
      }
      if (!p.face && !p.top && isSoft && edge === 'natural') fin[SHORE] = { layer: 'earth', ground: 'dirt', k: 0.85 };
      for (let i = SHORE; i < RIM; i++) fin[i] ??= riser[i] ? face : top;
    } else if (tiers) lay(tiers, shore, L, run, crest - L, o, y, riser);
    else for (let k = 1; k < SLOPE.length; k++) { o.push(shore + SLOPE[k][0] * run); y.push(L + SLOPE[k][1] * (crest - L)); }
    if (isSoft && !p.face) for (let k = SHORE; k < RIM; k++) fin[k] = k === SHORE && edge === 'natural' ? { layer: 'earth', ground: 'dirt', k: 0.85 } : face;
    if (shape && p.faces) for (let k = 0; k < 6; k++) { const f = p.faces[Math.min(k, shape.length - 1)]; if (f) fin[SHORE + k] = f; }
  } else {
    const shore = st.extent[side], L = live ? live.water(shore) : G(shore) + 0.08;
    const H = p.lip ?? (isSoft ? 0.22 : edge === 'sheet' ? 0.5 : edge === 'stone' ? 0.48 : 0.36);
    const front = Math.max(0.3, shore - (isSoft ? 0.7 : 0.12));
    const crest = Math.max(L, G(shore)) + H;
    o.push(0, front, front); y.push(L - 0.3, L - 0.3, L - 0.02);
    if (isSoft && !tiers) {
      const run = p.run ?? 2.4;
      for (let k = 1; k < SLOPE.length; k++) {
        const f = k / 6, d = front + f * run, g = G(d), lift = k === 6 ? -0.03 : Math.max(0.06, (crest - g) * (1 - smooth(0.3, 1, f)));
        o.push(d); y.push(k === 1 ? Math.max(g + 0.08, L + H * 0.6) : g + lift);
      }
    } else {
      tiers = (tiers ?? [{ rise: 1, tread: p.crest ?? 0.6 }]).slice(0, 2);
      const run = Math.max(0.2, tiers.reduce((t, q) => t + (q.batter ?? 0) + (q.tread ?? 0), 0));
      lay(tiers, front, L - 0.02, run, crest - (L - 0.02), o, y, riser);
      o[RIM - 1] = o[RIM] = o[RIM - 2] + 0.02; y[RIM - 1] = y[RIM] = Math.min(crest, G(o[RIM])) - 0.15;
      riser[RIM - 2] = true;
    }
  }
  fin[0] = bed; fin[1] = isSoft ? bed : face;
  for (let k = SHORE; k < RIM; k++) fin[k] ??= riser[k] || (isSoft && !tiers) ? face : top;
  return { side: SIDES[side], edge, o, y, fin, riser, bare: !!p.bare };
}

function lay(tiers: Tier[], o0: number, y0: number, run: number, H: number, o: number[], y: number[], riser: boolean[]) {
  const R = tiers.reduce((t, q) => t + Math.max(0, q.rise), 0) || 1, W = tiers.reduce((t, q) => t + (q.batter ?? 0) + (q.tread ?? 0), 0) || 1, k = run / W;
  let d = o0, h = y0;
  for (let i = 0; i < 3; i++) {
    const t = tiers[i];
    if (t) { d += (t.batter ?? 0) * k; h += (Math.max(0, t.rise) / R) * H; riser[o.length - 1] = true; }
    o.push(d); y.push(h);
    if (t) d += (t.tread ?? 0) * k;
    o.push(d); y.push(h);
  }
}

const blendOf = (a: number[], b: number[], t: number) => { const o = new Array<number>(a.length); for (let i = 0; i < a.length; i++) o[i] = a[i] + (b[i] - a[i]) * t; return o; };
export function between(a: Half, b: Half, t: number): Half {
  const n = t < 0.5 ? a : b;
  return { side: n.side, edge: n.edge, o: blendOf(a.o, b.o, t), y: blendOf(a.y, b.y, t), fin: n.fin, riser: n.riser, bare: n.bare };
}
function mix(a: Half, b: Half, t: number): Half { return t <= 0 ? a : t >= 1 ? b : between(a, b, t); }

export type Live = (st: Station, side: number) => { ground(o: number): number; water(o: number): number };

export function sections(S: Stretch, seg: Segment, mode: Mode, live?: Live): Section[] {
  const r = S.reach, s0 = r.st[S.i0].s, len = r.st[S.i1].s - s0, blend = Math.max(0.01, Math.min(seg.blend ?? 6, len / 3));
  const pin0 = !!S.prev && !seg.free?.includes(0), pin1 = !!S.next && !seg.free?.includes(1);
  const agreed0 = mode === 'lowered' && S.prev ? SEAMS[`${S.prev.key}|${S.key}`] : undefined, agreed1 = mode === 'lowered' && S.next ? SEAMS[`${S.key}|${S.next.key}`] : undefined;
  const specs = (seg.banks ?? []).filter((b) => (!b.mode || b.mode === mode) && (b.stretch === undefined || b.stretch === S.index));
  const out: Section[] = [], steps = mode === 'lowered' && seg.water?.steps?.length ? fallsOf(S, seg.water.steps, len) : undefined;
  for (const st of steps?.st ?? r.st.slice(S.i0, S.i1 + 1)) {
    const s = st.s - s0;
    const w0 = pin0 ? smooth(0, blend, s) : 1, w1 = pin1 ? smooth(0, blend, len - s) : 1, seam = Math.min(w0, w1);
    const base = depthOf(st), asked = seg.water?.along?.(s, S.index).depth ?? seg.water?.depth ?? base;
    const depth = mode === 'lowered' ? lerp(base, clamp(asked, 0.1, 3), seam) : base;
    const halves = [0, 1].map((side) => {
      const L = live?.(st, side), plain = fixedProfile(r, st, side, mode), fixed = (s < len / 2 ? agreed0 : agreed1)?.[side] ?? plain;
      let h = seam < 1 ? halfOf(st, side, fixed, mode, base, L) : undefined;
      const at: BankAt = { s, len, side: SIDES[side], x: st.x, z: st.z, level: L ? L.water(st.extent[side]) : st.level, ground: groundAt(st, side, st.half[side]), half: st.half[side], room: st.room[side], stretch: S.index };
      let own = h && depth === base && (fixed === plain || (plain.edge === fixed.edge && !fixed.shape && !plain.shape)) ? h : halfOf(st, side, plain, mode, depth, L);
      for (const b of specs) {
        if (b.side && b.side !== 'both' && b.side !== at.side) continue;
        const w = weight(b, s, len);
        if (w <= 0) continue;
        const p = typeof b.profile === 'function' ? b.profile(at) : b.profile;
        own = mix(own, halfOf(st, side, { edge: p.edge ?? own.edge, ...p }, mode, depth, L), w);
      }
      h = h ? mix(h, own, seam) : own;
      for (let k = 0; k < h.o.length; k++) if (!Number.isFinite(h.o[k]) || !Number.isFinite(h.y[k])) throw new Error(`bad profile at ${s.toFixed(1)}`);
      return h;
    }) as [Half, Half];
    const q: Section = { st, s, level: mode === 'lowered' ? st.level : live ? live(st, 1).water(0) : st.g[1] + 0.08, halves, seam };
    const fall = steps?.at.get(st);
    if (fall) q.fall = fall;
    out.push(q);
  }
  return out;
}

const RUN: Record<Fall['kind'], (drop: number) => number> = { weir: (d) => clamp(0.2 + d * 0.4, 0.25, 1), step: (d) => clamp(0.3 + d * 0.8, 0.35, 1.5), riffle: (d) => clamp(d * 15, 3, 12) };
const pair = (a: [number, number], b: [number, number], t: number): [number, number] => [lerp(a[0], b[0], t), lerp(a[1], b[1], t)];

function fallsOf(S: Stretch, specs: StepSpec[], len: number) {
  const src = S.reach.st.slice(S.i0, S.i1 + 1), s0 = src[0].s, top = src[0].level, own = Math.max(0, top - src[src.length - 1].level);
  const falls: Fall[] = [];
  let end = -Infinity;
  for (const q of specs.filter((q) => (q.stretch ?? 0) === S.index && q.drop > 0 && Number.isFinite(q.s)).sort((a, b) => a.s - b.s)) {
    const kind = q.kind ?? 'step', run = Math.max(0.2, q.run ?? RUN[kind](q.drop));
    if (q.s < 1 || q.s + run > len - 1 || q.s < end + 0.5) continue;
    falls.push({ s: q.s, run, drop: q.drop, kind, upper: 0, lower: 0, ...(q.crest !== undefined ? { crest: q.crest } : {}) });
    end = q.s + run;
  }
  if (!falls.length) return undefined;
  const want = falls.reduce((t, f) => t + f.drop, 0), extra = S.prev && S.next ? 0 : clamp(want - own, 0, 0.6), all = Math.min(want, own + extra);
  if (all < 0.02) return undefined;
  for (const f of falls) f.drop *= all / want;
  const head = S.next ? top + extra : top, rest = own + extra - all;
  const station = (s: number): Station => {
    let i = 0;
    while (i < src.length - 2 && src[i + 1].s - s0 <= s) i++;
    const a = src[i], b = src[i + 1], t = clamp((s + s0 - a.s) / (b.s - a.s || 1), 0, 1), nx = lerp(a.nx, b.nx, t), nz = lerp(a.nz, b.nz, t), l = Math.hypot(nx, nz) || 1;
    return { i: a.i, s: s0 + s, x: lerp(a.x, b.x, t), z: lerp(a.z, b.z, t), nx: nx / l, nz: nz / l, level: lerp(a.level, b.level, t), half: pair(a.half, b.half, t), raw: pair(a.raw, b.raw, t), extent: pair(a.extent, b.extent, t), room: pair(a.room, b.room, t), pond: a.pond, g: a.g.map((v, k) => lerp(v, b.g[k], t)) };
  };
  const level = (st: Station) => {
    const s = st.s - s0;
    let y = head - rest * (own > 1e-6 ? (top - st.level) / own : s / len);
    for (const f of falls) y -= f.drop * clamp((s - f.s) / f.run, 0, 1);
    return y;
  };
  const marks = falls.flatMap((f) => [f.s, f.s + f.run]);
  const st = [...src.filter((q, i) => !i || i === src.length - 1 || marks.every((m) => Math.abs(q.s - s0 - m) > 0.3)), ...marks.map(station)].sort((a, b) => a.s - b.s).map((q) => ({ ...q, level: level(q) }));
  const at = new Map<Station, Fall>();
  for (const f of falls) {
    const a = st.find((q) => Math.abs(q.s - s0 - f.s) < 1e-6)!, b = st.find((q) => Math.abs(q.s - s0 - f.s - f.run) < 1e-6)!;
    f.s = a.s - s0; f.upper = a.level; f.lower = b.level;
    at.set(a, f);
  }
  return { st, at };
}

function weight(b: BankSpec, s: number, len: number) {
  const a = b.from ?? -Infinity, e = b.to ?? Infinity, w = Math.max(0.01, b.blend ?? 4);
  return Math.min(a <= 0 ? 1 : smooth(a - w / 2, a + w / 2, s), e >= len ? 1 : smooth(e + w / 2, e - w / 2, s));
}

export function heightOn(h: Half, o: number) {
  for (let k = RIM; k > 0; k--) if (o >= h.o[k - 1] && h.o[k] > h.o[k - 1]) return lerp(h.y[k - 1], h.y[k], clamp((o - h.o[k - 1]) / (h.o[k] - h.o[k - 1]), 0, 1));
  return h.y[0];
}
