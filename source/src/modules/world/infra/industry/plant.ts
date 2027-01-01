import { C, TAU, fin, mix, type Fin, type Rig } from './rig.ts';
import type { V } from '../kit.ts';
import { outlet, storageTank } from './tanks.ts';

export function tank(R: Rig, r: number, h: number, c = 0xc9c7bf) {
  const a0 = 0.4, out = a0 - 1.3;
  storageTank(R, { r, h, f: fin('industry_tank', c, 0.3), rise: r * 0.16, stair: a0, manway: out + Math.max(0.9, 2.4 / r), gauge: out - 2.5 / r });
  outlet(R, r, out, 1.2, Math.min(0.25, Math.max(0.08, r * 0.06)), 0.9);
  const pr = Math.min(0.25, Math.max(0.08, r * 0.06)), x = Math.cos(out), z = Math.sin(out);
  R.pipe(R.mid(C.grey), [[x * (r + 1.1), 0.9, z * (r + 1.1)], [x * (r + 1.3), 0.9, z * (r + 1.3)], [x * (r + 1.3), -0.4, z * (r + 1.3)]], pr, 10, pr * 1.5);
}

export const batteryPitch = (r: number) => 2 * r + 1.6;
export const batteryHeader = (r: number) => r + 1.9;
export const BATTERY_Y = 0.8;
export function battery(R: Rig, n: number, r: number, c = 0xc4c3bb, open = false) {
  const pitch = batteryPitch(r), w = n * pitch + 1.6, d = 2 * r + 5.6, h = Math.max(6, r * 2.6), hz = batteryHeader(r), hy = BATTERY_Y, pr = Math.max(0.14, r * 0.07);
  bundWall(R, w, d, 1.3);
  R.box(R.big(C.concrete, 0.78), 0, -0.6, 0, w - 0.5, 0.68, d - 0.5);
  const x = (i: number) => (i - (n - 1) / 2) * pitch;
  for (let i = 0; i < n; i++) {
    const T = R.part(x(i), 0, -0.7);
    storageTank(T, { r, h: i === n - 1 && n > 2 ? h - 1.2 : h, f: fin('industry_tank', c, i % 2 ? 0.4 : 0.28), rise: r * 0.16, stair: 3.6, manway: 2.45, gauge: 0.7 });
    R.pipe(R.lv ? R.mid(C.grey) : R.big(C.grey), [[x(i), hy, r - 1.0], [x(i), hy, hz]], pr * 0.7, 10);
    R.valve([x(i), hy, r + 0.6], [0, 0, 1], pr * 0.7);
  }
  const end: V[] = open ? [[w / 2 + 0.5, hy, hz]] : [[x(n - 1) + 0.9, hy, hz], [x(n - 1) + 0.9, -0.3, hz]];
  R.pipe(R.big(C.grey), [[x(0), hy, hz], ...end], pr, 12, pr * 1.8, true);
  for (let i = 0; i < n - 1; i++) R.box(R.mid(C.concrete), x(i) + pitch / 2, 0, hz, 0.35, hy - pr, 0.6);
}

export function bullet(R: Rig, len: number, r: number, f: Fin = C.white, bund = true) {
  const y = r + 0.75;
  const shell = fin('industry_tank', f.c, 0.4);
  R.vessel(R.big(shell), 0, y, 0, len, r, 24);
  if (bund) bundWall(R, len + 2, 2 * r + 2, 0.7);
  if (!R.lv) return;
  R.pad(0, 0, len + 2, 2 * r + 2, 0.12);
  for (const s of [-0.3, 0.3]) { R.slab(R.mid(C.concrete), s * len, 0.1, 0, 0.5, 1.0, r * 1.7); R.box(R.mid(C.frame), s * len, 1.1, 0, 0.3, 0.1, r * 1.5); }
  const a = R.mid(C.grey)!;
  for (const s of [-0.12, 0.18]) { R.cyl(a, s * len, y + r - 0.1, 0, 0.18, 0.45, 10); R.flange([s * len, y + r + 0.3, 0], [0, 1, 0], 0.18); }
  R.pipe(R.mid(C.stainless), [[0.18 * len, y + r + 0.3, 0], [0.18 * len, y + r + 1.4, 0]], 0.06, 6);
  outlet(R.at(-len * 0.05, 0, 0), r * 0.9, Math.PI / 2, 0.5, 0.12, 0.6);
  R.pipe(R.mid(C.grey), [[-len * 0.05, 0.6, r * 0.9 + 0.45], [-len * 0.05, 0.6, r * 0.9 + 0.6], [-len * 0.05, 0, r * 0.9 + 0.6]], 0.12, 10, 0.15);
  R.rod(R.mid(C.grey), -len * 0.05, 0.6, 0, -len * 0.05, y - r + 0.1, 0, 0.12, 8);
  R.rod(R.mid(C.grey), -len * 0.05, 0.6, 0, -len * 0.05, 0.6, r, 0.12, 8);
  const L = R.at(len * 0.05, 0.1, r * 1.0); L.ladder(y + r - 0.1, C.galv, false);
  R.deck(len * 0.05, y + r, r * 0.3, 1.4, r * 1.4, 'ew', C.yellow, false);
  R.at(-len * 0.25, 0, r).placard(0, y, 0.03, 0.8);
}

export function bundWall(R: Rig, w: number, d: number, h = 1, t = 0.3) {
  const k = R.big(C.concrete);
  for (const s of [-1, 1]) { R.slab(k, 0, -0.6, (s * (d - t)) / 2, w, h + 0.6, t, 0.04); R.slab(k, (s * (w - t)) / 2, -0.6, 0, t, h + 0.6, d - 2 * t + 0.1, 0.04); }
}

export function cowl(R: Rig, x: number, y: number, z: number, r: number, h: number, f: Fin) {
  const n = 28;
  if (!R.lv) { R.cyl(R.big(f), x, y, z, r * 1.15, h, 12, r); return; }
  R.lathe(R.big(f), x, y, z, [[r * 1.18, 0], [r * 1.06, h * 0.18], [r, h * 0.4], [r * 1.03, h * 0.8], [r * 1.12, h]], n);
  R.lathe(R.mid(f, 0.55), x, y, z, [[r * 1.12, h], [r * 1.02, h * 0.8], [r * 0.98, 0.05], [0, 0.05]], n);
  R.disc(R.mid(C.hole), [x, y + 0.08, z], [0, 1, 0], r, n);
  rotor(R.at(x, y + Math.min(0.7, h * 0.35), z), r * 0.95);
}
export function rotor(R: Rig, r: number, blades = r > 2 ? 8 : 5) {
  const k = R.mid(fin('matte', 0x55595c, 0.2));
  if (!k) return;
  R.cyl(k, 0, -0.3, 0, r * 0.14, 0.5, 10);
  for (let i = 0; i < blades; i++) {
    const B = R.at(0, 0, 0, (i / blades) * TAU), w = r * 0.11, p = w * 0.35, kk = B.mid(fin('matte', 0x6a6e70, 0.2));
    const q: V[] = [[r * 0.1, -p, -w * 0.7], [r, -p * 0.6, -w], [r, p * 0.6, w], [r * 0.1, p, w * 0.7]];
    B.quad(kk, q[0], q[1], q[2], q[3], [0, 1, 0]); B.quad(kk, q[0], q[1], q[2], q[3], [0, -1, 0]);
  }
}

export function coolingTower(R: Rig, cells: number, s: number, lift = 0, f: Fin = fin('industry_clad', 0xaeb4b2, 0.6), header = true) {
  const L = cells * s, h = s * 0.95, y0 = lift + 0.5, inlet = h * 0.42;
  if (lift > 0) {
    const k = R.big(C.frame);
    for (let i = 0; i <= cells; i++) for (const z of [-0.4, 0.4]) R.box(k, -L / 2 + i * s, 0, z * s, 0.25, lift, 0.25);
    for (const z of [-0.4, 0.4]) R.box(k, 0, lift - 0.35, z * s, L + 0.4, 0.35, 0.25, true);
    for (let i = 0; i <= cells; i++) R.box(R.mid(C.frame), -L / 2 + i * s, lift, 0, 0.2, 0.25, s, true);
  } else R.pad(0, 0, L + 1.5, s + 1.5, 0.2);
  const b = y0 - 0.3;
  R.slab(R.big(C.grey, 0.8), 0, b, 0, L + 0.1, 0.6, s + 0.1);
  const c0 = b + 0.6;
  R.box(R.big(fin('louver', 0x4c5051, 0.7)), 0, c0, 0, L - 0.3, inlet, s - 0.5);
  R.slab(R.big(f), 0, c0 + inlet, 0, L, h - inlet, s, 0.05);
  R.box(R.big(f, 0.85), 0, c0 + h, 0, L + 0.12, 0.12, s + 0.12, true);
  const top = c0 + h + 0.12;
  for (let i = 0; i < cells; i++) cowl(R, -L / 2 + (i + 0.5) * s, top, 0, s * 0.33, s * 0.32, f);
  if (!R.lv) return;
  for (let i = 0; i <= cells; i++) for (const z of [-1, 1]) R.box(R.mid(C.frame), -L / 2 + i * s, c0, (z * (s - 0.15)) / 2, 0.18, inlet, 0.18);
  for (const side of [0, Math.PI]) {
    const S = R.at(0, c0, 0, side), bl = S.fine(fin('painted', 0x73797b, 0.28));
    if (bl) for (let y = 0.15; y < inlet - 0.05; y += 0.28) S.quad(bl, [-L / 2, y - 0.12, s / 2], [L / 2, y - 0.12, s / 2], [L / 2, y + 0.1, s / 2 - 0.28], [-L / 2, y + 0.1, s / 2 - 0.28], [0, 1, 0.5]);
    for (let i = 1; i < cells; i++) S.box(S.fine(f, 0.85), -L / 2 + i * s, inlet, s / 2, 0.12, h - inlet, 0.06);
  }
  const e = 0.1, X = L / 2 - e, Z = s / 2 - e;
  R.rail([[-X, top, -Z], [X, top, -Z], [X, top, Z], [-X, top, Z], [-X, top, 0.5]]);
  R.at(-L / 2, 0.2, 0, -Math.PI / 2).ladder(top - 0.2);
  if (header) {
    const pr = Math.max(0.15, s * 0.055), hz = s / 2 + pr + 0.7, hy = c0 + inlet * 0.75;
    const rz = hz + pr * 2.6, ry = lift + 0.15 + pr * 0.8;
    R.pipe(R.big(C.jacket), [[-L / 2 + s * 0.3, hy, hz], [L / 2 + 0.3, hy, hz], [L / 2 + 0.3, -0.4, hz]], pr, 14, pr * 1.6, true);
    R.bands([[-L / 2 + s * 0.3, hy, hz], [L / 2 - 0.3, hy, hz]], pr);
    R.pipe(R.big(C.jacket), [[-L / 2 + s * 0.25, ry, rz], [L / 2 + 0.3, ry, rz], [L / 2 + 0.3, -0.4, rz]], pr, 14, pr * 1.4, true);
    for (let i = 0; i < cells; i++) {
      const x = -L / 2 + (i + 0.5) * s;
      R.pipe(R.mid(C.jacket), [[x, hy, hz], [x, c0 + h - 0.6, hz], [x, c0 + h - 0.6, s / 2 - 0.1]], pr * 0.6, 10);
      R.valve([x, c0 + inlet + 0.2, hz], [0, 1, 0], pr * 0.6, [0, 0, 1]);
      R.column(x + s * 0.3, hz, hy - pr, 0.16, C.frame, lift ? 0 : 0.25);
      R.pipe(R.mid(C.jacket), [[x - s * 0.2, b + 0.3, s / 2 - 0.1], [x - s * 0.2, b + 0.3, rz], [x - s * 0.2, ry, rz]], pr * 0.6, 8);
    }
  }
}

export function towerDress(R: Rig, D: number, H: number, risers: number[], from: number, to: number, half = Infinity, sink = false) {
  const pr = 0.42, hz = D / 2 + 1.5, hy = 5.6, ez = D / 2 + 1.0, x0 = Math.min(from, to), x1 = Math.max(from, to);
  const s = Math.sign(to - from), far = risers.reduce((a, b) => ((b - a) * s < 0 ? b : a), risers[0]);
  R.pipe(R.big(C.jacket), [...(sink ? [[to, -0.6, hz]] : []), [to, hy, hz], [far, hy, hz], [far, H - 2.2, hz], [far, H - 2.2, D / 2 - 0.2]], pr * 1.15, 16, 0.75);
  R.pipe(R.big(C.jacket), [...(sink ? [[to + Math.sign(to - from) * 1.6, -0.6, hz + 0.3], [to + Math.sign(to - from) * 1.6, 1.0, hz + 0.3]] : [[to, 1.0, hz + 0.3]]), [from, 1.0, hz + 0.3], [from, 1.0, D / 2 - 0.2]], pr * 1.2, 16, 0.8);
  if (!R.lv) { for (const x of risers) R.tube(R.big(C.jacket), [x, hy, hz], [x, H - 2.2, hz], pr, 6); return; }
  const lo = Math.min(far, to) + 1, hi = Math.max(far, to);
  for (let x = x0; x < x1; x += 16) {
    const e = Math.min(x + 16, x1), m = (x + e) / 2, S = R.part(m, 0, hz), u = Math.max(x, lo), v = Math.min(e, hi);
    if (v > u) S.bands([[u - m, hy, 0], [v - m, hy, 0]], pr * 1.15);
    S.bands([[x - m + 0.8, 1.0, 0.3], [e - m - 0.8, 1.0, 0.3]], pr * 1.2);
  }
  for (const wx of risers) {
    const Q = R.part(wx, 0, 0), x = 0, q = wx === far ? pr * 1.15 : pr;
    if (wx !== far) {
      Q.pipe(Q.mid(C.jacket), [[x, hy, hz], [x, H - 2.2, hz], [x, H - 2.2, D / 2 - 0.2]], pr, 14, 0.7);
      Q.bands([[x, hy + 0.6, hz], [x, H - 3, hz]], pr);
    }
    Q.flange([x, hy + 0.95, hz], [0, 1, 0], q); Q.valve([x, (hy + H - 2.2) / 2 + 0.4, hz], [0, 1, 0], q, [0, 0, 1]);
    Q.revolve(Q.mid(C.grey)!, [x, H - 2.2, D / 2], [0, 0, 1], [[q + 0.15, -0.1], [q + 0.15, 0.12], [q, 0.12]], 14);
    Q.box(Q.mid(C.frame), x, H - 3.6, D / 2 + 0.75, 1.4, 0.15, 1.5, true);
    const o = Math.abs(wx + 2.5 * s) < half - 0.6 ? 2.5 * s : -2.5 * s;
    Q.pipe(Q.mid(C.jacket), [[x + o, 1.0, ez + 0.8], [x + o, 1.0, D / 2 - 0.2]], pr * 0.8, 12);
    Q.valve([x + o, 1.0, D / 2 + 0.75], [0, 0, 1], pr * 0.8);
  }
  if (sink) { R.pad(to + s * 0.8, hz + 0.2, 3.6, 2.2, 0.15); R.valve([to, 2.8, hz], [0, 1, 0], pr, [0, 0, 1]); }
  for (let t = 1.5; t < x1 - x0 - 1.5; t += 6) {
    const x = from + s * t;
    R.column(x, hz + 0.95, hy + 0.7, 0.22); R.beam(R.mid(C.frame), [x, hy - 0.6, Math.abs(x) < half ? D / 2 : hz - 0.7], [x, hy - 0.6, hz + 1.05], 0.18, 0.22);
    R.beam(R.mid(C.frame), [x, hy - 2, hz + 0.95], [x, hy - 0.65, hz - 0.4], 0.12, 0.12);
    R.box(R.mid(C.concrete), x, -0.5, hz + 0.3, 0.4, 1.05, 1.2);
  }
}

export function generator(R: Rig, L: number, f: Fin = C.beige) {
  const W = 2.5, H = 2.7, y = 0.85;
  R.pad(0, 0, L + 1.2, W + 1.2, 0.2);
  R.box(R.big(C.dark), 0, R.lv ? 0.2 : 0, 0, L - 0.2, y - (R.lv ? 0.2 : 0), W - 0.1);
  R.slab(R.big(f), 0, y, 0, L, H, W, 0.06);
  R.box(R.big(f, 0.92), 0, y + H, 0, L + 0.1, 0.08, W + 0.1, true);
  const sy = y + H + 0.6;
  R.vessel(R.big(C.stainless), L * 0.1, sy, 0, Math.min(3.4, L * 0.4), 0.36, 14);
  const sl = Math.min(3.4, L * 0.4) / 2 - 0.1;
  R.pipe(R.big(C.stainless), [[L * 0.1 - sl, sy, 0], [L * 0.1 - sl - 0.5, sy, 0], [L * 0.1 - sl - 0.5, sy + 1.6, 0]], 0.17, 10);
  if (!R.lv) return;
  R.disc(R.mid(C.hole), [L * 0.1 - sl - 0.5, sy + 1.6, 0], [0, 1, 0], 0.17, 10);
  R.pipe(R.mid(C.stainless), [[L * 0.1 + sl, sy, 0], [L * 0.1 + sl + 0.5, sy, 0], [L * 0.1 + sl + 0.5, y + H, 0]], 0.17, 10);
  for (const s of [-1, 1]) R.box(R.mid(C.frame), L * 0.1 + s * sl * 0.6, y + H, 0, 0.1, 0.35, 0.6);
  const E = R.at(L / 2, y, 0, Math.PI / 2); E.louvre(0, 0.2, 0, W - 0.4, H - 0.4, f);
  for (const side of [0, Math.PI]) {
    const S = R.at(0, y, 0, side);
    S.louvre(L / 2 - 1.3, 0.3, W / 2, 1.8, H - 0.6, f);
    S.louvre(-L / 2 + 0.8, 1.2, W / 2, 1.0, H - 1.5, f);
    const doors = Math.floor((L - 4) / 1.1);
    for (let i = 0; i < doors; i++) {
      const x = -L / 2 + 2.2 + i * 1.1;
      S.face(S.mid(C.dark), x, 0.25, W / 2 + 0.005, 1.02, 2.04);
      S.box(S.mid(f, 1.02), x, 0.27, W / 2 + 0.01, 0.98, 2.0, 0.02);
      S.box(S.fine(C.stainless), x + 0.36, 1.2, W / 2 + 0.04, 0.14, 0.04, 0.04, true);
      for (const hy of [0.5, 1.9]) S.box(S.fine(C.stainless), x - 0.47, hy, W / 2 + 0.03, 0.04, 0.12, 0.04);
    }
    S.box(S.fine(fin('glass')), -L / 2 + 2.2, 1.6, W / 2 + 0.03, 0.4, 0.3, 0.02);
  }
  R.box(R.mid(fin('matte', 0xc0281e, 0)), -L / 2 + 1.6, y - 0.2, W / 2 + 0.05, 0.08, 0.08, 0.08);
  for (const a of [-1, 1]) R.bollard(a * (L / 2 + 0.35), W / 2 + 0.4);
}

export function switchgear(R: Rig, n: number, f: Fin = fin('industry_clad', 0x7f8783, 0.55)) {
  const L = n * 0.95, H = 2.5;
  R.pad(0, 0.2, L + 0.8, 3.2, 0.2);
  R.slab(R.big(f), 0, 0.2, 0, L, H, 2);
  R.box(R.big(f, 0.9), 0, 0.2 + H, 0.2, L + 0.15, 0.1, 2.6, true);
  if (!R.lv) return;
  for (let i = 0; i < n; i++) {
    const x = -L / 2 + 0.475 + i * 0.95;
    R.face(R.mid(C.dark), x, 0.4, 1.005, 0.88, 2.14);
    R.box(R.mid(f, 1.03), x, 0.42, 1.01, 0.84, 2.1, 0.02);
    if (i % 3 === 1) R.louvre(x, 0.6, 1.02, 0.5, 0.4, f); else R.box(R.fine(fin('glass')), x, 1.8, 1.03, 0.25, 0.25, 0.02);
    R.box(R.fine(C.stainless), x + 0.3, 1.3, 1.05, 0.04, 0.18, 0.05, true);
    R.face(R.fine(fin('matte', i % 2 ? 0x3aa04a : 0xc23b30, 0)), x - 0.2, 2.25, 1.025, 0.07, 0.07);
    R.face(R.fine(fin('matte', 0xe08020, 0)), x, 1.3, 1.025, 0.22, 0.15);
  }
  R.box(R.mid(C.galv), 0, H + 0.6, -0.5, L, 0.1, 0.5, true);
  for (const s of [-1, 1]) R.box(R.mid(C.galv), s * (L / 2 - 0.3), H + 0.25, -0.5, 0.08, 0.4, 0.08);
}

export function pumpSkid(R: Rig, n: number, f: Fin = C.blue) {
  const L = n * 1.8 + 0.4;
  R.pad(0, 0, L + 0.6, 3.6, 0.2);
  R.box(R.big(C.frame), 0, 0.2, 0, L, 0.15, 2.8);
  R.pipe(R.big(C.grey), [[-L / 2 - 0.1, -0.4, 0.9], [-L / 2 - 0.1, 2.6, 0.9], [L / 2, 2.6, 0.9]], 0.22, 12, 0.35, true);
  R.pipe(R.big(C.grey), [[-L / 2, 0.9, 1.9], [L / 2 + 0.1, 0.9, 1.9], [L / 2 + 0.1, -0.4, 1.9]], 0.22, 12, 0.35, true);
  if (!R.lv) { R.box(R.big(f), 0, 0.3, 0, L - 0.6, 0.9, 2); return; }
  R.flange([L / 2, 2.6, 0.9], [1, 0, 0], 0.22); R.flange([-L / 2, 0.9, 1.9], [1, 0, 0], 0.22);
  R.valve([-L / 2 - 0.1, 1.3, 0.9], [0, 1, 0], 0.22, [0, 0, -1]);
  for (let i = 0; i < n; i++) {
    const x = -L / 2 + 1.1 + i * 1.8;
    R.box(R.mid(C.dark), x, 0.35, -0.1, 0.8, 0.15, 2.2);
    R.vessel(R.mid(f), x, 0.95, -0.55, 1.1, 0.34, 14, 0.08, false);
    if (R.lv === 2) for (let j = 0; j < 6; j++) { const a = (j / 6) * Math.PI; R.tube(R.fine(f), [x + Math.cos(a) * 0.35, 0.95 + Math.sin(a) * 0.35, -1], [x + Math.cos(a) * 0.35, 0.95 + Math.sin(a) * 0.35, -0.1], 0.025, 4); }
    R.tube(R.mid(C.yellow), [x, 0.95, 0], [x, 0.95, 0.55], 0.16, 8);
    R.revolve(R.mid(f, 0.9)!, [x, 0.9, 0.8], [0, 0, 1], [[0, -0.2], [0.4, -0.15], [0.42, 0], [0.38, 0.15], [0.15, 0.25]], 16);
    R.tube(R.mid(C.grey), [x, 0.9, 1.0], [x, 0.9, 1.9], 0.15, 10);
    R.tube(R.mid(C.grey), [x + 0.2, 1.0, 0.9], [x + 0.2, 2.6, 0.9], 0.13, 10);
    R.valve([x + 0.2, 1.9, 0.9], [0, 1, 0], 0.13, [0, 0, -1]);
    R.flange([x + 0.2, 1.4, 0.9], [0, 1, 0], 0.13); R.flange([x, 0.9, 1.3], [0, 0, 1], 0.15);
  }
  for (const s of [-1, 1]) R.column(s * (L / 2 - 0.1), 0.9, 2.4, 0.14, C.frame, 0);
  R.box(R.mid(C.grey), -L / 2 + 0.5, 1.1, -1.35, 0.6, 0.8, 0.25, true);
  R.box(R.mid(C.frame), -L / 2 + 0.5, 0.3, -1.35, 0.08, 0.9, 0.08);
}

export interface Line { r: number; o: number; f: Fin; tier: number }

const line = (c: number) => fin('painted', c, 0.28);
const HOT = [C.jacket, C.jacket, C.stainless, C.grey];
const COLD = [C.grey, line(0x4f6e58), line(0x41638a), C.dark, C.stainless, line(0xa8683a), line(0x9a9686), C.red];
const TIER = 1.7, TRAY = 0.75;

export function linesFor(w: number, tiers: number, rnd: () => number, hot = true): Line[] {
  const out: Line[] = [];
  for (let t = 0; t < tiers; t++) {
    const top = t === tiers - 1, large = hot ? t === 0 || tiers === 1 : t === 0;
    const sizes: number[] = [];
    const room = w - 0.5 - (top ? TRAY + 0.2 : 0);
    const main = large ? 0.28 + rnd() * 0.08 : 0.16 + rnd() * 0.05;
    sizes.push(main);
    let used = main * 2;
    for (;;) {
      const q = rnd(), r = q < 0.2 ? 0.18 + rnd() * 0.06 : q < 0.55 ? 0.11 + rnd() * 0.06 : 0.05 + rnd() * 0.04;
      if (used + 2 * r + 0.12 > room) break;
      sizes.splice(Math.floor(rnd() * (sizes.length + 1)), 0, r); used += 2 * r + 0.12;
    }
    const gap = (room - used) / sizes.length + 0.12;
    let o = -w / 2 + 0.25 + gap / 2;
    for (const r of sizes) {
      const pal = hot && (r === main || (large ? r > 0.18 && rnd() < 0.7 : rnd() < 0.25)) ? HOT : COLD;
      const f = r < 0.09 && hot && rnd() < 0.4 ? C.yellow : pal[Math.floor(rnd() * pal.length)];
      out.push({ r, o: o + r, f, tier: t });
      o += 2 * r + gap;
    }
  }
  return out;
}

export type End = 'wall' | 'drop';
export interface Rack {
  path: V[];
  w: number; tiers: number; lines: Line[]; frame?: Fin;
  bents: [number, number][];
  ends: [End, End];
  loop?: [number, number];
}

const flat = (a: V, b: V) => Math.hypot(b[0] - a[0], b[2] - a[2]);

export function offsetPath(P: V[], o: number, u: number, ext: [number, number] = [0, 0]): V[] {
  const dir = (i: number): number[] | null => { if (i < 0 || i >= P.length - 1) return null; const l = flat(P[i], P[i + 1]); return l < 0.1 ? null : [(P[i + 1][0] - P[i][0]) / l, (P[i + 1][2] - P[i][2]) / l]; };
  const near = (i: number, s: number): number[] | null => { for (let j = i; j >= 0 && j < P.length - 1; j += s) { const d = dir(j); if (d) return d; } return null; };
  return P.map((p, i) => {
    const a = near(i - 1, -1) ?? near(i, 1)!, b = near(i, 1) ?? a;
    const k = o / Math.max(0.3, 1 + a[0] * b[0] + a[1] * b[1]);
    let x = p[0] - (a[1] + b[1]) * k, z = p[2] + (a[0] + b[0]) * k;
    let e = i === 0 ? -ext[0] : i === P.length - 1 ? ext[1] : 0;
    const j = i < P.length - 1 && !dir(i) ? i : i > 0 && !dir(i - 1) ? i - 1 : -1;
    if (j >= 0) e += (P[j + 1][1] > P[j][1] ? -u : u);
    x += a[0] * e; z += a[1] * e;
    return [x, p[1] + u, z];
  });
}

function terminate(path: V[], ends: [End, End]): V[] {
  const out = [...path];
  if (ends[0] === 'drop') out.unshift([path[0][0], -0.6, path[0][2]]);
  const l = path[path.length - 1];
  if (ends[1] === 'drop') out.push([l[0], -0.6, l[2]]);
  return out;
}

export function rack(R: Rig, q: Rack) {
  const { path: P, w, tiers, lines, ends } = q, f = q.frame ?? C.frame, high = (tiers - 1) * TIER + 0.3;
  const leg = (i: number) => { const a = P[i], b = P[i + 1], l = flat(a, b), d = [(b[0] - a[0]) / l, (b[2] - a[2]) / l]; return { a, b, l, d, yaw: Math.atan2(-d[1], d[0]) }; };
  const legs = P.slice(0, -1).map((_, i) => i).filter((i) => flat(P[i], P[i + 1]) > 0.1);
  const ext: [number, number] = [ends[0] === 'wall' ? 0.6 : 0, ends[1] === 'wall' ? 0.6 : 0];

  q.bents.forEach(([i, t], n) => {
    const { a, d, yaw } = leg(i), S = R.part(a[0] + d[0] * t, 0, a[2] + d[1] * t, yaw), h = a[1];
    for (const s of [-1, 1]) S.column(0, (s * w) / 2, h + high, 0.32, f, 0.5);
    if (!R.lv) return;
    for (let k = 0; k < tiers; k++) S.ibeam(S.big(f), [0, h + k * TIER - 0.17, -w / 2], [0, h + k * TIER - 0.17, w / 2], 0.34, 0.22);
    if (R.lv === 2) for (const s of [-1, 1]) S.bar(S.fine(f), [0, h - 1.0, (s * w) / 2], [0, h - 0.3, s * (w / 2 - 0.7)], 0.08, 0.08);
    const nx = q.bents[n + 1];
    if (nx && nx[0] === i) {
      const g = nx[1] - t;
      for (const s of [-1, 1]) {
        S.ibeam(S.mid(f), [0, h - 0.5, (s * w) / 2], [g, h - 0.5, (s * w) / 2], 0.26, 0.16);
        if (n % 4 === 1 && g < 9) { S.bar(S.mid(f), [0, 0.8, (s * w) / 2], [g, h - 0.6, (s * w) / 2], 0.1, 0.1); S.bar(S.mid(f), [g, 0.8, (s * w) / 2], [0, h - 0.6, (s * w) / 2], 0.1, 0.1); }
      }
      for (let m = 1, c = Math.ceil(g / 7); m < c; m++) for (let k = 0; k < tiers; k++) S.beam(S.mid(f), [(g * m) / c, h + k * TIER - 0.14, -w / 2], [(g * m) / c, h + k * TIER - 0.14, w / 2], 0.18, 0.26);
      if (g > 9) for (const s of [-1, 1]) {
        const c = Math.round(g / 2.5), y0 = h - 0.5, y1 = h + high + 0.6, z = (s * w) / 2;
        S.beam(S.mid(f), [0, y1, z], [g, y1, z], 0.16, 0.2);
        for (let m = 0; m < c; m++) S.bar(S.mid(f), [(g * m) / c, m % 2 ? y1 : y0, z], [(g * (m + 1)) / c, m % 2 ? y0 : y1, z], 0.1, 0.1);
      }
    }
  });

  if (!R.lv) {
    for (let k = 0; k < tiers; k++) R.big(lines.filter((l) => l.tier === k).sort((a, b) => b.r - a.r)[0]?.f ?? C.jacket).sweep([[w / 2 - 0.2, 0], [w / 2 - 0.2, 0.6], [-w / 2 + 0.2, 0.6], [-w / 2 + 0.2, 0]], terminate(offsetPath(P, 0, k * TIER, ext), ends).map((p) => R.P(p[0], p[1], p[2])));
    return;
  }

  const lead = lines.find((l) => l.tier === tiers - 1 && l.r > 0.15);
  lines.forEach((l, i) => {
    const lift = l.tier * TIER, u = lift + l.r + 0.08, hot = l.f === C.jacket;
    const route = offsetPath(P, l.o, u, [ext[0], ext[1] - (ends[1] === 'wall' ? 0 : lift * 0.9)]);
    if (ends[0] === 'drop' && lift) { const { d } = leg(legs[0]); route[0] = [route[0][0] + d[0] * lift * 0.9, route[0][1], route[0][2] + d[1] * lift * 0.9]; }
    let full = route;
    const loops = q.loop && (hot || l === lead) && l.tier === tiers - 1;
    if (loops) {
      const [j, t] = q.loop!, { l: len } = leg(j), a = route[j], b = route[j + 1], A = mix(a, b, (t - 1.8) / len), B = mix(a, b, (t + 1.8) / len);
      full = [...route.slice(0, j + 1), A, [A[0], A[1] + 2, A[2]], [B[0], B[1] + 2, B[2]], B, ...route.slice(j + 1)];
    }
    const k = l.r > 0.18 ? R.big(l.f) : R.mid(l.f);
    R.pipe(k, terminate(full, ends), l.r, l.r > 0.2 ? 12 : l.r > 0.1 ? 8 : 6, Math.max(0.25, l.r * 1.6));

    for (const e of [0, 1]) {
      const p = route[e ? route.length - 1 : 0], { d } = leg(e ? legs[legs.length - 1] : legs[0]);
      const S = R.part(p[0], 0, p[2]);
      if (ends[e] === 'drop') {
        if (l.r >= 0.1 && (i + e) % 2 === 0) S.valve([0, 1.3 + (i % 3) * 0.35, 0], [0, 1, 0], l.r, [d[0] * (e ? 1 : -1), 0, d[1] * (e ? 1 : -1)]);
        else S.flange([0, 0.9, 0], [0, 1, 0], l.r);
        if (hot) S.bands([[0, 2.6, 0], [0, u + P[e ? P.length - 1 : 0][1] - 0.8, 0]], l.r);
      } else if (l.r > 0.1) S.flange([d[0] * (e ? -1.1 : 1.1), p[1], d[1] * (e ? -1.1 : 1.1)], [d[0], 0, d[1]], l.r);
    }
    for (const j of legs) {
      const { l: len, d } = leg(j), A = mix(route[j], route[j + 1], Math.min(0.45, (w / 2 + 0.6) / len)), B = mix(route[j + 1], route[j], Math.min(0.45, (w / 2 + 0.6) / len)), run = flat(A, B);
      const inLoop = (p: V) => loops && q.loop![0] === j && Math.abs(flat(p, P[j]) - q.loop![1]) < 2.8;
      for (let t = 0; t < run - 0.5; t += 12) {
        const a = mix(A, B, t / run), b = mix(A, B, Math.min(1, (t + 12) / run)), c = mix(a, b, 0.5), S = R.part(c[0], 0, c[2]);
        const la: V = [a[0] - c[0], a[1], a[2] - c[2]], lb: V = [b[0] - c[0], b[1], b[2] - c[2]], D: V = [d[0], 0, d[1]];
        if (inLoop(c) || inLoop(a) || inLoop(b)) continue;
        const q1 = mix(la, lb, 0.2 + ((i * 0.37) % 0.6));
        if (hot) { S.bands([la, lb], l.r); if (R.lv === 2 && run > 8) S.tube(S.fine(fin('matte', [0xb8962a, 0x3d7a48, 0x35648f][i % 3], 0.5)), q1, [q1[0] + d[0] * 0.35, q1[1], q1[2] + d[1] * 0.35], l.r * 1.015, 12); }
        else {
          S.flange(q1, D, l.r, C.frame);
          if (l.r >= 0.1 && (i + Math.round(t)) % 3 === 0 && Math.abs(l.o) > w / 4) S.valve(mix(la, lb, 0.85), D, l.r, [-d[1] * Math.sign(l.o), 0, d[0] * Math.sign(l.o)]);
          else if (R.lv === 2 && i % 2) S.flange(mix(la, lb, 0.92), D, l.r, C.frame);
        }
      }
    }
    if (R.lv === 2) for (const [j, t] of q.bents) { const { a, d, yaw } = leg(j), S = R.part(a[0] + d[0] * t, 0, a[2] + d[1] * t, yaw); S.box(S.fine(C.dark), 0, a[1] + lift, l.o, 0.3, 0.12, 0.07); }
  });

  const to = w / 2 - 0.25 - TRAY / 2, tu = (tiers - 1) * TIER + 0.05, tExt: [number, number] = [ext[0], ends[1] === 'wall' ? ext[1] : -tu * 0.9];
  const tray = (o: number, u: number) => {
    const r = offsetPath(P, to + o, tu + 0.05 + u, tExt);
    if (ends[0] === 'drop') { const { d } = leg(legs[0]); r[0] = [r[0][0] + d[0] * tu * 0.9, r[0][1], r[0][2] + d[1] * tu * 0.9]; }
    return terminate(r, ends);
  };
  const W3 = (p: V[]) => p.map((v) => R.P(v[0], v[1], v[2]));
  for (const s of [-1, 1]) R.mid(C.galv)!.sweep([[0.015, -0.02], [0.015, 0.14], [-0.015, 0.14], [-0.015, -0.02]], W3(tray((s * TRAY) / 2, 0)), { caps: true });
  if (R.lv === 2) {
    for (let c = 0; c < 7; c++) R.mid(c === 2 ? fin('matte', 0x8a4a22, 0.5) : C.rubber)!.pipe(W3(tray(-0.28 + c * 0.093, 0.05 + (c % 2) * 0.04)), 0.035 + (c % 3) * 0.008, 5);
    for (const j of legs) { const { a, l: len, d, yaw } = leg(j), S = R.at(a[0] + d[0] * len / 2, 0, a[2] + d[1] * len / 2, yaw), kk = S.mid(C.galv, 0.9); for (let t = -len / 2 + 0.5; t < len / 2 - 0.5; t += 0.6) S.box(kk, t, a[1] + tu + 0.03, to, 0.04, 0.03, TRAY, true); }
  } else R.mid(C.rubber)!.sweep([[0.3, 0], [0.3, 0.1], [-0.3, 0.1], [-0.3, 0]], W3(tray(0, 0.02)));

  for (const e of [0, 1]) if (ends[e] === 'drop') {
    const p = P[e ? P.length - 1 : 0], { d, yaw } = leg(e ? legs[legs.length - 1] : legs[0]), back = (tiers - 1) * TIER * 0.9, m = (e ? -1 : 1) * back / 2;
    const S = R.at(p[0] + d[0] * m, 0, p[2] + d[1] * m, yaw);
    S.pad(0, 0, back + 1.6, w + 0.4, 0.2);
    for (const s of [-1, 1]) S.bollard((e ? 1 : -1) * (back / 2 + 1), s * (w / 2));
  }
}

export function steamMain(R: Rig, len: number, r = 0.38, h = 1.6, reach = 3.2, f: Fin = C.frame) {
  const loops = Math.max(1, Math.floor(len / 40)), x0 = -len / 2, x1 = len / 2, half = 2.2;
  const at = Array.from({ length: loops }, (_, i) => x0 + (len * (i + 0.5)) / loops);
  const run = (o: number, rr: number, lf: Fin, grow: number) => {
    const y = h + rr + 0.12, p: V[] = [[x0, -0.4, o], [x0, y, o]];
    for (const a of at) p.push([a - half - grow, y, o], [a - half - grow, y, o + reach + grow], [a + half + grow, y, o + reach + grow], [a + half + grow, y, o]);
    p.push([x1, y, o], [x1, -0.4, o]);
    R.pipe(rr > 0.1 ? R.big(lf) : R.mid(lf), p, rr, rr > 0.1 ? 14 : 6, Math.max(0.3, rr * 1.7));
    if (lf === C.jacket) for (let i = 1; i < p.length - 2; i++) {
      const A = p[i], B = p[i + 1], l = flat(A, B);
      if (l > 2) for (let t = 0.8; t < l - 1.2; t += 10) { const a = mix(A, B, t / l), b = mix(A, B, Math.min(l - 0.8, t + 10) / l), S = R.part(a[0], 0, a[2]); S.bands([[0, y, 0], [b[0] - a[0], y, b[2] - a[2]]], rr); }
    }
    else if (R.lv === 2) for (let x = x0 + 4; x < x1 - 2; x += 9) if (!at.some((a) => Math.abs(x - a) < half + 3)) R.part(x, 0, o).flange([0, y, 0], [1, 0, 0], rr);
  };
  run(0.6, r, C.jacket, 0); run(-0.15, r * 0.5, C.jacket, 0.8); run(-0.55, 0.11, C.green, 1.2); run(-0.85, 0.07, C.yellow, 1.5); run(-1.1, 0.06, C.grey, 1.75);
  if (!R.lv) return;
  for (let x = x0 + 1.5; x < x1 - 1; x += 5) {
    if (at.some((a) => Math.abs(x - a) < half + 2.4)) continue;
    R.column(x, -0.2, h - 0.2, 0.26, f, 0.3); R.ibeam(R.mid(f), [x, h - 0.12, -1.4], [x, h - 0.12, 1.2], 0.24, 0.2);
  }
  for (const a of at) for (const s of [-1, 1]) { R.column(a + s * half, reach - 0.6, h - 0.2, 0.22, f, 0.3); R.ibeam(R.mid(f), [a + s * (half - 0.3), h - 0.12, reach - 0.6], [a + s * (half + 2), h - 0.12, reach - 0.6], 0.22, 0.18); }
  R.valve([x0 + 3, h + r + 0.12, 0.6], [1, 0, 0], r * 0.8);
  R.valve([x1 - 3, h + 0.23, -0.55], [1, 0, 0], 0.11, [0, 0, -1]);
  for (const x of [x0 + 7.5, x1 - 7.5]) {
    const S = R.part(x, 0, 0.6);
    S.pipe(S.fine(C.dark), [[0, h + 0.2, 0], [0, 0.5, 0], [0, 0.5, 0.7]], 0.04, 6);
    S.box(S.fine(C.blue), 0, 0.4, 0.8, 0.22, 0.2, 0.25, true);
    S.pipe(S.fine(C.dark), [[0, 0.5, 0.9], [0, 0.5, 1.2], [0, -0.2, 1.2]], 0.04, 6);
  }
  for (const x of [x0, x1]) R.pad(x, -0.1, 1.5, 3.2, 0.2);
}
