import { SURF, at, pt2, type Edge, type MassSite, type Site, type Surf } from './_api.ts';

const BRICK: Surf = { s: SURF.brick, c: 0xc8705c };
const SOLDIER: Surf = { s: SURF.brick, c: 0xa85a48 };
const TAN: Surf = { s: SURF.concrete, c: 0xc4bfb2 };
const JOINT: Surf = { s: SURF.plain, c: 0x8a857a };
const CAP: Surf = { s: SURF.plain, c: 0xc9c8c2 };
const SHINGLE: Surf = { s: SURF.shingle, c: 0x4e5258 };

const HALF = 4.0, OPEN = 3.0, FACE = 0.1;

function band(k: MassSite, e: Edge, s0: number, s1: number, y: number, h: number, o = 0) {
  if (s1 - s0 < 0.1 || k.lod === 2) return;
  if (k.lod) { k.m.paint(TAN).wall(e, s0, s1, y, y + h, s0, y, o + 0.02); return; }
  k.m.paint(TAN).wall(e, s0, s1, y, y + h, s0, y, o + 0.015);
  k.m.paint(JOINT);
  const f = o + 0.022, n = Math.max(1, Math.round((s1 - s0) / 0.3)), rows = Math.max(1, Math.round(h / 0.2));
  for (let i = 1; i < n; i++) { const s = s0 + ((s1 - s0) * i) / n; k.m.wall(e, s - 0.008, s + 0.008, y, y + h, s, y, f); }
  for (let j = 0; j <= rows; j++) { const v = y + (h * j) / rows; k.m.wall(e, s0, s1, v - 0.008, v + 0.008, s0, y, f); }
}

function skirt(k: MassSite, e: Edge, s0: number, s1: number) {
  if (k.lod === 2) return;
  const y = k.top - 0.05, r = 0.9, d = 1.1, p = (s: number, v: number, o: number) => at(e, s, v, o);
  k.m.paint(SHINGLE);
  k.m.faceTo([p(s0, y, -0.05), p(s1, y, -0.05), p(s1, y + r, -d), p(s0, y + r, -d)], e.nx, 1.5, e.nz);
  k.m.faceTo([p(s0, y + r, -d), p(s1, y + r, -d), p(s1, y - 0.1, -d - 1.2), p(s0, y - 0.1, -d - 1.2)], -e.nx, 1.5, -e.nz);
  for (const [s, q] of [[s0, -1], [s1, 1]]) k.m.faceTo([p(s, y - 0.1, -0.05), p(s, y + r, -d), p(s, y - 0.1, -d - 1.2)], e.tx * q, 0, e.tz * q);
  if (!k.lod) k.m.paint(CAP).ebox(e, s0, s1, k.top - 0.14, k.top + 0.02, -0.2, 0.08, 0);
}

function bay(k: MassSite, e: Edge, c: number, head: number) {
  const { m, lod } = k;
  const a = c - HALF, b = c + HALF, l = c - OPEN, r = c + OPEN;
  const shoulder = k.top + 0.75, peak = shoulder + 0.6;
  const top = (s: number) => peak - ((peak - shoulder) * Math.abs(s - c)) / HALF;
  const p = (s: number, y: number, o: number) => at(e, s, y, o);
  for (const [s0, s1] of [[a, c], [c, b]]) {
    const t0 = top(s0), t1 = top(s1), y0 = k.top - 0.2;
    m.paint(BRICK).wall(e, s0, s1, y0, t0, s0, y0, FACE, t1, y0);
    m.faceTo([p(s0, y0, -0.35), p(s1, y0, -0.35), p(s1, t1, -0.35), p(s0, t0, -0.35)], -e.nx, 0, -e.nz);
    m.paint(CAP);
    if (lod < 2) m.wall(e, s0, s1, t0 - 0.1, t0 + 0.03, s0, t0, FACE + 0.03, t1 + 0.03, t1 - 0.1);
    m.faceTo([p(s0, t0 + 0.03, -0.38), p(s1, t1 + 0.03, -0.38), p(s1, t1 + 0.03, FACE + 0.03), p(s0, t0 + 0.03, FACE + 0.03)], 0, 1, 0);
  }
  m.paint(BRICK);
  for (const [s, q] of [[a, -1], [b, 1]]) m.faceTo([p(s, k.top - 0.2, -0.35), p(s, k.top - 0.2, FACE), p(s, shoulder, FACE), p(s, shoulder, -0.35)], e.tx * q, 0, e.tz * q);
  if (lod === 2) return;
  m.ebox(e, a, b, k.top - 0.3, k.top - 0.2, 0, FACE, 2);
  band(k, e, a, b, head, 0.3);
  band(k, e, a + 0.15, a + 2.0, shoulder - 0.75, 0.4, FACE);
  band(k, e, b - 2.0, b - 0.15, shoulder - 0.75, 0.4, FACE);
  const g = head - 3.3;
  for (const [s0, s1] of [[a + 0.1, l], [r, b - 0.1]]) {
    m.paint(SOLDIER).wall(e, s0, s1, g + 1.0, g + 1.24, s0, g, 0.015);
    if (!lod) for (let s = s0 + 0.1; s < s1 - 0.05; s += 0.1) m.paint(JOINT).wall(e, s, s + 0.01, g + 1.0, g + 1.24, s, g, 0.022);
  }
  band(k, e, a - 0.25, a, g - 0.6, k.top - g + 0.5);
  band(k, e, b, b + 0.25, g - 0.6, k.top - g + 0.5);
}

function build(k: MassSite) {
  for (const w of k.detail.walls) {
    const e = w.e;
    if (e.nx > -0.9) continue;
    const [x, z] = pt2(e, e.len / 2, 0.3), head = (k.mass.part === 1 ? k.groundY(x, z) : k.model.base + 0.18) + 3.3;
    const t = w.taken[0];
    let spans = [[0, e.len]];
    if (t) { const c = (t[0] + t[1]) / 2; bay(k, e, c, head); spans = [[0, c - HALF - 0.25], [c + HALF + 0.25, e.len]]; }
    for (const [s0, s1] of spans) {
      band(k, e, s0, s1, head, 0.3);
      band(k, e, s0, s1, k.top - 0.5, 0.36);
      skirt(k, e, s0, s1);
    }
  }
}

export default { id: 'osm:way/245340132', draw: build } satisfies Site;
