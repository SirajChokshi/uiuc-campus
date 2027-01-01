
import { MODE, SURF, at, cloneStyle, edgeAB, pt2, shade, type Edge, type MassSite, type MeshBuf, type P3, type Site, type Surf, type Win } from './_api.ts';
import * as D from './_city-0-kit.ts';

const NUMS: string[] = ["2038", "2039"];
const MIDS: number[] = [6.163, 18.488];
const FRONT = edgeAB([1162.7, 1646.649], [1162.5, 1671.299]), SW = 4.684, REC = 2.8;
const SOFFIT: Surf = { s: SURF.plain, c: 0x77756f };
const WHITE: Surf = { s: SURF.plain, c: 0xeeeeea };
const SHADE: Surf = { s: SURF.plain, c: 0xc4c5c1 };
const SLAB: Surf = { s: SURF.concrete, c: 0xb4b0a7 };
const TREAD: Surf = { s: SURF.plain, c: 0x8a8c8e };
const LEAF: Surf = { s: SURF.door, c: 0x9a6a44 };
const DARK: Surf = { s: SURF.plain, c: 0x2a2624 };
const AC: Surf = { s: SURF.plain, c: 0xc9c8c2 };
const GRILLE: Surf = { s: SURF.plain, c: 0x8d8f90 };
const MAIL: Surf = { s: SURF.metal, c: 0xa4a6a6 };
const VENT: Surf = { s: SURF.plain, c: 0x9a9c9d };
const LAMP: Surf = { s: SURF.lamp, c: 0xffc98a };
const NOTE: Surf = { s: SURF.plain, c: 0x8fa6b8 };
const GLASS: Surf = { s: SURF.glass, c: 0x3b4248 };
const CONDUIT: Surf = { s: SURF.plain, c: 0x241816 };
const METER: Surf = { s: SURF.plain, c: 0xb9b8b3 };
const OUT = 0.6, PIER = 0.22, STOOP = 1.0;

const front = (m: MeshBuf, e: Edge, a: number, b: number, y0: number, y1: number, o: number) => m.wall(e, a, b, y0, y1, a, y0, o);
const back = (m: MeshBuf, e: Edge, a: number, b: number, y0: number, y1: number, o: number) =>
  m.faceTo([at(e, a, y0, o), at(e, b, y0, o), at(e, b, y1, o), at(e, a, y1, o)], -e.nx, 0, -e.nz);
const flat = (m: MeshBuf, e: Edge, a: number, b: number, y: number, o0: number, o1: number, up = 1) =>
  m.faceTo([at(e, a, y, o0), at(e, b, y, o0), at(e, b, y, o1), at(e, a, y, o1)], 0, up, 0);
const side = (m: MeshBuf, e: Edge, s: number, y0: number, y1: number, o0: number, o1: number, dir: number) =>
  m.faceTo([at(e, s, y0, o0), at(e, s, y0, o1), at(e, s, y1, o1), at(e, s, y1, o0)], e.tx * dir, 0, e.tz * dir);
function post(m: MeshBuf, e: Edge, a: number, b: number, y0: number, y1: number, d: number, deep: boolean, o0 = 0) {
  front(m, e, a, b, y0, y1, d);
  if (deep) { side(m, e, a, y0, y1, o0, d, -1); side(m, e, b, y0, y1, o0, d, 1); }
}
function rail(m: MeshBuf, e: Edge, a: number, b: number, y0: number, y1: number, d: number, deep: boolean) {
  front(m, e, a, b, y0, y1, d);
  if (deep) flat(m, e, a, b, y1, 0, d);
}
function rake(m: MeshBuf, e: Edge, a: number, ya: number, b: number, yb: number, h: number, o: number, both = false) {
  const q: P3[] = [at(e, a, ya, o), at(e, b, yb, o), at(e, b, yb + h, o), at(e, a, ya + h, o)];
  m.faceTo(q, e.nx, 0, e.nz);
  if (both) m.faceTo(q, -e.nx, 0, -e.nz);
}
function cooler(m: MeshBuf, e: Edge, c: number, y: number, hw: number, h: number) {
  m.paint(AC).relief(e, c - hw, c + hw, y, y + h, 0.26, true);
  side(m, e, c - hw, y, y + h, 0, 0.26, -1); side(m, e, c + hw, y, y + h, 0, 0.26, 1);
  m.paint(GRILLE);
  for (let i = 0; i < 3; i++) { const t = y + 0.06 + (i * (h - 0.1)) / 3; front(m, e, c - hw + 0.06, c + hw - 0.06, t, t + (h - 0.1) / 5, 0.27); }
}
function unitDoor(m: MeshBuf, e: Edge, c: number, y: number, hi: number, near: boolean) {
  m.paint(WHITE);
  front(m, e, c - 0.53, c + 0.53, y, hi + 0.07, 0.03);
  if (near) { side(m, e, c - 0.53, y, hi + 0.07, 0, 0.03, -1); side(m, e, c + 0.53, y, hi + 0.07, 0, 0.03, 1); }
  m.paint(LEAF);
  const o = 0.05, a = c - 0.46, b = c + 0.46;
  m.q(m.v(...at(e, a, y, o), e.nx, 0, e.nz, 0, 0), m.v(...at(e, b, y, o), e.nx, 0, e.nz, 1, 0), m.v(...at(e, b, hi, o), e.nx, 0, e.nz, 1, 1), m.v(...at(e, a, hi, o), e.nx, 0, e.nz, 0, 1));
  if (near) m.paint(MAIL).relief(e, c + 0.33, c + 0.39, y + 0.97, y + 1.03, 0.11, true);
}

const PLATE: Surf = { s: SURF.plain, c: 0x33292a };
const DIGITS: Record<string, number[]> = {"0":[46,78,42,91,29,81,31,76,42,91,30,99,25,84,29,81,30,99,16,99,21,84,25,84,16,99,4,91,17,81,21,84,4,91,0,78,15,76,17,81,0,78,0,22,15,24,15,76,0,22,4,9,17,19,15,24,4,9,16,1,21,16,17,19,16,1,30,1,25,16,21,16,30,1,42,9,29,19,25,16,42,9,46,22,31,24,29,19,46,22,46,78,31,76,31,24],"2":[14,76,17,82,6,93,1,83,17,82,21,84,18,100,6,93,21,84,26,84,31,99,18,100,26,84,29,82,42,91,31,99,29,82,31,77,46,78,42,91,31,77,29,72,44,67,46,78,29,72,0,12,15,9,44,67,0,12,0,0,15,15,15,9,0,0,46,0,46,15,15,15],"3":[15,76,19,83,8,95,2,83,19,83,23,84,22,101,8,95,23,84,26,83,36,96,22,101,26,83,29,79,44,83,36,96,29,79,30,72,45,68,44,83,30,72,27,67,37,55,45,68,27,67,22,65,24,50,37,55,22,65,18,65,18,50,24,50,19,45,22,45,24,60,17,59,22,45,26,43,36,55,24,60,26,43,30,37,44,43,36,55,30,37,31,28,46,27,44,43,31,28,29,20,42,13,46,27,29,20,25,16,32,2,42,13,25,16,22,16,18,0,32,2,22,16,19,18,6,9,18,0,19,18,15,27,1,21,6,9],"8":[46,78,40,94,28,82,31,76,40,94,23,101,23,84,28,82,23,101,6,94,18,82,23,84,6,94,0,78,15,76,18,82,0,78,0,66,15,69,15,76,0,66,6,51,18,62,15,69,6,51,23,44,23,60,18,62,23,44,40,51,28,62,23,60,40,51,46,66,31,69,28,62,46,66,46,78,31,76,31,69,46,38,40,53,28,42,31,35,40,53,23,60,23,44,28,42,23,60,6,53,18,42,23,44,6,53,0,38,15,35,18,42,0,38,0,22,15,24,15,35,0,22,6,6,18,18,15,24,6,6,23,-1,23,16,18,18,23,-1,40,6,28,18,23,16,40,6,46,22,31,24,28,18,46,22,46,38,31,35,31,24],"9":[2,15,7,6,18,17,14,23,7,6,19,0,22,15,18,17,19,0,32,2,26,16,22,15,32,2,43,10,29,19,26,16,43,10,46,22,31,24,29,19,46,22,46,70,31,70,31,24,0,56,6,41,18,52,15,59,6,41,23,34,23,50,18,52,23,34,40,41,28,52,23,50,40,41,46,56,31,59,28,52,46,56,46,78,31,76,31,59,46,78,40,94,28,82,31,76,40,94,23,101,23,84,28,82,23,101,6,94,18,82,23,84,6,94,0,78,15,76,18,82,0,78,0,56,15,59,15,76]};

function plate(m: MeshBuf, e: Edge, c: number, y: number, o: number, num: string, fine: boolean) {
  const hw = 0.3, hh = 0.18, H = 0.17, pitch = H * 0.6;
  m.paint(PLATE);
  front(m, e, c - hw, c + hw, y - hh, y + hh, o);
  if (fine) {
    back(m, e, c - hw, c + hw, y - hh, y + hh, o - 0.02);
    side(m, e, c - hw, y - hh, y + hh, o - 0.02, o, -1); side(m, e, c + hw, y - hh, y + hh, o - 0.02, o, 1);
    flat(m, e, c - hw, c + hw, y - hh, o - 0.02, o, -1);
  }
  m.paint(WHITE);
  const f = o + 0.012, x = hw - 0.018, v = hh - 0.018, t = 0.012;
  front(m, e, c - x, c + x, y + v - t, y + v, f); front(m, e, c - x, c + x, y - v, y - v + t, f);
  front(m, e, c - x, c - x + t, y - v + t, y + v - t, f); front(m, e, c + x - t, c + x, y - v + t, y + v - t, f);
  const x0 = c - (pitch * (num.length - 1) + H * 0.46) / 2, y0 = y - H / 2, u = H / 100;
  for (let i = 0; i < num.length; i++) {
    const q = DIGITS[num[i]] ?? [], a = x0 + i * pitch;
    const V = (j: number) => { const p = at(e, a + q[j] * u, y0 + q[j + 1] * u, f); return m.v(p[0], p[1], p[2], e.nx, 0, e.nz, 0, 0); };
    for (let j = 0; j < q.length; j += 8) m.q(V(j), V(j + 2), V(j + 4), V(j + 6));
  }
}

interface Bay { e: Edge; s0: number; s1: number; back: number; g: number; ground: number; mid: number; top: number; num: string }
const along = (p: readonly number[]) => (p[0] - FRONT.a[0]) * FRONT.tx + (p[1] - FRONT.a[1]) * FRONT.tz;

function bays(k: MassSite): Bay[] {
  const top = k.mass.y1;
  return NUMS.map((num, i) => {
    const c = MIDS[i], s0 = c - SW / 2, s1 = c + SW / 2;
    const d = k.doors.find((q) => Math.abs(along(pt2(q.wall.e, q.s)) - c) < SW / 2 + 0.5);
    const [x, z] = pt2(FRONT, c, 1.5), ground = d ? d.ground : k.groundY(x, z), g = d ? d.ground + d.rise : ground;
    return { e: FRONT, s0, s1, back: -REC, g, ground, mid: Math.max(k.model.base + k.model.height / 2 - 0.05, g + (d?.h ?? 2.0) + 0.29), top, num };
  });
}
const screen = (b: Bay): [number, number] => [b.s0 + 0.55, b.s1 - 1.2];

function stoop(k: MassSite, b: Bay) {
  const m = k.m, { e, s0, s1 } = b, top = b.g + 0.01;
  let low = b.ground;
  for (const s of [s0, s1]) { const [x, z] = pt2(e, s, STOOP + 0.4); low = Math.min(low, k.groundY(x, z)); }
  const rise = top - low, n = k.lod === 1 && !k.col ? 1 : Math.max(1, Math.min(5, Math.ceil(rise / 0.18))), foot = Math.max(low - 0.5, k.model.base - 5);
  m.paint(SLAB);
  if (k.col) {
    m.ebox(e, s0, s1, foot, top, b.back, STOOP, 1);
    for (let j = 1; j < n; j++) m.ebox(e, s0, s1, foot, top - (rise * j) / n, STOOP + (j - 1) * 0.34, STOOP + j * 0.34, 1);
    return;
  }
  for (let j = 0; j < n; j++) {
    const y = top - (rise * j) / n, o0 = j ? STOOP + (j - 1) * 0.34 : b.back, o1 = STOOP + j * 0.34;
    flat(m, e, s0, s1, y, o0, o1);
    front(m, e, s0, s1, j < n - 1 ? y - rise / n : foot, y, o1);
    side(m, e, s0, foot, y, Math.max(o0, 0), o1, -1); side(m, e, s1, foot, y, Math.max(o0, 0), o1, 1);
  }
}

function bay(k: MassSite, b: Bay, win: Win | undefined) {
  const m = k.m, { e, s0, s1, g, mid } = b, near = k.lod === 0, fine = k.close;
  if (k.lod === 2) { front(m.paint(WHITE), e, s0, s1, mid - 0.22, mid + 0.05, OUT); return; }
  stoop(k, b);
  flat(m.paint(SOFFIT), e, s0, s1, b.top - 0.02, b.back, 0, -1);

  const o0 = b.back + 0.06, o1 = b.back + 1.05, head = s1 - 1.0, foot = s0 + 0.7, lo = mid - 0.16;
  m.paint(SLAB);
  flat(m, e, s0, s1, mid, o1, OUT); if (near) flat(m, e, head, s1, mid, b.back, o1);
  m.paint({ s: SURF.plain, c: 0x8e8c86 });
  flat(m, e, s0, s1, lo, o1, OUT, -1); if (near) flat(m, e, head, s1, lo, b.back, o1, -1);
  m.paint(WHITE);
  front(m, e, s0, s1, lo, mid + 0.02, OUT);
  if (near) { side(m, e, s0, lo, mid + 0.02, PIER, OUT, -1); side(m, e, s1, lo, mid + 0.02, PIER, OUT, 1); }
  if (near) { back(m, e, s0, head, lo, mid, o1); side(m, e, head, lo, mid, b.back, o1, -1); }

  const r1 = mid + 1.05, ro = OUT + 0.02;
  if (near) {
    front(m, e, s0, s1, r1 - 0.06, r1, ro + 0.02); flat(m, e, s0, s1, r1, ro - 0.05, ro + 0.02);
    back(m, e, s0, s1, r1 - 0.06, r1, ro - 0.05); front(m, e, s0, s1, lo + 0.02, lo + 0.06, ro + 0.01);
    const n = Math.round((s1 - s0) / (fine ? 0.16 : 0.3));
    for (let j = 0; j <= n; j++) {
      const s = s0 + 0.02 + ((s1 - s0 - 0.04) * j) / n, h = fine ? 0.018 : 0.024;
      front(m, e, s - h, s + h, lo + 0.03, r1 - 0.05, ro);
    }
    for (const [s, d] of [[s0 + 0.01, -1], [s1 - 0.01, 1]]) {
      side(m, e, s, r1 - 0.06, r1, PIER, ro, d); side(m, e, s, r1 - 0.06, r1, PIER, ro, -d);
      for (let o = PIER + 0.1; o < ro - 0.05; o += fine ? 0.14 : 0.28) { side(m, e, s, lo + 0.03, r1, o, o + 0.035, d); side(m, e, s, lo + 0.03, r1, o, o + 0.035, -d); }
    }
  } else {
    front(m, e, s0, s1, r1 - 0.09, r1, ro);
    for (let s = s0 + 0.1; s < s1; s += 1.2) front(m, e, s - 0.06, s + 0.06, mid, r1, ro);
  }
  if (near) {
    const go = o1 + 0.02;
    m.paint(WHITE);
    front(m, e, s0, head, mid + 0.95, mid + 1.0, go); flat(m, e, s0, head, mid + 1.0, go - 0.05, go);
    for (let s = s0 + 0.2; s < head; s += fine ? 0.25 : 0.5) front(m, e, s - 0.018, s + 0.018, mid - 0.02, mid + 0.96, go);
    front(m, e, head - 0.03, head + 0.03, mid - 0.02, mid + 1.0, go);
  }

  const rise = mid - g, run = head - foot;
  if (near) {
    const n = fine ? 13 : 10;
    m.paint(TREAD);
    for (let j = 0; j < n; j++) {
      const a = foot + (run * j) / n, c = a + run / n + 0.03, y = g + (rise * (j + 1)) / (n + 1);
      flat(m, e, a, c, y, o0, o1); front(m, e, a, c, y - 0.06, y, o1); if (fine) flat(m, e, a, c, y - 0.06, o0, o1, -1);
      if (fine) side(m, e, a, y - 0.06, y, o0, o1, -1);
    }
    m.paint(SHADE);
    rake(m, e, foot - 0.05, g - 0.05, head, mid - 0.3, 0.24, o1 + 0.01, fine);
    m.paint(WHITE);
    if (fine) m.beam(at(e, foot, g + 1.02, o1 + 0.02), at(e, head, mid + 0.93, o1 + 0.02), 0.05); else rake(m, e, foot, g + 1.0, head, mid + 0.9, 0.05, o1 + 0.02);
    for (let j = 0; j <= 6; j++) { const f = j / 6, s = foot + run * f, y = g + (rise - 0.1) * f; front(m, e, s - 0.02, s + 0.02, y, y + 1.0, o1 + 0.02); }
  } else {
    rake(m.paint(SHADE), e, foot, g, head, mid - 0.3, 0.3, o1);
  }

  const Dp = -b.back, left = edgeAB(pt2(e, s0, 0), pt2(e, s0, b.back)), right = edgeAB(pt2(e, s1, b.back), pt2(e, s1, 0));
  const hi = Math.min(mid + 2.02, b.top - 0.15);
  if (near) { unitDoor(m, left, 0.85, mid, hi, fine); unitDoor(m, right, Dp - 0.85, mid, hi, fine); }
  if (near) unitDoor(m, left, 0.8, g, Math.min(g + 1.95, lo - 0.12), fine);

  const face = edgeAB(pt2(e, 0, b.back), pt2(e, e.len, b.back)), kc = (s0 + s1) / 2, kd = SW * 0.26;
  if (near) for (const y of [g, mid]) for (const c of [kc - kd, kc + kd]) {
    const ky = Math.min(y + 1.2, (y === g ? lo : b.top) - 0.75);
    if (win) k.pane(face, c - 0.45, c + 0.45, ky, ky + 0.5, 0.03, win, undefined, WHITE);
    else front(m.paint(GLASS), face, c - 0.45, c + 0.45, ky, ky + 0.5, 0.03);
    if (near) { m.paint(WHITE); m.relief(face, c - 0.5, c + 0.5, ky - 0.06, ky, 0.08, true); }
  }
  m.paint(LAMP);
  if (near) flat(m, e, s1 - 0.9, s1 - 0.5, lo - 0.02, -0.9, -0.6, -1);
  if (near) { m.relief(right, Dp - 1.64, Dp - 1.5, mid + 1.75, mid + 2.0, 0.1, true); }

  const [f0, f1] = screen(b), so = -0.12, n = Math.round((f1 - f0) / (near ? 0.26 : 0.9)), h = near ? 0.028 : 0.09;
  m.paint(WHITE);
  for (let j = 0; j <= n; j++) {
    const s = f0 + ((f1 - f0) * j) / n;
    front(m, e, s - h, s + h, g - 0.05, lo, so);
    if (near) { side(m, e, s + h, g - 0.05, lo, so - 0.06, so, 1); if (fine) side(m, e, s - h, g - 0.05, lo, so - 0.06, so, -1); }
  }
  if (near) {
    front(m, e, f0 - h, f1 + h, lo - 0.07, lo, so + 0.01); flat(m, e, f0 - h, f1 + h, lo - 0.07, so - 0.07, so + 0.01, -1);
    plate(m, e, f1 - 0.42, lo - 0.3, so + 0.03, b.num, fine);
    front(m.paint(NOTE), e, f0 + 0.5, f0 + 0.8, lo - 0.75, lo - 0.35, so + 0.02);
  }
}

function walls(k: MassSite, all: Bay[]) {
  const m = k.m, near = k.lod === 0, fine = k.close, top = k.mass.y1;
  for (const w of k.detail.walls) {
    const ps = [...(w.fit?.panels ?? [])].sort((a, b) => a.s0 - b.s0), e = w.e;
    if (!ps.length) continue;
    if (e.nx * FRONT.nx + e.nz * FRONT.nz < 0.9) {
      let line = 0;
      for (const p of ps) {
        if (!p.win) continue;
        if (!near) continue;
        const fh = p.win.floorH, G = m.facade?.whole ? -0.08 : 0.04;
        m.paint(WHITE);
        post(m, e, p.s0 - 0.02, p.s0 + 0.08, p.y0 - 0.04, p.y1, 0.06, false); post(m, e, p.s1 - 0.08, p.s1 + 0.02, p.y0 - 0.04, p.y1, 0.06, false);
        if (fine) { side(m, e, p.s0 - 0.02, p.y0 - 0.04, p.y1, 0, 0.06, -1); side(m, e, p.s1 + 0.02, p.y0 - 0.04, p.y1, 0, 0.06, 1); }
        if (near) { rail(m, e, p.s0, p.s1, p.y0 - 0.04, p.y0 + 0.05, 0.06, false); rail(m, e, p.s0, p.s1, p.y1 - 0.07, p.y1, 0.06, false); }
        for (let r = 0; r < p.rows; r++) {
          const y = p.base + r * fh, sill = y + p.win.sill, c = p.a + p.bw / 2, tr = sill + p.win.h * 0.3;
          m.paint(WHITE);
          rail(m, e, p.s0, p.s1, sill - 0.05, sill + 0.03, 0.07, fine);
          if (r && near) rail(m, e, p.s0, p.s1, y - 0.08, y, 0.055, false);
          front(m, e, c - p.win.w / 2, c + p.win.w / 2, tr - 0.04, tr + 0.04, G);
          if (near && (p.index * 5 + r * 3) % 9 === 0) cooler(m, e, c, sill + 0.04, 0.27, 0.34);
        }
        line = p.base + fh + p.win.sill + p.win.h * 0.22;
      }
      if (near && line && ps.length >= 4) {
        const a = ps[0].s0 - 0.4, z = ps[ps.length - 1].s0 - 0.45;
        m.paint(CONDUIT); rail(m, e, a, z, line - 0.055, line + 0.055, 0.13, fine); flat(m, e, a, z, line - 0.055, 0, 0.13, -1);
        post(m, e, z - 0.1, z, k.mass.y0 - 0.2, line, 0.11, fine);
        const j = ps.findIndex((p, q) => q > 0 && p.s0 - ps[q - 1].s1 < 0.6);
        if (j > 0) {
          const c = Math.min(ps[j].s1 + 0.3, ps[j + 1].s0 - 1.2), [x, zz] = pt2(e, c, 0.5), y = Math.max(k.groundY(x, zz), k.mass.y0 - 0.6);
          const lo = Math.max(y + 0.45, ps[j].y0 - 0.1), hi = lo + 0.85;
          m.paint(CONDUIT); post(m, e, c + 0.1, c + 0.2, hi, line, 0.12, fine);
          m.paint(METER); m.relief(e, c - 1.0, c + 1.0, lo, hi, 0.24, true);
          m.relief(e, c - 0.75, c - 0.45, y - 0.2, lo, 0.2); m.relief(e, c + 0.45, c + 0.75, y - 0.2, lo, 0.2);
          m.paint(GRILLE);
          for (const d of [-0.34, 0.34]) front(m, e, c + d - 0.02, c + d + 0.02, lo + 0.04, hi - 0.04, 0.25);
          for (const d of [-0.66, 0, 0.66]) {
            if (fine) m.paint(DARK).relief(e, c + d - 0.1, c + d + 0.1, lo + 0.45, lo + 0.65, 0.32, true);
            else front(m.paint(DARK), e, c + d - 0.1, c + d + 0.1, lo + 0.45, lo + 0.65, 0.25);
          }
        }
      }
      continue;
    }
    m.paint(w.style.wall);
    let s = 0;
    for (const [a, b] of [...ps.map((p) => [p.s0, p.s1]), [e.len, e.len]]) {
      if (near && a - s > 0.15) post(m, e, s, a, k.mass.y0 - 0.6, top, PIER, near, -0.2);
      s = Math.max(s, b);
    }
    for (const p of ps) {
      if (!p.win || p.win.mode !== MODE.ribbon || p.depth) continue;
      const a = p.s0, b = p.s1, win = p.win, hw = near ? 0.06 : 0.09, n = p.n, W = (b - a) / n;
      const u = along(pt2(e, a)), stairLeft = all.some((q) => u - q.s1 > 0 && u - q.s1 < 1.2);
      if (near) { m.paint(SLAB); rail(m, e, a, b, k.mass.y0 - 0.6, p.y0, 0.1, near); }
      m.paint(WHITE);
      if (near) {
        rail(m, e, a, b, p.y0, p.y0 + 0.1, 0.1, near); rail(m, e, a, b, p.y1 - 0.1, p.y1, 0.1, near);
      }
      post(m, e, a, a + 0.1, p.y0, p.y1, 0.11, near); post(m, e, b - 0.1, b, p.y0, p.y1, 0.11, near);
      for (let c = 1; c < n; c++) post(m, e, a + c * W - hw, a + c * W + hw, p.y0, p.y1, 0.11, near);
      for (let r = 0; r < p.rows; r++) {
        const y = p.base + r * win.floorH, sill = y + win.sill, tr = y + win.sill * 0.6;
        m.paint(WHITE);
        if (r) rail(m, e, a, b, y - 0.06, y + 0.06, 0.09, fine);
        rail(m, e, a, b, sill - 0.05, sill + 0.05, 0.08, fine);
        for (let c = 0; c < n; c++) {
          const x0 = a + c * W, x1 = x0 + W, mid = x0 + W / 2;
          if (near) { m.paint(WHITE); post(m, e, mid - 0.03, mid + 0.03, sill, sill + win.h, m.facade?.whole ? -0.06 : 0.04, false); }
          const fromLeft = n === 4 ? c < 2 : stairLeft, inner = n === 4 ? c === 1 || c === 2 : (c === 1) === stairLeft;
          if (!inner || !near) continue;
          m.paint(WHITE);
          const [q0, q1] = fromLeft ? [x0, mid] : [mid, x1];
          post(m, e, mid - 0.035, mid + 0.035, y, sill, 0.06, false);
          rail(m, e, q0, q1, tr - 0.035, tr + 0.035, 0.06, false);
          if (near && (p.index + r * 2 + c) % 3 === 0) cooler(m, e, (q0 + q1) / 2, tr + 0.06, Math.min(0.3, W / 4 - 0.08), Math.min(0.36, sill - tr - 0.12));
        }
      }
    }
  }
}

function roof(k: MassSite) {
  const m = k.m, y0 = k.mass.y0, y1 = k.mass.y1, d = 1.1, y = (y0 + y1) / 2;
  for (const w of k.detail.walls) {
    if (w.ring) continue;
    const e = w.e, a = -d, b = e.len + d;
    front(m.paint(WHITE), e, a, b, y0, y1, d);
    flat(m.paint(k.detail.style.deck), e, a, b, y1, 0, d);
    if (k.lod === 2) continue;
    flat(m.paint(SOFFIT), e, a, b, y0, 0, d, -1);
    if (k.lod === 0) front(m.paint({ s: SURF.plain, c: shade(WHITE.c, 0.6) }), e, a, b, y - 0.02, y + 0.02, d + 0.02);
  }
  if (k.lod) return;
  const e = FRONT, depth = Math.abs((k.model.c[0] - e.a[0]) * e.nx + (k.model.c[1] - e.a[1]) * e.nz), Y = k.detail.roof.flatY;
  m.paint(VENT);
  for (let i = 0; i <= NUMS.length; i++) {
    const s = i === 0 ? 2.4 : i === NUMS.length ? e.len - 2.4 : (MIDS[i - 1] + MIDS[i]) / 2;
    m.ebox(e, s - 0.22, s + 0.22, Y, Y + 0.25, -depth - 0.22, -depth + 0.22, 1);
    if (i === NUMS.length) break;
    const c = MIDS[i];
    m.ebox(e, c - 0.25, c + 0.25, Y, Y + 0.3, -depth + 0.4, -depth + 0.9, 1);
    if (k.close) for (const o of [-1.9, 1.9]) m.ebox(e, c + o - 0.06, c + o + 0.06, Y, Y + 0.5, -depth - 0.06, -depth + 0.06, 1);
  }
}

export default {
  id: 'osm:way/126358886',
  keepCorrections: true,
  arrange(city, model, reg) {
    D.prepare(city, model, reg, { doors: 'none', noSign: true, noSteps: 'all', noLamp: 'all' });
    for (const d of model.detail ?? []) {
      const st = cloneStyle(d.style); st.wall = { s: d.style.wall.s, c: 0xc98a78 }; st.arch = 'house'; st.trim = WHITE;
      let used = false;
      for (const w of d.walls) {
        const p = pt2(w.e, w.e.len / 2), u = along(p), o = (p[0] - FRONT.a[0]) * FRONT.nx + (p[1] - FRONT.a[1]) * FRONT.nz;
        if (o < -0.5 && o > -REC - 0.3 && u > 1 && u < FRONT.len - 1 && w.e.len < SW + 0.5) { w.style = st; used = true; }
      }
      if (used) reg(d, st);
    }
    for (const d of model.detail ?? []) for (const w of d.walls) for (const p of w.fit?.panels ?? []) {
      if (!p.win || p.depth) continue;
      const L = p.s1 - p.s0, fh = (p.y1 - p.y0) / 2, src = p.src, run = p.win.mode === MODE.ribbon;
      const h = src.windowHeight ?? fh * 0.56, sill = Math.min(src.sillHeight ?? fh - h - 0.05, fh - h - 0.05), n = run ? Math.round(L / (src.bayWidth ?? L / 2)) : 1;
      p.win = { ...p.win, floorH: fh, h, sill, w: run ? L / n : Math.min(src.windowWidth ?? L - 0.14, L - 0.1), group: 1, cols: 1, rows: 1, trimBits: 0, frameW: 0.04, recess: 0.1, deep: true, barred: true, band: 0 };
      p.id = city.addStyle(p.win); p.n = n; p.bw = L / n; p.a = p.s0; p.base = p.y0; p.rows = 2;
    }
    model.masses.forEach((q, i) => {
      const d = model.detail?.[i];
      if (q.grounded && d) d.roof.slab = { strips: [], depth: 1.1, y0: q.y1, y1: q.y1 + 0.32, side: WHITE, under: SOFFIT };
    });
  },
  draw(k) {
    if (!k.mass.grounded) { roof(k); return; }
    const all = bays(k);
    if (k.lod < 2) walls(k, all);
    let win: Win | undefined;
    for (const w of k.detail.walls) for (const p of w.fit?.panels ?? []) if (p.win && !win) win = p.win;
    for (const b of all) bay(k, b, win);
  },
  collide(k) {
    if (!k.mass.grounded) return;
    for (const b of bays(k)) {
      stoop(k, b);
      const [, c] = screen(b);
      k.m.ebox(b.e, b.s0, c, b.g - 0.3, b.mid, b.back, -0.1);
    }
  },
} satisfies Site;
