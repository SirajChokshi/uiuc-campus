import { Edge, M, mat, rect, sides, type Kit, type Mat, type P2, type Side } from '../../../modules/landmarks/kit.ts';
import type { Model, Site } from '../../../modules/landmarks/site.ts';

const grey = mat('concrete', 0x6b6c70);
const greyDark = mat('concrete', 0x74757a);
const joint = mat('plain', 0x55565a);
const pale = mat('concrete', 0xa9a6a0);
const orange = mat('concrete', 0xbd6150);
const silver = mat('plain', 0xc9cdd0, { r: 0.45, m: 0.3 });
const frame = mat('plain', 0xa9acaf, { r: 0.45, m: 0.3 });
const glass = mat('glass', 0x3b4650);
const lobbyGlass = mat('glass', 0x55666a, { glow: 1.1 });
const soffit = mat('plain', 0x9c8a70);
const roof = mat('concrete', 0xc9cbcc);
const wingRoof = mat('concrete', 0x8d8886);
const wingGrey = mat('concrete', 0x848582);
const conc = mat('concrete', 0xa8a49c);
const farGlass: Mat = { s: 'facade', c: 0x3e4954, r: 0.3, m: 0.3, glow: 0.8 };

const X0 = -677.1, XS = -670.7, X1 = -600.5, ZN = -604.2, ZS = -588.4, ZC = -590.7;
const BASE = 5, TOP = 60.5, N = 17, FH = (TOP - BASE) / N;
const SOUTH_BAYS: P2[] = [[-660.1, -656.9], [-639.3, -635.9], [-628.4, -625.3], [-618.1, -614.3], [-607.6, -604.3]];
const NORTH_BAYS: P2[] = [[-660.6, -656.1], [-650.1, -645.2], [-639.3, -634.8], [-628.9, -624.4], [-618.4, -614], [-607.8, -603.5]];

function win(k: Kit, u: number, y: number, w: number, h: number, cols = 1, z = 0) {
  const a = u - w / 2, b = u + w / 2, g = k.glassFor({ glass, lit: 0.5 });
  const o = z + 0.05;
  if (k.lo) { k.panel(g, a, y, b, y + h, o + 0.05); return; }
  k.panel(frame, a - 0.07, y - 0.07, b + 0.07, y + h + 0.07, o);
  k.panel(g, a + 0.02, y + 0.02, b - 0.02, y + h - 0.02, o + 0.04);
  if (!k.hi) {
    if (cols > 1) k.panel(frame, u - 0.06, y, u + 0.06, y + h, o + 0.08);
    return;
  }
  for (let i = 1; i < cols; i++) { const x = a + (w * i) / cols; k.panel(frame, x - 0.05, y, x + 0.05, y + h, o + 0.08); }
  k.panel(frame, a, y + 0.55, b, y + 0.62, o + 0.085);
}

function stack(k: Kit, u: number, w: number, h = 1.9, cols = 1, z = 0, from = 0) {
  const sill = (FH - h) * 0.45;
  if (k.lo) {
    const n = N - from, half = w / 0.88;
    k.panel(farGlass, u - half, BASE + from * FH, u + half, TOP, z + 0.1, [[0, 0], [1, 0], [1, n], [0, n]]);
    return;
  }
  for (let f = from; f < N; f++) win(k, u, BASE + f * FH + sill, w, h, cols, z);
}

function courses(k: Kit, a: number, b: number, z: number) {
  if (!k.hi) return;
  for (let f = 0; f <= N; f++) { const y = BASE + f * FH; k.panel(joint, a, y - 0.03, b, y + 0.03, z + 0.03); }
}

function longFace(k: Kit, e: Edge, bays: P2[]) {
  const D = 1.2;
  const spans = bays.map(([x0, x1]) => [e.u(x0, ZS), e.u(x1, ZS)].sort((p, q) => p - q) as P2).sort((p, q) => p[0] - q[0]);
  k.on(e, () => {
    courses(k, 0, e.len, 0);
    let u = 0;
    const field = (a: number, b: number) => {
      const L = b - a;
      if (L < 1.6) return;
      if (L < 4) { stack(k, (a + b) / 2, Math.min(1.3, L - 0.8)); return; }
      const n = Math.max(1, Math.round(L / 9)), seg = L / n;
      for (let i = 0; i < n; i++) {
        const s = a + seg * i;
        stack(k, s + seg * 0.3, Math.min(2.7, seg * 0.42), 2.1, 3);
        stack(k, s + seg * 0.8, 1.15, 1.8);
      }
    };
    for (const [a, b] of spans) {
      field(u, a);
      k.box(greyDark, a, BASE, 0, b, TOP + 1.0, D, 'n', roof);
      courses(k, a, b, D);
      stack(k, (a + b) / 2, b - a > 4 ? 2.5 : 1.7, 2.0, 2, D);
      u = b;
    }
    field(u, e.len);
  });
}

function glazing(k: Kit, a: number, b: number, y0: number, y1: number, z = 0.05) {
  k.panel(lobbyGlass, a, y0, b, y1, z);
  if (k.lo) return;
  const n = Math.max(1, Math.round((b - a) / 1.3));
  for (let i = 0; i <= n; i++) { const x = a + ((b - a) * i) / n; k.panel(frame, x - 0.05, y0, x + 0.05, y1, z + 0.04); }
  k.panel(frame, a, y1 - 0.8, b, y1 - 0.7, z + 0.04);
  k.panel(frame, a, y1 - 0.08, b, y1, z + 0.04);
}

function southBase(k: Kit, s: Site, e: Edge) {
  const main = s.doors.find((d) => d.main && d.edge.side === 'S');
  const du = main ? Math.min(e.len - 3, Math.max(3, e.u(main.at[0], main.at[1]))) : 22.6;
  k.on(e, () => {
    k.panel(conc, 0, -1, e.len, 0.9, 0.04);
    const L0 = du - 7.5, L1 = du + 7.5;
    glazing(k, L0, L1, 0.95, 4.1);
    k.box(conc, L0, -0.5, 0, L1, 0.9, 1.4, 'bn');
    k.solid(L0, -0.5, 0, L1, 0.9, 1.4);
    k.rail(frame, [L0, 0.9, 1.3], [du - 1.6, 0.9, 1.3], 0.95);
    k.rail(frame, [du + 1.6, 0.9, 1.3], [L1, 0.9, 1.3], 0.95);
    k.steps(conc, du, 3.2, 0.9, 1.4);
    for (const o of [-1.55, 1.55]) k.rail(frame, [du + o, 0.9, 1.4], [du + o, 0.15, 3.2], 0.9);
    if (k.mid) {
      k.panel(lobbyGlass, du - 1.1, 0.9, du + 1.1, 3.3, 0.14);
      k.relief(frame, du - 1.25, 0.9, du - 1.1, 3.45, 0.2);
      k.relief(frame, du + 1.1, 0.9, du + 1.25, 3.45, 0.2);
      k.relief(frame, du - 0.06, 0.9, du + 0.06, 3.3, 0.2);
      k.relief(frame, du - 1.25, 3.3, du + 1.25, 3.45, 0.2);
      k.box(grey, du - 2.2, 4.15, 0, du + 2.2, BASE, 1.9, 'n');
      if (k.hi) k.quad(soffit, [du - 2.1, 4.12, 0], [du + 2.1, 4.12, 0], [du + 2.1, 4.12, 1.8], [du - 2.1, 4.12, 1.8]);
      k.light([du, 3.6, 2.5]);
    }
    for (const [a, b] of [[1, L0 - 1.5], [L1 + 1.5, e.len - 1]] as P2[]) {
      if (b - a < 3) continue;
      const n = Math.max(1, Math.round((b - a) / 7)), w = (b - a) / n;
      for (let i = 0; i < n; i++) glazing(k, a + w * i + 0.8, a + w * (i + 1) - 0.8, 1.2, 3.8);
    }
  });
}

function cornerStack(k: Kit) {
  const f = sides(X0 - 1.2, -595.2, XS, ZC);
  k.box(silver, X0 - 1.2, -3, -595.2, XS, TOP + 1.4, ZC, 'b', roof);
  k.on(f.S, () => {
    for (let i = 0; i < N; i++) {
      const y = BASE + i * FH + 0.75;
      if (k.lo) k.panel(glass, 0.7, y, f.S.len - 0.7, y + 1.9, 0.1);
      else win(k, f.S.len / 2, y, f.S.len - 1.4, 1.9, 4);
    }
    glazing(k, 0.4, f.S.len - 0.4, 0.6, 4.2);
  });
  k.on(f.W, () => {
    for (let i = 4; i < N; i++) {
      const y = BASE + i * FH + 0.75;
      if (k.lo) k.panel(glass, 0.7, y, 3.8, y + 1.9, 0.1);
      else win(k, 2.25, y, 3.1, 1.9, 3);
    }
  });
  const r = new Edge([XS, ZC], [XS, ZS]);
  k.on(r, () => stack(k, r.len / 2, 1.1));
}

function wing(k: Kit) {
  const x0 = -686.5, x1 = -669.4, z0 = -639.7, z1 = ZN + 0.1, top = 14.8;
  const f = sides(x0, z0, x1, -596.4);
  k.box(wingGrey, x0, -3, z0, x1, top, z1, 'b', wingRoof);
  k.box(wingGrey, x0, -3, z1, X0, top, -596.4, 'bn', wingRoof);
  k.box(wingGrey, -679.3, -3, -596.4, X0, 5, -594.6, 'bn', wingRoof);
  k.parapet(wingGrey, rect(x0, z0, x1, -604.9), top, 0.7);
  k.solid(x0, -3, z0, x1, top, z1); k.solid(x0, -3, z1, X0, top, -596.4); k.solid(-679.3, -3, -596.4, X0, 5, -594.6);
  k.hvac(-678, top, -612, 3.5, 3.5, 1.8); k.hvac(-680, top, -620, 2, 2.5, 1.4);

  const rows = (u: number, w: number, cols: number, from: number, z = 0) => {
    for (let i = from; i < 4; i++) win(k, u, 0.9 + i * 3.55, w, 1.9, cols, z);
  };
  const run = (side: Side, a: number, b: number) => k.on(f[side], () => {
    const n = Math.floor((b - a) / 8.5), seg = (b - a) / n;
    for (let i = 0; i < n; i++) {
      const c = a + seg * (i + 0.5);
      k.box(grey, c - seg / 2 + 1.2, 3.6, 0, c - seg / 2 + 5, top + 0.3, 0.5, 'n');
      rows(c - seg / 2 + 3.1, 2.4, 2, 1, 0.5);
      rows(c + seg * 0.28, 1.2, 1, 0);
    }
  });
  run('E', 9.2, 34.5);
  run('W', 9, 42.5);
  k.on(f.E, () => {
    k.box(orange, 35.5, -3, 0, f.E.len, top + 2.2, 1.2, 'bw', wingRoof);
  });
  k.solid(x1, -3, z0, x1 + 1.2, top + 2.2, z0 + 7.8);
  k.on(f.N, () => {
    k.relief(orange, 0.4, -1, 7, top, 0.08);
    rows(11.5, 2.4, 2, 0);
  });
  k.on(f.S, () => { rows(4, 2.4, 2, 1); glazing(k, 1, 8, 0.6, 3.4); });
}

export default {
  key: 'burnham_310',
  name: 'Burnham 310',
  ref: [-686.6, -639.8, -600.3, -587],
  match: /(?!)/,
  ids: ['osm:way/227769689'],
  doors: [{ at: [-648.1, -588.4], main: true }],
  doorStyle: { trim: frame, leaf: frame, lamps: false, w: 2.2, h: 2.8 },
  view: [0.3, 1],
  range: 1.5,
  height: TOP,
  ownCollision: true,
  build(k, s) {
    const main = sides(XS, ZN, X1, ZS);
    k.box(grey, XS, -3, ZN, X1 - 0.5, TOP, ZS, 'be', roof);
    const zm = (ZN + ZS) / 2;
    k.box(pale, X1 - 0.5, -3, zm, X1, TOP + 1.1, ZS + 0.05, 'bw', roof);
    k.box(orange, X1 - 0.5, -3, ZN - 0.05, X1, TOP + 1.1, zm, 'bws', roof);
    k.box(orange, X0, -3, -604.9, XS, 64, -595.2, 'bs', roof);
    cornerStack(k);
    k.parapet(grey, rect(XS, ZN, X1 - 0.5, ZS), TOP, 1.0);

    longFace(k, main.S, SOUTH_BAYS);
    longFace(k, main.N, NORTH_BAYS);
    southBase(k, s, main.S);
    for (const d of s.doors) if (d.edge.side === 'S') d.done = true;
    k.on(main.N, () => { for (let u = 6; u < main.N.len - 4; u += 10.5) win(k, u, 1.4, 1.8, 1.8, 2); });

    k.box(silver, X0, 64, -597, XS, 67, -593.5, 'b', roof);
    k.box(silver, XS, TOP, -597, -662.5, 67, -593.5, 'b', roof);
    k.box(M.concrete, -635, TOP, -599.5, -628.5, TOP + 1.6, -594.5);
    for (const x of [-655, -645, -620, -610]) k.hvac(x, TOP, -598 + ((x * 7) % 4), 2.4, 1.8, 1.3);

    k.solid(XS, -3, ZN, X1, TOP, ZS); k.solid(X0, -3, -604.9, XS, 64, ZC);
    wing(k);
  },
} satisfies Model;
