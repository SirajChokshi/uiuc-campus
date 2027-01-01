import { SURF, edgeAB, type Edge, type MassSite, type P3, type Site, type Surf, type XZ } from './_api.ts';

const X0 = -537.4, X1 = -512.25, XM = -523, ZN = -1076.9, ZS = -1054.45, ZE = -1051.95;
const RISE = 3.3, RW = -1064.9, RE = -1064.2, OVER = 0.6;
const PITCH = RISE / (RW - ZN);
const SIDING: Surf = { s: SURF.siding, c: 0xc6c6c2 };
const WHITE: Surf = { s: SURF.plain, c: 0xf2f1ec };
const ROOF: Surf = { s: SURF.shingle, c: 0x4a4d51 };
const BRICK: Surf = { s: SURF.brick, c: 0x9a5240 };
const STEEL: Surf = { s: SURF.metal, c: 0xa9adb0 };
const TAN: Surf = { s: SURF.stucco, c: 0xb9a88c };
const WINE: Surf = { s: SURF.plain, c: 0x6e2a32 };
const BOARD: Surf = { s: SURF.plain, c: 0xeeeeea };
const STEP: Surf = { s: SURF.plain, c: 0x55585c };
const CONC: Surf = { s: SURF.concrete, c: 0xb4b0a8 };

const PX = -529, PW = 2.4, PD = 2.2, PH = 3.0, PR = 1.5;
const CX = -538.3, CZ = -1078.6;
const SX = -545.5, SZ = -1079.6;

function lift(x: number, z: number) {
  const east = x > XM, r = east ? RE : RW, s = east ? ZE : ZS;
  if (z <= r) return (z - ZN) * PITCH;
  return (r - ZN) * PITCH * (s - z) / (s - r);
}

const edge = (a: XZ, b: XZ, nx: number, nz: number): Edge => ({ ...edgeAB(a, b), nx, nz });

function cross(k: MassSite) {
  const g = k.groundY(CX, CZ), m = k.m;
  m.paint(WHITE).box(CX, g - 0.3, CZ, 0.16, 5.9, 0.16);
  m.box(CX, g + 4.4, CZ, 0.16, 0.16, 1.5, 1, 0, 0);
}

function sign(k: MassSite) {
  const g = k.groundY(SX, SZ), m = k.m;
  m.paint(TAN).box(SX, g - 0.3, SZ, 1.25, 1.3, 0.3);
  m.box(SX, g + 1.0, SZ, 2.7, 1.5, 0.3, 1, 0, 0);
  if (!k.col && k.lod === 0) m.paint({ s: SURF.concrete, c: 0x8f8a82 }).box(SX, g - 0.3, SZ, 1.8, 0.4, 0.8);
  if (k.col || k.lod > 1) return;
  m.paint(WINE).box(SX, g + 1.85, SZ, 2.5, 0.55, 0.34, 1, 0, 3);
  m.paint(BOARD).box(SX, g + 1.1, SZ, 2.5, 0.7, 0.34, 1, 0, 3);
  if (k.lod) return;
  for (const d of [-1, 1]) {
    k.signs.push({ text: 'BETHEL', lines: ['BETHEL', 'A.M.E. CHURCH'], p: [SX, g + 2.125, SZ + d * 0.18], nx: 0, nz: d, w: 2.4, h: 0.5, fg: 0xffffff, bg: WINE.c, serif: true, lit: true });
    k.signs.push({ text: 'ROOTED IN FAITH', lines: ['ROOTED IN FAITH', 'HONORING THE LEGACY'], p: [SX, g + 1.45, SZ + d * 0.18], nx: 0, nz: d, w: 2.4, h: 0.62, fg: 0x1c1c1c, bg: BOARD.c, serif: false, lit: true });
  }
}

function posts(k: MassSite) {
  const b = k.model.base, z = ZN - PD + 0.3;
  if (k.lod === 2 && !k.col) return;
  for (const s of [-1, 1]) {
    const x = PX + s * (PW - 0.3);
    k.m.paint(BRICK).box(x, b - 0.5, z, 0.55, 1.4, 0.55);
    k.m.paint(WHITE).box(x, b + 0.9, z, 0.32, PH - 0.9, 0.32);
  }
}

function porch(k: MassSite) {
  const b = k.model.base, m = k.m, y = b + PH, top = y + PR, z0 = ZN - PD - 0.3, w = PW + 0.3, lo = y - 0.3 * PR / PW;
  const eave = k.mass.y1, back = (h: number) => Math.max(ZN, ZN + (h - eave) / PITCH);
  posts(k);
  if (k.lod < 2) {
    m.paint(CONC).box(PX, b - 0.6, ZN - PD / 2, PW * 2, 0.68, PD);
    m.paint(WHITE).box(PX, y - 0.3, ZN - PD / 2, PW * 2, 0.3, PD, 1, 0, 2);
  }
  m.paint(ROOF);
  for (const s of [-1, 1]) {
    const q: P3[] = [[PX + s * w, lo, z0], [PX, top, z0], [PX, top, back(top)], [PX + s * w, lo, back(lo)]];
    m.paint(ROOF).faceTo(q, 0, 1, 0);
    if (k.lod < 2) {
      m.paint(WHITE).faceTo(q.map(([x, h, z]): P3 => [x, h - 0.14, z]), 0, -1, 0);
      m.faceTo([[PX + s * w, lo, z0], [PX, top, z0], [PX, top - 0.16, z0], [PX + s * w, lo - 0.16, z0]], 0, 0, -1);
      m.faceTo([[PX + s * w, lo, z0], [PX + s * w, lo, ZN], [PX + s * w, lo - 0.14, ZN], [PX + s * w, lo - 0.14, z0]], s, 0, 0);
    }
  }
  m.paint(SIDING).faceTo([[PX - PW, y, ZN - PD], [PX + PW, y, ZN - PD], [PX, top, ZN - PD]], 0, 0, -1);
}

function vents(k: MassSite) {
  const m = k.m, at = (x: number, z: number) => k.mass.y1 + lift(x, z);
  let y = at(-532.5, -1070);
  m.paint(STEEL).box(-532.5, y - 0.4, -1070, 1.2, 1.4, 0.9);
  m.paint({ s: SURF.metal, c: 0x8d9498 }).box(-532.2, y + 1.0, -1070, 1.9, 0.6, 1.15, 1, 0, 0);
  m.paint(STEEL);
  y = at(-535.3, -1070);
  m.cyl(-535.3, y - 0.3, -1070, 0.22, 0.22, 1.6, 8);
  m.cyl(-535.3, y + 1.3, -1070, 0.3, 0.38, 0.45, 8);
}

function trail(k: MassSite) {
  const x = -541.2, z = -1079.8, g = k.groundY(x, z), m = k.m;
  m.paint({ s: SURF.metal, c: 0x55595c });
  for (const s of [-0.4, 0.4]) m.box(x + s, g - 0.2, z, 0.07, 2.1, 0.07);
  m.paint(BOARD).box(x, g + 0.7, z, 0.8, 1.15, 0.05, 1, 0, 0);
  m.paint({ s: SURF.plain, c: 0x2f6f73 }).box(x, g + 1.5, z, 0.8, 0.35, 0.07, 1, 0, 3);
}

export default {
  id: 'osm:way/284332667',
  arrange(_city, model) {
    const d = model.detail![0], e = model.masses[0].y1, old = d.roof;
    const P = (x: number, z: number, side = x): P3 => [x, e + lift(side, z), z];
    const W = XM - 1, E = XM + 1;
    const faces: P3[][] = [
      [P(X0, ZN), P(XM, ZN), P(XM, RW), P(X0, RW)],
      [P(X0, RW), P(XM, RW), P(XM, ZS), P(X0, ZS)],
      [P(XM, ZN, E), P(X1, ZN), P(X1, RE), P(XM, RE, E)],
      [P(XM, RE, E), P(X1, RE), P(X1, ZE), P(XM, ZE, E)],
    ];
    const wall = (ed: Edge, a: P3, b: P3, surf = SIDING) => ({ e: ed, pts: [[a[0], e, a[2]], [b[0], e, b[2]], b, a] as P3[], surf });
    const we = edge([X0, ZN], [X0, ZS], -1, 0), ee = edge([X1, ZE], [X1, ZN], 1, 0), me = edge([XM, RW], [XM, ZE], -1, 0);
    const walls = [wall(we, P(X0, ZN), P(X0, RW)), wall(we, P(X0, RW), P(X0, ZS)), wall(ee, P(X1, ZE), P(X1, RE)), wall(ee, P(X1, RE), P(X1, ZN)),
      wall(me, P(XM, RW, E), P(XM, RE, E), STEP), wall(me, P(XM, RE, E), P(XM, ZS, E), STEP), wall(me, P(XM, ZS, E), P(XM, ZE, E))];
    const o = OVER;
    const strip = (xa: number, za: number, xb: number, zb: number, dx: number, dz: number, side: number, rake: boolean) =>
      ({ q: [P(xa, za, side), P(xb, zb, side), P(xb + dx, zb + dz, side), P(xa + dx, za + dz, side)], rake });
    const eaves = [
      strip(X0 - o, ZN, X1 + o, ZN, 0, -o, W, false),
      strip(X0 - o, ZS, XM, ZS, 0, o, W, false),
      strip(XM - o, ZE, X1 + o, ZE, 0, o, E, false),
      strip(X0, ZN, X0, RW, -o, 0, W, true), strip(X0, RW, X0, ZS, -o, 0, W, true),
      strip(X1, ZN, X1, RE, o, 0, E, true), strip(X1, RE, X1, ZE, o, 0, E, true),
      strip(XM, ZS, XM, ZE, -o, 0, E, true),
    ];
    d.roof = { ...old, faces, walls, eaves, withGable: undefined, top: e + lift(E, RE),
      ridges: [[P(X0, RW), P(XM, RW)], [P(XM, RE, E), P(X1, RE)]], heightAt: (x, z) => e + Math.max(0, lift(x, z)) };
    d.gables = undefined;
  },
  draw(k) {
    if (k.index !== 0) return;
    porch(k); cross(k); sign(k);
    if (k.lod < 2) { vents(k); trail(k); }
  },
  collide(k) {
    if (k.index !== 0) return;
    posts(k); cross(k); sign(k);
  },
} satisfies Site;
