import { SURF, at, pt2, shade, type Door, type Edge, type MassSite, type Model, type P3, type Site, type Surf, type Wall } from './_api.ts';
import * as D from './_city-0-kit.ts';

const TRIM: Surf = { s: SURF.plain, c: 0xe9e4d8 };
const SOFFIT: Surf = { s: SURF.plain, c: 0xd6d1c5 };
const CONC: Surf = { s: SURF.concrete, c: 0xbdb7ac };
const VENT: Surf = { s: SURF.louver, c: 0xd8d3c7 };

const walks = new WeakMap<Door, (s: number) => number>();
const flat = (k: MassSite, e: Edge, a: number, b: number, y: number, o0: number, o1: number, up: number) =>
  k.m.faceTo([at(e, a, y, o0), at(e, b, y, o0), at(e, b, y, o1), at(e, a, y, o1)], 0, up, 0);
const cheek = (k: MassSite, e: Edge, s: number, y0: number, y1: number, o0: number, o1: number, d: number) =>
  k.m.faceTo([at(e, s, y0, o0), at(e, s, y0, o1), at(e, s, y1, o1), at(e, s, y1, o0)], e.tx * d, 0, e.tz * d);

function porchOf(w: Wall) {
  const p = w.fit?.panels.find((q) => q.entered && q.depth < -0.5);
  const bal = (w.fit?.balconies ?? []).filter((q) => q.kind === 'loggia').sort((a, b) => a.s0 - b.s0);
  return p && bal.length === 2 ? { p, bal } : undefined;
}

function walk(k: MassSite, d: Door, a: number, b: number, from: number) {
  const edge = walks.get(d), e = d.wall.e;
  if (k.col || k.lod > 1 || !edge) return;
  const ta = Math.max(from, edge(a)), tb = Math.max(from, edge(b));
  if (Math.min(ta, tb) - from < 0.15) return;
  const G = (s: number, o: number): P3 => { const [x, z] = pt2(e, s, o); return [x, k.groundY(x, z) + 0.06, z]; };
  const n = Math.max(1, Math.ceil((Math.max(ta, tb) - from) / 1));
  const at2 = (i: number, t: number) => from + ((t - from) * i) / n;
  k.m.paint(CONC);
  for (let i = 0; i < n; i++) k.m.faceTo([G(a, at2(i, ta)), G(b, at2(i, tb)), G(b, at2(i + 1, tb)), G(a, at2(i + 1, ta))], 0, 1, 0);
}

function porch(k: MassSite, w: Wall) {
  const q = porchOf(w);
  if (!q) return;
  const { m, lod } = k, e = w.e, { p, bal } = q, st = w.style;
  const doors = k.doors.filter((d) => d.wall === w && d.s > p.s0 && d.s < p.s1).sort((a, b) => a.s - b.s);
  if (!doors.length) return;
  const y = Math.max(...doors.map((d) => d.ground + d.rise)) + 0.015, g = Math.min(...doors.map((d) => d.ground));
  const c = (doors[0].s + doors[doors.length - 1].s) / 2, back = p.depth, ceil = p.y1, po = -0.28, hw = 0.24;
  const piers = [p.s0 + hw, bal[0].s1, bal[1].s0, p.s1 - hw];
  const n = Math.max(1, Math.ceil((y - g) / 0.18)), run = (n - 1) * 0.32, sa = piers[1] + hw, sb = piers[2] - hw;

  m.paint(CONC);
  if (k.col) {
    flat(k, e, p.s0, p.s1, y, back, 0, 1);
    m.faceTo([at(e, sa, y, 0), at(e, sb, y, 0), at(e, sb, g, run + 0.32), at(e, sa, g, run + 0.32)], 0, 1, 0);
  } else {
    flat(k, e, p.s0, p.s1, y, back, 0, 1);
    m.wall(e, sa, sb, g - 0.5, y, sa, 0, 0);
    m.paint(st.plinth).wall(e, p.s0, sa, g - 0.5, y, p.s0, 0, 0);
    m.wall(e, sb, p.s1, g - 0.5, y, sb, 0, 0);
    m.paint(CONC);
    for (let i = 1; i < n; i++) m.ebox(e, sa, sb, g - 0.5, y - ((y - g) * i) / n, (i - 1) * 0.32, i * 0.32, 1);
    walk(k, doors[0], sa, sb, run - 0.05);
  }

  const beam = ceil - 0.22;
  for (const s of piers) {
    m.paint(st.plinth).ebox(e, s - hw, s + hw, g - 0.3, beam, po - hw, po + hw, 3);
    if (lod === 0 && !k.col) m.paint(TRIM).ebox(e, s - hw - 0.04, s + hw + 0.04, beam - 0.1, beam, po - hw - 0.04, po + hw + 0.04);
  }
  for (const [a, b] of [[piers[0] + hw, piers[1] - hw], [piers[2] + hw, piers[3] - hw]]) D.railing(k, w, { path: [[a, y, po], [b, y, po]], kind: 'picket', h: 0.9, pitch: 4, color: TRIM });
  if (k.col) return;
  const ha = bal[0].s1 + 0.12, hb = bal[1].s0 - 0.12;
  m.paint(TRIM).ebox(e, p.s0 - 0.05, ha, beam, bal[0].y + 0.04, po - 0.2, 0.06);
  m.ebox(e, hb, p.s1 + 0.05, beam, bal[0].y + 0.04, po - 0.2, 0.06);
  for (const b of bal) {
    if (lod > 1) { m.paint(TRIM).wall(e, b.s0, b.s1, b.y + 0.85, b.y + 1.0, 0, 0, 0.03); continue; }
    D.railing(k, w, { path: [[b.s0 + 0.05, b.y, -0.12], [b.s1 - 0.05, b.y, -0.12]], kind: 'picket', h: 1.0, pitch: 1.8, color: TRIM });
    for (const s of [b.s0 + 0.09, b.s1 - 0.09]) m.paint(TRIM).ebox(e, s - 0.09, s + 0.09, b.y, b.y + b.h, -0.21, -0.03, 3);
    m.paint(TRIM).wall(e, b.s0 - 0.05, b.s1 + 0.05, b.y + b.h - 0.22, b.y + b.h + 0.05, 0, 0, 0.03);
  }
  if (lod > 1) return;
  m.paint(SOFFIT);
  flat(k, e, p.s0, ha, ceil - 0.02, back, 0, -1);
  flat(k, e, hb, p.s1, ceil - 0.02, back, 0, -1);

  let t = p.s0;
  m.paint(st.plinth);
  for (const d of doors) { m.wall(e, t, d.s - d.w / 2, y, y + 0.5, t, 0, back + 0.02); t = d.s + d.w / 2; }
  m.wall(e, t, p.s1, y, y + 0.5, t, 0, back + 0.02);
  cheek(k, e, p.s0 + 0.02, y, y + 0.5, back, po, 1); cheek(k, e, p.s1 - 0.02, y, y + 0.5, back, po, -1);

  const h0 = y + doors[0].h + 0.1, h1 = h0 + 0.14, out = 0.45, top = Math.max(h1 + 0.5, ceil + 0.95), roof: Surf = { s: st.roof.s, c: shade(st.roof.c, 0.85) };
  const yAt = (o: number) => h1 + ((top - h1) * (out - o)) / (out - back);
  m.paint(TRIM).ebox(e, ha, hb, h0, h1, back, out, 2);
  m.paint(roof).faceTo([at(e, ha - 0.05, h1, out + 0.05), at(e, hb + 0.05, h1, out + 0.05), at(e, hb + 0.05, top, back), at(e, ha - 0.05, top, back)], 0, 1, 0);
  m.paint(TRIM);
  for (const [s, d] of [[ha, -1], [hb, 1]]) m.faceTo([at(e, s, h1, back), at(e, s, h1, out), at(e, s, top, back)], e.tx * d, 0, e.tz * d);
  if (yAt(0) < ceil + 0.2) m.paint(p.wall).wall(e, ha, hb, yAt(0) - 0.02, Math.max(ceil, bal[0].y) + 0.2, ha, 0, 0.01);
  if (lod === 0) {
    m.paint(TRIM);
    for (const s of [ha + 0.2, hb - 0.2]) {
      m.ebox(e, s - 0.06, s + 0.06, h0 - 0.8, h0, back, back + 0.12, 3);
      m.beam(at(e, s, h0 - 0.75, back + 0.1), at(e, s, h0 - 0.02, back + 1.1), 0.1);
    }
  }
  for (const d of doors) D.entrance(k, d, { kind: 'casing', width: 0.13, color: TRIM });

  const vent = (f: Edge, s: number, lo: number, h: number) => {
    const v0 = lo + h * 0.42, v1 = v0 + 0.8;
    m.paint(TRIM).relief(f, s - 0.95, s + 0.95, v0 - 0.12, v1 + 0.12, 0.05, lod > 0);
    m.paint(VENT).wall(f, s - 0.83, s + 0.83, v0, v1, 0, 0, 0.065);
  };
  for (const q of w.fit?.crests ?? []) if (q.kind === 'gable' && q.rise > 2.2) vent(e, (q.s0 + q.s1) / 2, q.y, q.rise);
  for (const gw of k.detail.roof.walls) {
    if (gw.e.nx * e.nx + gw.e.nz * e.nz < 0.95) continue;
    const top = gw.pts.reduce((u, v) => (v[1] > u[1] ? v : u)), lo = Math.min(...gw.pts.map((v) => v[1]));
    const f = gw.e, s = (top[0] - f.a[0]) * f.tx + (top[2] - f.a[1]) * f.tz, [mx, mz] = pt2(e, c, 0);
    if (top[1] - lo < 2.2 || Math.hypot(top[0] - mx, top[2] - mz) > 3) continue;
    vent(f, s, lo, top[1] - lo);
    break;
  }
}

function dropHood(k: MassSite, d: Door, end: number) {
  const { f, c, idx } = k.m, e = d.wall.e, st = d.wall.style, head = d.ground + d.rise + d.h, hw = d.w / 2 + 0.56;
  for (let i = end - 3; i >= 0; i -= 3) {
    const v0 = idx[i], sf = c[v0 * 4 + 3];
    if ((sf !== st.trim.s && sf !== st.roof.s) || f[v0 * 10 + 1] < head + 0.1 || f[v0 * 10 + 9] !== 0) continue;
    let inside = true;
    for (let j = 0; j < 3 && inside; j++) {
      const q = idx[i + j] * 10, dx = f[q] - e.a[0], dz = f[q + 2] - e.a[1], s = dx * e.tx + dz * e.tz, o = dx * e.nx + dz * e.nz, y = f[q + 1];
      inside = Math.abs(s - d.s) < hw && o > -0.02 && o < 1.05 && y > head + 0.1 && y < head + 1.05;
    }
    if (inside) idx[i + 1] = idx[i + 2] = v0;
  }
}

function wing(k: MassSite, d: Door, end: number) {
  const w = d.wall, e = w.e, st = w.style, { m, lod } = k;
  const q = w.fit?.panels.find((p) => p.blank && p.s0 < d.s && p.s1 > d.s && p.y0 < k.mass.y0 + 1);
  if (!q) return;
  const dir = d.s - q.s0 < q.s1 - d.s ? 1 : -1, inner = dir > 0 ? q.s0 : q.s1, outer = dir > 0 ? q.s1 : q.s0;
  const free = Math.abs(inner - (dir > 0 ? 0 : e.len)) > 0.1;
  const S = (u: number) => inner + dir * u, L = Math.abs(outer - inner), u = Math.abs(d.s - inner);
  const span = (u0: number, u1: number): [number, number] => (dir > 0 ? [S(u0), S(u1)] : [S(u1), S(u0)]);
  const box = (u0: number, u1: number, y0: number, y1: number, o0: number, o1: number, open = 0) => { const [a, b] = span(u0, u1); m.ebox(e, a, b, y0, y1, o0, o1, open); };
  const P = (v: number, h: number, o: number) => at(e, S(v), h, o);
  const g = d.ground, y = g + d.rise + 0.015, head = g + d.rise + d.h, n = Math.max(1, Math.ceil(d.rise / 0.17)), run = (n - 1) * 0.32;
  const room = walks.get(d)?.(d.s) ?? 9, dep = Math.max(1.25, Math.min(1.7, room - run - 0.3));
  const u0 = 0, u1 = L - 0.15, sa = u - 0.95, sb = u + 0.95;
  const ceil = head + 0.1, eave = ceil + 0.16, ro = dep + 0.12;
  let lim = k.mass.y1;
  for (const o of D.windows(k, w)) if (o.y0 > head && o.s1 > q.s0 && o.s0 < q.s1) lim = Math.min(lim, o.y0 - 0.15);
  const rise = Math.max(0.2, Math.min(0.5, lim - eave)), gab = Math.max(0.3, Math.min(0.6, lim - eave));
  const posts = [u1 - 0.2, sb + 0.2, ...(free ? [0.3] : [])], po = dep - 0.2;

  if (k.col) {
    const [a, b] = span(u0, u1), [c0, c1] = span(sa, sb);
    flat(k, e, a, b, y, 0, dep, 1);
    m.faceTo([at(e, c0, y, dep), at(e, c1, y, dep), at(e, c1, g, dep + run + 0.32), at(e, c0, g, dep + run + 0.32)], 0, 1, 0);
  } else {
    if (lod < 2) dropHood(k, d, end);
    m.paint(st.plinth); box(u0, u1, g - 0.6, y - 0.08, 0, dep, 3);
    m.paint(CONC); box(u0, u1 + 0.02, y - 0.08, y, 0, dep + 0.02, 1);
    box(sa, sb, g - 0.6, y, dep, dep + 0.03, 1);
    if (lod < 2) for (let i = 1; i < n; i++) box(sa, sb, g - 0.6, y - ((y - g) * i) / n, dep + (i - 1) * 0.32, dep + i * 0.32, 1);
    const [c0, c1] = span(sa + 0.1, sb - 0.1);
    walk(k, d, c0, c1, dep + run - 0.05);
  }
  for (const v of posts) {
    if (lod > 1 && !k.col) { m.paint(TRIM); box(v - 0.1, v + 0.1, y, ceil, po - 0.1, po + 0.1, 3); continue; }
    m.paint(st.plinth); box(v - 0.2, v + 0.2, y, y + 0.85, po - 0.2, po + 0.2, 3);
    if (lod === 0 && !k.col) { m.paint(CONC); box(v - 0.23, v + 0.23, y + 0.85, y + 0.92, po - 0.23, po + 0.23); }
    m.paint(TRIM); box(v - 0.09, v + 0.09, y + 0.85, ceil, po - 0.09, po + 0.09, 3);
  }
  if (lod < 2 || k.col) {
    m.paint(st.plinth);
    box(sb + 0.4, u1 - 0.4, y, y + 0.6, po - 0.12, po + 0.12, 3);
    box(u1 - 0.32, u1 - 0.08, y, y + 0.6, 0, po - 0.2, 3);
    if (!k.col) { m.paint(CONC); box(sb + 0.4, u1 - 0.4, y + 0.6, y + 0.66, po - 0.15, po + 0.15, 1); box(u1 - 0.35, u1 - 0.05, y + 0.6, y + 0.66, 0, po - 0.2, 1); }
  }
  if (k.col) return;

  const r0 = 0, r1 = L, hip = 0.9;
  m.paint(TRIM); box(r0, r1, ceil, eave, 0, ro, 2);
  m.paint(st.roof);
  m.faceTo([P(r0, eave, ro + 0.04), P(r1 + 0.04, eave, ro + 0.04), P(r1 - hip, eave + rise, 0), P(r0, eave + rise, 0)], 0, 1, 0);
  m.faceTo([P(r1 + 0.04, eave, ro + 0.04), P(r1 + 0.04, eave, 0), P(r1 - hip, eave + rise, 0)], 0, 1, 0);
  const g0 = Math.max(r0, u - 1.15), g1 = u + 1.15, gc = (g0 + g1) / 2, gf = ro + 0.06, gb = ro * Math.max(0, 1 - gab / rise);
  for (const v of [g0 - 0.04, g1 + 0.04]) m.faceTo([P(v, eave, gf + 0.04), P(gc, eave + gab, gf + 0.04), P(gc, eave + gab, gb), P(v, eave, ro)], 0, 1, 0);
  m.paint(TRIM).faceTo([P(g0, eave, gf), P(g1, eave, gf), P(gc, eave + gab, gf)], e.nx, 0, e.nz);
  if (lod < 2) {
    box(g0, g1, ceil, eave, ro - 0.1, gf, 2);
    if (free) m.faceTo([P(r0, eave, ro), P(r0, eave, 0), P(r0, eave + rise, 0)], -e.tx * dir, 0, -e.tz * dir);
    m.paint(st.wall).faceTo([P(g0 + 0.3, eave + 0.08, gf + 0.01), P(g1 - 0.3, eave + 0.08, gf + 0.01), P(gc, eave + gab - 0.1, gf + 0.01)], e.nx, 0, e.nz);
  }
  D.entrance(k, d, { kind: 'casing', width: 0.13, color: TRIM });
}

function build(k: MassSite) {
  const end = k.m.ni;
  for (const w of k.detail.walls) porch(k, w);
  if (!k.col) for (const w of k.detail.walls) for (const q of w.fit?.panels ?? []) if (q.blank && q.y0 < k.mass.y0 + 1 && q.y0 > k.mass.y0 + 0.1) {
    k.m.paint(w.style.plinth);
    if (k.lod) k.m.wall(w.e, q.s0, q.s1, k.mass.y0 - 0.5, k.mass.y0 + 0.8, q.s0, 0, 0.04);
    else k.m.relief(w.e, q.s0, q.s1, k.mass.y0 - 0.5, k.mass.y0 + 0.8, 0.04);
  }
  for (const d of k.doors) if (!d.seat) wing(k, d, end);
}

function arrange(model: Model) {
  for (const det of model.detail ?? []) for (const w of det.walls) {
    const q = porchOf(w);
    if (!q || !q.p.win || q.p.n !== 2) continue;
    const { p, bal } = q, c0 = (bal[0].s0 + bal[0].s1) / 2 + 0.15, c1 = (bal[1].s0 + bal[1].s1) / 2 - 0.15;
    p.bw = c1 - c0; p.a = c0 - p.bw / 2;
    const end = p.a + 2 * p.bw;
    p.holes = [...(p.holes ?? [])];
    if (p.a < p.s0) p.holes.push({ s0: p.a - 1, s1: p.s0, y0: p.y0 - 1, y1: p.y1 + 1 });
    if (end > p.s1) p.holes.push({ s0: p.s1, s1: end + 1, y0: p.y0 - 1, y1: p.y1 + 1 });
  }
}

export default {
  id: 'osm:way/1312435603',
  arrange(city, model, reg) {
    arrange(model);
    D.prepare(city, model, reg, { doors: 'none' });
    for (const d of model.doors ?? []) {
      const e = d.wall.e;
      const reach = (s: number) => {
        for (let o = 0.5; o <= 9; o += 0.5) {
          const [x, z] = pt2(e, s, o);
          const h = city.geo.roadsNear(x, z, 6).find((r) => r.dist < r.road.width / 2 + 0.5);
          if (!h) continue;
          const across = Math.max(0.5, Math.abs(h.dx * e.nz - h.dz * e.nx));
          return o + (h.dist - h.road.width / 2) / across;
        }
        return 0;
      };
      const mid = reach(d.s);
      if (mid) walks.set(d, (s) => { const r = reach(s); return r && Math.abs(r - mid) < 1.5 ? r : mid; });
    }
  },
  draw: build,
  collide: build,
} satisfies Site;
