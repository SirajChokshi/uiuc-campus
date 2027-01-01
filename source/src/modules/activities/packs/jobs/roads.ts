import type { Building, Road, XZ } from '../../../../core/data.ts';
import { yawFromDir } from '../../../../core/geo.ts';
import { dist, Path } from '../../graph.ts';
import { SOLEMN } from '../../landmarks.ts';
import { kit } from '../../plan.ts';
import { pinned } from '../../play-popin/realstart.ts';
import { isCarRoad, pick, type Site, type Sites } from '../../sites.ts';

export type Rng = () => number;

export interface Stop { lane: XZ; center: XZ; curb: XZ; yaw: number; name: string; oneway: boolean; width: number; leg: number }

export const at = (p: { x: number; z: number }): XZ => [p.x, p.z];
export const off = (p: XZ, dx: number, dz: number, d: number): XZ => [p[0] + dx * d, p[1] + dz * d];
export const local = (p: XZ, yaw: number, fwd: number, right = 0): XZ => {
  const s = Math.sin(yaw), c = Math.cos(yaw);
  return [p[0] - s * fwd + c * right, p[1] - c * fwd - s * right];
};
const street = (r: Road) => isCarRoad(r) && r.kind !== 'service' && !r.bridge && r.points.length > 1;

const HOME = /hall|apartments?|lofts?|residences?|commons|court|flats|suites|manor|village|dorm/i;
const GREEK = /fraternity|sorority|\b(alpha|beta|gamma|delta|epsilon|zeta|eta|theta|iota|kappa|lambda|sigma|omega|psi|phi|chi|tau)\b/i;
const AVOID = /cemeter|graveyard|burial|infant|yingying|children|child care|childcare|daycare|preschool|nursery|elementary|middle school|boys & girls|funeral|hospice|cancer|oncology|planned parenthood|memorial( garden)?$|in memory|remembrance|rehab|counseling|crisis/i;

export class Roads {
  sites: Sites;
  private solemn: XZ[];
  private shopsIn: Set<string>;
  router?: (a: XZ, b: XZ) => XZ[];
  constructor(sites: Sites) {
    this.sites = sites;
    const d = sites.data;
    this.shopsIn = new Set((d.businesses ?? []).map((b) => b?.buildingId).filter((id): id is string => !!id));
    this.solemn = [
      ...(d.places ?? []).filter((p) => p.at && (AVOID.test(p.name ?? '') || SOLEMN.test(p.name ?? ''))).map((p) => p.at),
      ...(d.props ?? []).filter((p) => p.at && p.name && (AVOID.test(p.name) || SOLEMN.test(p.name))).map((p) => p.at),
    ];
  }

  get usable() { return !this.sites.graph('car').empty; }

  origin(p: XZ, toward?: XZ): Stop | null {
    const held = pinned(this);
    if (held) return held;
    const c = this.curbNear(p, 400, 1);
    if (!c) return null;
    if (toward && !c.oneway) {
      const lead = this.sites.graph('legal').route(c.lane, toward)?.sample(40).at ?? toward;
      if ((lead[0] - c.lane[0]) * -Math.sin(c.yaw) + (lead[1] - c.lane[1]) * -Math.cos(c.yaw) < -5) {
        c.lane = [c.center[0] * 2 - c.lane[0], c.center[1] * 2 - c.lane[1]]; c.yaw += Math.PI;
      }
    }
    return c;
  }

  private curbNear(p: XZ, r: number, tries: number): Stop | null {
    const g = this.sites.graph('car');
    if (g.empty) return null;
    const hits = this.sites.geo.roadsNear(p[0], p[1], r, street).sort((a, b) => a.dist + (a.road.width < 7 ? 60 : 0) - b.dist - (b.road.width < 7 ? 60 : 0));
    let n = 0;
    for (const h of hits) {
      if (n++ > 6 * tries) break;
      const i = g.nearest([h.x, h.z]);
      if (i < 0) return null;
      const node = g.nodes[i].at;
      if (dist(node, [h.x, h.z]) > 160) continue;
      const s = this.shape(h.road, h.seg, [h.x, h.z], p) ?? this.shape(h.road, h.seg, [h.x, h.z], p, true);
      if (s) return s;
    }
    const c = this.sites.curb(p, r);
    return c ? { lane: c.lane, center: c.center, curb: c.curb, yaw: c.yaw, name: c.street || 'the roadside', oneway: c.oneway, width: 8, leg: 0 } : null;
  }

  private shape(road: Road, seg: number, p: XZ, toward: XZ, lax = false): Stop | null {
    const path = new Path(road.points.map((q) => ({ at: q, width: road.width })));
    const L = path.length;
    if (L < (lax ? 12 : 40)) return null;
    let s = path.project(p, path.s[seg], path.s[seg + 1] ?? L).s;
    const m = Math.min(24, L / 2);
    s = Math.min(Math.max(s, m), L - m);
    const q = path.sample(s), a = path.sample(s - 10), b = path.sample(s + 10);
    if (!lax && a.dx * b.dx + a.dz * b.dz < 0.9) return null;
    const flip = !road.oneway && (toward[0] - q.at[0]) * -q.dz + (toward[1] - q.at[1]) * q.dx < 0;
    const dx = flip ? -q.dx : q.dx, dz = flip ? -q.dz : q.dz;
    const lane = off(q.at, -dz, dx, road.width / (road.oneway ? 8 : 4));
    let curb: XZ | null = null;
    for (const side of [1, -1]) for (const [f, r] of [[0, 2.2], [4, 2.2], [-4, 2.2], [0, 4], [8, 3], [-8, 3]]) {
      if (curb) break;
      const c = off(off(q.at, dx, dz, f), -dz * side, dx * side, road.width / 2 + r);
      if (!this.sites.blocked(c, 0.7) && !this.sites.onRoadway(c)) curb = c;
    }
    if (!curb) { if (!lax) return null; curb = off(q.at, -dz, dx, road.width / 2 - 0.6); }
    if (!this.sites.within(lane) || this.solemn.some((o) => dist(o, q.at) < 60)) return null;
    return { lane, center: q.at, curb, yaw: yawFromDir(dx, dz), name: road.name || this.sites.streetAt(q.at) || 'the roadside', oneway: !!road.oneway, width: road.width, leg: 0 };
  }

  stopAt(p: XZ, r = 120): Stop | null {
    const hits = this.sites.geo.roadsNear(p[0], p[1], r, street).sort((a, b) => a.dist + (a.road.width < 7 ? 30 : 0) - b.dist - (b.road.width < 7 ? 30 : 0));
    for (const h of hits.slice(0, 4)) { const s = this.shape(h.road, h.seg, [h.x, h.z], p); if (s) return s; }
    return null;
  }

  verge(center: XZ, yaw: number, width: number, side: number, margin = 1.5): XZ | null {
    for (const extra of [3, 4.5, 6.5, 9]) {
      const c = local(center, yaw, 0, side * (width / 2 + extra));
      if (!this.sites.blocked(c, margin) && !this.sites.onRoadway(c) && !this.sites.fenced(center, c)) return c;
    }
    return null;
  }

  clearOfSorrow(p: XZ) {
    if (this.solemn.some((o) => Math.abs(o[0] - p[0]) < 80 && dist(o, p) < 80)) return false;
    return !this.sites.geo.buildingsNear(p[0], p[1], 60).some((b) => b.kind === 'religious' || b.kind === 'hospital' || AVOID.test(b.name ?? ''));
  }

  drive(a: XZ, b: XZ) {
    const d = dist(a, b);
    let pts: XZ[] = [];
    if (this.router && d >= 20) try { pts = this.router(a, b); } catch { pts = []; }
    if (pts.length < 2) return kit.along(this.sites, 'legal', a, b);
    let len = dist(a, pts[0]) + dist(pts[pts.length - 1], b);
    for (let i = 1; i < pts.length; i++) len += dist(pts[i - 1], pts[i]);
    return Math.max(d, len);
  }

  length(a: XZ, b: XZ, rough = false) {
    const d = dist(a, b);
    let pts: XZ[] = [];
    if (!rough && this.router) try { pts = this.router(a, b); } catch { pts = []; }
    if (pts.length < 2) return kit.along(this.sites, 'legal', a, b, rough || d < 20);
    let len = dist(a, pts[0]) + dist(pts[pts.length - 1], b);
    for (let i = 1; i < pts.length; i++) len += dist(pts[i - 1], pts[i]);
    return Math.min(Math.max(d, len), d * 3 + 150);
  }

  find(from: XZ, near: number, far: number, rng: Rng, o: { avoid?: XZ[]; kinds?: RegExp; anchor?: XZ; accept?: (s: Stop) => boolean; rough?: boolean; homes?: boolean } = {}): Stop | null {
    const sites = this.sites, g = sites.graph('car'), avoid = o.avoid ?? [];
    if (g.empty) return null;
    const start = g.nearest(from);
    if (start < 0) return null;
    const tree = g.tree(start, far * 1.6 + 200);
    const nodes = [...tree.len.entries()];
    const fresh = (p: XZ) => avoid.every((a) => dist(a, p) > Math.min(70, near * 0.5));
    const finish = (s: Stop): Stop | null => {
      if (!fresh(s.lane) || (o.accept && !o.accept(s))) return null;
      s.leg = o.rough ? Math.max(dist(from, s.lane), tree.len.get(g.nearest(s.center)) ?? dist(from, s.center) * 1.4) : this.length(from, s.center);
      return s;
    };
    if (o.kinds) {
      const want = (s: Site) => !AVOID.test(s.name) && fresh(s.at) && sites.inBounds(s.at, 40);
      const fits = (b: Building) => !AVOID.test(b.name ?? '') && !/^\d+[\s-]|annex|#|storage|utility|connector|FSI|koinonia|newman|hillel|chabad/i.test(b.name ?? '') && !this.shopsIn.has(b.id) && !GREEK.test(b.name ?? '')
        && (!o.homes || b.kind === 'dorm' || HOME.test(b.name ?? ''));
      let pool = o.homes ? sites.buildingsAround(from, near * 0.75, far * 0.8, /^dorm/, 10, fits).filter(want) : [];
      if (pool.length < 3 || (o.homes && rng() < 0.5)) pool = [...pool, ...sites.buildingsAround(from, near * 0.75, far * 0.8, o.kinds, 14, fits).filter(want)];
      if (o.anchor && dist(o.anchor, from) > far * 0.7) { const back = pool.filter((s) => dist(s.at, o.anchor!) < dist(from, o.anchor!)); if (back.length) pool = back; }
      for (let i = 0; i < 5 && pool.length; i++) {
        const site = pool.splice(Math.floor(rng() * pool.length), 1)[0];
        const s = this.stopAt(site.at, 110);
        const d = s && tree.len.get(g.nearest(s.center));
        if (!s || d == null || d < near * 0.7 || d > far * 1.3) continue;
        s.name = site.name.replace(/ \([\d, –-]+\)$/, '');
        const done = finish(s);
        if (done && done.leg < far * 1.35 + 60) return done;
      }
    }
    const widest = nodes.reduce((m, [, d]) => Math.max(m, d), 0);
    for (const [lo, hi] of [[near, far], [near * 0.5, far * 1.5], [Math.min(60, widest * 0.5), far * 1.6 + 200]]) {
      const band = nodes.filter(([, d]) => d >= lo && d <= hi).map(([i]) => g.nodes[i].at).filter(fresh);
      const back = o.anchor && dist(o.anchor, from) > far * 0.6 ? band.filter((p) => dist(p, o.anchor!) < dist(from, o.anchor!)) : [];
      for (const set of back.length ? [back, band] : [band]) for (let i = 0; i < 10 && set.length; i++) {
        const p = set.splice(Math.floor(rng() * set.length), 1)[0];
        const s = this.stopAt(p, 20);
        const done = s && finish(s);
        if (done && (done.leg < hi * 1.35 + 60 || i > 7)) return done;
      }
    }
    for (let i = 0; i < 12 && nodes.length && !o.accept; i++) {
      const p = g.nodes[pick(nodes, rng)[0]].at;
      const s = dist(p, from) > 50 ? this.curbNear(p, 40, 1) : null;
      if (s && dist(s.lane, from) > 50) { s.leg = dist(s.lane, from) * 1.4; return s; }
    }
    return null;
  }

  careSites(): Site[] {
    const good = (b: Building) => !!b.name && !AVOID.test(b.name) && !/pediatric|veterinar|\bvet\b|animal|pet\b|guest house|garage|parking/i.test(b.name)
      && (b.kind === 'hospital' || ((b.kind === 'medical' || b.kind === 'other') && /student health|mckinley health|urgent care|medical cent(er|re)|hospital/i.test(b.name)));
    return this.sites.buildings.filter(good).map((b) => this.sites.building(b)).filter((s): s is Site => !!s && this.sites.within(s.at));
  }

  dropAt(site: Site, from: XZ): Stop | null {
    const b = site.buildingId ? this.sites.geo.buildings.get(site.buildingId) : undefined;
    let best: Stop | null = null, low = Infinity;
    const ring = b?.polygon[0] ?? [site.at], step = Math.max(1, Math.floor(ring.length / 16));
    const exits = b ? this.sites.entrances(b).filter((e) => e.main || /emergency/.test(e.kind ?? '')).map((e) => e.at) : [];
    for (const p of [...exits, site.at, ...ring.filter((_q, i) => i % step === 0)]) {
      const s = this.stopAt(p, 120);
      if (!s) continue;
      const score = dist(s.center, p) * 3 + dist(s.center, from) - (exits.includes(p) ? 80 : 0);
      if (score < low) { low = score; best = s; }
    }
    if (best) best.name = site.name.replace(/ (North|South) Building$/, '').replace(/ – .*$/, '');
    return best;
  }
}
