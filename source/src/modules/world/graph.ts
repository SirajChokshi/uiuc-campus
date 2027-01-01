import type { Road, RoadKind, XZ } from '../../core/data.ts';
import { asymmetric } from './tags.ts';
import { Grid, Line, cellKey, clamp, dedupe, dist, lerp, segX } from './util.ts';

export type Cls = 'drive' | 'walk' | 'rail';

export const RANK: Record<RoadKind, number> = { primary: 6, secondary: 5, tertiary: 4, busway: 3, residential: 3, service: 1, cycleway: 0, footway: 0, path: 0, steps: 0, rail: 0 };
const DEF_W: Record<RoadKind, number> = { primary: 14, secondary: 12, tertiary: 10, residential: 8, service: 4.5, busway: 7, cycleway: 2.5, footway: 2, path: 1.5, steps: 2, rail: 3.2 };

export interface GNode { i: number; id: string; x: number; z: number; edges: Edge[] }

export interface Edge {
  i: number;
  road: Road;
  kind: RoadKind;
  cls: Cls;
  rank: number;
  a: GNode;
  b: GNode;
  line: Line;
  hw: number;
  lanes: number;
  oneway: boolean;
  speed: number;
  layer: number;
  bridge: boolean;
  hidden: boolean;
  tags: Record<string, string>;
  parts?: { road: Road; s0: number; s1: number; rev: boolean; stub?: boolean }[];
}

export interface Seg { e: Edge; k: number }
export interface Hit { e: Edge; s: number; d: number; x: number; z: number; dx: number; dz: number; off: number }

const clsOf = (k: RoadKind): Cls => (k === 'rail' ? 'rail' : RANK[k] > 0 ? 'drive' : 'walk');

interface Raw { road: Road; kind: RoadKind; cls: Cls; pts: XZ[]; layer: number; cuts: Map<number, { t: number; p: XZ }[]>; pre?: XZ; post?: XZ }

export class Graph {
  nodes: GNode[] = [];
  edges: Edge[] = [];
  byId = new Map<string, GNode>();
  byRoad = new Map<string, Edge[]>();
  segs = new Grid<Seg>(32);
  within = new Map<GNode, { e: Edge; s: number }>();
  private alias: [string, string][] = [];
  private snap = new Map<number, GNode[]>();

  private mixed: boolean;

  constructor(roads: Road[], mixed = false) {
    this.mixed = mixed;
    const raws: Raw[] = [], seen = new Map<string, Raw>();
    for (const road of roads) {
      if (!road?.points) continue;
      const pts = dedupe(road.points, 0.1);
      if (pts.length < 2) continue;
      const kind: RoadKind = road.kind in RANK ? road.kind : 'service';
      const tags = road.tags ?? {}, sig = `${clsOf(kind)}|${pts[0]}|${pts[pts.length - 1]}|${pts.length}|${pts[pts.length >> 1]}`;
      const dup = seen.get(sig);
      if (dup) { this.alias.push([road.id, dup.road.id]); continue; }
      const layer = Number(road.layer ?? tags.layer ?? 0) || (road.bridge ? 1 : road.tunnel ? -1 : 0);
      const raw: Raw = { road, kind, cls: clsOf(kind), pts, layer, cuts: new Map() };
      seen.set(sig, raw); raws.push(raw);
    }
    const noded = raws.every((r) => r.road.from !== undefined && r.road.to !== undefined);
    const driveIds = new Set<string | undefined>();
    if (noded) for (const r of raws) if (r.cls === 'drive') { driveIds.add(r.road.from); driveIds.add(r.road.to); }
    if (!noded || !raws.some((r) => r.cls === 'walk' && (driveIds.has(r.road.from) || driveIds.has(r.road.to)))) this.split(raws);
    for (const r of raws) this.emit(r);
    this.ease();
    if (!mixed) this.merge();
    for (const [a, b] of this.alias) this.byRoad.set(a, this.byRoad.get(b) ?? []);
    for (const e of this.edges) {
      const p = e.line.p;
      for (let k = 0; k < p.length - 1; k++) this.segs.add({ e, k }, p[k][0], p[k][1], p[k + 1][0], p[k + 1][1]);
    }
  }

  private split(raws: Raw[]) {
    const grid = new Grid<{ r: Raw; k: number }>(24);
    const vert = new Map<number, { r: Raw; k: number }[]>();
    const vk = (p: XZ) => cellKey(Math.round(p[0] * 4), Math.round(p[1] * 4));
    for (const r of raws) for (let k = 0; k < r.pts.length; k++) {
      const p = r.pts[k], key = vk(p), l = vert.get(key);
      if (l) l.push({ r, k }); else vert.set(key, [{ r, k }]);
      if (k < r.pts.length - 1) grid.add({ r, k }, p[0], p[1], r.pts[k + 1][0], r.pts[k + 1][1]);
    }
    const cut = (r: Raw, k: number, t: number, p: XZ) => {
      const a = r.pts[k], b = r.pts[k + 1], l = dist(a, b);
      if (t * l < 0.3) { t = 0; p = a; } else if ((1 - t) * l < 0.3) { k = k + 1; t = 0; p = b; }
      if ((k === 0 && t === 0) || k >= r.pts.length - 1) return;
      let c = r.cuts.get(k);
      if (!c) r.cuts.set(k, (c = []));
      if (!c.some((q) => dist(q.p, p) < 0.3)) c.push({ t, p });
    };
    const compat = (a: Raw, b: Raw) => a !== b && (a.cls === b.cls || (this.mixed && a.cls !== 'rail' && b.cls !== 'rail'));
    for (const l of vert.values()) {
      if (l.length < 2) continue;
      for (const u of l) if (u.k > 0 && u.k < u.r.pts.length - 1 && l.some((v) => compat(u.r, v.r))) cut(u.r, u.k, 0, u.r.pts[u.k]);
    }
    for (const r of raws) for (const end of [0, r.pts.length - 1]) {
      const p = r.pts[end];
      const shared = vert.get(vk(p))!.some((v) => compat(r, v.r) && (v.r.cls === r.cls || r.cls === 'walk'));
      if (shared) continue;
      let best: { o: Raw; k: number; t: number; d: number } | null = null;
      const tol = r.cls === 'walk' ? 2.5 : 1.0;
      for (const { r: o, k } of grid.near(p[0], p[1], tol)) {
        if (!compat(r, o) || (o.layer !== r.layer && !(r.road.bridge || o.road.bridge))) continue;
        if (r.cls === 'drive' && o.cls !== 'drive') continue;
        const a = o.pts[k], b = o.pts[k + 1], dx = b[0] - a[0], dz = b[1] - a[1], l2 = dx * dx + dz * dz;
        const t = clamp(((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / l2, 0, 1), d = Math.hypot(p[0] - a[0] - dx * t, p[1] - a[1] - dz * t);
        if (d < tol && (!best || d < best.d)) best = { o, k, t, d };
      }
      if (best) {
        const a = best.o.pts[best.k], b = best.o.pts[best.k + 1];
        let q: XZ = [lerp(a[0], b[0], best.t), lerp(a[1], b[1], best.t)];
        if (dist(q, a) < 0.3) q = a; else if (dist(q, b) < 0.3) q = b;
        cut(best.o, best.k, best.t, q);
        if (end === 0) r.pre = q; else r.post = q;
      }
    }
    const seen = new Set<string>();
    const idx = new Map(raws.map((r, i) => [r, i]));
    for (const c of grid.cells.values()) for (let i = 0; i < c.length; i++) for (let j = i + 1; j < c.length; j++) {
      const A = c[i], B = c[j];
      if (!compat(A.r, B.r) || A.r.cls === 'rail' || A.r.layer !== B.r.layer) continue;
      if (!!A.r.road.bridge !== !!B.r.road.bridge || !!A.r.road.tunnel !== !!B.r.road.tunnel) continue;
      if (A.r.cls === 'drive' && B.r.cls === 'drive' && A.r.road.from && B.r.road.from) continue;
      const x = segX(A.r.pts[A.k], A.r.pts[A.k + 1], B.r.pts[B.k], B.r.pts[B.k + 1]);
      if (!x) continue;
      const key = `${idx.get(A.r)}:${A.k}:${idx.get(B.r)}:${B.k}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const a = A.r.pts[A.k], b = A.r.pts[A.k + 1], p: XZ = [lerp(a[0], b[0], x[0]), lerp(a[1], b[1], x[0])];
      cut(A.r, A.k, x[0], p); cut(B.r, B.k, x[1], p);
    }
  }

  private node(p: XZ, id: string | undefined, cls: Cls): GNode {
    const pre = cls === 'rail' ? 'rail:' : cls === 'walk' && !this.mixed ? 'walk:' : '';
    const space = (q: string) => (q.startsWith('rail:') ? 'rail:' : q.startsWith('walk:') ? 'walk:' : '');
    let n = id !== undefined ? this.byId.get(pre + id) : undefined;
    if (n && Math.hypot(n.x - p[0], n.z - p[1]) > 5) n = undefined;
    const ci = Math.floor(p[0]), cj = Math.floor(p[1]);
    if (!n) outer: for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
      for (const m of this.snap.get(cellKey(ci + i, cj + j)) ?? []) {
        if (space(m.id) === pre && Math.hypot(m.x - p[0], m.z - p[1]) < 0.4) { n = m; break outer; }
      }
    }
    if (!n) {
      n = { i: this.nodes.length, id: id !== undefined && !this.byId.has(pre + id) ? pre + id : `${pre}@${p[0].toFixed(1)},${p[1].toFixed(1)}`, x: p[0], z: p[1], edges: [] };
      this.nodes.push(n);
      this.byId.set(n.id, n);
      const k = cellKey(ci, cj), l = this.snap.get(k);
      if (l) l.push(n); else this.snap.set(k, [n]);
    } else if (id !== undefined && !this.byId.has(pre + id)) {
      if (n.id.startsWith(pre + '@')) n.id = pre + id;
      this.byId.set(pre + id, n);
    }
    return n;
  }

  private emit(r: Raw) {
    const { road, kind, cls } = r, tags = road.tags ?? {}, { from, to } = road;
    const pieces: XZ[][] = [];
    let cur: XZ[] = [r.pts[0]];
    for (let k = 0; k < r.pts.length - 1; k++) {
      const cs = r.cuts.get(k);
      if (cs) for (const c of cs.sort((a, b) => a.t - b.t)) {
        if (dist(cur[cur.length - 1], c.p) > 0.05) cur.push(c.p);
        if (cur.length > 1) { pieces.push(cur); cur = [c.p]; }
      }
      cur.push(r.pts[k + 1]);
    }
    if (cur.length > 1) pieces.push(cur);
    if (!pieces.length) return;
    if (r.pre) pieces[0][0] = r.pre;
    if (r.post) { const l = pieces[pieces.length - 1]; l[l.length - 1] = r.post; }
    const width = clamp(road.width > 0 ? road.width : DEF_W[kind], cls === 'drive' ? 2.5 : 0.8, 40);
    const lanes = cls === 'drive' ? clamp(Math.round(road.lanes || width / 3.6), 1, 10) : 0;
    const tunnel = !!road.tunnel || (tags.tunnel !== undefined && tags.tunnel !== 'no');
    const passage = tags.tunnel === 'building_passage' || tags.covered === 'yes';
    const list: Edge[] = [];
    let a = this.node(pieces[0][0], from, cls);
    pieces.forEach((pts, i) => {
      const b = this.node(pts[pts.length - 1], i === pieces.length - 1 ? to : undefined, cls);
      pts = [[a.x, a.z], ...pts.slice(1, -1), [b.x, b.z]];
      const line = new Line(dedupe(pts, 0.05));
      if (line.p.length < 2 || line.len < 0.2 || (a === b && line.len < 2)) { a = b; return; }
      const e: Edge = {
        i: this.edges.length, road, kind, cls, rank: RANK[kind], a, b, line, hw: width / 2, lanes,
        oneway: cls === 'drive' && (!!road.oneway || (/roundabout|circular/.test(tags.junction ?? '') && tags.oneway !== 'no')), speed: clamp(road.speedLimit || (cls === 'drive' ? 11 : 1.5), 2, 40),
        layer: r.layer, bridge: !!road.bridge || (tags.bridge !== undefined && tags.bridge !== 'no'),
        hidden: (tunnel && !passage) || tags.indoor === 'yes' || tags.highway === 'corridor' || tags.location === 'underground', tags,
      };
      this.edges.push(e); list.push(e); a.edges.push(e); if (b !== a) b.edges.push(e);
      a = b;
    });
    this.byRoad.set(road.id, list);
  }

  private ease() {
    const on = (e: Edge, n: GNode) => n.edges.find((o) => o !== e && o.kind === e.kind && o.road.name === e.road.name && o.oneway === e.oneway);
    for (const e of this.edges) {
      if (e.rank < 3 || e.line.len > 35 || !e.road.name || !e.tags.inferred?.includes('width')) continue;
      const p = on(e, e.a), q = on(e, e.b);
      if (!p || !q) continue;
      const w = Math.min(p.hw, q.hw);
      if (w > e.hw && e.lanes >= Math.min(p.lanes, q.lanes)) e.hw = w;
    }
  }
  partAt(e: Edge, s: number) { const p = e.parts?.find((p) => s <= p.s1) ?? e.parts?.[e.parts.length - 1] ?? { road: e.road, s0: 0, s1: e.line.len, rev: false }; return { ...p, tags: p.road.tags ?? {} }; }

  private merge() {
    const sig = (e: Edge) => {
      const t = e.tags;
      return [e.kind, e.road.name, e.oneway, e.lanes, Math.round(e.hw * 4), e.bridge, e.hidden, e.layer, e.road.surface, e.road.sidewalk, !!e.road.bikeLane, t.service, t.footway, t.path,  t.crossing, t['crossing:markings'], t.junction, t.access, t['lanes:forward'], t['lanes:backward'], t.foot === 'designated', t.foot === 'no', !!t.connector, t.covered, t.highway, t['parking:left'], t['parking:right'], t['parking:both'], t['parking:lane:left'], t['parking:lane:right'], t['parking:lane:both'], t['cycleway:left'], t['cycleway:right'], t['cycleway:both'], t.cycleway, t.lane_markings, t.lit, t['lanes:both_ways'], t['cycleway:sharrows']].join('|');
    };
    const sigs = this.edges.map(sig);
    const link = new Map<GNode, [Edge, Edge]>();
    const sided = (e: Edge) => e.oneway || e.road.sidewalk === 'left' || e.road.sidewalk === 'right' || asymmetric(e.tags);
    const runs = (p: Edge, q: Edge, n: GNode) => {
      if (p.a === p.b || q.a === q.b || other(p, n) === other(q, n)) return false;
      const same = p.b === n ? q.a === n : q.b === n;
      if (!same && (sided(p) || (sigs[p.i] !== sigs[q.i] && sided(q)))) return false;
      const u = outDir(p, n, 4), v = outDir(q, n, 4);
      return !(u[0] * v[0] + u[1] * v[1] > -0.7);
    };
    for (const n of this.nodes) {
      if (n.edges.length !== 2) continue;
      const [p, q] = n.edges;
      if (sigs[p.i] === sigs[q.i] && runs(p, q, n)) link.set(n, [p, q]);
    }
    const used = new Set<Edge>(), out: Edge[] = [];
    const next = (n: GNode, e: Edge) => { const l = link.get(n); if (!l) return undefined; const o = l[0] === e ? l[1] : l[0]; return used.has(o) ? undefined : o; };

    const fixed = (e: Edge) => [e.kind, e.road.name, e.oneway, e.bridge, e.hidden, e.tags.covered, e.layer, e.tags.junction, e.tags.access].join('|');
    const stubs = new Set<Edge>();
    for (const n of this.nodes) {
      if (n.edges.length < 3) continue;
      for (const e of n.edges) {
        if (e.rank < 2) continue;
        const need = 2.1 * (Math.max(...n.edges.map((o) => (o === e ? 0 : o.hw))) + 4.5);
        let at = other(e, n), len = e.line.len;
        const run = [e];
        while (len < need && at.edges.length === 2 && run.length < 12) {
          const cur = run[run.length - 1], o = at.edges[0] === cur ? at.edges[1] : at.edges[0];
          if (!link.has(at)) {
            if (fixed(cur) !== fixed(o) || !runs(cur, o, at) || (len > 15 && Math.abs(o.lanes - e.lanes) > 1)) break;
            link.set(at, [cur, o]); stubs.add(cur);
          }
          run.push(o); at = other(o, at); len += o.line.len;
        }
      }
    }
    if (!link.size) return;
    this.byRoad.clear();
    for (const e0 of this.edges) while (!used.has(e0)) {
      let e = e0, n = e0.a;
      const seen = new Set([e0]);
      for (let o = next(n, e); o && !seen.has(o); o = next(n, e)) { seen.add(o); e = o; n = other(o, n); }
      const chain: { e: Edge; rev: boolean }[] = [];
      let cur: Edge | undefined = e, at = n, len = 0;
      while (cur && len < 600 && (!chain.length || other(cur, at) !== n)) { used.add(cur); chain.push({ e: cur, rev: cur.a !== at }); len += cur.line.len; at = other(cur, at); cur = next(at, cur); }
      let m = e0;
      if (chain.length > 1) {
        if (chain[0].rev) { chain.reverse(); for (const c of chain) c.rev = !c.rev; [n, at] = [at, n]; }
        const pts: XZ[] = [], parts: NonNullable<Edge['parts']> = [];
        let s = 0;
        for (const c of chain) {
          const p = c.rev ? c.e.line.p.slice().reverse() : c.e.line.p;
          pts.push(...(pts.length ? p.slice(1) : p));
          parts.push({ road: c.e.road, s0: s, s1: s + c.e.line.len, rev: c.rev });
          s += c.e.line.len;
        }
        let lead = chain[0].e;
        if (chain.some((c) => stubs.has(c.e))) {
          const total = new Map<string, number>();
          for (const c of chain) total.set(sigs[c.e.i], (total.get(sigs[c.e.i]) ?? 0) + c.e.line.len);
          lead = chain.reduce((p, q) => (total.get(sigs[q.e.i])! > total.get(sigs[p.e.i])! ? q : p)).e;
          chain.forEach((c, k) => { if (sigs[c.e.i] !== sigs[lead.i]) parts[k].stub = true; });
        }
        m = { ...lead, a: n, b: at, line: new Line(pts), parts };
        chain.forEach((c, k) => { if (k) this.within.set(c.rev ? c.e.b : c.e.a, { e: m, s: parts[k].s0 }); });
      } else m = chain[0].e;
      m.i = out.length; out.push(m);
      for (const c of chain) { const l = this.byRoad.get(c.e.road.id); if (!l) this.byRoad.set(c.e.road.id, [m]); else if (!l.includes(m)) l.push(m); }
    }
    for (const n of this.nodes) n.edges = [];
    for (const e of out) { e.a.edges.push(e); if (e.b !== e.a) e.b.edges.push(e); }
    this.edges = out;
  }

  without(cuts: ReadonlyMap<Edge, [number, number]>, keep = 5): Graph {
    if (!cuts.size) return this;
    const g = new Graph([]), node = (i: number, x: number, z: number, id = `@cut${i}`): GNode => (g.nodes[i] = { i, id, x, z, edges: [] });
    for (const n of this.nodes) node(n.i, n.x, n.z, n.id);
    const add = (e: Edge, a: GNode, b: GNode, line: Line) => {
      const o = { ...e, i: g.edges.length, a, b, line };
      g.edges.push(o); a.edges.push(o); if (b !== a) b.edges.push(o);
      for (let k = 0; k < line.p.length - 1; k++) g.segs.add({ e: o, k }, ...line.p[k], ...line.p[k + 1]);
    };
    for (const e of this.edges) {
      if (e.cls !== 'drive') continue;
      const c = cuts.get(e), a = g.nodes[e.a.i], b = g.nodes[e.b.i];
      if (!c) { add(e, a, b, e.line); continue; }
      if (c[0] >= keep) { const l = new Line(dedupe(e.line.slice(0, c[0]))); if (l.p.length > 1) add(e, a, node(g.nodes.length, ...l.p[l.p.length - 1]), l); }
      if (e.line.len - c[1] >= keep) { const l = new Line(dedupe(e.line.slice(c[1], e.line.len))); if (l.p.length > 1) add(e, node(g.nodes.length, ...l.p[0]), b, l); }
    }
    return g;
  }

  hit(sg: Seg, x: number, z: number): Hit {
    const { e, k } = sg, L = e.line, [ax, az] = L.p[k], [bx, bz] = L.p[k + 1], l = L.s[k + 1] - L.s[k] || 1e-9;
    const dx = (bx - ax) / l, dz = (bz - az) / l, t = clamp((x - ax) * dx + (z - az) * dz, 0, l);
    const px = ax + dx * t, pz = az + dz * t;
    return { e, s: L.s[k] + t, d: Math.hypot(x - px, z - pz), x: px, z: pz, dx, dz, off: -(x - px) * dz + (z - pz) * dx };
  }

  near(x: number, z: number, r: number, f?: (e: Edge) => boolean): Hit[] {
    const best = new Map<Edge, Hit>();
    for (const sg of this.segs.near(x, z, r)) {
      if (f && !f(sg.e)) continue;
      const h = this.hit(sg, x, z);
      if (h.d <= r && h.d < (best.get(sg.e)?.d ?? Infinity)) best.set(sg.e, h);
    }
    return [...best.values()].sort((a, b) => a.d - b.d);
  }
}

export const other = (e: Edge, n: GNode) => (e.a === n ? e.b : e.a);
export function outDir(e: Edge, n: GNode, over = 6): XZ {
  const d = Math.min(over, e.line.len), p = e.line.pt(e.a === n ? d : e.line.len - d);
  const l = Math.hypot(p[0] - n.x, p[1] - n.z);
  if (l < 1e-6) { const [, , dx, dz] = e.line.at(0); return e.a === n ? [dx, dz] : [-dx, -dz]; }
  return [(p[0] - n.x) / l, (p[1] - n.z) / l];
}
