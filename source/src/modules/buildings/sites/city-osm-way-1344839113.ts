import { SURF, at, pt2, type Door, type Edge, type MassSite, type P3, type Site, type Surf, type XZ } from './_api.ts';
import * as D from './_city-0-kit.ts';
import { planRoof } from '../roof.ts';
import { normalize } from '../poly.ts';

interface Cfg {
  roof?: XZ[];
  porch?: { a: number; b: number; depth: number; posts: number[]; open: number[]; stair: number; rails: boolean };
  stoop?: { width: number; landing: number };
  shutters?: number;
  vent?: boolean;
}
const CFG: Cfg = {"roof": [[351.4, -1325.4], [353.8, -1325.4], [353.8, -1327.4], [361.0, -1327.4], [361.0, -1310.9], [351.4, -1310.9]], "porch": {"a": 0, "b": 9.6, "depth": 2.5, "posts": [0.14, 4.55, 6.65, 9.46], "open": [-1, 1], "stair": 1.7, "rails": true}, "shutters": 4147780};
const TRIM: Surf = { s: SURF.plain, c: 0xf1efe9 };
const SOFFIT: Surf = { s: SURF.plain, c: 0xd9d6ce };
const CONC: Surf = { s: SURF.concrete, c: 0xb9b4aa };
const BASE: Surf = { s: SURF.concrete, c: 0x8f8b84 };

const flat = (k: MassSite, e: Edge, a: number, b: number, y: number, o0: number, o1: number, up = 1) =>
  k.m.faceTo([at(e, a, y, o0), at(e, b, y, o0), at(e, b, y, o1), at(e, a, y, o1)], 0, up, 0);
const face = (k: MassSite, e: Edge, a: number, b: number, y0: number, y1: number, o: number) => k.m.wall(e, a, b, y0, y1, a, y0, o);
const strip = (k: MassSite, e: Edge, a: number, b: number, y0: number, y1: number, d: number) => {
  if (b - a < 0.05) return;
  if (k.lod) face(k, e, a, b, y0, y1, d); else k.m.relief(e, a, b, y0, y1, d, true);
};

const walks = new WeakMap<Door, number>();

function walk(k: MassSite, d: Door, hw: number, from: number) {
  const to = walks.get(d), e = d.wall.e;
  if (!to || k.col || k.lod > 1 || to - from < 0.3) return;
  const G = (s: number, o: number): P3 => { const [x, z] = pt2(e, s, o); return [x, k.groundY(x, z) + 0.06, z]; };
  const n = k.lod ? 2 : Math.ceil((to - from) / 1.2), O = (i: number) => from + ((to - from) * i) / n;
  k.m.paint(CONC);
  for (let i = 0; i < n; i++) k.m.faceTo([G(d.s - hw, O(i)), G(d.s + hw, O(i)), G(d.s + hw, O(i + 1)), G(d.s - hw, O(i + 1))], 0, 1, 0);
}

function porch(k: MassSite, d: Door, p: NonNullable<Cfg['porch']>) {
  const { m, lod } = k, e = d.wall.e, { a, b, depth: dep, posts } = p, c = d.s, g = d.ground, fl = g + d.rise + 0.015;
  const top = k.mass.y1, ceil = top - 0.26, po = dep - 0.14, sw = p.stair / 2;
  const n = Math.max(1, Math.ceil((fl - g) / 0.18)), run = (n - 1) * 0.3;
  if (k.col) {
    m.ebox(e, a, b, g - 0.8, fl, 0, dep, 1);
    m.faceTo([at(e, c - sw, fl, dep), at(e, c + sw, fl, dep), at(e, c + sw, g, dep + run + 0.3), at(e, c - sw, g, dep + run + 0.3)], 0, 1, 0);
    for (const s of posts) m.ebox(e, s - 0.1, s + 0.1, fl, ceil, po - 0.1, po + 0.1, 3);
    return;
  }
  m.paint(SOFFIT); flat(k, e, a, b, top - 0.04, 0, dep, -1);
  if (lod > 1) {
    m.paint(BASE); face(k, e, a, b, g - 0.6, fl, dep);
    m.paint(TRIM); face(k, e, a, b, ceil, top, dep);
    for (const s of posts) face(k, e, s - 0.12, s + 0.12, fl, ceil, po);
    return;
  }
  m.paint(BASE).ebox(e, a, b, g - 0.8, fl - 0.1, 0, dep, 3);
  m.paint(CONC).ebox(e, a - 0.02, b + 0.02, fl - 0.1, fl, 0, dep + 0.03, 1);
  for (let i = 1; i < n; i++) m.ebox(e, c - sw, c + sw, g - 0.8, fl - ((fl - g) * i) / n, dep + (i - 1) * 0.3, dep + i * 0.3, 1);
  walk(k, d, Math.min(0.6, sw), dep + run - 0.05);
  m.paint(TRIM);
  for (const s of posts) {
    m.ebox(e, s - 0.1, s + 0.1, fl, ceil, po - 0.1, po + 0.1, 3);
    if (lod === 0) { m.ebox(e, s - 0.13, s + 0.13, fl, fl + 0.25, po - 0.13, po + 0.13, 1); m.ebox(e, s - 0.13, s + 0.13, ceil - 0.12, ceil, po - 0.13, po + 0.13, 2); }
  }
  m.ebox(e, a, b, ceil, top, po - 0.12, dep, 2);
  for (const q of p.open) {
    const s = q < 0 ? a : b;
    m.ebox(e, Math.min(s, s - q * 0.26), Math.max(s, s - q * 0.26), ceil, top, 0, po - 0.12, 2);
    if (p.rails) D.railing(k, d.wall, { path: [[s - q * 0.14, fl, 0.05], [s - q * 0.14, fl, po - 0.1]], kind: 'picket', h: 0.85, color: TRIM });
  }
  if (p.rails) {
    m.paint(TRIM);
    for (const [u, v] of [[a + 0.24, c - sw - 0.05], [c + sw + 0.05, b - 0.24]]) {
      if (v - u < 0.8) continue;
      D.railing(k, d.wall, { path: [[u, fl, po], [v, fl, po]], kind: 'picket', h: 0.85, color: TRIM });
    }
  }
  D.entrance(k, d, { kind: 'casing', head: 'plain', width: 0.13, color: TRIM });
}

function build(k: MassSite) {
  const { m, lod } = k, Y = k.mass.y0, top = k.mass.y1, d = k.doors[0];
  if (d && CFG.porch) porch(k, d, CFG.porch);
  else if (d && CFG.stoop) {
    const f = D.stoop(k, d, { width: CFG.stoop.width, landing: CFG.stoop.landing, rails: 'none', replaceRails: true, nosing: true, color: CONC });
    walk(k, d, 0.6, (f?.end ?? 1) - 0.05);
    const t = D.entrance(k, d, { kind: 'casing', head: 'plain', width: 0.13, color: TRIM });
    D.hood(k, d, { kind: 'gable', width: 2.0, depth: 1.0, y: t ?? undefined, color: TRIM });
  }
  if (k.col || lod > 1) return;
  const walls = k.detail.walls;
  walls.forEach((w, i) => {
    const e = w.e;
    m.paint(w.style.plinth);
    if (d && d.wall === w) { strip(k, e, 0, d.s - d.w / 2, Y - 1.2, Y + 0.5, 0.025); strip(k, e, d.s + d.w / 2, e.len, Y - 1.2, Y + 0.5, 0.025); }
    else strip(k, e, 0, e.len, Y - 1.2, Y + 0.5, 0.025);
    m.paint(TRIM);
    const prev = walls[(i + walls.length - 1) % walls.length].e, next = walls[(i + 1) % walls.length].e;
    if (prev.tx * e.tz - prev.tz * e.tx < -0.5) strip(k, e, 0, 0.16, Y + 0.5, top - 0.2, 0.03);
    if (e.tx * next.tz - e.tz * next.tx < -0.5) strip(k, e, e.len - 0.16, e.len, Y + 0.5, top - 0.2, 0.03);
  });
  for (const g of k.detail.roof.walls) {
    const e = g.e;
    m.paint(TRIM); strip(k, e, 0, e.len, top - 0.2, top, 0.04);
    if (CFG.vent) {
      const c = e.len / 2, y = top + (k.detail.roof.top - top) * 0.35;
      strip(k, e, c - 0.4, c + 0.4, y, y + 0.7, 0.04);
      m.paint({ s: SURF.louver, c: 0x8a867e }); face(k, e, c - 0.3, c + 0.3, y + 0.1, y + 0.6, 0.06);
    }
  }
  D.eaves(k, walls, { frieze: 0.22, color: TRIM });
  if (lod === 0) {
    const front = walls.filter((w) => w.e.nz > 0.7), rest = walls.filter((w) => w.e.nz <= 0.7);
    const o = { casing: 0.12, head: { kind: 'cap' as const, h: 0.14, d: 0.08 }, sill: 'wood' as const, color: TRIM };
    D.surround(k, D.windows(k, front), CFG.shutters ? { ...o, shutters: CFG.shutters } : o);
    D.surround(k, D.windows(k, rest), o);
  }
}

export default {
  id: 'osm:way/1344839113',
  arrange(city, model, reg) {
    const det = model.detail?.[0], mass = model.masses[0];
    if (CFG.roof && det) det.roof = planRoof(normalize([CFG.roof]), mass.roofIn, mass.y1, det.style.overhang, det.style.pitch);
    D.prepare(city, model, reg, { doors: 'all', trim: true, noSteps: !!CFG.porch });
    for (const d of model.doors ?? []) for (let o = 2; o <= 16; o += 0.2) {
      const [x, z] = pt2(d.wall.e, d.s, o);
      if (city.geo.roadsNear(x, z, 8).some((h) => h.dist < h.road.width / 2 + 0.05)) { walks.set(d, o); break; }
    }
  },
  draw: build,
  collide: build,
} satisfies Site;
