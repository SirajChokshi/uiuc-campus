
import { SURF, at, shade, type Edge, type MassSite, type P3, type Site } from './_api.ts';

const EAVE = 2.4, BREAK = 3.95, RISE = 1.2;
const FRONT_FOOT = 0.64, FOOT = 0.8, HEAD = 0.3;
const SHINGLE = { s: SURF.shingle, c: 0x6c6d6e };
const GUTTER = { s: SURF.plain, c: 0xe9e8e3 };
const CAP = { s: SURF.metal, c: 0x5a5b5d };
const STEEL = { s: SURF.metal, c: 0xb4b6b6 };

const isFront = (e: Edge) => e.nx < -0.7;

function ring(es: Edge[], out: (e: Edge) => number, y: number): P3[] {
  return es.map((e, i) => {
    const p = es[(i + es.length - 1) % es.length], a = out(p), b = out(e);
    const det = p.nx * e.nz - p.nz * e.nx;
    return [e.a[0] + (a * e.nz - b * p.nz) / det, y, e.a[1] + (b * p.nx - a * e.nx) / det];
  });
}

function band(k: MassSite, es: Edge[], a: P3[], b: P3[], up: number) {
  es.forEach((e, i) => {
    const j = (i + 1) % es.length, h = Math.abs(up) === 1 ? 0.01 : 1;
    k.m.faceTo([a[i], a[j], b[j], b[i]], e.nx * h, up, e.nz * h);
  });
}

function roof(k: MassSite, es: Edge[]) {
  const { m } = k, y0 = k.model.base + EAVE, y1 = k.model.base + BREAK;
  const low = (d: number, y: number) => ring(es, (e) => (isFront(e) ? FRONT_FOOT : FOOT) + d, y);
  const high = (d: number, y: number) => ring(es, () => HEAD + d, y);
  m.paint(GUTTER);
  band(k, es, ring(es, () => -0.05, y0), low(0, y0), -1);
  if (k.lod < 2) {
    band(k, es, low(-0.02, y0 - 0.03), low(0.08, y0 - 0.03), -1);
    band(k, es, low(0.08, y0 - 0.03), low(0.08, y0 + 0.11), 0);
    band(k, es, low(0.08, y0 + 0.11), low(-0.06, y0 + 0.11), 1);
  }
  m.paint(SHINGLE);
  const head = high(0, y1);
  band(k, es, low(0, y0), head, 0.2);
  const half = Math.min(...es.map((e) => e.len)) / 2 + HEAD;
  band(k, es, head, ring(es, () => HEAD - half + 0.02, y1 + RISE), 1);
  if (k.lod === 0) {
    m.paint(CAP);
    band(k, es, high(0.035, y1 - 0.06), high(0.02, y1 + 0.015), 0);
    band(k, es, high(0.02, y1 + 0.015), high(-0.12, y1 + 0.045), 1);
  }
}

function blind(k: MassSite, e: Edge, s: number) {
  const wall = k.detail.style.wall, y0 = k.model.base + 0.95, y1 = k.model.base + EAVE - 0.1, w = 0.24;
  k.m.paint({ s: wall.s, c: shade(wall.c, 0.88) }).wall(e, s - w, s + w, y0, y1, 0, 0, 0.015);
  k.m.paint(wall);
  k.m.relief(e, s - w - 0.08, s - w, y0, y1, 0.07);
  k.m.relief(e, s + w, s + w + 0.08, y0, y1, 0.07);
  k.m.relief(e, s - w - 0.1, s + w + 0.1, y0 - 0.1, y0, 0.1);
}

function spout(k: MassSite, e: Edge, s: number) {
  const y = k.model.base + EAVE, p = at(e, s, 0, 0.08), g = k.groundY(p[0], p[2]);
  k.m.paint(GUTTER);
  k.m.beam(at(e, s, y, FOOT - 0.1), at(e, s, y - 0.4, 0.07), 0.08);
  k.m.beam(at(e, s, y - 0.38, 0.07), at(e, s, g + 0.15, 0.07), 0.08);
  k.m.beam(at(e, s, g + 0.17, 0.07), at(e, s, g + 0.06, 0.3), 0.08);
}

function draw(k: MassSite) {
  if (k.index !== 0) return;
  const es = k.detail.walls.filter((w) => !w.ring).map((w) => w.e);
  if (es.length !== 4) return;
  roof(k, es);
  if (k.lod > 0) return;
  const base = k.model.base;
  for (const e of es) {
    const north = e.nz < -0.7;
    if (!north && e.nz < 0.7) continue;
    const from = (d: number) => (north ? e.len - d : d);
    blind(k, e, from(1.3));
    blind(k, e, from(2.5));
    spout(k, e, from(0.35));
    if (!north) continue;
    const p = at(e, from(5.2), 0, 0.6), g = k.groundY(p[0], p[2]);
    k.m.paint({ s: SURF.louver, c: 0x7d807f }).box(p[0], g - 0.1, p[2], 0.8, 0.95, 0.75, e.tx, e.tz);
    k.m.paint(CAP).box(p[0], g + 0.85, p[2], 0.82, 0.04, 0.77, e.tx, e.tz);
    const v = at(e, from(3.2), 0, -0.6), top = base + BREAK + 1;
    k.m.paint(STEEL).cyl(v[0], base + BREAK, v[2], 0.11, 0.11, top - base - BREAK, 8, false);
    k.m.cyl(v[0], top, v[2], 0.18, 0.02, 0.14, 8);
  }
}

export default { id: 'osm:way/1094958168', keepCorrections: true, draw } satisfies Site;
