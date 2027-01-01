import { SURF } from '../mesh.ts';
import { stairRails } from './fvl/porch-kit/base.ts';
import { joinery } from './fvl/porch-kit/finish.ts';
import { CAPSTONE } from './fvl/porch-kit/parts.ts';
import { B, L, MAT, R, T, clamp, coatOf, emit, fin, frameOf, groundAt, onSide, opts, paint, tone, type Common, type EntryFrame, type Finish, type Host, type P2, type P3, type Pen, type Sides, type Surf } from './mf-craft-entry2-core.ts';
import { handrailOn, wallOn, type RailEnd } from './mf-craft-rails-guard.ts';

export interface CheekOpts {
  sides?: Sides;
    w?: number;
    h?: number;
    shape?: 'level' | 'slope' | 'stepped';
    reach?: number;
  surf?: Finish;
    cap?: Finish | false;
}
export interface RailOpts {
  sides?: Sides;
  kind?: 'pipe' | 'picket' | 'scroll' | 'timber' | 'wall';
  surf?: Finish;
  h?: number;
  ends?: RailEnd;
    mid?: number;
    along?: boolean;
}
export interface StepsOpts extends Common {
    width?: number;
    at?: number;
    landing?: number;
    risers?: number;
    riser?: number;
  tread?: number;
    nose?: number; noseH?: number;
  riserSurf?: Finish; noseSurf?: Finish; sideSurf?: Finish;
    dir?: 'out' | 'left' | 'right' | 'wrap';
    joints?: number;
  cheeks?: boolean | CheekOpts;
  rails?: Sides | RailOpts;
    ground?: number;
    from?: number;
    inside?: boolean;
}

export interface Flight {
  s0: number; s1: number; top: number; ground: number; from: number; land: number; n: number; r: number; t: number;
    end: number;
    foot: number;
}

export function flightOf(s0: number, s1: number, top: number, ground: number, o: StepsOpts): Flight {
  const rise = Math.max(0, top - ground), from = o.from ?? 0, land = Math.max(from + 0.05, o.landing ?? from + 1.1);
  const n = rise < 0.06 ? 0 : Math.max(1, Math.round(o.risers ?? Math.ceil(rise / (o.riser ?? 0.175) - 1e-6)));
  const t = clamp(o.tread ?? 0.32, 0.2, 1.2);
  const end = land + Math.max(0, n - 1) * t;
  return { s0, s1, top, ground: n ? ground : top, from, land, n, r: n ? rise / n : 0, t, end, foot: n ? end + t : land };
}

const railOf = (o: StepsOpts, F: Flight): RailOpts => (typeof o.rails === 'string' ? { sides: o.rails } : o.rails ?? { sides: F.n >= 4 && o.dir !== 'wrap' ? 'both' : 'none' });

export function flightOn(g: Pen, F: Flight, o: StepsOpts, open: { left?: boolean; right?: boolean; back?: boolean } = {}) {
  const { s0, s1, top, ground, from, land, n, r, t } = F, low = ground - 0.6;
  const surf = fin(o.surf, MAT.concrete, SURF.concrete), timber = !!joinery(surf);
  const nose = o.nose ?? (timber ? 0.03 : 0.02), th = Math.min(o.noseH ?? (timber ? 0.035 : 0.045), n ? r * 0.5 : 0.05);
  const riser = fin(o.riserSurf, timber ? surf : tone(surf, 0.94)), lip = fin(o.noseSurf, surf), side = fin(o.sideSurf, timber ? surf : riser);
  const ck = opts(o.cheeks), cw = ck ? ck.w ?? 0.3 : 0;
  const shut = (d: -1 | 1) => (d < 0 ? open.left : open.right) || (!!ck && onSide(ck.sides ?? 'both', d) && (ck.reach ?? 1) >= 1);
  const tread = () => (timber ? g.boards(surf, 1) : g.use(surf));
  const face = (s: Surf) => (timber && joinery(s) ? g.wood(s) : g.use(s));

  if (!n) {
    tread().flat(s0, s1, top, from, land, 1, 0.8, 1);
    face(riser).front(s0, s1, low, top, land, 0.8, 1);
    face(side);
    if (!open.left) g.side(s0, low, top, from, land, -1);
    if (!open.right) g.side(s1, low, top, from, land, 1);
    return;
  }
  if (g.lod > 1 || (g.lod === 1 && n > 6)) {
    g.use(surf).flat(s0, s1, top, from, land);
    g.quad([s0, top, land, s1, top, land, s1, ground + r / 2, F.end, s0, ground + r / 2, F.end], 0, 1, 0.5, 1, 0.85);
    g.use(riser).front(s0, s1, low, ground + r / 2, F.end);
    g.use(side);
    for (const d of [-1, 1] as const) if (!shut(d)) { const x = d < 0 ? s0 : s1; g.face([[x, low, from], [x, low, F.end], [x, ground + r / 2, F.end], [x, top, land], [x, top, from]], [d, 0, 0]); }
  } else {
    const over = timber ? 0.015 : 0, a = s0 - (shut(-1) ? 0 : over), b = s1 + (shut(1) ? 0 : over);
    const joints = o.joints ?? (timber ? 0 : 2.4), nj = joints > 0 && g.close ? Math.max(1, Math.round((s1 - s0) / joints)) : 1;
    for (let i = 0; i < n; i++) {
      const y = top - i * r, p = i ? land + (i - 1) * t : from, q = land + i * t, foot = i === n - 1 ? low : y - r;
      tread();
      if (!g.hi) {
        g.flat(s0, s1, y, p, q, 1, 0.75, 1);
        g.use(riser).front(s0, s1, foot, y, q, 0.7, 0.85);
        g.use(side);
        if (!shut(-1)) g.side(s0, low, y, p, q, -1);
        if (!shut(1)) g.side(s1, low, y, p, q, 1);
        continue;
      }
      const lipO = q + nose, bev = g.close ? Math.min(0.008, th / 4) : 0;
      g.flat(a, b, y, p, lipO - bev, 1, i ? 0.6 : 0.75, 1);
      face(lip);
      if (bev) g.quad([a, y - bev, lipO, b, y - bev, lipO, b, y, lipO - bev, a, y, lipO - bev], 0, 1, 1);
      g.front(a, b, y - th, y - bev, lipO, 0.95, 1);
      if (nose > 0.004) g.flat(a, b, y - th, q, lipO, -1, 0.5, 0.6);
      face(riser).front(s0, s1, foot, y - th, q, i === n - 1 ? 0.8 : 0.85, 0.62);
      for (const d of [-1, 1] as const) {
        if (shut(d)) continue;
        const x = d < 0 ? s0 : s1, xo = x + d * over;
        face(side).side(x, low, y - th, p, q, d, 0.85, 0.95);
        face(lip).side(xo, y - th, y, p, lipO, d);
      }
      if (nj > 1) {
        g.use(tone(surf, 0.62));
        for (let j = 1; j < nj; j++) {
          const x = s0 + ((s1 - s0) * j) / nj;
          g.flat(x - 0.006, x + 0.006, y + 0.002, p, lipO - bev);
          g.front(x - 0.006, x + 0.006, Math.max(foot, ground - 0.1), y - th, q + 0.002);
        }
      }
    }
  }
  if (ck) cheeksOn(g, F, ck, cw, masonryLike(surf));
  const rl = railOf(o, F);
  if (g.lod < 2) railsOn(g, F, rl, timber);
}

const masonryLike = (s: Surf) => (joinery(s) ? MAT.concrete : s);

function cheekShape(F: Flight, c: CheekOpts): P2[] {
  const h = c.h ?? 0.2, reach = clamp(c.reach ?? 1, 0, 1), end = F.land + (F.end - F.land) * reach + (reach > 0 ? 0.03 : 0.02), y = F.top + h, low = F.ground - 0.6;
  const shape = c.shape ?? 'level', drop = (F.top - F.ground - F.r) * reach;
  if (shape === 'level' || drop < 0.1) return [[F.from, low], [end, low], [end, y], [F.from, y]];
  if (shape === 'slope') return [[F.from, low], [end, low], [end, y - drop], [F.land, y], [F.from, y]];
  const k = Math.max(1, Math.round(drop / 0.5)), pts: P2[] = [[F.from, low], [end, low]];
  for (let i = k; i >= 1; i--) { const yy = y - (drop * i) / k, q = F.land + ((end - F.land) * i) / k, p = F.land + ((end - F.land) * (i - 1)) / k; pts.push([q, yy], [p, yy]); }
  pts.push([F.land, y], [F.from, y]);
  return pts;
}

function cheeksOn(g: Pen, F: Flight, c: CheekOpts, w: number, d: Surf) {
  const pts = cheekShape(F, c), surf = fin(c.surf, d), cap = c.cap === false ? null : fin(c.cap, CAPSTONE, SURF.dressed);
  const ct = cap ? 0.06 : 0, body = pts.map(([o, y], i): P2 => [o, i < 2 ? y : y - ct]);
  for (const k of [-1, 1] as const) {
    if (!onSide(c.sides ?? 'both', k)) continue;
    const a = k < 0 ? F.s0 - w : F.s1, b = a + w;
    g.use(surf).cheek(body, a, b, 1, F.from > 0.01);
    if (!cap) continue;
    g.use(cap);
    for (let i = 2; i < pts.length - 1; i++) {
      const [q, yq] = pts[i], [p, yp] = pts[i + 1];
      if (q - p < 0.01) continue;
      const e = 0.02;
      if (Math.abs(yq - yp) < 1e-3) g.block(a - e, b + e, yq - ct, yq, p, q + e, 0.01, 1, L | R | T | B, 0.95);
      else g.cheek([[p, yp - ct], [q + e, yq - ct], [q + e, yq], [p, yp]], a - e, b + e, 1, true);
    }
  }
}

function railPaths(F: Flight, o: RailOpts): { path: P3[]; side: number }[] {
  const out: { path: P3[]; side: number }[] = [], sides = o.sides ?? 'both', inset = o.kind === 'wall' ? 0.07 : 0.08;
  if (F.n < 2) return out;
  const back = (o.along ?? F.land - F.from > 0.6) ? F.from + 0.12 : F.land - Math.min(0.2, (F.land - F.from) / 2);
  const add = (x: number, side: number) => {
    const path: P3[] = [[x, F.top, back], [x, F.top, F.land], [x, F.ground + F.r, F.end]];
    if (F.land - back < 0.05) path.shift();
    out.push({ path, side });
  };
  if (onSide(sides, -1)) add(F.s0 + inset, -1);
  if (onSide(sides, 1)) add(F.s1 - inset, 1);
  for (let i = 1; i <= (o.mid ?? 0); i++) add(F.s0 + ((F.s1 - F.s0) * i) / ((o.mid ?? 0) + 1), 0);
  return out;
}

function railsOn(g: Pen, F: Flight, o: RailOpts, timber: boolean) {
  const kind = o.kind ?? (timber ? 'timber' : 'pipe'), sides = o.sides ?? 'both';
  if (kind === 'timber' && g.hi && sides === 'both' && F.n >= 3 && !o.mid && o.h === undefined) {
    const wood = coatOf(fin(o.surf, MAT.white)), lead = (o.along ?? true) ? F.from + 0.05 : F.land;
    stairRails(g.latheKit(), { a: F.s0, b: F.s1, g: F.ground, n: F.n, r: F.r, t: F.t, land: F.land }, lead, { column: 'plain', baluster: 'square', bracket: 'none', cornice: 'board' }, wood, g.close);
    g.m.style = g.m.bay = 0;
    return;
  }
  const surf = fin(o.surf, kind === 'timber' ? MAT.white : paint(0x26282a, SURF.metal), SURF.metal);
  for (const { path, side } of railPaths(F, { ...o, kind })) {
    const fill = kind === 'picket' || kind === 'timber' ? 'picket' : kind === 'scroll' ? 'scroll' : kind === 'wall' ? 'none' : 'mid';
    const end: RailEnd = kind === 'wall' ? 'down' : kind === 'pipe' ? 'loop' : 'post';
    handrailOn(g.metal(), path, { surf, h: o.h ?? 0.9, fill, ext: 0.14, ends: o.ends ?? (path.length > 2 && path[0][2] - F.from < 0.2 && F.from < 0.01 ? ['join', end] : end), wall: kind === 'wall' && side ? -side * 0.07 : undefined });
  }
}

export function flightSolid(g: Pen, F: Flight, o: StepsOpts) {
  const { s0, s1, top, ground, from, land, foot } = F, low = ground - 0.6;
  g.flat(s0, s1, top, from, land);
  if (F.n) g.quad([s0, top, land, s1, top, land, s1, ground, foot, s0, ground, foot], 0, 1, 0.3);
  else g.front(s0, s1, low, top, land);
  for (const [x, d] of [[s0, -1], [s1, 1]]) g.face(F.n ? [[x, low, from], [x, low, foot], [x, ground, foot], [x, top, land], [x, top, from]] : [[x, low, from], [x, low, land], [x, top, land], [x, top, from]], [d, 0, 0]);
  if (from > 0.01) g.back(s0, s1, low, top, from);
  const ck = opts(o.cheeks);
  if (ck) for (const k of [-1, 1] as const) if (onSide(ck.sides ?? 'both', k)) { const w = ck.w ?? 0.3, a = k < 0 ? s0 - w : s1; g.cheek(cheekShape(F, ck), a, a + w, 1, true); }
  const rl = railOf(o, F);
  if (F.r * F.n > 0.5 && rl.kind !== 'wall') for (const { path, side } of railPaths(F, rl)) if (side) wallOn(g.metal(), path, rl.h ?? 0.9);
}

export function stepsIn(g: Pen, F: Flight, o: StepsOpts) {
  const dir = o.dir ?? 'out', put = (Q: Flight, q: StepsOpts, open = {}) => (g.col ? flightSolid(g, Q, q) : flightOn(g, Q, q, open));
  if (dir === 'out') { put(F, o); return; }
  const D = F.land - F.from, sub = { ...o, from: 0, cheeks: dir === 'wrap' ? false : o.cheeks };
  const side = (k: -1 | 1, len: number, q: StepsOpts, open = {}) => {
    const Q: Flight = { ...F, s0: 0, s1: len, from: 0, land: 0, end: F.end - F.land, foot: F.foot - F.land };
    g.turned(k > 0 ? F.s1 : F.s0, k > 0 ? F.from + len : F.from, 0, -k, () => put(Q, q, open));
  };
  if (dir === 'wrap') {
    put(F, sub, { left: true, right: true });
    side(-1, D, sub, { left: true, right: true }); side(1, D, sub, { left: true, right: true });
    for (const k of [-1, 1]) {
      const x = k < 0 ? F.s0 : F.s1, surf = fin(o.surf, MAT.concrete, SURF.concrete);
      if (g.col) {
        const e = F.foot - F.land;
        g.face([[x, F.top, F.land], [x + k * e, F.ground, F.land], [x + k * e, F.ground, F.foot]], [0, 1, 0]);
        g.face([[x, F.top, F.land], [x + k * e, F.ground, F.foot], [x, F.ground, F.foot]], [0, 1, 0]);
        continue;
      }
      for (let i = 1; i < F.n; i++) {
        const e = i * F.t + (o.nose ?? 0.02), y = F.top - i * F.r, a = Math.min(x, x + k * e), b = Math.max(x, x + k * e);
        g.use(surf).flat(a, b, y, F.land, F.land + e, 1, 0.85);
        g.use(fin(o.riserSurf, tone(surf, 0.94)));
        g.front(a, b, F.ground - 0.6, y, F.land + e, 0.8, 0.7);
        g.side(x + k * e, F.ground - 0.6, y, F.land, F.land + e, k, 0.85);
      }
    }
    return;
  }
  const k = dir === 'right' ? 1 : -1, surf = fin(o.surf, MAT.concrete, SURF.concrete);
  if (g.col) g.solid(F.s0, F.s1, F.ground - 0.6, F.top, F.from, F.land);
  else {
    const timber = !!joinery(surf);
    (timber ? g.boards(surf, 1) : g.use(surf)).flat(F.s0, F.s1, F.top, F.from, F.land, 1, 0.8, 1);
    g.use(fin(o.sideSurf, fin(o.riserSurf, timber ? surf : tone(surf, 0.94))));
    g.front(F.s0, F.s1, F.ground - 0.6, F.top, F.land, 0.8, 1);
    g.side(k > 0 ? F.s0 : F.s1, F.ground - 0.6, F.top, F.from, F.land, -k);
  }
  side(k, D, sub);
}

export function planSteps(f: EntryFrame, s0: number, s1: number, top: number, o: StepsOpts): Flight {
  const off = o.o ?? 0, probe = flightOf(s0, s1, top, o.ground ?? groundAt(f, (s0 + s1) / 2, off + 1.5), o);
  if (o.ground !== undefined) return probe;
  const run = probe.foot - probe.land, dir = o.dir ?? 'out';
  const g = dir === 'left' ? groundAt(f, s0 - run, off + (probe.from + probe.land) / 2) : dir === 'right' ? groundAt(f, s1 + run, off + (probe.from + probe.land) / 2) : groundAt(f, (s0 + s1) / 2, off + probe.foot);
  return flightOf(s0, s1, top, g, o);
}

export function entrySteps(h: Host, s0: number, s1: number, top: number, o: StepsOpts = {}): Flight {
  const f = frameOf(h), F = planSteps(f, s0, s1, top, o), go = (g: Pen) => stepsIn(g, F, o);
  emit(f, o, go, go);
  return F;
}
