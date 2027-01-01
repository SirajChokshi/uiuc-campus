
import type { Building, Entrance, Polygon, XZ } from '../../../core/data.ts';
import { yawForward } from '../../../core/geo.ts';
import { GROUP, type V3 } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import type { InteriorsEntrance } from '../api.ts';
import { Shell } from '../climb/clear-b-body.ts';
import { meets, walkable, walkableKind, type Doorway } from '../ewperf/inwalk-door.ts';
import { apart } from '../ewperf/inwalk-engine.ts';
import type { Held, Owner } from '../ewperf/inwalk-hold.ts';
import { depth, pointAt, type Half } from '../ewperf/inwalk-way.ts';
import { stepOf } from '../hero-site.ts';
import type { Exit } from '../plan.ts';
import { doorY } from '../threshold.ts';
import type { Threshold } from './walkin-api.ts';
import { anyHeight, type Fitter, type Left } from './walkin-fit.ts';
import type { Kinds } from './walkin-kinds.ts';
import { drawnFor, exteriorFor, type Drawn, type Exterior } from './walkin-shells-door.ts';
import { innerDoor, landInside, landOutside, pairs, streetOf, type Body } from './walkin-shells-fit.ts';
import { Presence, stands } from './walkin-shells-model.ts';
import { drawnModel, seeDoor } from './walkin-shells-scan.ts';
import { Guide, STEP, type Lane } from './walkin-shells-way.ts';

type Planned = Pick<Held, 'R' | 'f' | 'st' | 'door'>;
interface Fitted { X: Exterior; drawn: Drawn; guess: number; inside: Lane | null; st: Held['st'] }

const SLICE = 2.5;
const SHUT = /^open$/;
const FLOOR = GROUP.ground | GROUP.static, STILL = FLOOR | GROUP.prop;

const keyOf = (id: string, e: Entrance) => `${id}@${e.at[0].toFixed(1)},${e.at[1].toFixed(1)}`;
const same = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]) < 0.05;

export function admitsDoor(e: InteriorsEntrance) {
  return !!e?.at && !stepOf(e) && anyHeight(e, walkable);
}
export const admitsKind = (b: Building) => walkableKind(b.landmark ? { ...b, landmark: undefined } : b);

export class Shells {
  readonly stats = { paired: 0, fitted: 0, seen: 0, rescued: 0, mended: 0, fitMs: 0, worstMs: 0, scanMs: 0, why: {} as Record<string, number> };
  private ctx: Ctx; private O: Owner;
  private known = new Map<string, Exterior | null>();
  private fits = new WeakMap<Doorway, Fitted>();
  private seen = new Map<string, Drawn | null>();
  private looking: { key: string; job: Generator<void, Drawn | null> } | null = null;
  private presence: { id: string; p: Presence } | null = null;
  private crossing: { d: Doorway; into: boolean } | null = null;

  private kinds: Kinds; private fitter: Fitter;

  constructor(ctx: Ctx, O: Owner, kinds: Kinds, fitter: Fitter) { this.ctx = ctx; this.O = O; this.kinds = kinds; this.fitter = fitter; }

  private get body() { return (this.ctx.services.player as unknown as { body: Body & { underground?: boolean } }).body; }

  of(b: Building): Exterior | null {
    let X = this.known.get(b.id);
    if (X === undefined) { X = exteriorFor(this.ctx, b); this.known.set(b.id, X); }
    return X;
  }
  has(b: Building | undefined) { return !!b && !!this.of(b); }
  owns(d: Doorway) { return this.fits.has(d); }

  admits(b: Building, e: Entrance) {
    const X = this.of(b);
    if (!X) return anyHeight(e, walkable) && walkableKind(b);
    if (!admitsDoor(e) || !admitsKind(b)) return false;
    return !SHUT.test(drawnFor(this.ctx, b, X, e).kind ?? '');
  }
  below(h: Pick<Held, 'R' | 'f'>) { return this.has(h.R.b) && !h.f.under?.length; }

  private drawn(b: Building, X: Exterior, e: Entrance, at: XZ) { return this.seen.get(keyOf(b.id, e)) ?? drawnFor(this.ctx, b, X, e, at); }
  private guess(d: Drawn, e: Entrance) { return d.y ?? doorY(e) ?? this.O.ground(d.x + d.nx, d.z + d.nz); }

  knows(h: Pick<Held, 'R' | 'door'> & { slicer?: { now?: boolean } }): boolean {
    const b = h.R.b, X = this.of(b);
    if (!X || apart(this.ctx)) return true;
    const key = keyOf(b.id, h.door);
    if (this.seen.has(key)) return true;
    try {
      if (this.looking?.key !== key) {
        const d = drawnFor(this.ctx, b, X, h.door), model = d.source === 'record' || d.source === 'model' ? drawnModel(this.ctx, X) : null;
        if (!model) return true;
        const g = this.guess(d, h.door), f = this.body.floorAt(d.x + d.nx, g + 1.2, d.z + d.nz, 2.5, FLOOR)?.y ?? g;
        const hit = this.ctx.physics?.raycast({ x: d.x + d.nx * 2.4, y: f + 1.2, z: d.z + d.nz * 2.4 }, { x: -d.nx, y: 0, z: -d.nz }, 5, GROUP.static);
        this.looking = { key, job: seeDoor(model, d, f, hit && hit.dist > 0.05 ? 2.4 - hit.dist : undefined) };
      }
      const t0 = performance.now(), most = h.slicer?.now ? 200 : SLICE;
      for (;;) {
        const r = this.looking.job.next();
        if (r.done) { this.seen.set(key, r.value); if (r.value?.source === 'seen') this.stats.seen++; this.looking = null; break; }
        if (performance.now() - t0 > most) break;
      }
      this.stats.scanMs += performance.now() - t0;
      return !this.looking;
    } catch (e) { console.warn('[inwalk] shell door', e); this.looking = null; this.seen.set(key, null); return true; }
  }

  pair(h: Planned): Doorway[] {
    const O = this.O, { plan, y, ways } = h.st, b = h.R.b, X = this.of(b)!, out: Doorway[] = [], left: Left[] = [];
    const lower = !!h.f.basement || h.f.level < 0;
    const shut = O.walled.exits(b, plan, (e) => ways.some((w) => w.exit === e));
    const offered = [...O.shown.keys()].filter((t) => t.b.id === b.id);
    const list: { e: Entrance; at: XZ }[] = offered.length ? offered.map((t) => ({ e: t.e, at: [t.at.x, t.at.z] })) : h.R.ents.map((e) => ({ e, at: e.at }));
    this.kinds.order(h, list);
    const polys = this.polys(b, X);
    const leave = (e: Entrance, at: XZ, exit: Exit, d: Drawn, o: Half, inn: Half | null) => left.push({ e, door: e, at, exit, inn, drawn: { face: { ...o, width: d.width }, given: d.y !== undefined, polys } });
    const cands: { e: Entrance; at: XZ; x: Exit; d: Drawn; o: Half; cost: number }[] = [];
    for (const { e, at } of list) {
      if (!this.admits(b, e) || O.passage(b, e) || !this.kinds.pairs(h, e) || O.site.closed(b.id, e) || O.floorBehind(h.R, e) !== h.f) continue;
      const x = this.kinds.exit(h, e);
      if (!x || shut.has(x) || ways.some((w) => w.exit === x)) continue;
      const d = this.drawn(b, X, e, at), o: Half = { x: d.x, y: this.guess(d, e), z: d.z, nx: d.nx, nz: d.nz, reach: 1.2 }, i = innerDoor(plan, x, y);
      if (lower && y < this.ctx.geo.height(i.x, i.z) - 0.3) continue;
      if (!pairs(o, i) && !(d.y === undefined && pairs({ ...o, y: Math.max(o.y, Math.min(i.y, o.y + 1)) }, i)) && !meets(o, i)) { leave(e, at, x, d, o, null); continue; }
      cands.push({ e, at, x, d, o, cost: same(e.at, h.door.at) ? -1 : Math.hypot(o.x - i.x, o.z - i.z) + Math.abs(o.y - i.y) });
    }
    cands.sort((p, q) => p.cost - q.cost);
    const shell = new Shell(plan), inner = new Map<Exit, Lane | null>();
    for (const c of cands) {
      if (!inner.has(c.x)) inner.set(c.x, landInside(plan, c.x, y, shell));
      const inside = inner.get(c.x);
      if (!inside || out.some((d) => d.exit === c.x)) { leave(c.e, c.at, c.x, c.d, c.o, inside?.h ?? null); continue; }
      const width = Math.max(0.9, Math.min(c.d.width, c.x.door.w));
      const g = new Guide({ h: c.o, reach: 1.2 + Math.max(0, -depth(inside.h, c.o.x, c.o.z)), lean: 0, half: inside.half, wide: inside.wide }, inside);
      const d: Doorway = { b, e: c.e, door: c.e, exit: c.x, out: c.o, in: inside.h, half: inside.half, width, way: g.way, turn: g.turn, fitted: false };
      this.fits.set(d, { X, drawn: c.d, guess: c.o.y, inside, st: h.st });
      out.push(d);
    }
    const all = this.fitter.more(h, left, out, shell);
    for (const d of all) if (!this.fits.has(d)) {
      const at = list.find((q) => q.e === d.e)?.at ?? d.e.at;
      this.fits.set(d, { X, drawn: this.drawn(b, X, d.e, at), guess: d.out.y, inside: null, st: h.st });
    }
    const kept = this.kinds.paired(h, list, (e) => e, all);
    this.stats.paired += kept.length;
    return kept;
  }

  private polys(b: Building, X: Exterior) {
    return X.ids.map((id) => (id === b.id ? b : this.ctx.geo.buildings?.get(id))).flatMap((q): Polygon[] => (q?.polygon?.[0]?.length && q.kind !== 'canopy' ? [q.polygon] : []));
  }

  private no(why: string) { this.stats.why[why] = (this.stats.why[why] ?? 0) + 1; return false; }

  fit(d: Doorway, h?: Pick<Held, 'build'> | null): boolean {
    const F = this.fits.get(d)!, t0 = performance.now();
    try {
      const D = F.drawn;
      if (!this.ctx.physics || !stands(D.x + D.nx * 2, D.z + D.nz * 2)) return this.no('unloaded');
      if (d.way.guide) return this.fitter.fit(d, () => false, h) || this.no('guided');
      return this.fitNow(d, F, F.inside!, h);
    } catch (e) { console.warn('[inwalk] shell fit', e); return this.no('failed'); }
    finally { const ms = performance.now() - t0; this.stats.fitMs += ms; this.stats.worstMs = Math.max(this.stats.worstMs, ms); }
  }
  private fitNow(d: Doorway, F: Fitted, inside: Lane, h?: Pick<Held, 'build'> | null) {
    const ph = this.ctx.physics!, D = F.drawn, polys = this.polys(d.b, F.X);
    const S = streetOf(this.body, ph, F.X.tags, polys, { at: { x: D.x, y: F.guess, z: D.z }, nx: D.nx, nz: D.nz });
    const fits = (l: Lane | null) => !!l && (pairs(l.h, inside.h) || meets(l.h, inside.h));
    let o = landOutside(S, D, F.guess, d.width, inside.h);
    const key = keyOf(d.b.id, d.e);
    if (!fits(o) && this.seen.get(key)) {
      const plain = drawnFor(this.ctx, d.b, F.X, d.e), again = landOutside(S, plain, this.guess(plain, d.e), d.width, inside.h);
      if (fits(again)) { o = again; F.drawn = plain; this.seen.set(key, null); }
    }
    if (!o || !fits(o)) {
      const at = o?.h ?? { x: D.x, y: F.guess, z: D.z, nx: D.nx, nz: D.nz };
      const drawn = { face: { x: at.x, y: at.y, z: at.z, nx: at.nx, nz: at.nz, width: D.width }, given: !!o || D.y !== undefined, polys };
      return this.fitter.instead(d, F.st, drawn, inside.h, h) || this.no(o ? 'apart' : 'outside');
    }
    const g = new Guide(o, inside);
    d.out = o.h; d.in = inside.h; d.way = g.way; d.turn = g.turn; d.half = Math.max(o.half, inside.half); d.fitted = true;
    const why = this.fitter.rough(d, F.st, h);
    if (why) {
      const n: Doorway = { ...d };
      if (this.fitter.instead(n, F.st, { face: { x: o.h.x, y: o.h.y, z: o.h.z, nx: o.h.nx, nz: o.h.nz, width: D.width }, given: true, polys }, inside.h, h) && this.fitter.adopt(d, n, why)) return true;
    }
    this.stats.fitted++;
    return true;
  }

  shares(d: Doorway, t: Threshold) {
    const [nx, nz] = yawForward(t.e.yaw), y = doorY(t.e) ?? this.O.ground(t.at.x, t.at.z);
    return nx * d.out.nx + nz * d.out.nz > 0.9 && Math.abs(y - d.out.y) < 1;
  }

   
  before(d: Doorway, into: boolean) {
    this.crossing = null;
    const F = this.fits.get(d);
    if (!F) return;
    if (this.presence?.id !== d.b.id) { this.presence?.p.release(); this.presence = { id: d.b.id, p: new Presence(this.ctx, F.X) }; }
    if (into) this.presence.p.note(d.out);
    this.crossing = { d, into };
  }
  arrive() {
    const c = this.crossing;
    if (!c) return;
    this.crossing = null;
    try {
      const pr = this.presence!.p, was = pr.stats.mended + pr.stats.cleared;
      if (c.into) pr.hide(); else { pr.show(); this.body.underground = false; }
      this.stats.mended += pr.stats.mended + pr.stats.cleared - was;
      if (c.d.way.across) this.rescue(c.d, c.into);
    } catch (e) { console.warn('[inwalk] shell crossing', e); }
  }
  failed() { this.crossing = null; this.presence?.p.release(); this.presence = null; }

  private rescue(d: Doorway, into: boolean) {
    const b = this.body, g = d.way.across!, w = d.way, l = into ? g.in : g.out, e = into ? w.b : w.a, sg = into ? -1 : 1;
    const ok = (p: V3) => { const y = b.floorAt(p.x, p.y + 0.4, p.z, 0.9, FLOOR)?.y; return y !== undefined && (b.free(p.x, y, p.z, STILL) || b.free(p.x, y + 0.2, p.z, STILL)) ? y : undefined; };
    if (ok(e) !== undefined) return;
    for (const dr of [0.3, -0.3, 0.6, 1]) for (const ds of [0, 0.4, -0.4, 0.8, -0.8]) {
      const r = l.reach + dr, lean = l.lean + ds;
      if (r < 0.7) continue;
      const p = pointAt(l.h, sg * r, e.y, lean), y = ok(p);
      if (y === undefined) continue;
      const moved: Lane = { ...l, reach: r, lean, wide: 0.05, ...(!into && { floor: Array.from({ length: Math.ceil(r / STEP) + 1 }, (_, i) => l.h.y + (y - l.h.y) * Math.min(1, (i * STEP) / r)) }) };
      const n = into ? new Guide(g.out, moved) : new Guide(moved, g.in), { a, m, b: z, out, in: back, halfOut, halfIn, span } = n.way;
      Object.assign(g, n, { way: w });
      Object.assign(w, { a, m, b: z, out, in: back, halfOut, halfIn, span });
      d.turn = n.turn;
      this.stats.rescued++;
      return;
    }
  }

  drop() {
    const pr = this.presence?.p;
    if (!pr) return;
    this.presence = null;
    if (!this.O.inside) { pr.release(); return; }
    const off = this.ctx.events.on('interior:exit', () => { off(); pr.release(); });
  }
}
