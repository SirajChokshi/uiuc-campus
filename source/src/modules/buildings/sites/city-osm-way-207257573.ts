import { SURF, at, edgeAB, pt2, type Edge, type MassSite, type P3, type Site, type Surf, type Win, type XZ } from './_api.ts';
import * as D from './_city-0-kit.ts';

const GREEN: Surf = { s: SURF.seam, c: 0x3f6e5c };
const RIB: Surf = { s: SURF.plain, c: 0x2c4f42 };
const UNDER: Surf = { s: SURF.plain, c: 0x35574a };
const ALU: Surf = { s: SURF.plain, c: 0xc9cdd0 };
const SKY: Surf = { s: SURF.plain, c: 0x93a9bb };
const BLUE: Surf = { s: SURF.plain, c: 0x24408f };
const RED: Surf = { s: SURF.plain, c: 0xc8343c };
const STONE: Surf = { s: SURF.stone, c: 0xcfc6b2 };
const LAMP: Surf = { s: SURF.lamp, c: 0xfff0d8 };

type Q = [number, number, number];
function poly(k: MassSite, e: Edge, q: Q[], ds = 0, dy = 0, dout = 1) {
  k.m.faceTo(q.map(([s, y, o]): P3 => at(e, s, y, o)), e.tx * ds + e.nx * dout, dy, e.tz * ds + e.nz * dout);
}
const flat = (k: MassSite, e: Edge, pts: [number, number][], o: number) => poly(k, e, pts.map(([s, y]): Q => [s, y, o]));
function bar(k: MassSite, e: Edge, s0: number, s1: number, y0: number, y1: number, o: number) {
  k.m.wall(e, s0, s1, y0, y1, 0, 0, o);
}
function glass(k: MassSite, e: Edge, s0: number, s1: number, y0: number, y1: number, o: number) {
  const w = s1 - s0, h = y1 - y0, base = k.model.detail![0].style.win;
  const win: Win = { ...base, mode: 1, floorH: h + 0.4, w, h, sill: 0.2, recess: 0.03, cols: 1, rows: 1, barred: true, trimBits: 0, frame: 0xc9cdd0, group: 1, uneven: 0 };
  k.m.paint(ALU, k.kit.id(`wg1509|${w.toFixed(2)}|${h.toFixed(2)}`, win), w + 0.4).wall(e, s0, s1, y0, y1, 0.2, 0.2, o);
}

const LOW = 3.15, HIGH = 3.95;
function canopy(k: MassSite, e: Edge, s0: number, s1: number, y: number, d: number, x0: number, x1: number, ends: [boolean, boolean]) {
  const { m } = k, lo = y + LOW, hi = y + HIGH;
  const top: Q[] = [[s0, hi, 0], [s1, hi, 0], [s1 + x1, lo, d], [s0 - x0, lo, d]];
  m.paint(GREEN); poly(k, e, top, 0, 1, 0.5);
  m.paint(RIB); poly(k, e, [[s0 - x0, lo - 0.18, d], [s1 + x1, lo - 0.18, d], [s1 + x1, lo, d], [s0 - x0, lo, d]]);
  if (k.lod === 2) return;
  m.paint(UNDER); poly(k, e, [[s0, lo - 0.18, 0], [s1, lo - 0.18, 0], [s1 + x1, lo - 0.18, d], [s0 - x0, lo - 0.18, d]], 0, -1, 0);
  for (const [on, s, x, g] of [[ends[0], s0, s0 - x0, -1], [ends[1], s1, s1 + x1, 1]] as [boolean, number, number, number][]) {
    if (on) { m.paint(GREEN); poly(k, e, [[s, hi, 0], [x, lo, d], [s, lo - 0.18, 0]], g, 0.3, 0); }
  }
  if (k.lod > 0) return;
  m.paint(RIB);
  for (const s of D.spaced(s0, s1, 0.6)) poly(k, e, [[s - 0.03, hi + 0.02, 0.02], [s + 0.03, hi + 0.02, 0.02], [s + 0.03, lo + 0.02, d], [s - 0.03, lo + 0.02, d]], 0, 1, 0.5);
  m.paint({ s: SURF.plain, c: 0xe6dcc0 });
  for (const s of D.spaced(s0, s1, 0.6).map((v) => v + 0.3).filter((v) => v < s1 - 0.2)) {
    const t = 0.78, yy = hi + (lo - hi) * t + 0.03, oo = d * t;
    poly(k, e, [[s, yy + 0.07, oo - 0.12], [s + 0.09, yy, oo], [s, yy - 0.07, oo + 0.12], [s - 0.09, yy, oo]], 0, 1, 0.5);
  }
}

function emblem(k: MassSite, e: Edge, c: number, y: number) {
  const { m } = k, o = 0.08, n = k.lod === 0 ? 10 : 5;
  const flat = (_k: MassSite, _e: Edge, pts: [number, number][], oo: number) => poly(k, e, pts.map(([s, yy]): Q => [c + (s - c) * 0.8, y + (yy - y) * 0.8, oo]));
  m.paint(BLUE);
  const bowl: [number, number][] = [];
  for (let i = 0; i <= n; i++) { const a = Math.PI + (Math.PI * i) / n; bowl.push([c + 0.72 * Math.cos(a), y + 0.35 + 0.85 * Math.sin(a)]); }
  flat(k, e, bowl, o);
  flat(k, e, [[c - 0.85, y + 0.35], [c + 0.85, y + 0.35], [c + 0.9, y + 0.52], [c - 0.9, y + 0.52]], o);
  flat(k, e, [[c - 0.5, y - 0.75], [c + 0.5, y - 0.75], [c + 0.28, y - 0.4], [c - 0.28, y - 0.4]], o);
  flat(k, e, [[c - 0.1, y + 0.5], [c + 0.25, y + 0.5], [c + 0.75, y + 1.05], [c + 0.55, y + 1.2]], o);
  if (k.lod > 0) return;
  m.paint(RED);
  flat(k, e, [[c - 0.75, y + 0.55], [c - 0.62, y + 0.55], [c - 0.95, y + 1.05], [c - 1.05, y + 0.98]], o);
  flat(k, e, [[c - 0.45, y + 0.55], [c - 0.33, y + 0.55], [c - 0.5, y + 1.15], [c - 0.62, y + 1.12]], o);
  m.paint({ s: SURF.plain, c: 0xdfe6f2 });
  for (const [ds, dy] of [[-0.3, 0.1], [0.05, -0.05], [0.32, 0.15], [-0.1, -0.28]]) flat(k, e, [[c + ds, y + dy + 0.09], [c + ds + 0.07, y + dy], [c + ds, y + dy - 0.09], [c + ds - 0.07, y + dy]], o + 0.01);
}

const EAST: XZ = [-1516.8, 999.6], C1: XZ = [-1516.8, 1001.5], C2: XZ = [-1521.2, 1006.1], SOUTH: XZ = [-1523.2, 1006.1];
const facing = (a: XZ, b: XZ) => { const e = edgeAB(a, b); return e.nx + e.nz > 0 ? e : edgeAB(b, a); };
const DEPTH = 1.7, MITRE = DEPTH * 0.414;
const corner = () => [facing(EAST, C1), facing(C1, C2), facing(C2, SOUTH)];

function post(k: MassSite, e: Edge, s: number, g: number) {
  if (k.lod === 2 && !k.col) return;
  k.m.paint(RIB).ebox(e, s - 0.06, s + 0.06, g - 0.5, g + LOW - 0.15, DEPTH - 0.25, DEPTH - 0.13, 3);
}
const WALK = 2.7;
function bollards(): XZ[] {
  const [a, b, c] = corner(), o = WALK - 0.25, out: XZ[] = [pt2(a, a.len / 2, o)];
  for (let i = 0; i < 5; i++) out.push(pt2(b, (b.len * i) / 4, o));
  out.push(pt2(c, c.len / 2, o));
  return out;
}

function tower(k: MassSite) {
  const { m } = k, y = k.mass.y0, door = k.doors[0];
  const g = door ? door.ground : y;
  for (const [i, e] of corner().entries()) {
    const mid = i === 1;
    canopy(k, e, 0, e.len, g, DEPTH, i === 2 ? 0 : MITRE, i === 0 ? 0 : MITRE, [false, false]);
    if (mid) for (const s of [0.1, e.len / 2 - 1.6, e.len / 2 + 1.6, e.len - 0.1]) post(k, e, s, g);
    k.m.paint({ s: SURF.concrete, c: 0xa9a59c });
    const x0 = i === 2 ? 0 : WALK * 0.414, x1 = i === 0 ? 0 : WALK * 0.414;
    poly(k, e, [[0, g + 0.06, 0], [e.len, g + 0.06, 0], [e.len + x1, g + 0.06, WALK], [-x0, g + 0.06, WALK]], 0, 1, 0);
    if (k.lod < 2) poly(k, e, [[-x0, g - 0.6, WALK], [e.len + x1, g - 0.6, WALK], [e.len + x1, g + 0.06, WALK], [-x0, g + 0.06, WALK]]);
    const a = mid ? 0.75 : 0.35, b = e.len - a;
    if (!mid) {
      glass(k, e, a, b, g + 0.75, g + LOW - 0.25, 0.04);
      if (k.lod < 2) { m.paint(ALU); bar(k, e, a, b, g + 2.35, g + 2.47, 0.06); }
    } else {
      glass(k, e, a, b, g + 2.4, g + LOW - 0.25, 0.04);
      const dc = door ? door.s : e.len / 2, dw = (door?.w ?? 2.4) / 2;
      glass(k, e, a, dc - dw, g, g + 2.4, 0.04);
      glass(k, e, dc + dw, b, g, g + 2.4, 0.04);
      if (k.lod < 2) {
        m.paint(ALU);
        bar(k, e, a, b, g + 2.3, g + 2.52, 0.08);
        for (const s of [a, b, dc - dw, dc + dw]) bar(k, e, s - 0.05, s + 0.05, g, g + LOW - 0.25, 0.07);
        for (const [p, q] of [[a, dc - dw], [dc + dw, b]]) { bar(k, e, p, q, g + 0.9, g + 1.0, 0.07); bar(k, e, p, q, g, g + 0.15, 0.07); }
      }
      const w0 = 0.6, w1 = e.len - 0.6, y0 = y + 4.5, y1 = y + 7.15;
      const tones = [0x7f93a3, 0x93a8b8, 0xa8bac8];
      for (let j = 0; j < 3; j++) for (let q = 0; q < (k.lod ? 1 : 5); q++) {
        const cols = k.lod ? 1 : 5, p0 = w0 + ((w1 - w0) * q) / cols, p1 = w0 + ((w1 - w0) * (q + 1)) / cols;
        m.paint({ s: SKY.s, c: tones[Math.min(2, Math.max(0, j + ((q * 7 + j) % 4 === 1 ? -1 : 0)))] }).wall(e, p0, p1, y0 + ((y1 - y0) * j) / 3, y0 + ((y1 - y0) * (j + 1)) / 3, 0, 0, 0.04);
      }
      emblem(k, e, e.len / 2, y + 5.65);
      if (k.lod < 2) {
        m.paint(ALU);
        for (let j = 0; j <= 5; j++) { const s = w0 + ((w1 - w0) * j) / 5; bar(k, e, s - 0.04, s + 0.04, y0, y1, 0.12); }
        for (let j = 0; j <= 3; j++) { const yy = y0 + ((y1 - y0) * j) / 3; bar(k, e, w0, w1, yy - 0.04, yy + 0.04, 0.12); }
      }
    }
    if (k.lod < 2) {
      m.paint(STONE);
      m.relief(e, 0, a, g - 0.3, g + 0.75, 0.04, true);
      m.relief(e, b, e.len, g - 0.3, g + 0.75, 0.04, true);
    }
    if (!mid && k.lod === 0) m.paint(LAMP).relief(e, 0.1, 0.25, g + 2.0, g + 2.6, 0.1);
  }
  if (k.lod === 2) return;
  bollards().forEach(([x, z], i) => {
    m.paint({ s: SURF.plain, c: i % 2 ? 0xd9693a : 0x2f4fa8 });
    if (k.lod) m.box(x, g, z, 0.2, 1.1, 0.2); else { m.cyl(x, g, z, 0.11, 0.11, 1.1, 8, false); m.cyl(x, g + 1.1, z, 0.11, 0.05, 0.08, 8); }
  });
}

function wings(k: MassSite) {
  const { m } = k, y = k.mass.y0;
  for (const w of k.detail.walls) {
    const e = w.e;
    if (w.ring || !(e.nx > 0.9 || e.nz > 0.9) || e.len < 10) continue;
    const east = e.nx > 0.9, g = y + 0.05;
    const cs = (w.fit?.panels ?? []).filter((p) => p.win && !p.blank).map((p) => (p.s0 + p.s1) / 2).sort((p, q) => (east ? p - q : q - p));
    cs.forEach((c, i) => {
      if (i === 0) {
        canopy(k, e, east ? 0 : c - 2.8, east ? c + 2.8 : e.len, g, DEPTH, east ? 0 : 0.1, east ? 0.1 : 0, [!east, east]);
        post(k, e, c + (east ? 2.6 : -2.6), g);
        post(k, e, c + (east ? -2.6 : 2.6), g);
      }
      else canopy(k, e, c - 2.7, c + 2.7, g, 1.4, 0.1, 0.1, [true, true]);
      if (k.lod === 2) return;
      m.paint(STONE).relief(e, c - 2.5, c + 2.5, y + 1.23, y + 1.35, 0.08, true);
      const s = c + (east ? 3.0 : -3.0);
      m.paint(w.style.wall).relief(e, s - 0.5, s + 0.5, y - 0.3, y + 3.9, 0.18);
      m.paint(STONE).relief(e, s - 0.52, s + 0.52, y - 0.3, y + 0.6, 0.21, true);
      if (k.lod === 0) {
        m.paint({ s: SURF.plain, c: 0x3a3a3a }).ebox(e, s - 0.14, s + 0.14, y + 2.2, y + 2.95, 0.18, 0.26);
        m.paint(LAMP).wall(e, s - 0.09, s + 0.09, y + 2.27, y + 2.88, 0, 0, 0.27);
      }
    });
  }
}

export default {
  id: 'osm:way/207257573',
  keepCorrections: true,
  arrange(city, model, reg) { D.prepare(city, model, reg, { doors: 'main' }); },
  draw(k) { if (k.mass.part === 1) tower(k); else if (k.mass.part === 0) wings(k); },
  collide(k) {
    if (k.mass.part !== 1) return;
    const g = k.doors[0]?.ground ?? k.mass.y0, e = corner()[1];
    for (const s of [0.1, e.len / 2 - 1.6, e.len / 2 + 1.6, e.len - 0.1]) post(k, e, s, g);
    for (const [x, z] of bollards()) k.m.box(x, g, z, 0.22, 1.1, 0.22);
  },
} satisfies Site;
