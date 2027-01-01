import type { XZ } from '../../../core/data.ts';
import { Edge, edgesOf, mat, rect, type Kit, type Mat, type P2, type V3 } from '../../../modules/landmarks/kit.ts';
import type { Model } from '../../../modules/landmarks/site.ts';

const brick = mat('brick', 0x8c4c3b);
const white = mat('plain', 0xeceae4, { r: 0.6 });
const whiteD = mat('plain', 0xd2cfc7, { r: 0.7 });
const ceiling = mat('plain', 0xa8b4b4, { r: 0.8 });
const stone = mat('plain', 0xc9c1b0);
const step = mat('concrete', 0xb5b0a6);
const roof = mat('metal', 0x8e9499, { r: 0.55, m: 0.25 });
const seamM = mat('plain', 0x70767c, { r: 0.55, m: 0.2 });
const flatRoof = mat('concrete', 0x3e3f43);
const deckRoof = mat('plain', 0xc9cac8, { r: 0.85 });
const iron = mat('plain', 0x26272a, { r: 0.5, m: 0.4 });
const lamp = mat('plain', 0xd8c9a8, { r: 0.4, glow: 2.6 });
const flue = mat('plain', 0x1c1a18);
const glass = mat('glass', 0x3c444a, { m: 0.35, r: 0.2 });

const X0 = 610.7, WALL = 621.9, RIDGE_X = 616.4, Z0 = 356.7, Z1 = 391;
const AX = 591, AZ0 = 364.2, AZ1 = 383, AZC = 373.6;
const VZ0 = 355.1, VZ1 = 391.8;
const DECK = 0.65, BEAM = 3.85, EAVE = 4.45, CROWN = 4.7, RISE = 3.2, ARM = 5.6;

const LEAN = 0.8 / 36.9;
const frontX = (z: number) => 626.9 - (373.3 - z) * LEAN;
const OUTER = new Edge([frontX(VZ1), VZ1], [frontX(VZ0), VZ0]);
const INNER = new Edge([WALL, Z1], [WALL, Z0]);
const PIER = 0.75, INSET = 0.25 + PIER;
const L = OUTER.len - 2 * INSET, MID = L / 2, SIDE = 3.65, CENTRE = (L - 8 * SIDE) / 2;
const posts: number[] = [0];
for (let i = 0; i < 9; i++) posts.push(posts[i] + (i === 4 ? CENTRE : SIDE));

function panes(k: Kit, g: Mat, x0: number, y0: number, x1: number, y1: number, cols: number, rows: number, z = 0.05) {
  k.panel(g, x0, y0, x1, y1, z);
  if (!k.hi) return;
  for (let i = 1; i < cols; i++) { const x = x0 + ((x1 - x0) * i) / cols; k.panel(white, x - 0.02, y0, x + 0.02, y1, z + 0.02); }
  for (let j = 1; j < rows; j++) { const y = y0 + ((y1 - y0) * j) / rows; k.panel(white, x0, y - 0.02, x1, y + 0.02, z + 0.025); }
}

function casing(k: Kit, x0: number, y0: number, x1: number, y1: number, sill: boolean) {
  if (!k.hi) return;
  k.relief(white, x0 - 0.1, y0, x0 + 0.02, y1, 0.11);
  k.relief(white, x1 - 0.02, y0, x1 + 0.1, y1, 0.11);
  k.relief(white, x0 - 0.1, y1 - 0.02, x1 + 0.1, y1 + 0.12, 0.11);
  k.relief(white, x0 - 0.16, y1 + 0.12, x1 + 0.16, y1 + 0.2, 0.17);
  if (sill) k.relief(white, x0 - 0.14, y0 - 0.1, x1 + 0.14, y0 + 0.02, 0.18);
}

function triple(k: Kit, c: number, y: number) {
  const w = 2.6, x0 = c - w / 2, x1 = c + w / 2, y0 = y + 0.72, y1 = y + 2.9, h = 0.62;
  const g = k.glassFor({ glass, lit: 0.6 });
  if (k.lo) return k.panel(g, x0, y0, x1, y1, 0.08);
  k.panel(white, x0, y0, x1, y1, 0.03);
  const t = y1 - 0.62;
  panes(k, g, c - h + 0.06, y0 + 0.1, c + h - 0.06, t - 0.08, 4, 4);
  if (k.hi) k.panel(whiteD, c - h + 0.12, t + 0.1, c + h - 0.12, y1 - 0.12, 0.05);
  for (const s of [-1, 1]) {
    const a = c + s * (h + 0.12), b = c + s * (w / 2 - 0.1);
    panes(k, g, Math.min(a, b), y0 + 0.1, Math.max(a, b), y1 - 0.1, 2, 7);
    if (k.hi) k.relief(white, c + s * (h + 0.06) - 0.05, y0, c + s * (h + 0.06) + 0.05, y1, 0.09);
  }
  casing(k, x0, y0, x1, y1, true);
}

function light(k: Kit, g: Mat, x0: number, y0: number, x1: number, t: number, y1: number, cols: number, rows: number) {
  k.panel(g, x0, y0, x1, y1, 0.05);
  k.panel(white, x0, t - 0.08, x1, t + 0.1, 0.08);
  if (!k.hi) return;
  for (let i = 1; i < cols; i++) { const x = x0 + ((x1 - x0) * i) / cols; k.panel(white, x - 0.02, y0, x + 0.02, y1, 0.07); }
  for (let j = 1; j < rows; j++) { const y = y0 + ((t - 0.08 - y0) * j) / rows; k.panel(white, x0, y - 0.02, x1, y + 0.02, 0.075); }
}

function french(k: Kit, c: number, w: number, y: number, entry: boolean) {
  const h = 2.9, x0 = c - w / 2, x1 = c + w / 2, d = 0.85;
  const g = entry ? { ...glass, glow: 1.1 } : k.glassFor({ glass, lit: 0.6 });
  if (k.lo) return k.panel(g, x0 + 0.12, y + 0.3, x1 - 0.12, y + h - 0.12, 0.08);
  k.panel(white, x0, y, x1, y + h, 0.03);
  const t = y + 2.25;
  for (const s of [-1, 1]) {
    const a = c + s * 0.07, b = c + s * (d - 0.08);
    light(k, g, Math.min(a, b), y + 0.3, Math.max(a, b), t, y + h - 0.12, 3, 6);
    if (w > 2.4) {
      const e = c + s * (d + 0.12), f = c + s * (w / 2 - 0.12);
      light(k, g, Math.min(e, f), y + 0.55, Math.max(e, f), t, y + h - 0.12, 1, 5);
    }
  }
  casing(k, x0, y, x1, y + h, false);
}

function pendant(k: Kit, c: number, z: number) {
  if (k.lo) return;
  const y = BEAM - 0.95;
  k.cbox(lamp, c, y + 0.06, z, 0.22, 0.36, 0.22, 'bt');
  k.cbox(iron, c, y + 0.42, z, 0.32, 0.08, 0.32, '');
  if (!k.hi) return;
  k.cbox(iron, c, y, z, 0.18, 0.06, 0.18, 't');
  k.cbox(iron, c, y + 0.5, z, 0.03, BEAM - y - 0.5, 0.03, 'bt');
  for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as P2[]) k.cbox(iron, c + a * 0.11, y + 0.06, z + b * 0.11, 0.03, 0.36, 0.03, 'bt');
}

function sash(k: Kit, c: number, y: number, w = 1.1, h = 2.1) {
  const g = k.glassFor({ glass, lit: 0.4 });
  if (k.lo) return k.panel(g, c - w / 2, y, c + w / 2, y + h, 0.08);
  k.panel(white, c - w / 2 - 0.08, y - 0.04, c + w / 2 + 0.08, y + h + 0.08, 0.03);
  panes(k, g, c - w / 2 + 0.04, y + 0.06, c + w / 2 - 0.04, y + h - 0.04, 3, 6, 0.06);
  if (!k.hi) return;
  k.relief(stone, c - w / 2 - 0.14, y - 0.16, c + w / 2 + 0.14, y - 0.04, 0.14);
  k.relief(white, c - w / 2 - 0.12, y + h + 0.04, c + w / 2 + 0.12, y + h + 0.2, 0.1);
}

function post(k: Kit, c: number, y: number) {
  const hw = 0.36, side = 0.12, d = 0.08, foot = 0.26;
  k.solid(c - hw, y, -d, c + hw, BEAM, d);
  if (k.lo) return k.panel(white, c - hw, y, c + hw, BEAM, d);
  k.box(white, c - hw, y, -d, c - hw + side, BEAM, d, 'bt');
  k.box(white, c + hw - side, y, -d, c + hw, BEAM, d, 'bt');
  k.box(white, c - hw - 0.02, y, -d - 0.02, c + hw + 0.02, y + foot, d + 0.02, 'b');
  k.box(white, c - hw, BEAM - 0.12, -d, c + hw, BEAM, d, 'tew');
  const r = hw - side, y0 = y + foot, n = 3, ch = (BEAM - 0.12 - y0) / n, seg = k.hi ? 8 : 3, t = 0.04;
  for (const s of [-1, 1]) {
    const at = (i: number): P2 => {
      const f = i / seg;
      return [c + s * (r - 0.03) * Math.sin(Math.PI * f), y0 + f * ch];
    };
    for (let i = 0; i < n * seg; i++) {
      const [ax, ay] = at(i), [bx, by] = at(i + 1), z = 0.01 * s;
      k.quad2(white, [ax - t, ay, z], [ax + t, ay, z], [bx + t, by, z], [bx - t, by, z]);
      if (k.hi) k.quad2(whiteD, [ax, ay, -0.03], [ax, ay, 0.03], [bx, by, 0.03], [bx, by, -0.03]);
    }
  }
}

function pier(k: Kit, x0: number, x1: number, back: [number, number], y: number) {
  k.box(white, x0, y, -0.1, x1, BEAM, 0.1, 'bt');
  k.box(white, back[0], y, -0.8, back[1], BEAM, -0.1, 'bts');
  k.solid(x0, y, -0.1, x1, BEAM, 0.1);
  k.solid(back[0], y, -0.8, back[1], BEAM, -0.1);
  if (!k.hi) return;
  k.panel(whiteD, x0 + 0.14, y + 0.4, x1 - 0.14, BEAM - 0.3, 0.11);
  k.panel(white, x0 + 0.18, y + 0.44, x1 - 0.18, BEAM - 0.34, 0.12);
  k.box(white, x0 - 0.02, y, -0.1, x1 + 0.02, y + 0.26, 0.12, 'bn');
}

function valance(k: Kit, x0: number, x1: number, z: number) {
  if (k.lo) return;
  const drop = 0.1;
  k.panel(white, x0, BEAM - drop, x1, BEAM, z);
  if (!k.hi) return;
  k.quad(white, [x1, BEAM - drop, z - 0.03], [x0, BEAM - drop, z - 0.03], [x0, BEAM, z - 0.03], [x1, BEAM, z - 0.03]);
  const n = Math.round((x1 - x0) / 0.34), w = (x1 - x0) / n, y = BEAM - drop;
  for (let i = 0; i < n; i++) {
    const c = x0 + (i + 0.5) * w, r = w / 2, seg = 5;
    const arc: V3[] = [[c, y, z]];
    for (let j = 0; j <= seg; j++) { const a = Math.PI + (Math.PI * j) / seg; arc.push([c + Math.cos(a) * r, y + Math.sin(a) * r * 1.15, z]); }
    k.poly(white, arc);
  }
}

function railing(k: Kit, x0: number, x1: number, y: number, curlA = false, curlB = false) {
  const top = y + 0.92, low = y + 0.1;
  k.solid(x0, y - 1, -0.06, x1, top, 0.06);
  if (k.lo) return;
  k.box(white, x0, top - 0.03, -0.03, x1, top + 0.03, 0.03, '');
  k.box(white, x0, low - 0.02, -0.025, x1, low + 0.02, 0.025, 'ew');
  const gap = k.hi ? 0.24 : 0.9, n = Math.max(1, Math.round((x1 - x0) / gap));
  for (let i = 0; i <= n; i++) {
    const x = x0 + 0.03 + ((x1 - x0 - 0.06) * i) / n, w = k.hi ? 0.02 : 0.05;
    if (k.hi) k.box(white, x - w, low, -w, x + w, top, w, 'bt');
    else k.quad2(white, [x - w, low, 0], [x + w, low, 0], [x + w, top, 0], [x - w, top, 0]);
  }
  if (!k.hi) return;
  for (const [on, x, s] of [[curlA, x0, -1], [curlB, x1, 1]] as [boolean, number, number][]) {
    if (!on) continue;
    const path: V3[] = [];
    for (let i = 0; i <= 8; i++) {
      const a = Math.PI / 2 - (i / 8) * Math.PI * 1.6, r = 0.1 - i * 0.007;
      path.push([x + s * Math.cos(a) * r, top - 0.1 + Math.sin(a) * r, 0]);
    }
    k.tube(white, path, 0.025, 4);
  }
}

function stairs(k: Kit, c: number, w: number, top: number) {
  for (let i = 0; i < 3; i++) {
    const hw = w / 2 + i * 0.45;
    k.box(step, c - hw, -0.6, 0.15, c + hw, top - (top * (i + 1)) / 4, 0.25 + (i + 1) * 0.38, 'bn');
  }
  k.ramp(c - w / 2, c + w / 2, 0.2, 1.7, top, -0.05);
}

const up: V3 = [0, 1, 0];
function face(k: Kit, m: Mat, pts: V3[], dir: V3 = up) { k.polyTo(m, pts, dir); }

function seams(k: Kit, a: V3, b: V3, c: V3, d: V3) {
  if (k.lo) return;
  const len = Math.hypot(b[0] - a[0], b[2] - a[2]), n = Math.round(len / (k.hi ? 0.6 : 1.5));
  const ux = (b[0] - a[0]) / len, uz = (b[2] - a[2]) / len, w = k.hi ? 0.025 : 0.06;
  const at = (p: V3, q: V3, f: number, o: number, lift: number): V3 => [p[0] + (q[0] - p[0]) * f + ux * o, p[1] + (q[1] - p[1]) * f + lift, p[2] + (q[2] - p[2]) * f + uz * o];
  for (let i = 1; i < n; i++) {
    const f = i / n;
    if (k.hi) for (const s of [-1, 1]) face(k, seamM, [at(a, b, f, s * w, 0), at(c, d, f, s * w, 0), at(c, d, f, 0, 0.05), at(a, b, f, 0, 0.05)], [ux * s, 1, uz * s]);
    else face(k, seamM, [at(a, b, f, -w, 0.04), at(a, b, f, w, 0.04), at(c, d, f, w, 0.04), at(c, d, f, -w, 0.04)]);
  }
}

function slope(k: Kit, a: V3, b: V3, c: V3, d: V3) { face(k, roof, [a, b, d, c]); seams(k, a, b, c, d); }

function roofs(k: Kit) {
  const top = CROWN + RISE, deckY = (x: number) => CROWN + RISE * (1 - Math.abs(x - RIDGE_X) / (RIDGE_X - X0));
  const west = X0 - 0.35, east = 2 * RIDGE_X - X0, yw = deckY(west), ye = deckY(east);
  for (const [x, y] of [[west, yw], [east, ye]] as P2[]) slope(k, [x, y, Z0], [x, y, Z1], [RIDGE_X, top, Z0], [RIDGE_X, top, Z1]);
  if (k.mid) k.box(seamM, RIDGE_X - 0.15, top - 0.08, Z0, RIDGE_X + 0.15, top + 0.06, Z1);
  k.box(white, west, yw - 0.3, Z0, X0, yw, Z1, 'nset');
  k.wall(brick, INNER, BEAM, ye);
  for (const [z, s] of [[Z0, -1], [Z1, 1]] as P2[]) face(k, brick, [[X0, CROWN, z], [east, CROWN, z], [RIDGE_X, top, z]], [0, 0, s]);

  const o = 0.25, fx = (z: number) => frontX(z) + o;
  const skirt: XZ[] = [[WALL, VZ0 - o], [fx(VZ0 - o), VZ0 - o], [fx(VZ1 + o), VZ1 + o], [WALL, VZ1 + o]];
  k.prism(white, skirt, BEAM, EAVE, deckRoof);
  k.cap(ceiling, skirt, BEAM, true);
  if (k.mid) {
    k.band(white, skirt, EAVE - 0.14, EAVE + 0.02, 0.14);
    if (k.hi) { k.band(whiteD, skirt, EAVE - 0.24, EAVE - 0.14, 0.06); k.band(white, skirt, BEAM, BEAM + 0.08, 0.04); }
  }

  const m0 = AZC - 4.3, m1 = AZC + 4.3, peak = 8.1, end = RIDGE_X;
  const arm = rect(AX, AZ0, X0, AZ1);
  k.cap(flatRoof, arm, ARM);
  k.parapet(brick, arm, ARM, 0.4, 0.3);
  if (k.hi) k.band(stone, arm, ARM + 0.3, ARM + 0.42, 0.05);
  for (const m of [m0, m1]) slope(k, [AX, ARM, m], [end, ARM, m], [AX, peak, AZC], [end, peak, AZC]);
  if (k.mid) k.box(seamM, AX, peak - 0.08, AZC - 0.15, end, peak + 0.06, AZC + 0.15);
  face(k, brick, [[AX, ARM, m0], [AX, ARM, m1], [AX, peak, AZC]], [-1, 0, 0]);
  face(k, roof, [[end, ARM, m0], [end, ARM, m1], [end, peak, AZC]], [1, 0, 0]);
  if (k.mid) for (const m of [m0, m1]) k.beam(white, [AX, ARM, m], [AX, peak, AZC], 0.2, 0.25);

  for (const z of [368.2, 380.6]) {
    const T = 11.2;
    k.cbox(brick, 596.3, ARM, z, 1.5, T - ARM, 2.6);
    if (k.mid) {
      k.cbox(stone, 596.3, T, z, 1.7, 0.25, 2.8, '');
      k.cap(flue, rect(595.85, z - 1.0, 596.75, z + 1.0), T + 0.27);
    }
    if (k.hi) k.cbox(stone, 596.3, T - 0.8, z, 1.6, 0.18, 2.7, '');
  }
}

const model: Model = {
  key: 'lar_lounge',
  name: 'Lincoln Avenue Residence Halls',
  ref: [590.8, 354.9, 627.2, 391.9],
  match: /(?!)/,
  ids: ['osm:way/1374193525'],
  datum: [630, 373.3],
  doors: [{ at: [626.9, 373.3], main: true }],
  doorStyle: { trim: white, leaf: white, w: 1.6, h: 2.5 },
  view: [1, 0],
  ownCollision: true,
  height: 5,
  build(k, s) {
    const body: XZ[] = [[AX, AZ0], [X0, AZ0], [X0, Z0], [WALL, Z0], [WALL, Z1], [X0, Z1], [X0, AZ1], [AX, AZ1]];
    k.prism(brick, rect(X0, Z0, WALL, Z1), -3, CROWN, null);
    k.prism(brick, rect(AX, AZ0, X0, AZ1), -3, ARM, null);
    k.solidPrism(body, -3, CROWN);
    roofs(k);

    for (const d of s.doors) if (d.at[0] > 621) d.done = true;

    const edges = s.adopt(edgesOf(body).filter((e) => e.mid[0] < X0 + 0.1), 5);
    for (const e of edges) {
      const c = e.mid[0] < X0 ? ARM : CROWN;
      k.wall(white, e, c - 0.45, c - 0.1, 0.08);
      if (k.hi) k.on(e, () => k.relief(white, 0, c - 0.2, e.len, c - 0.06, 0.2));
      const n = Math.max(1, Math.floor((e.len - 2) / 4.4));
      k.on(e, () => {
        for (let i = 0; i < n; i++) {
          const u = (e.len * (i + 0.5)) / n;
          if (!e.clear(u, 1.3, 0.8)) continue;
          sash(k, u, 1.6);
          if (s.ground(...e.at(u, 1)) < -1.6 && k.mid && i % 2) sash(k, u, -0.9, 1.1, 0.9);
        }
      });
    }

    const F = (u: number) => OUTER.at(u + INSET);
    const deck: XZ[] = [[WALL, VZ0], [frontX(VZ0), VZ0], [frontX(VZ1), VZ1], [WALL, VZ1]];
    k.prism(brick, deck, -3, DECK, step);
    if (k.mid) k.band(stone, deck, DECK - 0.12, DECK + 0.01, 0.06);
    k.solidPrism(deck, -3, DECK);
    k.on(INNER, () => {
      for (let i = 0; i < 9; i++) {
        const c = (posts[i] + posts[i + 1]) / 2, u = INNER.u(...F(c));
        if (i === 4) french(k, u, 3.5, DECK, true);
        else if (i === 3 || i === 5) french(k, u, 2.8, DECK, false);
        else triple(k, u, DECK);
        if (i % 2 === 0) pendant(k, u, 2.4);
      }
      k.light([INNER.len / 2, 3.2, 2.5], 0xffc98a, 1, 16);
    });
    k.on(OUTER.sub(INSET, INSET + L), () => {
      posts.forEach((u) => post(k, u, DECK));
      pier(k, -INSET + 0.1, -0.36, [-INSET + 0.1, -INSET + 0.3], DECK);
      pier(k, L + 0.36, L + INSET - 0.1, [L + INSET - 0.3, L + INSET - 0.1], DECK);
      valance(k, 0, L, 0.05);
      for (let i = 0; i < 9; i++) {
        if (i === 4) continue;
        const a = posts[i] + 0.4, b = posts[i + 1] - (i === 3 ? 0.62 : 0.4);
        railing(k, i === 5 ? a + 0.22 : a, b, DECK, i === 5, i === 3);
      }
      stairs(k, MID, CENTRE - 0.8, DECK);
    });
    const e2 = new Edge([WALL + 0.6, VZ1 - 0.25], [frontX(VZ1) - 0.85, VZ1 - 0.25]);
    k.on(e2, () => { railing(k, 0, e2.len, DECK); valance(k, -0.6, e2.len + 0.1, 0.3); });
    k.on(new Edge([625.6, VZ0], [622.7, VZ0]), () => {
      for (let i = 0; i < 3; i++) k.box(step, 0, -0.6, -0.1, 2.9, DECK - (DECK * (i + 1)) / 4, (i + 1) * 0.36, 'bn');
      k.ramp(0, 2.9, 0, 1.5, DECK, -0.05);
    });
  },
};

export default model;
