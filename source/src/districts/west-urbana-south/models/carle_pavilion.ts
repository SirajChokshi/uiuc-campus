import { mat, tint, type Kit, type Mat, type P2, type V3 } from '../../../modules/landmarks/kit.ts';
import type { Model } from '../../../modules/landmarks/site.ts';

const stone = mat('concrete', 0xbcb09c);
const trim = mat('plain', 0xc4b9a4);
const groove = mat('plain', 0x756b5c);
const recess = mat('concrete', 0xb2a692);
const inner = mat('concrete', 0xb0a692);
const tile = mat('tile', 0xa9553a);
const tileRib = mat('plain', 0xb05c3e, { r: 0.7 });
const tileEdge = mat('plain', 0x7a3a28, { r: 0.7 });
const seam = mat('plain', 0xa9553c, { r: 0.5, m: 0.25 });
const seamRib = mat('plain', 0x8e4531, { r: 0.5, m: 0.25 });
const eave = mat('plain', 0x7a3f2c);
const rafter = mat('plain', 0x5e3022);
const floorM = mat('pavers', 0xbdb5a6);
const apron = mat('concrete', 0x9e9a92);
const doorM = mat('plain', 0xd6d3cb, { r: 0.5 });
const grille = mat('plain', 0x2f2d2a);
const gate = mat('plain', 0x5f665f, { r: 0.6, m: 0.1 });

const CX = 1360.9, CZ = 396.95;
const L = 5.4, D = 3.0, T = 0.6;
const FL = 0.2, HEAD = 3.2, DECK = 3.6, EAVE = 7.25, RISE = 1.9, OVER = 0.75;
const PITCH = 2.85, OPEN = 1.95, OH = 3.15;
const SPRING = DECK + OH - OPEN / 2;
const WING = 3.5, WD = 2.0, WH = 3.35, WR = 0.85;
const BAYS = [-PITCH, 0, PITCH];

function joints(k: Kit, x0: number, x1: number, y1: number, gap?: [number, number, number, number]) {
  if (!k.mid) return;
  const run = (a: number, b: number, y: number, top: number, i: number) => {
    if (b - a < 0.05) return;
    k.panel(groove, a, y - 0.03, b, y + 0.03, 0.012);
    if (!k.hi) return;
    const m = tint(stone, [1.04, 0.97, 1.0, 1.06, 0.95][(i + Math.round(a * 3) + 60) % 5]);
    k.panel(m, a, y + 0.03, b, top - 0.03, 0.05);
    k.quad(m, [a, top - 0.03, 0.05], [b, top - 0.03, 0.05], [b, top - 0.03, 0], [a, top - 0.03, 0]);
    k.quad(groove, [a, y + 0.03, 0], [b, y + 0.03, 0], [b, y + 0.03, 0.05], [a, y + 0.03, 0.05]);
  };
  for (let y = 0.36, i = 0; y < y1 - 0.2; y += 0.52, i++) {
    const top = Math.min(y + 0.52, y1);
    if (gap && top > gap[2] && y < gap[3]) { run(x0, gap[0], y, top, i); run(gap[1], x1, y, top, i); }
    else run(x0, x1, y, top, i);
  }
}

function strip(k: Kit, a: P2, b: P2, z: number, w = 0.026) {
  const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1, nx = (-dy / l) * w / 2, ny = (dx / l) * w / 2;
  k.quad2(gate, [a[0] - nx, a[1] - ny, z], [b[0] - nx, b[1] - ny, z], [b[0] + nx, b[1] + ny, z], [a[0] + nx, a[1] + ny, z]);
}
function arc(k: Kit, c: number, y: number, r: number, z: number, n: number, w = 0.028) {
  for (let i = 0; i < n; i++) {
    const p = (Math.PI * i) / n, q = (Math.PI * (i + 1)) / n;
    strip(k, [c + Math.cos(p) * r, y + Math.sin(p) * r], [c + Math.cos(q) * r, y + Math.sin(q) * r], z, w);
  }
}

function fret(k: Kit, x0: number, x1: number, y: number, h: number, z: number) {
  strip(k, [x0, y], [x1, y], z, 0.035); strip(k, [x0, y + h], [x1, y + h], z, 0.035);
  if (!k.hi) return;
  const n = Math.max(1, Math.round((x1 - x0) / (h * 1.4))), s = (x1 - x0) / n;
  for (let i = 0; i < n; i++) {
    const a = x0 + i * s;
    strip(k, [a, y], [a + s, y + h], z, 0.018); strip(k, [a, y + h], [a + s, y], z, 0.018);
  }
}

function leaf(k: Kit, x0: number, x1: number, y0: number, y1: number, z: number) {
  if (!k.mid) return;
  strip(k, [x0 + 0.02, y0], [x0 + 0.02, y1], z, 0.04); strip(k, [x1 - 0.02, y0], [x1 - 0.02, y1], z, 0.04);
  strip(k, [x0, y0 + 0.05], [x1, y0 + 0.05], z, 0.04);
  fret(k, x0, x1, y0 + 1.35, 0.16, z);
  fret(k, x0, x1, y1 - 0.42, 0.38, z);
  const n = k.hi ? 5 : 2;
  for (let i = 1; i < n; i++) {
    const x = x0 + ((x1 - x0) * i) / n;
    strip(k, [x, y0 + 0.05], [x, y0 + 1.35], z); strip(k, [x, y0 + 1.51], [x, y1 - 0.42], z);
  }
}

function screen(k: Kit, c: number, y0: number, z: number) {
  if (!k.mid) return;
  const r = OPEN / 2, x0 = c - r, x1 = c + r;
  fret(k, x0, x1, y0 + 0.06, 0.3, z);
  fret(k, x0, x1, y0 + 1.0, 0.14, z);
  strip(k, [c, y0], [c, SPRING], z, 0.035);
  strip(k, [x0, SPRING], [x1, SPRING], z, 0.04);
  const n = k.hi ? 8 : 4;
  for (let i = 1; i < n; i++) {
    if (i === n / 2) continue;
    const x = x0 + (OPEN * i) / n;
    strip(k, [x, y0 + 0.36], [x, y0 + 1.0], z); strip(k, [x, y0 + 1.14], [x, SPRING], z);
  }
  const spokes = k.hi ? 8 : 4;
  for (let i = 1; i < spokes; i++) {
    const a = (Math.PI * i) / spokes;
    strip(k, [c + Math.cos(a) * 0.22, SPRING + Math.sin(a) * 0.22], [c + Math.cos(a) * r, SPRING + Math.sin(a) * r], z);
  }
  arc(k, c, SPRING, 0.22, z, k.hi ? 6 : 4);
  if (k.hi) arc(k, c, SPRING, r - 0.03, z, 10, 0.035);
}

function paving(k: Kit, half: number, reach: number) {
  const n = 6, z0 = 0.35;
  const foot = (x: number) => Math.min(FL, k.terrain(x, reach) + 0.1);
  k.box(trim, -half, -1, 0, half, FL, z0, 'bn', floorM);
  k.solid(-half, -3, 0, half, FL, z0);
  for (let i = 0; i < n; i++) {
    const a = -half + (2 * half * i) / n, b = -half + (2 * half * (i + 1)) / n;
    const q: [V3, V3, V3, V3] = [[a, foot(a), reach], [b, foot(b), reach], [b, FL, z0], [a, FL, z0]];
    k.polyTo(apron, q, [0, 1, 0]);
    k.solidQuad(...q);
  }
  for (const s of [-1, 1]) k.polyTo(apron, [[s * half, -1, z0], [s * half, -1, reach], [s * half, foot(s * half), reach], [s * half, FL, z0]], [s, 0, 0]);
}

function column(k: Kit, x: number, y0: number, y1: number) {
  const r = 0.14, h = y1 - y0;
  if (!k.hi) return k.relief(trim, x - r, y0, x + r, y1, 0.12);
  k.relief(trim, x - 0.19, y0, x + 0.19, y0 + 0.1, 0.2);
  k.lathe(trim, x, y0, 0.02, [[0.18, 0.1], [0.17, 0.17], [r, 0.22], [r * 0.97, h * 0.45], [r * 0.86, h - 0.24], [r * 1.05, h - 0.2], [r * 1.3, h - 0.1]], 8, { a0: Math.PI, a1: Math.PI * 2 });
  k.relief(trim, x - 0.2, y1 - 0.1, x + 0.2, y1, 0.22);
}

function archivolt(k: Kit, c: number) {
  if (!k.mid) return;
  k.archRing(trim, c, SPRING, OPEN / 2, 0.2, 0.05);
  if (k.hi) k.archRing(trim, c, SPRING, OPEN / 2 + 0.17, 0.07, 0.09);
}

function cornice(k: Kit, x0: number, x1: number) {
  k.relief(trim, x0 - 0.16, DECK - 0.16, x1 + 0.16, DECK + 0.02, 0.16);
  if (k.mid) k.relief(trim, x0 - 0.08, DECK - 0.3, x1 + 0.08, DECK - 0.16, 0.08);
}

function front(k: Kit, reach: number) {
  const edges = [-L, ...BAYS.flatMap((c) => [c - OPEN / 2, c + OPEN / 2]), L];
  for (let i = 0; i < edges.length; i += 2) {
    const a = edges[i], b = edges[i + 1];
    k.box(stone, a, -3, -T, b, HEAD, 0, 'bt');
    k.solid(a, -3, -T, b, HEAD, 0);
    joints(k, a, b, HEAD);
    if (k.mid) k.relief(trim, a, -0.3, b, 0.32, 0.06);
  }
  k.box(stone, -L, HEAD, -T, L, DECK, 0, 't');
  cornice(k, -L, L);
  paving(k, PITCH + OPEN / 2 + 0.5, reach);

  k.at(0, 0, -T, 0, () => k.arcade(stone, -L, L, DECK, EAVE, BAYS.map((c) => [c, OPEN, OH] as [number, number, number]), T));
  for (const c of BAYS) {
    if (c === 0) for (const s of [-1, 1]) k.at(s * (OPEN / 2 - 0.06), 0, -T - OPEN / 4, Math.PI / 2, () => leaf(k, -OPEN / 4, OPEN / 4, FL + 0.03, HEAD - 0.03, 0));
    else { leaf(k, c - OPEN / 2, c, FL + 0.03, HEAD - 0.03, -0.25); leaf(k, c, c + OPEN / 2, FL + 0.03, HEAD - 0.03, -0.25); }
    screen(k, c, DECK, -0.3);
    archivolt(k, c);
  }
  if (k.mid) {
    for (const [a, b] of [[-L, BAYS[0] - OPEN / 2], [BAYS[2] + OPEN / 2, L]]) k.relief(trim, a, SPRING - 0.16, b, SPRING, 0.06);
    for (const c of [-PITCH / 2, PITCH / 2]) {
      const w = (PITCH - OPEN) / 2;
      k.panel(recess, c - w, DECK, c + w, SPRING, 0.01);
      k.relief(trim, c - w - 0.06, SPRING - 0.16, c + w + 0.06, SPRING + 0.04, 0.24);
      for (const s of [-1, 1]) column(k, c + s * (w - 0.17), DECK + 0.02, SPRING - 0.16);
    }
  }
}

function disc(k: Kit, m: Mat, x: number, y: number, r: number, z: number, n = 12) {
  k.poly(m, Array.from({ length: n }, (_, i): V3 => { const a = (i / n) * Math.PI * 2; return [x + Math.cos(a) * r, y + Math.sin(a) * r, z]; }));
}

function vent(k: Kit, x: number, y: number, z: number) {
  const s = 0.3;
  k.panel(grille, x - s, y - s, x + s, y + s, z);
  if (k.hi) {
    for (const [a, b, c, d] of [[-s, -s, s, -s + 0.05], [-s, s - 0.05, s, s], [-s, -s, -s + 0.05, s], [s - 0.05, -s, s, s]]) k.panel(tint(trim, 1.04), x + a, y + b, x + c, y + d, z + 0.04);
    for (let j = 0; j < 8; j++) {
      const a = (j * Math.PI) / 4, len = j % 2 ? 0.37 : 0.27, ca = Math.cos(a), sa = Math.sin(a);
      const p = (u: number, v: number): V3 => [x + ca * u - sa * v, y + sa * u + ca * v, z + 0.03];
      k.poly(trim, [p(0.05, -0.025), p(len, -0.06), p(len, 0.06), p(0.05, 0.025)]);
    }
    disc(k, trim, x, y, 0.08, z + 0.035, 8);
  } else {
    for (let j = 0; j < 4; j++) k.at(x, y, z + 0.02, 0, () => k.rotZ((j * Math.PI) / 4, () => k.panel(trim, -0.3, -0.04, 0.3, 0.04, 0)));
  }
}

function wingSide(k: Kit) {
  const x0 = 0.6, x1 = WING - 0.6, y0 = 0.6, y1 = 2.05, d = 0.1;
  k.box(stone, 0, -3, -d, x0, WH, 0, 'btn');
  k.box(stone, x1, -3, -d, WING, WH, 0, 'btn');
  k.box(stone, x0, -3, -d, x1, y0, 0, 'bnew');
  k.box(stone, x0, y1, -d, x1, WH, 0, 'tnew');
  k.panel(recess, x0, y0, x1, y1, -d);
  if (!k.mid) return;
  joints(k, 0, WING, WH, [x0, x1, y0, 2.95]);
  k.relief(trim, 0, -0.3, WING, 0.3, 0.05);
  if (k.hi) for (const [a, b, c, e] of [[x0 + 0.15, y0 + 0.15, x1 - 0.15, y0 + 0.22], [x0 + 0.15, y1 - 0.22, x1 - 0.15, y1 - 0.15], [x0 + 0.15, y0 + 0.22, x0 + 0.22, y1 - 0.22], [x1 - 0.22, y0 + 0.22, x1 - 0.15, y1 - 0.22]]) k.relief(trim, a, b, c, e, 0.04, -d);
  k.relief(trim, x0 - 0.05, y1, x1 + 0.05, 2.95, 0.03);
  for (let i = -1; i <= 1; i++) vent(k, WING / 2 + i * 0.74, 2.5, 0.04);
  k.relief(trim, 0, WH - 0.28, WING + 0.1, WH - 0.12, 0.1);
  k.relief(trim, 0, WH - 0.12, WING + 0.2, WH, 0.22);
}

function wingRoof(k: Kit) {
  const o = 0.25, l = WING + o, w = WD + o, yo = WH - (o * WR) / WD, top = WH + WR;
  for (const s of [1, -1]) {
    const q: V3[] = [[0, yo, s * w], [l, yo, s * w], [l, top, 0], [0, top, 0]];
    k.polyTo(seam, q, [0, 1, s]);
    if (!k.mid) continue;
    k.polyTo(eave, q.map(([x, y, z]): V3 => [x, y - 0.08, z]), [0, -1, 0]);
    k.polyTo(eave, [[0, yo - 0.08, s * w], [l, yo - 0.08, s * w], [l, yo, s * w], [0, yo, s * w]], [0, 0, s]);
    if (k.hi) for (let x = 0.3; x < l - 0.1; x += 0.42) k.polyTo(seamRib, [[x - 0.03, yo + 0.015, s * w], [x + 0.03, yo + 0.015, s * w], [x + 0.03, top + 0.015, 0], [x - 0.03, top + 0.015, 0]], [0, 1, s]);
  }
  k.polyTo(stone, [[WING, WH, WD], [WING, WH, -WD], [WING, top, 0]], [1, 0, 0]);
  if (k.mid) k.beam(seamRib, [0, top + 0.02, 0], [l, top + 0.02, 0], 0.16, 0.08);
}

function wing(k: Kit, dir: 1 | -1) {
  const x0 = dir * L, x1 = dir * (L + WING);
  k.box(stone, x0, -3, -WD + 0.12, x1 - dir * 0.12, WH, WD - 0.12, 'bt');
  k.solid(x0, -3, -WD, x1, WH, WD);
  k.at(x0, 0, 0, dir > 0 ? 0 : Math.PI, () => wingRoof(k));
  for (const s of [1, -1]) k.at(s > 0 ? Math.min(x0, x1) : Math.max(x0, x1), 0, s * WD, s > 0 ? 0 : Math.PI, () => wingSide(k));
  k.at(x1, 0, 0, (dir * Math.PI) / 2, () => {
    const w = 0.6, h = 2.5, d = 0.12;
    k.box(stone, -WD, -3, -d, -w, WH, 0, 'btn');
    k.box(stone, w, -3, -d, WD, WH, 0, 'btn');
    k.box(stone, -w, h, -d, w, WH, 0, 'tnew');
    k.panel(doorM, -w, -0.5, w, h, -d);
    const g = k.terrain(0, 0.6) + 0.08;
    k.box(apron, -1.6, -1, -d, 1.6, g, 1.2, 'bn');
    if (!k.mid) return;
    k.panel(mat('glass', 0x4a5458), -w + 0.08, 2.12, w - 0.08, h - 0.08, -d + 0.01);
    for (const x of [-w, w - 0.07]) k.box(trim, x, g, -d, x + 0.07, h, -d + 0.05, 'bn');
    k.box(trim, -w, 2.04, -d, w, 2.12, -d + 0.05, 'n');
    joints(k, -WD, WD, WH, [-w, w, -1, h]);
    k.relief(trim, -WD, -0.3, -w, 0.3, 0.05); k.relief(trim, w, -0.3, WD, 0.3, 0.05);
    k.relief(trim, -WD - 0.06, WH - 0.3, WD + 0.06, WH - 0.12, 0.1);
    k.relief(trim, -WD - 0.2, WH - 0.12, WD + 0.2, WH + 0.04, 0.26);
    for (const s of [-1, 1]) k.beam(trim, [s * (WD + 0.22), WH - 0.04, 0.2], [0, WH + WR - 0.02, 0.2], 0.24, 0.2);
    if (k.hi) {
      k.poly(tint(recess, 0.85), [[-WD + 0.75, WH + 0.14, 0.02], [WD - 0.75, WH + 0.14, 0.02], [0, WH + WR - 0.3, 0.02]]);
      for (const x of [-0.4, 0.08]) for (const [a, b] of [[g + 0.25, 0.95], [1.2, 1.9]]) k.box(tint(doorM, 0.93), x, a, -d, x + 0.32, b, -d + 0.02, 'n');
      k.box(gate, 0.3, 1.04, -d, 0.44, 1.1, -d + 0.07, 'n');
      k.box(doorM, -0.02, 2.12, -d, 0.02, h - 0.08, -d + 0.03, 'btn');
    }
  });
}

function slope(k: Kit, half: number, run: number, rise: number) {
  const y = EAVE, hw = half + OVER;
  k.panel(eave, -hw, y - 0.16, hw, y + 0.02, OVER);
  if (!k.mid) return;
  const n = Math.round((2 * half) / (k.hi ? 0.62 : 1.24));
  for (let i = 0; i <= n; i++) {
    const x = -half + 0.1 + ((2 * half - 0.2) * i) / n;
    k.box(rafter, x - 0.06, y - 0.3, 0, x + 0.06, y - 0.1, OVER - 0.08, k.hi ? 'tn' : 'tnew');
  }
  if (!k.hi) return;
  const m = Math.round((2 * hw) / 0.36);
  for (let i = 0; i < m; i++) {
    const x = -hw + ((i + 0.5) * 2 * hw) / m, len = Math.min(run, hw - Math.abs(x));
    if (len < 0.3) continue;
    const a: V3 = [x, y, OVER], b: V3 = [x, y + (rise * len) / run, OVER - len], r = 0.09;
    const P = (p: V3, dx: number, dy: number): V3 => [p[0] + dx, p[1] + dy, p[2]];
    k.polyTo(tileRib, [P(a, -r, 0), P(a, 0, 0.08), P(b, 0, 0.08), P(b, -r, 0)], [-1, 1, 0]);
    k.polyTo(tileRib, [P(a, r, 0), P(a, 0, 0.08), P(b, 0, 0.08), P(b, r, 0)], [1, 1, 0]);
    k.polyTo(tileEdge, [P(a, -r, 0), P(a, r, 0), P(a, 0, 0.08)], [0, 0, 1]);
  }
  for (let d = 0.45; d < run - 0.2; d += 0.45) {
    const w = hw - d, yy = y + (rise * d) / run, z = OVER - d;
    k.polyTo(tileEdge, [[-w, yy, z], [w, yy, z], [w, yy + 0.1, z], [-w, yy + 0.1, z]], [0, 0, 1]);
  }
}

function roof(k: Kit) {
  const hw = L + OVER, hd = D + OVER, y = EAVE, r = hw - hd, ridge = y + RISE;
  k.hip(tile, -L, -D, L, D, y, RISE, OVER);
  k.quad(eave, [-hw, y - 0.1, -hd], [hw, y - 0.1, -hd], [hw, y - 0.1, hd], [-hw, y - 0.1, hd]);
  k.at(0, 0, D, 0, () => slope(k, L, hd, RISE));
  k.at(0, 0, -D, Math.PI, () => slope(k, L, hd, RISE));
  k.at(L, 0, 0, Math.PI / 2, () => slope(k, D, hd, RISE));
  k.at(-L, 0, 0, -Math.PI / 2, () => slope(k, D, hd, RISE));
  if (!k.mid) return;
  k.beam(tileEdge, [-r, ridge + 0.05, 0], [r, ridge + 0.05, 0], 0.26, 0.18);
  for (const [sx, sz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]] as P2[]) k.beam(tileEdge, [sx * r, ridge + 0.05, 0], [sx * hw, y + 0.05, sz * hd], 0.22, 0.16);
  for (const s of [-1, 1]) k.lathe(tileEdge, s * r, ridge, 0, [[0.16, 0], [0.12, 0.12], [0.14, 0.22], [0.08, 0.32], [0, 0.4]], 8);
}

const model: Model = {
  key: 'carle_pavilion',
  name: 'Carle Park Pavilion',
  ref: [1357.5, 388.1, 1364.3, 405.9],
  match: /(?!)/,
  ids: ['osm:way/643173292'],
  view: [-1, 0],
  ownCollision: true,
  height: EAVE,
  build(k, s) {
    for (const d of s.doors) d.done = true;
    k.at(CX, 0, CZ, -Math.PI / 2, () => {
      k.box(floorM, -L + 0.05, -3, -D, L - 0.05, FL, D);
      k.solid(-L, -3, -D, L, FL, D);
      k.at(0, 0, D, 0, () => front(k, 1.6));
      k.at(0, 0, -D, Math.PI, () => front(k, 2.0));
      k.box(inner, -L + T, HEAD, -D + T, L - T, DECK, D - T, 'nsew', floorM);
      k.solid(-L, HEAD, -D, L, EAVE, D);
      k.box(inner, -L + T, EAVE - 0.1, -D + T, L - T, EAVE, D - T, 'nsewt');
      for (const dir of [1, -1] as const) {
        k.at(dir * L, 0, 0, (dir * Math.PI) / 2, () => {
          k.box(stone, -D + T, -3, -T, D - T, DECK, 0, 'btew');
          k.solid(-D + T, -3, -T, D - T, HEAD, 0);
          for (const [a, b] of [[-D, -WD], [WD, D]]) {
            joints(k, a, b, WH);
            if (k.mid) k.relief(trim, a, -0.3, b, 0.32, 0.06);
          }
          cornice(k, -D, D);
          k.at(0, 0, -T, 0, () => k.arcade(stone, -D + T, D - T, DECK, EAVE, [[0, OPEN, OH]], T));
          screen(k, 0, DECK, -0.3);
          archivolt(k, 0);
          if (k.mid) for (const [a, b] of [[-D, -OPEN / 2], [OPEN / 2, D]]) k.relief(trim, a, SPRING - 0.16, b, SPRING, 0.06);
        });
        wing(k, dir);
      }
      roof(k);
    });
  },
};
export default model;
