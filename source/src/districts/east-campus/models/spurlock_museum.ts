import { Edge, M, add, cross, dist, lerp, mat, norm, rect, scale, sides, sub, type Door, type Kit, type Mat, type P2, type V3 } from '../../../modules/landmarks/kit.ts';
import type { Model } from '../../../modules/landmarks/site.ts';

const brick = mat('brick', 0x7f5549);
const course = mat('brick', 0x553730);
const stone = mat('plain', 0xd9cdb4);
const stoneJ = mat('plain', 0xc6baa1);
const roof = mat('metal', 0x7c8a8b, { r: 0.55, m: 0.3 });
const seam = mat('plain', 0x9aa6a6, { r: 0.55, m: 0.3 });
const gutter = mat('plain', 0x3b302c, { r: 0.55 });
const panels = mat('plain', 0x4a3d38, { r: 0.6 });
const soffit = mat('plain', 0xd8d4ca);
const key = mat('plain', 0x45403e);
const plant = mat('metal', 0xa4a6a6);
const deck = mat('concrete', 0x9c9a96);
const frame = mat('plain', 0xc9d3d6, { r: 0.4, m: 0.3 });
const glazing = mat('glass', 0x3f4f54, { glow: 0.7, m: 0.5 });
const pane = mat('plain', 0xb4cfc4, { glow: 0.25, r: 0.4 });

const EAVE = 9.6, RIDGE = 16.6, EAVE_E = 10.3, RIDGE_E = 17.2, HALL = 9.3, LOW = 6.7, FLOOR = 1.7, OVER = 0.5;

const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

function up(k: Kit, m: Mat, pts: V3[]) {
  let n = cross(sub(pts[1], pts[0]), sub(pts[2], pts[0]));
  if (Math.hypot(...n) < 1e-6) n = cross(sub(pts[2], pts[0]), sub(pts[3], pts[0]));
  k.poly(m, n[1] < 0 ? [...pts].reverse() : pts);
}

function slope(k: Kit, pts: V3[]) {
  up(k, roof, pts);
  if (!k.hi) return;
  let n = norm(cross(sub(pts[1], pts[0]), sub(pts[2], pts[0])));
  if (n[1] < 0) n = scale(n, -1);
  const [a, b] = pts, len = dist(a, b), t = norm(sub(b, a));
  let r = norm(cross(n, t));
  if (r[1] < 0) r = scale(r, -1);
  const P = pts.map((p): P2 => [dot(sub(p, a), t), dot(sub(p, a), r)]);
  for (let s = 0.3; s < len - 0.1; s += 0.6) {
    let top = 0;
    for (let i = 1; i < P.length; i++) {
      const p = P[i], q = P[(i + 1) % P.length];
      if ((p[0] - s) * (q[0] - s) <= 0 && p[0] !== q[0]) top = Math.max(top, p[1] + ((q[1] - p[1]) * (s - p[0])) / (q[0] - p[0]));
    }
    if (top < 0.3) continue;
    const at = (u: number, v: number) => add(add(a, scale(t, u)), add(scale(r, v), scale(n, 0.04)));
    up(k, seam, [at(s - 0.05, 0), at(s + 0.05, 0), at(s + 0.05, top - 0.02), at(s - 0.05, top - 0.02)]);
  }
}

function hipRoof(k: Kit, x0: number, z0: number, x1: number, z1: number, axis: 'x' | 'z', eave: number, ridge: number, ends: [number, number], skip = 0) {
  const V = (u: number, y: number, v: number): V3 => (axis === 'x' ? [u, y, v] : [v, y, u]);
  const [u0, u1, v0, v1] = axis === 'x' ? [x0, x1, z0, z1] : [z0, z1, x0, x1];
  const vc = (v0 + v1) / 2, pitch = (ridge - eave) / (vc - v0), y = eave - OVER * pitch;
  const a = ends[0] ? u0 - OVER : u0 + 0.1, b = ends[1] ? u1 + OVER : u1 - 0.1;
  const ra = ends[0] ? u0 + ends[0] : a, rb = ends[1] ? u1 - ends[1] : b;
  const A0 = V(a, y, v0 - OVER), A1 = V(b, y, v0 - OVER), B0 = V(a, y, v1 + OVER), B1 = V(b, y, v1 + OVER);
  const R0 = V(ra, ridge, vc), R1 = V(rb, ridge, vc);
  slope(k, [B0, B1, R1, R0]);
  if (skip) {
    const f = OVER / (vc - v0 + OVER), N0 = lerp(A0, R0, f), N1 = lerp(A1, R1, f), S0 = lerp(B0, R0, f), va = v0 + skip;
    slope(k, [N0, N1, R1, R0]);
    up(k, roof, [V(a + (ra - a) * f, y, v0 - OVER), A1, N1, N0]);
    slope(k, [N0, S0, R0]);
    up(k, roof, [V(a, y, va), B0, S0, V(u0, eave, va)]);
  } else {
    slope(k, [A0, A1, R1, R0]);
    if (ends[0]) slope(k, [A0, B0, R0]);
  }
  if (ends[1]) slope(k, [A1, B1, R1]);
  const edge = (p: V3, q: V3, out: V3) => {
    const d = (o: V3): V3 => [o[0], o[1] - 0.38, o[2]];
    k.polyTo(gutter, [d(p), d(q), q, p], out);
    if (k.mid) {
      const inn = (o: V3): V3 => add(d(o), scale(out, -OVER - 0.05));
      k.polyTo(gutter, [d(p), d(q), inn(q), inn(p)], [0, -1, 0]);
    }
  };
  edge(skip ? V(u0 + 0.4, y, v0 - OVER) : A0, A1, V(0, 0, -1)); edge(B0, B1, V(0, 0, 1));
  if (ends[0]) edge(V(a, y, v0 + skip), B0, V(-1, 0, 0));
  if (ends[1]) edge(A1, B1, V(1, 0, 0));
  if (k.mid) {
    k.beam(seam, R0, R1, 0.28, 0.14);
    for (const [p, q, on] of [[A0, R0, ends[0]], [B0, R0, ends[0]], [A1, R1, ends[1]], [B1, R1, ends[1]]] as [V3, V3, number][]) if (on && !(skip && p === A0)) k.beam(seam, p, lerp(p, q, 0.99), 0.24, 0.14);
  }
}

function diamond(k: Kit, x: number, y: number, r: number, z = 0.05) {
  k.poly(stone, [[x, y - r, z], [x + r, y, z], [x, y + r, z], [x - r, y, z]]);
}

function courses(k: Kit, e: Edge, ys = [6.3, 8.2, 9.25]) {
  if (!k.mid) return;
  k.on(e, () => { for (const y of ys) k.panel(course, 0, y, e.len, y + 0.1, 0.03); });
}

function gable(k: Kit, e: Edge, eave: number, ridge: number, counts = [3, 6, 9]) {
  const c = e.len / 2, lift = 0.5, lo = eave + lift, hi = ridge + lift;
  k.on(e, () => {
    if (k.lo) return k.poly(brick, [[0, eave - 0.3, 0.05], [e.len, eave - 0.3, 0.05], [e.len, lo, 0.05], [c, hi, 0.05], [0, lo, 0.05]]);
    const f = 0.05;
    k.extrude(brick, [[-0.02, eave - 0.3], [e.len + 0.02, eave - 0.3], [e.len + 0.02, lo], [c, hi], [-0.02, lo]], -0.5, f, [], true);
    const m = (f - 0.5) / 2, w = f + 0.56;
    k.beam(stone, [-0.15, lo - 0.05, m], [c, hi + 0.06, m], w, 0.16);
    k.beam(stone, [c, hi + 0.06, m], [e.len + 0.15, lo - 0.05, m], w, 0.16);
    for (const x of [0.28, e.len - 0.28]) {
      k.box(stone, x - 0.34, lo - 0.5, -0.53, x + 0.34, lo + 0.05, f + 0.08, '');
      diamond(k, x, lo - 0.5, 0.26, f + 0.1);
    }
    k.box(stone, c - 0.3, hi - 0.1, -0.53, c + 0.3, hi + 0.25, f + 0.05, '');
    diamond(k, c, hi - 0.42, 0.4, f + 0.04);
    const gap = 0.3;
    counts.forEach((n, j) => {
      const y = hi - 1.2 - j * 0.58, half = ((n - 1) / 2) * gap;
      if (!k.hi) return k.panel(stone, c - half, y - 0.1, c + half, y + 0.1, f + 0.05);
      for (let i = 0; i < n; i++) diamond(k, c - half + i * gap, y, 0.14, f + 0.04);
    });
  });
}

function frieze(k: Kit, x0: number, x1: number, y0: number) {
  if (!k.mid) return;
  const h = 1.85;
  for (const y of [y0 - 0.15, y0 + h]) k.panel(key, x0, y, x1, y + 0.15, 0.04);
  if (!k.hi) return k.panel(mat('brick', 0x98776a), x0, y0, x1, y0 + h, 0.04);
  const n = Math.floor((x1 - x0) / 0.7), step = (x1 - x0) / n;
  for (let i = 0; i < n; i++) for (let j = 0; j < 3; j++) {
    const x = x0 + (i + 0.5) * step, y = y0 + 0.2 + j * 0.56;
    k.panel(course, x - 0.1, y, x + 0.1, y + 0.24, 0.04);
    k.panel(stone, x - 0.13, y + 0.24, x + 0.13, y + 0.38, 0.05);
  }
}

function keyBand(k: Kit, x0: number, x1: number, y0: number, h: number) {
  if (!k.mid) return;
  for (const y of [y0, y0 + h - 0.16]) k.panel(key, x0, y, x1, y + 0.16, 0.04);
  const n = Math.round((x1 - x0) / h), s = (x1 - x0) / n, b = 0.12;
  const ring = (cx: number, cy: number, rx: number, ry: number) => {
    k.panel(key, cx - rx, cy - ry, cx + rx, cy - ry + b, 0.04); k.panel(key, cx - rx, cy + ry - b, cx + rx, cy + ry, 0.04);
    k.panel(key, cx - rx, cy - ry, cx - rx + b, cy + ry, 0.04); k.panel(key, cx + rx - b, cy - ry, cx + rx, cy + ry, 0.04);
  };
  for (let i = 0; i < n; i++) {
    const cx = x0 + (i + 0.5) * s, cy = y0 + h / 2, rx = s / 2 - 0.08, ry = h / 2 - 0.3;
    ring(cx, cy, rx, ry);
    if (k.hi) { ring(cx, cy, rx - 0.28, ry - 0.28); k.panel(stone, cx - 0.13, cy - 0.13, cx + 0.13, cy + 0.13, 0.05); }
  }
}

function carved(k: Kit, text: string, cx: number, cy: number, w: number, h: number, z = 0.09) {
  if (k.hi) k.sign({ text, fg: 0x8a7f6a, bg: stone.c, font: 'serif' }, cx, cy, w, h, z);
}

function block(k: Kit, x0: number, z0: number, x1: number, z1: number, h: number, top: Mat | null = deck) {
  k.box(brick, x0, -3, z0, x1, h, z1, top ? 'b' : 'bt', top ?? undefined);
  k.solid(x0, -3, z0, x1, h, z1);
  return sides(x0, z0, x1, z1);
}

function stoneBand(k: Kit, x0: number, x1: number, y0: number, y1: number) {
  k.relief(stone, x0, y0, x1, y1, 0.06);
}

function downspout(k: Kit, x: number) {
  if (k.mid) k.box(gutter, x - 0.07, 1, 0.12, x + 0.07, EAVE - 0.7, 0.26, 'nbt');
}

function westWing(k: Kit) {
  const x0 = 522.7, x1 = 549.6, z0 = -17.2, z1 = -3.6, half = (z1 - z0) / 2;
  const w = sides(x0, z0, x1, z1);
  const y0 = FLOOR + 0.75, y1 = FLOOR + 2.75, depth = 3.6, width = 3.1, px = x0 + depth, pz = z0 + width;
  k.box(brick, x0, y1, z0, x1, EAVE, z1, 'b', gutter);
  k.polyTo(soffit, [[x0, y1, z0], [px, y1, z0], [px, y1, pz], [x0, y1, pz]], [0, -1, 0]);
  k.box(deck, x0 - 0.6, -3, z0 - 0.6, px, FLOOR + 0.02, pz, 'bse');
  k.box(brick, px, -3, z0, x1, y1, z1, 'bt');
  k.box(brick, x0, -3, pz, px + 0.1, y1, z1, 'bte');
  k.box(stone, x0 + 0.02, y0 - 0.15, z0 + 0.02, x0 + 0.9, y1, z0 + 0.9, 'bt');
  k.box(brick, x0, -3, z0, x0 + 0.92, y0 - 0.15, z0 + 0.92, 'b');
  k.solid(x0, y1, z0, x1, EAVE, z1); k.solid(px, -3, z0, x1, y1, z1); k.solid(x0, -3, pz, px, y1, z1); k.solid(x0, -3, z0, x0 + 0.92, y1, z0 + 0.92);
  k.on(new Edge([px, pz], [x0, pz]), () => {
    const a = 0.5, b = 3.0, mid = (a + b) / 2, t = FLOOR + 2.25;
    k.panel(frame, a, FLOOR, b, y1, 0.05);
    for (const [l, r] of [[a + 0.25, mid - 0.42], [mid + 0.42, b - 0.25]]) {
      k.panel(glazing, l, FLOOR + 1.15, r, t - 0.25, 0.08); k.panel(glazing, l, FLOOR + 0.3, r, t - 1.3, 0.08);
    }
    k.panel(gutter, mid - 0.28, FLOOR, mid + 0.28, t, 0.09);
    k.panel(glazing, a, t + 0.1, b, y1 - 0.08, 0.08);
    if (k.mid) { k.panel(frame, mid - 0.08, t, mid + 0.08, y1, 0.1); k.light([mid, y1 - 0.3, 1.6], 0xffc98a, 0.8, 8); }
  });

  const pitch = (RIDGE - EAVE) / half, gw = 10.8, gr = EAVE + (gw / 2) * pitch;
  hipRoof(k, x0, z0, x1, z1, 'x', EAVE, RIDGE, [half, half], gw);
  const ga = x0 + 0.1, gb = x0 + half + 1.2, gc = z0 + gw / 2;
  slope(k, [[ga, EAVE - OVER * pitch + 0.04, z0 - OVER], [gb, EAVE - OVER * pitch + 0.04, z0 - OVER], [gb, gr + 0.04, gc], [ga, gr + 0.04, gc]]);
  slope(k, [[ga, EAVE, z0 + gw], [gb, EAVE, z0 + gw], [gb, gr, gc], [ga, gr, gc]]);
  gable(k, new Edge([x0, z0], [x0, z0 + gw]), EAVE, gr, [3, 6, 9]);
  for (const e of Object.values(w)) courses(k, e);

  k.on(w.W, () => {
    stoneBand(k, width, w.W.len + 0.04, y0, y1);
    for (const [l, r] of [[7.5, 10.1], [10.7, 13.1]]) {
      k.panel({ ...pane, c: 0x93aaa0 }, l, y0, r, y1, 0.08);
      k.panel(pane, l + 0.14, y0 + 0.12, r - 0.08, y1 - 0.3, 0.1);
    }
    for (const [l, r] of [[10.1, 10.7], [13.1, 13.78]]) {
      k.relief(stone, l, y0, r, y1, 0.22);
      if (k.mid) k.relief(brick, l, -1, r, y0, 0.22);
    }
    carved(k, 'WILLIAM R. AND CLARICE V.', width + 1.55, y0 + 1.32, 2.5, 0.26);
    carved(k, 'SPURLOCK MUSEUM', width + 2.2, y0 + 0.92, 3.8, 0.55);
  });
  k.on(w.S, () => { stoneBand(k, -0.04, 529.45 - x0, y0, y1); downspout(k, 0.55); });
  k.on(w.N, () => {
    const end = w.N.len - depth, start = w.N.len - (544 - x0);
    stoneBand(k, start, end, y0 - 0.2, y1);
    for (const s of [2.6, 9, 14.5]) {
      k.panel(stoneJ, start + s - 0.38, y0 + 0.05, start + s + 0.38, y0 + 1.65, 0.08);
      k.panel(glazing, start + s - 0.25, y0 + 0.15, start + s + 0.25, y0 + 1.5, 0.1);
    }
    downspout(k, start + 7);
  });
}

function northWing(k: Kit) {
  const x0 = 539.45, x1 = 564.3, z0 = -43.45, z1 = -29.55;
  const w = block(k, x0, z0, x1, z1, EAVE, null);
  hipRoof(k, x0, z0, x1, z1, 'x', EAVE, RIDGE, [0, 0]);
  for (const e of [w.W, w.E]) gable(k, e, EAVE, RIDGE, [3, 6, 8]);
  for (const e of Object.values(w)) courses(k, e);
  const y0 = 1.9, y1 = 3.9;
  k.on(w.W, () => {
    stoneBand(k, w.W.len - 2.2, w.W.len + 0.04, y0, y1);
    keyBand(k, 0.5, w.W.len - 2.3, y0, y1 - y0);
  });
  k.on(w.S, () => { stoneBand(k, -0.04, 4.5, y0, y1); downspout(k, 0.9); });
}

function eastWing(k: Kit) {
  const x0 = 556.8, x1 = 571.05, z0 = -26.6, z1 = 0.95;
  const w = block(k, x0, z0, x1, z1, EAVE_E, gutter);
  hipRoof(k, x0, z0, x1, z1, 'z', EAVE_E, RIDGE_E, [(x1 - x0) / 2, 0]);
  gable(k, w.S, EAVE_E, RIDGE_E);
  for (const e of Object.values(w)) courses(k, e, [7, 8.9, 9.95]);
  block(k, x0, -29.55, 559.8, z0, 13.4, roof);
  block(k, 559.8, -29.55, 564.3, z0, 8);
}

function hall(k: Kit) {
  const x0 = 543.5, z0 = -29.55, z1 = -17.2, top = HALL - 1.25;
  k.box(glazing, x0 + 0.3, -3, z0, 556.8, top, z1, 'bt');
  k.box(panels, x0 - 0.15, top, z0, 557, HALL, z1, '', deck);
  k.solid(x0, -3, z0, 556.8, HALL, z1);
  block(k, 549.6, z1, 556.8, -5.05, HALL + 0.4);
  if (k.mid) { k.cbox(plant, 553.2, HALL + 0.4, -12.5, 2.6, 1.1, 3.2); k.cbox(plant, 553, HALL, -20.5, 2, 1.2, 2); }
  const e = new Edge([x0 + 0.3, z0], [x0 + 0.3, z1]), base = Math.min(Math.max(k.groundAt(x0 - 1, -23), -1), 2) + 0.3, bay = e.len / 8;
  const [r1, r2] = [base + (top - base) * 0.42, base + (top - base) * 0.78];
  k.on(e, () => {
    k.box(gutter, 0, -3, 0, e.len, base, 0.1, 'bn');
    if (!k.mid) return;
    for (let i = 0; i <= 8; i++) k.box(gutter, i * bay - 0.035, base, 0, i * bay + 0.035, top, 0.08, 'nbt');
    for (const y of [r1, r2]) k.box(gutter, 0, y, 0, e.len, y + 0.07, 0.07, 'n');
    k.light([e.len / 2, base + 3.5, 2], 0xffc98a, 1.4, 16);
    if (!k.hi) return;
    for (let i = 1; i < 8; i++) {
      for (const y of [(base + r1) / 2, r1, (r1 + r2) / 2, r2]) k.cbox(M.steel, i * bay, y - 0.06, 0.12, 0.18, 0.18, 0.1, 'n');
      k.panel(gutter, i * bay - 0.02, top + 0.05, i * bay + 0.02, HALL - 0.05, 0.48);
    }
  });
}

function doors(k: Kit, c: number, y: number, w: number, h: number, z = 0) {
  const x0 = c - w / 2, x1 = c + w / 2;
  k.panel({ ...glazing, glow: 1.1 }, x0, y, x1, y + h, z + 0.03);
  if (!k.mid) return;
  for (const x of [x0, c, x1]) k.panel(frame, x - 0.07, y, x + 0.07, y + h, z + 0.06);
  for (const [a, b] of [[0, 0.22], [h - 0.12, h]]) k.panel(frame, x0, y + a, x1, y + b, z + 0.06);
  if (k.hi) for (const s of [-1, 1]) k.box(M.steel, c + s * 0.2 - 0.02, y + 0.85, z + 0.06, c + s * 0.2 + 0.02, y + 1.4, z + 0.14);
}

function southBlock(k: Kit) {
  const x0 = 529.45, x1 = 548.85, z0 = -3.6, z1 = 15.65, cut = 3.2, lx = x0 + 0.7, link = LOW - 0.8, g = FLOOR, head = g + 2.6;
  const w = block(k, x0, cut, x1, z1, LOW);
  block(k, lx + 2.6, z0, x1, cut, link - 0.4);
  k.box(panels, lx, -3, z0, lx + 2.6, link, cut, 'be', deck);
  k.solid(lx, -3, z0, x0 + 3.3, link, cut);
  k.band(stone, rect(x0, cut, x1, z1), LOW - 0.28, LOW + 0.05, 0.07);
  for (const e of [w.W, w.S, w.E]) courses(k, e, [5.75]);
  k.on(w.W, () => {
    k.relief(stone, 0, g + 0.75, 1.9, g + 2.75, 0.06);
    carved(k, 'A. R. KNIGHT\nAUDITORIUM', 0.95, g + 1.8, 1.5, 0.6);
    frieze(k, 1.9, w.W.len, g + 0.85);
  });
  k.on(new Edge([lx, z0], [lx, cut]), () => {
    const len = cut - z0, mid = 3.7;
    if (k.hi) for (let y = head + 0.7; y < link - 0.2; y += 0.45) k.panel(gutter, 0, y, len, y + 0.03, 0.03);
    k.panel(frame, 0, g, mid, head, 0.03);
    k.panel(glazing, 0.1, g, mid, head - 0.1, 0.06);
    doors(k, 1.9, g, 1.9, head - g - 0.05, 0.06);
    k.box(glazing, mid, g, 0, len - 0.9, head, 0.7, 'nbt');
    doors(k, mid + 1.1, g, 2, head - g, 0.7);
    k.box(gutter, 0, head, 0, len + 0.3, head + 0.65, 1.75, 'n');
    if (k.mid) {
      for (const u of [0.9, 2.9]) k.panel(frame, u - 0.06, g, u + 0.06, head, 0.1);
      k.cbox(frame, len - 0.1, g, 1.5, 0.14, head - g, 0.14);
      k.box(gutter, -0.02, g - 1, 0, len, g + 0.02, 1.8, 'bn');
      k.light([len / 2, head - 0.2, 1.2], 0xffc98a, 1, 12);
    }
  });
  if (k.mid) k.cbox(plant, 540, LOW, 11.5, 3.5, 1.0, 2.6);
}

function plainDoor(k: Kit, d: Door, walls: Edge[]) {
  d.done = true;
  const [x, z] = d.at;
  if ((Math.abs(x - 529.45) < 1.5 && z > -3.6 && z < 3.4) || (x < 526.3 && z > -18 && z < -14)) return;
  let best: Edge | null = null, bd = 2.5;
  for (const e of walls) {
    const u = e.u(x, z), q = e.at(Math.min(Math.max(u, 0), e.len)), dd = dist([q[0], 0, q[1]], [x, 0, z]) + (1 - (e.nx * d.edge.nx + e.nz * d.edge.nz));
    if (dd < bd) { bd = dd; best = e; }
  }
  if (!best) return;
  const e = best, c = Math.min(Math.max(e.u(x, z), 0.9), e.len - 0.9), [gx, gz] = e.at(c, 1);
  const y = Math.min(Math.max(k.groundAt(gx, gz), -1.5), 3);
  k.on(e, () => {
    k.panel(stoneJ, c - 0.85, y - 0.5, c + 0.85, y + 2.45, 0.12);
    k.panel(gutter, c - 0.7, y - 0.5, c + 0.7, y + 2.3, 0.15);
  });
}

export default {
  key: 'spurlock_museum',
  name: 'Spurlock Museum',
  ids: ['osm:way/175637436'],
  match: /(?!)/,
  ref: [522.6, -43.6, 571.2, 15.8],
  height: 10,
  ownCollision: true,
  view: [-1, 0.3],
  doors: [{ at: [529.4, 2.9], main: true }],
  build(k, s) {
    westWing(k); northWing(k); eastWing(k); hall(k); southBlock(k);
    const south = sides(529.45, 3.2, 548.85, 15.65), west = sides(522.7, -17.2, 549.6, -3.6);
    const link = sides(532.75, -3.6, 548.85, 3.2);
    const walls = [west.W, west.N, south.S, south.E, south.W, link.E, new Edge([549.6, -5.05], [556.8, -5.05]), new Edge([564.3, -26.6], [564.3, -29.55])];
    for (const d of s.doors) plainDoor(k, d, walls);
  },
} satisfies Model;
