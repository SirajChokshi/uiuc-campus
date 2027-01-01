import { SURF, at, pt2, shade, type Door, type Edge, type MassSite, type MeshBuf, type P3, type Site, type Surf, type Wall } from './_api.ts';
import * as D from './_city-0-kit.ts';
const paint = (c: number, s: number = SURF.plain): Surf => ({ s, c });
const CONCRETE = paint(0xb4afa5, SURF.concrete);
type Hole = [number, number, number, number];

const P = (e: Edge, s: number, y: number, o = 0): P3 => at(e, s, y, o);
function front(m: MeshBuf, e: Edge, s0: number, s1: number, y0: number, y1: number, o: number) { m.wall(e, s0, s1, y0, y1, s0, y0, o); }
function flat(m: MeshBuf, e: Edge, s0: number, s1: number, y: number, o0: number, o1: number, up = 1) { m.faceTo([P(e, s0, y, o0), P(e, s1, y, o0), P(e, s1, y, o1), P(e, s0, y, o1)], 0, up, 0); }
function slabOn(k: MassSite, e: Edge, s0: number, s1: number, y0: number, y1: number, d: number) {
  if (k.lod === 0) k.m.relief(e, s0, s1, y0, y1, d); else front(k.m, e, s0, s1, y0, y1, d);
}
function gableRoof(k: MassSite, e: Edge, c: number, hw: number, y: number, rise: number, o0: number, o1: number, roof: Surf, face: Surf, trim: Surf, ov = 0.3, back = false) {
  const { m, lod } = k, sl = rise / hw, x = hw + ov, ye = y - ov * sl, of = o1 + ov;
  for (const sg of [-1, 1]) {
    const q = [P(e, c + sg * x, ye, o0), P(e, c + sg * x, ye, of), P(e, c, y + rise, of), P(e, c, y + rise, o0)];
    m.paint(roof).faceTo(q, e.tx * sg * sl, 1, e.tz * sg * sl);
    if (lod < 2) {
      const dn = (p: P3, d: number): P3 => [p[0], p[1] - d, p[2]];
      m.paint(trim).faceTo([q[1], q[2], dn(q[2], 0.24), dn(q[1], 0.24)], e.nx, 0, e.nz);
      m.faceTo([q[0], q[1], dn(q[1], 0.18), dn(q[0], 0.18)], e.tx * sg, 0, e.tz * sg);
      if (lod === 0) m.paint(paint(shade(trim.c, 0.9))).faceTo([P(e, c + sg * x, ye - 0.2, o1), P(e, c + sg * x, ye - 0.2, of), P(e, c, y + rise - 0.2, of), P(e, c, y + rise - 0.2, o1)], -e.tx * sg * sl, -1, -e.tz * sg * sl);
    }
  }
  m.paint(face).faceTo([P(e, c - hw, y, o1), P(e, c + hw, y, o1), P(e, c, y + rise, o1)], e.nx, 0, e.nz);
  if (back) m.faceTo([P(e, c - hw, y, o0), P(e, c + hw, y, o0), P(e, c, y + rise, o0)], -e.nx, 0, -e.nz);
}
function vent(k: MassSite, e: Edge, c: number, y: number, w: number, h: number, trim: Surf, o = 0) {
  if (k.lod > 1) return;
  const { m } = k;
  m.paint(trim); front(m, e, c - w / 2 - 0.1, c + w / 2 + 0.1, y - 0.1, y + h + 0.1, o + 0.03);
  m.paint(paint(0x6e6c68, SURF.louver)); front(m, e, c - w / 2, c + w / 2, y, y + h, o + 0.05);
}
function shedHood(k: MassSite, e: Edge, a: number, b: number, y: number, d: number, rise: number, roof: Surf, trim: Surf) {
  const { m, lod } = k;
  m.paint(roof).faceTo([P(e, a, y, d), P(e, b, y, d), P(e, b, y + rise, 0), P(e, a, y + rise, 0)], e.nx * 0.4, 1, e.nz * 0.4);
  if (lod > 1) return;
  m.paint(trim); front(m, e, a, b, y - 0.16, y, d);
  m.paint(paint(shade(trim.c, 0.88))); flat(m, e, a, b, y - 0.16, 0, d, -1);
  m.paint(trim);
  for (const [s, dir] of [[a, -1], [b, 1]]) {
    m.faceTo([P(e, s, y - 0.16, 0), P(e, s, y - 0.16, d), P(e, s, y, d), P(e, s, y + rise, 0)], e.tx * dir, 0, e.tz * dir);
    if (lod === 0) { const q = s - dir * 0.12; m.beam(P(e, q, y - 0.85, 0.05), P(e, q, y - 0.16, d * 0.75), 0.09); m.relief(e, q - 0.05, q + 0.05, y - 0.95, y - 0.16, 0.1, true); }
  }
}
function battens(k: MassSite, w: Wall, s0: number, s1: number, y0: number, y1: number, holes: Hole[], pitch = 0.5) {
  if (k.lod > 1) return;
  const { m } = k, e = w.e, step = k.lod ? pitch * 2 : pitch;
  for (let s = s0 + step / 2; s < s1 - 0.1; s += step) {
    let segs: [number, number][] = [[y0, y1]];
    for (const h of holes) if (s > h[0] - 0.2 && s < h[1] + 0.2) segs = segs.flatMap(([a, b]): [number, number][] => [[a, Math.min(b, h[2] - 0.18)], [Math.max(a, h[3] + 0.22), b]]);
    for (const [a, b] of segs) if (b - a > 0.15) { if (k.lod) front(m, e, s - 0.05, s + 0.05, a, b, 0.03); else m.relief(e, s - 0.035, s + 0.035, a, b, 0.03, true); }
  }
}

const CFG: { u: number[]; n: number[]; o: number[]; fh: number; pl: number; step: number; seams: number[]; porch: boolean; col: number; brick: number } = {"u": [0.33616, -0.9418], "n": [0.9418, 0.33616], "o": [472.2, -1141.3], "fh": 3.2, "pl": 0.7, "step": 0.9, "seams": [6.178, 29.816], "porch": true, "col": 10134426, "brick": 9071192};
const TRIM = paint(0xe2ddd0), SOFT = paint(0xc8c3b6);
const alongU = (x: number, z: number) => (x - CFG.o[0]) * CFG.u[0] + (z - CFG.o[1]) * CFG.u[1];
const sOf = (e: Edge, u: number) => (u - alongU(e.a[0], e.a[1])) * (e.tx * CFG.u[0] + e.tz * CFG.u[1]);
const facing = (w: Wall) => w.e.nx * CFG.n[0] + w.e.nz * CFG.n[1];

function shared(k: MassSite, w: Wall, ds: Door[]) {
  const { m, lod } = k, e = w.e, [d, o] = ds, c = (d.s + o.s) / 2, hw = 2.1, dep = CFG.step + 1.3;
  const fl = Math.max(d.ground + d.rise, o.ground + o.rise), y = fl + d.h + 0.5;
  if (lod && !k.col) { m.paint(CONCRETE); flat(m, e, c - hw, c + hw, fl + 0.015, 0, dep); front(m, e, c - hw, c + hw, fl - 0.8, fl + 0.015, dep); }
  else D.steps(k, w, { s0: c - hw, s1: c + hw, top: fl + 0.015, ground: Math.min(d.ground, o.ground), landing: dep, rails: 'none', color: CONCRETE });
  m.paint(TRIM);
  for (const s of [c - hw + 0.15, c + hw - 0.15]) {
    if (lod && !k.col) front(m, e, s - 0.12, s + 0.12, fl, y - 0.25, dep - 0.05);
    else m.ebox(e, s - 0.1, s + 0.1, fl, y - 0.25, dep - 0.25, dep - 0.05, 3);
  }
  if (k.col) return;
  if (!lod) { m.ebox(e, c - hw, c + hw, y - 0.25, y, 0, dep, 2); for (const q of ds) D.entrance(k, q, { kind: 'casing', head: 'plain', width: 0.13, color: TRIM }); }
  else {
    front(m, e, c - hw, c + hw, y - 0.25, y, dep);
    if (lod === 1) {
      m.paint(SOFT); flat(m, e, c - hw, c + hw, y - 0.25, 0, dep, -1);
      for (const sg of [-1, 1]) m.faceTo([P(e, c + sg * hw, y - 0.25, 0), P(e, c + sg * hw, y - 0.25, dep), P(e, c + sg * hw, y, dep), P(e, c + sg * hw, y, 0)], e.tx * sg, 0, e.tz * sg);
      m.paint(TRIM); for (const q of ds) front(m, e, q.s - q.w / 2 - 0.13, q.s + q.w / 2 + 0.13, fl + q.h, fl + q.h + 0.13, 0.05);
    }
  }
  gableRoof(k, e, c, hw, y, 1.15, 0, dep, k.detail.style.roof, paint(CFG.col, SURF.siding), TRIM, 0.2);
}

function dormer(k: MassSite, e: Edge, c: number, hw: number, wall: Surf) {
  const { m, lod } = k, R = k.detail.roof;
  const hAt = (o: number) => R.heightAt(...pt2(e, c, o));
  const of = -0.6, ob = -4.6, y0 = hAt(of) - 0.1, y1 = y0 + 1.3, y2 = Math.max(y1 + 0.3, hAt(ob) - 0.05);
  m.paint(k.detail.style.roof).faceTo([P(e, c - hw - 0.15, y1, of + 0.25), P(e, c + hw + 0.15, y1, of + 0.25), P(e, c + hw + 0.15, y2, ob), P(e, c - hw - 0.15, y2, ob)], 0, 1, 0);
  m.paint(wall); front(m, e, c - hw, c + hw, y0 - 0.3, y1, of);
  if (lod > 1) return;
  for (const sg of [-1, 1]) m.faceTo([P(e, c + sg * hw, y0 - 0.3, of), P(e, c + sg * hw, y2, ob), P(e, c + sg * hw, y1, of)], e.tx * sg, 0, e.tz * sg);
  m.paint(TRIM); front(m, e, c - hw + 0.3, c + hw - 0.3, y0 + 0.25, y1 - 0.3, of + 0.03);
  front(m, e, c - hw - 0.15, c + hw + 0.15, y1 - 0.2, y1, of + 0.25);
  m.paint(paint(0x77756f, SURF.louver)); front(m, e, c - hw + 0.45, c + hw - 0.45, y0 + 0.38, y1 - 0.43, of + 0.05);
  if (lod === 0) { m.paint(SOFT); flat(m, e, c - hw - 0.15, c + hw + 0.15, y1 - 0.2, of, of + 0.25, -1); }
}

const walks = new WeakMap<Door, number>();
function walk(k: MassSite, d: Door, c: number, hw: number) {
  const to = walks.get(d), e = d.wall.e;
  if (!to || k.col || k.lod > 1) return;
  const G = (s: number, o: number): P3 => { const [x, z] = pt2(e, s, o); return [x, k.groundY(x, z) + 0.04, z]; };
  const n = Math.max(1, Math.ceil(to / (k.lod ? 5 : 1.5)));
  k.m.paint(CONCRETE);
  for (let i = 0; i < n; i++) k.m.faceTo([G(c - hw, (to * i) / n), G(c + hw, (to * i) / n), G(c + hw, (to * (i + 1)) / n), G(c - hw, (to * (i + 1)) / n)], 0, 1, 0);
}

function build(k: MassSite) {
  if (k.lod === 2 && !k.col) farWalls(k);
  const { m, lod } = k, B = k.model.base, top = k.mass.y1;
  const fronts = k.detail.walls.filter((q) => facing(q) > 0.9 && q.e.len > 5);
  const on = (w: Wall) => k.doors.filter((d) => d.wall === w).sort((a, b) => a.s - b.s);
  const mid = fronts.find((w) => { const ds = on(w); return ds.length === 2 && ds[1].s - ds[0].s < 3; });
  if (mid) {
    const ds = on(mid);
    walk(k, ds[0], (ds[0].s + ds[1].s) / 2, 1.3);
    if (CFG.porch) shared(k, mid, ds);
    else {
      const fl = Math.max(...ds.map((d) => d.ground + d.rise));
      D.steps(k, mid, { s0: ds[0].s - 0.9, s1: ds[1].s + 0.9, top: fl + 0.015, ground: Math.min(ds[0].ground, ds[1].ground), landing: 1.2, rails: 'none', color: CONCRETE });
      if (!k.col) {
        if (lod < 2) for (const q of ds) D.entrance(k, q, { kind: 'casing', head: 'plain', width: 0.13, color: TRIM });
        shedHood(k, mid.e, ds[0].s - 0.9, ds[1].s + 0.9, fl + ds[0].h + 0.3, 1.3, 0.45, k.detail.style.roof, TRIM);
      }
    }
  }
  for (const d of k.doors) {
    if (d.wall === mid) continue;
    walk(k, d, d.s, 0.75);
    if (lod && !k.col) { const t = d.ground + d.rise + 0.015, o = 1.6 + (d.seat ?? 0); m.paint(CONCRETE); flat(m, d.wall.e, d.s - 0.9, d.s + 0.9, t, d.seat ?? 0, o); front(m, d.wall.e, d.s - 0.9, d.s + 0.9, t - 0.8, t, o); }
    else D.stoop(k, d, { width: 1.8, landing: 1.0 + 0.6, rails: 'none', color: CONCRETE });
    if (k.col || lod > 1) continue;
    const [a, b] = d.room ?? [d.s - 0.8, d.s + 0.8], e = d.wall.e, y = B + 2.75;
    m.paint(TRIM);
    slabOn(k, e, a - 0.16, a, B + CFG.pl, y, 0.05); slabOn(k, e, b, b + 0.16, B + CFG.pl, y, 0.05); slabOn(k, e, a - 0.16, b + 0.16, y, y + 0.18, 0.05);
  }
  if (k.col) return;
  if (mid) for (const sg of [-1, 1]) dormer(k, mid.e, mid.e.len / 2 + sg * 2.8, 1.9, k.detail.style.wall);
  m.paint(paint(CFG.brick, SURF.brick2));
  for (const q of k.detail.walls) for (const r of q.runs) {
    if (r.hide > B + CFG.pl || (lod > 1 && facing(q) < 0.9)) continue;
    if (lod > 1) { front(m, q.e, r.s0, r.s1, B - 0.6, B + CFG.pl, 0.16); continue; }
    let a = r.s0;
    for (const d of [...on(q), null]) {
      const b = d ? (d.room ? d.room[0] : d.s - d.w / 2 - 0.13) : r.s1;
      if (b - a > 0.05) slabOn(k, q.e, a, b, B - 0.6, B + CFG.pl, 0.05);
      if (d) a = d.room ? d.room[1] : d.s + d.w / 2 + 0.13;
    }
  }
  if (lod > 1) return;
  D.budget(k, [4000, 700, 100]);
  m.paint(TRIM);
  for (const q of k.detail.walls) for (const r of q.runs) {
    if (r.hide > B + 1) continue;
    for (const f of [1, 2]) slabOn(k, q.e, r.s0, r.s1, B + f * CFG.fh - 0.13, B + f * CFG.fh + 0.13, 0.06);
    if (q.e.len < 5 || facing(q) < -0.9) continue;
    for (const s of [0, q.e.len - 0.16]) slabOn(k, q.e, s, s + 0.16, B + CFG.pl, top - 0.3, 0.04);
  }
  for (const w of fronts) if (w !== mid) for (const u of CFG.seams) { const s = sOf(w.e, u); if (s > 1 && s < w.e.len - 1) slabOn(k, w.e, s - 0.1, s + 0.1, B + CFG.pl, top - 0.3, 0.04); }
  D.eaves(k, fronts, { frieze: 0.28, color: TRIM });
  if (mid) {
    const holes: Hole[] = [...D.windows(k, mid).map((o): Hole => [o.s0, o.s1, o.sill, o.y1]), ...on(mid).map((d): Hole => [d.s - d.w / 2, d.s + d.w / 2, B, d.ground + d.rise + d.h])];
    m.paint(paint(shade(CFG.col, lod ? 0.9 : 1.06)));
    battens(k, mid, 0.1, mid.e.len - 0.1, B + CFG.pl, top - 0.3, holes, 0.5);
  }
  if (!lod) D.surround(k, D.windows(k, fronts), { casing: 0.13, head: { kind: 'cap', h: 0.16, d: 0.1 }, sill: 'wood', color: TRIM });
  else for (const w of fronts) for (const p of w.fit?.panels ?? []) {
    if (!p.win || !p.id || p.depth || p.n !== 1) continue;
    const c = p.a + p.bw / 2, hw = p.win.w / 2, u = p.bw * (p.index % 20) + p.bw / 2;
    for (let r = 0; r < p.rows; r++) {
      const v = r * p.win.floorH + p.win.sill, y = p.base + v;
      m.paint(TRIM); front(m, w.e, c - hw - 0.13, c + hw + 0.13, y - 0.1, y + p.win.h + 0.16, 0.04);
      m.paint(p.wall, p.id, p.bw).wall(w.e, c - hw, c + hw, y, y + p.win.h, u - hw, v, 0.07);
    }
  }
  if (lod === 0) D.surround(k, D.windows(k, k.detail.walls.filter((q) => Math.abs(facing(q)) < 0.1 && q.e.len > 5)), { casing: 0.12, head: false, sill: 'wood', color: TRIM });
}

function farWalls(k: MassSite) {
  const m = k.m, q = k.mass, foot = q.grounded ? Math.min(q.y0, q.foot) - 1.5 : q.y0, top = k.top, E = 0.02, LIFT = 0.08;
  for (const w of k.detail.walls) {
    const ps = w.fit?.panels ?? [], e = w.e;
    if (!ps.length || w.runs.length !== 1 || w.runs[0].hide > foot || w.runs[0].s1 - w.runs[0].s0 < e.len - 0.05) continue;
    const lo = Math.min(0, ...ps.map((p) => p.depth)) - E, hi = Math.max(0, ...ps.map((p) => p.depth)) + E;
    const { f, idx } = m, gone = new Set<number>();
    for (let i = m.ni - 3, last = m.ni; i >= 0 && last - i < 6000; i -= 3) {
      let inside = true, front = true, s0 = Infinity, s1 = -Infinity, y0 = Infinity, y1 = -Infinity;
      for (let j = 0; j < 3; j++) {
        const v = idx[i + j] * 10, dx = f[v] - e.a[0], dz = f[v + 2] - e.a[1], s = dx * e.tx + dz * e.tz, o = dx * e.nx + dz * e.nz, y = f[v + 1];
        if (s < -E || s > e.len + E || o < lo || o > hi || y < foot - E || y > top + E) { inside = false; break; }
        if (Math.abs(o) > E) front = false;
        s0 = Math.min(s0, s); s1 = Math.max(s1, s); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
      }
      if (!inside) continue;
      const v = idx[i] * 10;
      if (front ? f[v + 3] * e.nx + f[v + 5] * e.nz > 0.99 : ps.some((p) => Math.abs(p.depth) > 0.01 && s0 > p.s0 - E && s1 < p.s1 + E && y0 > (p.y0 <= q.y0 + 0.01 ? foot : p.y0) - E && y1 < p.y1 + E)) { gone.add(i); last = i; }
    }
    const same = (a: Surf, b: Surf) => a.s === b.s && a.c === b.c;
    const whole = ps.find((p) => !p.win && !p.depth && p.s0 < E && p.s1 > e.len - E && p.y0 <= q.y0 + E && p.y1 > top - E), skin = whole?.wall ?? w.style.wall;
    const live = ps.filter((p) => p !== whole && p.y0 < top - 0.01 && (p.win || Math.abs(p.depth) > 0.01 || (!same(p.wall, skin) && !ps.some((o) => o.win && Math.abs(o.s0 - p.s0) < E && Math.abs(o.s1 - p.s1) < E))));
    if (gone.size <= (1 + live.length) * 6) continue;
    let n = Math.min(...gone);
    for (let i = n; i < m.ni; i += 3) if (!gone.has(i)) { idx[n++] = idx[i]; idx[n++] = idx[i + 1]; idx[n++] = idx[i + 2]; }
    m.ni = n;
    m.paint(skin).wall(e, 0, e.len, foot, top, 0, foot - q.y0);
    live.forEach((p, r) => {
      const o = LIFT + 0.04 * live.slice(0, r).filter((b) => b.s0 < p.s1 - E && b.s1 > p.s0 + E && b.y0 < p.y1 - E && b.y1 > p.y0 + E).length;
      const wall: Surf = p.depth < -0.01 ? { s: p.wall.s, c: shade(p.wall.c, 0.8) } : p.wall, y0 = Math.max(foot, p.y0), y1 = Math.min(top, p.y1);
      if (p.win && p.id) {
        const a = Math.max(p.s0, p.a), b = Math.min(p.s1, p.a + p.n * p.bw), c = Math.max(y0, p.base), d = Math.min(y1, p.base + p.rows * p.win.floorH);
        m.paint(wall, p.id, p.bw).wall(e, a, b, c, d, a - p.a + p.bw * (p.index % 20), c - p.base, o);
      } else m.paint(wall).wall(e, p.s0, p.s1, y0, y1, p.s0, y0 - q.y0, o);
    });
  }
}

export default {
  id: 'osm:way/1312435606',
  arrange(city, model, reg) { D.prepare(city, model, reg, { doors: 'all' });
    for (const d of model.doors ?? []) for (let o = 0.5; o <= 9; o += 0.25) {
      const [x, z] = pt2(d.wall.e, d.s, o);
      if (city.geo.roadsNear(x, z, 6).some((h) => h.dist < h.road.width / 2 + 0.1)) { walks.set(d, o + 0.2); break; }
    }
  },
  draw: build,
  collide: build,
} satisfies Site;
