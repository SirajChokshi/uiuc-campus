import { M, add, circle, cross, lerp, mat, norm, scale, sub, tint, type Kit, type Mat, type P2, type V3 } from '../kit.ts';
import type { Model } from '../site.ts';

const brick = mat('brick', 0x8a4a38);
const course = mat('brick', 0x804534);
const reveal = mat('brick', 0x7e4434);
const lime = mat('stone', 0xd4cdbb);
const limeEdge = mat('plain', 0xd6cfbd);
const steel = mat('plain', 0x30353a, { r: 0.5, m: 0.45 });
const deck = mat('plain', 0x3a3e42, { r: 0.6, m: 0.4 });
const roofM = mat('metal', 0x3c434c, { r: 0.45, m: 0.5 });
const roofSeam = mat('plain', 0x4a525c, { r: 0.45, m: 0.5 });
const bellM = mat('plain', 0x5e4c33, { r: 0.42, m: 0.6 });
const bellIn = mat('plain', 0x2e261a, { r: 0.6, m: 0.4 });
const paver = mat('pavers', 0xb8a394);
const sealDark = mat('plain', 0x4a4034, { r: 0.45, m: 0.6 });
const sealGold = mat('plain', 0xb89a62, { r: 0.4, m: 0.7 });

const CX = 0.8, CZ = 518.5, R2 = Math.SQRT2;
const D = 5.5, S = 0.75, G = 0.7, T = 1.15, CUT = 0.45;
const YU = 18.2, RU = 4.4, A = 2.45, YC = 34.5, RC = 2.1, AC = 3.7, TOP = YC + RC;
const EAVE = 48.1, APEX = 52.9;

function slot(y: number) {
  if (y <= YU) return S;
  if (y < YU + RU) { const t = (YU + RU - y) / RU; return S + (A - S) * Math.sqrt(1 - t * t); }
  if (y <= YC) return A;
  const t = Math.min(1, (TOP - y) / RC);
  return A + (AC - A) * Math.sqrt(Math.max(0, 1 - t * t));
}
const U0 = S * R2, U1 = (D - G) * R2;
const P = (u: number, y: number, d = 0): V3 => [u, y, -d];
function back(y: number): [P2, P2] {
  const f = Math.min(1, Math.max(0, (y - YU) / RU)), o = slot(y) * R2;
  const lim = Math.max(0.35, Math.min(1, (U1 - o - 0.3) / 2.6));
  const ta = (T + 0.6 * f) * lim, tb = (T - 0.25 * f) * lim, ca = CUT + (1 - CUT) * f;
  return [[o + ca * ta, ta], [U1 - CUT * tb, tb]];
}

const AU = (U0 + U1) / 2 + 0.1, AW = 1.5, AS = 6.2, AR = 1.8;

function archLine(w: number, n: number): P2[] {
  const rise = AR - (AW - w), o: P2[] = [[AU - w, -3], [AU - w, 3]];
  for (let i = 0; i <= n; i++) { const t = Math.PI - (Math.PI * i) / n; o.push([AU + Math.cos(t) * w, AS + Math.sin(t) * rise]); }
  o.push([AU + w, 3], [AU + w, -3]);
  return o;
}

function pier(k: Kit) {
  const L = AU - AW, Rr = AU + AW, out: V3 = [0, 0, 1], inn: V3 = [0, 0, -1];
  const q = (m: Mat, to: V3, ...p: V3[]) => k.polyTo(m, p, to);
  const B0 = U0 + CUT * T, B1 = U1 - CUT * T;
  const ends = (ya: number, yb: number, end: Mat) => {
    const [a0, a1] = back(ya), [b0, b1] = back(yb);
    q(end, [-1, 0.2, -0.3], P(slot(ya) * R2, ya), P(a0[0], ya, a0[1]), P(b0[0], yb, b0[1]), P(slot(yb) * R2, yb));
    q(brick, [1, 0, -0.3], P(U1, ya), P(a1[0], ya, a1[1]), P(b1[0], yb, b1[1]), P(U1, yb));
  };
  const slab = (ya: number, yb: number, end: Mat) => {
    const [a0, a1] = back(ya), [b0, b1] = back(yb);
    q(brick, out, P(slot(ya) * R2, ya), P(U1, ya), P(U1, yb), P(slot(yb) * R2, yb));
    q(brick, inn, P(a0[0], ya, a0[1]), P(a1[0], ya, a1[1]), P(b1[0], yb, b1[1]), P(b0[0], yb, b0[1]));
    ends(ya, yb, end);
  };

  for (const [d, to, e0, e1] of [[0, out, U0, U1], [T, inn, B0, B1]] as [number, V3, number, number][]) for (const [ya, yb] of [[-3, 3], [3, 9]]) {
    q(brick, to, P(e0, ya, d), P(L, ya, d), P(L, yb, d), P(e0, yb, d));
    q(brick, to, P(Rr, ya, d), P(e1, ya, d), P(e1, yb, d), P(Rr, yb, d));
  }
  ends(-3, 3, brick); ends(3, 9, brick);
  const n = k.pick(14, 8, 5), steps = k.pick(7, 3, 1), run = 0.8;
  const outer = archLine(AW, n);
  let prev = outer;
  const fill = (m: Mat, a: P2[], b: P2[], d: number, to: V3) => {
    for (let i = 0; i < a.length - 1; i++) q(m, to, P(a[i][0], a[i][1], d), P(a[i + 1][0], a[i + 1][1], d), P(b[i + 1][0], b[i + 1][1], d), P(b[i][0], b[i][1], d));
  };
  const spandrel = (d: number, to: V3) => {
    for (let i = 2; i <= n + 1; i++) q(brick, to, P(outer[i][0], outer[i][1], d), P(outer[i + 1][0], outer[i + 1][1], d), P(outer[i + 1][0], 9, d), P(outer[i][0], 9, d));
  };
  spandrel(0, out); spandrel(T, inn);
  for (let i = 0; i < steps; i++) {
    const next = archLine(steps === 1 ? AW - 0.3 : AW - (0.5 * (i + 1)) / steps, n);
    const d0 = (run * i) / steps, d1 = i === steps - 1 ? T : (run * (i + 1)) / steps;
    fill(reveal, prev, next, d0, out);
    for (let j = 0; j < next.length - 1; j++) {
      const [x0, y0] = next[j], [x1, y1] = next[j + 1];
      q(reveal, [y1 - y0, x0 - x1, 0], P(x0, y0, d0), P(x1, y1, d0), P(x1, y1, d1), P(x0, y0, d1));
    }
    prev = next;
  }
  fill(brick, outer, prev, T, inn);
  if (k.hi) {
    const b: P2[] = outer.map(([x, y]) => [AU + (x - AU) * ((AW + 0.3) / AW), AS + (y - AS) * ((AR + 0.3) / AR)]);
    fill(course, outer.slice(2, -2), b.slice(2, -2), -0.03, out);
  }

  slab(9, YU, brick);
  const nc = k.pick(14, 8, 4), nt = k.pick(8, 5, 3), ys: number[] = [];
  for (let i = 0; i <= nc; i++) ys.push(YU + RU * (1 - Math.cos((Math.PI / 2) * (i / nc))));
  for (let i = 0; i <= nt; i++) ys.push(YC + RC * (1 - Math.cos((Math.PI / 2) * (i / nt))));
  const edge: P2[] = ys.map((y) => [slot(y) * R2, y]);
  for (let i = 0; i < ys.length - 1; i++) slab(ys[i], ys[i + 1], lime);
  const [t0, t1] = back(TOP);
  q(lime, [0, 1, 0], P(AC * R2, TOP), P(U1, TOP), P(t1[0], TOP, t1[1]), P(t0[0], TOP, t0[1]));
  const mw = 0.4, inner: P2[] = edge.map(([x, y], i) => {
    const a = edge[Math.max(0, i - 1)], b = edge[Math.min(edge.length - 1, i + 1)];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]), nx = (b[1] - a[1]) / l, ny = -(b[0] - a[0]) / l;
    return [Math.min(x + nx * mw, U1), Math.min(y + ny * mw, TOP - mw)];
  });
  inner[inner.length - 1] = [U1, TOP - mw];
  fill(limeEdge, edge, inner, -0.04, out);
  q(limeEdge, out, P(AC * R2, TOP, -0.04), P(U1, TOP, -0.04), P(U1, TOP - mw, -0.04));
  if (k.hi) {
    for (let i = 0; i < edge.length - 1; i++) {
      const [x0, y0] = inner[i], [x1, y1] = inner[i + 1];
      q(limeEdge, [y1 - y0, x0 - x1, 0], P(x0, y0, 0), P(x1, y1, 0), P(x1, y1, -0.04), P(x0, y0, -0.04));
    }
    for (let y = 11; y < YC - 1; y += 3.6) k.box(course, slot(y + 0.3) * R2 + (y > YU ? 0.55 : 0), y, 0, U1, y + 0.094, 0.03, 'n');
  }

  const [c0, c1] = back(YC);
  k.solidPrism([[U0, 0], [L + 0.25, 0], [L + 0.25, -T], [B0, -T]], -3, AS);
  k.solidPrism([[Rr - 0.25, 0], [U1, 0], [B1, -T], [Rr - 0.25, -T]], -3, AS);
  k.solidPrism([[U0, 0], [U1, 0], [B1, -T], [B0, -T]], AS + 0.6, YU);
  k.solidPrism([[A * R2, 0], [U1, 0], [c1[0], -c1[1]], [c0[0], -c0[1]]], YU, YC);
}

function bell(k: Kit, x: number, y: number, z: number, r: number) {
  const h = r * 1.6, y0 = y - h - 0.08;
  if (k.lo) { k.lathe(bellM, x, y0, z, [[r, 0], [r * 0.5, h]], 5); return; }
  const prof: P2[] = k.hi && r > 0.2
    ? [[r, 0], [r * 1.02, h * 0.05], [r * 0.9, h * 0.12], [r * 0.72, h * 0.3], [r * 0.6, h * 0.55], [r * 0.56, h * 0.8], [r * 0.46, h * 0.93], [r * 0.25, h], [0, h]]
    : [[r, 0], [r * 0.68, h * 0.35], [r * 0.54, h * 0.85], [0, h]];
  const seg = r > 0.2 ? 14 : 8;
  k.lathe(bellM, x, y0, z, prof, seg);
  k.lathe(bellIn, x, y0, z, [[0, h * 0.5], [r, 0]], seg);
  if (k.hi) {
    k.cbox(steel, x, y - 0.14, z, r * 0.9, 0.16, Math.max(0.08, r * 0.4), '');
    if (r > 0.2) k.ball(steel, x, y0 + 0.02, z, r * 0.13, r * 0.16, r * 0.13, 6);
  }
}

const BX = 3.05, BZ = 1.75, BO = 4.0;
const HEX: P2[] = [[-BO, 0], [-BX, -BZ], [BX, -BZ], [BO, 0], [BX, BZ], [-BX, BZ]];
const TRAYS = [36.9, 38.9, 40.1, 42.8, 44.3, 47.3];

function belfry(k: Kit) {
  const pw = k.lo ? 0.36 : 0.24;
  for (const [x, z] of HEX) {
    k.cbox(steel, x, YC - 0.6, z, pw, EAVE - 0.3 - (YC - 0.6), pw, 'bt');
    if (k.hi) for (const y of TRAYS) k.cbox(steel, x, y - 0.15, z, 0.36, 0.6, 0.36, '');
  }
  for (const s of [-1, 1]) k.box(steel, s * 3.95 - 0.2, YC - 0.9, -1.3, s * 3.95 + 0.2, YC - 0.5, 1.3, '');
  TRAYS.forEach((y, t) => {
    for (let i = 0; i < 6; i++) {
      const [ax, az] = HEX[i], [bx, bz] = HEX[(i + 1) % 6];
      k.beam(steel, [ax, y + 0.095, az], [bx, y + 0.095, bz], 0.2, 0.3);
      if (az === bz || t === TRAYS.length - 1 || k.lo) continue;
      const y2 = TRAYS[t + 1];
      if ((t + i) % 2) k.beam(steel, [ax, y + 0.3, az], [bx, y2, bz], 0.08); else k.beam(steel, [bx, y + 0.3, bz], [ax, y2, az], 0.08);
      if (k.hi) for (let r = y + 1.1; r < y2 - 0.3; r += 0.9) k.beam(steel, [ax, r, az], [bx, r, bz], 0.06);
    }
    if (k.lo) return;
    k.box(steel, -BO, y, -0.12, BO, y + 0.26, 0.12, '');
    if (k.hi) for (const x of [-BX, BX]) k.box(steel, x - 0.05, y + 0.08, -BZ, x + 0.05, y + 0.22, BZ, '');
    if (t === 0) k.box(deck, -BX, y + 0.22, -1.1, BX, y + 0.3, 1.1, '');
  });
  const xs = [-2.35, -1.3, 0, 1.3, 2.35];
  const big = [[0.26, 0.42, 0.62, 0.44, 0.28], [0.27, 0.43, 0.6, 0.41, 0.27], [0.25, 0.4, 0.58, 0.42, 0.26]];
  [TRAYS[1], TRAYS[3], TRAYS[5]].forEach((y, i) => xs.forEach((x, j) => bell(k, x, y, 0, big[i][j])));
  bell(k, 0, TRAYS[0], 0, 0.7);
  if (k.lo) return;
  for (const y of [TRAYS[2], TRAYS[4]]) for (const z of [-1.35, 1.35]) {
    k.box(steel, -BX, y - 0.04, z - 0.05, BX, y + 0.09, z + 0.05, '');
    if (!k.hi) for (const x of [-BX, BX]) k.box(steel, x - 0.05, y, z, x + 0.05, y + 0.09, Math.sign(z) * BZ, '');
    for (let i = -3; i <= 3; i++) bell(k, i * 0.82, y - 0.04, z, 0.13 + 0.015 * Math.abs(i));
  }
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) bell(k, sx * (BX + BO) / 2, TRAYS[3], (sz * BZ) / 2, 0.24);
  k.light([0, 41.5, 0], 0xffd9a0, 1.6, 16);
}

function roof(k: Kit) {
  const E: P2[] = [[-4.95, 0], [-3.4, -2.3], [3.4, -2.3], [4.95, 0], [3.4, 2.3], [-3.4, 2.3]];
  const ridge = (x: number): V3 => [Math.sign(x) * 2.95, APEX, 0];
  k.prism(steel, E, EAVE - 0.5, EAVE, null, true);
  for (let i = 0; i < 6; i++) {
    const a: V3 = [E[i][0], EAVE, E[i][1]], b: V3 = [E[(i + 1) % 6][0], EAVE, E[(i + 1) % 6][1]];
    const ra = ridge(a[0]), rb = ridge(b[0]), quad = ra[0] !== rb[0];
    k.polyTo(roofM, quad ? [a, b, rb, ra] : [a, b, ra], [0, 1, 0]);
    if (k.mid) k.beam(roofSeam, a, ra, 0.12);
    if (!k.hi) continue;
    let n = norm(cross(sub(b, a), sub(ra, a)));
    if (n[1] < 0) n = scale(n, -1);
    const len = Math.hypot(b[0] - a[0], b[2] - a[2]), t = norm(sub(b, a)), o = scale(n, 0.03);
    const up = norm(cross(n, t)), U = up[1] < 0 ? scale(up, -1) : up;
    const loc = (p: V3): P2 => { const v = sub(p, a); return [v[0] * t[0] + v[2] * t[2], v[0] * U[0] + v[1] * U[1] + v[2] * U[2]]; };
    const ring: P2[] = (quad ? [b, rb, ra, a] : [b, ra, a]).map(loc);
    const cnt = Math.round(len / 0.45);
    for (let j = 1; j < cnt; j++) {
      const s = (len * j) / cnt;
      let top = 0;
      for (let e = 0; e < ring.length - 1; e++) {
        const [s0, v0] = ring[e], [s1, v1] = ring[e + 1];
        if (s >= Math.min(s0, s1) && s <= Math.max(s0, s1) && Math.abs(s1 - s0) > 1e-6) top = Math.max(top, v0 + ((v1 - v0) * (s - s0)) / (s1 - s0));
      }
      const p = add(add(a, scale(t, s)), o);
      if (top > 0.4) k.beam(roofSeam, p, add(p, scale(U, top - 0.08)), 0.05, 0.06);
    }
  }
  if (k.mid) k.beam(roofSeam, [-3, APEX, 0], [3, APEX, 0], 0.16, 0.12);
}

function railing(k: Kit, a: V3, b: V3) {
  if (k.lo) return;
  const up = (p: V3, h: number): V3 => [p[0], p[1] + h, p[2]];
  k.beam(steel, up(a, 1.05), up(b, 1.05), 0.06);
  const len = Math.hypot(b[0] - a[0], b[2] - a[2]), n = Math.max(1, Math.round(len / 1.3));
  for (let i = 0; i <= n; i++) { const p = lerp(a, b, i / n); k.beam(steel, p, up(p, 1.05), 0.05); }
  if (k.hi) for (const h of [0.3, 0.55, 0.8]) k.beam(steel, up(a, h), up(b, h), 0.025);
}

function landings(k: Kit) {
  const l = 3.75, w = 1.25;
  [8.4, 11.2, 13.6, 15.9, 18.1].forEach((y, i) => {
    if (k.lo && i % 2) return;
    k.box(deck, -w, y, -l, w, y + 0.32, l, '');
    k.box(deck, -l - 0.1, y + 0.03, -w, l + 0.1, y + 0.29, w, '');
    if (k.lo) return;
    for (const s of [-1, 1]) {
      railing(k, [-w, y + 0.32, s * (l - 0.1)], [w, y + 0.32, s * (l - 0.1)]);
      railing(k, [s * l, y + 0.32, -w], [s * l, y + 0.32, w]);
      if (i === 0 && k.mid) for (const g of [-1, 1]) k.extrude(steel, [[g * 1.3, y + 0.05], [g * 0.35, y + 0.05], [g * 1.3, y - 0.9]], s * 3.4 - 0.15, s * 3.4 + 0.15, [], true);
    }
  });
  k.solid(-w, 8.4, -l, w, 8.7, l);
  for (const [y, railed] of [[23.3, 0], [27.4, 0], [31.4, 1]]) {
    const x = A + 0.2, h = 1.7;
    for (const z of [-h, h]) k.box(steel, -x, y, z - 0.12, x, y + 0.4, z + 0.12, '');
    k.box(deck, -x, y + 0.25, -h, x, y + 0.35, h, '');
    if (railed) for (const z of [-h, h]) railing(k, [-A, y + 0.4, z], [A, y + 0.4, z]);
    if (k.hi) for (const z of [-h, h]) for (const s of [-1, 1]) k.beam(steel, [s * (A + 0.05), y - 0.8, z], [s * (A - 0.8), y + 0.05, z], 0.12);
  }
  k.box(steel, -A - 0.2, YC - 0.3, -0.2, A + 0.2, YC + 0.05, 0.2, '');
}

function plaza(k: Kit, g: number) {
  const R = 8.2;
  k.prism(paver, [[-R, -R], [R, -R], [R, R], [-R, R]], -3, g + 0.05);
  if (k.lo) return;
  const y = g + 0.05;
  k.cap(tint(paver, 0.8), [circle(0, 0, 2.3, 32), circle(0, 0, 2.0, 32)], y + 0.03);
  k.cap(sealGold, circle(0, 0, 1.75, 40), y + 0.03);
  k.cap(sealDark, circle(0, 0, 1.65, 40), y + 0.06);
  if (!k.hi) return;
  k.cap(sealGold, [circle(0, 0, 0.98, 40), circle(0, 0, 0.93, 40)], y + 0.09);
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), r = i % 2 ? 0.6 : 0.8;
    k.polyTo(sealGold, [[c * 0.3 - s * 0.04, y + 0.09, s * 0.3 + c * 0.04], [c * 0.3 + s * 0.04, y + 0.09, s * 0.3 - c * 0.04], [c * r, y + 0.09, s * r]], [0, 1, 0]);
  }
  k.cap(sealGold, circle(0, 0, 0.24, 16), y + 0.09);
  k.rotX(-Math.PI / 2, () => {
    k.sign({ text: 'UNIVERSITY OF ILLINOIS', fg: 0xc8aa70 }, 0, 1.2, 1.7, 0.22, y + 0.09);
    k.sign({ text: 'CHARTERED 1867', fg: 0xc8aa70 }, 0, -1.2, 1.4, 0.22, y + 0.09);
  });
}

export default {
  key: 'mcfarland',
  name: 'McFarland Memorial Bell Tower',
  ref: [-4.4, 514.4, 6.0, 522.6],
  match: /\bmc ?farland\b.*\b(tower|carillon|bells?)\b|\b(tower|carillon)\b.*\bmc ?farland\b|^(the )?((south quad|uiuc|illinois) )?(bell tower|carillon)$/,
  alias: ['mcfarland_bell_tower', 'bell_tower'],
  rigid: true,
  range: 1.8,
  height: 53,
  ownCollision: true,
  view: [0, -1],
  doors: [{ at: [CX, 514.4], main: true }, { at: [CX, 522.6] }],
  build(k, s) {
    for (const d of s.doors) d.done = true;
    const g = Math.min(1, Math.max(-1, s.ground(CX, CZ) || 0));
    k.at(CX, 0, CZ, 0, () => {
      plaza(k, g);
      for (const sx of [1, -1]) for (const sz of [1, -1]) k.at(0, 0, 0, 0, () => k.at(0, 0, D, Math.PI / 4, () => pier(k)), [sx, 1, sz]);
      landings(k);
      belfry(k);
      roof(k);
      k.solid(-BX, TRAYS[0], -BZ, BX, EAVE, BZ);
      k.light([0, 7, 0], 0xffc98a, 1.3, 14);
      for (const sz of [-1, 1]) {
        k.light([0, 24, sz * 5], 0xffd9a0, 1.2, 16);
        if (k.mid) for (const sx of [-1, 1]) {
          k.cbox(steel, sx * 4.6, g + 0.05, sz * 4.6, 0.4, 0.15, 0.4);
          k.cbox(M.lamp, sx * 4.6, g + 0.2, sz * 4.6, 0.28, 0.04, 0.28);
        }
      }
    });
  },
} satisfies Model;
