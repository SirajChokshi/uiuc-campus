import type { Building } from '../core/data.ts';
import type { Ctx } from '../core/types.ts';
import type { Any } from './api.ts';



export interface Seen {
  building: Building;
  ids: Set<string>;
  survey: Any | null;
  level: number;
  real: boolean;
}

const G = globalThis as Any;
export const doorway = (): Any | null => G.__door?.view ?? null;

export class Side {
  now: Seen | null = null;
  private ctx: Ctx;
  private key: Any[] = [];
  private ahead: { of: Any; seen: Seen | null } | null = null;

  constructor(ctx: Ctx) { this.ctx = ctx; }

  follow(): Seen | null {
    const S: Any = this.ctx.services, st = S.interiors?.inside ?? null, v = doorway(), gone: Set<string> | undefined = G.__inside?.hidden;
    const shell = !!S.env?.host?.state?.shell, n = gone?.size ?? 0;
    if (!st && !v && !this.now) { if (this.key.length) this.key = []; this.ahead = null; return null; }
    const k = this.key;
    if (k[0] === st && k[1] === v && k[2] === n && k[3] === shell && k[4] === st?.level) return this.now;
    this.key = [st, v, n, shell, st?.level];
    if (!v) this.ahead = null;
    const ids = new Set<string>(gone ?? []);
    if (st?.building && (!v || !gone || gone.has(st.building.id))) {
      ids.add(st.building.id);
      const A = S.interiors.authoredSurvey;
      return (this.now = { building: st.building, ids, survey: A?.inside && shell ? A : null, level: st.level, real: true });
    }
    if (!v || !ids.size) return (this.now = null);
    const was = this.now;
    if (was && ids.has(was.building.id)) return (this.now = { ...was, ids, real: false });
    const s = (this.ahead && this.ahead.of === v && this.ahead.seen) || this.before(v);
    this.ahead = { of: v, seen: s };
    if (s && ids.has(s.building.id)) return (this.now = { ...s, ids });
    const b = this.ctx.geo.buildings.get(ids.values().next().value!);
    return (this.now = b ? { building: b, ids, survey: null, level: 0, real: false } : null);
  }

  lit(): Seen | null {
    if (this.now) return this.now;
    const v = doorway();
    if (!v?.spec?.occupy) return null;
    const s = (this.ahead && this.ahead.of === v && this.ahead.seen) || this.before(v);
    this.ahead = { of: v, seen: s };
    return s;
  }

  private before(v: Any): Seen | null {
    const s = v.spec ?? {}, L = G.__doorlight, o = s.occupy && s.occupy !== true ? s.occupy : null;
    let p = o;
    if (!p && typeof L?.placeOf === 'function') {
      const g = s.openings?.[0], d = (g?.deep ?? 0) + 0.6, at = g ? { x: g.x - g.nx * d, y: g.y - g.hh, z: g.z - g.nz * d } : undefined;
      for (const r of [...[s.interior ?? []].flat(), s.carve?.building]) if (r && (p = L.placeOf(r, at))) break;
    }
    if (!p?.inside?.building) return null;
    const casts = !!this.ctx.renderer.shadowMap?.enabled;
    return { building: p.inside.building, ids: new Set(), survey: casts ? p.authoredSurvey ?? p.survey ?? null : null, level: p.inside.level, real: false };
  }
}
