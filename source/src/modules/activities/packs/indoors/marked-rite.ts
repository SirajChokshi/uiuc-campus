import { ownerOf } from '../../../interiors/climb/wing-spec.ts';
import { levelOff } from '../../../interiors/hillclimb/walkin-dh-seat2-hook.ts';
import type { XZ } from '../../../../core/data.ts';
import { yawForward } from '../../../../core/geo.ts';
import type { Ctx } from '../../../../core/types.ts';
import type { AnchorPlace } from '../../../indoorlife/api.ts';
import type { HeroInteriorSpec } from '../../../interiors/api.ts';
import { dist } from '../../graph.ts';

type Mark = NonNullable<HeroInteriorSpec['interactions']>[number] & { target?: string; radius?: number };
const KINDS = /^(rite|ritual|tradition|custom)$/;
const REACH_Y = 1.5;
const words = (s = '') => new Set(s.toLowerCase().match(/[a-z]{3,}/g)?.filter((w) => !/^(rub|rubbing|for|luck|the)$/.test(w)));

export function markedRite(spec: HeroInteriorSpec | undefined, origin: number[], rite: { id: string; name: string; act: string }): AnchorPlace | null {
  const [ox, oy, oz] = origin;
  const marks = ((spec?.interactions ?? []) as Mark[]).filter((m) => KINDS.test(m?.kind) && Array.isArray(m.at));
  const said = words(`${rite.name} ${rite.act}`);
  const fit = marks.map((m) => ({ m, n: m.target ? +[rite.id, rite.name].includes(m.target) * 100 : [...words(m.label)].filter((w) => said.has(w)).length })).sort((a, b) => b.n - a.n)[0];
  const m = fit?.n ? fit.m : marks.length === 1 && !marks[0].target ? marks[0] : null;
  if (!m) return null;
  const tall = m.at.length === 3, at: XZ = [m.at[0] + ox, m.at[m.at.length - 1] + oz];
  const dy = tall ? m.at[1] : m.y, levels = (spec!.levels ?? []).slice().sort((a, b) => a.y - b.y);
  const lv = levels.find((l) => l.level === m.level) ?? (dy !== undefined ? levels.findLast((l) => l.y <= dy + 0.6) ?? levels[0] : levels.find((l) => l.level === 0) ?? levels[0]);
  const level = m.level ?? lv?.level ?? 0, yaw = m.yaw ?? 0, [fx, fz] = yawForward(yaw);
  const p: AnchorPlace = { level, floor: lv?.name ?? '', roomId: m.roomId ?? '', room: '', near: at,
    spot: { at, y: oy + (dy ?? lv?.y ?? 0) + levelOff(origin, level), yaw, look: [at[0] + fx, at[1] + fz], radius: Math.min(8, Math.max(0.8, m.radius ?? 2.5)) } };
  owners.set(p, { level, at, ...ownerOf(m as unknown as Record<string, unknown>) });
  return p;
}
const owners = new WeakMap<AnchorPlace, { level: number; at: XZ; part?: string; room?: string }>();

export const atMark = (p: AnchorPlace, me: { x: number; y: number; z: number }) => dist([me.x, me.z], p.spot!.at) <= p.spot!.radius && Math.abs(me.y - p.spot!.y) < REACH_Y;

export class MarkedRites {
  private ctx: Ctx;
  private seen = new Map<string, AnchorPlace | null>();
  private of: unknown = null;
  constructor(ctx: Ctx) { this.ctx = ctx; }
  find(rite: { id: string; name: string; act: string }) {
    const now = this.ctx.services.interiors?.inside?.interior ?? null;
    if (now !== this.of) { this.of = now; this.seen.clear(); }
    let p = this.seen.get(rite.id);
    if (p === undefined) {
      const h = this.ctx.services.interiors?.heroInteriors?.find((q) => q.active);
      this.seen.set(rite.id, (p = h ? markedRite(this.ctx.assets?.get(h.id)?.extra?.interior as HeroInteriorSpec | undefined, h.origin, rite) : null));
    }
    return p;
  }
  loaded(p: AnchorPlace) {
    const o = owners.get(p), s = this.ctx.services.interiors?.authoredSurvey;
    return !o || !s?.loaded || s.loaded(o);
  }
}
