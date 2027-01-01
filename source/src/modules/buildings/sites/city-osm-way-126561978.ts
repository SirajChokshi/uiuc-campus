
import { MODE, SURF, at, edgeAB, pt2, shade, type Edge, type MassSite, type MeshBuf, type P3, type Site, type Surf, type Wall } from './_api.ts';
import * as D from './_city-0-kit.ts';

const NUMS: string[] = ["2087", "2085", "2083", "2081"];
const FRONT = edgeAB([1324.8, 1818.7], [1277.5, 1818.6]), SW = 4.49, REC = 2.5;
const SOFFIT: Surf = { s: SURF.plain, c: 0x6d6c68 };
const WHITE: Surf = { s: SURF.plain, c: 0xeeeeea };
const SHADE: Surf = { s: SURF.plain, c: 0xc4c5c1 };
const SLAB: Surf = { s: SURF.concrete, c: 0xb4b0a7 };
const TREAD: Surf = { s: SURF.plain, c: 0x6a6c6e };
const LEAF: Surf = { s: SURF.door, c: 0x8a5a36 };
const DARK: Surf = { s: SURF.plain, c: 0x2a2624 };
const AC: Surf = { s: SURF.plain, c: 0xc9c8c2 };
const GRILLE: Surf = { s: SURF.plain, c: 0x8d8f90 };
const MAIL: Surf = { s: SURF.metal, c: 0xa4a6a6 };
const VENT: Surf = { s: SURF.plain, c: 0x9a9c9d };
const LAMP: Surf = { s: SURF.lamp, c: 0xffc98a };
const NOTE: Surf = { s: SURF.plain, c: 0x8fa6b8 };
const OUT = 0.4, PIER = 0.22;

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
  m.paint(LEAF);
  const o = 0.05, a = c - 0.46, b = c + 0.46;
  m.q(m.v(...at(e, a, y, o), e.nx, 0, e.nz, 0, 0), m.v(...at(e, b, y, o), e.nx, 0, e.nz, 1, 0), m.v(...at(e, b, hi, o), e.nx, 0, e.nz, 1, 1), m.v(...at(e, a, hi, o), e.nx, 0, e.nz, 0, 1));
  if (near) m.paint(MAIL).relief(e, c + 0.33, c + 0.39, y + 0.97, y + 1.03, 0.11, true);
}

const PLATE: Surf = { s: SURF.plain, c: 0x33292a };
const DIGITS: Record<string, number[]> = {"0":[46,78,42,91,29,81,31,76,42,91,30,99,25,84,29,81,30,99,16,99,21,84,25,84,16,99,4,91,17,81,21,84,4,91,0,78,15,76,17,81,0,78,0,22,15,24,15,76,0,22,4,9,17,19,15,24,4,9,16,1,21,16,17,19,16,1,30,1,25,16,21,16,30,1,42,9,29,19,25,16,42,9,46,22,31,24,29,19,46,22,46,78,31,76,31,24],"1":[11,68,21,81,31,104,1,80,21,81,18,0,34,0,31,104],"2":[14,76,17,82,6,93,1,83,17,82,21,84,18,100,6,93,21,84,26,84,31,99,18,100,26,84,29,82,42,91,31,99,29,82,31,77,46,78,42,91,31,77,29,72,44,67,46,78,29,72,0,12,15,9,44,67,0,12,0,0,15,15,15,9,0,0,46,0,46,15,15,15],"3":[15,76,19,83,8,95,2,83,19,83,23,84,22,101,8,95,23,84,26,83,36,96,22,101,26,83,29,79,44,83,36,96,29,79,30,72,45,68,44,83,30,72,27,67,37,55,45,68,27,67,22,65,24,50,37,55,22,65,18,65,18,50,24,50,19,45,22,45,24,60,17,59,22,45,26,43,36,55,24,60,26,43,30,37,44,43,36,55,30,37,31,28,46,27,44,43,31,28,29,20,42,13,46,27,29,20,25,16,32,2,42,13,25,16,22,16,18,0,32,2,22,16,19,18,6,9,18,0,19,18,15,27,1,21,6,9],"5":[44,100,2,100,17,85,44,85,2,100,0,42,15,62,17,85,0,42,18,48,13,62,15,62,18,48,23,50,26,67,13,62,23,50,27,47,39,57,26,67,27,47,31,38,46,40,39,57,31,38,30,25,45,21,46,40,30,25,26,17,37,5,45,21,26,17,23,16,21,-1,37,5,23,16,19,18,7,8,21,-1,19,18,15,29,1,24,7,8],"7":[0,85,46,85,46,100,0,100,31,94,9,2,23,-2,46,91],"8":[46,78,40,94,28,82,31,76,40,94,23,101,23,84,28,82,23,101,6,94,18,82,23,84,6,94,0,78,15,76,18,82,0,78,0,66,15,69,15,76,0,66,6,51,18,62,15,69,6,51,23,44,23,60,18,62,23,44,40,51,28,62,23,60,40,51,46,66,31,69,28,62,46,66,46,78,31,76,31,69,46,38,40,53,28,42,31,35,40,53,23,60,23,44,28,42,23,60,6,53,18,42,23,44,6,53,0,38,15,35,18,42,0,38,0,22,15,24,15,35,0,22,6,6,18,18,15,24,6,6,23,-1,23,16,18,18,23,-1,40,6,28,18,23,16,40,6,46,22,31,24,28,18,46,22,46,38,31,35,31,24]};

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

interface Bay { w: Wall; e: Edge; s0: number; s1: number; back: number; g: number; ground: number; mid: number; top: number; num: string }
const along = (p: readonly number[]) => (p[0] - FRONT.a[0]) * FRONT.tx + (p[1] - FRONT.a[1]) * FRONT.tz;

function bays(k: MassSite): Bay[] {
  const pitch = FRONT.len / NUMS.length, top = k.mass.y1;
  return NUMS.map((num, i) => {
    const c = pitch * (i + 0.5), s0 = c - SW / 2, s1 = c + SW / 2;
    const d = k.doors.find((q) => Math.abs(along(pt2(q.wall.e, q.s)) - c) < SW / 2 + 0.5);
    const [x, z] = pt2(FRONT, c, 1.5), ground = d ? d.ground : k.groundY(x, z), g = d ? d.ground + d.rise : ground;
    const w = k.detail.walls.find((q) => q.e.nx * FRONT.nx + q.e.nz * FRONT.nz > 0.9 && Math.abs(along(pt2(q.e, q.e.len / 2)) - c) < 0.5) ?? k.detail.walls[0];
    return { w, e: FRONT, s0, s1, back: -REC, g, ground, mid: Math.max(k.model.base + k.model.height / 2, g + (d?.h ?? 2.05) + 0.28), top, num };
  });
}
const screen = (b: Bay): [number, number] => [b.s0 + 0.5, b.s1 - 1.25];

function stoop(k: MassSite, b: Bay) {
  const top = Math.max(b.g - 0.01, b.ground + 0.03), off = along(b.w.e.a);
  if (D.steps(k, b.w, { s0: b.s0 - off, s1: b.s1 - off, top, out: 0, landing: REC + 0.4, tread: 0.35, rails: 'none', color: SLAB })) return;
  if (k.col || k.lod === 2) return;
  k.m.paint(SLAB);
  flat(k.m, b.e, b.s0, b.s1, top, b.back, 0.4);
  front(k.m, b.e, b.s0, b.s1, b.ground - 0.5, top, 0.4);
  side(k.m, b.e, b.s0, b.ground - 0.5, top, 0, 0.4, -1); side(k.m, b.e, b.s1, b.ground - 0.5, top, 0, 0.4, 1);
}

function bay(k: MassSite, b: Bay) {
  const m = k.m, { e, s0, s1, g, mid } = b, near = k.lod === 0, fine = k.close;
  if (k.lod === 2) { front(m.paint(WHITE), e, s0, s1, mid - 0.22, mid + 0.05, OUT); return; }
  stoop(k, b);
  flat(m.paint(SOFFIT), e, s0, s1, b.top - 0.02, b.back, 0, -1);

  const o0 = b.back + 0.06, o1 = b.back + 1.05, head = s1 - 1.0, foot = s0 + 0.7, lo = mid - 0.2;
  m.paint(SLAB);
  flat(m, e, s0, s1, mid, o1, OUT); if (near) flat(m, e, head, s1, mid, b.back, o1);
  m.paint({ s: SURF.plain, c: 0x8e8c86 });
  flat(m, e, s0, s1, lo, o1, OUT, -1); if (near) flat(m, e, head, s1, lo, b.back, o1, -1);
  m.paint(WHITE);
  front(m, e, s0, s1, lo, mid + 0.02, OUT);
  side(m, e, s0, lo, mid + 0.02, PIER, OUT, -1); side(m, e, s1, lo, mid + 0.02, PIER, OUT, 1);
  if (near) { back(m, e, s0, head, lo, mid, o1); side(m, e, head, lo, mid, b.back, o1, -1); }

  const r1 = mid + 1.05, ro = OUT + 0.02;
  if (near) {
    front(m, e, s0, s1, r1 - 0.06, r1, ro + 0.02); flat(m, e, s0, s1, r1, ro - 0.05, ro + 0.02);
    back(m, e, s0, s1, r1 - 0.06, r1, ro - 0.05); front(m, e, s0, s1, lo + 0.02, lo + 0.06, ro + 0.01);
    const n = Math.round((s1 - s0) / (fine ? 0.15 : 0.24));
    for (let j = 0; j <= n; j++) {
      const s = s0 + 0.02 + ((s1 - s0 - 0.04) * j) / n, h = fine ? 0.018 : 0.024;
      front(m, e, s - h, s + h, lo + 0.03, r1 - 0.05, ro);
    }
    for (const [s, d] of [[s0 + 0.01, -1], [s1 - 0.01, 1]]) {
      side(m, e, s, r1 - 0.06, r1, PIER, ro, d); side(m, e, s, r1 - 0.06, r1, PIER, ro, -d);
      for (const o of [PIER + 0.07, PIER + 0.15]) { side(m, e, s, lo + 0.03, r1, o, o + 0.035, d); side(m, e, s, lo + 0.03, r1, o, o + 0.035, -d); }
    }
  } else {
    front(m, e, s0, s1, r1 - 0.09, r1, ro);
    for (let s = s0 + 0.1; s < s1; s += 1.2) front(m, e, s - 0.05, s + 0.05, mid, r1, ro);
  }
  const off = along(b.w.e.a);
  if (near) D.railing(k, b.w, { path: [[s0 + 0.6 - off, mid, o1 + REC + 0.04], [head - off, mid, o1 + REC + 0.04]], kind: 'iron', h: 0.95, pitch: 4, color: SHADE });

  const rise = mid - g, run = head - foot;
  if (near) {
    const n = fine ? 13 : 10;
    m.paint(TREAD);
    for (let j = 0; j < n; j++) {
      const a = foot + (run * j) / n, c = a + run / n + 0.03, y = g + (rise * (j + 1)) / (n + 1);
      flat(m, e, a, c, y, o0, o1); front(m, e, a, c, y - 0.06, y, o1);
      if (fine) side(m, e, a, y - 0.06, y, o0, o1, -1);
    }
    m.paint(SHADE);
    rake(m, e, foot - 0.05, g - 0.05, head, mid - 0.3, 0.16, o1 + 0.01, fine);
    m.paint(WHITE);
    rake(m, e, foot, g + 1.0, head, mid + 0.9, 0.05, o1 + 0.02, fine);
    for (let j = 0; j <= 6; j++) { const f = j / 6, s = foot + run * f, y = g + (rise - 0.1) * f; front(m, e, s - 0.02, s + 0.02, y, y + 1.0, o1 + 0.02); }
  } else {
    rake(m.paint(SHADE), e, foot, g, head, mid - 0.3, 0.3, o1);
  }

  const Dp = -b.back, left = edgeAB(pt2(e, s0, 0), pt2(e, s0, b.back)), right = edgeAB(pt2(e, s1, b.back), pt2(e, s1, 0));
  const hi = Math.min(mid + 2.02, b.top - 0.15);
  if (near) { unitDoor(m, left, 0.85, mid, hi, fine); unitDoor(m, right, Dp - 0.85, mid, hi, fine); }
  if (near) unitDoor(m, left, 0.95, g, Math.min(g + 2.02, lo - 0.12), fine);

  const face = edgeAB(pt2(e, 0, b.back), pt2(e, e.len, b.back));
  const boxes: [number, number][] = near ? [[foot + 0.3, g + 1.2], [s0 + 0.9, mid + 1.2]] : [];
  for (const [c, y] of boxes) {
    m.paint(MAIL).relief(face, c - 0.36, c + 0.36, y, y + 0.42, 0.1);
    if (fine) { m.paint(DARK); for (const d of [-0.12, 0.12]) front(m, face, c + d - 0.01, c + d + 0.01, y + 0.04, y + 0.38, 0.11); front(m, face, c - 0.33, c + 0.33, y + 0.2, y + 0.22, 0.11); }
  }
  m.paint(LAMP);
  if (near) flat(m, e, s1 - 0.9, s1 - 0.5, lo - 0.02, -0.9, -0.6, -1);
  if (near) { m.relief(right, Dp - 1.64, Dp - 1.5, mid + 1.75, mid + 2.0, 0.1, true); }

  const [f0, f1] = screen(b), so = -0.12, n = Math.round((f1 - f0) / (near ? 0.26 : 0.8)), h = near ? 0.028 : 0.06;
  m.paint(WHITE);
  for (let j = 0; j <= n; j++) {
    const s = f0 + ((f1 - f0) * j) / n;
    front(m, e, s - h, s + h, g - 0.05, lo, so);
    if (near) side(m, e, s + h, g - 0.05, lo, so - 0.06, so, 1);
  }
  if (near) {
    front(m, e, f0 - h, f1 + h, lo - 0.07, lo, so + 0.01); flat(m, e, f0 - h, f1 + h, lo - 0.07, so - 0.07, so + 0.01, -1);
    front(m, e, f0 - h, f1 + h, g + 0.02, g + 0.07, so + 0.01);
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
      for (const p of ps) {
        if (!p.win) continue;
        if (!near) continue;
        m.paint(SHADE);
        post(m, e, p.s0 - 0.02, p.s0 + 0.05, p.y0 - 0.05, p.y1, 0.07, false); post(m, e, p.s1 - 0.05, p.s1 + 0.02, p.y0 - 0.05, p.y1, 0.07, false);
        rail(m, e, p.s0, p.s1, p.y0 - 0.05, p.y0 + 0.05, 0.07, false);
        for (let r = 0; r < p.rows; r++) {
          const sill = p.base + r * p.win.floorH + p.win.sill, hw = p.win.w / 2, c = p.a + p.bw / 2;
          if (fine && r === 0) D.sill(k, D.opening(w, c - hw, c + hw, sill, sill + p.win.h), { kind: 'metal', h: 0.06, d: 0.08, color: WHITE });
          else rail(m.paint(SHADE), e, p.s0, p.s1, sill - 0.05, sill + 0.02, 0.05, false);
          if ((p.index * 7 + r * 3) % 8 === 0) cooler(m, e, c, sill - 0.46, 0.28, 0.36);
        }
      }
      continue;
    }
    m.paint(w.style.wall);
    let s = 0;
    for (const [a, b] of [...ps.map((p) => [p.s0, p.s1]), [e.len, e.len]]) {
      if (a - s > 0.15) post(m, e, s, a, k.mass.y0 - 0.6, top, PIER, near, -0.2);
      s = Math.max(s, b);
    }
    for (const p of ps) {
      if (!p.win || p.win.mode !== MODE.ribbon || p.depth) continue;
      const a = p.s0, b = p.s1, win = p.win, hw = near ? 0.06 : 0.09, n = b - a > 5 ? 4 : 2, W = (b - a) / n;
      const u = along(pt2(e, a)), stairLeft = all.some((q) => u - q.s1 > 0 && u - q.s1 < 1.2);
      m.paint(SLAB); rail(m, e, a, b, k.mass.y0 - 0.6, p.y0, 0.1, near);
      m.paint(WHITE);
      rail(m, e, a, b, p.y0, p.y0 + 0.1, 0.1, near); rail(m, e, a, b, p.y1 - 0.1, p.y1, 0.1, near);
      post(m, e, a, a + 0.1, p.y0, p.y1, 0.11, near); post(m, e, b - 0.1, b, p.y0, p.y1, 0.11, near);
      for (let c = 1; c < n; c++) post(m, e, a + c * W - hw, a + c * W + hw, p.y0, p.y1, 0.11, near);
      for (let r = 0; r < p.rows; r++) {
        const y = p.base + r * win.floorH, sill = y + win.sill, tr = y + win.sill * 0.6;
        m.paint(WHITE);
        if (r) rail(m, e, a, b, y - 0.06, y + 0.06, 0.09, fine);
        rail(m, e, a, b, sill - 0.05, sill + 0.05, 0.08, fine);
        for (let c = 0; c < n; c++) {
          const x0 = a + c * W, x1 = x0 + W, mid = x0 + W / 2;
          const fromLeft = n === 4 ? c < 2 : stairLeft, inner = n === 4 ? c === 1 || c === 2 : (c === 1) === stairLeft;
          if (!inner || !near) continue;
          m.paint(WHITE);
          const [q0, q1] = fromLeft ? [x0, mid] : [mid, x1];
          post(m, e, mid - 0.035, mid + 0.035, y, sill, 0.06, false);
          rail(m, e, q0, q1, tr - 0.035, tr + 0.035, 0.06, false);
          if (near && (p.index + r + c) % 4 === 0) cooler(m, e, (q0 + q1) / 2, tr + 0.06, Math.min(0.3, W / 4 - 0.08), Math.min(0.36, sill - tr - 0.12));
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
  const e = FRONT, depth = Math.abs((k.model.c[0] - e.a[0]) * e.nx + (k.model.c[1] - e.a[1]) * e.nz), Y = k.detail.roof.flatY, pitch = e.len / NUMS.length;
  m.paint(VENT);
  for (let i = 0; i <= NUMS.length; i++) {
    const s = Math.min(e.len - 2.4, Math.max(2.4, i * pitch));
    m.ebox(e, s - 0.22, s + 0.22, Y, Y + 0.25, -depth - 0.22, -depth + 0.22, 1);
    if (i === NUMS.length) break;
    const c = (i + 0.5) * pitch;
    m.ebox(e, c - 0.25, c + 0.25, Y, Y + 0.3, -depth + 0.4, -depth + 0.9, 1);
    if (k.close) for (const o of [-1.9, 1.9]) m.ebox(e, c + o - 0.06, c + o + 0.06, Y, Y + 0.5, -depth - 0.06, -depth + 0.06, 1);
  }
}

export default {
  id: 'osm:way/126561978',
  keepCorrections: true,
  arrange(city, model, reg) {
    D.prepare(city, model, reg, { doors: 'none', noSign: true });
    model.masses.forEach((q, i) => {
      const d = model.detail?.[i];
      if (q.grounded && d) d.roof.slab = { strips: [], depth: 1.1, y0: q.y1, y1: q.y1 + 0.32, side: WHITE, under: SOFFIT };
    });
  },
  draw(k) {
    if (!k.mass.grounded) { roof(k); return; }
    const all = bays(k);
    if (k.lod < 2) walls(k, all);
    for (const b of all) bay(k, b);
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
