
import { MODE, SURF, at, edgeAB, mixc, pt2, shade, type Door, type Edge, type MassSite, type P3, type Site, type Surf, type Wall, type XZ } from './_api.ts';

const paint = (c: number, s: number = SURF.plain): Surf => ({ s, c });
const FRAME = paint(0x1c1d20), NAVY = paint(0x2a3d63), NAVY_LIP = paint(0x3a5486), NAVY_TOP = paint(0x334a76);
const STONE = paint(0xcfc6b4), SOFFIT = paint(0xe2d2b2), LAMP = paint(0xf6e8c8, SURF.lamp);
const DARK = paint(0x2c2e31), SMOKE = paint(0x3a3c3f), SLATE = paint(0x2f3a40), STEEL = paint(0xb8bbbd, SURF.metal);
const CONCRETE = paint(0xa9a49a, SURF.concrete), GRAVEL = paint(0x9a9284, SURF.gravel);
const SILL = 2.5, HEAD = 3.62;

const flat = (k: MassSite, c: Surf, e: Edge, s0: number, s1: number, y0: number, y1: number, o: number) => k.m.paint(c).wall(e, s0, s1, y0, y1, s0, y0, o);
const slab = (k: MassSite, e: Edge, s0: number, s1: number, y: number, o0: number, o1: number, up: number) =>
  k.m.faceTo([at(e, s0, y, o0), at(e, s1, y, o0), at(e, s1, y, o1), at(e, s0, y, o1)], 0, up, 0);
const cheek = (k: MassSite, e: Edge, s: number, y0: number, y1: number, o0: number, o1: number, d: number) =>
  k.m.faceTo([at(e, s, y0, o0), at(e, s, y0, o1), at(e, s, y1, o1), at(e, s, y1, o0)], e.tx * d, 0, e.tz * d);
const hash = (a: number, b: number) => {
  let h = Math.imul(a + 0x9e3779b9, 0x85ebca6b) ^ Math.imul(b + 0x7f4a7c15, 0xc2b2ae35);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d); h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
};

function ends(k: MassSite, w: Wall, d: number): [number, number] {
  const ws = k.detail.walls.filter((q) => !q.ring), n = ws.length, i = ws.indexOf(w), e = w.e;
  const out = (a: Edge, b: Edge) => (a.tx * b.nx + a.tz * b.nz > 0.5 ? d : 0);
  return [-out(ws[(i + n - 1) % n].e, e), e.len + out(e, ws[(i + 1) % n].e)];
}

const kitchen = (w: Wall) => !w.ring && w.e.nz > 0.9 && w.e.len > 10;
const back = (w: Wall) => kitchen(w) || w.e.nx > 0.9;

function frieze(k: MassSite, w: Wall, top: number) {
  const e = w.e, y = k.model.base + HEAD;
  const spans: [number, number][] = [];
  let t = 0;
  if (back(w)) for (const [a, b] of runs(w)) spans.push([a < 0.5 ? 0 : a - 0.1, b > e.len - 0.5 ? e.len : b + 0.1]);
  else {
    for (const [a, b] of w.taken) { spans.push([t, a]); t = b; }
    spans.push([t, e.len]);
  }
  for (const [s0, s1] of spans) {
    if (s1 - s0 < 0.1) continue;
    const run = (d: number): [number, number] => { const [a, b] = ends(k, w, d); return [s0 > 0 ? s0 : a, s1 < e.len ? s1 : b]; };
    const [a, b] = run(0.07);
    flat(k, NAVY, e, a, b, y, top, 0.07);
    if (k.lod === 2) continue;
    if (back(w)) { if (s0 > 0) cheek(k, e, s0, y, top, 0, 0.07, -1); if (s1 < e.len) cheek(k, e, s1, y, top, 0, 0.07, 1); }
    const [c, d] = run(0.17);
    flat(k, NAVY_LIP, e, c, d, y, y + 0.13, 0.17);
    slab(k, e, c, d, y, 0, 0.17, -1);
    if (k.lod) continue;
    k.m.paint(NAVY); slab(k, e, c, d, y + 0.13, 0.07, 0.17, 1);
    const [p, q] = run(0.12);
    flat(k, NAVY_TOP, e, p, q, top - 0.1, top, 0.12);
    slab(k, e, p, q, top - 0.1, 0.07, 0.12, -1);
  }
}

type Run = [number, number];
const runs = (w: Wall): Run[] => (w.fit?.panels ?? []).filter((p) => p.win).map((p): Run => [p.a, p.a + p.n * p.bw]);

function band(k: MassSite, w: Wall) {
  const e = w.e, m = k.m;
  for (const p of w.fit?.panels ?? []) {
    if (!p.win) continue;
    const y0 = p.base + p.win.sill, y1 = y0 + p.win.h, s0 = p.a, s1 = p.a + p.n * p.bw;
    const [a, b] = ends(k, w, 0.06);
    const openL = s0 < 0.3, openR = s1 > e.len - 0.3;
    const l = openL ? a : s0 - 0.06, r = openR ? b : s1 + 0.06;
    flat(k, STONE, e, l, r, y0 - 0.1, y0, 0.06);
    if (!k.lod) { slab(k, e, l, r, y0, 0, 0.06, 1); slab(k, e, l, r, y0 - 0.1, 0, 0.06, -1); }
    for (let i = 0; i <= p.n; i++) {
      const s = s0 + i * p.bw;
      const u = i === 0 ? (openL ? -0.05 * (a < 0 ? 1 : 0) : s - 0.06) : s - 0.08;
      const v = i === p.n ? (openR ? e.len + (b > e.len ? 0.05 : 0) : s + 0.06) : s + 0.08;
      if (k.lod) { if (i > 0 && i < p.n) flat(k, FRAME, e, u, v, y0, y1, 0.04); continue; }
      flat(k, FRAME, e, u, v, y0, y1, 0.05);
      if (i > 0 || !openL) cheek(k, e, u, y0, y1, -0.16, 0.05, -1);
      if (i < p.n || !openR) cheek(k, e, v, y0, y1, -0.16, 0.05, 1);
    }
    if (!k.lod) { m.paint(FRAME).relief(e, s0, s1, y0, y0 + 0.06, 0.04, true); flat(k, FRAME, e, s0, s1, y1 - 0.06, y1, 0.04); }
  }
}

const TONES = [0xeac49a, 0x74402f, 0xe2b88e, 0x844a38, 0xd8744a, 0xeed0aa, 0x6a3c2e, 0xc86a44];
const BW = 1.6256 / 8, BH = 1.6256 / 24;
function mottle(k: MassSite, w: Wall, share: number, door?: Door) {
  const e = w.e, base = k.model.base, rs = runs(w), m = k.m.paint(w.style.wall, 0, k.gr);
  const r1 = Math.floor((back(w) ? 4.0 : HEAD) / BH), cols = Math.ceil(e.len / BW);
  for (let r = 2; r < r1; r++) {
    const v = r * BH, off = (r & 1) * BW / 2;
    for (let c = 0; c < cols; c++) {
      const h = hash(w.i * 977 + c, r);
      if (h > share) continue;
      const n = h < share * 0.3 ? 2 : 1, a = c * BW + off, b = Math.min(e.len, a + n * BW);
      c += n - 1;
      if (b - a < 0.08) continue;
      if (v + BH > SILL - 0.1 && rs.some(([p, q]) => b > p - 0.12 && a < q + 0.12)) continue;
      if (door && b > door.s - door.w / 2 - 0.16 && a < door.s + door.w / 2 + 0.16 && v < SILL) continue;
      m.col = TONES[Math.floor(hash(c, r + w.i * 131) * TONES.length)];
      m.wall(e, a, b, base + v, base + v + BH, a, v, 0.01);
    }
  }
}

function sconce(k: MassSite, e: Edge, s: number, y: number) {
  k.m.paint(FRAME).ebox(e, s - 0.12, s + 0.12, y - 0.03, y + 0.39, 0, 0.27);
  flat(k, LAMP, e, s - 0.07, s + 0.07, y + 0.05, y + 0.3, 0.28);
  flat(k, FRAME, e, s - 0.012, s + 0.012, y + 0.05, y + 0.3, 0.285);
}

function entrance(k: MassSite, w: Wall, d: Door) {
  const e = w.e, m = k.m, a = d.s - d.w / 2, b = d.s + d.w / 2, y = d.ground + d.rise, t = y + d.h, top = k.model.base + SILL - 0.1;
  const [l, r] = d.room ?? [a - 0.15, b + 0.15], head = k.model.base + 2.24;
  const o = (d.seat ?? 0) + 0.2, cut = a + 0.82, win = { ...w.style.win, frame: FRAME.c };
  flat(k, FRAME, e, l, r, y - 0.2, head, o);
  k.pane(e, a + 0.02, cut - 0.04, y + 0.2, t - 0.04, o + 0.01, win, MODE.punched);
  k.pane(e, cut + 0.04, b - 0.02, y + 0.06, t - 0.04, o + 0.01, win, MODE.punched);
  const wall = w.style.wall;
  m.paint(paint(shade(wall.c, 0.85), wall.s));
  cheek(k, e, l + 0.005, y - 0.2, head, o, 0, 1); cheek(k, e, r - 0.005, y - 0.2, head, o, 0, -1);
  slab(k, e, l, r, head - 0.005, o, 0, -1);
  if (k.lod) return;
  const n = Math.round((r - l) / BH), sw = (r - l) / n;
  m.paint(wall, 0, k.gr);
  for (let i = 0; i < n; i++) {
    const s = l + i * sw, row = Math.floor(hash(i, 78) * 24), u = (Math.floor(hash(i, 79) * 8) + (row & 1) * 0.5) * BW, v = row * BH;
    m.col = mixc(wall.c, TONES[Math.floor(hash(i, 77) * TONES.length)], 0.6);
    const V = (q: number, yy: number, du: number, dv: number) => { const c = at(e, q, yy, 0.012); return m.v(c[0], yy, c[2], e.nx, 0, e.nz, u + du, v + dv); };
    m.q(V(s, head, 0, 0), V(s + sw, head, 0, BH), V(s + sw, top, BW, BH), V(s, top, BW, 0));
  }
  const f = o + 0.02;
  flat(k, paint(0xcfcfcf), e, a + 0.25, cut - 0.27, y + 1.3, y + 1.62, f);
  flat(k, paint(0x2f5fa8), e, a + 0.25, a + 0.4, y + 1.14, y + 1.26, f);
  const c = (cut + b) / 2;
  flat(k, paint(0xa82a30), e, c - 0.26, c + 0.26, y + 1.5, y + 1.63, f);
  flat(k, paint(0xb8b5ae), e, c - 0.24, c + 0.24, y + 1.4, y + 1.45, f);
  flat(k, paint(0xb8b5ae), e, c - 0.21, c + 0.21, y + 1.31, y + 1.35, f);
  m.paint(STEEL).ebox(e, cut - 0.16, cut - 0.12, y + 0.85, y + 1.2, o, o + 0.05, 3);
  sconce(k, e, b + 0.45, y + 1.8); sconce(k, e, a - 0.45, y + 1.8);
}

function leader(k: MassSite, e: Edge, s: number, top: number) {
  const p = at(e, s, 0, 0.2), g = k.groundY(p[0], p[2]), m = k.m.paint(DARK), o = 0.22;
  m.beam(at(e, s, top - 0.05, 1.25), at(e, s, top - 0.08, o), 0.08);
  m.beam(at(e, s, top - 0.04, o), at(e, s, g + 0.3, o), 0.08);
  m.beam(at(e, s, g + 0.32, o - 0.02), at(e, s, g + 0.12, o + 0.3), 0.08);
}

function soffit(k: MassSite, y: number) {
  const m = k.m;
  for (const { q, inner } of k.detail.roof.eaves) {
    m.paint(SOFFIT).faceTo(q.map((p): P3 => [p[0], y, p[2]]), 0, -1, 0);
    if (inner || k.lod) continue;
    const [A, B, C, D] = q, L = Math.hypot(B[0] - A[0], B[2] - A[2]);
    m.paint(DARK).faceTo([[D[0], y, D[2]], [C[0], y, C[2]], [C[0], C[1] - 0.1, C[2]], [D[0], D[1] - 0.1, D[2]]], D[0] - A[0], 0, D[2] - A[2]);
    const n = Math.floor(L / 2.6), along = Math.abs(B[0] - A[0]) > Math.abs(B[2] - A[2]);
    m.paint(LAMP);
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n, x = A[0] + (B[0] - A[0]) * t, z = A[2] + (B[2] - A[2]) * t;
      const cx = along ? x : x + Math.sign(D[0] - A[0]) * 0.7, cz = along ? z + Math.sign(D[2] - A[2]) * 0.7 : z;
      m.faceTo([[cx - 0.13, y - 0.01, cz - 0.13], [cx + 0.13, y - 0.01, cz - 0.13], [cx + 0.13, y - 0.01, cz + 0.13], [cx - 0.13, y - 0.01, cz + 0.13]], 0, -1, 0);
    }
  }
}

function dormer(k: MassSite) {
  const m = k.m, R = k.detail.roof, x0 = -1586.4, x1 = -1581.0, z0 = 1082.1, z1 = 1086.0;
  const y0 = k.model.base + 5.7, y1 = k.model.base + 5.62, foot = R.heightAt(x0, z0) - 0.3, lip = 0.3;
  const Y = (x: number) => y0 + ((x - x0) / (x1 - x0)) * (y1 - y0);
  m.paint(SLATE).faceTo([[x0, foot, z0], [x0, foot, z1], [x0, y0, z1], [x0, y0, z0]], -1, 0, 0);
  m.faceTo([[x1, foot, z0], [x1, foot, z1], [x1, y1, z1], [x1, y1, z0]], 1, 0, 0);
  for (const [z, d] of [[z0, -1], [z1, 1]]) m.faceTo([[x0, foot, z], [x1, foot, z], [x1, y1, z], [x0, y0, z]], 0, 0, d);
  const a = x0 - lip, b = z0 - lip, c = z1 + lip, T = 0.16;
  const top: P3[] = [[a, Y(a) + T, b], [x1, y1 + T, b], [x1, y1 + T, c], [a, Y(a) + T, c]];
  const low = top.map((p): P3 => [p[0], p[1] - T, p[2]]);
  m.paint(k.detail.style.roof).faceTo(top, 0, 1, 0);
  m.paint(DARK).faceTo([low[0], low[3], top[3], top[0]], -1, 0, 0);
  m.faceTo([low[1], low[2], top[2], top[1]], 1, 0, 0); m.faceTo([low[0], low[1], top[1], top[0]], 0, 0, -1); m.faceTo([low[3], low[2], top[2], top[3]], 0, 0, 1);
  if (k.lod < 2) m.faceTo(low, 0, -1, 0);
  if (!k.lod) {
    const e = edgeAB([x0, z0], [x0, z1]);
    flat(k, paint(0x232c31), e, 0.2, e.len - 0.2, y0 - 0.5, y0 - 0.08, 0.02);
  }
}

function vents(k: MassSite) {
  const m = k.m, R = k.detail.roof, n = k.lod ? 6 : 10;
  for (const [x, z] of k.lod ? [[-1578.6, 1080.4]] : [[-1578.6, 1080.4], [-1575.2, 1081.0]]) {
    const y = R.heightAt(x, z) - 0.2;
    m.paint(STEEL).cyl(x, y, z, 0.15, 0.15, 0.95, n, false);
    if (!k.lod) m.cyl(x, y + 0.95, z, 0.24, 0.24, 0.14, n);
  }
  for (const [x, z] of [[-1574.6, 1086.4], [-1574.8, 1088.8]]) {
    const y = R.heightAt(x, z) - 0.3;
    m.paint(SMOKE).box(x, y, z, 0.8, 0.75, 0.8, 1, 0, 3);
    m.paint(STEEL).cyl(x, y + 0.75, z, 0.3, 0.5, 0.35, n);
  }
  const y = R.heightAt(-1578.0, 1089.8) - 0.4;
  m.paint(STEEL).box(-1578.0, y, 1089.8, 1.0, 0.85, 1.7);
}

const S0 = 5.4, S1 = 8.8, DEEP = 2.0, DECK = 1.35;
const LOGS = [0xb08a5c, 0x8f6a46, 0xc4a074, 0x7a5a3c, 0xa47a50, 0x9a8068].map((c) => paint(c));

function smoker(k: MassSite, e: Edge) {
  const m = k.m, c = at(e, (S0 + S1) / 2, 0, DEEP / 2), g = k.groundY(c[0], c[2]), n = k.lod ? 6 : 12;
  const p = at(e, S0 + 1.2, 0, 1.55), top = g + DECK + 1.35;
  m.paint(STEEL).cyl(p[0], top, p[2], 0.25, 0.25, 3.0, n, false);
  if (k.lod === 2) { m.paint(LOGS[1]).ebox(e, S0, S1, g - 0.3, g + DECK, 0, DEEP); m.paint(SMOKE).ebox(e, S0 + 0.4, S1 - 0.4, g + DECK, top, 0.4, DEEP - 0.2, 1); return; }
  m.paint(k.lod ? LOGS[3] : paint(0x3a2a1c)).ebox(e, S0 + 0.1, S1 - 0.1, g - 0.3, g + DECK, 0.1, DEEP - 0.1, 3);
  m.paint(DARK).ebox(e, S0, S1, g + DECK, g + DECK + 0.12, 0, DEEP);
  m.paint(SMOKE).ebox(e, S0 + 0.4, S1 - 0.4, g + DECK + 0.12, top, 0.4, DEEP - 0.2, 1);
  m.paint(STEEL).cyl(p[0], top + 3.0, p[2], 0.25, 0.4, 0.15, n, false);
  m.cyl(p[0], top + 3.15, p[2], 0.4, 0.4, 0.4, n, !k.lod);
  if (k.lod) return;
  m.box(p[0], top, p[2], 0.7, 0.3, 0.7, e.tx, e.tz);
  flat(k, DARK, e, S0 + 1.9, S1 - 0.7, g + DECK + 0.35, top - 0.25, DEEP - 0.19);
  flat(k, STEEL, e, S1 - 0.95, S1 - 0.85, g + DECK + 0.7, g + DECK + 0.9, DEEP - 0.18);
  const side = (s: number, d: number) => (d > 0 ? edgeAB(pt2(e, s, DEEP - 0.1), pt2(e, s, 0.1)) : edgeAB(pt2(e, s, 0.1), pt2(e, s, DEEP - 0.1)));
  const faces: [Edge, number, number, number][] = [[e, S0 + 0.1, S1 - 0.1, DEEP - 0.09], [side(S0 + 0.1, -1), 0, DEEP - 0.2, 0.01], [side(S1 - 0.1, 1), 0, DEEP - 0.2, 0.01]];
  faces.forEach(([f, a, b, o], j) => {
    const nc = Math.round((b - a) / 0.3), nr = 7, y0 = g + 0.06, y1 = g + DECK;
    const node = (c: number, r: number): [number, number] => {
      const id = j * 100 + c, jx = c > 0 && c < nc ? (hash(id, r) - 0.5) * 0.8 : 0, jy = r > 0 && r < nr ? (hash(id, r + 30) - 0.5) * 0.55 : 0;
      return [a + ((b - a) * (c + jx)) / nc, y0 + ((y1 - y0) * (r + jy)) / nr];
    };
    const piece = (q: [number, number][], id: number) => {
      const cx = q.reduce((s, v) => s + v[0], 0) / q.length, cy = q.reduce((s, v) => s + v[1], 0) / q.length;
      const sh = 0.8 + 0.14 * hash(id, 91), lift = o + 0.04 * hash(id, 92);
      m.paint(LOGS[Math.floor(hash(id, 93) * LOGS.length)]).faceTo(q.map(([u, v]) => at(f, cx + (u - cx) * sh, cy + (v - cy) * sh, lift)), f.nx, 0, f.nz);
    };
    for (let r = 0; r < nr; r++) for (let c = 0; c < nc; c++) {
      const id = j * 1000 + r * 50 + c * 2, h = hash(id, 90);
      const A = node(c, r), B = node(c + 1, r), C = node(c + 1, r + 1), D = node(c, r + 1);
      if (h < 0.38) { piece([A, B, C], id); piece([A, C, D], id + 1); }
      else if (h < 0.76) { piece([A, B, D], id); piece([B, C, D], id + 1); }
      else piece([A, B, C, D], id);
    }
  });
  m.paint(FRAME);
  for (let s = S0 + 0.1; s < S1; s += 0.3) flat(k, FRAME, e, s, s + 0.035, g, g + DECK, DEEP - 0.03);
  for (let o = 0.2; o < DEEP; o += 0.3) for (const [s, f] of [[S0 + 0.03, -1], [S1 - 0.03, 1]]) m.faceTo([at(e, s, g, o), at(e, s, g, o + 0.035), at(e, s, g + DECK, o + 0.035), at(e, s, g + DECK, o)], e.tx * f, 0, e.tz * f);
  const rail = g + DECK + 0.95;
  m.ebox(e, S0, S1, rail, rail + 0.06, DEEP - 0.06, DEEP);
  for (const s of [S0, S1 - 0.06]) {
    m.ebox(e, s, s + 0.06, rail, rail + 0.06, 0, DEEP - 0.06);
    m.ebox(e, s, s + 0.06, g - 0.2, rail, DEEP - 0.06, DEEP, 3);
  }
}

function pave(k: MassSite, c: Surf, x0: number, z0: number, x1: number, z1: number, lift: number) {
  const m = k.m.paint(c), P = (x: number, z: number, d = 0): P3 => [x, k.groundY(x, z) + lift - d, z];
  const st = k.lod ? 20 : 5, nx = Math.ceil((x1 - x0) / st), nz = Math.ceil((z1 - z0) / st);
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
    const a = x0 + ((x1 - x0) * i) / nx, b = x0 + ((x1 - x0) * (i + 1)) / nx, p = z0 + ((z1 - z0) * j) / nz, q = z0 + ((z1 - z0) * (j + 1)) / nz;
    m.faceTo([P(a, p), P(b, p), P(b, q), P(a, q)], 0, 1, 0);
  }
  if (k.lod) return;
  const ring: XZ[] = [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];
  ring.forEach((A, i) => { const B = ring[(i + 1) % 4]; m.faceTo([P(A[0], A[1], 0.5), P(B[0], B[1], 0.5), P(B[0], B[1]), P(A[0], A[1])], (A[0] + B[0]) / 2 - (x0 + x1) / 2, 0, (A[1] + B[1]) / 2 - (z0 + z1) / 2); });
}

function shrub(k: MassSite, x: number, z: number, r: number, h: number, i: number) {
  const m = k.m, y = k.groundY(x, z), n = 7, rings = [[0.75, 0], [1, 0.4], [0.85, 0.78], [0.4, 1]], tone = [0x4a6630, 0x55703a, 0x435e2e][i % 3];
  m.paint(paint(tone, SURF.foliage));
  const s = m.nv;
  rings.forEach(([q, t], j) => {
    m.col = shade(tone, 0.6 + 0.5 * t);
    for (let a = 0; a <= n; a++) {
      const c = a % n, ang = (-a / n) * Math.PI * 2, cx = Math.cos(ang), cz = Math.sin(ang), w = r * q * (0.86 + 0.28 * hash(i * 31 + c, j));
      const up = t * 0.9, l = Math.hypot(1 - t * 0.6, up);
      m.v(x + cx * w, y + h * t, z + cz * w, (cx * (1 - t * 0.6)) / l, up / l, (cz * (1 - t * 0.6)) / l, (a / n) * 6.283 * r, h * t);
    }
  });
  const N = n + 1;
  for (let j = 0; j < rings.length - 1; j++) for (let a = 0; a < n; a++) { const v = s + j * N + a; m.q(v, v + N, v + N + 1, v + 1); }
  const c = m.v(x, y + h * 1.04, z, 0, 1, 0, 0, 0);
  for (let a = 0; a < n; a++) m.tri(c, s + 3 * N + a, s + 3 * N + a + 1);
}

function lot(k: MassSite) {
  const m = k.m, col = paint(0x62615e, SURF.concrete);
  m.paint(col);
  const grid = (xs: number[], zs: number[], Y: (x: number, z: number) => number, skip?: (x: number, z: number, r: number) => boolean) => {
    const i0 = m.nv, n = xs.length;
    for (const z of zs) for (const x of xs) m.v(x, Y(x, z), z, 0, 1, 0, x, z);
    for (let j = 0; j < zs.length - 1; j++) for (let i = 0; i < n - 1; i++) {
      if (skip && skip((xs[i] + xs[i + 1]) / 2, (zs[j] + zs[j + 1]) / 2, Math.hypot(xs[i + 1] - xs[i], zs[j + 1] - zs[j]) / 2)) continue;
      const a = i0 + j * n + i; m.q(a, a + n, a + n + 1, a + 1);
    }
  };
  const span = (a: number, b: number, st: number) => { const n = Math.max(1, Math.round((b - a) / st)); return Array.from({ length: n + 1 }, (_, i) => a + ((b - a) * i) / n); };
  const level = (up: number) => (x: number, z: number) => k.groundY(x, z) + up;
  grid(span(-1590.6, -1583.3, 4), [1090.6, 1092.65], level(0.08));
  grid([-1571.7, -1570.0], span(1075, 1092.0, k.lod ? 20 : 2), level(0.09));
  if (k.lod) {
    grid(span(-1583.3, -1570.2, 10), span(1092.0, 1109.4, 10), level(0.1));
    grid([-1590.6, -1583.3], [1099.6, 1109.4], level(0.1));
    return;
  }
  const drive = (x: number, z: number) => Math.hypot(Math.max(0, x + 1579.5), z - 1096.1) - 3.3;
  const south = (x: number, z: number) => {
    const edge = 1109.4 + (x + 1596.1) * 0.0073, cx = -1572.5, cz = 1107.5;
    return x > cx && z > cz ? Math.min(edge - z, 2.07 - Math.hypot(x - cx, z - cz)) : edge - z;
  };
  const east = (x: number) => -1570.45 - x;
  const curbed = (x: number, z: number) => Math.max(0, Math.min(1, ((z < 1096 ? -1577.6 : -1578.7) - x) / (z < 1096 ? 1.2 : 0.3)));
  const T = (x: number, z: number) => {
    const qx = Math.min(x, -1570.7), qz = Math.min(z, x > -1573 ? 1107.3 : 1108.9);
    if (qx < -1575.9 && qz > 1092.3 && qz < 1100) {
      const a = k.groundY(qx, 1092.3), b = k.groundY(qx, 1100);
      return a + ((b - a) * (qz - 1092.3)) / 7.7;
    }
    return k.groundY(qx, qz);
  };
  const base = 0.06, bank = (d: number) => (d < 0.1 ? 0.01 : Math.max(base, 0.185 - Math.max(0, d - 0.2) * 0.11));
  const tuck = (d: number) => Math.max(0.01, Math.min(base, 0.03 + d * 0.05));
  const Y = (x: number, z: number) => {
    const d = drive(x, z), c = curbed(x, z);
    return T(x, z) + tuck(east(x)) + (c * bank(d) + (1 - c) * tuck(d) - base) + (bank(south(x, z)) - base);
  };
  const xs = [-1590.6, -1587, -1583.3, -1581, -1579.0, -1578.7, -1577.8, -1576.7, -1576.0, -1575.4, -1573.5, -1572.5, -1571.8, -1571.2, -1570.8, -1570.4, -1570.0];
  const zs = [1092.0, 1092.6, 1092.75, 1093.4, 1094.2, 1095.1, 1096.1, 1097.1, 1098.0, 1098.8, 1099.45, 1099.6, 1100.2, 1100.8, 1103.5, 1106.5, 1108.1, 1108.7, 1109.1, 1109.35];
  grid(xs, zs, Y, (x, z, r) => (x < -1583.3 && z < 1099.6) || (x < -1579 && z < 1099.6 && z > 1092.75) || drive(x, z) < -r);
  for (const [x, z0, z1] of [[-1590.6, 1099.6, 1109.35], [-1583.3, 1092.0, 1092.75]]) for (let j = zs.indexOf(z0); zs[j] < z1; j++) {
    const p = zs[j], q = zs[j + 1];
    m.faceTo([[x, Y(x, p) - 0.3, p], [x, Y(x, q) - 0.3, q], [x, Y(x, q), q], [x, Y(x, p), p]], -1, 0, 0);
  }
  m.paint(paint(0xc8c6be));
  const P = (x: number, z: number): P3 => [x, Y(x, z) + 0.015, z];
  for (let x = -1589.5; x < -1572; x += 2.7) for (const [z0, z1] of [[1104.6, 1108.1], [1108.1, 1109.2]])
    m.faceTo([P(x, z0), P(x + 0.12, z0), P(x + 0.12, z1), P(x, z1)], 0, 1, 0);
}

function grounds(k: MassSite) {
  lot(k);
  const W = (x: number, z: number, up: number): P3 => [x, k.groundY(-1589.3, z) + up, z];
  for (const [z0, z1] of [[1079.4, 1083.7], [1083.7, 1088.0]]) k.m.paint(CONCRETE).faceTo([W(-1589.3, z0, 0.09), W(-1589.3, z1, 0.09), W(-1590.22, z1, 0.18), W(-1590.22, z0, 0.18)], 0, 1, 0);
  for (const [z, d] of [[1079.4, -1], [1088.0, 1]]) k.m.faceTo([W(-1589.3, z, -0.2), W(-1590.22, z, -0.2), W(-1590.22, z, 0.18), W(-1589.3, z, 0.09)], 0, 0, d);
  pave(k, CONCRETE, -1589.3, 1079.4, -1588.4, 1088.0, 0.09);
  pave(k, GRAVEL, -1585.3, 1074.8, -1583.3, 1079.7, 0.07);
  pave(k, GRAVEL, -1590.4, 1088.0, -1588.4, 1090.6, 0.07);
  pave(k, GRAVEL, -1588.4, 1088.4, -1583.3, 1090.6, 0.07);
  const S: [number, number, number, number][] = [[-1584.2, 1076.2, 0.8, 1.0], [-1584.3, 1077.9, 0.8, 1.05],
    [-1589.3, 1089.4, 0.8, 1.0], [-1587.5, 1089.4, 0.85, 1.05]];
  if (!k.lod) S.forEach(([x, z, r, h], i) => shrub(k, x, z, r, h, i));
}

export default {
  id: 'osm:way/332100544',
  keepCorrections: true,
  arrange(_city, model) {
    for (const d of model.detail ?? []) for (const w of d.walls) {
      if (w.ring || w.taken.length) continue;
      (w.fit ??= { cuts: [], panels: [], balconies: [], shades: [], crests: [], portals: [], dormers: [], bows: [], bands: [], crossings: [] })
        .bands.push({ s0: 0, s1: 0, y0: model.base + HEAD, y1: model.base + HEAD, depth: 0.4, surf: NAVY });
    }
  },
  draw(k) {
    const edge = k.detail.roof.eaves.find((v) => !v.inner);
    const y = edge ? edge.q[3][1] - 0.23 : k.mass.y1;
    for (const w of k.detail.walls) {
      if (w.ring) continue;
      const e = w.e;
      frieze(k, w, y);
      if (kitchen(w)) smoker(k, e);
      if (k.lod === 2 || w.taken.length) continue;
      band(k, w);
      const d = k.doors.find((q) => q.wall === w);
      if (d) entrance(k, w, d);
      if (k.lod) continue;
      const lot = e.a[0] < -1583 && (e.nx < -0.9 || e.nz < -0.9);
      mottle(k, w, d ? 0.2 : lot ? 0.11 : back(w) ? 0.06 : 0.08, d);
      if (d) { leader(k, e, 0.14, y); leader(k, e, e.len - 0.14, y); }
      else if (e.nx > 0.9) { leader(k, e, 0.2, y); leader(k, e, e.len - 0.2, y); }
      else if (kitchen(w)) leader(k, e, 0.2, y);
    }
    dormer(k);
    if (k.lod < 2) { soffit(k, y); vents(k); grounds(k); }
  },
  collide(k) {
    for (const w of k.detail.walls) if (kitchen(w)) {
      const c = at(w.e, (S0 + S1) / 2, 0, DEEP / 2), g = k.groundY(c[0], c[2]);
      k.m.ebox(w.e, S0, S1, g - 0.3, g + DECK + 1.35, 0, DEEP, 1);
    }
  },
} satisfies Site;
