import { MODE, SURF, edgeAB, pt2, type Edge, type MassSite, type MeshBuf, type Site, type Surf } from './_api.ts';

const flat = (c: number, s: number = SURF.plain): Surf => ({ s, c });

function glaze(k: MassSite, e: Edge, s0: number, s1: number, y0: number, y1: number, o: number, g: { cols?: number; rows?: number; frame?: number; glass?: number; lit?: number; fw?: number } = {}) {
  const w = Math.round((s1 - s0) * 10) / 10, h = Math.round((y1 - y0) * 10) / 10, base = k.detail.style.win;
  const cols = g.cols ?? 1, rows = g.rows ?? 1, frame = g.frame ?? 0x8a8f92, glass = g.glass ?? 0x2e3a40, lit = g.lit ?? 0.45, fw = g.fw ?? 0.06;
  const id = k.kit.id(`site|${w}|${h}|${cols}|${rows}|${frame}|${glass}|${lit}|${fw}`, { mode: MODE.punched, floorH: h, w, h, sill: 0, recess: 0.05, cols, rows, trim: frame, trimBits: 0, frame, frameW: fw, seed: 3, lit, room: base.room, band: 0, glass, group: 1, shutter: 0, accent: 0, lift: h < 1.6 ? 0.9 : 0.25 });
  k.m.paint({ s: 0, c: frame }, id, s1 - s0).wall(e, s0, s1, y0, y1, 0, 0, o);
}

function sheet(m: MeshBuf, e: Edge, s0: number, s1: number, y0: number, y1: number, o: number) { m.wall(e, s0, s1, y0, y1, s0, y0, o); }

const BRICK = flat(0x8e5646, SURF.brick), CREAM = flat(0xc4bba9, SURF.concrete), GREY = flat(0x9a9fa4), COPE = flat(0xa9adb0), FRAME = flat(0xb9bdbf), WHITE = flat(0xe2e2e0, SURF.membrane), SCREEN = flat(0x9a9d9e, SURF.panel), SOLAR = flat(0x1f2a3c);
const G = { frame: 0xa9aeb0, glass: 0x2c3a42, lit: 0.4 };
const H = 9.0, LOBBY = 6.5, REC = 2.2, SOFFIT = 3.3;

function win(k: MassSite, e: Edge, c: number, y: number, w: number, h: number) {
  const m = k.m, a = c - w / 2, b = c + w / 2, o = k.lod === 2 ? 0.12 : 0.03;
  glaze(k, e, a, b, y, y + h, o, k.lod === 0 ? G : { ...G, cols: 2 });
  if (k.lod > 0) return;
  m.paint(FRAME);
  const s = a + w * 0.22, s2 = a + w * 0.5;
  m.relief(e, s - 0.035, s + 0.035, y, y + h, o + 0.05, true);
  m.relief(e, s2 - 0.035, s2 + 0.035, y, y + h, o + 0.05, true);
  sheet(m, e, a, s, y + h * 0.7, y + h * 0.7 + 0.06, o + 0.03);
  sheet(m, e, s, s2, y + h * 0.3, y + h * 0.3 + 0.06, o + 0.03);
  m.paint(CREAM);
  m.relief(e, a - 0.05, b + 0.05, y - 0.16, y, 0.12);
  m.relief(e, a - 0.05, b + 0.05, y + h, y + h + 0.18, 0.08, true);
}

function curtain(k: MassSite, e: Edge, a: number, b: number, y0: number, y1: number, o: number, n: number, rows: number[], lit = 0.7) {
  const m = k.m, p = (b - a) / n;
  if (k.lod > 0) { glaze(k, e, a, b, y0, y1, o, { ...G, cols: n, rows: rows.length + 1, lit }); return; }
  for (let i = 0; i < n; i += 2) glaze(k, e, a + i * p, a + Math.min(n, i + 2) * p, y0, y1, o, { ...G, lit });
  m.paint(FRAME);
  for (let i = 0; i <= n; i++) m.relief(e, a + i * p - 0.04, a + i * p + 0.04, y0, y1, o + 0.06, true);
  for (const r of rows) m.relief(e, a, b, y0 + (y1 - y0) * r - 0.04, y0 + (y1 - y0) * r + 0.04, o + 0.06, true);
}

function brickBays(k: MassSite, e: Edge, s0: number, n: number, p: number, infill: number, signed = -1) {
  const m = k.m, B = k.model.base, o = k.lod === 2 ? 0.08 : 0.015;
  if (infill >= 0) { m.paint(CREAM); sheet(m, e, s0 + infill * p, s0 + (infill + 3) * p, B - 0.3, B + 4.2, o); }
  for (let i = 0; i < n; i++) {
    const c = s0 + (i + 0.5) * p;
    if (i !== infill && i !== signed) win(k, e, c, B + 0.8, 2.3, 2.5);
    win(k, e, c, B + 5.0, 2.3, 2.5);
  }
  if (k.lod === 2) return;
  m.paint(CREAM);
  for (let i = 0; i < n; i++) { const s = s0 + i * p; if (k.lod === 0) m.relief(e, s - 0.11, s + 0.11, B + 0.5, B + 7.7, 0.05, true); else sheet(m, e, s - 0.12, s + 0.12, B + 0.5, B + 7.7, 0.05); }
}

function stoneBays(k: MassSite, e: Edge, n: number, brick = false) {
  const m = k.m, B = k.model.base, p = e.len / n, w = brick ? p - 1.1 : 2.3, o = k.lod === 2 ? 0.08 : 0.015;
  for (let i = 0; i < n; i++) {
    const c = (i + 0.5) * p;
    m.paint(BRICK); sheet(m, e, c - w / 2, c + w / 2, B + 3.4, B + 5.0, o);
    if (brick) { sheet(m, e, c - w / 2, c + w / 2, B + 7.5, B + 8.4, o); sheet(m, e, c - w / 2, c + w / 2, B, B + 0.9, o); }
    win(k, e, c, B + 0.9, w, 2.5);
    win(k, e, c, B + 5.0, w, 2.5);
  }
  if (k.lod > 0) return;
  m.paint(flat(0xb3ac9c));
  for (let i = 1; i < n; i++) sheet(m, e, i * p - 0.03, i * p + 0.03, B, B + H, 0.02);
}

function lobby(k: MassSite, e: Edge, side: Edge) {
  const m = k.m, B = k.model.base, a = e.len - LOBBY, b = e.len, y0 = B + SOFFIT, y1 = B + H, out = 1.4;
  m.paint(GREY);
  m.ebox(e, a, b + 0.05, y0, y1 + 0.3, -REC - 0.05, out);
  m.paint(WHITE); m.ebox(e, a + 0.2, b - 0.15, y1 + 0.3, y1 + 0.32, -REC, out - 0.2, 1);
  const o = out + (k.lod === 2 ? 0.1 : 0.02);
  curtain(k, e, a + 0.5, b + 0.05, y0 + 0.6, y1 - 0.45, o, 6, [0.25, 0.88]);
  const F = edgeAB(pt2(e, b + 0.05, out), pt2(e, b + 0.05, -REC));
  curtain(k, F, 0, F.len - 0.4, y0 + 0.6, y1 - 0.45, k.lod === 2 ? 0.1 : 0.02, 2, [0.25, 0.88]);
  m.paint(GREY);
  sheet(m, side, 0, side.len, y0, y1 + 0.3, k.lod === 2 ? 0.1 : 0.02);
  curtain(k, side, REC + 0.5, REC + 2.1, B + 0.1, y1 - 0.45, k.lod === 2 ? 0.14 : 0.04, 2, [0.25, 0.4, 0.55, 0.92]);
  m.paint(flat(0xc8cacc)).ebox(e, b - 0.6, b - 0.2, B - 0.3, y0, out - 0.6, out - 0.2, 3);
  const d = k.doors.find((q) => q.main), ds = d ? d.s : a + 2.4, dw = d ? d.w / 2 + 0.15 : 1.3;
  const R = edgeAB(pt2(e, a, -REC), pt2(e, b, -REC)), ro = k.lod === 2 ? 0.1 : 0.03;
  const l = ds - dw - a, r = ds + dw - a;
  if (l > 0.6) curtain(k, R, 0.2, l, B + 0.1, y0 - 0.1, ro, Math.max(1, Math.round(l / 1.3)), [0.72], 0.9);
  curtain(k, R, r, LOBBY - 0.3, B + 0.1, y0 - 0.1, ro, 3, [0.72], 0.9);
  glaze(k, R, l, r, B + (d ? d.h : 2.4) + 0.15, y0 - 0.1, ro, { ...G, cols: 2, lit: 0.9 });
  if (k.lod < 2) {
    let g = B;
    for (const s of [a, a + LOBBY / 2, b]) for (const q of [0, 3, 6.3]) g = Math.max(g, k.groundY(...pt2(e, s, q)));
    m.paint(flat(0xb9b6b0, SURF.concrete)).ebox(e, a, b, B - 0.5, g + 0.1, -REC, 6.3, 1);
  }
}

function southFins(k: MassSite, e: Edge) {
  const m = k.m, B = k.model.base, n = 6, p = 4.6, s0 = (e.len - n * p) / 2, dep = 1.4;
  for (let i = 0; i < n; i++) {
    const c = s0 + (i + 0.5) * p;
    curtain(k, e, c - 1.7, c + 1.7, B + 0.6, B + 3.6, k.lod === 2 ? 0.1 : 0.03, 3, [0.8], 0.4);
    curtain(k, e, c - 1.7, c + 1.7, B + 4.8, B + 7.8, k.lod === 2 ? 0.1 : 0.03, 3, [0.8], 0.4);
    m.paint(i === 2 ? BRICK : GREY); sheet(m, e, c - 1.7, c + 1.7, B + 3.6, B + 4.8, k.lod === 2 ? 0.08 : 0.02);
  }
  m.paint(CREAM);
  for (let i = 0; i <= n; i++) { const s = s0 + i * p; m.ebox(e, s - 0.25, s + 0.25, B - 0.3, B + H - 0.4, 0, dep, 3); }
  m.paint(GREY).ebox(e, s0 - 0.25, s0 + n * p + 0.25, B + H - 0.4, B + H, 0, dep);
}

function roofGear(k: MassSite) {
  const m = k.m, y = k.mass.y1;
  m.paint(SCREEN);
  const x0 = -646, x1 = -638.5, z0 = 1673.5, z1 = 1680;
  m.box((x0 + x1) / 2, y, z0, x1 - x0, 2.4, 0.2, 1, 0, 1); m.box((x0 + x1) / 2, y, z1, x1 - x0, 2.4, 0.2, 1, 0, 1);
  m.box(x0, y, (z0 + z1) / 2, 0.2, 2.4, z1 - z0, 1, 0, 1); m.box(x1, y, (z0 + z1) / 2, 0.2, 2.4, z1 - z0, 1, 0, 1);
  m.paint(GREY).box(-642.2, y, 1676.8, 5, 1.8, 3.6);
  const n = k.lod === 2 ? 3 : 6, sx = -637.5, ex = -630, cz = 1673.6, hw = 1.3;
  m.paint(flat(0xc3ccd0));
  for (let i = 0; i < n; i++) {
    const t0 = Math.PI * (i / n), t1 = Math.PI * ((i + 1) / n), A = (t: number): [number, number] => [cz - Math.cos(t) * hw, y + 0.2 + Math.sin(t) * 0.8];
    const [za, ya] = A(t0), [zb, yb] = A(t1);
    m.faceTo([[sx, ya, za], [ex, ya, za], [ex, yb, zb], [sx, yb, zb]], 0, 1, 0);
    if (k.lod < 2) { m.faceTo([[sx, y, cz], [sx, ya, za], [sx, yb, zb]], -1, 0, 0); m.faceTo([[ex, y, cz], [ex, ya, za], [ex, yb, zb]], 1, 0, 0); }
  }
  m.paint(GREY).box((sx + ex) / 2, y, cz, ex - sx, 0.2, hw * 2, 1, 0, 3);
  m.paint(SOLAR).box(-649.5, y + 0.15, 1701.5, 4, 0.15, 3.4, 1, 0, 0);
  if (k.lod === 2) return;
  m.paint(GREY);
  m.box(-649, y, 1682, 4.5, 0.8, 1.2);
  for (const [x, z] of [[-641, 1691], [-639.5, 1691], [-638, 1692.5], [-641, 1693], [-639.5, 1693.5]]) m.box(x, y, z, 1, 0.9, 1);
}

export default {
  id: 'osm:way/1133932482',
  draw(k) {
    if (k.index !== 0) return;
    const W = k.detail.walls, find = (f: (e: Edge) => boolean) => W.find((w) => f(w.e))?.e;
    const front = find((e) => e.nx > 0.9 && e.len > 40), wing = find((e) => e.nx > 0.9 && e.len < 40), side = find((e) => e.nz < -0.9 && e.len < 10);
    const north = find((e) => e.nz < -0.9 && e.len > 10), west = find((e) => e.nx < -0.9), south = find((e) => e.nz > 0.9);
    if (!front || !wing || !side || !north || !west || !south) return;
    const B = k.model.base, run = front.len - LOBBY, lead = 0.75;
    brickBays(k, front, lead, 11, (run - lead) / 11, 3, 10);
    stoneBays(k, wing, 4);
    stoneBays(k, north, 6, true);
    lobby(k, front, side);
    southFins(k, south);
    const wp = (west.len - 20.3) / 13;
    brickBays(k, west, 18.3, 13, wp, -1);
    const N = edgeAB(west.a, pt2(west, 18.3));
    stoneBays(k, N, 4);
    roofGear(k);
    k.m.paint(COPE);
    for (const e of [wing, north, west, south]) k.m.ebox(e, -0.06, e.len + 0.06, B + H - 0.12, B + H + 0.32, -0.3, 0.06, 1);
    k.m.ebox(front, -0.06, run, B + H - 0.12, B + H + 0.32, -0.3, 0.06, 1);
  },
  collide(k) {
    if (k.index !== 0) return;
    const B = k.model.base;
    for (const { e } of k.detail.walls) {
      if (e.nx > 0.9 && e.len > 40) k.m.ebox(e, e.len - 0.6, e.len - 0.2, B - 0.3, B + SOFFIT, 0.8, 1.2, 3);
      if (e.nz > 0.9) { const s0 = (e.len - 27.6) / 2; for (let i = 0; i <= 6; i++) k.m.ebox(e, s0 + i * 4.6 - 0.25, s0 + i * 4.6 + 0.25, B - 0.3, B + H, 0, 1.4, 3); }
    }
  },
} satisfies Site;
