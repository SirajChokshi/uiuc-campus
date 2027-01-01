import type { V3 } from '../../../../core/physics.ts';
import type { Ctx } from '../../../../core/types.ts';
import type {} from '../../../interiors/api.ts';
import type { CastClient, CastGrip, Ped } from '../../../pedestrians/api.ts';
import type { Person } from '../api.ts';
import type { Install } from '../contract.ts';
import { Room } from './room.ts';
import { Way } from './seat.ts';

interface Held { p: Person; g: CastGrip; run: { phase: string; returns: boolean; trail?: number[] }; bowled?: boolean }
type Scuffles = CastClient & { all?: Map<Ped, Held>; byPed?: Map<Ped, { d: { seat: V3 | null } }> };

const open = new WeakMap<object, boolean>();
export function floorOf(ctx: Ctx) {
  const I = ctx.services.interiors, s = I?.inside;
  if (!s) return '';
  const g = I.floor?.group;
  if (g?.userData?.walked) {
    let o = open.get(g);
    if (o === undefined) open.set(g, (o = !I.heroInteriors?.some((h) => h.active)));
    if (o) return '';
  }
  return `${s.building?.id}|${s.level}`;
}

export const install: Install = (ctx, real) => {
  const ways = new Map<CastGrip, Way>();
  const kept = new Map<Person, { at: string; grace: number }>();
  let hooked: Scuffles | null = null;

  const take = (C: Scuffles, g: CastGrip) => {
    const had = ways.get(g);
    if (had) { had.again(); return; }
    const h = C.all?.get(g.ped), d = C.byPed?.get(g.ped)?.d;
    if (!h || !d?.seat || !g.seated || h.bowled || !h.run.returns || !ctx.physics?.raycast || !ctx.services.interiors?.inside) return;
    const me = ctx.services.player.position;
    if (Math.abs(g.home.y - me.y) > 1.5) return;
    const R = new Room(ctx.physics), others = real.near(g.home.x, g.home.z, 3).filter((q) => q !== h.p).map((q) => q.position);
    const by = R.beside(g.home, g.homeYaw, me, others);
    if (!by) return;
    d.seat = null;
    h.run.trail?.push(by.x, by.z);
    ways.set(g, new Way(h.p, g, R, by, () => h.run.phase));
  };

  const hook = () => {
    const C = (ctx.services.pedestrians?.brawls?.cast as { client?: Scuffles | null } | undefined)?.client;
    if (!C || C === hooked || typeof C.held !== 'function') return;
    hooked = C;
    const held = C.held.bind(C);
    C.held = (g, body) => {
      held(g, body);
      try { take(C, g); } catch (e) { console.warn('[real]', e); }
    };
  };
  hook();

  const sweep = (dt: number) => {
    if (!kept.size) {
      if (!ctx.services.interiors?.inside) return;
      let any = false;
      for (const p of real.people) if (p.body && (p.seized || p.released)) { any = true; break; }
      if (!any) return;
    }
    const now = floorOf(ctx);
    for (const [p, k] of kept) {
      if (!p.alive) kept.delete(p);
      else if (k.at !== now) {
        if (p.released) { kept.delete(p); p.banish?.(); } else if ((k.grace -= dt) < 0) kept.delete(p);
      } else if (!p.seized && !p.released) kept.delete(p);
    }
    if (now) for (const p of real.people) if (p.body && (p.seized || p.released) && !kept.has(p)) kept.set(p, { at: now, grace: 3 });
  };

  return {
    update(dt) {
      if (!hooked) hook();
      sweep(dt);
    },
    lateUpdate(dt) {
      if (!ways.size) return;
      for (const [g, w] of ways) if (w.live) w.draw(dt); else ways.delete(g);
    },
  };
};
