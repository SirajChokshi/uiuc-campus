import { hash2, noise } from '../../util.ts';
import type { Kit, V } from '../kit.ts';
import { C, TAU, fin, type Fin, type Rig } from './rig.ts';

const TILE = 9.6, COURSE = 2.4;
const polar = (r: number, a: number, y: number): V => [Math.cos(a) * r, y, Math.sin(a) * r];
export const facing = (R: Rig, r: number, a: number, y = 0) => R.at(Math.cos(a) * r, y, Math.sin(a) * r, Math.atan2(Math.cos(a), Math.sin(a)));

export interface Shell {
  r: number; h: number;
  f?: Fin;
  rise?: number; dome?: boolean;
  stair?: number; dir?: number;
  manway: number;
  gauge?: number;
  risers?: number[];
  deluge?: boolean;
}

function body(R: Rig, r: number, h: number, rise: number, dome: boolean, f: Fin) {
  const n = R.lv === 2 ? (r > 14 ? 72 : r > 6 ? 60 : 32) : R.lv ? (r > 6 ? 40 : 20) : r > 6 ? 20 : 10;
  const tile = r > 6 ? TILE : TILE / 2, around = Math.max(1, Math.round((TAU * r) / tile)) * TILE, vs = TILE / tile;
  const bend = dome ? 0.6 : 0, roofAt = (d: number) => { const t = d / r; return h + 0.04 + rise * (1 - t * t * bend - t * (1 - bend)); };
  const k = R.big(f);
  k.u0 = Math.floor(R.v * 1.3) * 1.2; k.v0 = 0;
  const base = R.tone(f), seed = R.x * 0.1 + R.z * 0.07;
  const wear = k.bias, course = r > 6 ? COURSE : COURSE / 2;
  const rows: number[] = (R.lv ? [-1.2, 0.15, 0.6, 1.3, 2.6] : [-1.2, 2]).filter((y) => y < h - 1);
  if (R.lv) for (let y = course; y < h - 0.6; y += R.lv === 2 ? course : course * 2) rows.push(y);
  if (R.lv && h > 6) rows.push(h - 1.6);
  rows.sort((a, b) => a - b).push(h);
  const i0 = k.n, W = n + 1;
  for (const y of rows) for (let i = 0; i <= n; i++) {
    const a = ((i % n) / n) * TAU, ca = Math.cos(a), sa = Math.sin(a), p = R.P(ca * r, y, sa * r), N = R.D(ca, 0, sa);
    const v = noise(ca * r * 0.09 + seed, sa * r * 0.09 + y * 0.05, 17);
    const band = 0.95 + hash2(Math.floor(y / course + 0.01), 3, Math.round(seed)) * 0.08;
    const foot = Math.max(0, 1 - y / Math.min(4, h * 0.3)), eave = Math.max(0, 1 - (h - y) / 1.8) * 0.5;
    const s = band * (0.9 + v * 0.16) * (1 - foot * foot * 0.4 - eave * 0.14);
    k.c = [base[0] * s, base[1] * s * (1 - foot * 0.04), base[2] * s * (1 - foot * 0.12 - eave * 0.08)];
    k.bias = Math.max(0, Math.min(7, Math.round(wear + foot * 2 + eave * 2 + (v - 0.5) * 2)));
    k.v(p[0], p[1], p[2], N[0], 0, N[2], ((W - 1 - i) / n) * around, y * vs);
  }
  for (let j = 0; j < rows.length - 1; j++) for (let i = 0; i < n; i++) { const a = i0 + j * W + i, b = a + W; k.idx.push(a, b, b + 1, a, b + 1, a + 1); }
  const m = !R.lv ? 1 : dome ? (R.lv === 2 ? 4 : 3) : 2, j0 = k.n;
  for (let j = 0; j <= m; j++) {
    const t = 1 - j / m, d = Math.max(0.01, r * t), y = roofAt(d), slope = Math.min(0.8, ((rise * (dome ? 0.6 + 1.4 * t : 1)) / r) * 1.4), l = Math.hypot(slope, 1);
    for (let i = 0; i <= n; i++) {
      const a = ((i % n) / n) * TAU, ca = Math.cos(a), sa = Math.sin(a), p = R.P(ca * d, y, sa * d), N = R.D((ca * slope) / l, 1 / l, (sa * slope) / l);
      const s = 0.55 + 0.12 * (1 - t) + noise(ca * d * 0.12 + seed, sa * d * 0.12, 23) * 0.16;
      k.c = [base[0] * s, base[1] * s, base[2] * s * 0.97]; k.bias = wear;
      k.v(p[0], p[1], p[2], N[0], N[1], N[2], ca * d * vs, sa * d * vs);
    }
  }
  for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) { const a = j0 + j * W + i, b = a + W; k.idx.push(a, b, b + 1, a, b + 1, a + 1); }
  return { n, roofAt, course };
}

function hoop(k: Kit | null, r: number, y: number, o: number, t: number, n: number) { k?.lathe(0, 0, 0, [[r + o, y], [r + o, y + t], [r - 0.02, y + t]], n); }

function ringRail(R: Rig, r: number, y: number, a0: number, a1: number, f: Fin) {
  const k = R.mid(f)!;
  const len = Math.abs(a1 - a0) * r, n = Math.max(8, Math.round(len / (R.lv === 2 ? 2.2 : 3.5)));
  const pts = (up: number) => Array.from({ length: n + 1 }, (_, i) => R.P(...(polar(r, a0 + ((a1 - a0) * i) / n, y + up) as [number, number, number])));
  const tri = [[0.035, -0.02], [0, 0.035], [-0.035, -0.02]], top = pts(1.07);
  k.sweep(tri, top, { smooth: true });
  if (R.lv === 2) k.sweep(tri, pts(0.54), { smooth: true, scale: 0.8 });
  top.forEach((q, i) => { if (i < n || Math.abs(a1 - a0) < TAU - 0.01) k.tube([q[0], R.y + y - 0.05, q[2]], q, 0.028, 3); });
}

export const sweepOf = (r: number, h: number) => (h * 1.15) / (r + 0.42);

export function spiralStair(R: Rig, r: number, a0: number, h: number, f: Fin = C.galv, rf: Fin = C.yellow, dir = 1) {
  const w = 0.8, ri = r + 0.02, ro = r + w + 0.04, rm = r + 0.42, span = sweepOf(r, h);
  const A = (t: number) => a0 + dir * span * t;
  const k = R.lv ? R.mid(f)! : R.big(f);
  const n = R.lv ? Math.max(6, Math.ceil((h * 1.15) / 1.2)) : 5;
  for (let i = 0; i < n; i++) {
    const t0 = i / n, t1 = (i + 1) / n;
    if (R.lv < 2) R.quad(k, polar(ri, A(t0), t0 * h), polar(ro, A(t0), t0 * h), polar(ro, A(t1), t1 * h), polar(ri, A(t1), t1 * h), [0, 1, 0]);
    if (!R.lv) continue;
    if (R.lv === 1) R.quad(k, polar(ri, A(t0), t0 * h - 0.05), polar(ro, A(t0), t0 * h - 0.05), polar(ro, A(t1), t1 * h - 0.05), polar(ri, A(t1), t1 * h - 0.05), [0, -1, 0]);
    const m = A((t0 + t1) / 2), out: V = [Math.cos(m), 0, Math.sin(m)], inn: V = [-out[0], 0, -out[2]];
    for (const [rr, up, dn] of [[ro, 0.04, 0.24], [ri + 0.02, 0.02, 0.22]]) { const q = [polar(rr, A(t0), t0 * h - dn), polar(rr, A(t1), t1 * h - dn), polar(rr, A(t1), t1 * h + up), polar(rr, A(t0), t0 * h + up)]; R.quad(k, q[0], q[1], q[2], q[3], out); if (rr === ro) R.quad(k, q[0], q[1], q[2], q[3], inn); }
    if (i % 2 && t0 * h > 0.5) R.bar(k, polar(r - 0.02, A(t0), t0 * h - 0.9), polar(ro, A(t0), t0 * h - 0.18), 0.06, 0.06);
  }
  const land = (dir * 1.4) / rm;
  if (!R.lv) return A(1) + land;
  if (R.lv === 2) {
    const g = R.mid(C.grate)!, steps = Math.round(h / 0.2);
    for (let i = 1; i <= steps; i++) {
      const a = A((i - 1) / steps), b = A(i / steps) + dir * (0.04 / r), y = (i / steps) * h;
      const p = [polar(ri, a, y), polar(ro, a, y), polar(ro, b, y), polar(ri, b, y)];
      R.quad(g, p[0], p[1], p[2], p[3], [0, 1, 0]); R.quad(g, p[0], p[1], p[2], p[3], [0, -1, 0]);
    }
  }
  const g = R.mid(rf)!, line = (up: number) => Array.from({ length: n + 1 }, (_, i) => R.P(...(polar(ro, A(i / n), (i / n) * h + up) as [number, number, number]))), tri = [[0.03, -0.02], [0, 0.03], [-0.03, -0.02]];
  g.sweep(tri, line(1), { smooth: true }); g.sweep(tri, line(0.5), { smooth: true, scale: 0.8 });
  for (let i = 0; i <= n; i++) R.tube(g, polar(ro, A(i / n), (i / n) * h), polar(ro, A(i / n), (i / n) * h + 1), 0.025, 3);
  const L = facing(R, rm, A(1) + land / 2);
  L.box(L.mid(C.grate), 0, h - 0.06, -0.1, 1.5, 0.06, w + 0.3, true);
  L.bar(L.mid(f), [0, h - 1.1, -0.45], [0, h - 0.1, 0.4], 0.06, 0.06);
  L.rail([[-0.75, h, w / 2 + 0.03], [0.75, h, w / 2 + 0.03]], rf, 1.07, false);
  R.box(facing(R, rm, A(0) - (dir * 0.4) / rm).mid(C.concrete), 0, -0.6, 0, 1.2, 0.68, 1.1);
  return A(1) + land;
}

function girderRing(R: Rig, r: number, h: number, y: number, a0: number, dir: number, f: Fin, n: number) {
  const span = sweepOf(r, h), o = Math.min(0.55, r * 0.04);
  const from = a0 + dir * (span * Math.min(1, (y + 0.6) / h) + 1 / r), arc = TAU - (span * Math.min(1, 3.2 / h) + 2 / r);
  const path = Array.from({ length: n + 1 }, (_, i) => polar(r, from + (dir * arc * i) / n, y));
  const k = R.mid(f, 0.8)!;
  for (let i = 0; i < n; i++) {
    const A = from + (dir * arc * i) / n, B = from + (dir * arc * (i + 1)) / n, m = (A + B) / 2, out: V = [Math.cos(m), 0, Math.sin(m)];
    R.quad(k, polar(r - 0.03, A, y + 0.06), polar(r + o, A, y + 0.06), polar(r + o, B, y + 0.06), polar(r - 0.03, B, y + 0.06), [0, 1, 0]);
    R.quad(k, polar(r - 0.03, A, y), polar(r + o, A, y), polar(r + o, B, y), polar(r - 0.03, B, y), [0, -1, 0]);
    R.quad(k, polar(r + o, A, y - 0.18), polar(r + o, B, y - 0.18), polar(r + o, B, y + 0.06), polar(r + o, A, y + 0.06), out);
    if (R.lv < 2 || i % 2) continue;
    const G = R.part(path[i][0], 0, path[i][2], Math.atan2(Math.cos(A), Math.sin(A))), g = G.fine(f, 0.72);
    for (const s of [-1, 1]) G.quad(g, [0, y, -0.03], [0, y, o], [0, y - 0.05, o], [0, y - 0.5, -0.03], [s, 0, 0]);
  }
}

function manway(R: Rig, r: number, a: number, f: Fin, s = 0.4) {
  const M = R.part(Math.cos(a) * r, 0, Math.sin(a) * r, Math.atan2(Math.cos(a), Math.sin(a))), y = 1.15;
  M.tube(M.mid(f, 0.9), [0, y, -0.2], [0, y, 0.3], s, 18);
  M.revolve(M.mid(f, 0.85)!, [0, y, 0], [0, 0, 1], [[s + 0.22, -0.06], [s + 0.22, 0.03], [s, 0.03]], 20);
  M.revolve(M.mid(C.grey)!, [0, y, 0.3], [0, 0, 1], [[s, -0.05], [s + 0.1, -0.05], [s + 0.1, 0.06], [0, 0.06]], 20);
  M.flange([0, y, 0.3], [0, 0, 1], s + 0.02);
  M.pipe(M.fine(C.frame), [[s + 0.2, y - 0.2, 0.1], [s + 0.2, y + s + 0.3, 0.1], [s + 0.2, y + s + 0.3, 0.42], [0, y + s + 0.3, 0.42], [0, y + 0.05, 0.42]], 0.025, 6, 0.08);
}

function vent(R: Rig, x: number, y: number, z: number, s: number) {
  R.cyl(R.mid(C.grey), x, y - 0.3, z, s, 0.9, 12);
  R.mid(C.stainless)?.lathe(x, y + 0.6, z, [[0, 0], [s * 0.6, 0], [s * 0.6, 0.12], [s * 1.7, 0.12], [s * 1.7, 0.2], [0, 0.45]], R.seg(14));
  R.flange([x, y + 0.3, z], [0, 1, 0], s);
}

export function storageTank(R: Rig, t: Shell) {
  const { r, h } = t, f = t.f ?? fin('industry_tank', 0xc9c7bf, 0.3), rise = t.rise ?? r * 0.1, big = r >= 6;
  const ao = R.ao; R.ao = 0;
  const { n, roofAt, course } = body(R, r, h, rise, !!t.dome, f);
  (R.lv ? R.mid(C.concrete, 0.8)! : R.big(C.concrete, 0.8)).lathe(0, 0, 0, [[r + 0.35, -1.5], [r + 0.35, 0.12], [r, 0.12]], n);
  if (R.lv) hoop(R.mid(f, 0.8), r, h - 0.14, 0.1, 0.16, n);
  const dir = t.dir ?? 1, a0 = t.stair ?? 0.4;
  let top: number;
  if (big || (r >= 4 && h >= 6)) top = spiralStair(R, r, a0, h, C.galv, C.yellow, dir);
  else { facing(R, r, a0).ladder(h, C.galv); top = a0; }
  R.cyl(R.big(C.grey), 0, roofAt(0) - 0.3, 0, Math.max(0.22, r * 0.04), 0.9, 10);
  if (!R.lv) { R.ao = ao; return; }
  const at = (a: number, d = 0) => R.part(Math.cos(a) * (r + d), 0, Math.sin(a) * (r + d), Math.atan2(Math.cos(a), Math.sin(a)));

  const seam = R.fine(f, 0.78);
  const girder = r >= 8 && h >= 8 ? h - Math.min(3, h * 0.24) : 0;
  if (seam) for (let y = course; y < h - 1; y += course) if (Math.abs(y - girder) > 0.4) seam.lathe(0, 0, 0, [[r + 0.015, y - 0.04], [r + 0.015, y + 0.04]], n);
  if (girder) girderRing(R, r, h, girder, a0, dir, f, Math.round(n * 0.75));
  if (t.deluge) {
    const y = h - 0.8, m = 40, ring = Array.from({ length: m + 1 }, (_, i) => polar(r + 0.35, a0 + dir * (sweepOf(r, h) + 3.5 / r) + (dir * (TAU - sweepOf(r, h) - 6 / r) * i) / m, y));
    R.pipe(R.mid(C.red), ring, 0.08, 6, 0, true);
    const e = a0 + dir * (TAU - 2.5 / r);
    R.pipe(R.mid(C.red), [ring[m], polar(r + 0.35, e, 0.6), polar(r + 1.4, e, 0.4), polar(r + 1.4, e, -0.8)], 0.08, 6, 0.15);
    R.valve(polar(r + 0.35, e, 1.4), [0, 1, 0], 0.1, [Math.cos(e), 0, Math.sin(e)]);
  }

  const rr = r - (big ? 0.12 : 0.08), gate = r >= 4 && (big || h >= 6) ? [top + (dir * 0.05) / rr, top - (dir * 1.5) / rr] : [a0 - 0.5 / rr, a0 + 0.5 / rr];
  const [g0, g1] = gate[0] < gate[1] ? gate : [gate[1], gate[0]];
  ringRail(R, rr, roofAt(rr), g1, g0 + TAU, C.yellow);
  vent(R, 0, roofAt(0) + 0.3, 0, Math.max(0.25, r * 0.045));
  if (big) {
    for (let i = 0; i < 3; i++) { const a = top + 0.8 + i * 2.05, d = r * 0.55; vent(R, Math.cos(a) * d, roofAt(d), Math.sin(a) * d, 0.22); }
    const H = at(top + dir * (4 / r), -2.4), y = roofAt(r - 2.4);
    H.cyl(H.mid(C.grey), 0, y - 0.2, 0, 0.45, 0.55, 16); H.cyl(H.mid(f, 0.85), 0, y + 0.35, 0, 0.52, 0.07, 16);
    const G = at(top + dir * (7 / r), -1.3), gy = roofAt(r - 1.3);
    G.cyl(G.mid(C.grey), 0, gy - 0.1, 0, 0.12, 0.9, 8); G.box(G.mid(C.blue), 0, gy + 0.8, 0, 0.4, 0.35, 0.35, true);
    if (R.lv === 2) { const s = R.mid(f, 0.6), q = 0.03, c = t.dome ? 4 : 1, st = (r * 0.9) / c; for (let i = 0; i < 16; i++) for (let j = 0; j < c; j++) { const a = ((i + 0.5) / 16) * TAU, d0 = r * 0.98 - j * st, d1 = d0 - st; R.quad(s, polar(d0, a - q / d0, roofAt(d0) + 0.03), polar(d0, a + q / d0, roofAt(d0) + 0.03), polar(d1, a + q / d1, roofAt(d1) + 0.03), polar(d1, a - q / d1, roofAt(d1) + 0.03), [0, 1, 0]); } }
  }

  manway(R, r, t.manway, f, big ? 0.5 : 0.36);
  if (big) manway(R, r, t.manway + (dir * 3) / r, f, 0.36);
  const S = at(a0 - (dir * 1.8) / r);
  S.placard(0, 2.2, 0.03, big ? 1.3 : 1);
  if (t.gauge !== undefined && r >= 5) {
    const G = at(t.gauge), gt = girder ? girder - 0.8 : h - 0.5;
    G.box(G.mid(C.white, 0.9), 0, 1.2, 0.1, 0.4, gt - 1.2, 0.05, true);
    G.box(G.mid(C.red), 0, 1.2 + (gt - 1.2) * 0.55, 0.14, 0.48, 0.18, 0.04, true);
    const m = G.fine(C.dark);
    if (m) for (let y = 1.5; y < gt; y += 0.5) G.box(m, -0.1, y, 0.13, y % 1 < 0.01 ? 0.24 : 0.12, 0.03, 0.01);
    G.rod(G.mid(C.dark), 0.3, 1.4, 0.18, 0.3, girder || h, 0.18, 0.01, 4);
    G.box(G.mid(C.grey), 0.5, 1.1, 0.2, 0.3, 0.5, 0.3, true);
  }
  for (const a of t.risers ?? []) {
    const P = at(a), pr = 0.4;
    P.pipe(P.mid(C.jacket), [[0, h - 4.2, -0.2], [0, h - 4.2, 1.0], [0, 1.0, 1.0], [0, 1.0, 2.4], [0, -0.8, 2.4]], pr, 14, 0.7);
    P.bands([[0, 3.4, 1.0], [0, h - 5, 1.0]], pr);
    for (let y = 4; y < h - 5; y += 4) P.box(P.mid(C.frame), 0, y, 0.4, 0.9, 0.14, 0.9, true);
    P.valve([0, 2.4, 1.0], [0, 1, 0], pr, [0, 0, 1]);
    P.flange([0, h - 4.2, 0.2], [0, 0, 1], pr);
    P.box(P.mid(C.concrete), 0, -1, 2.4, 1.6, 1.15, 1.6);
  }
  R.ao = ao;
}

export function outlet(R: Rig, r: number, a: number, len: number, pr = 0.2, y = 1, f: Fin = C.grey) {
  const O = R.part(Math.cos(a) * r, 0, Math.sin(a) * r, Math.atan2(Math.cos(a), Math.sin(a)));
  O.disc(O.mid(C.jacket, 0.8), [0, y, 0.03], [0, 0, 1], pr * 2 + 0.1, 16);
  O.tube(O.lv ? O.mid(f) : O.big(f), [0, y, -0.3], [0, y, len], pr, O.seg(12));
  if (!O.lv) return;
  O.flange([0, y, 0.3], [0, 0, 1], pr);
  O.valve([0, y, Math.min(1.6, len / 2)], [0, 0, 1], pr);
  for (let z = 3; z < len - 0.5; z += 4) O.box(O.mid(C.concrete), 0, -0.8, z, pr * 3, 0.8 + y - pr + 0.03, 0.35);
}
