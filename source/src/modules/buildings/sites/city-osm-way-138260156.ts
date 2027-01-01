
import { MODE, SURF, at, type Edge, type MassSite, type P3, type Site, type Surf, type Wall, type Win } from './_api.ts';

const MAIN = 0, NORTH = 1, SOUTH = 2, BLADE = 3, BAY = 4;
const XW = -1081.5, XE = -1036.0, EW = -1081.2, EE = -1037.2;
const ZN = 1468.2, Z1 = 1480.8, Z2 = 1535.6, ZS = 1548.0;
const G0 = 1.1;
const SOFF = 8.42, DECK = 9.6, END = 10.2, CREST = 13.7, HIP = 13.5, OV = 1.4, CW = -1077.0, CE = -1041.4;
const B0 = 1492.3, B1 = 1493.6, T0 = 1492.1, T1 = 1496.8;
const BX0 = -1084.3, BX1 = -1075.5, BLOW = 13.3, BHIGH = 15.5;
const THICK = 0.3;
const RAKE = 1.2, IN = 1.2, SET = 4;

const ROOF: Surf = { s: SURF.seam, c: 0x56667c };
const TRIMC: Surf = { s: SURF.plain, c: 0xb9bec2 };
const SOFFIT: Surf = { s: SURF.plain, c: 0x9a9890 };
const BACK: Surf = { s: SURF.panel, c: 0x8d9296 };
const POST: Surf = { s: SURF.plain, c: 0x5f666c };
const STONE: Surf = { s: SURF.dressed, c: 0xe2ded4 };
const FRAME: Surf = { s: SURF.plain, c: 0xd4d7d8 };
const SASH: Surf = { s: SURF.plain, c: 0x8e9498 };
const COURSE: Surf = { s: SURF.brick, c: 0x8a3f2c };
const GLASS = 0x4a78a0;
const OPEN_SKY = 40, LOW_SKY = 9;

function plane(k: MassSite, pts: P3[], dx: number, dz: number) {
  const m = k.m, s = m.nv;
  m.paint(ROOF).faceTo(pts, dx, 1, dz);
  if (m.nv === s) return;
  let lo = Infinity;
  for (let i = s; i < m.nv; i++) lo = Math.min(lo, m.f[i * 10 + 7]);
  for (let i = s; i < m.nv; i++) { m.f[i * 10 + 6] *= 0.75; m.f[i * 10 + 7] = (m.f[i * 10 + 7] - lo) * 0.75 + 0.6; }
}

function slope(k: MassSite, xw: number, xc: number, z0: number, z1: number, open0: boolean, open1: boolean) {
  const m = k.m, y = k.model.base, d = Math.sign(xw - xc), xe = xw + d * OV;
  const ys = y + SOFF, ye = ys + 0.28, yc = y + CREST, yd = y + DECK;
  const H = (x: number) => ye + ((yc - ye) * (x - xe)) / (xc - xe);
  const top: P3[] = [[xe, ye, z0], [xe, ye, z1], [xc, yc, z1], [xc, yc, z0]];
  const b0 = open0 ? z0 + SET : z0, b1 = open1 ? z1 - SET : z1;
  const back: P3[] = [[xc, yd, b0], [xc, yd, b1], [xc, yc, b1], [xc, yc, b0]];
  const xk = xe + ((xc - xe) * (yd + THICK - ye)) / (yc - ye);
  const under: P3[] = [[xk, yd, z0], [xk, yd, z1], [xc, yc - THICK, z1], [xc, yc - THICK, z0]];
  if (k.col) { m.faceTo(top, d, 1, 0); m.faceTo(under, -d, -1, 0); m.faceTo(back, -d, 0, 0); return; }
  plane(k, top, d, 0);
  m.paint(BACK).faceTo(back, -d, 0, 0);
  m.paint(TRIMC).faceTo([[xe, ys, z0], [xe, ys, z1], top[1], top[0]], d, 0, 0);
  m.paint(SOFFIT).faceTo([[xe, ys, z0], [xe, ys, z1], [xw, ys, z1], [xw, ys, z0]], 0, -1, 0);
  for (const [z, o] of [[z0, -1], [z1, 1]]) {
    m.paint(TRIMC).faceTo([[xe, ys, z], [xe, ye, z], [xc, yc, z], [xc, yc - THICK, z]], 0, 0, o);
    m.paint(SOFFIT).faceTo([[xe, ys, z], [xw, ys, z], [xw, H(xw) - 0.2, z]], 0, 0, o);
    m.faceTo([[xw, H(xw) - 0.2, z], [xw, yd, z], [xk, yd, z], [xk, yd + 0.1, z]], 0, 0, o);
  }
  if (k.lod > 1) return;
  m.paint(SOFFIT).faceTo(under, -d, -1, 0);
  m.faceTo(back.map((p) => [p[0], Math.min(p[1], yc - THICK), p[2]] as P3), d, 0, 0);
  m.paint(POST);
  const xp = xc + d * 0.6, hp = H(xp) - THICK + 0.05;
  for (const [o, z] of [[open0, z0 + 0.4], [open1, z1 - 0.4]] as [boolean, number][]) {
    if (!o) continue;
    m.box(xp, yd, z, 0.18, hp - yd, 0.18, 1, 0, 3);
    if (k.lod) continue;
    const xb = xc + d * 2.6;
    m.beam([xp, yd + 0.5, z], [xb, H(xb) - THICK + 0.05, z], 0.1);
  }
  if (k.lod) return;
  m.paint(TRIMC).box(xc, yc - 0.1, (z0 + z1) / 2, 0.18, 0.15, z1 - z0, 1, 0, 1);
}

function hip(k: MassSite, zo: number, zi: number) {
  const m = k.m, y = k.model.base, dz = Math.sign(zo - zi), ins = 0.45;
  const hw = CW + IN, he = CE - IN, xw = EW + ins, xe = EE - ins, z = zo - dz * ins, ci = z - dz * (hw - xw), lo = y + END + 0.1, hi = y + HIP, yf = y + END;
  const ze = zi + dz * 0.05, zr = zi + dz * RAKE;
  const A: P3 = [xw, lo, z], B: P3 = [xe, lo, z], C: P3 = [xe, lo, ze], D: P3 = [xw, lo, ze];
  const a: P3 = [hw, hi, ci], b: P3 = [he, hi, ci], c: P3 = [he, hi, zr], d: P3 = [hw, hi, zr];
  const faces: [P3[], number, number][] = [[[A, B, b, a], 0, dz], [[B, C, c, b], 1, 0], [[D, A, a, d], -1, 0]];
  const inner: [P3[], number, number][] = [
    [[[hw, yf, ci], [he, yf, ci], b, a], 0, -dz],
    [[[he, yf, ci], [he, yf, zr], c, b], -1, 0],
    [[[hw, yf, ci], [hw, yf, zr], d, a], 1, 0],
    [[[xe, yf, ze], [he, yf, zr], c, C], 0, -dz],
    [[[xw, yf, ze], [hw, yf, zr], d, D], 0, -dz],
  ];
  if (k.col) { for (const [p, nx, nz] of [...faces, ...inner]) m.faceTo(p, nx, 1, nz); return; }
  for (const [p, nx, nz] of faces) plane(k, p, nx, nz);
  m.paint(BACK);
  for (const [p, nx, nz] of inner) m.faceTo(p, nx, 0, nz);
  if (k.lod) return;
  m.paint(TRIMC);
  for (const [p, q] of [[A, a], [B, b], [a, b], [b, c], [a, d], [C, c], [D, d]]) m.beam([p[0], p[1] + 0.02, p[2]], [q[0], q[1] + 0.02, q[2]], 0.11);
}

function uncap(k: MassSite) {
  const m = k.m, y = k.mass.y1;
  const hit = (v: number) => {
    const i = v * 10, h = m.f[i + 1] - y, x = m.f[i], z = m.f[i + 2];
    return h > -0.3 && h < 0.1 && x > BX0 - 0.1 && x < BX1 + 0.1 && z > B0 - 0.1 && z < B1 + 0.1 && m.c[v * 4 + 3] !== SURF.brick;
  };
  for (let t = m.ni - 3; t >= 0 && t >= m.ni - 3000; t -= 3)
    if (hit(m.idx[t]) && hit(m.idx[t + 1]) && hit(m.idx[t + 2])) m.idx[t + 1] = m.idx[t + 2] = m.idx[t];
}

function blade(k: MassSite) {
  const m = k.m, y = k.model.base, lo = y + BLOW, hi = y + BHIGH, top = (x: number) => hi + ((lo - hi) * (x - BX0)) / (BX1 - BX0);
  const cap: P3[] = [[BX0, hi, B0], [BX0, hi, B1], [BX1, lo, B1], [BX1, lo, B0]];
  if (!k.col) uncap(k);
  m.paint(k.detail.style.wall);
  for (const { e } of k.detail.walls) {
    const h0 = top(e.a[0]), h1 = top(e.a[0] + e.tx * e.len);
    if (Math.max(h0, h1) > lo + 0.01) m.wall(e, 0, e.len, lo, h0, 0, lo - k.mass.y0, 0, Math.max(h1, lo + 0.001));
  }
  m.paint(STONE).faceTo(cap, 1, 4, 0);
  if (k.col || k.lod > 1) return;
  m.paint(COURSE);
  for (const h of [14.1, 15.0]) {
    const y0 = y + h, y1 = y0 + 0.2, x0 = BX0 + ((hi - y0) / (hi - lo)) * (BX1 - BX0), x1 = BX0 + ((hi - y1) / (hi - lo)) * (BX1 - BX0);
    for (const [z, d] of [[B0, -1], [B1, 1]]) m.faceTo([[BX0, y0, z + d * 0.02], [x0, y0, z + d * 0.02], [x1, y1, z + d * 0.02], [BX0, y1, z + d * 0.02]], 0, 0, d);
    m.faceTo([[BX0 - 0.02, y0, B0], [BX0 - 0.02, y0, B1], [BX0 - 0.02, y1, B1], [BX0 - 0.02, y1, B0]], -1, 0, 0);
  }
  if (k.lod) return;
  m.paint(STONE);
  for (const [z, d] of [[B0, -1], [B1, 1]]) m.faceTo([[BX0, top(BX0) - 0.1, z + d * 0.03], [BX1, top(BX1) - 0.1, z + d * 0.03], [BX1, top(BX1) + 0.02, z + d * 0.03], [BX0, top(BX0) + 0.02, z + d * 0.03]], 0, 0, d);
  m.faceTo([[BX0 - 0.03, hi - 0.1, B0], [BX0 - 0.03, hi - 0.1, B1], [BX0 - 0.03, hi + 0.02, B1], [BX0 - 0.03, hi + 0.02, B0]], -1, 0, 0);
}

const isRibbon = (src: { windowStyle?: string }) => src.windowStyle === 'ribbon';
const isWindow = (src: { windowStyle?: string }) => src.windowStyle === 'punched';

function sill(k: MassSite, e: Edge, a: number, b: number, y: number, h: number, d: number) {
  const m = k.m;
  m.paint(STONE).wall(e, a, b, y - h, y, a, y, d);
  if (k.lod) return;
  m.faceTo([at(e, a, y, -0.12), at(e, b, y, -0.12), at(e, b, y, d), at(e, a, y, d)], 0, 1, 0);
  m.faceTo([at(e, a, y - h, 0), at(e, b, y - h, 0), at(e, b, y - h, d), at(e, a, y - h, d)], 0, -1, 0);
  if (k.close) for (const [s, q] of [[a, -1], [b, 1]]) m.faceTo([at(e, s, y - h, 0), at(e, s, y - h, d), at(e, s, y, d), at(e, s, y, 0)], e.tx * q, 0, e.tz * q);
}

const cutAt = (w: Wall, a: number, b: number, y0: number, y1: number) =>
  w.fit!.cuts.some((c) => c.blank && c.s0 < b && c.s1 > a && c.y0 < y1 - 0.05 && c.y1 > y0 + 0.05);

function bar(k: MassSite, e: Edge, a: number, b: number, lo: number, hi: number, g: number, deep = false) {
  if (deep && k.close) k.m.relief(e, a, b, lo, hi, g + 0.05);
  else k.m.wall(e, a, b, lo, hi, a, lo, g);
}

function windows(k: MassSite) {
  if (k.lod > 1) return;
  const m = k.m, base = k.model.base;
  for (const w of k.detail.walls) for (const p of w.fit?.panels ?? []) {
    const win = p.win;
    if (!win) continue;
    const e = w.e, y0 = p.base + win.sill, y1 = y0 + win.h, seat = m.facade?.seat(win) ?? 0, g = (seat ? seat - 0.05 : 0) + 0.04;
    const A = p.a, B = p.a + p.n * p.bw;
    if (isRibbon(p.src)) {
      const lobby = p.n === 1;
      m.paint(FRAME);
      for (let i = 0; i <= p.n; i++) {
        const x = A + i * p.bw, hw = (i % 2 ? 0.11 : 0.17) + (k.lod ? 0.04 : 0);
        bar(k, e, Math.max(A, x - hw), Math.min(B, x + hw), y0, y1, g + 0.01, true);
        if (i === p.n) break;
        const t = k.lod ? 0.05 : 0.035;
        for (const f of [1 / 3, 2 / 3]) bar(k, e, x + f * p.bw - t, x + f * p.bw + t, y0, y1, g);
      }
      bar(k, e, A, B, y0, y0 + 0.12, g + 0.005); bar(k, e, A, B, y1 - 0.12, y1, g + 0.005);
      if (lobby) bar(k, e, A, B, y0 - 0.12, y0, g + 0.005);
      else sill(k, e, A - 0.04, B + 0.04, y0, 0.22, 0.1);
      continue;
    }
    if (!isWindow(p.src)) {
      if (k.lod) continue;
      m.paint(FRAME);
      const door = k.doors.find((o) => o.wall === w && o.s > A && o.s < B && o.ground < y0 + 0.5 && y0 < base + 1);
      const spans: [number, number][] = door ? [[A, door.s - door.w / 2 - 0.1], [door.s + door.w / 2 + 0.1, B]] : [[A, B]];
      for (const [a, b] of spans) {
        if (b - a < 0.2) continue;
        bar(k, e, a, a + 0.1, y0, y1, g); bar(k, e, b - 0.1, b, y0, y1, g);
        bar(k, e, a, b, y0, y0 + 0.1, g); bar(k, e, a, b, y1 - 0.1, y1, g);
        if (!door) for (let i = 1; i < p.n; i++) bar(k, e, A + i * p.bw - 0.04, A + i * p.bw + 0.04, y0, y1, g);
      }
      continue;
    }
    const low = y0 < base + G0 + 0.5;
    for (let i = 0; i < p.n; i++) {
      const a = A + (i + 0.5) * p.bw - win.w / 2, b = a + win.w;
      if (cutAt(w, a, b, y0, y1)) continue;
      sill(k, e, a - 0.1, b + 0.1, y0 + 0.02, low ? 0.16 : k.lod ? 0.24 : 0.2, 0.12);
      if (!k.close) continue;
      const f = 0.05;
      m.paint(SASH);
      bar(k, e, a, a + f, y0, y1, g); bar(k, e, b - f, b, y0, y1, g);
      bar(k, e, a + f, b - f, y0, y0 + f + 0.02, g); bar(k, e, a + f, b - f, y1 - f, y1, g);
    }
  }
}

function returns(k: MassSite) {
  const m = k.m, y = k.model.base, st = k.detail.style;
  for (const [z, o] of [[Z1, -1], [Z2, 1]]) {
    const q = (lo: number, hi: number): P3[] => [[XW, y + lo, z], [EW + 0.05, y + lo, z], [EW + 0.05, y + hi, z], [XW, y + hi, z]];
    if (k.col) { m.faceTo(q(-1, DECK), 0, 0, o); continue; }
    m.paint(st.plinth).faceTo(q(-1, st.plinthH), 0, 0, o);
    m.paint(st.wall).faceTo(q(st.plinthH, DECK), 0, 0, o);
  }
}

function roofs(k: MassSite) {
  returns(k);
  slope(k, XW, CW, Z1, B0, true, false);
  slope(k, XW, CW, B1, Z2, false, true);
  slope(k, XE, CE, Z1, T0, true, false);
  slope(k, XE, CE, T1, Z2, false, true);
}

function each(k: MassSite) {
  switch (k.mass.part) {
    case MAIN: roofs(k); break;
    case NORTH: hip(k, ZN, Z1); break;
    case SOUTH: hip(k, ZS, Z2); break;
    case BLADE: blade(k); return;
    case BAY: break;
    default: return;
  }
  if (!k.col) windows(k);
}

export default {
  id: 'osm:way/138260156',
  arrange(city, model) {
    for (const d of model.detail!) for (const w of d.walls) for (const p of w.fit?.panels ?? []) {
      if (!p.win) {
        for (const cut of w.fit!.cuts) if (cut.blank && cut.coat && Math.abs(cut.y0 - p.y0) < 0.01 && Math.abs(cut.s0 - p.s0) < 0.01) cut.coat = SOFFIT;
        continue;
      }
      const H = p.y1 - p.y0, L = p.s1 - p.s0, up = p.y0 > model.base + 3;
      const common = { floorH: H, cols: 1, rows: 1, trimBits: 0, frame: FRAME.c, frameW: 0.07, glass: GLASS, group: 1, band: 0, seed: 23, lit: Math.max(p.win.lit, 0.6), base: model.base - (up ? OPEN_SKY : LOW_SKY) };
      let win: Win;
      if (isWindow(p.src)) win = { ...p.win, ...common, frame: SASH.c, frameW: 0.045, mode: MODE.curtain, lift: -2, recess: 0.12, deep: true };
      else {
        const n = isRibbon(p.src) ? Math.max(1, Math.round(L / (p.src.bayWidth ?? 3.3))) : p.n;
        p.n = n; p.bw = L / n; p.a = p.s0;
        win = { ...p.win, ...common, mode: MODE.curtain, w: p.bw, h: H, sill: 0, recess: 0.05, lift: 0, deep: undefined };
        for (const cut of w.fit!.cuts) {
          if (!cut.blank || cut.y0 >= p.y1 - 0.05 || cut.y1 <= p.y0 + 0.05) continue;
          const door = model.doors!.find((o) => o.wall === w && o.s > cut.s0 && o.s < cut.s1 && o.s > p.s0 && o.s < p.s1);
          if (door) { cut.s0 = door.s - door.w / 2 - 0.1; cut.s1 = door.s + door.w / 2 + 0.1; cut.y1 = Math.min(cut.y1, door.ground + door.rise + door.h + 0.1); }
        }
      }
      p.rows = 1; p.base = p.y0;
      p.win = win; p.id = city.addStyle(win);
    }
  },
  draw: each,
  collide: each,
} satisfies Site;
