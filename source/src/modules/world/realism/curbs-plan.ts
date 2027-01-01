
import type { XZ } from '../../../core/data.ts';
import type { ApronMouth } from '../building-cover.ts';
import { nearEnd, runout, runoutStops } from '../terrainfix/stairs/runouts.ts';
import { outDir, type Edge, type GNode } from '../graph.ts';
import type { Rib } from '../mesh.ts';
import { CURB_H, PATH_Y, ROAD_Y, armS, hwAt, isShared, type Band, type Corner, type Layout, type Street } from '../layout.ts';
import { L } from '../surfaces.ts';
import type { Aprons } from '../terrainfix/paths/aprons.ts';
import { openCurbs } from '../terrainfix/ugrad/aprons.ts';
import { Mouths, beside } from '../terrainfix/stairs/mouths.ts';
import { Grid, Line, cellKey, clamp, inRing, lerp, miters, push, segX } from '../util.ts';
import { edgeSeed } from '../place-seed.ts';

export const TOP = ROAD_Y + CURB_H;
export const LOW = ROAD_Y + 0.01;
export const CROWN = 0.2;
export const liftOf = (cut: number) => lerp(TOP, LOW, cut);

export interface Opening {
  kind: 'ramp' | 'drive';
  host: Street; side: number;   s: number;
  x: number; z: number; tx: number; tz: number; nx: number; nz: number;
  half: number; back: number;
    flare: number;
    skew: number;
    depth: number;
    end: number;
  tactile: boolean;
  drive?: Street;
    forecourt?: boolean;
    front: Float32Array;
  key: number;
    bare?: boolean;
    inlaid?: boolean;
    reach: number;
    gap?: boolean;
}

export interface Paved {
    y: number;
    backs(x: number, z: number, near?: number): boolean;
    walks(st: Street): [number, number][] | undefined;
  lift(x: number, z: number): number;
    ends(x: number, z: number, r: number): XZ[];
}

export interface Under { key: string; layer: number; tint: number; lift: number; st?: Street; hard: boolean; s: number }

const frontSpan = (o: Opening) => o.half + o.flare;
const N_FRONT = 13, LIMIT_OUT = 2.6, NONE: Opening[] = [];

interface Site { st: Street; k: number; side: number; s: number; x: number; z: number; o?: Opening | null; raw?: Opening | null; mouth?: ApronMouth; more?: () => Opening | null }

const CELL = 32, REACH = 22;

export class CurbPlan {
  lay: Layout;
  inside: (x: number, z: number) => boolean;
  paved?: Paved;
    aprons?: Aprons;
  private sites = new Grid<Site>(CELL);
  private cells = new Map<number, Opening[]>();
  private byHost = new Map<Street, Site[]>();
  private more = new Mouths(this, {
    file: (m, more) => { const q = { st: m.host, k: -1, side: m.side, s: m.s, x: m.x, z: m.z, more }; this.sites.add(q, m.x, m.z); push(this.byHost, m.host, q); },
    own: (x, z, r) => this.sites.near(x, z, r).flatMap((q) => (q.more ? [] : this.raw(q) ?? [])),
    ramp: (st, s, w, side) => this.ramp(st, s, w, false, side),
  });
  private memo: { key: number; list: Opening[] } = { key: -1, list: NONE };

  constructor(lay: Layout, inside: (x: number, z: number) => boolean, paved?: Paved, mouths: readonly ApronMouth[] = []) {
    this.lay = lay; this.inside = inside; this.paved = paved;
    const site = (st: Street, k: number, side: number, s: number, x: number, z: number) => {
      const q = { st, k, side, s, x, z };
      this.sites.add(q, x, z); if (k < 0) push(this.byHost, st, q);
    };
    for (const st of lay.streets) {
      if (st.e.cls !== 'drive' || st.e.hidden) continue;
      for (const c of st.cross) for (const side of [0, 1]) if (st.side[side].curb) site(st, -1, side, c.s, ...st.e.line.pt(c.s, (side ? 1 : -1) * st.e.hw));
      for (const k of [0, 1]) if (st.end[k].spur && !st.prof) { const n = k ? st.e.b : st.e.a; site(st, k, 0, 0, n.x, n.z); }
      for (const c of st.cuts) if (c.gap) {
        const n = Math.max(1, Math.ceil((c.s1 - c.s0) / 8)), sd = st.side[c.side];
        for (let i = 0; i < n; i++) {
          const a = lerp(c.s0, c.s1, i / n), b = lerp(c.s0, c.s1, (i + 1) / n), o = this.make('drive', st, c.side, (a + b) / 2);
          this.gap(o, (b - a) / 2, sd.walk || sd.verge ? 1.5 : 0.6);
        }
      }
    }
    for (const [c, a, b] of cornerGaps.get(lay) ?? []) {
      const n = Math.max(1, Math.ceil((b - a) / 1.5));
      for (let i = 0; i < n; i++) {
        const s = lerp(a, b, (i + 0.5) / n), [x, z, dx, dz] = c.line.at(s), o = this.make('drive', c.a.st, c.a.end ? 0 : 1, armS(c.a, 0));
        Object.assign(o, { x, z, tx: dx, tz: dz, nx: dz, nz: -dx });
        this.gap(o, (b - a) / n / 2 + 0.1, c.sa.walk || c.sb.walk ? 1.5 : 0.6);
      }
    }
    for (const mouth of mouths) {
      const { st, side, s } = mouth, [x, z] = st.e.line.pt(s, (side ? 1 : -1) * st.e.hw), q: Site = { st, k: -2, side, s, x, z, mouth };
      this.sites.add(q, x, z); push(this.byHost, st, q);
    }
    openCurbs(lay, (st, side, s) => this.make('drive', st, side, s), (o) => { const q = { st: o.host, k: -1, side: o.side, s: o.s, x: o.x, z: o.z, raw: o }; this.sites.add(q, o.x, o.z); push(this.byHost, o.host, q); });
  }
  private gap(o: Opening, half: number, flare: number) {
    Object.assign(o, { half: half + 0.1, back: half, flare, reach: 1.8, gap: true });
    const q: Site = { st: o.host, k: -1, side: o.side, s: o.s, x: o.x, z: o.z, o, raw: o };
    this.sites.add(q, o.x, o.z);
  }

  around(x: number, z: number): readonly Opening[] {
    const i = Math.floor(x / CELL), j = Math.floor(z / CELL), key = cellKey(i, j);
    if (key === this.memo.key) return this.memo.list;
    let list = this.cells.get(key);
    if (!list) {
      list = []; this.more.around(i * CELL - REACH, j * CELL - REACH, (i + 1) * CELL + REACH, (j + 1) * CELL + REACH);
      for (const q of this.sites.box(i * CELL - REACH, j * CELL - REACH, (i + 1) * CELL + REACH, (j + 1) * CELL + REACH)) { const o = this.open(q); if (o) list.push(o); }
      if (!list.length) list = NONE;
      this.cells.set(key, list);
    }
    this.memo.key = key; this.memo.list = list;
    return list;
  }
  near(x: number, z: number, r: number): Opening[] {
    const out: Opening[] = []; this.more.around(x - r - REACH, z - r - REACH, x + r + REACH, z + r + REACH);
    for (const q of this.sites.box(x - r - REACH, z - r - REACH, x + r + REACH, z + r + REACH)) { const o = this.open(q); if (o) out.push(o); }
    return out;
  }
  of(st: Street): Opening[] {
    const out: Opening[] = [];
    const take = (q: Site) => { const o = this.open(q); if (o && o.host === st && !out.includes(o)) out.push(o); };
    this.more.of(st);
    for (const q of this.byHost.get(st) ?? []) take(q);
    if (st.cuts.some((c) => c.depth === 1)) for (const n of [st.e.a, st.e.b]) for (const q of this.sites.at(n.x, n.z)) if (q.k >= 0 && (q.k ? q.st.e.b : q.st.e.a) === n) take(q);
    return out;
  }
  private raw(q: Site) {
    if (q.raw !== undefined) return q.raw;
    if (q.more) return (q.raw = q.more());
    if (q.mouth) return (q.raw = this.apron(q.mouth));
    if (q.k >= 0) return (q.raw = this.drive(q.st, q.k as 0 | 1));
    const c = q.st.cross.find((c) => c.s === q.s)!;
    return (q.raw = this.ramp(q.st, c.s, c.w, c.style !== 'none', q.side));
  }
  private open(q: Site) {
    if (q.o !== undefined) return q.o;
    let o = this.raw(q);
    if (o && q.k < 0) {
      const rivals: Opening[] = []; if (q.more) this.more.around(q.x, q.z, q.x, q.z);
      for (const p of this.sites.near(q.x, q.z, REACH)) {
        const r = p === q ? null : this.raw(p);
        if (r?.gap) { if (this.crosses(o, r)) return (q.o = null); continue; }
        if (r && before(r, o) > 0 && this.clash(o, r) && !beside(o, r)) rivals.push(r);
      }
      if (rivals.length) o = (q.mouth && this.squeeze(o, rivals)) || this.yieldTo(o, rivals);
    }
    return (q.o = o);
  }

  private squeeze(o: Opening, rivals: Opening[]): Opening | null {
    if (!o.depth) return null;
    const n = { ...o, half: o.back, front: new Float32Array(N_FRONT) };
    if (!this.trace(n)) n.front.fill(0);
    for (const r of rivals) {
      const u = (o.x - r.x) * r.tx + (o.z - r.z) * r.tz;
      if (o.nx * r.nx + o.nz * r.nz <= 0.5 || Math.abs(u) < r.half + n.half) return null;
    }
    return n;
  }

  private yieldTo(o: Opening, rivals: Opening[]): Opening | null {
    for (const r of rivals) if (o.nx * r.nx + o.nz * r.nz > 0.5 && cutBy(r, o.x, o.z, o.nx, o.nz) > 0.6) return null;
    return { ...o, depth: 0, tactile: false, inlaid: false, reach: Math.max(1, o.reach) };
  }

  private crosses(o: Opening, g: Opening) {
    for (const a of [-1, 0, 1]) for (const v of [0, o.depth / 2, o.depth]) {
      const [x, z] = at(o, a * o.half, v), dx = x - g.x, dz = z - g.z;
      if (Math.abs(dx * g.tx + dz * g.tz) < g.half + 0.5 && Math.abs(dx * g.nx + dz * g.nz) < 2) return true;
    }
    return false;
  }

  private clash(o: Opening, p: Opening) {
    const dx = o.x - p.x, dz = o.z - p.z, dot = o.nx * p.nx + o.nz * p.nz;
    if (dot > 0.5) {
      const u = dx * p.tx + dz * p.tz, v = dx * p.nx + dz * p.nz;
      return Math.abs(v) < 3 && Math.abs(u) < p.half + p.flare * 0.5 + o.half + o.flare * 0.5;
    }
    if (!p.depth || !o.depth) return false;
    for (const a of [-1, 0, 1]) for (const b of [0.5, 1]) { const [x, z] = at(o, a * o.back, o.depth * b); if (this.on(p, x, z) > 0) return true; }
    return false;
  }

  private hit: Under = { key: 'grass', layer: L.grass, tint: 0xffffff, lift: 0, hard: false, s: 0 };
  under(x: number, z: number, skip?: Street): Under {
    const h = this.hit, cs = this.lay.cover.at(x, z);
    let best = -1;
    for (let i = 0; i < cs.length; i++) {
      const st = cs[i].st, e = st.e;
      if (st === skip) continue;
      const p = e.line.probe(cs[i].k, x, z, this.pr);
      if (p.d > e.hw || (st.prof && this.lay.deck(st, p.s) - this.lay.t.at(x, z) > 0.8)) continue;
      let pri = e.cls === 'drive' ? 400 + e.rank : e.cls === 'rail' ? 100 : 200 + e.hw * 10 + (edgeSeed(e) % 7) * 0.1;
      if (e.cls === 'drive') { if (p.s < st.end[0].trim || p.s > e.line.len - st.end[1].trim) continue; }
      else if (e.cls === 'walk' && !seen(st, p.s)) {
        if (!st.vis?.some(([a, b]) => p.s > a - 0.8 && p.s < b + 0.8)) continue;
        pri -= 150;
      }
      if (pri <= best) continue;
      best = pri; h.st = st; h.s = p.s; h.key = st.s.key; h.layer = st.s.layer; h.tint = st.s.tint; h.hard = true;
      h.lift = e.cls === 'walk' ? pathLift(st) : ROAD_Y;
    }
    if (best >= 0 && best < 400 && this.paved && h.st!.e.cls === 'walk' && this.lay.zones.at(x, z)?.front) best = -1;
    if (best >= 0) return h;
    h.st = undefined; h.s = 0;
    for (const j of this.lay.jGrid.at(x, z)) if (j.y === undefined && inRing(j.ring, x, z)) { h.key = j.s.key; h.layer = j.s.layer; h.tint = j.s.tint; h.lift = ROAD_Y; h.hard = true; h.st = j.arms[0].st; return h; }
    const zn = this.lay.zones.at(x, z);
    if (!zn) { h.key = 'grass'; h.layer = L.grass; h.tint = 0xffffff; h.lift = 0; h.hard = false; return h; }
    h.key = zn.water ? 'water' : zn.s.key; h.layer = zn.water ? L.dirt : zn.s.layer; h.tint = zn.s.tint; h.lift = zn.lift;
    h.hard = zn.water || (zn.hard && zn.s.layer !== L.grass) || !!zn.sport;
    return h;
  }
  private pr = { s: 0, d: 0, off: 0 };

  private make(kind: Opening['kind'], host: Street, side: number, s: number): Opening {
    const len = host.e.line.len, c = clamp(s, 0, len), [x, z, dx, dz] = host.e.line.at(c), d = side ? 1 : -1, hw = hwAt(host, c), over = s - c;
    return { kind, host, side, s: clamp(s, host.end[0].trim, Math.max(host.end[0].trim, len - host.end[1].trim - 0.001)), x: x + dx * over - dz * hw * d, z: z + dz * over + dx * hw * d,
      tx: dx, tz: dz, nx: -dz * d, nz: dx * d, half: 1, back: 1, flare: 1, skew: 0, depth: 0, end: PATH_Y + 0.012, tactile: false, front: new Float32Array(N_FRONT), key: 0, reach: 1.0 };
  }

  private drive(sp: Street, k: 0 | 1): Opening | null {
    const e = sp.e, n: GNode = k ? e.b : e.a, [ox, oz] = outDir(e, n, 8);
    const hosts = n.edges.filter((q) => q !== e && q.cls === 'drive').map((q) => this.lay.streets[q.i]).filter((q) => !q.end[q.e.a === n ? 0 : 1].spur && q.cuts.some((c) => c.depth === 1 && !c.gap));
    if (!hosts.length || sp.prof) return null;
    const dirOf = (q: Street) => outDir(q.e, n, 8);
    const along = (q: Street) => { const [a, b] = dirOf(q); return a * ox + b * oz; };
    const m = hosts.reduce((p, q) => (along(q) > along(p) ? q : p)), hk = (m.e.a === n ? 0 : 1) as 0 | 1;
    const arm = { st: m, end: hk, dx: 0, dz: 0, ang: 0 };
    const [mx, mz] = dirOf(m), sin = Math.max(0.5, Math.abs(mx * oz - mz * ox));
    const right = mx * oz - mz * ox > 0, side = hk === 0 ? (right ? 1 : 0) : right ? 0 : 1;
    const s = armS(arm, 0), [, , dx, dz] = m.e.line.at(s), d = side ? 1 : -1;
    const hw = hwAt(m, s), nx = -dz * d, nz = dx * d, vn = Math.max(0.5, ox * nx + oz * nz), shift = ((ox * dx + oz * dz) / vn) * hw;
    let host = m, hs = side, pos = s + shift;
    if (pos < 0 || pos > m.e.line.len) {
      const nxh = m.end[hk].next;
      if (nxh) { host = nxh.st; hs = nxh.end === hk ? 1 - side : side; pos = armS(nxh, pos < 0 ? -pos : pos - m.e.line.len); }
    }
    const o = this.make('drive', host, hs, pos);
    const sd = host.side[hs];
    if (!sd.curb || host.prof || isShared(host, o.s, hs)) return null;
    o.drive = sp; o.skew = clamp((ox * o.tx + oz * o.tz) / vn, -1.2, 1.2);
    o.back = Math.min(7, e.hw / sin + 0.02); o.flare = 0.9;
    o.half = o.back + 0.6;
    const soft = sp.s.layer === L.gravel || sp.s.layer === L.dirt;
    o.end = ROAD_Y + 0.006;
    if (sp.side[0].curb || sp.side[1].curb || soft || sd.walk) { o.half = o.back + 0.25; return o; }
    let depth = 0, far = 4.2;
    for (let v = 0.6; v <= far; v += 0.2) {
      const [x, z] = at(o, 0, v);
      const w = this.crossing(x, z, o, true);
      if (w) { if (v >= 1.3) depth = v; else depth = -1; break; }
      if (this.inside(x, z) || (v > 1.6 && this.lay.zones.has(x, z, 'parking')) || (this.under(x, z, sp).st?.e.cls === 'drive' && v > 0.8)) { far = v - 0.2; break; }
    }
    if (depth < 0) o.depth = 1.3;
    else o.depth = depth || Math.min(far, e.hw > 3 ? 3 : 2.4);
    const room = (e.line.len - sp.end[1 - k].trim) * vn - hw;
    o.depth = Math.min(o.depth, room);
    if (o.depth < 0.8 || o.back > 6.5) { o.depth = 0; return o; }
    o.half = o.back + clamp(o.depth * 0.3, 0.35, 0.8); o.flare = 1.0;
    for (const q of [-1, 1]) for (const v of [0.5, o.depth]) { const [x, z] = at(o, q * widthAt(o, v), v); if (this.inside(x, z)) { o.depth = 0; return o; } }
    return o;
  }

  private apron(m: ApronMouth): Opening {
    const o = this.make('drive', m.st, m.side, m.s), sd = m.st.side[m.side];
    o.skew = m.skew; o.back = m.back; o.half = m.half; o.flare = 1.0; o.key = -1;
    if (sd.walk || sd.verge) { o.half = o.back + 0.25; o.flare = 0.9; return o; }
    if (!this.trace(o)) o.front.fill(0);
    const f0 = frontAt(o, 0);
    let depth = Math.min(m.run, f0 + 3);
    for (let v = f0 + 0.6; v <= Math.min(m.run, f0 + 7); v += 0.2) {
      if (!this.crossing(...at(o, 0, v), o, true)) continue;
      while (v > f0 + 0.6 && this.crossing(...at(o, 0, v - 0.05), o, true)) v -= 0.05;
      depth = clamp(v + 0.03, f0 + 1.3, Math.max(f0 + 1.3, m.run));
      break;
    }
    o.depth = depth;
    let top = PATH_Y;
    for (const q of [-0.9, 0, 0.9]) top = Math.max(top, this.under(...at(o, q * o.back, depth + 0.05)).lift);
    o.end = Math.min(top, PATH_Y + 0.02) + 0.006;
    const P = this.paved;
    if (P && [-0.9, 0, 0.9].every((a) => P.backs(...at(o, a * o.back, f0 + 0.45), 0.6))) { o.inlaid = true; o.end = P.y; o.depth = Math.min(depth, f0 + 2.2); }
    return o;
  }

  private crossing(x: number, z: number, o: Opening, paved: boolean) {
    for (const { st, k } of this.lay.cover.at(x, z)) {
      const e = st.e;
      if (e.cls !== 'walk' || st.prof) continue;
      const p = e.line.probe(k, x, z, this.pr);
      if (p.d > e.hw || !seen(st, p.s, this.paved ? this.paved.walks(st) : st.vis)) continue;
      const a = e.line.p[k], b = e.line.p[k + 1], l = e.line.s[k + 1] - e.line.s[k] || 1;
      if (Math.abs(((b[0] - a[0]) * o.tx + (b[1] - a[1]) * o.tz) / l) > 0.75 && (!paved || st.s.layer !== L.dirt)) return st;
    }
    return null;
  }

  private ramp(st: Street, s: number, w: number, marked: boolean, side: number): Opening | null {
    const sd = st.side[side];
    if (!sd.curb) return null;
    const o = this.make('ramp', st, side, s);
    if (isShared(st, o.s, side)) return null;
    o.half = o.back = Math.min(1.3, w / 2 - 0.1); o.flare = 1.5; o.key = marked ? 2 : 1;
    if (st.prof || sd.walk) { o.tactile = !!sd.walk; o.half = Math.min(1.2, w / 2); o.flare = 1.3; return o; }
    let way: Edge | undefined, off = 0, best = 3.2;
    const [cx, cz] = at(o, 0, 1.2);
    for (const { e: we, k: i } of this.lay.g.segs.near(cx, cz, 4)) {
      if (we.cls !== 'walk' || we.hidden) continue;
      const q = this.lay.streets[we.i], vis = this.paved ? this.paved.walks(q) : q.vis, a = we.line.p[i], b = we.line.p[i + 1], l = we.line.s[i + 1] - we.line.s[i] || 1;
      if (q.prof || !vis?.length || Math.abs(((b[0] - a[0]) * o.nx + (b[1] - a[1]) * o.nz) / l) < 0.6) continue;
      for (const v of [1.0, 1.8]) {
        const hit = segX(at(o, -4, v), at(o, 4, v), a, b);
        if (!hit) continue;
        const qs = we.line.s[i] + l * hit[1];
        if (!vis.some(([m, n]) => qs > m - 1.5 && qs < n + 1.5)) continue;
        const u = hit[0] * 8 - 4, score = Math.abs(u) + (v - 1) * 0.3;
        if (score < best) { best = score; way = we; off = u; }
      }
    }
    const [bx, bz] = at(o, 0, 1.3), g = this.under(bx, bz);
    if (!way && !(g.hard && g.key !== 'water' && (!g.st || g.st.e.cls === 'walk'))) {
      return marked && g.st?.e.cls === 'drive' ? this.lower(st, side, 0, s, w, marked) : null;
    }
    if (way?.kind === 'steps') return null;
    const give = marked ? 1.6 : 2.8, move = clamp(off, -give, give);
    o.x += o.tx * move; o.z += o.tz * move;
    o.half = o.back = way ? clamp(way.hw + 0.05, 0.92, marked ? 1.5 : 1.3) : marked ? 1.22 : 0.92;
    o.tactile = !(way && way.kind === 'cycleway' && way.tags.foot !== 'yes' && way.tags.foot !== 'designated') && !(way && this.lay.streets[way.i].s.layer === L.dirt);
    if (!this.trace(o)) return this.lower(st, side, move, s, w, marked);
    const f0 = frontAt(o, 0);
    let depth = f0 + 1.9;
    const near = this.crossing(...at(o, 0, f0 + 0.6), o, true);
    if (!near && way) {
      depth = f0 + 2.0;
      for (let v = f0 + 0.8; v < f0 + 4.2; v += 0.25) if (this.crossing(...at(o, 0, v), o, true)) { while (v > f0 + 0.8 && this.crossing(...at(o, 0, v - 0.06), o, true)) v -= 0.06; depth = Math.max(f0 + 1.4, v + 0.03); break; }
    }
    for (let v = f0 + 0.5; v <= depth; v += 0.25) for (const q of [-o.back, 0, o.back]) {
      const [x, z] = at(o, q, v), u = this.under(x, z);
      if (this.inside(x, z) || u.key === 'water' || (u.st && u.st.e.cls !== 'walk')) { depth = v - 0.3; v = 99; break; }
    }
    if (depth < f0 + 1.05) return this.lower(st, side, move, s, w, marked);
    o.depth = depth;
    let top = PATH_Y;
    for (const q of [-1, 0, 1]) top = Math.max(top, this.under(...at(o, q * o.back, depth)).lift);
    o.end = top + 0.008;
    let paved = 0, n = 0;
    for (const a of [-1.6, -0.9, 0, 0.9, 1.6]) for (const b of [0.35, 0.65, 1.05]) {
      const u = a * o.half, g = this.under(...at(o, u, lerp(f0 + CROWN, depth, b)));
      n++; if (g.st?.e.cls === 'walk' && (g.layer === L.sidewalk || g.layer === L.concrete)) paved++;
    }
    o.bare = paved === n;
    const P = this.paved, run = Math.min(depth, f0 + 2.2);
    if (P && [-0.9, 0, 0.9].every((a) => P.backs(...at(o, a * o.back, frontAt(o, a * o.back) + 0.45), 0.6)) && [-1, -0.5, 0, 0.5, 1].every((a) => [0.05, 0.5, 1].every((b) => { const u = a * o.back, f = frontAt(o, u) + 0.35; return P.backs(...at(o, u, lerp(f, Math.max(f, run), b))); }))) {
      o.inlaid = true; o.bare = false; o.end = P.y; o.depth = run;
    }
    return o;
  }

  private lower(st: Street, side: number, move: number, s: number, w: number, marked: boolean): Opening {
    const o = this.make('ramp', st, side, s);
    o.x += o.tx * move; o.z += o.tz * move;
    o.half = o.back = Math.min(1.2, w / 2 - 0.1); o.flare = 1.2; o.key = marked ? 0.6 : 0.5; o.reach = 1.8;
    return o;
  }

  private trace(o: Opening) {
    const span = frontSpan(o), lines: Line[] = [];
    const addSt = (st: Street, side: number, s: number) => {
      const lo = st.end[0].trim, hi = st.e.line.len - st.end[1].trim, a = Math.max(lo, s - 10), b = Math.min(hi, s + 10);
      if (b - a > 0.05) { const d = side ? 1 : -1, pts = st.e.line.slice(a, b); const m = miters(pts); lines.push(new Line(pts.map((p, i) => { const w = d * hwAt(st, i === 0 ? a : i === pts.length - 1 ? b : st.e.line.project(p[0], p[1])[0]); return [p[0] + m[i][0] * w, p[1] + m[i][1] * w] as XZ; }))); }
      return [a <= lo, b >= hi];
    };
    const [l0, l1] = addSt(o.host, o.side, o.s);
    [l0, l1].forEach((on, k) => {
      if (!on) return;
      const en = o.host.end[k];
      if (en.next) addSt(en.next.st, en.next.end === k ? 1 - o.side : o.side, armS(en.next, 0));
      for (const c of en.junction?.corners ?? []) if (cornerOf(c, o.host, k, o.side)) lines.push(c.line);
    });
    const probe = (u: number) => {
      const A = at(o, u, -1.5), B = at(o, u, 3);
      let v = Infinity;
      for (const ln of lines) for (let k = 0; k < ln.p.length - 1; k++) { const h = segX(A, B, ln.p[k], ln.p[k + 1]); if (h) v = Math.min(v, h[0] * 4.5 - 1.5); }
      return v;
    };
    for (let i = 0; i < N_FRONT; i++) {
      const u = lerp(-span, span, i / (N_FRONT - 1)), v = probe(u);
      o.front[i] = v < Infinity ? v : Math.min(probe(u - 0.08), probe(u + 0.08));
    }
    const mid = o.front[N_FRONT >> 1];
    if (!(Math.abs(mid) < 1.8)) return false;
    for (let i = 0; i < N_FRONT; i++) {
      const u = lerp(-span, span, i / (N_FRONT - 1));
      if (Math.abs(u) < o.half && !(Math.abs(o.front[i] - mid) < 1.0)) return false;
    }
    for (let i = (N_FRONT >> 1) + 1; i < N_FRONT; i++) if (!(o.front[i] < LIMIT_OUT)) o.front[i] = o.front[i - 1];
    for (let i = (N_FRONT >> 1) - 1; i >= 0; i--) if (!(o.front[i] < LIMIT_OUT)) o.front[i] = o.front[i + 1];
    o.reach = Math.max(mid, ...o.front) + 0.3;
    return true;
  }

  cut(x: number, z: number, nx: number, nz: number) {
    let c = 0;
    const list = this.around(x, z);
    for (let i = 0; i < list.length; i++) { const v = cutBy(list[i], x, z, nx, nz); if (v > c) c = v; }
    return c;
  }

  on(o: Opening, x: number, z: number) {
    if (!o.depth) return 0;
    const dx = x - o.x, dz = z - o.z, v = dx * o.nx + dz * o.nz;
    if (v > o.depth || v < -1.6) return 0;
    const u = dx * o.tx + dz * o.tz - o.skew * v, a = Math.abs(u);
    if (a > o.half + o.flare) return 0;
    return liftIn(o, u, v);
  }
  pad(x: number, z: number) {
    const list = this.around(x, z);
    for (let i = 0; i < list.length; i++) { const v = this.on(list[i], x, z); if (v) { this.opening = list[i]; this.owner = list[i].host; return v; } }
    return 0;
  }
    owner!: Street;
    opening!: Opening;

  height(b: Band, x: number, z: number) {
    const st = b.st, len = st.e.line.len;
    if (!this.around(x, z).length && (b.s === 0 || b.s === len || !nearEnd(b.s, len))) return CURB_H;
    if (b.s === 0 || b.s === len) {
      const j = st.end[b.s ? 1 : 0].junction;
      if (j) for (const c of j.corners) if (c.a.st === st && (c.sa.curb || c.sb.curb)) { const p = c.line.probeAll(x, z, this.pr); if (p.off < 0 && p.s > 0 && p.s < c.line.len && p.d < 4) return CURB_H * (1 - this.cornerCut(c, p.s)); }
    }
    return CURB_H * (1 - this.cutOn(st, b.s, st.e.line.probe(st.e.line.seg(b.s), x, z, this.pr).off > 0 ? 1 : 0));
  }

  cutOn(st: Street, s: number, side: number) {
    const [x, z, dx, dz] = st.e.line.at(s), d = side ? 1 : -1, hw = hwAt(st, s) * d;
    return Math.max(runout(this, st, s, side), this.cut(x - dz * hw, z + dx * hw, -dz * d, dx * d));
  }
  cornerCut(c: Corner, s: number) {
    const [x, z, dx, dz] = c.line.at(s);
    return this.cut(x, z, dz, -dx);
  }
  stops(st: Street, s0: number, s1: number) {
    const out = runoutStops(this, st, s0, s1, []), [mx, mz] = st.e.line.pt((s0 + s1) / 2);
    for (const o of this.near(mx, mz, (s1 - s0) / 2 + st.e.hw + 6)) {
      const s = st.e.line.project(o.x, o.z)[0];
      const [cx, cz, dx, dz] = st.e.line.at(s);
      if (Math.abs(dx * o.tx + dz * o.tz) < 0.6 || Math.hypot(cx - o.x, cz - o.z) > st.e.hw + o.half + 4) continue;
      const k = dx * o.tx + dz * o.tz, base = s - ((cx - o.x) * o.tx + (cz - o.z) * o.tz) * k;
      for (const u of [-o.half - o.flare, -o.half - o.flare / 2, -o.half, 0, o.half, o.half + o.flare / 2, o.half + o.flare]) { const q = base + u * k; if (q > s0 && q < s1) out.push(q); }
    }
    return out;
  }
}

const cornerGaps = new WeakMap<Layout, [Corner, number, number][]>();
export function openCorner(lay: Layout, c: Corner, a: number, b: number) { const l = cornerGaps.get(lay); if (l) l.push([c, a, b]); else cornerGaps.set(lay, [[c, a, b]]); }

const before = (a: Opening, b: Opening) => (a.kind === 'drive' ? 1 : 0) - (b.kind === 'drive' ? 1 : 0) || a.key - b.key || b.host.e.i - a.host.e.i || b.s - a.s || b.side - a.side || (b.drive?.e.i ?? 0) - (a.drive?.e.i ?? 0);

export const seen = (st: Street, s: number, v = st.vis) => { if (v) for (let i = 0; i < v.length; i++) if (s >= v[i][0] && s <= v[i][1]) return true; return false; };
export const pathLift = (st: Street) => PATH_Y + (st.e.hw > 1.5 ? 0.004 : 0) + (st.s.layer === L.pavers ? 0.003 : 0);

export function cornerOf(c: Corner, st: Street, k: number, side: number) {
  if (!c.sa.curb && !c.sb.curb) return false;
  return (c.a.st === st && c.a.end === k && side === (k === 0 ? 1 : 0)) || (c.b.st === st && c.b.end === k && side === (k === 0 ? 0 : 1));
}

export function at(o: Opening, u: number, v: number): XZ { u += o.skew * v; return [o.x + o.tx * u + o.nx * v, o.z + o.tz * u + o.nz * v]; }
export function frontAt(o: Opening, u: number) {
  const span = frontSpan(o), f = clamp((u + span) / (2 * span), 0, 1) * (N_FRONT - 1), i = Math.min(N_FRONT - 2, Math.floor(f));
  return lerp(o.front[i], o.front[i + 1], f - i);
}
export function backed(o: Opening, x: number, z: number) {
  const u = (x - o.x) * o.tx + (z - o.z) * o.tz;
  return Math.abs(u) <= o.half;
}
export function cutBy(o: Opening, x: number, z: number, nx: number, nz: number) {
  if (nx * o.nx + nz * o.nz < 0.55) return 0;
  const dx = x - o.x, dz = z - o.z, v = dx * o.nx + dz * o.nz;
  if (v < -1.6 || v > o.reach) return 0;
  const out = Math.abs(dx * o.tx + dz * o.tz) - o.half;
  return out <= 0 ? 1 : out >= o.flare ? 0 : 1 - out / o.flare;
}
export function widthAt(o: Opening, v: number) {
  if (o.half === o.back) return o.half;
  const t = clamp(v / o.depth, 0, 1);
  return o.back + (o.half - o.back) * (1 - t) * (1 - t);
}
export function liftIn(o: Opening, u: number, v: number) {
  const f = frontAt(o, u), r = v - f - CROWN;
  if (v < f) return 0;
  return Math.abs(u) > widthAt(o, v) ? 0 : padLift(o, Math.max(0, r), f);
}
export function padLift(o: Opening, r: number, f: number) {
  return lerp(LOW, o.end, clamp(r / Math.max(0.3, o.depth - f - CROWN), 0, 1));
}

export const sideCut = (K: CurbPlan | undefined, lay: Layout, st: Street, s: number, side: number) => (K ? K.cutOn(st, s, side) : lay.cutAt(st, s, side));

export function rampRib(K: CurbPlan, r: Rib, step = 0.5, most = Infinity): Rib {
  const any = (p: XZ, extra: number) => K.around(p[0], p[1]).some((o) => Math.hypot(o.x - p[0], o.z - p[1]) < o.half + o.flare + 3 + extra);
  if (!r.p.some((p, i) => any(p, i ? r.s[i] - r.s[i - 1] : 0))) { if (most === Infinity) return r; step = most; }
  const out: Rib = { p: [r.p[0]], m: [r.m[0]], s: [r.s[0]] };
  for (let i = 1; i < r.p.length; i++) {
    const n = Math.max(1, Math.ceil((r.s[i] - r.s[i - 1]) / step - 0.05));
    for (let k = 1; k <= n; k++) {
      const f = k / n;
      out.p.push([lerp(r.p[i - 1][0], r.p[i][0], f), lerp(r.p[i - 1][1], r.p[i][1], f)]);
      out.m.push([lerp(r.m[i - 1][0], r.m[i][0], f), lerp(r.m[i - 1][1], r.m[i][1], f)]); out.s.push(lerp(r.s[i - 1], r.s[i], f));
    }
  }
  return out;
}
