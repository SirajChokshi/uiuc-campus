import { outside, union } from '../carve.ts';
import type { Fit } from '../place.ts';
import { isConvex } from '../poly.ts';
import { CAPPED, PAINTED, PANE, SKIN } from '../realism/facades.ts';
import { ALL, B, L, R, T, Pen, aoLen } from '../realism/facades-mesh.ts';
import type { KitWall, SiteKit } from '../realism/mf-site-kit.ts';
import { MODE, SURF, TRIM, cloneStyle, pt2, shade, type City, type Detail, type Door, type Edge, type Mass, type MassSite, type Model, type Reg, type Style, type Surf, type Win } from './_api.ts';

export type Span = [number, number];
export interface Rect { s0: number; s1: number; h0: number; h1: number }
export const surf = (c: number, s: number = SURF.plain): Surf => ({ c, s });
export const dim = (s: Surf, k: number): Surf => ({ c: shade(s.c, k), s: s.s });
export const fitOf = (w: { fit?: Fit }): Fit => (w.fit ??= { cuts: [], panels: [], balconies: [], shades: [], crests: [], portals: [], dormers: [], bows: [], bands: [], crossings: [] });
export const less = (a: number, b: number, gaps: Span[]) => outside(a, b, union(gaps)).filter(([p, q]) => q - p > 0.01);
export const hash = (a: number, b: number) => { const v = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453; return v - Math.floor(v); };

type Draw = (g: Ink) => void;
export type Shape = Partial<Win> & Pick<Win, 'w' | 'h' | 'sill' | 'floorH'>;
export interface Sheet { id: number; bay: number; u: number; v: number }
export interface Shed { drop: number; over: number; head: number; reach?: number }
export interface Sash { lower: number; dim: number }
interface Pane { a: number; bw: number; h: number; w: Win; id: number; mid: number; pane: number; skin: number; shed?: Shed; low: number; dim: number; wall: Surf; u: number; v: number; at: { depth: number } }

export class Hall {
  readonly city: City; readonly m: Model; readonly reg: Reg; readonly base: number;
  readonly draws = new Map<number, Draw[]>();
  readonly sides: Side[] = [];
  readonly parts: ((k: SiteKit, on: (f: Side) => KitWall | undefined) => void)[] = [];
  private ids = new Map<string, number>();
  constructor(city: City, m: Model, reg: Reg) { this.city = city; this.m = m; this.reg = reg; this.base = m.base; }

  index(part: number) { return this.m.masses.findIndex((q) => q.part === part); }
  walls(part: number) {
    const i = this.index(part), d = this.m.detail![i];
    return d ? d.walls.map((w) => { const f = new Side(this, i, w); this.sides.push(f); return f; }) : [];
  }
  find(part: number, nx: number, nz: number, x: number, z: number) {
    let best: Side | undefined, gap = Infinity;
    for (const f of this.sides) {
      if (f.q.part !== part || f.e.nx * nx + f.e.nz * nz < 0.9) continue;
      const dx = x - f.e.a[0], dz = z - f.e.a[1], s = dx * f.e.tx + dz * f.e.tz, o = dx * f.e.nx + dz * f.e.nz;
      const d = Math.hypot(Math.max(0, -s, s - f.len), o);
      if (d < gap) { gap = d; best = f; }
    }
    if (!best) throw new Error(`no wall of part ${part} near ${x},${z}`);
    return best;
  }
  restyle(part: number, edit: (st: Style) => void) {
    const d = this.m.detail![this.index(part)];
    if (!d) return;
    const st = cloneStyle(d.style);
    edit(st);
    this.reg(d, st);
    d.style = st;
    for (const w of d.walls) { w.style = st; w.bays = undefined; w.side = undefined; }
  }
  id(w: Win) {
    const key = JSON.stringify(w);
    let id = this.ids.get(key);
    if (id === undefined) this.ids.set(key, (id = this.city.addStyle(w)));
    return id;
  }
  settle() { for (const f of this.sides) { f.glazeAll(); const fit = f.w.fit; if (fit) fit.cuts = [...fit.cuts.filter((c) => c.coat), ...fit.cuts.filter((c) => !c.coat)]; } }
  readonly solids = new Map<number, ((k: MassSite) => void)[]>();
  solid(i: number, f: (k: MassSite) => void) { this.solids.set(i, [...(this.solids.get(i) ?? []), f]); }
  on(i: number, f: Draw, first = false) { const l = this.draws.get(i); if (l) { if (first) l.unshift(f); else l.push(f); } else this.draws.set(i, [f]); }
}

export const win = (o: Shape): Shape => ({
  mode: MODE.punched, recess: 0.16, deep: true, cols: 1, rows: 1, trim: 0xd8ccb4, trimBits: 0, frame: 0xc8ccce, frameW: 0.055,
  band: 0, glass: 0x3a4a52, group: 1, shutter: 0, accent: 0, lift: 0, fit: 1, uneven: 0, barred: true, cut: 1, ...o,
});

export class Side {
  readonly H: Hall; readonly i: number; readonly q: Mass; readonly d: Detail; readonly w: Detail['walls'][number]; readonly e: Edge;
  readonly len: number; readonly foot: number; readonly top: number; readonly crown: number;
  readonly doors: Door[];
  readonly out0: boolean; readonly out1: boolean;
  clad = 0;
  constructor(H: Hall, i: number, w: Detail['walls'][number]) {
    this.H = H; this.i = i; this.w = w; this.e = w.e; this.q = H.m.masses[i]; this.d = H.m.detail![i];
    this.len = w.e.len; this.foot = this.q.y0 - H.base; this.top = this.q.y1 - H.base; this.crown = this.top + this.d.style.parapet;
    this.doors = (H.m.doors ?? []).filter((o) => o.wall === w);
    const ws = this.d.walls, n = ws.length;
    this.out0 = isConvex(ws[(w.i + n - 1) % n].e, w.e); this.out1 = isConvex(w.e, ws[(w.i + 1) % n].e);
  }
  s(t: number) { const e = this.e; return Math.abs(e.tx) > Math.abs(e.tz) ? (t - e.a[0]) / e.tx : (t - e.a[1]) / e.tz; }
  t(s: number) { const e = this.e; return Math.abs(e.tx) > Math.abs(e.tz) ? e.a[0] + e.tx * s : e.a[1] + e.tz * s; }
  span(a: number, b: number): Span { const p = this.s(a), q = this.s(b); return [Math.max(0, Math.min(p, q)), Math.min(this.len, Math.max(p, q))]; }
  open(h: number, a = 0, b = this.len): Span[] {
    const y = this.H.base + h;
    return union(this.w.runs.filter((r) => r.hide < y && (r.clear > 1 || r.hide > this.q.y0)).map((r): Span => [Math.max(a, r.s0), Math.min(b, r.s1)]).filter(([p, q]) => q > p));
  }
  seen(a: number, b: number) {
    let h = -Infinity;
    for (const r of this.w.runs) if (r.s1 > a + 0.02 && r.s0 < b - 0.02) h = Math.max(h, r.hide - this.H.base);
    return h;
  }
  ground(a = 0, b = this.len) {
    let g = -Infinity;
    for (const r of this.w.runs) if (r.s1 > a && r.s0 < b) g = Math.max(g, r.g1 - this.H.base);
    return g;
  }
  get shown() { return this.w.runs.some((r) => r.hide < this.q.y1 - 0.3); }
  coat(a: number, b: number, h0: number, h1: number, c: Surf) {
    if (b - a < 0.01 || h1 - h0 < 0.01) return;
    fitOf(this.w).cuts.push({ s0: a, s1: b, y0: h0 <= this.foot + 0.01 && this.q.grounded ? -1e4 : this.H.base + h0, y1: this.H.base + h1, coat: c, blank: true });
  }
  hole(a: number, b: number, h0: number, h1: number) { fitOf(this.w).cuts.push({ s0: a, s1: b, y0: this.H.base + h0, y1: this.H.base + h1 }); }
  private panes: Pane[] = [];
  private glaze(o: Shape): Win { return { ...this.d.style.win, ...o, base: this.H.base }; }
  window(c: number, lo: number, o: Shape, wall: Surf, mid?: Partial<Win>, shed?: Shed, sash?: Sash) {
    const M = 0.15, w = this.glaze(o), id = this.H.id(w), bw = w.w + 2 * M, a = c - bw / 2, h = lo - w.sill;
    const lit: Win = { ...w, band: 0, trimBits: PANE | PAINTED | (w.trimBits & (TRIM.rail | TRIM.transom | TRIM.surround)) }, pane = this.H.id(lit);
    const low = sash ? this.H.id({ ...lit, glass: sash.lower }) : 0;
    const skin = shed ? this.H.id({ ...w, band: 0, trimBits: SKIN }) : 0;
    const at = { depth: 0 };
    if (id) this.panes.push({ a, bw, h, w, id, pane, skin, shed, low, dim: sash?.dim ?? 1, mid: mid ? this.H.id({ ...w, ...mid }) || id : id, wall, u: (Math.round(a / bw) + 8 * this.w.i) * bw, v: Math.round(h / w.floorH) * w.floorH, at });
    return at;
  }
  glazeAll() {
    const rows = new Map<string, Pane[]>();
    for (const p of this.panes) { const key = `${p.id}:${p.h.toFixed(3)}:${p.wall.c}`; const l = rows.get(key); if (l) l.push(p); else rows.set(key, [p]); }
    interface Strip { a: number; b: number; h0: number; h1: number; rows: Pane[][] }
    const strips: Strip[] = [];
    for (const l of [...rows.values()].sort((p, q) => p[0].h - q[0].h)) {
      l.sort((p, q) => p.a - q.a);
      let run: Pane[] = [];
      const close = () => {
        if (!run.length) return;
        const a = run[0].a, z = run[run.length - 1], b = z.a + z.bw, h0 = z.h, h1 = h0 + z.w.floorH;
        const under = strips.find((s) => Math.abs(s.a - a) < 1e-3 && Math.abs(s.b - b) < 1e-3 && Math.abs(s.h1 - h0) < 1e-3 && s.rows[0].length === run.length && s.rows[0][0].id === z.id);
        if (under) { under.h1 = h1; under.rows.push(run); } else strips.push({ a, b, h0, h1, rows: [run] });
        run = [];
      };
      for (const p of l) {
        const z = run[run.length - 1];
        if (z) {
          const g0 = z.a + z.bw, y0 = this.H.base + p.h, y1 = y0 + p.w.floorH;
          if (p.a - g0 > 3.5 || p.a < g0 - 1e-3 || fitOf(this.w).cuts.some((c) => !c.coat && c.s0 < p.a && c.s1 > g0 && c.y0 < y1 && c.y1 > y0)) close();
        }
        run.push(p);
      }
      close();
    }
    for (const S of strips) {
      this.hole(S.a, S.b, S.h0, S.h1);
      const first = S.rows[0][0], mid = spans(S.rows[0], S.a, S.b);
      this.draw((g) => {
        const m = g.k.m, F = m.facade, B0 = this.H.base;
        if (g.lod > 1) {
          const n = S.rows[0].length, bw = (S.b - S.a) / n;
          m.paint(first.wall, first.mid, bw).wall(this.e, S.a, S.b, B0 + S.h0, B0 + S.h1, first.u / first.bw * bw, first.v);
          m.style = 0; m.bay = 0;
          return;
        }
        if (g.lod) {
          for (const { a, b, bw, u } of mid) {
            if (bw) m.paint(first.wall, first.mid, bw).wall(this.e, a, b, B0 + S.h0, B0 + S.h1, u, first.v);
            else g.paint(first.wall).flat(a, b, S.h0, S.h1, 0);
          }
          m.style = 0; m.bay = 0;
          return;
        }
        const open = !!first.pane && (!!F?.whole || g.fine);
        const drips = open && first.skin ? m.drips : null, P = g.P, wet = Math.max(first.bw, first.w.w + 1.6);
        drips?.begin(m.nv);
        for (const r of S.rows) r.forEach((p, i) => {
          const y0 = B0 + p.h, y1 = y0 + p.w.floorH, nx = r[i + 1], end = p.a + p.bw;
          p.at.depth = 0;
          if (!open) {
            m.paint(p.wall, p.id, p.bw).wall(this.e, p.a, end, y0, y1, p.u, p.v);
            if (nx && nx.a > end + 1e-3) g.paint(p.wall).flat(end, nx.a, p.h, p.h + p.w.floorH, 0);
            return;
          }
          const M = (p.bw - p.w.w) / 2, a = p.a + M, b = a + p.w.w, lo = y0 + p.w.sill, hi = lo + p.w.h;
          let x0 = p.a, x1 = end;
          g.paint(p.wall);
          if (drips && p.shed) {
            const room = (wet - p.bw) / 2, pv = r[i - 1];
            if (pv) x0 -= Math.min(room, (p.a - pv.a - pv.bw) / 2);
            if (nx) x1 += Math.min(room, (nx.a - end) / 2);
            P.du = (Math.round(p.u / p.bw) + 0.5) * wet - (a + b) / 2; P.dv = p.v - y0; P.grid = true;
            m.style = p.skin; m.bay = wet;
            const q = hash(a * 2.3 + this.w.i, lo * 1.7);
            drips.add(p.skin, wet, -P.dv, P.du, { s0: x0, s1: x1, run: false, lip: lo - p.shed.drop, over: p.shed.over * (0.5 + q), sill: lo, head: hi + p.shed.head, floor: y0, ceil: y1, reach: q < 0.2 ? 0 : (p.shed.reach ?? 2) * (0.3 + 0.7 * q) }, p.low ? [p.pane, p.low] : [p.pane]);
          }
          P.front(x0, x1, y0, lo); P.front(x0, x1, hi, y1);
          P.front(x0, a, lo, hi); P.front(b, x1, lo, hi);
          p.at.depth = -p.w.recess;
          const v0 = m.nv, split = p.low ? lo + p.w.h / 2 : lo;
          if (p.low) {
            m.paint({ c: 0x40484c, s: 0 }, p.low, p.bw).wall(this.e, a, b, lo, split, p.u + M, p.v + p.w.sill, p.at.depth);
            const s = aoLen(p.dim);
            for (let v = v0; v < m.nv; v++) { m.f[v * 10 + 3] *= s; m.f[v * 10 + 5] *= s; }
          }
          m.paint({ c: 0x40484c, s: 0 }, p.pane, p.bw).wall(this.e, a, b, split, hi, p.u + M, p.v + p.w.sill + split - lo, p.at.depth);
          g.paint(p.wall);
          if (nx) {
            const to = drips && p.shed ? nx.a - (x1 - end) : nx.a;
            if (to > x1 + 1e-3) P.front(x1, to, y0, y1);
          }
        });
        drips?.end(m.nv);
        m.style = 0; m.bay = 0;
      }, true);
    }
    this.panes = [];
  }
  glass(a: number, b: number, h0: number, h1: number, cols: number, glass: number, coated = false): Sheet {
    const bay = Math.round(((b - a) / cols) * 100) / 100, h = Math.round((h1 - h0) * 100) / 100, sill = 0.5, floorH = Math.max(3.1, h + sill + 0.1);
    const id = this.H.id(this.glaze(win({ mode: coated ? MODE.curtain : MODE.ribbon, w: bay, h, sill, floorH, recess: 0, deep: false, cut: 0, trimBits: CAPPED, frameW: 0.04, glass })));
    return { id, bay, u: (Math.round(a / bay) + 8 * this.w.i) * bay, v: Math.round(h0 / floorH) * floorH + sill };
  }
  part(fn: (w: KitWall, k: SiteKit) => void) { this.H.parts.push((k, on) => { const w = on(this); if (w) fn(w, k); }); }
  draw(f: Draw, first = false) { this.H.on(this.i, (g) => { g.on(this); f(g); }, first); }
  wrap(a: number, b: number, d: number): Span { return [a < 0.01 && this.out0 ? a - d : a, b > this.len - 0.01 && this.out1 ? b + d : b]; }
  xz(s: number, o = 0) { return pt2(this.e, s, o); }
}

interface Stretch { a: number; b: number; bw: number; u: number }
function spans(row: Pane[], a: number, b: number): Stretch[] {
  const out: Stretch[] = [];
  let end = a;
  for (let i = 0; i < row.length;) {
    const p = row[i], pitch = i + 1 < row.length ? row[i + 1].a - p.a : p.bw;
    let j = i + 1;
    while (j < row.length && Math.abs(row[j].a - row[j - 1].a - pitch) < 0.02) j++;
    const bw = j > i + 1 ? (row[j - 1].a - p.a) / (j - i - 1) : p.bw, pad = (bw - p.bw) / 2;
    const from = Math.max(end, p.a - pad), s1 = j === row.length ? b : Math.min(row[j - 1].a + p.bw + pad, (row[j - 1].a + p.bw + row[j].a) / 2);
    if (from > end + 1e-3) out.push({ a: end, b: from, bw: 0, u: 0 });
    out.push({ a: from, b: s1, bw, u: Math.round(p.u / p.bw) * bw + (from - (p.a - pad)) });
    end = s1; i = j;
  }
  return out;
}

export class Ink {
  readonly k: MassSite; readonly P = new Pen(); readonly lod: number; readonly fine: boolean;
  f!: Side;
  constructor(k: MassSite) { this.k = k; this.lod = k.lod; this.fine = k.close; }
  on(f: Side) { this.f = f; this.P.on(this.k.m, f.e); return this; }
  y(h: number) { return this.k.model.base + h; }
  paint(s: Surf) { this.P.paint(s); return this; }
  flat(a: number, b: number, h0: number, h1: number, o = 0.012, ao0 = 1, ao1 = ao0) { this.P.front(a, b, this.y(h0), this.y(h1), o, ao0, ao1); }
  block(a: number, b: number, h0: number, h1: number, d: number, sides = ALL, o0 = 0, bev = 0) {
    if (b - a < 0.005 || h1 - h0 < 0.005) return;
    if (this.lod) { this.flat(a, b, h0, h1, this.lod > 1 ? Math.max(0.08, d) : Math.max(0.03, d * 0.6)); return; }
    this.P.block(a, b, this.y(h0), this.y(h1), o0, d, this.fine ? bev : 0, 1, sides);
  }
  course(a: number, b: number, h0: number, h1: number, d: number, caps = true, back = 0) {
    if (b - a < 0.01) return;
    if (this.lod) { this.flat(a, b, h0, h1, this.lod > 1 ? 0.08 : 0.04); return; }
    const y0 = this.y(h0), y1 = this.y(h1);
    this.mould(a, b, [[0, y0], [d, y0 + 0.03], [d, y1 - 0.02], [back, y1]], caps && this.fine);
  }
  mould(a: number, b: number, sec: [number, number][], caps = true) {
    if (b - a < 0.01) return;
    for (let i = 0; i < sec.length - 1; i++) {
      const [oa, ya] = sec[i], [ob, yb] = sec[i + 1], l = Math.hypot(ob - oa, yb - ya);
      if (l < 1e-5) continue;
      const ny = -(ob - oa) / l, no = (yb - ya) / l, m = this.k.m;
      const [sy, so, ao] = ny < -0.3 ? [ny * 0.3, 1, 0.9] : ny > 0.7 ? [0.8, 0.6, 1] : [ny, no, 1];
      const q = Math.hypot(sy, so);
      m.q(this.P.v(a, ya, oa, 0, sy / q, so / q, ao, a, ya + oa), this.P.v(b, ya, oa, 0, sy / q, so / q, ao, b, ya + oa), this.P.v(b, yb, ob, 0, sy / q, so / q, ao, b, yb + ob), this.P.v(a, yb, ob, 0, sy / q, so / q, ao, a, yb + ob));
    }
    if (caps) for (const [s, dir] of [[a, -1], [b, 1]]) {
      const i0 = this.k.m.nv;
      for (const [o, y] of sec) this.P.v(s, y, o, dir * 0.8, 0, 0.6, 0.95);
      for (let i = 1; i < sec.length - 1; i++) if (dir < 0) this.k.m.tri(i0, i0 + i, i0 + i + 1); else this.k.m.tri(i0, i0 + i + 1, i0 + i);
    }
  }
  post(s: number, w: number, h0: number, h1: number, o: number, g = 0) {
    if (this.lod) this.flat(s - w / 2, s + w / 2, h0, h1, Math.max(0.03, o)); else this.P.post(s, w, this.y(h0), this.y(h1), o, g);
  }
  rail(h: number, t: number, a: number, b: number, o: number, g = 0) {
    if (this.lod) this.flat(a, b, h - t / 2, h + t / 2, Math.max(0.03, o)); else this.P.rail(this.y(h), t, a, b, o, g);
  }
  glass(S: Sheet, a: number, b: number, h0: number, h1: number, o: number) {
    if (!S.id) return;
    const m = this.k.m;
    m.paint({ c: 0x40484c, s: 0 }, S.id, S.bay).wall(this.f.e, a, b, this.y(h0), this.y(h1), S.u, S.v, o);
    m.style = 0; m.bay = 0;
  }
  bar(a: number, b: number, h0: number, h1: number, o: number, g: number) {
    if (!this.fine) { this.flat(a, b, h0, h1, o); return; }
    this.soft(a, b, h0, h1, o, g, b - a > h1 - h0 ? T | B : L | R);
  }
  soft(a: number, b: number, h0: number, h1: number, o: number, g = 0, sides = ALL) {
    if (b - a < 0.005 || h1 - h0 < 0.005) return;
    if (this.lod) { this.flat(a, b, h0, h1, Math.max(0.04, o * 0.6)); return; }
    const P = this.P, y0 = this.y(h0), y1 = this.y(h1);
    P.front(a, b, y0, y1, o);
    const side = (p: number[], ns: number, ny: number) => {
      const ux = p[3] - p[0], uy = p[4] - p[1], uz = p[5] - p[2], vx = p[9] - p[0], vy = p[10] - p[1], vz = p[11] - p[2];
      const flip = (uy * vz - uz * vy) * ns + (uz * vx - ux * vz) * ny < 0;
      const i = [0, 3, 6, 9].map((j) => P.v(p[j], p[j + 1], p[j + 2], ns * 0.45, ny * 0.45, 1, 0.95));
      if (flip) this.k.m.q(i[0], i[3], i[2], i[1]); else this.k.m.q(i[0], i[1], i[2], i[3]);
    };
    if (sides & L) side([a, y0, o, a, y1, o, a, y1, g, a, y0, g], -1, 0);
    if (sides & R) side([b, y0, o, b, y1, o, b, y1, g, b, y0, g], 1, 0);
    if (sides & B) side([a, y0, o, b, y0, o, b, y0, g, a, y0, g], 0, -1);
    if (sides & T) side([a, y1, o, b, y1, o, b, y1, g, a, y1, g], 0, 1);
  }
  lean(p: number[], ds: number, dy: number, a = 0.95, b = a, k = 0.45) {
    const P = this.P, l = Math.hypot(k, 1);
    const ux = p[3] - p[0], uy = p[4] - p[1], uz = p[5] - p[2], vx = p[9] - p[0], vy = p[10] - p[1], vz = p[11] - p[2];
    const flip = (uy * vz - uz * vy) * ds + (uz * vx - ux * vz) * dy + (ux * vy - uy * vx) < 0;
    const i = [0, 3, 6, 9].map((j) => P.v(p[j], p[j + 1], p[j + 2], (ds * k) / l, (dy * k) / l, 1 / l, j < 6 ? a : b, p[j] + p[j + 2] * ds, p[j + 1] + p[j + 2] * dy));
    if (flip) this.k.m.q(i[0], i[3], i[2], i[1]); else this.k.m.q(i[0], i[1], i[2], i[3]);
  }
  reveal(a: number, b: number, h0: number, h1: number, o: number, d: number, inset = 0, sides = ALL, k = 0.6, near = 0.95, far = 0.85) {
    const y0 = this.y(h0), y1 = this.y(h1), p = a + inset, q = b - inset, lo = sides & B ? y0 + inset : y0, hi = y1 - inset;
    if (sides & L) this.lean([a, y0, o, a, y1, o, p, hi, d, p, lo, d], 1, 0, near, far, k);
    if (sides & R) this.lean([b, y0, o, b, y1, o, q, hi, d, q, lo, d], -1, 0, near, far, k);
    if (sides & B) this.lean([a, y0, o, b, y0, o, q, lo, d, p, lo, d], 0, 1, near, far, k);
    if (sides & T) this.lean([a, y1, o, b, y1, o, q, hi, d, p, hi, d], 0, -1, near * 0.92, far * 0.92, k);
  }
  rim(a: number, b: number, h0: number, h1: number, w: number, o: number) {
    this.flat(a, a + w, h0, h1, o); this.flat(b - w, b, h0, h1, o);
    this.flat(a + w, b - w, h0, h0 + w, o); this.flat(a + w, b - w, h1 - w, h1, o);
  }
  around(a: number, b: number, h0: number, h1: number, holes: Rect[], d: number) {
    const hs = holes.filter((r) => r.s1 > a && r.s0 < b && r.h1 > h0 && r.h0 < h1);
    const ys = [...new Set([h0, h1, ...hs.flatMap((r) => [r.h0, r.h1]).filter((v) => v > h0 + 1e-3 && v < h1 - 1e-3)])].sort((p, q) => p - q);
    for (let j = 0; j < ys.length - 1; j++) {
      const mid = (ys[j] + ys[j + 1]) / 2;
      for (const [p, q] of less(a, b, hs.filter((r) => r.h0 < mid && r.h1 > mid).map((r): Span => [r.s0, r.s1]))) this.flat(p, q, ys[j], ys[j + 1], d);
    }
  }
  solid(a: number, b: number, h0: number, h1: number, o0: number, o1: number) {
    const y0 = this.y(h0), y1 = this.y(h1);
    this.P.block(a, b, y0, y1, o0, o1, 0, 1, ALL, 0.9);
    this.P.quad([a, y0, o0, b, y0, o0, b, y1, o0, a, y1, o0], 0, 0, -1, 0.85);
  }
  boss(s: number, h: number, r: number, o0: number, o1: number, n = 12) {
    const y = this.y(h), pts: [number, number][] = [];
    for (let i = 0; i < n; i++) { const t = (i / n) * Math.PI * 2; pts.push([s + Math.cos(t) * r, y + Math.sin(t) * r]); }
    this.P.poly(pts, o1);
    for (let i = 0; i < n; i++) {
      const [p, q] = [pts[i], pts[(i + 1) % n]];
      this.P.quad([p[0], p[1], o1, q[0], q[1], o1, q[0], q[1], o0, p[0], p[1], o0], (p[0] + q[0]) / 2 - s, (p[1] + q[1]) / 2 - y, 0, 0.9, 0.7);
    }
  }
  seamV(s: number, h0: number, h1: number, o: number, w = 0.022) { this.flat(s - w / 2, s + w / 2, h0, h1, o + 0.01); }
  seamH(h: number, a: number, b: number, o: number, w = 0.022) { this.flat(a, b, h - w / 2, h + w / 2, o + 0.01); }
}
