
import { SURF, at, type Edge, type MassSite, type P3, type Site, type Surf } from './_api.ts';
import * as D from './_city-0-kit.ts';

const WHITE: Surf = { s: SURF.plain, c: 0xe6e4de };
const IRON: Surf = { s: SURF.plain, c: 0x3a2e28 };
const CONC: Surf = { s: SURF.concrete, c: 0xb0aca4 };
const WALK: Surf = { s: SURF.concrete, c: 0xa8a59e };
const UNIT: Surf = { s: SURF.plain, c: 0xc4c2bb };
const GRILLE: Surf = { s: SURF.louver, c: 0x8e8d88 };

const G = (k: MassSite, e: Edge, s: number, o: number) => { const p = at(e, s, 0, o); return k.groundY(p[0], p[2]); };

function rail(k: MassSite, e: Edge, a: P3, b: P3) {
  const { m } = k, h = 0.95, len = Math.hypot(b[0] - a[0], b[2] - a[2]);
  const Q = (t: number, up: number) => at(e, a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t + up, a[2] + (b[2] - a[2]) * t);
  m.paint(IRON);
  if (k.col) { m.faceTo([Q(0, 0), Q(1, 0), Q(1, h), Q(0, h)], 0, 0, 0); return; }
  m.beam(Q(0, h), Q(1, h), 0.05);
  const n = k.lod ? 1 : Math.max(1, Math.round(len / 0.16));
  if (!k.lod) m.beam(Q(0, 0.12), Q(1, 0.12), 0.03);
  for (let i = 0; i <= n; i++) {
    const t = i / n, end = i === 0 || i === n;
    if (end) { m.beam(Q(t, 0), Q(t, h), 0.05); continue; }
    const ds = (b[0] - a[0]) / len * 0.015, dO = (b[2] - a[2]) / len * 0.015, p = Q(t, 0.12), q = Q(t, h);
    const dx = e.tx * ds + e.nx * dO, dz = e.tz * ds + e.nz * dO, nx = -dz, nz = dx;
    const f: P3[] = [[p[0] - dx, p[1], p[2] - dz], [p[0] + dx, p[1], p[2] + dz], [q[0] + dx, q[1], q[2] + dz], [q[0] - dx, q[1], q[2] - dz]];
    m.faceTo(f, nx, 0, nz); m.faceTo(f, -nx, 0, -nz);
  }
}

function stoop(k: MassSite, e: Edge, s: number, top: number) {
  const { m } = k, a = s - 1.2, b = s + 1.2, out = 1.6, tr = 0.3;
  const g = G(k, e, a - 2, 0.8), n = Math.max(2, Math.round((top - g) / 0.18)), r = (top - g) / n, end = a - (n - 1) * tr, foot = Math.min(g, G(k, e, b, out)) - 0.6;
  m.paint(CONC).ebox(e, a, b, foot, top, 0, out, 1);
  if (k.col || k.lod === 2) {
    const A = at(e, a, top, 0), B = at(e, a, top, out), C = at(e, end - tr, g, out), Dd = at(e, end - tr, g, 0);
    m.faceTo([A, B, C, Dd], -e.tx, 1.5, -e.tz);
    m.faceTo([B, C, at(e, a, g, out)], e.nx, 0, e.nz);
  } else for (let i = 1; i < n; i++) {
    m.paint(i === n - 1 ? { s: SURF.plain, c: 0xd9a92a } : CONC).ebox(e, a - i * tr, a - (i - 1) * tr, foot, top - i * r, 0, out, 1);
  }
  if (k.lod < 2 || k.col) {
    const o = out - 0.06;
    rail(k, e, [end, g + r, o], [a, top, o]);
    rail(k, e, [a, top, o], [b - 0.06, top, o]);
    rail(k, e, [b - 0.06, top, o], [b - 0.06, top, 0.05]);
  }
  return end - tr;
}

function walk(k: MassSite, e: Edge, s0: number, s1: number) {
  const n = k.lod ? 2 : Math.ceil((s1 - s0) / 2);
  const q = (i: number, o: number): P3 => { const s = s0 + ((s1 - s0) * i) / n; return at(e, s, G(k, e, s, o) + 0.07, o); };
  k.m.paint(WALK);
  for (let i = 0; i < n; i++) k.m.faceTo([q(i, 0.5), q(i + 1, 0.5), q(i + 1, 1.7), q(i, 1.7)], 0, 1, 0);
}

function south(k: MassSite) {
  const w = k.detail.walls.find((q) => q.e.nz > 0.9);
  if (!w) return;
  const e = w.e, { m } = k, wins = D.windows(k, w).sort((a, b) => a.y0 - b.y0 || a.s - b.s);
  for (let i = 1; i < wins.length; i++) {
    const a = wins[i - 1], b = wins[i];
    if (Math.abs(a.y0 - b.y0) > 0.5) continue;
    m.paint({ s: SURF.brick, c: a.y0 < k.model.base + 4 ? 0xb87a60 : 0xa88a78 }).wall(e, a.s1, b.s0, a.y0, a.y1, a.s1, a.y0, 0.02);
  }
  for (const o of wins) {
    if (o.width < 1) continue;
    const y = o.y0 + 0.03;
    m.paint(UNIT).relief(e, o.s - 0.33, o.s + 0.33, y, y + 0.4, 0.45, k.lod > 0);
    if (!k.lod) m.paint(GRILLE).wall(e, o.s - 0.28, o.s + 0.28, y + 0.05, y + 0.35, 0, 0, 0.46);
  }
}

function build(k: MassSite) {
  const d = D.mainDoor(k);
  if (!d || k.index !== 0) return;
  const e = d.wall.e, floor = d.ground + d.rise, y = floor + d.h + 0.2, half = 1.9, depth = 2.0;
  const end = stoop(k, e, d.s, floor);
  if (!k.col) {
    k.m.paint(WHITE).ebox(e, d.s - half, d.s + half, y, y + 0.32, 0, depth);
    if (k.lod < 2) {
      k.m.paint({ s: SURF.plain, c: 0x8d8d8a }).ebox(e, d.s - half + 0.05, d.s + half - 0.05, y + 0.32, y + 0.36, 0, depth - 0.05, 1);
      walk(k, e, -7, end + 0.3);
      south(k);
    }
  }
  if (k.lod === 2 && !k.col) return;
  k.m.paint(IRON).ebox(e, d.s - 1.18, d.s - 1.1, floor, y, 1.5, 1.58, 3);
  k.m.ebox(e, d.s + 1.1, d.s + 1.18, floor, y, 1.5, 1.58, 3);
}

export default {
  id: 'osm:way/651220163',
  keepCorrections: true,
  arrange(city, model, reg) { D.prepare(city, model, reg, { doors: 'main', noSign: true, noSteps: true }); },
  draw: build,
  collide: build,
} satisfies Site;
