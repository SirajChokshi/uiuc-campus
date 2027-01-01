
import type { Ctx } from '../../../core/types.ts';
import { Pace } from '../hero-pace.ts';
import type { HeroSpec } from '../hero-spec.ts';
import { doorY } from '../threshold.ts';
import type { Crossing, Doorway, Part, PartMaker, WalkIn } from './walkin-api.ts';
import { host, movedAny, peers, recorded, riseAt, type Any } from './walkin-dh-cut2.ts';
import { adopt, refitting } from './walkin-dh-cut2-baked.ts';
import { Holding, cutOf } from './walkin-dh-cut2-ground.ts';
import { kept } from './walkin-dh-ground-hook.ts';
import { insideOf } from './walkin-survey-doors.ts';

type Gate = { x: number; y: number; z: number; nx: number; nz: number; hw: number; hh: number; deep: number; flight?: number };
let now: WalkIn | null = null, last: { c: Crossing; site: unknown; gate: Gate } | null = null;

export const using = {
  get c(): Crossing | null { return now?.now ?? null; },
  get gate(): Gate | null {
    const c = now?.now;
    if (!c) return null;
    const site = (now!.shell as Any)?.site ?? null;
    if (last?.c !== c || last.site !== site) last = { c, site, gate: withFlight(gateOf(now!, c), c.door) };
    return last.gate;
  },
};

function recordOf(ctx: Ctx, spec: HeroSpec, i: number): Record<string, unknown> | undefined {
  const list = (ctx.assets?.get?.(spec.id)?.extra?.interior as Any)?.exits;
  const valid = (Array.isArray(list) ? list : []).filter((x: Any) => Array.isArray(x?.at) && (x.at.length === 2 || x.at.length === 3) && x.at.every(Number.isFinite));
  return [...valid.filter((x: Any) => x.main === true), ...valid.filter((x: Any) => x.main !== true)][i];
}

export function join(ctx: Ctx, heroes: { get(id: string): { spec: HeroSpec } | undefined }) {
  const R = host.on?.reader, D = R?.doors();
  if (!R || !D) return false;
  adopt(D, (id) => { const s = heroes.get(id)?.spec; return s?.id === id ? s : undefined; }, (spec, exit) => {
    const i = spec.exits.findIndex((x) => x.id === exit);
    return i < 0 ? undefined : insideOf(spec, spec.exits[i], recordOf(ctx, spec, i)).y;
  }, (spec, exit, s) => {
    const P = peers.pair, x = spec.exits.find((q) => q.id === exit);
    if (!P || !x) return true;
    if (P.spotFor?.(spec, x)) return false;
    if (s.source === 'record' || !x.door) return true;
    const lends = P.lendsTo?.(ctx, spec, x, x.door);
    if (!lends) return true;
    const o = s.outside.at as [number, number];
    const front = s.source === 'storefront' ? (ctx.services.signage?.forBuilding?.(spec.b.id) ?? []).find((f: Any) => { const q = f.drawnDoor; return q && Math.hypot(q.at[0] - o[0], q.at[1] - o[1]) < 0.3; }) : undefined;
    return lends(o, front?.business);
  }, {
    stale: (id, exit) => !!peers.stoop?.staleAt?.(id, exit),
    lapsed: (spec, exit) => !!peers.state?.lapsedAt?.(spec, exit),
    cut: (spec, exit) => {
      const S = peers.cuts?.sunkOf?.(ctx.services?.world?.cuts, spec.b?.id), x = S && spec.exits.find((q) => q.id === exit);
      return x?.door && doorY(x.door) !== undefined ? S!.before(x.door.at, x.door.yaw) ?? S!.before(x.at.at, x.at.yaw) : undefined;
    },
  });
  return true;
}

function withFlight(g: Gate, d: Doorway): Gate {
  const f = recorded(d).flight;
  if (f?.risers.length) { const t = (f.risers[0].t + f.risers[f.risers.length - 1].t) / 2; g.flight = (f.x + f.nx * t - g.x) * g.nx + (f.z + f.nz * t - g.z) * g.nz; }
  return g;
}

function gateOf(w: WalkIn, c: Crossing): Gate {
  const s = (w.shell as Any)?.site, H = s?.fit?.door, f = s?.axes;
  if (H && f) {
    const m = (H.s0 + H.s1) / 2;
    return { x: f.x + f.nx * H.front - f.nz * m, y: f.y + (H.y0 + H.y1) / 2, z: f.z + f.nz * H.front + f.nx * m, nx: f.nx, nz: f.nz, hw: (H.s1 - H.s0) / 2, hh: (H.y1 - H.y0) / 2, deep: Math.max(0, H.front - H.back) };
  }
  const d = c.door;
  return { x: d.at.x, y: d.at.y + d.height / 2, z: d.at.z, nx: d.nx, nz: d.nz, hw: d.width / 2, hh: d.height / 2, deep: 0 };
}

const make: PartMaker = (w): Part | null => {
  const ctx = w.ctx;
  if (!host.on || ctx.config?.capture) return null;
  now = w; last = null;
  const E = peers.lapse?.elsewhere, C = host.on.solid;
  if (E) Object.assign(E, { here: peers.seen?.here, stands: C?.stands, find: C?.find });
  join(ctx, w.owner.heroes);
  const across = new Holding(ctx), stay = new Holding(ctx);
  let inside: HeroSpec | null = null, any = false;
  for (const h of w.owner.heroes.values()) if (movedAny(h.spec, true)) { any = true; break; }

  const jobs = new WeakMap<object, Promise<unknown>>();
  const ready = (d: Doorway): Promise<unknown> | undefined => {
    const R = host.on?.reader, D = R?.doors();
    if (!R || !D) return;
    if (!D.__moved) join(ctx, w.owner.heroes);
    const q = D.door(d);
    if (q?.fit && !q.moved && q.geo !== undefined && peers.foot && (riseAt(d, q.axes) || q.fit.door.front - q.fit.door.back > 0.01)) return D.faces(d.spec.id).catch(() => {});
    if (!q?.moved || q.moved.refit) return jobs.get(q);
    let j = jobs.get(q);
    if (!j) {
      const pace = new Pace();
      pace.quicken();
      jobs.set(q, (j = D.faces(d.spec.id).then((F: Any[]) => pace.run(refitting(R, F, q))).catch((e: unknown) => console.warn('[walkin] refit', e))));
    }
    return j;
  };
  const follow = () => {
    const now = (w.owner.hero as Any)?.spec ?? null;
    if (now === inside) return;
    inside = now;
    if (now) stay.visit(now); else stay.end();
  };
  const close = () => { across.end(); last = null; };

  ctx.events?.on?.('interior:enter', () => { if (any || kept.any) follow(); });
  ctx.events?.on?.('interior:exit', () => { if (inside) { inside = null; stay.end(); } });

  return {
    fitted(d) { void ready(d); return d; },
    readying(d) {
      if (any || kept.any) try { cutOf(ctx, d.spec); } catch (e) { console.warn('[walkin] ground', e); }
      return ready(d);
    },
    opened(c) {
      try { across.crossing(c.door); } catch (e) { console.warn('[walkin] ground', e); }
    },
    closed() { close(); },
    rest() { close(); },
  };
};
export default make;
