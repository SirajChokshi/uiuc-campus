import { SURF, at, type Edge, type MassSite, type Model, type P3, type Site, type Surf, type Wall } from './_api.ts';

const WHITE: Surf = { s: SURF.plain, c: 0xf0eee8 };
const SOFFIT: Surf = { s: SURF.plain, c: 0xd8d6d0 };
const SLEEVE: Surf = { s: SURF.plain, c: 0xd9d6cc };
const GRILLE: Surf = { s: SURF.plain, c: 0x4a4c4c };

const SKIRTS: [number, number][] = [[0.4, 14.0], [14.0, 31.0], [34.4, 45.5], [45.5, 59.6]];
const SERVICE: number[] = [3.94, 55.92];
const EAVE = 2.58, RISE = 0.45, OUT = 1.05, BAY_FOOT = 3.2, BAY_HEAD = 8.3;

const front = (walls: Wall[]) => walls.find((w) => !w.ring && w.e.nz > 0.9 && w.e.len > 50);

function arrange(_: unknown, model: Model) {
  const w = model.detail && front(model.detail[0].walls);
  if (!w?.fit) return;
  const y = model.masses[0].y0;
  for (const p of w.fit.panels) if (p.depth > 0.1) { p.y0 = y + BAY_FOOT; p.y1 = y + BAY_HEAD; }
}

const quad = (k: MassSite, e: Edge, pts: [number, number, number][], t: number, up: number, n: number) =>
  k.m.faceTo(pts.map(([s, y, o]): P3 => at(e, s, y, o)), e.tx * t + e.nx * n, up, e.tz * t + e.nz * n);

function skirt(k: MassSite, e: Edge, a: number, b: number, y: number, roof: Surf, capA: boolean, capB: boolean) {
  const m = k.m, lo = y + EAVE + 0.2, hi = lo + RISE, foot = y + EAVE;
  m.paint(roof);
  quad(k, e, [[a, hi, 0], [b, hi, 0], [b, lo, OUT], [a, lo, OUT]], 0, 1.5, 1);
  if (k.lod === 2) { m.paint(WHITE).wall(e, a, b, foot, lo, 0, 0, OUT); return; }
  m.paint(WHITE).ebox(e, a, b, foot, lo, OUT - 0.06, OUT + 0.03, 2);
  m.paint(SOFFIT);
  quad(k, e, [[a, foot, 0], [b, foot, 0], [b, foot, OUT], [a, foot, OUT]], 0, -1, 0);
  for (const [s, d, cap] of [[a, -1, capA], [b, 1, capB]] as const) {
    if (!cap) continue;
    m.paint(WHITE);
    quad(k, e, [[s, foot, 0], [s, foot, OUT], [s, lo, OUT], [s, hi, 0]], d, 0, 0);
  }
}

function hood(k: MassSite, e: Edge, c: number, y: number, roof: Surf, wall: Surf) {
  const m = k.m, w = 2.0, lo = y + EAVE + 0.22, top = lo + 1.2, o = OUT + 0.2, th = 0.22;
  for (const d of [-1, 1]) {
    m.paint(roof);
    quad(k, e, [[c, top, 0], [c, top, o], [c + d * w, lo, o], [c + d * w, lo, 0]], d, 1.5, 0);
    m.paint(WHITE);
    quad(k, e, [[c, top, o], [c + d * w, lo, o], [c + d * w, lo - th, o], [c, top - th, o]], 0, 0, 1);
    if (k.lod < 2) {
      quad(k, e, [[c + d * w, lo, 0], [c + d * w, lo, o], [c + d * w, lo - th, o], [c + d * w, lo - th, 0]], d, 0, 0);
      m.paint(SOFFIT);
      quad(k, e, [[c, top - th, 0], [c, top - th, o], [c + d * w, lo - th, o], [c + d * w, lo - th, 0]], -d, -1, 0);
    }
  }
  const g = o - 0.14, gw = w - 0.3, base = y + EAVE;
  m.paint(wall);
  quad(k, e, [[c - gw, base, g], [c + gw, base, g], [c, top - 0.18, g]], 0, 0, 1);
  if (k.lod < 2) {
    m.paint(SOFFIT);
    quad(k, e, [[c - w, base, 0], [c + w, base, 0], [c + w, base, g], [c - w, base, g]], 0, -1, 0);
    m.paint(WHITE).ebox(e, c - gw, c + gw, base - 0.02, base + 0.14, g - 0.05, g + 0.04);
  }
}

function sleeve(k: MassSite, e: Edge, c: number, y: number, o: number, d: number) {
  const m = k.m, w = 0.5, h = 0.42, f = o + d;
  if (k.lod > 0) { m.paint(SLEEVE).wall(e, c - w, c + w, y, y + h, 0, 0, f); m.paint(GRILLE).wall(e, c - w + 0.1, c + w - 0.1, y + 0.1, y + h - 0.1, 0, 0, f + 0.02); return; }
  m.paint(SLEEVE).ebox(e, c - w, c + w, y, y + h, o, f);
  const a = c - w + 0.1, b = c + w - 0.1, lo = y + 0.06, hi = y + h - 0.06;
  m.paint(GRILLE).wall(e, a, b, lo, hi, 0, 0, f + 0.01);
  if (!k.fine) return;
  m.paint(SLEEVE);
  for (const i of [1, 2]) { const s = a + ((b - a) * i) / 3, v = lo + ((hi - lo) * i) / 3; m.wall(e, s - 0.02, s + 0.02, lo, hi, 0, 0, f + 0.02); m.wall(e, a, b, v - 0.018, v + 0.018, 0, 0, f + 0.02); }
}

function draw(k: MassSite) {
  const w = front(k.detail.walls);
  if (!w) return;
  const { m, lod } = k, e = w.e, y = k.mass.y0, st = w.style, roof = k.detail.style.roof;
  const doors = k.doors.filter((d) => d.wall === w), entries = doors.filter((d) => d.w > 1.5);
  const joined = (s: number) => entries.some((d) => Math.abs(d.s - s) < 0.5);
  for (const [a, b] of SKIRTS) skirt(k, e, a, b, y, roof, !joined(a), !joined(b));
  for (const d of entries) hood(k, e, d.s, y, roof, st.wall);
  if (lod === 2) return;

  for (const p of w.fit?.panels ?? []) {
    if (!p.win) continue;
    const c = (p.s0 + p.s1) / 2, o = p.depth;
    if (o < -0.1) { m.paint(st.plinth).wall(e, p.s0, p.s1, y, y + 0.95, p.s0, 0, o + 0.03); continue; }
    if (p.win.w < 1.2) continue;
    if (p.y0 < y + 1.5) { sleeve(k, e, c, y + 0.32, 0.1, 0.03); continue; }
    for (let r = 0; r < p.rows; r++) sleeve(k, e, c, p.base + r * p.win.floorH + p.win.sill - 0.62, o, 0.16);
    if (o > 0) {
      m.paint(WHITE).ebox(e, p.s0 - 0.02, p.s1 + 0.02, p.y0 - 0.04, p.y0 + 0.1, 0, o + 0.03);
      m.paint(SOFFIT).ebox(e, p.s0, p.s1, p.y1 - 0.02, k.mass.y1 - 0.08, 0, o - 0.05, 3);
      if (lod === 0) for (const s of [p.s0 - 0.015, p.s1 - 0.095]) m.paint(WHITE).ebox(e, s, s + 0.11, p.y0 + 0.1, p.y1, o - 0.1, o + 0.015, 3);
    }
  }

  for (const s of SERVICE) {
    m.paint(WHITE).wall(e, s - 0.55, s + 0.55, y, y + 2.4, 0, 0, 0.13);
    m.paint({ s: SURF.plain, c: 0xdcdad3 }).wall(e, s - 0.45, s + 0.45, y, y + 2.3, 0, 0, 0.14);
  }
  if (lod > 0) return;
  const gaps = [...doors.map((d) => [d.s - d.w / 2 - 0.15, d.s + d.w / 2 + 0.15]), ...SERVICE.map((s) => [s - 0.55, s + 0.55])].sort((p, q) => p[0] - q[0]);
  m.paint(WHITE);
  for (const [a, b] of SKIRTS) {
    let s = a;
    for (const [g0, g1] of [...gaps, [b, b]]) {
      if (g1 < a || g0 > b) continue;
      if (g0 - s > 0.2) m.ebox(e, s, g0, y + 0.98, y + 1.05, 0, 0.14, 1);
      s = Math.max(s, g1);
    }
    for (const t of [a + 0.1, b - 0.1]) if (!joined(t)) m.ebox(e, t - 0.045, t + 0.045, y, y + EAVE, 0.1, 0.18, 3);
  }
}

export default { id: 'osm:relation/7950437', keepCorrections: true, arrange, draw } satisfies Site;
