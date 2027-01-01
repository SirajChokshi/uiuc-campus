import { SURF, at, edgeAB, pt2, type Door, type Edge, type MassSite, type MeshBuf, type P3, type Site, type Surf } from './_api.ts';
import * as D from './_city-0-kit.ts';

const paint = (c: number): Surf => ({ s: SURF.plain, c });
const CREAM = paint(0xebe4cc);
const BATTEN = paint(0xe4dcc2);
const WHITE = paint(0xf3f2ec);
const SOFFIT = paint(0xe9e7e0);
const ROOF: Surf = { s: SURF.seam, c: 0xd2d4d2 };
const BRICK: Surf = { s: SURF.brick3, c: 0xe0c79c };
const CAP: Surf = { s: SURF.brick3, c: 0xb8957a };
const CONC: Surf = { s: SURF.concrete, c: 0xb3afa6 };
const GOLD = paint(0xd4a21c);
const BOARD = paint(0xeeeeea);
const SLATE: Surf = { s: SURF.concrete, c: 0x5a5652 };
const LEAF: Surf = { s: SURF.metal, c: 0xe8e8e4 };
const SLIT: Surf = { s: SURF.glass, c: 0x1e252a };
const IRON = paint(0x2a2a2a);

const HW = 3.0, PD = 2.3, PH = 2.8, PR = 1.1, OV = 0.35, TH = 0.2;
const WAIN = 1.05;
const SX = -715.8, SZ = -1106.9;

const quad = (m: MeshBuf, e: Edge, s0: number, s1: number, y0: number, y1: number, o: number) => m.wall(e, s0, s1, y0, y1, s0, y0, o);
const cheek = (m: MeshBuf, e: Edge, s: number, y0: number, y1: number, a: number, b: number, k: number) =>
  m.faceTo([at(e, s, y0, a), at(e, s, y0, b), at(e, s, y1, b), at(e, s, y1, a)], e.tx * k, 0, e.tz * k);
const slab = (m: MeshBuf, e: Edge, s0: number, s1: number, y: number, a: number, b: number, up: number) =>
  m.faceTo([at(e, s0, y, a), at(e, s1, y, a), at(e, s1, y, b), at(e, s0, y, b)], 0, up, 0);
function batten(m: MeshBuf, e: Edge, s: number, y0: number, y1: number, o = 0) {
  if (y1 - y0 < 0.15) return;
  const w = 0.035, d = o + 0.03;
  for (const g of [-1, 1]) m.faceTo([at(e, s + g * w, y0, o), at(e, s, y0, d), at(e, s, y1, d), at(e, s + g * w, y1, o)], e.nx + e.tx * g, 0, e.nz + e.tz * g);
}

function posts(k: MassSite, d: Door) {
  const { m } = k, e = d.wall.e, b = k.model.base, o = PD - 0.3;
  for (const g of [-1, 1]) {
    const s = d.s + g * (HW - 0.3);
    if (k.lod === 2 && !k.col) { quad(m.paint(BRICK), e, s - 0.28, s + 0.28, b - 0.4, b + WAIN, o); quad(m.paint(WHITE), e, s - 0.13, s + 0.13, b + WAIN, b + PH, o); continue; }
    m.paint(BRICK).ebox(e, s - 0.28, s + 0.28, b - 0.5, b + WAIN, o - 0.28, o + 0.28, 1);
    if (!k.col) m.paint(CAP).ebox(e, s - 0.32, s + 0.32, b + WAIN, b + WAIN + 0.1, o - 0.32, o + 0.32, k.lod ? 1 : 0);
    m.paint(WHITE).ebox(e, s - 0.12, s + 0.12, b + WAIN, b + PH, o - 0.12, o + 0.12, 3);
    if (!k.col && !k.lod) {
      m.ebox(e, s - 0.16, s + 0.16, b + WAIN + 0.1, b + WAIN + 0.24, o - 0.16, o + 0.16, 1);
      m.ebox(e, s - 0.16, s + 0.16, b + PH - 0.12, b + PH, o - 0.16, o + 0.16, 2);
    }
  }
}

function porch(k: MassSite, d: Door) {
  const { m, lod } = k, e = d.wall.e, b = k.model.base, c = d.s, y = b + PH, top = y + PR + 0.12;
  const w = HW + OV, lo = top - (PR * w) / HW, zo = PD + OV;
  const under = (x: number) => top - (PR * Math.abs(x)) / HW - TH;
  posts(k, d);
  for (const g of [-1, 1]) {
    const q: P3[] = [at(e, c + g * w, lo, zo), at(e, c, top, zo), at(e, c, top, -0.05), at(e, c + g * w, lo, -0.05)];
    m.paint(ROOF).faceTo(q, 0, 1, 0);
    m.paint(WHITE).faceTo([q[0], q[1], at(e, c, top - TH, zo), at(e, c + g * w, lo - TH, zo)], e.nx, 0, e.nz);
    if (lod === 2) continue;
    cheek(m, e, c + g * w, lo - TH, lo, 0, zo, g);
    m.paint(SOFFIT).faceTo(q.map(([x, h, z]): P3 => [x, h - TH, z]), 0, -1, 0);
    m.paint(CREAM);
    if (under(HW) > y + 0.02) cheek(m, e, c + g * HW, y, under(HW), 0, PD, g);
  }
  m.paint(CREAM).faceTo([at(e, c - HW, y, PD), at(e, c + HW, y, PD), at(e, c + HW, under(HW), PD), at(e, c, under(0), PD), at(e, c - HW, under(HW), PD)], e.nx, 0, e.nz);
  if (lod === 2) return;
  slab(m.paint(SOFFIT), e, c - HW, c + HW, y, 0, PD, -1);
  if (lod) return;
  quad(m.paint(WHITE), e, c - HW, c + HW, y, y + 0.08, PD + 0.04);
  m.paint(BATTEN);
  for (let i = -7; i <= 7; i++) batten(m, e, c + i * 0.4, y + 0.08, under(i * 0.4 + Math.sign(i) * 0.03), PD);
  m.paint(WHITE);
  for (const g of [-1, 1]) {
    const s = c + g * w;
    m.ebox(e, s - 0.07, s + 0.07, lo - 0.2, lo - 0.06, 0, zo - 0.02, 2);
    const p = c + g * (HW - 0.3) + g * 0.36, o = PD - 0.3;
    m.beam(at(e, s, lo - 0.15, o), at(e, s, lo - 0.4, o), 0.08);
    m.beam(at(e, s, lo - 0.4, o), at(e, p, lo - 0.55, o), 0.08);
    m.beam(at(e, p, lo - 0.55, o), at(e, p, b + 0.1, o), 0.08);
  }
}

function doors(k: MassSite, d: Door) {
  const { m } = k, e = d.wall.e, y = d.ground + d.rise, a = d.s - d.w / 2, z = d.s + d.w / 2, t = y + d.h, O = 0.12;
  quad(m.paint(LEAF), e, a, z, y, t, O);
  m.paint(SLIT);
  for (const g of [-1, 1]) quad(m, e, d.s + g * 0.45 - 0.05, d.s + g * 0.45 + 0.05, y + 0.4, t - 0.4, O + 0.01);
  if (k.lod) return;
  m.paint(WHITE);
  m.relief(e, a - 0.14, a, y, t, 0.2); m.relief(e, z, z + 0.14, y, t, 0.2); m.relief(e, a - 0.14, z + 0.14, t, t + 0.14, 0.2);
  quad(m.paint(paint(0x8a8a86)), e, d.s - 0.012, d.s + 0.012, y, t, O + 0.01);
  m.paint(IRON).relief(e, d.s - 0.2, d.s - 0.08, y + 0.98, y + 1.1, 0.17);
  const l = a - 0.85;
  m.relief(e, l - 0.1, l + 0.1, y + 1.75, y + 2.1, 0.16);
  quad(m.paint({ s: SURF.lamp, c: 0xffd9a0 }), e, l - 0.07, l + 0.07, y + 1.8, y + 2.02, 0.17);
}

function walks(k: MassSite, d: Door) {
  const { m } = k, e = d.wall.e, c = d.s, fl = d.ground + d.rise + 0.07;
  m.paint(CONC).ebox(e, c - HW, c + HW, fl - 0.6, fl, 0, PD + 0.1, 1);
  const G = (s: number, o: number, up = 0.035): P3 => { const [x, z] = pt2(e, s, o); return [x, k.groundY(x, z) + up, z]; };
  const run = (s0: number, s1: number, o0: number, o1: number, n: number, along: boolean) => {
    for (let i = 0; i < n; i++) {
      const a = along ? s0 + ((s1 - s0) * i) / n : s0, b = along ? s0 + ((s1 - s0) * (i + 1)) / n : s1;
      const p = along ? o0 : o0 + ((o1 - o0) * i) / n, q = along ? o1 : o0 + ((o1 - o0) * (i + 1)) / n;
      m.faceTo([G(a, p), G(b, p), G(b, q), G(a, q)], 0, 1, 0);
    }
    m.faceTo([G(s0, o1), G(s1, o1), G(s1, o1, -0.3), G(s0, o1, -0.3)], e.nx, 0, e.nz);
    if (along) m.faceTo([G(s0, o0), G(s1, o0), G(s1, o0, -0.3), G(s0, o0, -0.3)], -e.nx, 0, -e.nz);
    else for (const [s, g] of [[s0, -1], [s1, 1]]) m.faceTo([G(s, o0), G(s, o1), G(s, o1, -0.3), G(s, o0, -0.3)], e.tx * g, 0, e.tz * g);
  };
  run(c - 1.1, c + 1.1, PD + 0.1, 5.55, k.lod ? 1 : 3, false);
  run(c + HW, e.len + 3.0, 0.15, 1.65, k.lod ? 1 : 4, true);
}

function spire(k: MassSite) {
  const m = k.m.paint(WHITE), x = -722.2, z = -1113.4, r = k.detail.roof.top, far = k.lod === 2;
  m.box(x, r - 0.6, z, 1.6, 1.45, 1.6);
  let y0 = r + 0.85;
  if (!far) {
    m.box(x, y0, z, 1.25, 0.22, 1.25);
    m.box(x, y0 + 0.22, z, 0.95, 0.2, 0.95);
    y0 += 0.42;
  }
  const y1 = r + 5.4, h = 0.36;
  const c: P3[] = [[x - h, y0, z + h], [x + h, y0, z + h], [x + h, y0, z - h], [x - h, y0, z - h]];
  for (let i = 0; i < 4; i++) {
    const a = c[i], d = c[(i + 1) % 4];
    m.faceTo([a, d, [x, y1, z]], (a[0] + d[0]) / 2 - x, 0.1, (a[2] + d[2]) / 2 - z);
  }
  if (k.lod) return;
  m.paint(paint(0xd9d9d4));
  quad(m, edgeAB([x - 0.8, z + 0.8], [x + 0.8, z + 0.8]), 0.55, 1.05, r + 0.25, r + 0.65, 0.01);
}

function sign(k: MassSite) {
  const { m, lod } = k, g = k.groundY(SX, SZ), W = 2.5, y0 = g + 0.6, y1 = y0 + 1.35, T = 0.12;
  m.paint(SLATE).box(SX, g - 0.3, SZ, W - 0.1, 0.8, 0.42);
  if (k.col) { m.box(SX, g + 0.5, SZ, W, y1 - g - 0.5, 0.3); return; }
  m.paint(WHITE).box(SX, y0, SZ, W, y1 - y0, T * 2, 1, 0, 0);
  if (lod === 2) return;
  m.paint(GOLD).box(SX, g + 0.5, SZ, W - 0.5, 0.1, 0.2, 1, 0, 3);
  for (const e of [edgeAB([SX - W / 2, SZ + T], [SX + W / 2, SZ + T]), edgeAB([SX + W / 2, SZ - T], [SX - W / 2, SZ - T])]) {
    const mid = y1 - 0.55;
    quad(m.paint(GOLD), e, 0.05, W - 0.05, mid, y1 - 0.05, 0.01);
    if (lod) continue;
    quad(m.paint(paint(0xdfe3e4)), e, 0.07, 0.72, y0 + 0.07, mid - 0.05, 0.01);
    const cx = 0.395, cy = y0 + 0.36, O = 0.02;
    m.paint(paint(0x3c4a55));
    for (const s of [-1, 1]) m.faceTo([at(e, cx, cy, O), at(e, cx + s * 0.24, cy - 0.04, O), at(e, cx + s * 0.2, cy + 0.06, O), at(e, cx, cy + 0.1, O)], e.nx, 0, e.nz);
    m.paint(GOLD);
    for (const [dx, hh] of [[-0.08, 0.2], [0, 0.28], [0.08, 0.22]]) m.faceTo([at(e, cx + dx - 0.04, cy + 0.1, O), at(e, cx + dx + 0.04, cy + 0.1, O), at(e, cx + dx + 0.05, cy + 0.1 + hh, O)], e.nx, 0, e.nz);
    k.signs.push({ text: 'PARK AVENUE', lines: ['PARK AVENUE', 'SEVENTH-DAY ADVENTIST CHURCH'], p: at(e, W / 2, (mid + y1 - 0.05) / 2, 0.03), nx: e.nx, nz: e.nz, w: W - 0.12, h: 0.48, fg: 0xffffff, bg: GOLD.c, serif: true, lit: true });
    k.signs.push({ text: 'WORSHIP', lines: ['WORSHIP', 'EVERY SABBATH', 'SAT 11 AM'], p: at(e, 1.6, (y0 + mid) / 2, 0.03), nx: e.nx, nz: e.nz, w: 1.66, h: mid - y0 - 0.1, fg: 0x1c1c1c, bg: BOARD.c, serif: false, lit: true });
  }
}

function walls(k: MassSite, d: Door) {
  const { m, lod } = k, b = k.model.base, eave = k.mass.y1, roof = k.detail.roof, cap = b + WAIN;
  for (const w of k.detail.walls) {
    const e = w.e, end = Math.abs(e.nz) > 0.9, door = w === d.wall;
    const spans = door ? [[-0.1, d.s - d.w / 2 - 0.12], [d.s + d.w / 2 + 0.12, e.len + 0.1]] : [[-0.1, e.len + 0.1]];
    m.paint(CAP);
    for (const [a, z] of spans) {
      quad(m, e, a, z, cap - 0.08, cap + 0.04, 0.11);
      if (!lod) { slab(m, e, a, z, cap + 0.04, 0, 0.11, 1); slab(m, e, a, z, cap - 0.08, 0.06, 0.11, -1); }
    }
    if (lod) continue;
    const wins = D.windows(k, w);
    const n = Math.round(e.len / 0.4), y0 = cap + 0.04;
    m.paint(BATTEN);
    for (let i = 1; i < n; i++) {
      const s = (i * e.len) / n;
      let y1 = eave - 0.02;
      if (end) { const [x, z] = pt2(e, s, -0.05); y1 = Math.max(y1, roof.heightAt(x, z) - 0.05); }
      const put = end || e.nx > 0 ? (p: number, q: number) => batten(m, e, s, p, q) : (p: number, q: number) => { if (q - p > 0.15) quad(m, e, s - 0.025, s + 0.025, p, q, 0.02); };
      if (door && Math.abs(s - d.s) < d.w / 2 + 0.17) { put(d.ground + d.rise + d.h + 0.14, y1); continue; }
      const o = wins.find((v) => s > v.s0 - 0.12 && s < v.s1 + 0.12);
      if (o) { put(y0, o.y0 - 0.1); put(o.y1 + 0.1, y1); } else put(y0, y1);
    }
  }
}

export default {
  id: 'osm:way/284332679',
  arrange(city, model, reg) { D.prepare(city, model, reg, { doors: 'main', noSign: true, noLamp: true, bands: true }); },
  draw(k) {
    const d = k.doors[0];
    if (k.index !== 0 || !d) return;
    porch(k, d); spire(k); sign(k);
    if (k.lod === 2) return;
    doors(k, d); walks(k, d); walls(k, d);
  },
  collide(k) {
    const d = k.doors[0];
    if (k.index !== 0 || !d) return;
    posts(k, d); sign(k);
  },
} satisfies Site;
