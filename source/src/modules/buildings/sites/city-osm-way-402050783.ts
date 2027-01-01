import { SURF, at, MODE, type City, type Edge, type MassSite, type MeshBuf, type Model, type Reg, type Site, type Surf, type Wall, type Win } from './_api.ts';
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
function rel(k: MassSite, e: Edge, c: Surf, a: number, b: number, y0: number, y1: number, d: number, keep = false) {
  if (b - a < 0.005 || y1 - y0 < 0.005 || (k.lod > 1 && !keep)) return;
  k.m.paint(c);
  if (k.lod) flat(k.m, e, a, b, y0, y1, d); else blk(k.m, e, a, b, y0, y1, 0, d);
}
function row(w: Wall, put: (c: number, y: number, ww: number, h: number, o?: Partial<Win>) => void, c: number, y: number, n: number, ww: number, h: number, gap: number, o: Partial<Win> = {}) {
  const all = n * ww + (n - 1) * gap, a = c - all / 2;
  for (let i = 0; i < n; i++) put(a + ww / 2 + i * (ww + gap), y, ww, h, o);
  return D.opening(w, a, a + all, y, y + h);
}
function bars(k: MassSite, w: Wall, a: number, b: number, y0: number, y1: number, c: number, across: number[], up: number[] = [], t = 0.045) {
  if (k.lod > 1) return;
  const p = w.fit?.panels.find((q) => q.win && (a + b) / 2 > q.s0 && (a + b) / 2 < q.s1 && (y0 + y1) / 2 > q.y0 && (y0 + y1) / 2 < q.y1);
  const o = (p?.win && k.m.facade ? k.m.facade.seat(p.win) : 0) + 0.025;
  k.m.paint(surf(SURF.plain, c));
  for (const f of across) { const y = y0 + (y1 - y0) * f; flat(k.m, w.e, a, b, y - t, y + t, o); }
  for (const f of up) { const x = a + (b - a) * f; flat(k.m, w.e, x - t, x + t, y0, y1, o + 0.006); }
}

const BRICK = surf(SURF.brick, 0xb0664a), DARK = surf(SURF.brick, 0x9a5840), SHADE = surf(SURF.brick, 0x6e3e2e), STONE = surf(SURF.dressed, 0xbdb3a0), FRAME = 0x1f2225;
const SILL = 5.5, TALL = 2.5, GAP = 0.1;
const GROUPS: [number, number, number][] = [[2.4, 2, 1.4], [6.5, 2, 1.4], [11.2, 3, 1.15], [15.6, 2, 1.4], [19.3, 2, 1.4]];
const wide = (n: number, s: number) => n * s + (n - 1) * GAP;

function arrange(city: City, model: Model, reg: Reg) {
  const w = wallOf(model.detail![0].walls, 0, 1), y = model.base;
  if (!w) return;
  D.prepare(city, model, reg, { doors: 'none', cornice: true, bands: true, trim: true });
  const put = glazier(city, w, 0, w.e.len, y + 4.25, y + 12, BRICK);
  for (const [c, n, s] of GROUPS) row(w, put, c, y + SILL, n, s, TALL, GAP, { frame: FRAME, trim: FRAME, recess: 0.2, rows: 1, frameW: 0.08 });
}

function draw(k: MassSite) {
  const w = facing(k, 0, 1);
  if (!w || k.index) return;
  const e = w.e, L = e.len, y = k.model.base, s = y + SILL, h = s + TALL, top = k.top, m = k.m;
  const crown = top - 2.15, rim = h + 0.5, side = 0.26, d = 0.06;
  rel(k, e, STONE, 0, L, s - 0.18, s, 0.12, true);
  let x = 0;
  for (const [c, n, sw] of GROUPS) {
    const a = c - wide(n, sw) / 2, b = c + wide(n, sw) / 2;
    for (let i = 0; i < n; i++) {
      const p = a + i * (sw + GAP);
      bars(k, w, p, p + sw, s, h, FRAME, [0.3], [], 0.05);
      if (i) rel(k, e, surf(SURF.plain, FRAME), p - GAP, p, s, h, 0.02);
    }
    if (!k.lod) {
      m.paint(BRICK); blk(m, e, x, a - side, s, rim, 0, d, false);
      const p = a - side, q = b + side;
      m.paint(SHADE); flat(m, e, p, q, rim, rim + 0.2, d + 0.006);
      m.paint(DARK);
      const cnt = Math.round((q - p) / 0.1), st = (q - p) / cnt;
      for (let i = 0; i < cnt; i++) for (const r of [0, 0.1]) flat(m, e, p + i * st + 0.012, p + (i + 1) * st - 0.012, rim + r + 0.012, rim + r + 0.09, d + 0.012);
    } else if (k.lod === 1) { m.paint(SHADE); flat(m, e, a - side, b + side, rim, rim + 0.18, 0.03); }
    x = b + side;
  }
  if (!k.lod) { m.paint(BRICK); blk(m, e, x, L, s, rim, 0, d, false); blk(m, e, 0, L, rim, crown, 0, d); }
  rel(k, e, DARK, 8.45, 8.8, s, crown, 0.12);
  for (let i = 0; i < 3; i++) rel(k, e, i % 2 ? DARK : BRICK, 0, L, crown + i * 0.2, crown + i * 0.2 + 0.1, 0.1 + i * 0.03, i === 2);
  const hang = top - 0.85;
  rel(k, e, DARK, 0, L, crown + 0.5, hang, 0.06);
  rel(k, e, BRICK, 0, L, hang, top - 0.1, 0.2, true);
  rel(k, e, STONE, 0, L, top - 0.1, top + 0.04, 0.23, true);
  if (k.lod < 2) {
    const n = Math.round(L / 0.66), st = L / n;
    for (let i = 0; i < n; i++) {
      const c = (i + 0.5) * st;
      if (k.lod) { m.paint(SHADE); m.faceTo([at(e, c - st / 2, hang, 0.09), at(e, c + st / 2, hang, 0.09), at(e, c, hang - 0.45, 0.09)], e.nx, 0, e.nz); continue; }
      for (let j = 0; j < 5; j++) {
        const hw = (st / 2) * (1 - j / 5.4), y1 = hang - j * 0.09, y0 = y1 - 0.09, o = 0.19 - j * 0.022;
        m.paint(BRICK); flat(m, e, c - hw, c + hw, y0, y1, o);
        cheek(m, e, c - hw, y0, y1, 0.06, o, -1); cheek(m, e, c + hw, y0, y1, 0.06, o, 1);
        m.paint(SHADE); lid(m, e, c - hw, c + hw, y0, 0.06, o, -1); flat(m, e, c - hw, c + hw, y0 - 0.04, y0, 0.07 + j * 0.002);
      }
    }
  }
  if (k.lod < 2) {
    const p = 4.45, y0 = s + 0.75;
    m.paint(surf(SURF.plain, 0x24386e));
    m.ebox(e, p - 0.07, p + 0.07, y0, y0 + 0.5, 0.08, 1.18);
    if (!k.lod) for (const q of [-1, 1]) k.signs.push({ text: 'KNIGHTS OF', lines: ['KNIGHTS OF', 'PYTHIAS'], p: at(e, p + q * 0.08, y0 + 0.25, 0.63), nx: e.tx * q, nz: e.tz * q, w: 1.05, h: 0.46, fg: 0xf2f2ee, bg: 0x24386e, serif: false, lit: false });
  }
}

export default { id: 'osm:way/402050783', arrange, draw } satisfies Site;
