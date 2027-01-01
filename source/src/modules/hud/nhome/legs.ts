import type { XZ } from '../../../core/data.ts';
import type { Ctx } from '../../../core/types.ts';
import { shownGoal } from '../peaceful-hud/block.ts';
import type { FloorLeg } from '../../indoorlife/api.ts';
import type { Route } from '../app.ts';
import type { HomeLegs } from './homelegs.ts';
import { cumulative, dist, isXZ, projectOnPath } from '../util.ts';

export interface Shown {
  slot: 'nav' | 'goal' | 'lead';
  color: string;
  at: XZ;
  way?: FloorLeg['way'];
  line(): XZ[];
  direct: false;
  path: readonly XZ[];
}

type HomeSpot = { at: XZ; home?: { id: string } };

export function rest(path: readonly XZ[], cum: number[], me: XZ, end: XZ): XZ[] {
  if (path.length < 2) return [];
  const hit = projectOnPath(path as XZ[], me, cum);
  const out: XZ[] = [me, ...(hit.off > 1.5 ? [hit.at] : []), ...path.slice(hit.seg + 1)];
  if (dist(out[out.length - 1], end) > 0.5 && dist(out[out.length - 1], end) < 6) out.push(end);
  return out;
}

export class IndoorLegs {
  on = false;
  list: Shown[] = [];
  private ctx: Ctx;
  private nav: Route;
  private goal: Route;
  private tint: (c: string | undefined, fallback: string) => string;
  private colors: { nav: string; goal: string };
  private cums = new WeakMap<readonly XZ[], number[]>();
  private sig = '';
  private wait = 0;
  private broken = false;
  private homes: () => readonly HomeSpot[];
  private house?: HomeLegs;

  constructor(ctx: Ctx, nav: Route, goal: Route, colors: { nav: string; goal: string }, tint: (c: string | undefined, f: string) => string, homes: () => readonly HomeSpot[] = () => [], house?: HomeLegs) {
    this.house = house;
    this.homes = homes;
    this.ctx = ctx; this.nav = nav; this.goal = goal; this.colors = colors; this.tint = tint;
  }

  update(dt: number, me: XZ): boolean {
    const S = this.ctx.services, life = S.indoorlife;
    if (this.broken || !S.interiors?.inside || !life?.legTo) return this.set(false, []);
    const A = S.activities, o = A?.objective, G = A?.indoorGuide, g = G?.guidance;
    const led = !!g && !!G?.place && isXZ(g.at) && !G.chosen && !o?.companyLead && !!this.goal.target && dist(this.goal.target, g.at) <= 2;
    const lead = !!g && !!G?.chosen && !o && isXZ(g.at);
    if (!this.nav.target && !this.goal.target && !lead) return this.set(false, []);
    const sig = `${this.nav.target}|${this.goal.target}|${S.interiors.inside.level}|${lead}|${!!o?.companyLead}`;
    if (sig === this.sig && (this.wait -= dt) > 0) return false;
    this.sig = sig;
    try {
      const house = life.active ? undefined : this.house;
      if (!life.active && !house?.active) return this.set(false, []);
      const out: Shown[] = [];
      let busy = false;
      const here = S.interiors.inside.level;
      const guided = (slot: Shown['slot'], color: string) => {
        const q = g!, l = G!.place.level;
        busy ||= !!q.pending;
        out.push(this.show(slot, color, q.at, q.path ?? [], me, q.here ? undefined : l === here ? { kind: 'door' } : { kind: 'stairs', up: l > here }));
      };
      const own = (slot: 'nav' | 'goal', to: XZ, level: number | null | undefined, color: string) => {
        const leg = house ? house.legTo(slot, to) : life.legTo!(to, level, slot);
        if (!leg) return;
        busy ||= !!leg.pending;
        if (leg.reading) return;
        out.push(this.show(slot, color, leg.at, leg.path, me, leg.way));
      };
      if (this.nav.target) { const [to, level] = house ? [this.nav.target, undefined] : this.homeward(this.nav.target); own('nav', to, level, this.colors.nav); }
      const c = this.goal.color || this.colors.goal;
      if (led) guided('goal', c);
      else if (this.goal.target) own('goal', this.goal.target, this.floorOf(this.goal.target), c);
      else if (lead) guided('lead', this.tint(G!.color, '#ff6a2b'));
      this.wait = busy ? 0 : 0.25;
      const was = this.list;
      return this.set(true, out) || was.length !== out.length || out.some((s, i) => s.path !== was[i].path || s.color !== was[i].color || dist(s.at, was[i].at) > 0.1);
    } catch (e) {
      console.warn('[hud] indoor route', e);
      this.broken = true;
      return this.set(false, []);
    }
  }

  private set(on: boolean, list: Shown[]) {
    const changed = on !== this.on || (!on && this.list.length > 0);
    this.on = on; this.list = list;
    if (!on) this.sig = '';
    return changed;
  }

  private show(slot: Shown['slot'], color: string, at: XZ, path: readonly XZ[], me: XZ, way: Shown['way']): Shown {
    let cum = this.cums.get(path);
    if (!cum) this.cums.set(path, (cum = cumulative(path as XZ[])));
    const c = cum, from = () => { const p = this.ctx.services.player?.position; return p ? ([p.x, p.z] as XZ) : me; };
    return { slot, color, at, way, path, direct: false, line: () => rest(path, c, from(), at) };
  }

  private floorOf(to: XZ): number | null | undefined {
    const S = this.ctx.services, o = shownGoal(S.activities), id = S.interiors.inside!.building?.id;
    if (!o) return undefined;
    if (o.companyLead && !o.buildingId) return null;
    if (o.buildingId && o.buildingId !== id) return null;
    if (Number.isFinite(o.level)) return o.level!;
    if (Number.isFinite(o.y)) {
      const f = S.interiors.floor, floors = (S.interiors.inside!.interior?.floors ?? []).filter(Boolean).sort((a, b) => a.y - b.y);
      const now = floors.find((q) => q.level === f?.level);
      if (f && now && (o.buildingId || this.ctx.geo.buildingAt(to[0], to[1])?.id === id)) {
        const y = o.y! - (f.floorY - now.y);
        return (floors.findLast((q) => q.y <= y + 0.8) ?? floors[0]).level;
      }
      return null;
    }
    if (o.companyLead) return o.buildingId ? S.interiors.inside!.level : undefined;
    if (/^Head outside\b/.test(o.text ?? '')) return null;
    if (/^Walk to the counter\b/.test(o.text ?? '')) return S.interiors.inside!.level;
    return o.buildingId ? S.interiors.inside!.level : undefined;
  }

  private homeward(to: XZ): [XZ, number | undefined] {
    const S = this.ctx.services, id = S.interiors.inside!.building?.id;
    const h = S.homes?.homes?.find((q) => q.buildingId === id && isXZ(q.spawn?.at) && (dist(q.spawn.at, to) < 3 || this.homes().some((s) => s.home?.id === q.id && dist(s.at, to) < 3)));
    if (!h) return [to, undefined];
    const u = S.interiors.reservedUnit?.(h.id);
    return [u?.door ?? h.spawn.at, u?.level ?? h.level ?? 0];
  }
}
