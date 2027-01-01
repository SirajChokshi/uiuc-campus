
import { SURF, at, shade, type Detail, type Door, type Edge, type MassSite, type MeshBuf, type P3, type Site, type Surf } from './_api.ts';
import * as D from './_city-0-kit.ts';

const flat = (c: number, s: number = SURF.plain): Surf => ({ s, c });
const WOOD = flat(0xf2efe8);
const STONE = flat(0xd2cbbd, SURF.concrete);
const GLASS = flat(0x2c363c, SURF.glass);
const GALV = flat(0xa9acad, SURF.metal);
const HOOD = flat(0xe4e4df);
const DARK = flat(0x2e2c2a);
const OVER = 0.45, TH = 0.06;

const strips = new WeakMap<Detail, P3[][]>();

const quad = (m: MeshBuf, e: Edge, s0: number, s1: number, y0: number, y1: number, o: number) => m.wall(e, s0, s1, y0, y1, s0, y0, o);

function blk(m: MeshBuf, e: Edge, s0: number, s1: number, y0: number, y1: number, d: number, f = 15, back = 0) {
  quad(m, e, s0, s1, y0, y1, d);
  if (f & 1) m.faceTo([at(e, s0, y1, d), at(e, s1, y1, d), at(e, s1, y1, back), at(e, s0, y1, back)], 0, 1, 0);
  if (f & 2) m.faceTo([at(e, s0, y0, back), at(e, s1, y0, back), at(e, s1, y0, d), at(e, s0, y0, d)], 0, -1, 0);
  if (f & 4) m.faceTo([at(e, s0, y0, back), at(e, s0, y0, d), at(e, s0, y1, d), at(e, s0, y1, back)], -e.tx, 0, -e.tz);
  if (f & 8) m.faceTo([at(e, s1, y0, d), at(e, s1, y0, back), at(e, s1, y1, back), at(e, s1, y1, d)], e.tx, 0, e.tz);
}
const S = (e: Edge, x: number, z: number) => (x - e.a[0]) * e.tx + (z - e.a[1]) * e.tz;

function halfGlass(k: MassSite, o: Door) {
  const e = o.wall.e, m = k.m, y = o.ground + o.rise, off = (o.seat ?? 0) + 0.12;
  const n = o.w < 1.5 ? 1 : 2, lw = o.w / n, [cols, rows] = n > 1 ? [3, 2] : e.nx > 0.9 ? [2, 2] : [4, 2];
  const y0 = y + o.h * 0.56, y1 = y + o.h - 0.14;
  for (let i = 0; i < n; i++) {
    const a = o.s - o.w / 2 + i * lw + 0.13, b = a + lw - 0.26;
    m.paint(GLASS); quad(m, e, a, b, y0, y1, off);
    if (k.lod) continue;
    m.paint(flat(o.color));
    for (let c = 1; c < cols; c++) { const s = a + ((b - a) * c) / cols; quad(m, e, s - 0.018, s + 0.018, y0, y1, off + 0.012); }
    for (let r = 1; r < rows; r++) { const h = y0 + ((y1 - y0) * r) / rows; quad(m, e, a, b, h - 0.018, h + 0.018, off + 0.012); }
    blk(m, e, a - 0.02, b + 0.02, y0 - 0.05, y0, off + 0.03, 3, off - 0.02);
  }
  if (k.lod) return;
  const a = o.s - o.w / 2, b = o.s + o.w / 2, t = y + o.h;
  m.paint(WOOD);
  blk(m, e, a - 0.1, a, y, t, 0.14, 12); blk(m, e, b, b + 0.1, y, t, 0.14, 12);
  blk(m, e, a - 0.1, b + 0.1, t, t + 0.1, 0.14, 14);
}

function plankDoor(k: MassSite, o: Door) {
  const e = o.wall.e, m = k.m, y = o.ground + o.rise, a = o.s - o.w / 2, b = o.s + o.w / 2, t = y + o.h, off = 0.13;
  const board = flat(0xdcd8ce);
  m.paint(board); quad(m, e, a, b, y, t, off);
  if (k.lod) return;
  m.paint(flat(0xa9a59b));
  for (let i = 1; i < 7; i++) { const s = a + (o.w * i) / 7; quad(m, e, s - 0.01, s + 0.01, y, t, off + 0.006); }
  m.paint(board);
  for (const h of [0.4, 1.65]) blk(m, e, a + 0.06, b - 0.06, y + h, y + h + 0.14, off + 0.03, 15, off);
  m.paint(DARK);
  for (const h of [0.4, 1.65]) quad(m, e, a, a + 0.45, y + h + 0.045, y + h + 0.095, off + 0.036);
  blk(m, e, b - 0.16, b - 0.11, y + 0.95, y + 1.12, off + 0.06, 15, off);
  m.paint(WOOD);
  blk(m, e, a - 0.11, a, y, t, 0.16, 12); blk(m, e, b, b + 0.11, y, t, 0.16, 12);
  blk(m, e, a - 0.11, b + 0.11, t, t + 0.12, 0.16, 14);
}

function blocked(k: MassSite, e: Edge, c: number, w: number, y0: number, y1: number) {
  const m = k.m, brick = k.detail.style.wall, a = c - w / 2, b = c + w / 2;
  m.paint({ s: brick.s, c: shade(brick.c, 1.1) }, 0, k.gr).wall(e, a, b, y0, y1, a + 0.37, y0 + 0.11 - k.mass.y0, 0.02);
  if (k.lod) return;
  m.paint({ s: brick.s, c: shade(brick.c, 0.78) }, 0, k.gr);
  for (const s of [a, b]) quad(m, e, s - 0.025, s + 0.025, y0, y1, 0.035);
  quad(m, e, a, b, y1 - 0.03, y1 + 0.03, 0.035);
}

function tail(m: MeshBuf, e: Edge, s: number, y: number, fall: number, len: number) {
  const A = (d: number, dy: number, t: number) => at(e, s + t, y - TH + 0.01 - d * fall + dy, d), w = 0.055, hi = -0.22, lo = -0.26;
  for (const t of [-w, w]) m.faceTo([A(0, 0, t), A(len, 0, t), A(len, hi, t), A(0, lo, t)], e.tx * t, 0, e.tz * t);
  m.faceTo([A(0, lo, -w), A(0, lo, w), A(len, hi, w), A(len, hi, -w)], 0, -1, 0);
  m.faceTo([A(len, 0, -w), A(len, 0, w), A(len, hi, w), A(len, hi, -w)], e.nx, 0, e.nz);
}

function openEave(k: MassSite, q: P3[]) {
  const m = k.m, [A, B, C, E] = q;
  const dx = C[0] - E[0], dz = C[2] - E[2], l = Math.hypot(dx, dz) || 1;
  let ox = -dz / l, oz = dx / l;
  if ((C[0] + E[0] - A[0] - B[0]) * ox + (C[2] + E[2] - A[2] - B[2]) * oz < 0) { ox = -ox; oz = -oz; }
  const P = (a: P3, dy: number, d: number): P3 => [a[0] + ox * d, a[1] + dy, a[2] + oz * d], lo = -0.13;
  m.paint(flat(0xcfcbc1)).faceTo([P(A, -TH, 0), P(B, -TH, 0), P(C, -TH, 0), P(E, -TH, 0)], 0, -1, 0);
  m.paint(WOOD).faceTo([P(E, 0, 0.09), P(C, 0, 0.09), P(C, lo, 0.06), P(E, lo, 0.06)], ox, 0, oz);
  if (k.lod) return;
  m.faceTo([P(E, lo, 0.06), P(C, lo, 0.06), P(C, lo, -0.04), P(E, lo, -0.04)], 0, -1, 0);
  m.faceTo([P(E, -TH, -0.04), P(C, -TH, -0.04), P(C, lo, -0.04), P(E, lo, -0.04)], -ox, 0, -oz);
  for (const [p, sg] of [[E, -1], [C, 1]] as [P3, number][]) m.faceTo([P(p, 0, 0), P(p, 0, 0.09), P(p, lo, 0.06), P(p, lo, 0)], dx * sg, 0, dz * sg);
  m.paint(flat(0x6f6c66)).faceTo([P(E, -0.02, 0), P(C, -0.02, 0), P(C, -0.02, 0.09), P(E, -0.02, 0.09)], 0, 1, 0);
}

function spout(k: MassSite, e: Edge, s: number, lip: number, foot: number) {
  const m = k.m.paint(WOOD);
  if (k.lod) { quad(m, e, s - 0.05, s + 0.05, foot, lip - 0.3, 0.1); return; }
  blk(m, e, s - 0.045, s + 0.045, foot + 0.2, lip - 0.5, 0.12, 12, 0);
  m.beam(at(e, s, lip - 0.52, 0.08), at(e, s, lip - 0.1, OVER + 0.01), 0.08);
  m.beam(at(e, s, foot + 0.23, 0.08), at(e, s, foot + 0.1, 0.3), 0.08);
}

function chimney(k: MassSite, x: number, z: number, sx: number, sz: number, top: number) {
  const m = k.m, y0 = k.detail.roof.heightAt(x, z) - 0.6;
  m.paint(k.detail.style.wall).box(x, y0, z, sx, top - y0, sz, 1, 0, 3);
  m.paint(STONE).box(x, top, z, sx + 0.1, 0.1, sz + 0.1, 1, 0, k.lod ? 1 : 0);
  if (k.lod) return;
  m.paint(DARK).box(x, top + 0.1, z, sx * 0.5, 0.02, sz * 0.5);
  m.paint(GALV).box(x, y0, z, sx + 0.06, 0.72, sz + 0.06, 1, 0, 3);
}

function stack(k: MassSite, x: number, z: number, r = 0.06, h = 0.5) {
  const y = k.detail.roof.heightAt(x, z);
  k.m.paint(GALV).cyl(x, y - 0.1, z, r, r, h + 0.1, 6);
}

function hood(k: MassSite, e: Edge, c: number, y0: number) {
  const m = k.m, hw = 0.55, lo = y0 + 1.05, hi = y0 + 2.75, out = 0.6, drop = 0.75, n = k.lod ? 2 : 5;
  m.paint(flat(0xd9d6cd)); quad(m, e, c - hw, c + hw, lo, hi, 0.03);
  m.paint(flat(0x8d9092, SURF.louver)); quad(m, e, c - hw + 0.08, c + hw - 0.08, lo + 0.08, hi - drop, k.lod ? 0.08 : 0.05);
  const R = (i: number): [number, number] => { const t = (i / n) * Math.PI / 2; return [out * Math.sin(t), hi - drop * (1 - Math.cos(t))]; };
  m.paint(HOOD);
  for (let i = 0; i < n; i++) {
    const [o0, a] = R(i), [o1, b] = R(i + 1);
    m.faceTo([at(e, c - hw, a, o0), at(e, c + hw, a, o0), at(e, c + hw, b, o1), at(e, c - hw, b, o1)], e.nx, 1, e.nz);
  }
  const side = (s: number): P3[] => [at(e, s, hi - drop, 0), ...Array.from({ length: n + 1 }, (_, i) => { const [o, y] = R(i); return at(e, s, y, o); })];
  m.faceTo(side(c - hw), -e.tx, 0, -e.tz); m.faceTo(side(c + hw), e.tx, 0, e.tz);
  m.paint(DARK).faceTo([at(e, c - hw, hi - drop, 0), at(e, c + hw, hi - drop, 0), at(e, c + hw, hi - drop, out), at(e, c - hw, hi - drop, out)], 0, -1, 0);
  if (!k.lod) { m.paint(STONE); blk(m, e, c - hw - 0.08, c + hw + 0.08, lo - 0.12, lo, 0.1); }
}

function spouts(part: number, e: Edge): [number, number][] {
  if (part === 0) return e.nx < 0 ? [[223.8, 1530.3], [223.8, 1542.2]] : [[233.8, 1525.1], [233.8, 1542.6]];
  return e.nz > 0 ? [[224.0, 1555], [244.2, 1555]] : [[244.3, 1546.1]];
}

function lab(k: MassSite) {
  const m = k.m, roof = k.detail.roof, y = roof.eave, y0 = k.mass.y0, part = k.mass.part;
  const fall = (roof.top - y) / (part === 0 ? 5 : 4.45), lip = y - fall * OVER;
  for (const q of strips.get(k.detail) ?? []) openEave(k, q);
  m.paint(WOOD);
  for (const { q, inner } of roof.eaves) {
    if (inner) continue;
    let ox = q[3][0] - q[0][0], oz = q[3][2] - q[0][2];
    const l = Math.hypot(ox, oz) || 1; ox /= l; oz /= l;
    const P = (a: P3, dy: number, d: number): P3 => [a[0] + ox * d, a[1] + dy, a[2] + oz * d];
    m.faceTo([P(q[3], 0.01, 0.04), P(q[2], 0.01, 0.04), P(q[2], -0.2, 0.04), P(q[3], -0.2, 0.04)], ox, 0, oz);
    if (!k.lod) m.faceTo([P(q[0], -0.21, 0), P(q[1], -0.21, 0), P(q[2], -0.21, 0.04), P(q[3], -0.21, 0.04)], 0, -1, 0);
  }
  for (const w of k.detail.walls) {
    const e = w.e;
    if (part === 0 && e.nz < -0.9) blocked(k, e, S(e, 231.9, 1524.6), 1.1, y0 + 0.35, y0 + 2.7);
    if (part === 1 && e.nx < -0.9) blocked(k, e, S(e, 223.3, 1549.0), 1.6, y0 + 0.5, y0 + 2.9);
    if (part === 1 && e.nz > 0.9) hood(k, e, S(e, 225.4, 1555), y0);
    if (part === 1 && e.nz < -0.9) blocked(k, e, S(e, 242.4, 1546.1), 3.0, y0, y0 + 2.75);
    if (!(part === 0 ? Math.abs(e.nx) > 0.9 : Math.abs(e.nz) > 0.9)) continue;
    for (const [x, z] of spouts(part, e)) { const p = at(e, S(e, x, z), 0, 0.1); spout(k, e, S(e, x, z), lip, k.groundY(p[0], p[2])); }
    if (k.lod) continue;
    m.paint(WOOD);
    for (const r of w.runs) {
      if (r.hide > y - 0.3 || r.s1 - r.s0 < 2) continue;
      blk(m, e, r.s0, r.s1, y - TH - 0.3, y - TH + 0.02, 0.025, 2);
      for (let s = r.s0 + 0.3; s < r.s1 - 0.2; s += 0.8) tail(m, e, s, y, fall, OVER);
    }
  }
  if (part === 0) {
    chimney(k, 229.9, 1533.0, 0.75, 0.9, roof.top + 0.65);
    if (!k.lod) {
      for (const [x, z] of [[229.4, 1528.5], [229.4, 1537.5], [229.4, 1542.5], [231.6, 1531.5], [231.6, 1536.8], [232.4, 1539.5]]) stack(k, x, z);
      const hy = roof.heightAt(231.4, 1534.8);
      m.paint(GALV).cyl(231.4, hy - 0.2, 1534.8, 0.18, 0.18, 0.6, 8);
      m.cyl(231.4, hy + 0.4, 1534.8, 0.28, 0.12, 0.18, 8);
      stack(k, 226.2, 1533.4, 0.07, 0.4); stack(k, 226.4, 1542, 0.07, 0.4);
    }
  } else {
    chimney(k, 242.4, 1553.1, 0.8, 0.75, roof.top + 1.0);
    if (!k.lod) { stack(k, 237.5, 1549.6); stack(k, 240.5, 1549.8); }
  }
  for (const o of k.doors) halfGlass(k, o);
  const wins = D.windows(k, D.outerWalls(k));
  D.sill(k, wins, { kind: 'stone', h: 0.12, d: 0.1, ext: 0.08, color: STONE });
}

function barn(k: MassSite) {
  const m = k.m, roof = k.detail.roof, y = roof.eave, y0 = k.mass.y0;
  for (const o of k.doors) plankDoor(k, o);
  for (const q of strips.get(k.detail) ?? []) openEave(k, q);
  if (k.lod) return;
  const fall = (roof.top - y) / 2.75;
  m.paint(WOOD);
  for (const o of D.windows(k, D.outerWalls(k))) { const c = (o.s0 + o.s1) / 2; blk(m, o.wall.e, c - 0.05, c + 0.05, o.y0, o.y1, 0.01, 12, -0.15); }
  for (const w of k.detail.walls) {
    const e = w.e;
    for (const r of w.runs) {
      if (r.hide > y - 0.3 || r.s1 - r.s0 < 1) continue;
      if (r.s0 < 0.1) blk(m, e, -0.03, 0.14, y0 + 0.3, y - 0.15, 0.03, 12);
      if (r.s1 > e.len - 0.1) blk(m, e, e.len - 0.14, e.len + 0.03, y0 + 0.3, y - 0.15, 0.03, 12);
      if (Math.abs(e.nz) < 0.9) continue;
      blk(m, e, r.s0, r.s1, y - TH - 0.3, y - TH + 0.02, 0.025, 2);
      for (let s = r.s0 + 0.35; s < r.s1 - 0.2; s += 0.8) tail(m, e, s, y, fall, 0.32);
    }
  }
}

export default {
  id: 'osm:way/402079643',
  keepCorrections: true,
  arrange(city, model, reg) {
    D.prepare(city, model, reg, { doors: 'none' });
    const d0 = model.detail?.[model.masses.findIndex((q) => q.part === 0)], d1 = model.detail?.[model.masses.findIndex((q) => q.part === 1)];
    if (!d0 || !d1) return;
    const r = d0.roof;
    const e0 = r.eaves.filter((v) => !(v.rake && v.q[0][2] > 1540)).map((v) => (v.rake ? v : { ...v, q: v.q.map((p): P3 => [p[0], p[1], Math.min(p[2], 1546.1)]) }));
    for (const w of d1.walls) if (w.e.nz < -0.9) {
      const open = w.runs.find((q) => q.hide === -Infinity), cut = 244.8 - 223.8;
      if (open) w.runs = [{ ...open, s0: 0, s1: 11 }, { ...open, s0: 11, s1: cut, hide: d1.roof.eave, own: true }, { ...open, s0: cut, s1: w.e.len }];
    }
    const o = d1.roof, y = o.eave, fall = (OVER * (o.top - y)) / 4.45;
    const e1 = o.eaves.some((v) => !v.rake && v.q[0][2] < 1550) ? o.eaves
      : [...o.eaves, { rake: false, q: [[245.25, y, 1546.1], [233.8, y, 1546.1], [234.3, y - fall, 1546.1 - OVER], [245.25, y - fall, 1546.1 - OVER]] as P3[] }];
    const open = (d: Detail, list: typeof r.eaves, walls = d.roof.walls, merge = true) => {
      const level = list.filter((v) => !v.rake).map((v) => v.q), extra: P3[][] = [];
      const near = (a: P3, b: P3) => Math.hypot(a[0] - b[0], a[2] - b[2]) < 0.6;
      const faces = d.roof.faces.map((f) => [...f]);
      for (const q of level) {
        const [A, B, C, E] = q, f = merge ? faces.find((g) => (near(g[0], A) && near(g[1], B)) || (near(g[0], B) && near(g[1], A))) : undefined;
        if (!f) extra.push(q);
        else if (near(f[0], A)) { f[0] = E; f[1] = C; } else { f[0] = C; f[1] = E; }
      }
      strips.set(d, level);
      d.roof = { ...d.roof, walls, faces: [...faces, ...extra], eaves: list.filter((v) => v.rake) };
    };
    open(d0, e0, r.walls.filter((w) => w.e.nz < 0.9), false);
    open(d1, e1);
    const d3 = model.detail?.[model.masses.findIndex((q) => q.part === 3)];
    if (d3) open(d3, d3.roof.eaves);
  },
  draw(k) {
    if (k.lod > 1) return;
    if (k.mass.part <= 1) lab(k);
    else if (k.mass.part === 3) barn(k);
  },
} satisfies Site;
