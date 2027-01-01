import { SURF, at, pt2, type Edge, type MassSite, type P3, type Site, type Surf } from './_api.ts';
import * as D from './_city-0-kit.ts';
const DARK: Surf = { s: SURF.plain, c: 0x3a3838 };
const SOFFIT: Surf = { s: SURF.plain, c: 0x4a4644 };
const CANOPY: Surf = { s: SURF.plain, c: 0x6a6e72 };
const UNDER: Surf = { s: SURF.plain, c: 0x8e9090 };
const CAP: Surf = { s: SURF.concrete, c: 0xb8b2a6 };
const PAVE: Surf = { s: SURF.concrete, c: 0xb4b0a8 };

function slab(k: MassSite, top: P3[], t: number, edge: Surf, under: Surf, skin: Surf) {
  const m = k.m, low = top.map((p): P3 => [p[0], p[1] - t, p[2]]);
  const cx = top.reduce((a, p) => a + p[0], 0) / top.length, cz = top.reduce((a, p) => a + p[2], 0) / top.length;
  m.paint(skin).faceTo(top, 0, 1, 0);
  m.paint(under).faceTo(low, 0, -1, 0);
  m.paint(edge);
  for (let i = 0; i < top.length; i++) {
    const j = (i + 1) % top.length;
    m.faceTo([low[i], low[j], top[j], top[i]], (top[i][0] + top[j][0]) / 2 - cx, 0, (top[i][2] + top[j][2]) / 2 - cz);
  }
}

function planter(k: MassSite, e: Edge, s0: number, s1: number, g: number, y: number) {
  k.m.paint(k.detail.style.wall).ebox(e, s0, s1, g - 0.4, y - 0.08, 0, 0.75, 3);
  if (k.col) return;
  k.m.paint(CAP).ebox(e, s0 - 0.04, s1 + 0.04, y - 0.08, y, 0, 0.8, 0);
}

function pave(k: MassSite, e: Edge, s0: number, s1: number, o0: number, o1: number) {
  const n = Math.max(1, Math.round((s1 - s0) / 4)), m = k.m.paint(PAVE);
  const p = (s: number, o: number): P3 => { const [x, z] = pt2(e, s, o); return [x, k.groundY(x, z) + 0.06, z]; };
  for (let i = 0; i < n; i++) { const a = s0 + ((s1 - s0) * i) / n, b = s0 + ((s1 - s0) * (i + 1)) / n; m.faceTo([p(a, o0), p(b, o0), p(b, o1), p(a, o1)], 0, 1, 0); }
}

function build(k: MassSite) {
    const N = k.detail.walls.find((w) => w.e.nz < -0.9), E = k.detail.walls.find((w) => w.e.nx > 0.9), W = k.detail.walls.find((w) => w.e.nx < -0.9);
  const d = D.mainDoor(k);
  if (!N || !E || !W || !d) return;
  const n = N.e, e = E.e, b = k.model.base, roof = k.detail.roof;
  const half = n.len / 2, run = 8.2, y = b + 3.4;
  planter(k, n, d.s + d.w / 2 + 0.35, half, d.ground, b + 1.1);
  if (k.col) return;
  const c = (s: number, o: number) => at(n, s, y, o);
  slab(k, [c(-1.9, 0), c(half + 0.2, 0), c(half + 0.2, 1.6), c(-1.9, 1.6)], 0.28, CANOPY, UNDER, CANOPY);
  slab(k, [c(-1.9, -run), c(0, -run), c(0, 0), c(-1.9, 0)], 0.28, CANOPY, UNDER, CANOPY);
  const slope = (roof.top - roof.eave) / W.e.len, side = 0.4, out = 1.5, lift = 0.06;
  const r = (s: number, o: number) => at(n, s, roof.top + o * slope + lift, o);
  slab(k, [r(-side, -0.3), r(n.len + side, -0.3), r(n.len + side, out), r(-side, out)], 0.32, DARK, SOFFIT, k.detail.style.roof);
  if (k.lod > 1) return;
  for (const w of [E, W]) {
    const q = w.e, hi = (s: number) => (q.tz > 0 ? roof.top - s * slope : roof.eave + s * slope);
    const f = (s: number, dy: number) => at(q, s, hi(s) + dy, 0.42);
    k.m.paint(DARK).faceTo([f(0, -0.3), f(q.len, -0.3), f(q.len, 0.06), f(0, 0.06)], q.nx, 0, q.nz);
  }
  pave(k, n, -1.9, half + 0.4, 0, 3.2);
  pave(k, e, e.len - run, e.len, 0, 1.9);
  D.sill(k, D.windows(k, [W, E], { all: true }).filter((o) => o.y1 < b + 3.2), { kind: 'stone', h: 0.1, d: 0.06, color: 0xb8b2a6 });
  if (k.lod) return;
  k.m.paint(DARK);
  for (const o of D.windows(k, [N, E], { all: true })) {
    if (o.y1 > b + 3.2 || o.y0 > b + 1.5) continue;
    const cnt = Math.round(o.width / 0.68);
    for (let i = 1; i < cnt; i++) { const s = o.s0 + (o.width * i) / cnt; k.m.relief(o.wall.e, s - 0.04, s + 0.04, o.y0, o.y1, 0.04); }
  }
  const s = 74.5 - W.e.a[1];
  k.m.paint({ s: SURF.plain, c: 0x8a8c8e }).relief(W.e, s - 0.18, s + 0.18, b + 3.5, b + 3.8, 0.18);
  k.m.paint({ s: SURF.plain, c: 0x8c8c8a });
  for (const t of [9, 10.5, 12, 17, 18.5]) { const [x, z] = pt2(n, half, -t); k.m.cyl(x, roof.top - t * slope - 0.1, z, 0.12, 0.12, 0.5, 6); }
}

export default {
  id: 'osm:way/175637440',
  arrange(city, model, reg) {
    D.prepare(city, model, reg, { doors: 'main', cornice: true, bands: true, noSign: true });
    model.b = { ...model.b, yearBuilt: 2012 };
  },
  draw: build,
  collide: build,
} satisfies Site;
