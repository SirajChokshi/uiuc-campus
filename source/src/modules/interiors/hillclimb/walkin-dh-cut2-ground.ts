
import type { Polygon, XZ } from '../../../core/data.ts';
import { yawForward } from '../../../core/geo.ts';
import { EVERYTHING } from '../../../core/intrusion.ts';
import type { Ctx } from '../../../core/types.ts';
import { dipped, openTerrain } from '../../player/body.ts';
import { carving, prisms, type Carve, type Prism } from '../carve.ts';
import { clearingOf } from '../clearing.ts';
import { inPoly, inRect, rCenter, rectOf } from '../geom.ts';
import { someOpen } from '../hero-open.ts';
import { fittingOf, shapeOf, type Fitting } from '../hero-site.ts';
import type { HeroExit, HeroSpec } from '../hero-spec.ts';
import { dips } from '../hollows.ts';
import { airyLevel, hostOf, keeps, obj } from '../intrusion-rules.ts';
import { normKind } from '../kinds.ts';
import { declared } from '../patio.ts';
import type { Doorway } from './walkin-api.ts';
import { LEVEL } from './walkin-dh.ts';
import { host, movedAny, peers, recorded, stats, type Any } from './walkin-dh-cut2.ts';
import { kept, keptFor, type Keep } from './walkin-dh-ground-hook.ts';

export interface Cut { all: Carve | null; out: Carve | null;   own: boolean;   also?: Carve }

const UNDER = 0.3, WALL = 0.2, NONE: Cut = { all: null, out: null, own: false };
const BARE = { clear: [], hollows: [], dips: [], wells: [] } as unknown as Fitting;

export function heightOf(ctx: Ctx) {
  const W = ctx.services?.world;
  return (x: number, z: number) => { const g = ctx.geo.height(x, z), w = W?.groundY?.(x, z) ?? g; return w > g + 1.5 || !Number.isFinite(w) ? g : Math.max(g, w); };
}

export function dig(spec: HeroSpec, F: Fitting, asks: readonly Keep[], ground: (x: number, z: number) => number, raw: unknown): Cut {
  const whole = asks.some((k) => !k.only), deep = Math.max(0, ...asks.map((k) => (Number.isFinite(k.deep) ? k.deep! : 0)));
  const mine: Prism[] = [], outer: Prism[] = [], s = obj(raw), said = declared(raw), who = hostOf(spec.b, spec.layout.kind);
  const levels = new Map((Array.isArray(s.levels) ? s.levels.map(obj) : []).map((l) => [l.level, l]));
  if (whole) for (const r of dips(spec, (x, z) => ground(x, z) + deep)) {
    const l = spec.levels.find((q) => q.level === r.level);
    if (!l || F.clear.includes(l) || (F.dips.includes(r) && !deep) || !someOpen(l) || airyLevel(levels.get(l.level), l.name) || said.get(r.room.id) === 'open') continue;
    if (keeps(r.room, normKind(r.room.kind, spec.layout.kind), who) === EVERYTHING) continue;
    mine.push(...prisms(r.room.polygon, Math.min(r.y, r.spot.y) - deep - UNDER, r.y + Math.min(Math.max(r.h, 2), 6), WALL));
  }
  for (const k of asks) for (const h of k.more ?? []) {
    const poly: Polygon | null = shapeOf(h.outline);
    if (!poly || !Number.isFinite(h.y)) continue;
    const P = prisms(poly, h.y - UNDER, Number.isFinite(h.top) && h.top! > h.y ? h.top! : h.y + 3), [cx, cz] = rCenter(rectOf(poly[0]));
    mine.push(...P);
    if (!indoors(spec, cx, h.y, cz)) outer.push(...P);
  }
  if (!mine.length) return NONE;
  return { all: carving(mine), out: carving(outer), own: true };
}

function indoors(spec: HeroSpec, x: number, y: number, z: number) {
  let near: HeroExit | null = null, low = 4;
  for (const e of spec.exits) { const g = Math.hypot(e.at.at[0] - x, e.at.at[1] - z); if (g < low && Math.abs(e.at.y - y) < 2) { low = g; near = e; } }
  if (near) { const [nx, nz] = yawForward(near.at.yaw); return (x - near.at.at[0]) * nx + (z - near.at.at[1]) * nz < 0; }
  return spec.levels.some((l) => l.rooms.some((r) => y > r.y - 2.5 && y < r.y + r.h && inRect(r.box, x, z) && inPoly(r.room.polygon, x, z)));
}

const known = new WeakMap<HeroSpec, { v: number; y: number; c: Cut }>();

export function cutOf(ctx: Ctx, spec: HeroSpec): Cut {
  const F = fittingOf(spec);
  if (peers.slot?.lower.of && peers.ground?.dugOf) {
    const dug = kept.any ? peers.ground.dugOf(spec) : null;
    if (dug) return { all: dug.C, out: dug.out && carving(dug.out.prisms.filter((q) => { const [x, z] = rCenter(q.box); return !indoors(spec, x, q.lo + UNDER, z); })), own: false };
    return movedAny(spec, true) && F ? { all: clearingOf(spec, F), out: null, own: false } : NONE;
  }
  const asks = keptFor(spec, spec.id);
  if (!asks.length && !movedAny(spec, true)) return NONE;
  const had = known.get(spec);
  if (had && had.v === kept.version && had.y === spec.origin[1]) return had.c;
  let c = NONE;
  try {
    c = dig(spec, F ?? BARE, asks.length ? asks : [{}], heightOf(ctx), ctx.assets?.get?.(spec.id)?.extra?.interior);
    const theirs = F ? clearingOf(spec, F) : null;
    if (theirs) c = { ...c, also: theirs };
  } catch (e) { console.warn('[walkin] ground', e); }
  known.set(spec, { v: kept.version, y: spec.origin[1], c });
  return c;
}

export function pitsOf(ctx: Ctx, spec: HeroSpec, own: readonly Prism[] | undefined): readonly Prism[] {
  const c = host.on ? cutOf(ctx, spec) : NONE;
  if (!c.all) return own ?? [];
  return c.own ? [...(own ?? []), ...c.all.prisms] : c.all.prisms;
}

export function wellOf(d: Doorway, ground: (x: number, z: number) => number): Carve | null {
  const f = recorded(d).flight;
  if (!f?.risers.length || f.inY > f.outY - LEVEL) return null;
  const far = Math.max(...f.risers.map((r) => r.t));
  if (far < 0.2) return null;
  const at = (t: number, s: number): XZ => [f.x + f.nx * t - f.nz * s, f.z + f.nz * t + f.nx * s], h = f.width / 2;
  if (!(ground(...at(far / 2, 0)) > f.inY + LEVEL)) return null;
  return carving(prisms([[at(-0.1, -h), at(far, -h), at(far, h), at(-0.1, h)]], f.inY - UNDER, f.outY + 0.5));
}

export class Holding {
  private offs: (() => void)[] = [];
  private ctx: Ctx;
  constructor(ctx: Ctx) { this.ctx = ctx; }

  private take(C: Carve | null, outside: boolean) {
    const off = C && host.on?.clear?.(C, outside);
    if (off) { this.offs.push(off); stats.cleared++; }
  }
  crossing(d: Doorway) {
    this.end();
    if (!host.on?.clear) return;
    const c = cutOf(this.ctx, d.spec);
    this.take(c.all, false);
    this.take(c.also ?? null, false);
    this.take(c.out ?? (this.ctx.geo ? wellOf(d, heightOf(this.ctx)) : null), true);
  }
  visit(spec: HeroSpec) {
    this.end();
    if (!host.on?.clear) return;
    const c = cutOf(this.ctx, spec), C = c.all;
    if (!c.own || !C) return;
    this.take(C, false);
    const ph = this.ctx.physics as Any;
    if (!ph) return;
    const was = dipped.get(ph), mine = (x: number, y: number, z: number) => !!was?.(x, y, z) || C.prisms.some((q) => y < q.hi && y > q.lo - 0.5 && inRect(q.box, x, z, 0.5));
    dipped.set(ph, mine);
    const fresh = !openTerrain.has(ph);
    if (fresh) openTerrain.add(ph);
    this.offs.push(() => { if (dipped.get(ph) === mine) { if (was) dipped.set(ph, was); else dipped.delete(ph); } if (fresh) openTerrain.delete(ph); });
  }
  get held() { return this.offs.length > 0; }
  end() { for (const f of this.offs.splice(0)) f(); }
}
