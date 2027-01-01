

import type { Shop } from '../fittings.ts';
import { MeshBuf, SURF, at } from '../mesh.ts';
import type { Door, Model } from '../model.ts';
import { closeIn } from '../sites/_close.ts';
import type { MassSite } from '../sites/_api.ts';
import { within } from '../style.ts';
import { craftDoor, type DoorFit, type DoorHost, type DoorOpts, type EdgeSpot, type TransomOpts } from './mf-craft-doors.ts';
import { canopyOn, canopySolid, planCanopy, type CanopyFit, type CanopyKind, type CanopyOpts, type CanopyPlan } from './mf-craft-entry2-canopy.ts';
import { MAT, clamp, emit, entryFrame, fin, fixtures, groundAt, mannerOf, onSide, opts, paint, trimFor, turn, type EntryFrame, type Finish, type Manner, type Pen, type Sides, type Surf } from './mf-craft-entry2-core.ts';
import { claim, claimed } from './mf-craft-entry2-hook.ts';
import { planPorch, porchOn, porchSolid, type PorchFit, type PorchOpts, type PorchPlan, type PorchStyle } from './mf-craft-entry2-porch.ts';
import { cutRecess, recessOf, recessOn, recessSolid, surroundOn, type RecessFit, type RecessOpts, type SurroundOpts } from './mf-craft-entry2-recess.ts';
import { flightOf, flightOn, flightSolid, planSteps, stepsIn, type Flight, type StepsOpts } from './mf-craft-entry2-steps.ts';
import { lettering, plaque, type PlaqueKind } from './mf-craft-signs.ts';
import { intercom, mailbox } from './mf-parts-entry.ts';
import { lantern, sconce } from './mf-parts-fixture.ts';

export { entryFrame, type EntryFrame, type Finish, type Host, type Sides } from './mf-craft-entry2-core.ts';
export { entrySteps, type CheekOpts, type Flight, type RailOpts, type StepsOpts } from './mf-craft-entry2-steps.ts';
export { entryCanopy, type CanopyFit, type CanopyKind, type CanopyOpts, type Support } from './mf-craft-entry2-canopy.ts';
export { cutRecess, entryRecess, entrySurround, recessOf, type RecessFit, type RecessOpts, type SurroundOpts } from './mf-craft-entry2-recess.ts';
export { entryPorch, type Guard, type PorchFit, type PorchOpts, type PorchRoof, type PorchStyle, type Post } from './mf-craft-entry2-porch.ts';

export type LampKind = 'globe' | 'cylinder' | 'box' | 'lantern' | 'pendant';
export interface LampOpts { kind?: LampKind; sides?: Sides;   h?: number;   gap?: number; size?: number; surf?: Finish; glow?: number;   inside?: boolean }

export interface EntryDoor extends DoorOpts {
    fill?: boolean;
}

export interface EntryOpts {
    floor?: number; rise?: number;
    at?: number;
    door?: EntryDoor | false;
    manner?: Manner;
  trim?: Finish;
  surround?: boolean | SurroundOpts;
  recess?: boolean | RecessOpts;
  steps?: boolean | StepsOpts;
  canopy?: boolean | CanopyKind | CanopyOpts;
  porch?: boolean | PorchStyle | PorchOpts;
  lamps?: boolean | LampKind | LampOpts;
    number?: string | { text: string; at?: 'over' | 'left' | 'right'; h?: number; plate?: boolean | PlaqueKind; ink?: number };
  fixture?: 'intercom' | 'mailbox' | 'mailboxes' | 'none';
    more?: (g: Pen, fit: EntryFit) => void;
}

export interface EntryFit {
  s0: number; s1: number; floor: number; top: number; ground: number;
  door: DoorFit | null; recess?: RecessFit; steps?: Flight; canopy?: CanopyFit; porch?: PorchFit;
}

let scratch: MeshBuf | undefined;
const fits = new WeakMap<Door, EntryFit>();
export const entryOf = (o: Door) => (claimed(o) ? fits.get(o) : undefined);

export function bareEntry(m: Model, o: Door) {
  take(m, o);
  claim(o, { draw() {}, lamp: at(o.wall.e, o.s, o.ground + o.rise + o.h + 0.3, 1.2) });
}

function take(m: Model, o: Door) {
  if (o.cols) { m.columns = m.columns?.filter((k) => k !== o.cols); o.cols = undefined; }
  if (o.kind !== 'store') o.kind = 'flush';
  o.shade = undefined; o.hood = undefined; o.ramp = false; o.fit = undefined; o.depth = 0; o.span = o.w;
}

function hostOf(k: Shop, m: Model, i: number, kit: MassSite['kit'], signs: MassSite['signs']): MassSite {
  const mass = m.masses[i], detail = m.detail![i];
  return { ...k, m: k.col ?? k.m, close: !k.col && closeIn(m, k.lod, k.fine, kit, k.m.facade), kit, signs, model: m, mass, detail, index: i,
    doors: m.doors!.filter((d) => d.mass === i), top: mass.y1 + detail.style.parapet, groundY: m.site!.groundY } as MassSite;
}

const named = <O extends object, K extends string>(v: boolean | K | O | undefined, key: keyof O): O | null => (typeof v === 'string' ? ({ [key]: v } as unknown as O) : opts<O>(v as boolean | O | undefined));

export function claimEntry(m: Model, o: Door | undefined, spec: EntryOpts = {}): EntryFit | null {
  if (!o || !m.site || !m.detail || o.wall.arc || o.kind === 'garage' || o.leaf === 'overhead' || o.leaf === 'open' || claimed(o) || (o.seat && spec.recess)) return null;
  const Y = m.base, e = o.wall.e, st = o.wall.style, q = m.masses[o.mass];
  const buf = (scratch ??= new MeshBuf(64));
  buf.nv = buf.ni = 0;
  const probe: DoorHost = { m: buf, col: buf, lod: 0, fine: false, gr: 0, pane() {}, model: m, detail: m.detail[o.mass] };
  const f = entryFrame(hostOf(probe, m, o.mass, { id: () => 0 }, []), o.wall);
  const how = spec.manner ?? mannerOf(m, st), trim = fin(spec.trim, trimFor(st, how));
  const was = { kind: o.kind, depth: o.depth, span: o.span };

  if (spec.at !== undefined) o.s = clamp(spec.at, o.w / 2, e.len - o.w / 2);
  const R = opts<RecessOpts>(spec.recess), C = named<CanopyOpts, CanopyKind>(spec.canopy, 'kind'), P = named<PorchOpts, PorchStyle>(spec.porch, 'style');
  const mouth = R?.proud ?? 0, depth = R ? Math.max(0.05, R.depth ?? (mouth || clamp(was.kind === 'recess' ? was.depth : 1.2, 0.6, 3))) : 0;
  const seat = R ? mouth - depth : o.seat ?? 0;

  const ground = o.ground - Y, foot = groundAt(f, o.s, Math.max(0, seat) + 1);
  let floor = spec.floor ?? (spec.rise !== undefined ? foot + spec.rise : ground + o.rise);
  let lifted = false;
  if (R && seat < 0 && spec.floor === undefined) {
    const hw = (R.width ?? o.w + 0.4) / 2;
    const soil = Math.max(...[-hw, 0, hw].flatMap((d) => [seat, seat / 2].map((z) => groundAt(f, o.s + d, z)))) + 0.04;
    if (soil > floor) { lifted = soil - floor > 0.08; floor = soil; }
  }
  o.rise = Math.max(0, floor - ground);
  if (floor < ground) o.ground = floor + Y;
  take(m, o);

  const D: EntryDoor | null = spec.door === false ? null : { ...spec.door };
  if (D && !D.inside) {
    const wood = D.kind ? D.kind !== 'storefront' && D.kind !== 'steel' : o.leaf === 'wood' || o.leaf === 'glazed_wood';
    D.height ??= Math.min(o.h, wood ? 2.3 : 2.4);
    if (D.width === undefined && D.leaves === undefined && o.w > 2.6) { D.width = 1.9; if (D.sidelights === undefined && !D.run) D.sidelights = (o.w - 1.9) / 2 - 0.1; }
    if (D.casing === undefined && !R && !spec.surround && wood) { D.casing = 'moulded'; D.casingW ??= 0.1; D.casingColor ??= trim; }
  }
  const spot: EdgeSpot = { e, s0: o.s - o.w / 2, s1: o.s + o.w / 2, y0: floor, y1: floor + o.h, o: seat };
  const measure = (): DoorFit => {
    const got = D && craftDoor(probe, spot, { ...D, o: seat, solid: true });
    buf.nv = buf.ni = 0;
    return got ?? { s0: spot.s0, s1: spot.s1, y0: floor, y1: spot.y1, floor, o: seat, s: o.s, a: spot.s0, b: spot.s1, head: spot.y1, glass: seat, fixed: [] };
  };
  let fit = measure();
  const mid = (fit.s0 + fit.s1) / 2, W = fit.s1 - fit.s0;

  let Q: RecessFit | undefined, deep = false, inner: Flight | undefined, IO: StepsOpts | undefined;
  const T = opts<StepsOpts>(spec.steps, floor - foot >= 0.08);
  if (R) {
    const k = R.splay ?? 0, w = R.width ?? W + 2 * k + (depth > 0.6 ? 0.3 : 0);
    const [a, b] = R.span ?? [mid - w / 2, mid + w / 2];
    const h = R.height ?? fit.y1 - floor + (depth > 0.6 ? 0.35 : 0) + (R.arch ?? 0);
    const sill = Math.min(floor, groundAt(f, mid, mouth + 0.3));
    Q = recessOf(Math.max(0.05, a), Math.min(e.len - 0.05, b), floor, Math.min(floor + h, q.y1 - Y - 0.1), { ...R, depth }, sill);
    if (T && !P && !k && (T.inside ?? (lifted && depth >= 0.8))) {
      const low = Math.max(T.ground ?? groundAt(f, mid, mouth + 0.4), Math.min(floor, groundAt(f, mid, mouth)));
      IO = { surf: R.floor, rails: 'none', tread: 0.3, ...T, from: -depth, dir: 'out', cheeks: false };
      const probe = flightOf(Q.b0, Q.b1, floor, low, IO);
      if (probe.n) {
        const run = (probe.n - 1) * probe.t;
        if (run > depth - 0.4) IO.tread = Math.max(0.2, (depth - 0.4) / Math.max(1, probe.n - 1));
        IO.landing = -0.02 - (probe.n - 1) * IO.tread!;
        inner = flightOf(Q.b0, Q.b1, floor, low, IO);
        Q.floor = low; Q.stepped = true;
      }
    }
    deep = seat < -0.01 ? cutRecess(m, o.wall, Q, R.walk !== false) : true;
    o.seat = seat || undefined; o.room = seat < 0 ? [Q.b0, Q.b1] : undefined;
  }
  const S = opts<SurroundOpts>(spec.surround);
  const sw = S ? S.w ?? (S.kind === 'pilaster' ? 0.2 : 0.12) : 0;
  const s0 = Q ? Q.s0 : fit.s0 - sw, s1 = Q ? Q.s1 : fit.s1 + sw, head = Q ? Q.top : fit.y1 + sw + (S && (S.head ?? (S.kind === 'pilaster' ? 'cornice' : 'none')) !== 'none' ? (S.frieze ?? 0.2) + 0.12 : 0);
  const c = (s0 + s1) / 2, front = Q ? mouth : seat;

  const tw = T?.width ?? Math.max(1.4, s1 - s0 + 0.5), tc = T?.at ?? c;
  let PP: PorchPlan | undefined, PO: PorchOpts | undefined;
  if (P) {
    const w = P.width ?? (was.kind === 'porch' || was.kind === 'portico' ? Math.max(was.span, 2.4) : Math.max(3, tw + 1.2));
    const [a, b] = P.span ?? [clamp(c - w / 2, 0, Math.max(0, e.len - w)), 0];
    PO = { ...P, depth: P.depth ?? (was.kind === 'porch' || was.kind === 'portico' ? Math.max(1.2, was.depth) : undefined), height: P.height ?? Math.max(2.5, head - floor + 0.3), gap: P.gap ?? [tc - tw / 2, tc + tw / 2], o: front };
    PP = planPorch(f, a, P.span ? b : Math.min(e.len, a + w), floor, PO);
  }
  let F: Flight | undefined, TO: StepsOpts | undefined;
  if (inner) { F = inner; TO = IO; }
  else if (T) {
    const timber = PP && how === 'home';
    TO = { ...(timber ? { surf: P!.floor ?? paint(0x8a7f72), riserSurf: PP!.wood, rails: { kind: 'timber', surf: PP!.wood, along: false } } : {}), ...T, o: front };
    if (PP) { TO.from ??= PP.fit.depth; TO.landing ??= PP.fit.depth + 0.05; if (TO.rails && typeof TO.rails === 'object') TO.rails = { along: false, ...TO.rails }; }
    else if (Q && TO.landing === undefined) TO.landing = Q.depth >= 0.9 ? 0.1 : 1.1 - Q.depth;
    F = planSteps(f, tc - tw / 2, tc + tw / 2, floor, TO);
  } else if (!PP && !Q && floor - groundAt(f, c, front + 0.3) > -0.3) {
    TO = { landing: 0.45, o: front, ground: floor, surf: MAT.concrete };
    F = planSteps(f, s0 - 0.1, s1 + 0.1, floor, TO);
  }
  let CP: CanopyPlan | undefined, CO: CanopyOpts | undefined;
  if (C) {
    const w = C.width ?? s1 - s0 + 0.8, x = C.at ?? c;
    CO = { ...C, o: front, ground: C.ground ?? (F && (C.depth ?? 1.3) <= F.land ? floor : undefined) };
    if (spec.trim !== undefined && CO.surf === undefined && !['awning', 'hipped', 'barrel'].includes(C.kind ?? '')) CO.surf = trim;
    if (mouth) { CO.o = 0; CO.depth = (C.depth ?? 1) + mouth; }
    CP = planCanopy(f, x - w / 2, x + w / 2, head + (C.gap ?? (Q ? R!.over ?? (mouth ? 0.3 : 0) : 0.15)), CO);
  }

  const lid = Q ? Q.top - Q.arch : CP ? CP.fit.y : PP ? PP.fit.beam : undefined;
  if (D?.fill && lid !== undefined) {
    const tr: TransomOpts = typeof D.transom === 'object' ? D.transom : {};
    D.transom = { ...tr, h: 0.5 };
    const got = measure(), h = 0.5 + lid - got.y1 - (Q ? 0 : sw);
    D.transom = h > 0.15 ? { ...tr, h } : undefined;
    if (Q && !D.run && D.sidelights === undefined) D.run = [Q.b0, Q.b1];
    fit = measure();
  }
  if (D) { o.w = fit.b - fit.a; o.h = fit.head - floor; o.s = fit.s; }
  const parts = [{ s0, s1 }, F, CP?.fit, PP?.fit].filter((p) => !!p);
  o.span = 2 * Math.max(...parts.map((p) => Math.max(o.s - p.s0, p.s1 - o.s)));
  o.depth = Math.max(0, PP ? PP.fit.depth : 0, CP ? CP.fit.depth : 0);

  const out: EntryFit = { s0, s1, floor, top: Math.max(head, fit.y1), ground, door: D ? fit : null, recess: Q, steps: F, canopy: CP?.fit, porch: PP?.fit };
  fits.set(o, out);

  const covered = !!(CP || PP || (Q && Q.depth >= 0.7));
  const Lm = named<LampOpts, LampKind>(spec.lamps ?? (covered ? false : true), 'kind');
  const draw = (g: Pen, fr: EntryFrame) => {
    if (Q) { g.off = mouth; recessOn(g, fr, Q, R!, deep, D ? fit : undefined); g.off = 0; }
    if (S) { g.off = seat; surroundOn(g, fit.s0, fit.s1, floor, fit.y1, 0, S, trim); g.off = 0; }
    if (PP) { g.off = front; porchOn(g, fr, PP, PO!); g.off = 0; }
    if (F) { g.off = front; if (inner) flightOn(g, F, TO!, { left: true, right: true }); else stepsIn(g, F, TO!); g.off = 0; }
    if (CP) { g.off = CO!.o!; canopyOn(g, CP, CO!); g.off = 0; }
    if (g.hi) dress(g, fr, out, spec, Lm, how, front, seat, S);
    spec.more?.(g, out);
  };
  const solid = (g: Pen) => {
    if (Q && R!.walk !== false) { g.off = mouth; recessSolid(g, Q, R!); }
    g.off = front;
    if (PP && PO!.solid !== false) porchSolid(g, PP, PO!);
    if (F && TO!.solid !== false) { if (inner) flightSolid(g, F, TO!); else stepsIn(g, F, TO!); }
    if (CP && CO!.solid !== false) { g.off = CO!.o!; canopySolid(g, CP); }
    g.off = 0;
    spec.more?.(g, out);
  };
  claim(o, {
    lamp: at(e, c, (lid ?? head + 0.3) + Y - 0.2, Q ? mouth - depth / 2 + 0.4 : front + 1),
    draw(k, model, kit, signs) {
      const h = hostOf(k, model, o.mass, kit, signs), fr: EntryFrame = { ...f, k: h };
      within(model.id, () => {
        if (D && !(k.col && Q)) craftDoor(h, spot, { ...D, o: seat, keep: true });
        emit(fr, undefined, (g) => draw(g, fr), solid);
      });
    },
  });
  return out;
}

function dress(g: Pen, f: EntryFrame, E: EntryFit, spec: EntryOpts, Lm: LampOpts | null, how: Manner, front: number, seat: number, S: SurroundOpts | null) {
  const w = fixtures(f), c = (E.s0 + E.s1) / 2, Q = E.recess;
  const lid = E.canopy?.y ?? E.porch?.beam ?? (Q && Q.depth >= 0.7 ? Q.top : undefined);
  if (Lm) {
    const kind = Lm.kind ?? (how === 'home' || how === 'classic' ? 'lantern' : how === 'modern' ? 'cylinder' : 'globe');
    const surf = Lm.surf === undefined ? undefined : fin(Lm.surf, MAT.iron, SURF.metal);
    if (kind === 'pendant') {
      const top = Q && (Lm.inside ?? (!E.canopy && !E.porch)) ? Q.top : lid ?? E.top + 0.6, z = Q && top === Q.top ? (seat + front) / 2 : E.canopy ? E.canopy.o + E.canopy.depth / 2 : front + (E.porch?.depth ?? 1) / 2;
      const vault = E.porch && typeof spec.porch === 'object' && spec.porch.roof === 'vault' ? spec.porch.archRise ?? 0.35 : 0;
      pendant(g, c, top + vault, z, Lm.size ?? 1, surf ?? MAT.iron, Lm.glow, Lm.h === undefined ? 0.45 : top + vault - E.floor - Lm.h);
    } else {
      const inside = !!Q && !!Lm.inside && !!E.door, a = inside ? E.door!.s0 : E.s0, b = inside ? E.door!.s1 : E.s1;
      const sides = Lm.sides ?? (how === 'home' && !Lm.kind ? 'right' : 'both'), y = E.floor + (Lm.h ?? 1.95), gap = Lm.gap ?? 0.28;
      for (const k of [-1, 1] as const) {
        if (!onSide(sides, k)) continue;
        const x = k < 0 ? a - gap : b + gap, o = { o: inside ? seat : front, over: true, size: Lm.size, surf, glow: Lm.glow };
        if (kind === 'lantern') lantern(w, x, y, o); else sconce(w, x, y, { ...o, kind });
      }
    }
  }
  const N = typeof spec.number === 'string' ? { text: spec.number } : spec.number;
  if (N) {
    const where = N.at ?? 'over', h = N.h ?? 0.14;
    const frieze = where === 'over' && S && E.door && (S.head ?? (S.kind === 'pilaster' ? 'cornice' : 'none')) !== 'none';
    const x = where === 'over' ? c : where === 'left' ? E.s0 - 0.35 : E.s1 + 0.35;
    const y = frieze ? E.door!.y1 + (S!.kind === 'pilaster' ? 0 : S!.w ?? 0.12) + (S!.frieze ?? 0.2) / 2 : where === 'over' ? E.top + h + 0.08 : E.floor + 1.6;
    const z = frieze ? seat + (S!.d ?? (S!.kind === 'pilaster' ? 0.12 : 0.07)) : front;
    if (N.plate) plaque(g, N.text, x, y, { kind: N.plate === true ? 'number' : N.plate, h: h * 1.7, w: Math.max(h * 2.4, N.text.length * h * 0.95 + h), o: z, fg: N.ink });
    else lettering(g, N.text, x, y, { h, o: z, color: N.ink, on: frieze ? fin(S!.surf ?? spec.trim, trimFor(f.style, how)) : f.style.wall });
  }
  const fx = spec.fixture ?? 'none';
  if (fx !== 'none' && g.close) {
    if (Q && Q.depth >= 0.6 && fx !== 'mailboxes' && Q.b0 === Q.s0) {
      const side = fixtures({ ...f, kit: undefined, e: turn(f.e, Q.s0, (seat + front) / 2, 0, 1) });
      if (fx === 'intercom') intercom(side, 0, E.floor + 1.35, { over: true }); else mailbox(side, 0, E.floor + 1.3, { over: true });
    } else {
      const x = E.s0 - (fx === 'mailboxes' ? 0.6 : 0.3), o = { o: front, over: true };
      if (fx === 'intercom') intercom(w, x, E.floor + 1.35, o); else mailbox(w, x, E.floor + 1.3, fx === 'mailboxes' ? { ...o, cols: 3, rows: 3 } : o);
    }
  }
}

function pendant(g: Pen, s: number, top: number, z: number, k: number, m: Surf, glow: number | undefined, drop: number) {
  const y = top - Math.max(0.3 * k, drop), r = 0.11 * k, q = Math.PI / 4;
  g.use(m).bar([s, y + 0.2 * k, z], [s, top, z], 0.015);
  g.lathe(s, z, [[r * 1.5, y + 0.12 * k], [0.02, y + 0.24 * k]], 4, 1, true, q);
  g.lathe(s, z, [[0, y - 0.2 * k], [r, y - 0.13 * k]], 4, 1, true, q);
  if (g.close) for (let i = 0; i < 4; i++) { const a = q + (i * Math.PI) / 2; g.bar([s + Math.cos(a) * r, y - 0.13 * k, z + Math.sin(a) * r], [s + Math.cos(a) * r * 1.3, y + 0.12 * k, z + Math.sin(a) * r * 1.3], 0.014); }
  g.use(glow === undefined ? MAT.lamp : paint(glow, SURF.lamp)).lathe(s, z, [[r * 0.95, y - 0.13 * k], [r * 1.25, y + 0.12 * k]], 4, 1, true, q);
}
