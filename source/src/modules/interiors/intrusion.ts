
import type { AssetEntry } from '../../core/assets.ts';
import type { Business } from '../../core/data.ts';
import { EVERYTHING, intrusionOf, type Cell, type Intrusion } from '../../core/intrusion.ts';
import type { Ctx } from '../../core/types.ts';
import { crosses } from './ewperf/cause-seat-clear.ts';
import { clearBasement } from './fix/partywalls-basement.ts';
import type { HeroSpec } from './hero-spec.ts';
import type { Interiors } from './index.ts';
import { wellsOf } from './climb/sidegrade-well.ts';
import { beyondSide, bothSides, bothTurn } from './climb/walkstair-both.ts';
import { walksOf } from './climb/walkstair-spec.ts';
import { rPoly } from './geom.ts';
import { airyLevel, hostOf, keeps, obj, type Host } from './intrusion-rules.ts';
import { normKind } from './kinds.ts';
import { KeptClear } from './intrusion-keep.ts';
import { declared } from './patio.ts';
import type { Plan } from './plan.ts';

type Open = { live: Interiors['live']; hero: Interiors['hero']; tenants: Interiors['tenants']; heroes?: Map<string, NonNullable<Interiors['hero']>> };

const any = (cells: Cell[]) => (cells.some((c) => c.keeps !== EVERYTHING) ? cells : []);

export function floorCells(plan: Pick<Plan, 'rooms' | 'frame'>, y: number, host: Host): Cell[] {
  return any(plan.rooms.filter((r) => r.poly?.[0]?.length > 2).map((r) => ({ polygon: plan.frame.polyToWorld(r.poly), bottom: y, top: y + Math.max(2, r.h), keeps: keeps(r.src, r.kind, host) })).sort((a, b) => +!!b.keeps - +!!a.keeps));
}

export function heroCells(spec: HeroSpec, raw: unknown, host: Host): Cell[] {
  const s = obj(raw), list = (v: unknown) => (Array.isArray(v) ? v.map(obj) : []);
  const open = declared(raw), levels = new Map(list(s.levels).map((l) => [l.level, l])), rooms = new Map(list(s.rooms).map((r) => [String(r.id), r]));
  const cells: Cell[] = [];
  for (const l of spec.levels) {
    const airy = airyLevel(levels.get(l.level), l.name);
    for (const r of l.rooms) {
      const q = rooms.get(r.room.id) ?? {}, sky = airy || open.get(r.room.id) === 'open' || q.openAir === true || q.outdoor === true || q.open_air === true;
      const floor = Math.min(r.y, r.spot.y);
      cells.push({ polygon: r.room.polygon, bottom: floor, top: r.y + Math.max(2, r.h), keeps: sky ? EVERYTHING : keeps(r.room, normKind(r.room.kind, spec.layout.kind), host) });
    }
  }
  for (const w of walksOf(spec)) cells.push({ polygon: [w.well], bottom: Math.min(w.y, w.hop.at.y), top: Math.max(w.y, w.hop.at.y) + w.height });
  return any(cells);
}

const authored = new WeakMap<HeroSpec, Cell[]>();

export class Guard {
  private ctx: Ctx;
  private I: Open;
  private G: Intrusion;
  private of: object | null = null;
  private turn = 0;

  private clear: KeptClear<NonNullable<Open['hero']>>;

  constructor(ctx: Ctx, svc: Interiors) {
    this.ctx = ctx; this.I = svc as unknown as Open; this.G = intrusionOf(ctx);
    this.clear = new KeptClear(ctx, this.G, () => this.I.hero, () => (this.I.live ? this.I.heroes?.values() : undefined), (h) => this.cellsOf(h));
    ctx.events.on('interior:exit', () => this.sync());
    ctx.events.on('interior:enter', () => this.sync());
    ctx.events.on('interior:floor', () => this.sync());
    const sync = this.sync.bind(this), tick = this.tick.bind(this);
    this.sync = () => { sync(); this.clear.sync(); };
    this.tick = (dt) => { tick(dt); this.clear.tick(dt); };
  }

  private cellsOf(h: NonNullable<Open['hero']>) {
    const spec = h.spec;
    let c = authored.get(spec);
    if (!c) authored.set(spec, (c = heroCells(spec, (h as unknown as { e: AssetEntry }).e?.extra?.interior, hostOf(spec.b, spec.layout.kind, this.I.tenants.get(spec.b.id) ?? []))));
    return c;
  }

  sync() {
    const { live, hero } = this.I, of = hero ?? live ?? null;
    if (of === this.of && this.turn === bothTurn()) return;
    this.of = of; this.turn = bothTurn();
    try {
      const tenants = (id: string): Business[] => this.I.tenants.get(id) ?? [];
      const both = of ? bothSides() : null, a = hero ?? both?.hero, g = live ?? both?.live;
      let cells: Cell[] = [], own: Cell[] = [];
      if (a) {
        const spec = a.spec;
        let c = authored.get(spec);
        if (!c) authored.set(spec, (c = heroCells(spec, (a as unknown as { e: AssetEntry }).e?.extra?.interior, hostOf(spec.b, spec.layout.kind, tenants(spec.b.id)))));
        cells = own = c;
      }
      if (g && (!hero || both)) {
        const L = g.R.L;
        if (live) clearBasement(this.ctx, live);
        cells = floorCells(g.plan, g.y, hostOf(g.R.b, L.kind, tenants(g.R.b.id)));
        if (crosses(g.plan.floor)) cells = g.plan.rooms.filter((r) => r.poly?.[0]?.length > 2).map((r) => ({ polygon: g.plan.frame.polyToWorld(r.poly), bottom: g.y, top: g.y + Math.max(2, r.h) }));
        if (wellsOf(g.plan).length) cells = [...cells, ...wellsOf(g.plan).filter((w) => w.drop > 0).flatMap((w) => w.legs.map((l) => ({ polygon: g.plan.frame.polyToWorld(rPoly(l)), bottom: g.y - w.drop, top: g.y + 2 })))];
        if (both?.also) cells = [...cells, ...floorCells(both.also.plan, both.also.y, hostOf(g.R.b, L.kind, tenants(g.R.b.id)))];
        const far = live ? beyondSide() : null;
        if (far) {
          const farCells = (n: typeof far.live) => (crosses(n.plan.floor) ? n.plan.rooms.filter((r) => r.poly?.[0]?.length > 2).map((r) => ({ polygon: n.plan.frame.polyToWorld(r.poly), bottom: n.y, top: n.y + Math.max(2, r.h) })) : floorCells(n.plan, n.y, hostOf(n.R.b, n.R.L.kind, tenants(n.R.b.id))));
          cells = ([...cells, ...farCells(far.live), ...(far.also ? farCells(far.also) : []), ...far.wells.map((w) => ({ polygon: w.poly, bottom: w.lo, top: w.hi }))] as Cell[]).sort((m, k) => +!!k.keeps - +!!m.keeps);
        }
        if (both) cells = [...own, ...cells].sort((m, n) => +!!n.keeps - +!!m.keeps);
      }
      this.G.set(cells);
    } catch (e) { console.warn('[interiors] could not clear the rooms', e); }
  }

  tick(dt: number) {
    if ((this.I.hero ?? this.I.live ?? null) !== this.of || this.turn !== bothTurn()) this.sync();
    this.G.tick(dt);
  }
}
