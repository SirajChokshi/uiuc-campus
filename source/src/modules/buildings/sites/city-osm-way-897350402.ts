import { SURF, at, pt2, type Edge, type MassSite, type Site, type Surf, type P3 } from './_api.ts';
import * as D from './_city-0-kit.ts';

function walk(k: MassSite, e: Edge, path: [number, number][], hw: number, col: Surf) {
  if (k.col || k.lod === 2) return;
  const G = (s: number, o: number): P3 => { const [x, z] = pt2(e, s, o); return [x, k.groundY(x, z) + 0.06, z]; };
  k.m.paint(col);
  for (let j = 0; j + 1 < path.length; j++) {
    const [s0, o0] = path[j], [s1, o1] = path[j + 1], l = Math.hypot(s1 - s0, o1 - o0), us = (s1 - s0) / l, uo = (o1 - o0) / l;
    const n = Math.max(1, Math.ceil(l / (k.lod ? 4 : 1.5))), ext = j + 2 < path.length ? hw : 0;
    for (let q = 0; q < n; q++) {
      const a = (l * q) / n, b = q === n - 1 ? l + ext : (l * (q + 1)) / n;
      const C = (t: number, w: number) => G(s0 + us * t - uo * w, o0 + uo * t + us * w);
      k.m.faceTo([C(a, -hw), C(a, hw), C(b, hw), C(b, -hw)], 0, 1, 0);
    }
  }
}

function build(k: MassSite) {
  const d = D.mainDoor(k);
  if (!d) return;
  const m = k.m, e = { ...d.wall.e }, c = d.s, y = k.model.base, wh = { s: SURF.plain, c: 0xf0efe9 }, wall = k.detail.style.wall, roof = k.detail.style.roof, conc = { s: SURF.concrete, c: 0xb5b0a6 };
  const H = y + 7.2, pitch = 5.0 / 5.7, ry = (s: number) => H + (5.7 - Math.abs(s - c)) * pitch;
  D.stoop(k, d, { rails: 'none', width: 1.6, landing: 0.8 });
  if (k.col) return;
  walk(k, e, [[c, 0.6], [c, 7.6]], 0.65, conc);
  const t = d.ground + d.rise + d.h + 0.3, hw = 1.45, dep = 1.1, r = 0.85;
  m.paint(wh).ebox(e, c - hw, c + hw, t, t + 0.18, 0, dep);
  for (const sg of [-1, 1]) m.faceTo([at(e, c + sg * hw, t + 0.18, dep), at(e, c + sg * hw, t + 0.18 + r, 0), at(e, c + sg * hw, t + 0.18, 0)], e.tx * sg, 0, 0);
  m.paint(roof).faceTo([at(e, c - hw - 0.1, t + 0.16, dep + 0.1), at(e, c + hw + 0.1, t + 0.16, dep + 0.1), at(e, c + hw + 0.1, t + 0.22 + r, 0), at(e, c - hw - 0.1, t + 0.22 + r, 0)], 0, 1, -1);
  const pw = 2.15, p0 = y + 7.35, p1 = y + 9.85, o = 0.25;
  if (k.lod < 2) {
  m.paint(wall);
  m.ebox(e, c - pw, c + pw, p0, y + 7.65, 0, o); m.ebox(e, c - pw, c + pw, y + 9.55, p1, 0, o);
  m.ebox(e, c - pw, c - 1.72, y + 7.65, y + 9.55, 0, o, 3); m.ebox(e, c + 1.72, c + pw, y + 7.65, y + 9.55, 0, o, 3);
  }
  if (k.lod === 2) return;
  m.paint(wh);
  for (const sg of [-1, 1]) {
    const a = c + sg * 4.5, b = c + sg * 6.3, lo = Math.min(a, b), hi = Math.max(a, b);
    m.ebox(e, lo, hi, H - 0.3, H - 0.05, -0.2, 0.6);
    if (k.lod < 2) { m.paint(roof).faceTo([at(e, lo, H - 0.05, 0.62), at(e, hi, H - 0.05, 0.62), at(e, hi - 0.4, H + 0.3, 0), at(e, lo + 0.4, H + 0.3, 0)], 0, 1, -1); m.paint(wh); }
  }
  if (k.lod === 2) return;
  m.paint(wh);
  for (const sg of [-1, 1]) {
    const s = c + sg * 1.1;
    m.ebox(e, s - 0.08, s + 0.08, t - 1.0, t, 0, 0.18, 3);
    m.ebox(e, s - 0.08, s + 0.08, t - 0.18, t, 0, dep - 0.1, 2);
    const n = k.lod ? 1 : 4;
    for (let j = 0; j < n; j++) {
      const q = (u: number) => at(e, s, t - 0.95 + 0.8 * Math.sin((u * Math.PI) / 2), 0.95 - 0.8 * Math.cos((u * Math.PI) / 2));
      m.beam(q(j / n), q((j + 1) / n), 0.14);
    }
  }
  m.relief(e, 0, e.len, H - 0.35, H + 0.1, 0.05, true);
  m.relief(e, 0, c - 0.8, y + 0.9, y + 1.05, 0.1, true); m.relief(e, c + 0.8, e.len, y + 0.9, y + 1.05, 0.1, true);
  m.relief(e, c - 0.15, c + 0.15, p1, ry(c) - 0.2, 0.04, true);
  for (const sg of [-1, 1]) for (const u of [2.95, 2.0]) {
    const s = c + sg * u;
    m.relief(e, s - 0.13, s + 0.13, u > 2.5 ? H : p1, ry(s) - 0.15, 0.04, true);
  }
  m.paint({ s: SURF.louver, c: 0x6a6660 }).wall(e, c - 0.22, c + 0.22, y + 10.6, y + 11.1, 0, 0, 0.06);
  m.paint(wh).ebox(e, c - 1.85, c + 1.85, y + 9.5, y + 9.75, 0, o + 0.04);
  if (k.lod === 0) for (const [s, w, a, b] of [[2.7, 3.48, 4.75, 6.35], [8.7, 3.48, 4.75, 6.35], [2.2, 2.64, 1.6, 3.2], [9.2, 2.64, 1.6, 3.2], [2.75, 0.65, 7.9, 8.9], [8.65, 0.65, 7.9, 8.9]]) {
    m.relief(e, s - w / 2 - 0.14, s + w / 2 + 0.14, y + b + 0.05, y + b + 0.22, 0.08, true);
    m.relief(e, s - w / 2 - 0.14, s + w / 2 + 0.14, y + a - 0.16, y + a - 0.04, 0.1, true);
  }
  if (k.lod === 0) for (const u of [-1.8, -0.6, 0.6, 1.8]) m.ebox(e, c + u - 0.1, c + u + 0.1, p0 - 0.15, p0, 0, o, 2);
  D.entrance(k, d, { kind: 'casing', color: wh, width: 0.18 });
}

export default {
  id: 'osm:way/897350402',
  keepCorrections: true,
  arrange(city, model, reg) { D.prepare(city, model, reg, { doors: 'main' }); },
  draw: build,
  collide: build,
} satisfies Site;
