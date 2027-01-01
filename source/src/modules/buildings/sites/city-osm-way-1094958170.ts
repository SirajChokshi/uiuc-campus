
import { SURF, at, edgeAB, pt2, type Edge, type MassSite, type P3, type Site, type Surf, type XZ } from './_api.ts';

const CREAM: Surf = { s: SURF.plain, c: 0xd9d0bf };
const LIP: Surf = { s: SURF.plain, c: 0xc2b8a6 };
const INSET: Surf = { s: SURF.plain, c: 0xa89e8e };
const SOFFIT: Surf = { s: SURF.plain, c: 0xd6d0c4 };
const SHINGLE: Surf = { s: SURF.shingle, c: 0x6c6e6a };
const CAP: Surf = { s: SURF.plain, c: 0x3f5a50 };
const BRICK: Surf = { s: SURF.brick, c: 0x8c5446 };
const FOOT: Surf = { s: SURF.concrete, c: 0xa9a59c };
const WALK: Surf = { s: SURF.concrete, c: 0xb3afa7 };
const LAMP: Surf = { s: SURF.lamp, c: 0xfff0d8 };
const UNIT: Surf = { s: SURF.plain, c: 0xa9acad };
const UNITS = [1824, 1837, 1851, 1865, 1878, 0];

const LOW = 3.5, HIGH = 4.6, DEEP = 2.2, RISE = 1.1, RUN = 3.0, END = 1.6, BACK = DEEP - RUN;
const WEST = [edgeAB([-1558.9, 1808.9], [-1561.6, 1832.1]), edgeAB([-1562.7, 1832.0], [-1566.7, 1865.8]), edgeAB([-1565.3, 1865.9], [-1568.1, 1889.3])];
const REACH = [4.0, 3.3, 4.8];

type F = (s: number, h: number, o: number) => P3;
const frame = (k: MassSite, e: Edge): F => (s, h, o) => at(e, s, k.model.base + h, o);
function quad(k: MassSite, c: Surf, p: P3[], x: number, y: number, z: number) { k.m.paint(c).faceTo(p, x, y, z); }
function level(k: MassSite, e: Edge, c: Surf, s0: number, s1: number, h: number, o0: number, o1: number, up: number) {
  const P = frame(k, e);
  quad(k, c, [P(s0, h, o0), P(s1, h, o0), P(s1, h, o1), P(s0, h, o1)], 0, up, 0);
}
function side(k: MassSite, e: Edge, c: Surf, s: number, pts: [number, number][], d: number) {
  const P = frame(k, e);
  quad(k, c, pts.map(([o, h]) => P(s, h, o)), e.tx * d, 0, e.tz * d);
}

function fascia(k: MassSite, e: Edge, s0: number, s1: number, o: number) {
  level(k, e, SOFFIT, s0, s1, LOW - 0.02, 0, o, -1);
  if (k.lod === 0) k.m.paint(LIP).wall(e, s0, s1, k.model.base + HIGH - 0.22, k.model.base + HIGH, s0, 0, o + 0.015);
}

function pave(k: MassSite, e: Edge, s0: number, s1: number, o: number) {
  const n = Math.max(1, Math.round((s1 - s0) / 4));
  const p = (s: number, d: number): P3 => { const [x, z] = pt2(e, s, d); return [x, k.groundY(x, z) + 0.04, z]; };
  k.m.paint(WALK);
  for (let i = 0; i < n; i++) {
    const a = s0 + ((s1 - s0) * i) / n, b = s0 + ((s1 - s0) * (i + 1)) / n;
    k.m.faceTo([p(a, 0), p(b, 0), p(b, o), p(a, o)], 0, 1, 0);
  }
}

function walk(k: MassSite, e: Edge, s0: number, s1: number) {
  const P = frame(k, e), top = HIGH + RISE;
  fascia(k, e, s0, s1, DEEP);
  quad(k, SHINGLE, [P(s0, HIGH, DEEP + 0.08), P(s1, HIGH, DEEP + 0.08), P(s1, top, BACK), P(s0, top, BACK)], e.nx, 3, e.nz);
  k.m.paint(CAP).faceTo([P(s0, top, BACK), P(s1, top, BACK), P(s1, HIGH, BACK), P(s0, HIGH, BACK)], -e.nx, 0, -e.nz);
  if (k.lod === 0) k.m.paint(CAP).ebox(e, s0, s1, k.model.base + top - 0.04, k.model.base + top + 0.06, BACK - 0.05, BACK + 0.15);
  for (const [s, d] of [[s0, -1], [s1, 1]]) side(k, e, CREAM, s, [[BACK, HIGH], [DEEP, HIGH], [BACK, top]], d);
  if (k.lod === 0) for (let s = s0 + 2; s < s1 - 1; s += 4) level(k, e, LAMP, s - 0.12, s + 0.12, LOW - 0.04, 1, 1.24, -1);
}

function gable(k: MassSite, e: Edge, c: number, hw: number, rise: number, o: number, len: number) {
  const P = frame(k, e), t = HIGH + rise;
  quad(k, CREAM, [P(c - hw, HIGH, o), P(c + hw, HIGH, o), P(c, t, o)], e.nx, 0, e.nz);
  quad(k, CREAM, [P(c - hw, HIGH, o - len), P(c + hw, HIGH, o - len), P(c, t, o - len)], -e.nx, 0, -e.nz);
  for (const d of [-1, 1]) {
    quad(k, SHINGLE, [P(c + d * (hw + 0.15), HIGH - 0.05, o + 0.2), P(c, t + 0.1, o + 0.2), P(c, t + 0.1, o - len), P(c + d * (hw + 0.15), HIGH - 0.05, o - len)], e.tx * d, 1, e.tz * d);
    if (k.lod < 2) {
      quad(k, LIP, [P(c + d * (hw + 0.15), HIGH - 0.22, o + 0.2), P(c, t - 0.12, o + 0.2), P(c, t + 0.1, o + 0.2), P(c + d * (hw + 0.15), HIGH - 0.05, o + 0.2)], e.nx, 0, e.nz);
      quad(k, SOFFIT, [P(c + d * (hw + 0.15), HIGH - 0.22, o + 0.2), P(c, t - 0.12, o + 0.2), P(c, t - 0.12, o), P(c + d * (hw + 0.15), HIGH - 0.22, o)], 0, -1, 0);
    }
  }
  if (k.lod < 2) {
    const i = hw * 0.6;
    quad(k, INSET, [P(c - i, HIGH + 0.22, o + 0.02), P(c + i, HIGH + 0.22, o + 0.02), P(c, HIGH + 0.22 + (i / hw) * rise, o + 0.02)], e.nx, 0, e.nz);
  }
}

const NORTH = edgeAB([-1549.3, 1810.0], [-1558.9, 1808.9]);
const SOUTH = edgeAB([-1568.1, 1889.3], [-1558.9, 1890.4]);

function pavilion(k: MassSite, e: Edge, s0: number, s1: number) {
  const a = Math.max(0, s0), b = Math.min(e.len, s1);
  fascia(k, e, a, b, END);
  if (k.lod < 2) pave(k, e, a, b, END + 0.4);
  gable(k, e, (s0 + s1) / 2, (s1 - s0) / 2, 2.6, END, END + 6);
}

const piers = (): [XZ, Edge][] => {
  const [n, , s] = WEST;
  return [[pt2(n, -END + 0.5, DEEP - 0.5), n], [pt2(n, 4.6, DEEP - 0.5), n], [pt2(NORTH, 1.6, END - 0.45), NORTH],
    [pt2(s, s.len + END - 0.5, DEEP - 0.5), s], [pt2(s, s.len - 4.6, DEEP - 0.5), s], [pt2(SOUTH, SOUTH.len - 1.6, END - 0.45), SOUTH]];
};
function columns(k: MassSite) {
  for (const [[x, z], e] of piers()) {
    const g = k.groundY(x, z), top = k.model.base + LOW;
    k.m.paint(BRICK).box(x, g - 0.3, z, 0.7, top - g + 0.3, 0.7, e.tx, e.tz, 3);
    if (k.lod === 0 && !k.col) k.m.paint(FOOT).box(x, g - 0.3, z, 0.8, 0.9, 0.8, e.tx, e.tz);
  }
}

function sign(k: MassSite, e: Edge, s: number, text: string, w: number, fg: number) {
  k.signs.push({ text, p: at(e, s, k.model.base + LOW + 0.44, DEEP + 0.04), nx: e.nx, nz: e.nz, w, h: 0.78, fg, bg: CREAM.c, serif: false, lit: true,
    bare: { depth: 0.12, layers: 5, markColor: 0xe9e6df, shadow: 0x2e2c2a } });
}

export default {
  id: 'osm:way/1094958170',
  keepCorrections: true,
  draw(k) {
    if (k.index !== 0) return;
    WEST.forEach((e, i) => {
      const a = i === 0 ? -END : 0, b = i === 2 ? e.len + END : e.len;
      walk(k, e, a, b);
      if (k.lod < 2) pave(k, e, a, b, REACH[i]);
    });
    const [n, m, s] = WEST;
    gable(k, n, 2.2, 2.1, 1.7, DEEP, 5);
    gable(k, m, 3.5, 2.1, 1.6, DEEP, 3.2);
    gable(k, m, m.len - 3.3, 2.1, 1.6, DEEP, 3.2);
    gable(k, s, s.len - 2.3, 2.1, 1.7, DEEP, 5);
    pavilion(k, NORTH, 1.0, NORTH.len + DEEP);
    pavilion(k, SOUTH, -DEEP, SOUTH.len - 1.0);
    columns(k);
    if (k.lod < 2) {
      k.m.paint(UNIT);
      for (const z of UNITS) k.m.box(z ? -1547.2 - ((z - 1812) * 9.1) / 77.6 : -1557, k.model.base + 4.65, z || 1856, 1.3, 1.0, 1.1, n.tx, n.tz);
    }
    if (k.lod === 0) { sign(k, n, 2.3, 'GREEN ONION', 5.8, 0x3c9a22); sign(k, n, 8.1, 'ASIAN MARKET', 6.2, 0xc2305c); }
  },
  collide(k) { if (k.index === 0) columns(k); },
} satisfies Site;
