
import { MODE, SURF, at, edgeAB, pt2, type Edge, type MassSite, type P3, type Site, type Surf, type Win } from './_api.ts';

const X0 = -1315.8, X1 = -1262.8;
const PROFILE: [number, number][] = [[1721.5, 3], [1727.9, 5.6], [1731.7, 4.05], [1735.5, 5.6], [1741.9, 3]];
const KNEE = 0.6, EAVE = 3, BAY = 1.275, PAD = 0.3, OUT = 0.07;
const ALU: Surf = { s: SURF.plain, c: 0xd3d6d4 };
const CONCRETE: Surf = { s: SURF.concrete, c: 0xa8a69e };
const GRAVEL: Surf = { s: SURF.gravel, c: 0x8f8b82 };
const UNIT: Surf = { s: SURF.plain, c: 0xb9b8b0 };
const GRILLE: Surf = { s: SURF.louver, c: 0x55585a };
const CLOTH: Surf = { s: SURF.plain, c: 0xc9ccca };
const LINKWALL: Surf = { s: SURF.panel_translucent, c: 0xb9bfbd };
const LINKROOF: Surf = { s: SURF.membrane, c: 0x8d8e8b };
const LINK0 = -1290.5, LINK1 = -1287.4, SOUTH = 1741.9, NORTH = 1721.5, WING = 1748.5;
const CLOTHS: [number, number][] = [[-1315.5, -1290.6], [-1280.6, -1278.2], [-1277.6, -1269.2]];

function roofH(z: number) {
  for (let i = 0; i < 4; i++) {
    const [a, ha] = PROFILE[i], [b, hb] = PROFILE[i + 1];
    if (z <= b + 1e-6) return ha + ((hb - ha) * (z - a)) / (b - a);
  }
  return EAVE;
}

function glazingId(k: MassSite) {
  const win: Win = {
    ...k.detail.style.win, mode: MODE.curtain, w: BAY, h: 5.4, sill: PAD, floorH: 5.4 + 2 * PAD, cols: 1, rows: 5, trim: ALU.c, trimBits: 0,
    frame: ALU.c, frameW: 0.05, seed: 7, band: 0, glass: 0x9fb0ae, lift: 0, deep: undefined, splay: undefined, slab: undefined, base: undefined,
  };
  return k.kit.id('nrsa-greenhouse', win);
}

function skin(k: MassSite, e: Edge, gaps: [number, number, number][]) {
  const m = k.m, y = k.model.base, id = glazingId(k), o = k.lod === 2 ? 0.12 : OUT;
  const T = (s: number) => y + (Math.abs(e.tz) > 0.5 ? roofH(e.a[1] + e.tz * s) : EAVE);
  const lo = y + KNEE;
  const cuts = [0, e.len, ...gaps.flatMap(([a, b]) => [a, b]).filter((s) => s > 0 && s < e.len)].sort((a, b) => a - b);
  for (let i = 0; i + 1 < cuts.length; i++) {
    const a = cuts[i], b = cuts[i + 1];
    if (b - a < 0.01) continue;
    const g = gaps.find(([p, q]) => (a + b) / 2 > p && (a + b) / 2 < q), foot = g ? g[2] : lo;
    m.paint(ALU, id, BAY).wall(e, a, b, foot, T(a), a, foot - lo + PAD, o, T(b));
    if (g || k.lod === 2) continue;
    m.paint(CONCRETE);
    if (k.lod) m.wall(e, a, b, y - 0.4, lo, a, 0, o + 0.03); else m.relief(e, a, b, y - 0.4, lo, o + 0.05, true);
  }
  if (k.lod === 2) return;
  m.paint(ALU);
  const t0 = T(0), t1 = T(e.len);
  m.wall(e, 0, e.len, t0 - 0.12, t0 + 0.02, 0, 0, o + 0.02, t1 + 0.02, t1 - 0.12);
  if (k.lod) return;
  for (let s = 0; s <= e.len + 0.01; s += BAY * 3) {
    const c = Math.min(e.len - 0.05, Math.max(0.05, s));
    if (gaps.some(([a, b]) => c > a - 0.1 && c < b + 0.1)) continue;
    m.relief(e, c - 0.05, c + 0.05, lo, T(c) - 0.1, o + 0.05, true);
  }
}

function onRoof(k: MassSite, c: Surf, x0: number, x1: number, z0: number, z1: number, up: number) {
  const p = (x: number, z: number): P3 => [x, k.model.base + roofH(z) + up, z];
  k.m.paint(c).faceTo([p(x0, z0), p(x1, z0), p(x1, z1), p(x0, z1)], 0, 1, 0);
}

function roof(k: MassSite, i: number) {
  const [z0, h0] = PROFILE[i], [z1, h1] = PROFILE[i + 1], up = k.lod ? 0.08 : 0.03;
  onRoof(k, LINKROOF, LINK0 + 0.2, LINK1 - 0.2, z0, z1, up);
  if (i === 3) for (const [a, b] of CLOTHS) onRoof(k, CLOTH, a, b, z0 + 0.5, z1 - 0.4, up);
  if (k.lod === 2) return;
  const cap = (c: Surf, z: number, h: number, w: number) => {
    const y = k.model.base + h + 0.08;
    if (k.lod) k.m.paint(c).faceTo([[X0, y, z - w], [X1, y, z - w], [X1, y, z + w], [X0, y, z + w]], 0, 1, 0);
    else k.m.paint(c).box((X0 + X1) / 2, y - 0.14, z, X1 - X0, 0.14, w * 2, 1, 0, 1);
  };
  if (h1 > h0) cap(i === 1 ? LINKROOF : ALU, z1, h1, i === 1 ? 0.25 : 0.1);
  if (i === 3) cap(ALU, z0, h0, 0.1);
  if (k.lod) return;
  for (let x = X0 + BAY * 2; x < X1 - 0.5; x += BAY * 2) {
    if (x > LINK0 && x < LINK1) continue;
    if (i === 3 && CLOTHS.some(([a, b]) => x > a && x < b)) continue;
    onRoof(k, ALU, x - 0.04, x + 0.04, z0, z1, up + 0.01);
  }
}

function condensers(k: MassSite, e: Edge) {
  if (k.lod === 2) return;
  const g = (s: number, o: number): P3 => { const [x, z] = pt2(e, s, o); return [x, k.groundY(x, z) + 0.07, z]; };
  const n = k.lod ? 1 : 14;
  k.m.paint(GRAVEL);
  for (let i = 0; i < n; i++) {
    const a = (e.len * i) / n, b = (e.len * (i + 1)) / n;
    k.m.faceTo([g(a, 0), g(b, 0), g(b, 2.1), g(a, 2.1)], 0, 1, 0);
  }
  for (let x = -1314; x < -1264; x += 3.15) {
    if (x > LINK0 - 1 && x < LINK1 + 1) continue;
    const s = (x - e.a[0]) * e.tx, [px, pz] = pt2(e, s, 1.2), y = k.groundY(px, pz);
    k.m.paint(UNIT);
    if (k.lod) {
      k.m.wall(e, s - 0.5, s + 0.5, y - 0.1, y + 0.95, 0, 0, 1.65);
      k.m.faceTo([at(e, s - 0.5, y + 0.95, 0.75), at(e, s + 0.5, y + 0.95, 0.75), at(e, s + 0.5, y + 0.95, 1.65), at(e, s - 0.5, y + 0.95, 1.65)], 0, 1, 0);
      continue;
    }
    k.m.box(px, y - 0.1, pz, 1.0, 1.05, 0.9);
    k.m.paint(GRILLE).wall(e, s - 0.4, s + 0.4, y + 0.2, y + 0.85, 0, 0, 1.67);
    k.m.paint(GRILLE).faceTo([at(e, s - 0.35, y + 0.97, 0.9), at(e, s + 0.35, y + 0.97, 0.9), at(e, s + 0.35, y + 0.97, 1.5), at(e, s - 0.35, y + 0.97, 1.5)], 0, 1, 0);
  }
}

function link(k: MassSite) {
  const y = k.model.base, cx = (LINK0 + LINK1) / 2, cz = (SOUTH + WING) / 2, w = LINK1 - LINK0, l = WING - SOUTH, h = 2.8;
  if (k.col) { k.m.box(cx, y - 0.5, cz, w, h + 0.5, l, 1, 0, 3); return; }
  k.m.paint(LINKWALL).box(cx, y - 0.5, cz, w, h + 0.5, l, 1, 0, 3);
  k.m.paint(LINKROOF).box(cx, y + h - 0.1, cz, w + 0.2, 0.25, l, 1, 0, 1);
  if (k.lod === 2) return;
  for (const e of [edgeAB([LINK0, SOUTH], [LINK0, WING]), edgeAB([LINK1, WING], [LINK1, SOUTH])]) {
    k.m.paint(CONCRETE).wall(e, 0, e.len, y - 0.5, y + KNEE, 0, 0, 0.03);
    if (k.lod) continue;
    k.m.paint(ALU);
    for (let s = 1.3; s < e.len - 0.5; s += 1.3) k.m.relief(e, s - 0.05, s + 0.05, y + KNEE, y + h - 0.1, 0.05, true);
  }
}

export default {
  id: 'osm:way/563118993',
  keepCorrections: true,
  arrange(_city, model) { for (const d of model.detail!) d.gables = undefined; },
  draw(k) {
    if (k.index > 3) return;
    for (const w of k.detail.walls) {
      const e = w.e;
      if (w.runs.every((r) => r.own)) continue;
      const gaps = k.doors.filter((d) => d.wall === w).map((d): [number, number, number] => [d.s - d.w / 2 - 0.12, d.s + d.w / 2 + 0.12, d.ground + d.rise + d.h + 0.12]);
      skin(k, e, gaps);
      if (k.lod === 0) for (const [a, b, t] of gaps) {
        k.m.paint(ALU);
        k.m.relief(e, a - 0.08, a, k.model.base, t, OUT + 0.06, true);
        k.m.relief(e, b, b + 0.08, k.model.base, t, OUT + 0.06, true);
        k.m.relief(e, a - 0.08, b + 0.08, t, t + 0.1, OUT + 0.06, true);
      }
      if (Math.abs(e.nz) > 0.5) condensers(k, e);
    }
    roof(k, k.index);
    if (k.index === 3) link(k);
  },
  collide(k) { if (k.index === 3) link(k); },
} satisfies Site;
