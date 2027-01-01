import type { XZ } from '../../../../core/data.ts';
import type { Ctx } from '../../../../core/types.ts';
import { footpaths, type Footpaths } from '../../footpath.ts';
import { dist, type Path } from '../../graph.ts';
import { DEEP, Drops, type CutShape, type Surround } from '../../ntrap/drops.ts';
import { attempt } from '../../packs/story/hooks.ts';
import { toPath } from '../../packs/story/rules.ts';
import type { Stage } from '../../packs/story/stage.ts';
import type { Sites } from '../../sites.ts';

const TALL = 0.9;
const EDGE = 2;
const COURTS: [string, number, number, number, number][] = [
  ['osm:way/137475336', -41, 269, 42, 350], ['osm:way/138484204', -240, -41, -225, -24],
  ['osm:way/49898804', 50, 144, 130, 161], ['osm:way/49898803', -35, 133, 33, 227],
];
const DUG = /^(pit|well|areaway|court|courtyard|stairs?|stairwell|steps|ramp)$/;

const shape = (id: string, polygon: XZ[]): CutShape => ({ id, kind: 'pit', polygon, y: 0, top: DEEP + 1 });
const pair = (v: unknown): v is number[] => Array.isArray(v) && Number.isFinite(v[0]) && Number.isFinite(v[1]);

function strips(id: string, line: XZ[], half: number): CutShape[] {
  const out: CutShape[] = [];
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1], b = line[i], l = dist(a, b);
    if (l < 0.1) continue;
    const ux = (b[0] - a[0]) / l, uz = (b[1] - a[1]) / l, e = Math.min(half, 1.5);
    const at = (p: XZ, f: number, s: number): XZ => [p[0] + ux * f - uz * s, p[1] + uz * f + ux * s];
    out.push(shape(id, [at(a, -e, -half), at(b, e, -half), at(b, e, half), at(a, -e, half)]));
  }
  return out;
}

export function declared(id: string, raw: unknown, ox: number, oz: number): CutShape[] {
  const out: CutShape[] = [], w = (p: number[]): XZ => [p[0] + ox, p[1] + oz];
  for (const c of [raw].flat() as Record<string, unknown>[]) {
    if (!c || typeof c !== 'object' || !DUG.test(String(c.kind)) || (typeof c.depth === 'number' && c.depth < TALL)) continue;
    const poly = Array.isArray(c.polygon) && Array.isArray((c.polygon[0] as unknown[])?.[0]) ? c.polygon[0] : c.polygon;
    if (Array.isArray(poly) && poly.length >= 3 && poly.every(pair)) out.push(shape(id, poly.map(w)));
    else if (Array.isArray(c.path) && c.path.every(pair)) out.push(...strips(id, c.path.map(w), (typeof c.width === 'number' ? c.width : 3) / 2));
  }
  return out;
}

function gather(S: Sites, ctx?: Ctx): CutShape[] {
  const out: CutShape[] = [];
  const ids = new Set((S.data.buildings ?? []).map((b) => b.id));
  for (const [id, x0, z0, x1, z1] of COURTS) if (ids.has(id)) out.push(shape(id, [[x0, z0], [x1, z0], [x1, z1], [x0, z1]]));
  for (const r of S.data.roads ?? []) {
    const rise = Math.abs(Number(r.tags?.rise) || 0);
    if (r.kind === 'steps' && rise >= 1.2) out.push(...strips(r.id, r.points, (r.width || 2) / 2 + 1));
  }
  const cuts = (ctx?.services?.world?.cuts?.list ?? []) as readonly (CutShape & { owner?: string })[];
  const opened = new Set<string>();
  for (const c of cuts) {
    if (c.owner) opened.add(c.owner);
    if (!c.covered && c.kind !== 'tunnel' && c.polygon?.length >= 3 && c.top - c.y >= TALL) out.push(shape(c.id, c.polygon));
  }
  for (const e of ctx?.assets?.entries?.values?.() ?? []) {
    const h = e.extra?.hero as { ground?: unknown; origin?: number[]; inset?: unknown } | undefined;
    if (h?.ground && !h.inset && pair(h.origin) && !opened.has(e.id)) out.push(...declared(e.id, h.ground, h.origin[0], h.origin[2]));
  }
  return out;
}

export class Footing {
  readonly holes: Drops;
  private S: Sites;
  private F?: Footpaths;
  private around: Surround;

  constructor(S: Sites, ctx?: Ctx, more: CutShape[] = []) {
    this.S = S;
    this.holes = new Drops([...(attempt(() => gather(S, ctx)) ?? []), ...more]);
    this.F = ctx ? attempt(() => footpaths(ctx, S)) : undefined;
    this.around = { ...S.surround, free: (p, m) => !S.blocked(p, m) && !this.holes.in(p, 1) };
  }

  bad(p: XZ, m = EDGE) { return this.holes.any && this.holes.in(p, m); }
  open(a: XZ, b: XZ) { return !this.holes.any || !this.holes.crosses(a, b, 0.8); }
  gap(p: XZ, r: number) { return this.holes.any ? this.holes.gap(p, r) : Infinity; }
  clear(a: XZ, b: XZ, r = 0.5) {
    if (!this.open(a, b) || this.bad(b)) return false;
    return this.built(a, b, r);
  }
  built(a: XZ, b: XZ, r = 0.5) {
    const F = this.F, d = dist(a, b), me = F?.here;
    if (!F?.live || d < 0.3 || (me && Math.hypot(me[0] - a[0], me[2] - a[1]) > 90)) return true;
    return attempt(() => {
      const y0 = F.ground(a[0], a[1]), y1 = F.ground(b[0], b[1]);
      if (Math.abs(y1 - y0) > 1.2 + d * 0.06) return false;
      return F.sweep(a, b, y0, y1, r) === Infinity && !F.touches(b[0], b[1], y1, r);
    }) ?? true;
  }

  past(line: XZ[]): XZ[] { return this.holes.along(line) ? this.holes.around(line, this.around) : line; }
  route(a: XZ, b: XZ): XZ[] {
    const line = attempt(() => this.F?.route(a, b, 80, 80)) ?? [a, b];
    return this.past(line);
  }
  reaches(a: XZ, b: XZ) {
    if (this.bad(b, 1) || this.bad(a, 0)) return false;
    if (this.clear(a, b, 0.35)) return true;
    const F = this.F, line = this.route(a, b);
    if (this.holes.along(line)) return false;
    let len = 0, worst = 0;
    for (let i = 1; i < line.length; i++) {
      const p = line[i - 1], q = line[i], d = dist(p, q);
      len += d;
      if (F?.live) for (let k = 0; k < d; k += 1.5) {
        const u = k / d, v = Math.min(1, (k + 1.5) / d);
        worst = Math.max(worst, Math.abs(F.ground(p[0] + (q[0] - p[0]) * v, p[1] + (q[1] - p[1]) * v) - F.ground(p[0] + (q[0] - p[0]) * u, p[1] + (q[1] - p[1]) * u)));
      }
    }
    return worst < 0.9 && len < dist(a, b) * 2 + 20;
  }
}

const known = new WeakMap<Sites, Footing>(), live = new WeakSet<Footing>();
export function footing(S: Sites, ctx?: Ctx): Footing {
  let f = known.get(S);
  if (!f || (ctx && !live.has(f))) { f = new Footing(S, ctx); known.set(S, f); if (ctx) live.add(f); }
  return f;
}
export const footingOf = (st: Stage) => footing(st.s.sites, st.ctx);

export function guardWalks(st: Stage) {
  const f = footingOf(st);
  if (!f.holes.any) return;
  const own = st.walkRoute.bind(st);
  st.walkRoute = (a: XZ, b: XZ): Path => {
    const p = own(a, b), line = p.points.map((q) => q.at);
    return f.holes.along(line) ? toPath(f.past(line), 2) : p;
  };
}

export class Stranded {
  private best = Infinity;
  private tried = 0;
  private all = 0;
  private patience: number;
  constructor(patience = 7) { this.patience = patience; }
  tick(dt: number, left: number, pushing: boolean) {
    this.all += dt;
    if (left < this.best - 1.5) { this.best = left; this.tried = 0; }
    else if (pushing) this.tried += dt;
    return left > 2.5 && (this.tried > this.patience || this.all > 75);
  }
}
