
import { MODE, SURF, edgeAB, pt2, shade, type Edge, type MassSite, type MeshBuf, type P3, type Site, type Surf, type XZ } from './_api.ts';

const SE: XZ = [1521.3, -501.3], SW: XZ = [1487.1, -500.4];
const W = Math.hypot(SW[0] - SE[0], SW[1] - SE[1]), D = Math.hypot(0.9, 33.5);
const IN = 1.0, NU = 6.5, NV = 9.0, H = 14.8, OUT = 0.6, WU = 31.6, CV = 26.5;
const B1 = [4.7, 7.0], B2 = [8.6, 11.0], B3 = [12.6, H];
const STOP = WU - 2.6;
const PROUD = 0.4;

const GRANITE = 0x5c4845;
const plain = (c: number): Surf => ({ s: SURF.plain, c });
const STONE = plain(GRANITE);
const JOINT = plain(shade(GRANITE, 0.72));
const SOFFIT = plain(0x7d706b);
const FRAME = plain(0x2f2725);
const DARK: Surf = { s: SURF.glass, c: 0x3a4248 };
const PALE: Surf = { s: SURF.concrete, c: 0xb9b7b2 };
const PLANT = plain(0x4a4a4c);
const SOLAR = plain(0x232a36);
const LAMP: Surf = { s: SURF.lamp, c: 0xffe2b0 };

const F = edgeAB(SW, SE);
const X = (u: number, v: number): XZ => pt2(F, W - u, -v);
const edge = (u0: number, v0: number, u1: number, v1: number) => edgeAB(X(u0, v0), X(u1, v1));

function kit(k: MassSite) {
  const b = k.model.base, m = k.m;
  const Y = (h: number) => b + h;
  const P = (u: number, v: number, h: number): P3 => { const [x, z] = X(u, v); return [x, Y(h), z]; };
  const box = (u0: number, u1: number, v0: number, v1: number, h0: number, h1: number, open = 0) => m.ebox(F, W - u1, W - u0, Y(h0), Y(h1), -v1, -v0, open);
  const flat = (u0: number, u1: number, v0: number, v1: number, h: number, up = 1) => m.faceTo([P(u0, v0, h), P(u1, v0, h), P(u1, v1, h), P(u0, v1, h)], 0, up, 0);
  const ground = (u: number, v: number) => { const [x, z] = X(u, v); return k.groundY(x, z) - b; };
  const sides = (u0: number, u1: number, v0: number, v1: number, h0: number, h1: number, f: string) => {
    if (f.includes('e')) m.faceTo([P(u0, v0, h0), P(u0, v1, h0), P(u0, v1, h1), P(u0, v0, h1)], F.tx, 0, F.tz);
    if (f.includes('w')) m.faceTo([P(u1, v0, h0), P(u1, v1, h0), P(u1, v1, h1), P(u1, v0, h1)], -F.tx, 0, -F.tz);
    if (f.includes('s')) m.faceTo([P(u0, v0, h0), P(u1, v0, h0), P(u1, v0, h1), P(u0, v0, h1)], F.nx, 0, F.nz);
    if (f.includes('n')) m.faceTo([P(u0, v1, h0), P(u1, v1, h0), P(u1, v1, h1), P(u0, v1, h1)], -F.nx, 0, -F.nz);
    if (f.includes('t')) flat(u0, u1, v0, v1, h1);
  };
  return { b, m, Y, P, box, flat, ground, sides };
}

function plainly(m: MeshBuf, f: () => void) {
  const fac = m.facade, coarse = m.coarse;
  m.facade = null; m.coarse = false;
  try { f(); } finally { m.facade = fac; m.coarse = coarse; }
}

function glass(k: MassSite, e: Edge, s0: number, s1: number, h0: number, h1: number, rows = 1) {
  const b = k.model.base;
  if (s1 - s0 < 0.3) return;
  const n = Math.max(1, Math.round((s1 - s0) / 1.5)), bay = (s1 - s0) / n, h = (h1 - h0) / rows;
  const id = k.kit.id(`busey-glass-${h.toFixed(2)}`, { ...k.detail.style.win, mode: MODE.curtain, floorH: h, w: 1.5, h, sill: 0, recess: 0.03, cols: 1, rows: 1, trim: FRAME.c, trimBits: 0, frame: FRAME.c, frameW: 0.05, lit: 0.35, band: 0, glass: 0x4a4c50, group: 1, lift: -1 });
  k.m.paint(id ? FRAME : DARK, id, bay).wall(e, s0, s1, b + h0, b + h1, 0, 0, 0.05);
}

function joints(k: MassSite, e: Edge, s0: number, s1: number, [h0, h1]: number[]) {
  if (k.lod > 0 || s1 - s0 < 2) return;
  const b = k.model.base, n = Math.max(1, Math.round((s1 - s0) / 1.5));
  k.m.paint(JOINT);
  for (let i = 1; i < n; i++) { const s = s0 + ((s1 - s0) * i) / n; k.m.wall(e, s - 0.025, s + 0.025, b + h0, b + h1, 0, 0, 0.01); }
}

const south = edge(WU, 0, 0, 0), low = edge(WU, -PROUD, 0, -PROUD), east = edge(0, 0, 0, D + OUT), north = edge(0, D + OUT, W, D + OUT);
const gS = edge(WU, IN, IN, IN), gE = edge(IN, IN, IN, D), gN = edge(IN, D, W, D), gW = edge(WU, CV, WU, IN);
const cS = edge(NU, IN, NU, NV), cE = edge(NU, NV, IN, NV);

function shopfront(k: MassSite): [number, number] {
  const shop = k.detail.walls.find((w) => w.e.nz < -0.9 && w.taken.length);
  if (!shop) return [W + 1, W + 1];
  const along = (s: number) => { const [x, z] = pt2(shop.e, s); return W - ((x - F.a[0]) * F.tx + (z - F.a[1]) * F.tz); };
  const [a, c] = shop.taken[0].map(along);
  return [Math.min(a, c), Math.max(a, c)];
}

function columns(k: MassSite) {
  const { m, box: whole, sides } = kit(k), [t0] = shopfront(k), lod = k.col ? 0 : k.lod;
  const box = (u0: number, u1: number, v0: number, v1: number, h0: number, h1: number, f: string, far = f) =>
    lod ? sides(u0, u1, v0, v1, h0, h1, lod > 1 ? far : f) : whole(u0, u1, v0, v1, h0, h1, 3);
  m.paint(STONE);
  box(0.6, 1.4, 0.6, 1.4, -0.5, B2[0], 'ewsn', 'es');
  for (const v of [NV + 0.2, 17, 25, D - 0.8]) box(0.1, 0.8, v, v + 0.7, -0.5, B1[0], 'esn', 'e');
  for (const u of [8, 14.5, t0 - 1.0]) if (u + 0.7 < t0) box(u, u + 0.7, D - 0.05, D + OUT, -0.5, B1[0], 'ewn', 'n');
  for (const u of [NU + 0.3, 14.5, 22]) box(u, u + 0.7, -PROUD + 0.1, -PROUD + 0.8, -0.5, B1[0], 'ews', 's');
  box(STOP, WU, 0, IN, -0.5, B3[0], 'esw');
}

function shell(k: MassSite) {
  const { m, box, flat, P, Y, ground, sides } = kit(k), lod = k.lod;
  const band = (u0: number, u1: number, v0: number, v1: number, [h0, h1]: number[], f: string, far: string) => {
    m.paint(STONE);
    if (lod) sides(u0, u1, v0, v1, h0, h1, lod > 1 ? far : f); else box(u0, u1, v0, v1, h0, h1, 1);
    if (lod < 2) { m.paint(SOFFIT); flat(u0, u1, v0, v1, h0, -1); }
  };
  const [t0, t1] = shopfront(k);

  for (const B of [B2, B3]) { joints(k, south, 0, WU, B); joints(k, east, 0, east.len, B); joints(k, north, 0, W, B); }
  m.paint(SOFFIT);
  if (!lod) {
    for (const h of [B2[0], B3[0]]) { flat(0, STOP, 0, IN, h - 0.03, -1); flat(0, IN, IN, D + OUT, h - 0.03, -1); flat(IN, W, D, D + OUT, h - 0.03, -1); }
    flat(IN, NU, IN, NV, B2[0] - 0.03, -1);
  }

  if (lod > 1) band(NU, WU, -PROUD, IN, B1, 'set', 'set');
  else {
    band(NU, WU, -PROUD, IN, [B1[0], B1[1] - 0.3], 'sew', '');
    m.paint(STONE);
    m.faceTo([P(NU, -PROUD, B1[1] - 0.3), P(WU, -PROUD, B1[1] - 0.3), P(WU, 0.1, B1[1] + 0.1), P(NU, 0.1, B1[1] + 0.1)], F.nx, 1, F.nz);
    flat(NU, WU, 0.1, IN, B1[1] + 0.1);
    for (const [u, d] of [[NU, 1], [WU, -1]]) m.faceTo([P(u, -PROUD, B1[1] - 0.3), P(u, IN, B1[1] - 0.3), P(u, IN, B1[1] + 0.1), P(u, 0.1, B1[1] + 0.1)], F.tx * d, 0, F.tz * d);
    joints(k, low, 0, WU - NU, [B1[0], B1[1] - 0.3]);
  }

  band(0, IN, NV, D + OUT, B1, 'esnt', 'ent');
  joints(k, east, NV, east.len, B1);
  const n1 = Math.min(W, t0 - 0.2);
  band(IN, n1, D, D + OUT, B1, 'nwt', 'nt'); joints(k, north, 0, n1, B1);
  if (t0 < W) band(n1, Math.min(W, t1 + 0.2), D, D + OUT, [5.15, B1[1]], 'nt', 'nt');
  if (t1 + 0.5 < W) band(t1 + 0.2, W, D, D + OUT, B1, 'nwt', 'nt');

  columns(k);

  const court = ground(NU, 5) + 0.08;
  m.paint(PALE);
  const G = (u: number, v: number) => P(u, v, ground(u, v) + (lod ? 0.12 : 0.08)), cell = lod ? 12 : 3;
  const pave = (u0: number, u1: number, v0: number, v1: number) => {
    const nu = Math.ceil((u1 - u0) / cell), nv = Math.ceil((v1 - v0) / cell);
    for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
      const a = u0 + ((u1 - u0) * i) / nu, c = u0 + ((u1 - u0) * (i + 1)) / nu, d = v0 + ((v1 - v0) * j) / nv, e = v0 + ((v1 - v0) * (j + 1)) / nv;
      m.faceTo([G(a, d), G(c, d), G(c, e), G(a, e)], 0, 1, 0);
    }
  };
  if (lod < 2) { pave(-4, NU, -4, NV); pave(-4, IN, NV, D); }

  glass(k, gS, WU - STOP, WU - NU, B1[1], B2[0]);
  glass(k, gE, NV - IN, gE.len, B1[1], B2[0]);
  glass(k, gN, 0, gN.len, B1[1], B2[0]);
  glass(k, gS, WU - STOP, gS.len, B2[1], B3[0]);
  glass(k, gE, 0, gE.len, B2[1], B3[0]);
  glass(k, gN, 0, gN.len, B2[1], B3[0]);
  glass(k, gW, 0, gW.len, B2[1], B3[0]);
  glass(k, cS, 0, cS.len, court + 0.3, B2[0], 4);
  glass(k, cE, 0, cE.len, court + 0.3, B2[0], 4);
  glass(k, gE, NV - IN, gE.len, 2.0, B1[0]);
  glass(k, gN, 0, Math.min(gN.len, t0 - IN - 0.3), 1.8, B1[0]);
  glass(k, gS, WU - STOP, WU - NU, 1.5, B1[0]);

  if (k.lod === 2) return;
  const d0 = 3.0, d1 = 5.2, top = court + 2.5;
  m.paint(FRAME);
  if (lod) m.wall(cS, d0, d1, Y(court), Y(top + 0.12), 0, 0, 0.12); else m.ebox(cS, d0, d1, Y(court), Y(top + 0.12), 0, 0.12, 1);
  const win = { ...k.detail.style.win, frame: FRAME.c };
  k.pane(cS, d0 + 0.1, (d0 + d1) / 2 - 0.04, Y(court + 0.15), Y(top), 0.14, win, 1);
  k.pane(cS, (d0 + d1) / 2 + 0.04, d1 - 0.1, Y(court + 0.15), Y(top), 0.14, win, 1);
  if (k.lod === 0) {
    m.paint(LAMP);
    for (const [u, v] of [[3.5, 2.5], [3.5, 6.5], [0.5, 13], [0.5, 21], [0.5, 29]]) flat(u - 0.12, u + 0.12, v - 0.12, v + 0.12, (u > 1 ? B2[0] - 0.03 : B1[0]) - 0.02, -1);
  }
}

function roof(k: MassSite) {
  const { m, box, P, Y, sides } = kit(k);
  m.paint(PLANT);
  if (k.lod) { sides(15.5, 24, 1.8, 13.5, H, H + 2.8, 'ewsnt'); sides(9.5, 15.5, 1.8, 5.5, H, H + 2.8, 'esnt'); }
  else { box(15.5, 24, 1.8, 13.5, H, H + 2.8, 1); box(9.5, 15.5, 1.8, 5.5, H, H + 2.8, 1); }
  const [cx, cz] = X(20, 18.3);
  if (k.lod === 2) { m.paint(DARK).cyl(cx, Y(H), cz, 4.0, 0, 2.4, 6, false); return; }
  m.paint(PALE).cyl(cx, Y(H), cz, 4.0, 4.0, 0.5, 8, false);
  if (k.lod) m.paint(DARK).cyl(cx, Y(H + 0.5), cz, 4.0, 0.5, 1.8, 8, false);
  else m.paint(DARK).cyl(cx, Y(H + 0.5), cz, 4.0, 0.5, 1.8, 8);
  m.paint(PALE);
  box(12.3, 13.8, 11, 24.5, H, H + 1.1, 1);
  box(9, 12.3, 11, 14.5, H, H + 1.3, 1);
  box(9.5, 12.5, 7.5, 9.5, H, H + 1.8, 1);
  m.paint(SOLAR);
  const row = (u0: number, u1: number, v: number, h = H) => m.faceTo([P(u0, v, h + 0.25), P(u1, v, h + 0.25), P(u1, v + 1.4, h + 0.5), P(u0, v + 1.4, h + 0.5)], 0, 1, 0);
  if (k.lod) {
    m.paint(plain(0x4a4f58));
    const field = (u0: number, u1: number, v0: number, v1: number, h = H) => m.faceTo([P(u0, v0, h + 0.3), P(u1, v0, h + 0.3), P(u1, v1, h + 0.3), P(u0, v1, h + 0.3)], 0, 1, 0);
    field(2, 5.5, 2, 18.2); field(2, 9.5, 18.2, 27.2); field(2, 22, 27.2, 32.2); field(16.5, 23, 2.5, 12.9, H + 2.8);
    return;
  }
  const step = 1.8;
  for (let v = 2; v < 31.5; v += step) row(2, v > 27 ? 22 : v > 18 ? 9.5 : 5.5, v);
  for (let v = 2.5; v < 12; v += step) row(16.5, 23, v, H + 2.8);
}

export default {
  id: 'osm:way/236498116',
  keepCorrections: true,
  draw(k) {
    if (k.index === 0) plainly(k.m, () => shell(k));
    else if (k.index === 4) plainly(k.m, () => roof(k));
  },
  collide(k) { if (k.index === 0) columns(k); },
} satisfies Site;
