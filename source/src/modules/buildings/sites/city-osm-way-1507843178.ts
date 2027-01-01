
import { SURF, at, type Edge, type MassSite, type Model, type P3, type Site, type Surf } from './_api.ts';

const WHITE: Surf = { s: SURF.plain, c: 0xecebe6 };
const SOFFIT: Surf = { s: SURF.plain, c: 0xdcdad3 };
const SIDING: Surf = { s: SURF.plain, c: 0xe4e3de };
const LAP: Surf = { s: SURF.plain, c: 0x8f8f8c };
const LAMP: Surf = { s: SURF.lamp, c: 0xfff0d0 };
const DARK: Surf = { s: SURF.plain, c: 0x2a2a2a };

const SLOPE = 0.72, THICK = 0.2, REACH = 0.8, RAKE = 0.45, BEAM = 0.32, POST = 0.26, COURSE = 0.2;

interface Frame { e: Edge; c: number; hw: number; depth: number; ceil: number; ridge: number; piers: number[]; out: number; r: number; brick: Surf }
const frames = new WeakMap<Model, Frame>();

function arrange(model: Model) {
  const q = model.masses[0], d = model.detail?.[0], col = model.columns?.find((k) => k.under);
  if (!q || !d || !col || q.grounded) return;
  const e = col.wall.e, c = e.len / 2, hw = c, ceil = q.y0, ridge = ceil + THICK + hw * SLOPE;
  const depth = Math.max(...q.poly[0].map((p) => -((p[0] - e.a[0]) * e.nx + (p[1] - e.a[1]) * e.nz)));
  const f: Frame = { e, c, hw, depth, ceil, ridge, piers: col.at, out: col.out, r: col.r, brick: col.surf };
  frames.set(model, f);
  const x = hw + REACH, low = ridge - x * SLOPE;
  d.walls = [];
  d.roof = {
    ...d.roof, top: ridge, walls: [], eaves: [], withGable: undefined,
    faces: [-1, 1].map((g) => [at(e, c + g * x, low, RAKE), at(e, c + g * x, low, -depth), at(e, c, ridge, -depth), at(e, c, ridge, RAKE)]),
    ridges: [[at(e, c, ridge, RAKE), at(e, c, ridge, -depth)]],
    heightAt: (px, pz) => ridge - Math.abs((px - e.a[0]) * e.tx + (pz - e.a[1]) * e.tz - c) * SLOPE,
  };
  col.h = ceil - BEAM - POST - col.y0;
}

function build(k: MassSite) {
  const f = frames.get(k.model);
  if (!f) return;
  const m = k.m, { e, c, hw, depth, ceil, ridge } = f, x = hw + REACH, back = -depth;
  const P = (s: number, y: number, o: number): P3 => at(e, c + s, y, o);
  const top = (s: number) => ridge - Math.abs(s) * SLOPE, under = (s: number) => top(s) - THICK;
  const face = (pts: [number, number][], o: number, g = 1) => m.faceTo(pts.map(([s, y]) => P(s, y, o)), e.nx * g, 0, e.nz * g);
  const flat = (s0: number, s1: number, y: number, o0: number, o1: number) => m.faceTo([P(s0, y, o0), P(s1, y, o0), P(s1, y, o1), P(s0, y, o1)], 0, -1, 0);
  const side = (s: number, y0: number, y1: number, o0: number, o1: number, g: number) => m.faceTo([P(s, y0, o0), P(s, y0, o1), P(s, y1, o1), P(s, y1, o0)], e.tx * g, 0, e.tz * g);
  const box = (s0: number, s1: number, y0: number, y1: number, o0: number, o1: number, open = 2) => m.ebox(e, c + s0, c + s1, y0, y1, o0, o1, open);

  m.paint(SIDING);
  face([[-hw, ceil], [hw, ceil], [0, under(0)]], 0);
  face([[-hw, ceil], [hw, ceil], [0, under(0)]], back, -1);
  for (const g of [-1, 1]) {
    const a = g * x;
    m.paint(WHITE);
    face([[a, top(a)], [0, ridge], [0, under(0)], [a, under(a)]], RAKE);
    if (k.lod === 2) continue;
    face([[a, top(a)], [0, ridge], [0, under(0)], [a, under(a)]], back, -1);
    side(a, under(a), top(a), back, RAKE, g);
    m.paint(SOFFIT).faceTo([P(a, under(a), RAKE), P(a, under(a), back), P(g * hw, ceil, back), P(g * hw, ceil, RAKE)], 0, -1, 0);
    m.faceTo([P(g * hw, ceil, RAKE), P(g * hw, ceil, 0), P(0, under(0), 0), P(0, under(0), RAKE)], 0, -1, 0);
  }
  if (k.lod === 2) return;
  m.paint(SOFFIT); flat(-hw, hw, ceil - 0.01, back, 0);

  const pierTop = ceil - BEAM - POST;
  for (const p of f.piers) {
    const s = p - c, front = f.out + f.r;
    m.paint(WHITE);
    box(s - 0.16, s + 0.16, ceil - BEAM, ceil, back, front - 0.04);
    box(s - 0.1, s + 0.1, pierTop, ceil - BEAM, f.out - 0.1, f.out + 0.1, 3);
    if (k.lod) continue;
    m.paint(f.brick); box(s - f.r - 0.03, s + f.r + 0.03, pierTop - 0.16, pierTop, f.out - f.r - 0.03, front + 0.03, 0);
  }

  const n = Math.floor((hw * SLOPE - 0.15) / COURSE);
  for (let i = 1; i <= n; i++) {
    const y = ceil + i * COURSE, w = (under(0) - y) / SLOPE;
    if (k.lod) { m.paint(LAP); face([[-w, y], [w, y], [w - 0.07, y + 0.05], [-w + 0.07, y + 0.05]], 0.02); continue; }
    const y0 = y - COURSE, w0 = w + COURSE / SLOPE, lip = 0.035;
    m.paint(SIDING); m.faceTo([P(-w0, y0, lip), P(w0, y0, lip), P(w, y, 0.005), P(-w, y, 0.005)], e.nx, 0.2, e.nz);
    m.paint(LAP); face([[-w0 + 0.01, y0], [w0 - 0.01, y0], [w0 - 0.07, y0 + 0.045], [-w0 + 0.07, y0 + 0.045]], lip + 0.004);
  }
  if (k.lod) return;
  m.paint(WHITE); box(-hw + 0.1, hw - 0.1, ceil - 0.04, ceil + 0.1, -0.05, 0.06);
  for (const o of [-1.3, -3.0]) {
    m.paint(DARK); box(-0.2, 0.2, ceil - 0.05, ceil, o - 0.2, o + 0.2);
    m.paint(LAMP); box(-0.16, 0.16, ceil - 0.12, ceil - 0.05, o - 0.16, o + 0.16);
  }
}

export default { id: 'osm:way/1507843178', arrange: (_city, model) => arrange(model), draw: build } satisfies Site;
