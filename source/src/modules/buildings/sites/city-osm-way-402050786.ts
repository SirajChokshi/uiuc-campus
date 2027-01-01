import { SURF, at, shade, MODE, type City, type Edge, type MassSite, type MeshBuf, type Model, type Reg, type Site, type Surf, type Wall, type Win } from './_api.ts';
import * as D from './_city-0-kit.ts';

const surf = (s: number, c: number): Surf => ({ s, c });
const flat = (m: MeshBuf, e: Edge, a: number, b: number, y0: number, y1: number, o: number) => m.wall(e, a, b, y0, y1, a, y0, o);
function cheek(m: MeshBuf, e: Edge, s: number, y0: number, y1: number, o0: number, o1: number, k: number) {
  m.faceTo([at(e, s, y0, o0), at(e, s, y0, o1), at(e, s, y1, o1), at(e, s, y1, o0)], e.tx * k, 0, e.tz * k);
}
function lid(m: MeshBuf, e: Edge, a: number, b: number, y: number, o0: number, o1: number, k: number) {
  m.faceTo([at(e, a, y, o0), at(e, b, y, o0), at(e, b, y, o1), at(e, a, y, o1)], 0, k, 0);
}
function blk(m: MeshBuf, e: Edge, a: number, b: number, y0: number, y1: number, o0: number, o1: number, under = true) {
  flat(m, e, a, b, y0, y1, o1); cheek(m, e, a, y0, y1, o0, o1, -1); cheek(m, e, b, y0, y1, o0, o1, 1);
  lid(m, e, a, b, y1, o0, o1, 1); if (under) lid(m, e, a, b, y0, o0, o1, -1);
}
const facing = (k: MassSite, nx: number, nz: number) => k.detail.walls.filter((w) => !w.ring && w.e.nx * nx + w.e.nz * nz > 0.8).sort((a, b) => b.e.len - a.e.len)[0];
function glazier(city: City, w: Wall, a: number, b: number, y0: number, y1: number, wall: Surf, like: Win = w.style.win) {
  const fit = (w.fit ??= { cuts: [], panels: [], balconies: [], shades: [], crests: [], portals: [], dormers: [], bows: [], bands: [], crossings: [] });
  fit.cuts.push({ s0: a, s1: b, y0, y1, coat: { ...wall }, blank: true });
  return (c: number, y: number, ww: number, h: number, o: Partial<Win> = {}, clad: Surf = wall) => {
    const g = 0.06, win: Win = { ...like, mode: MODE.punched, floorH: h + 2 * g, w: ww, h, sill: g, recess: 0.15, deep: true, cols: 1, rows: 2, barred: true, trimBits: 0, frameW: 0.06, group: 1, band: 0, fit: 1, uneven: 0, ...o };
    delete win.lift; delete win.slab; delete win.splay; delete win.keep;
    const s0 = c - ww / 2 - g, s1 = c + ww / 2 + g, f = y - g, t = f + win.floorH;
    fit.panels.push({ src: {}, index: fit.panels.length * 3 + w.i, s0, s1, y0: f, y1: t, wall: { ...clad }, depth: 0, win, id: city.addStyle(win), rows: 1, n: 1, bw: s1 - s0, a: s0, base: f, pattern: 'punched', blank: false });
    fit.cuts.push({ s0, s1, y0: f, y1: t });
  };
}
const wallOf = (ws: Wall[], nx: number, nz: number) => ws.filter((w) => !w.ring && w.e.nx * nx + w.e.nz * nz > 0.8).sort((a, b) => b.e.len - a.e.len)[0];
function teeth(m: MeshBuf, e: Edge, a: number, b: number, y0: number, y1: number, step: number, w: number, d: number, o = 0) {
  const n = Math.max(1, Math.round((b - a) / step));
  for (let i = 0; i < n; i++) { const c = a + ((i + 0.5) * (b - a)) / n; blk(m, e, c - w / 2, c + w / 2, y0, y1, o, o + d); }
}
function rel(k: MassSite, e: Edge, c: Surf, a: number, b: number, y0: number, y1: number, d: number, keep = false) {
  if (b - a < 0.005 || y1 - y0 < 0.005 || (k.lod > 1 && !keep)) return;
  k.m.paint(c);
  if (k.lod) flat(k.m, e, a, b, y0, y1, d); else blk(k.m, e, a, b, y0, y1, 0, d);
}
function carve(k: MassSite, e: Edge, text: string, s: number, y: number, o: number, w: number, h: number, fg: number, bg: number) {
  if (k.lod === 0) k.signs.push({ text, p: at(e, s, y, o), nx: e.nx, nz: e.nz, w, h, fg, bg, serif: true, lit: false });
}
function bars(k: MassSite, w: Wall, a: number, b: number, y0: number, y1: number, c: number, across: number[], up: number[] = [], t = 0.045) {
  if (k.lod > 1) return;
  const p = w.fit?.panels.find((q) => q.win && (a + b) / 2 > q.s0 && (a + b) / 2 < q.s1 && (y0 + y1) / 2 > q.y0 && (y0 + y1) / 2 < q.y1);
  const o = (p?.win && k.m.facade ? k.m.facade.seat(p.win) : 0) + 0.025;
  k.m.paint(surf(SURF.plain, c));
  for (const f of across) { const y = y0 + (y1 - y0) * f; flat(k.m, w.e, a, b, y - t, y + t, o); }
  for (const f of up) { const x = a + (b - a) * f; flat(k.m, w.e, x - t, x + t, y0, y1, o + 0.006); }
}

const BRICK = surf(SURF.brick, 0xa65a42), DARK = surf(SURF.brick, 0x8a4a38), CUT = surf(SURF.dressed, 0xb0a898);
const ROCKS = [0xaaa294, 0xa0988b, 0xb3ab9d, 0xa69e91].map((c) => surf(SURF.stone, c));
const O = { frame: 0x2e2622, trim: 0x2e2622, rows: 1 }, UPW2 = { ...O, recess: 0.2 };
const LOW = 0.95, HEAD = 3.5, UP = 5.4, UPH = 2.4, BAND = 0.5, SILLH = 0.2, SHOP = 7.25;
const NX = -0.4, NZ = 0.916, BAY = 3.7;
const ups = (L: number) => [BAY + 1.1, L - BAY - 1.1];
const UPW = 1.6, WAYW = 1.6;

const faces = (ws: Wall[]) => ws.filter((w) => w.e.len > 0.8 && w.e.nx * NX + w.e.nz * NZ > 0.3);
const sash = (e: Edge) => (e.len > 1.6 ? 1.35 : 0.68);

function arrange(city: City, model: Model, reg: Reg) {
  const y = model.base, w = wallOf(model.detail![0].walls, NX, NZ);
  if (!w) return;
  D.prepare(city, model, reg, { doors: 'none', cornice: true, bands: true });
  const L = w.e.len, put = glazier(city, w, 0, L, y + 4.2, y + 10, BRICK);
  for (const c of ups(L)) put(c, y + UP, UPW, UPH, UPW2);
  const low = glazier(city, w, SHOP, L, y - 0.5, y + 4.2, BRICK);
  low(ups(L)[1], y + 0.1, WAYW, HEAD - 0.1, O);
  model.masses.forEach((q, i) => {
    if (!i) return;
    for (const f of faces(model.detail![i].walls)) {
      const g = glazier(city, f, 0, f.e.len, q.grounded ? y - 0.5 : q.y0, q.y1, BRICK);
      g(f.e.len / 2, y + UP, sash(f.e), UPH, UPW2);
      if (q.grounded) g(f.e.len / 2, y + LOW, sash(f.e), HEAD - LOW, O);
    }
  });
}

const hash = (i: number) => { const v = Math.sin(i * 12.9898 + 4.1) * 43758.5453; return v - Math.floor(v); };

function stone(k: MassSite, e: Edge, a: number, b: number, y0: number, y1: number, d = 0.07) {
  const m = k.m, id = a * 7.3 + y0 * 3.1, c = ROCKS[Math.floor(hash(id) * 4)];
  if (k.lod || b - a < 0.2 || y1 - y0 < 0.15) { rel(k, e, c, a, b, y0, y1, d); return; }
  m.paint(c);
  cheek(m, e, a, y0, y1, 0, d, -1); cheek(m, e, b, y0, y1, 0, d, 1); lid(m, e, a, b, y1, 0, d, 1); lid(m, e, a, b, y0, 0, d, -1);
  const n = Math.max(1, Math.round((b - a) / 0.4)), j = Math.min(0.06, (y1 - y0) * 0.22);
  const I = (i: number, top: number) => at(e, a + j + ((b - a - 2 * j) * i) / n + (hash(id + i + top * 9) - 0.5) * 0.06, top ? y1 - j - hash(id + i * 3) * j : y0 + j + hash(id + i * 5) * j, d + 0.025 + hash(id + i * 11 + top) * 0.03);
  const Q = (i: number, top: number) => at(e, a + ((b - a) * i) / n, top ? y1 : y0, d);
  for (let i = 0; i < n; i++) {
    m.paint(c); m.faceTo([I(i, 0), I(i + 1, 0), I(i + 1, 1), I(i, 1)], e.nx, 0, e.nz);
    m.paint(surf(c.s, shade(c.c, 0.9)));
    m.faceTo([Q(i, 0), Q(i + 1, 0), I(i + 1, 0), I(i, 0)], e.nx, 0, e.nz);
    m.faceTo([I(i, 1), I(i + 1, 1), Q(i + 1, 1), Q(i, 1)], e.nx, 0, e.nz);
  }
  m.faceTo([Q(0, 0), I(0, 0), I(0, 1), Q(0, 1)], e.nx, 0, e.nz);
  m.faceTo([I(n, 0), Q(n, 0), Q(n, 1), I(n, 1)], e.nx, 0, e.nz);
}

function rock(k: MassSite, e: Edge, a: number, b: number, y0: number, h: number, d = 0.07) {
  if (b - a < 0.05) return;
  if (k.lod) { rel(k, e, ROCKS[0], a, b, y0, y0 + h, d, true); return; }
  const n = Math.max(1, Math.round((b - a) / 1.1)), l = (b - a) / n;
  for (let i = 0; i < n; i++) stone(k, e, a + i * l, a + (i + 1) * l, y0, y0 + h, d);
}

function corbels(k: MassSite, e: Edge, a: number, b: number) {
  const y = k.model.base + 8.62;
  rel(k, e, DARK, a, b, y, y + 0.1, 0.06);
  rel(k, e, BRICK, a, b, y + 0.5, y + 0.6, 0.1);
  rel(k, e, BRICK, a, b, y + 0.6, y + 0.72, 0.15);
  if (k.lod) rel(k, e, DARK, a, b, y + 0.36, y + 0.5, 0.06);
  else { k.m.paint(BRICK); teeth(k.m, e, a, b, y + 0.36, y + 0.5, 0.22, 0.11, 0.07); }
}

function bay(k: MassSite) {
  const y = k.model.base, low = k.mass.grounded, fs = faces(k.detail.walls);
  for (const f of fs) {
    const e = f.e, L = e.len, c = L / 2, hw = sash(e) / 2, x = 0.04;
    bars(k, f, c - hw, c + hw, y + UP, y + UP + UPH, O.frame, [0.74]);
    rock(k, e, -x, L + x, y + UP + UPH, BAND);
    rock(k, e, -x, L + x, y + UP - SILLH, SILLH);
    for (const [p, q] of [[-x, c - hw], [c + hw, L + x]]) {
      stone(k, e, p, q, y + UP + UPH - 0.85, y + UP + UPH - 0.55);
      for (let i = 0; i < 3; i++) {
        const q3 = (UP - SILLH - HEAD - BAND) / 3, y0 = y + HEAD + BAND + i * q3;
        if (y0 < k.mass.y0 - 0.01) continue;
        const inset = i % 2 ? 0.06 : 0;
        stone(k, e, p === -x ? p : p + inset, p === -x ? q - inset : q, y0, y0 + q3, 0.06);
      }
      if (low) stone(k, e, p, q, y + HEAD - 1.0, y + HEAD - 0.7);
    }
    if (low) {
      rock(k, e, -x, L + x, y + HEAD, BAND);
      rock(k, e, -x, L + x, y + LOW - SILLH, SILLH);
    } else rock(k, e, -x, L + x, k.mass.y0, 0.4, 0.08);
    corbels(k, e, -x, L + x);
    rock(k, e, -x, L + x, k.mass.y1 - 0.14, 0.18, 0.05);
  }
}

function draw(k: MassSite) {
  if (k.index) { bay(k); return; }
  const w = facing(k, NX, NZ);
  if (!w) return;
  const y = k.model.base, e = w.e, L = e.len, c = L / 2, a = BAY, b = L - BAY, [u0, u1] = ups(L), T = 1.25, N = 0.9;
  rock(k, e, a, b, y + UP + UPH, BAND);
  rock(k, e, a, c - T, y + UP - SILLH, SILLH); rock(k, e, c + T, b, y + UP - SILLH, SILLH);
  for (const u of [u0, u1]) bars(k, w, u - UPW / 2, u + UPW / 2, y + UP, y + UP + UPH, O.frame, [0.74], [0.5]);
  const mid = y + UP + UPH - 0.85;
  rock(k, e, u0 + UPW / 2, u1 - UPW / 2, mid, 0.28);
  rock(k, e, a, u0 - UPW / 2, mid, 0.28); rock(k, e, u1 + UPW / 2, b, mid, 0.28);
  rock(k, e, 0, b, y + HEAD + 0.08, BAND - 0.08, 0.14);
  bars(k, w, u1 - WAYW / 2, u1 + WAYW / 2, y + 0.1, y + HEAD, O.frame, [0.74], [0.5]);
  for (const [p, q] of [[SHOP, u1 - WAYW / 2], [u1 + WAYW / 2, b]]) {
    rock(k, e, p, q, y + HEAD - 1.0, 0.3); rock(k, e, p, q, y + LOW - SILLH, SILLH);
  }
  const t1 = mid - 0.3, t0 = t1 - 0.62, lo = y + HEAD + BAND;
  rel(k, e, DARK, c - N, c + N, lo, t0 - 0.3, 0.01);
  rel(k, e, BRICK, c - N - 0.15, c - N, lo, y + UP - SILLH, 0.08); rel(k, e, BRICK, c + N, c + N + 0.15, lo, y + UP - SILLH, 0.08);
  rel(k, e, CUT, c - T, c + T, t0, t1, 0.1, true);
  rel(k, e, CUT, c - T, c - N, y + UP - SILLH, t0, 0.1, true); rel(k, e, CUT, c + N, c + T, y + UP - SILLH, t0, 0.1, true);
  rel(k, e, CUT, c - N, c + N, t0 - 0.3, t0, 0.1, true);
  rock(k, e, c - T - 0.08, c + T + 0.08, t1, 0.14, 0.16);
  carve(k, e, 'STEPHENS', c, (t0 + t1) / 2, 0.12, 2.35, 0.5, 0x4e4942, CUT.c);
  corbels(k, e, a, b);
  rock(k, e, a, b, k.top - 0.14, 0.18, 0.05);
}

export default { id: 'osm:way/402050786', arrange, draw } satisfies Site;
