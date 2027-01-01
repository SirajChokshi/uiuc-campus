import type { V } from '../kit.ts';
import { noise } from '../../util.ts';
import { facing } from './tanks.ts';
import { C, TAU, fin, madd, mix, type Fin, type Rig } from './rig.ts';

const panel = (c: number, w = 0.3) => fin('sheetmetal', c, w);
export const stone = (c: number) => fin('ballast', c, 0, 1.25);

export function pile(R: Rig, r: number, h: number, c: number, seed = 1, len = r) {
  const k = R.big(stone(c)), n = R.lv === 2 ? 28 : R.lv ? 14 : 8, m = R.lv === 2 ? 7 : R.lv ? 4 : 2, i0 = k.n;
  const pt = (i: number, j: number): V => {
    const a = ((i % n) / n) * TAU, t = j / m, wob = 1 + (noise(Math.cos(a) * 1.5 + seed, Math.sin(a) * 1.5 + seed * 1.7, 3) - 0.5) * 0.35;
    const rr = (1 - t * 0.92) * wob, y = j === 0 ? -0.3 : h * t * (1 - 0.1 * t * t) + noise(Math.cos(a) * 3 + seed, Math.sin(a) * 3 + j, 9) * 0.12 * R.lv * (t < 1 ? 1 : 0);
    return [Math.cos(a) * rr * len, y, Math.sin(a) * rr * r];
  };
  for (let j = 0; j <= m; j++) for (let i = 0; i <= n; i++) {
    const p = pt(i, j), a = (i / n) * TAU, up = j === m ? 0.3 : j === 0 ? 0.8 : 1, sx = (Math.cos(a) * h * up) / len, sz = (Math.sin(a) * h * up) / r, l = Math.hypot(sx, 1, sz);
    const N = R.D(sx / l, 1 / l, sz / l), W = R.P(p[0], p[1], p[2]);
    k.v(W[0], W[1], W[2], N[0], N[1], N[2], W[0], W[2]);
  }
  for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) { const a = i0 + j * (n + 1) + i, b = a + n + 1; k.idx.push(a, b, b + 1, a, b + 1, a + 1); }
  const cI = k.n, top = R.P(0, h * 0.94, 0); k.v(top[0], top[1], top[2], 0, 1, 0, top[0], top[2]);
  for (let i = 0; i < n; i++) { const a = i0 + m * (n + 1) + i; k.idx.push(cI, a + 1, a); }
}

export function conveyor(R: Rig, len: number, y0: number, y1: number, f: Fin = C.frame, covered = true, bents?: number[]) {
  const w = 1.3, d = 1.1, x0 = -len / 2, Y = (x: number) => y0 + ((x - x0) / len) * (y1 - y0);
  const at = (x: number, dy: number, z: number): V => [x, Y(x) + dy, z];
  if (!R.lv) R.beam(R.big(f), at(x0, 0, 0), at(-x0, 0, 0), w, d);
  else {
    const k = R.big(f), n = Math.max(3, Math.round(len / 1.5));
    for (const s of [-1, 1]) {
      R.beam(k, at(x0, -d / 2, (s * w) / 2), at(-x0, -d / 2, (s * w) / 2), 0.1, 0.12); R.beam(k, at(x0, d / 2, (s * w) / 2), at(-x0, d / 2, (s * w) / 2), 0.1, 0.12);
      const m = R.mid(f)!;
      for (let i = 0; i < n; i++) {
        const a = x0 + (len * i) / n, b = x0 + (len * (i + 1)) / n, flip = i % 2 ? 1 : -1;
        R.bar(m, at(a, (-flip * d) / 2, (s * w) / 2), at(b, (flip * d) / 2, (s * w) / 2), 0.07, 0.07);
        if (R.lv === 2) R.bar(m, at(a, -d / 2, (s * w) / 2), at(a, d / 2, (s * w) / 2), 0.06, 0.06);
      }
    }
    R.beam(R.big(C.rubber), at(x0, d / 2 + 0.25, 0), at(-x0, d / 2 + 0.25, 0), 1.0, 0.05);
    R.beam(R.mid(C.rubber), at(x0, d / 2 - 0.15, 0), at(-x0, d / 2 - 0.15, 0), 0.95, 0.03);
    const id = R.fine(C.red);
    if (id) for (let x = x0 + 0.5; x < -x0; x += 1.2) for (const s of [-1, 1]) R.rod(id, x, Y(x) + d / 2 + 0.2, s * 0.2, x, Y(x) + d / 2 + 0.36, s * 0.58, 0.06, 6);
  }
  if (covered) {
    const k = R.big(panel(0xb9bdbd)), arc = [[0.75, 0], [0.7, 0.35], [0.45, 0.62], [0, 0.72], [-0.45, 0.62], [-0.7, 0.35], [-0.75, 0]];
    const path = [at(x0 + 1.5, d / 2 + 0.2, 0), at(-x0 - 1, d / 2 + 0.2, 0)].map((q) => R.P(q[0], q[1], q[2]));
    k.sweep(arc, path, { smooth: true, open: true });
    if (R.lv) R.mid(C.frame, 0.6)!.sweep([...arc].reverse(), path, { smooth: true, open: true });
  }
  const posts = bents ?? Array.from({ length: Math.max(1, Math.floor(len / 12)) }, (_, i) => x0 + (len * (i + 1)) / (Math.floor(len / 12) + 1.2)).filter((x) => Y(x) > 2.2);
  for (const x of posts) {
    const y = Y(x) - d / 2;
    for (const s of [-1, 1]) R.beam(R.big(f), [x, -0.3, s * (0.8 + y * 0.12)], [x, y, s * 0.65], 0.25, 0.25);
    if (R.lv) for (let t = 0; t < 1; t += 0.34) { const z0 = (0.8 + y * 0.12 * (1 - t)), z1 = 0.8 + y * 0.12 * (0.66 - t); R.bar(R.mid(f), [x, y * t, -z0], [x, y * (t + 0.34), z1], 0.1); R.bar(R.mid(f), [x, y * t, z0], [x, y * (t + 0.34), -z1], 0.1); }
    for (const s of [-1, 1]) R.box(R.mid(C.concrete), x, -0.5, s * (0.8 + y * 0.12), 0.7, 0.8, 0.7);
  }
  R.box(R.big(f, 0.9), -x0 + 0.2, y1 - 0.9, 0, 1.4, 2.2, 1.6, true);
  hopper(R.at(x0 + 0.6, y0 - 0.2, 0), 2.6, 2.4, 1.5, f, 0.3, 0x9a9184);
  R.box(R.big(C.dark), x0 + 0.8, -0.3, 0, 2.6, y0, 1.5);
  if (R.lv) {
    R.beam(R.mid(C.grate), at(x0 + 2, -0.4, w / 2 + 0.45), at(-x0 - 0.5, -0.4, w / 2 + 0.45), 0.8, 0.05);
    R.rail([at(x0 + 2, -0.4, w / 2 + 0.85), at(-x0 - 0.5, -0.4, w / 2 + 0.85)], C.yellow, 1.05, false);
    R.rod(R.mid(C.blue), -x0 + 0.2, y1, 0.8, -x0 + 0.2, y1, 1.5, 0.25, 10);
  }
}

export function hopper(R: Rig, w: number, d: number, h: number, f: Fin = C.frame, throat = 0.3, load?: number) {
  const b = (sx: number, sz: number): V => [(sx * w * throat) / 2, 0, (sz * d * throat) / 2], t = (sx: number, sz: number): V => [(sx * w) / 2, h, (sz * d) / 2];
  const c = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
  for (let i = 0; i < 4; i++) {
    const [a, e] = [c[i], c[(i + 1) % 4]], n: V = [a[0] + e[0], -0.6, a[1] + e[1]];
    R.quad(R.big(f), b(a[0], a[1]), b(e[0], e[1]), t(e[0], e[1]), t(a[0], a[1]), n);
    if (R.lv) R.quad(R.big(f, 0.55), b(a[0], a[1]), b(e[0], e[1]), t(e[0], e[1]), t(a[0], a[1]), [-n[0], 0.6, -n[2]]);
    R.beam(R.mid(f, 0.85), t(a[0], a[1]), t(e[0], e[1]), 0.12, 0.14);
    if (R.lv === 2) for (const u of [0.33, 0.66]) R.bar(R.fine(f, 0.85), mix(b(a[0], a[1]), b(e[0], e[1]), u), mix(t(a[0], a[1]), t(e[0], e[1]), u), 0.06, 0.08);
  }
  if (load !== undefined) { const S = R.at(0, h * 0.8, 0); pile(S, d * 0.42, 0.7, load, w, w * 0.45); }
}

export function bin(R: Rig, s: number, f: Fin = C.grey, load = 0x8d857a) {
  const leg = 3.6, hh = s * 0.55, wall = s * 0.6;
  for (const a of [-1, 1]) for (const b of [-1, 1]) R.column((a * s) / 2, (b * s) / 2, leg + hh, 0.3, f, 0.3);
  hopper(R.at(0, leg, 0), s, s, hh, f, 0.2);
  R.box(R.big(f), 0, leg + hh, 0, s, wall, s);
  if (R.lv) {
    for (let i = -1; i <= 1; i++) for (const [x, z, rot] of [[0, s / 2, 0], [0, -s / 2, Math.PI], [s / 2, 0, Math.PI / 2], [-s / 2, 0, -Math.PI / 2]]) { const S = R.at(x, 0, z, rot); S.box(S.fine(f, 0.85), (i * s) / 3, leg + hh, 0.05, 0.1, wall, 0.12); S.bar(S.mid(f, 0.9), [-s / 2, 0.6, 0], [s / 2, leg, 0], 0.08); }
    R.box(R.flat(stone(load)), 0, leg + hh + wall + 0.01, 0, s - 0.2, 0.02, s - 0.2);
    R.at(0, 0, s / 2 + 0.05).ladder(leg + hh + wall);
    R.box(R.mid(C.dark), 0, leg - 0.4, 0, s * 0.25, 0.4, s * 0.25, true);
  }
}

export function silo(R: Rig, r: number, h: number, shell: Fin = C.white) {
  const f = fin('industry_tank', shell.c, 0.4);
  const y0 = 4.5, cone = r * 1.1, n = 28;
  R.lathe(R.big(f), 0, 0, 0, [[0.35, y0 - 0.4], [0.35, y0], [r, y0 + cone], [r, h], [0.5, h + r * 0.3], [0, h + r * 0.3]], n);
  for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU; R.beam(R.big(C.frame), [Math.cos(a) * r, -0.3, Math.sin(a) * r], [Math.cos(a) * r, y0 + cone + 0.5, Math.sin(a) * r], 0.28, 0.28); if (R.lv) { const b = a + TAU / 6; R.bar(R.mid(C.frame), [Math.cos(a) * r, 2.8, Math.sin(a) * r], [Math.cos(b) * r, y0 + 0.2, Math.sin(b) * r], 0.1); R.box(R.mid(C.concrete), Math.cos(a) * r, -0.5, Math.sin(a) * r, 0.8, 0.8, 0.8); } }
  if (!R.lv) return;
  R.box(R.mid(C.galv), 0, h + r * 0.3, 0, 1.1, 1.0, 1.1);
  for (let y = y0 + cone + 2.4; y < h - 1; y += 2.4) R.lathe(R.fine(f, 0.92), 0, 0, 0, [[r + 0.01, y], [r + 0.01, y + 0.05]], n);
  const F = facing(R, r, 1); F.ladder(h);
  R.pipe(R.mid(C.galv), [[r * 0.2, h + r * 0.3 - 0.3, r * 0.4], [r * 0.2, h + r * 0.5, r + 0.3], [r * 0.2, -0.3, r + 0.3]], 0.08, 8);
  R.valve([r * 0.2, 1.3, r + 0.3], [0, 1, 0], 0.1, [0, 0, 1]);
}

export function duct(R: Rig, p: V[], w: number, h: number, f: Fin = C.jacket) {
  const k = R.big(f), path = p.map((q) => R.P(q[0], q[1], q[2]));
  k.sweep([[w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2], [-w / 2, -h / 2]], path, { caps: true });
  if (!R.lv) return;
  for (let i = 0; i < p.length - 1; i++) {
    const a = p[i], b = p[i + 1], d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(d[0], d[1], d[2]);
    const g = R.lv === 2 ? R.fine(C.galv)! : i % 2 ? null : R.mid(C.galv);
    if (!g) continue;
    const u = d.map((e) => e / l);
    for (let t = 0.6; t < l - 0.3; t += R.lv === 2 ? 1.5 : 4.5) {
      const c = madd(a, u, t), o = 0.1;
      g.sweep([[w / 2 + o / 2, -h / 2 - o / 2], [w / 2 + o / 2, h / 2 + o / 2], [-w / 2 - o / 2, h / 2 + o / 2], [-w / 2 - o / 2, -h / 2 - o / 2]], [R.P(c[0], c[1], c[2]), R.P(...(madd(c, u, 0.06) as [number, number, number]))], {});
    }
  }
}

export function baghouse(R: Rig, f: Fin = fin('industry_clad', 0xaeaca4, 0.6)) {
  const L = 7, D = 4, y = 5.2, H = 5;
  for (const x of [-L / 2, 0, L / 2]) for (const z of [-1, 1]) R.column(x, (z * D) / 2, y, 0.3, C.frame, 0.3);
  for (const x of [-L / 4, L / 4]) { hopper(R.at(x, 2.4, 0), L / 2, D, y - 2.4, f, 0.15); if (R.lv) { R.cyl(R.mid(C.blue), x, 1.9, 0, 0.32, 0.5, 12); R.lathe(R.mid(C.dark), x, 0, 0, [[0.6, 0], [0.6, 1.3], [0.25, 1.9]], 12); } }
  R.slab(R.big(f), 0, y, 0, L, H, D);
  R.box(R.big(f, 0.92), 0, y + H, 0, L + 0.1, 0.5, D + 0.1, true);
  duct(R, [[L / 2 - 0.2, y + H - 0.9, 0], [L / 2 + 1.5, y + H - 0.9, 0], [L / 2 + 1.5, 1.4, 0]], 1.4, 1.4);
  R.vessel(R.big(C.grey), L / 2 + 1.6, 1.3, 0, 0.9, 1.1, 18, 0.05);
  R.lathe(R.big(C.galv), L / 2 + 1.6, 1.3, -0.6, [[0.55, 0], [0.55, 11], [0.5, 11], [0.5, 10], [0, 10]], 16);
  if (!R.lv) return;
  R.pad(0.8, 0, L + 4, D + 1.2, 0.15);
  for (const rot of [0, Math.PI]) { const S = R.at(0, 0, 0, rot); for (let x = -L / 2 + 1; x < L / 2; x += 1.25) S.box(S.fine(f, 0.88), x, y, D / 2 + 0.05, 0.08, H, 0.1); S.box(S.mid(f, 0.9), 0, y + H + 1.0, D / 2 + 0.25, L - 1, 0.4, 0.4, true); }
  R.rail([[-L / 2, y + H + 0.5, -D / 2], [L / 2, y + H + 0.5, -D / 2], [L / 2, y + H + 0.5, D / 2], [-L / 2, y + H + 0.5, D / 2], [-L / 2, y + H + 0.5, -D / 2 + 1]]);
  R.at(-L / 2, 0, -1, -Math.PI / 2).ladder(y + H + 0.5);
  R.tube(R.mid(C.blue), [L / 2 + 2, 1.0, 0], [L / 2 + 3, 1.0, 0], 0.4, 12);
}

export function dock(R: Rig, w: number, h: number) {
  if (!R.lv) return;
  const e = w / 2;
  for (const s of [-1, 1]) {
    R.slab(R.mid(C.rubber), s * (e + 0.17), 0.5, 0.17, 0.3, h - 0.4, 0.34, 0.05);
    R.face(R.mid(fin('matte', 0xd9b51e, 0.3)), s * (e + 0.17), 1.2, 0.345, 0.08, 1.6);
    R.box(R.mid(C.dark), s * (e + 0.25), 0.25, 0.12, 0.45, 0.3, 0.24, true);
    R.bollard(s * (e + 0.75), 0.6);
  }
  R.slab(R.mid(C.rubber), 0, h + 0.1, 0.2, w + 0.64, 0.45, 0.4, 0.05);
  const L = R.at(e + 0.75, 0, 0);
  L.box(L.mid(C.yellow), 0.3, 2.6, 0.08, 0.18, 0.4, 0.16, true);
  L.face(L.fine(fin('matte', 0xc2281e, 0)), 0.3, 2.82, 0.165, 0.12, 0.12); L.face(L.fine(fin('matte', 0x2a9a40, 0)), 0.3, 2.65, 0.165, 0.12, 0.12);
  R.at(0, 0, 0.05).lamp(0, h + 1.0, 0.1);
}

export function cage(R: Rig, w: number, rnd: () => number) {
  const d = 1.3, h = 2.1;
  if (!R.lv) return;
  R.pad(0, 0, w + 0.3, d + 0.3, 0.1);
  const k = R.mid(C.galv)!;
  for (const x of [-w / 2, 0, w / 2]) for (const z of [-d / 2, d / 2]) R.bar(k, [x, 0.1, z], [x, h, z], 0.06);
  for (const y of [0.15, h]) { for (const z of [-d / 2, d / 2]) R.bar(k, [-w / 2, y, z], [w / 2, y, z], 0.05); for (const x of [-w / 2, w / 2]) R.bar(k, [x, y, -d / 2], [x, y, d / 2], 0.05); }
  R.box(R.mid(panel(0x9aa0a2)), 0, h, 0, w + 0.2, 0.05, d + 0.25, true);
  const cols = [0x3f7a4a, 0x2f2f31, 0x7a2e2a, 0x3a5f9a, 0xb8b8b0, 0xd9a21b];
  const base = Math.floor(rnd() * cols.length);
  for (let row = 0; row < 3; row++) for (let x = -w / 2 + 0.2; x < w / 2 - 0.15; x += 0.26) {
    const q = rnd(), c = cols[(base + (x > 0 ? 1 : 0) + (q > 0.8 ? 2 : 0)) % cols.length];
    if (q < 0.15 + (row === 2 ? 0.2 : 0)) continue;
    const z = -0.4 + row * 0.27, kk = R.mid(fin('painted', c, 0.28))!;
    if (R.lv === 2) { kk.lathe(x, 0.1, z, [[0.115, 0], [0.115, 1.3], [0.08, 1.4], [0.04, 1.45]], 8); R.fine(C.galv)!.lathe(x, 1.52, z, [[0.05, 0], [0.05, 0.14], [0, 0.17]], 6); }
    else kk.cyl(x, 0.1, z, 0.115, 0.115, 1.5, 5);
  }
  R.mesh([-w / 2, 0.15, d / 2], [w / 2, 0.15, d / 2], h - 0.15); R.mesh([-w / 2, 0.15, -d / 2], [-w / 2, 0.15, d / 2], h - 0.15); R.mesh([w / 2, 0.15, -d / 2], [w / 2, 0.15, d / 2], h - 0.15); R.mesh([-w / 2, 0.15, -d / 2], [w / 2, 0.15, -d / 2], h - 0.15);
  R.face(R.fine(fin('matte', 0xd03020, 0.1)), w * 0.25, 1.0, d / 2 + 0.02, 0.5, 0.35);
  R.rod(R.fine(C.dark), -w / 2, 1.05, 0.38, w / 2, 1.05, 0.38, 0.015, 4);
}

export function container(R: Rig, L: number, c: number, y = 0) {
  const f = panel(c, 0.4), g = fin('industry_clad', c, 0.6), H = 2.59, W = 2.44;
  R.box(R.big(f), 0, y + 0.05, 0, L - 0.06, H - 0.1, W - 0.1);
  R.box(R.big(g, 0.9), 0, y + H - 0.06, 0, L - 0.04, 0.04, W - 0.05);
  if (!R.lv) { R.box(R.big(f), 0, y, 0, L, 0.1, W); return; }
  const k = R.mid(g, 0.85)!;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) R.box(k, sx * (L / 2 - 0.08), y, sz * (W / 2 - 0.08), 0.16, H, 0.16);
  for (const yy of [y, y + H - 0.12]) { for (const s of [-1, 1]) R.box(k, 0, yy, s * (W / 2 - 0.05), L - 0.2, 0.12, 0.1, true); for (const s of [-1, 1]) R.box(k, s * (L / 2 - 0.05), yy, 0, 0.1, 0.12, W - 0.2, true); }
  const E = R.at(L / 2 - 0.04, y, 0, Math.PI / 2);
  E.face(E.mid(g), 0, 0.12, 0.02, W - 0.3, H - 0.24);
  E.face(E.mid(C.dark), 0, 0.12, 0.03, 0.02, H - 0.24);
  for (const x of [-0.75, -0.3, 0.3, 0.75]) { E.rod(E.mid(C.galv), x, 0.1, 0.06, x, H - 0.1, 0.06, 0.018, 5); E.box(E.fine(C.galv), x + 0.12, 1.1, 0.08, 0.3, 0.04, 0.03, true); }
}

export function rolloff(R: Rig, c = 0x35577a) {
  const f = fin('industry_clad', c, 0.8), L = 5.5, W = 2.4, H = 1.6;
  if (!R.lv) { R.box(R.big(f), 0, 0, 0, L, H, W); return; }
  const k = R.big(f);
  R.box(k, 0, 0.15, 0, L, 0.1, W, true);
  for (const s of [-1, 1]) { R.box(k, 0, 0.2, (s * W) / 2, L, H, 0.06, true); R.box(k, (s * L) / 2, 0.2, 0, 0.06, H, W, true); R.box(R.mid(f, 0.85), 0, H + 0.15, (s * W) / 2, L + 0.1, 0.1, 0.14, true); for (let x = -L / 2; x <= L / 2 + 0.01; x += L / 6) R.box(R.mid(f, 0.85), x, 0.2, s * (W / 2 + 0.06), 0.1, H, 0.1); R.box(R.mid(C.dark), 0, 0, s * 0.6, L, 0.18, 0.12); }
  const S = R.at(0, H * 0.75, 0); pile(S, W * 0.38, 0.9, 0x6b5d4c, c % 7, L * 0.42);
}

export function pallets(R: Rig, n: number, rnd: () => number, load = true) {
  if (!R.lv) return;
  for (let i = 0; i < n; i++) {
    const S = R.at((i - (n - 1) / 2) * 1.45, 0, (rnd() - 0.5) * 0.2, (rnd() - 0.5) * 0.15), stackN = 1 + Math.floor(rnd() * (load ? 2 : 8)), kind = load ? Math.floor(rnd() * 4) : 3;
    for (let j = 0; j < (kind === 3 ? stackN + 3 : 1); j++) {
      const y = j * 0.145;
      if (R.lv === 2 && j < 6) { const k = R.mid(C.wood, 0.9 + rnd() * 0.3)!; for (const x of [-0.45, 0, 0.45]) S.box(k, x, y, 0, 0.09, 0.12, 1.2); for (let b = 0; b < 6; b++) S.box(k, 0, y + 0.12, -0.54 + b * 0.216, 1.0, 0.022, 0.12); }
      else S.box(S.mid(C.wood), 0, y, 0, 1, 0.14, 1.2);
    }
    if (kind === 0) { const up = 2 + Math.floor(rnd() * 2), hh = 0.4; for (let j = 0; j < up; j++) for (let q = 0; q < 4; q++) S.slab(S.mid(fin('matte', 0x98805e, 0.6), 0.85 + rnd() * 0.2), ((q % 2) - 0.5) * 0.49, 0.15 + j * hh, (Math.floor(q / 2) - 0.5) * 0.59, 0.47, hh - 0.01, 0.57, 0.02); }
    else if (kind === 1) drums(S.at(0, 0.14, 0), rnd, 2);
    else if (kind === 2) tote(S);
  }
}

function drums(R: Rig, rnd: () => number, n: number) {
  const c = [0x2c5590, 0x2a2b2c, 0x8c2f28, 0x3f6b45][Math.floor(rnd() * 4)], f = fin('painted', c, 0.28);
  for (let i = 0; i < n * n; i++) { const x = ((i % n) - (n - 1) / 2) * 0.6, z = (Math.floor(i / n) - (n - 1) / 2) * 0.6, k = R.mid(f)!; if (R.lv === 2) k.lathe(x, 0, z, [[0.28, 0], [0.28, 0.28], [0.295, 0.3], [0.28, 0.32], [0.28, 0.56], [0.295, 0.58], [0.28, 0.6], [0.28, 0.88], [0, 0.88]], 12); else k.cyl(x, 0, z, 0.28, 0.28, 0.88, 6); }
}
function tote(R: Rig) {
  R.box(R.mid(C.dark), 0, 0.14, 0, 1, 0.12, 1.2);
  R.slab(R.mid(fin('matte', 0xbdbcb2, 0.6)), 0, 0.26, 0, 0.95, 1.0, 1.12, 0.06);
  R.cyl(R.mid(C.red), 0, 1.26, 0, 0.1, 0.05, 8);
  const k = R.fine(C.galv);
  if (!k) return;
  for (const y of [0.5, 0.75, 1.0, 1.25]) { for (const s of [-1, 1]) { R.bar(k, [-0.5, y, s * 0.59], [0.5, y, s * 0.59], 0.02); R.bar(k, [s * 0.5, y, -0.59], [s * 0.5, y, 0.59], 0.02); } }
  for (const t of [-0.5, -0.17, 0.17, 0.5]) for (const s of [-1, 1]) { R.bar(k, [t, 0.26, s * 0.59], [t, 1.26, s * 0.59], 0.02); R.bar(k, [s * 0.5, 0.26, t * 1.18], [s * 0.5, 1.26, t * 1.18], 0.02); }
}

export function spool(R: Rig, r: number, rnd: () => number) {
  if (!R.lv) return;
  const k = R.mid(C.wood, 0.85 + rnd() * 0.3)!, w = r * 0.6;
  for (const s of [-1, 1]) R.revolve(k, [0, r, s * w / 2], [0, 0, 1], [[r * 0.1, -0.04], [r, -0.04], [r, 0.04], [r * 0.1, 0.04]], 20);
  R.tube(R.mid(rnd() > 0.3 ? C.rubber : fin('matte', 0xc8641e, 0.3)), [0, r, -w / 2], [0, r, w / 2], r * (0.5 + rnd() * 0.35), R.seg(16));
  for (const s of [-1, 1]) R.box(R.fine(C.wood), s * r * 0.55, 0, 0, 0.15, 0.15, w);
}

export function pipeStack(R: Rig, L: number, rnd: () => number) {
  const kind = Math.floor(rnd() * 3), r = [0.45, 0.18, 0.12][kind], f = [C.concrete, fin('painted', 0x4f6f5a, 0.28), C.rust][kind];
  const n = kind ? 6 : 3, rows = kind ? 2 + (rnd() > 0.5 ? 1 : 0) : 2;
  if (!R.lv) { R.box(R.big(f), 0, 0, 0, L, r * rows * 1.7, r * 2 * n); return; }
  for (const x of [-L / 3, L / 3]) R.box(R.mid(C.wood), x, 0, 0, 0.15, 0.15, n * 2 * r + 0.3);
  for (let j = 0; j < rows; j++) for (let i = 0; i < n - j; i++) {
    const z = (i - (n - j - 1) / 2) * 2 * r, y = 0.15 + r + j * r * 1.73, o = (rnd() - 0.5) * 0.3;
    R.tube(R.mid(f), [-L / 2 + o, y, z], [L / 2 + o, y, z], r, R.seg(kind ? 10 : 18));
    for (const s of [-1, 1]) {
      if (!kind && R.lv === 2) { R.revolve(R.mid(f)!, [s * L / 2 + o, y, z], [s, 0, 0], [[r, 0], [r * 0.82, 0]], 18); R.revolve(R.mid(f, 0.4)!, [s * L / 2 + o, y, z], [s, 0, 0], [[r * 0.82, 0], [r * 0.82, -1], [0, -1]], 18); }
      else R.disc(R.mid(C.hole), [s * L / 2 + o - s * 0.03, y, z], [s, 0, 0], r, 10);
    }
  }
}

export function bays(R: Rig, n: number, rnd: () => number) {
  const W = 5, D = 6, H = 1.8, L = n * W, fills = [0xd8d0c0, 0xc0ae98, 0xf0e2c4, 0x85827e, 0xb07858];
  const wall = (x: number, z: number, w: number, d: number) => {
    if (R.lv < 2) { R.box(R.big(C.precast), x, -0.3, z, w, H + 0.3, d); return; }
    for (let c = 0; c < 3; c++) { const along = w > d, l = Math.max(w, d), m = Math.round(l / 1.5); for (let i = 0; i < m; i++) { const t = -l / 2 + (l * (i + 0.5)) / m, k = R.big(C.precast, 0.88 + noise(x + i, c + z, 4) * 0.2); R.slab(k, along ? x + t : x, c ? c * 0.6 : -0.3, along ? z : z + t, along ? l / m - 0.015 : w, c ? 0.59 : 0.89, along ? d : l / m - 0.015, 0.03); } }
  };
  wall(0, -D / 2, L + 0.6, 0.6);
  for (let i = 0; i <= n; i++) wall(-L / 2 + i * W, 0.3, 0.6, D - 0.6);
  for (let i = 0; i < n; i++) {
    const c = fills[Math.floor(rnd() * fills.length)], h = 0.8 + rnd() * 1.1;
    if (rnd() < 0.15) continue;
    pile(R.at(-L / 2 + (i + 0.5) * W, 0, -0.2), D * 0.45, h, c, i + rnd() * 9, W * 0.45);
  }
}

export function lumberRack(R: Rig, L: number, rnd: () => number) {
  const f = fin('painted', 0x34506f, 0.28), H = 3.6;
  if (!R.lv) { R.box(R.big(C.wood), 0, 0.6, 0, L, 2.4, 2); return; }
  for (let x = -L / 2; x <= L / 2 + 0.01; x += L / 3) { R.ibeam(R.mid(f), [x, 0, 0], [x, H, 0], 0.22); R.box(R.mid(f), x, 0, 0, 0.2, 0.2, 2.4); for (let y = 0.9; y < H; y += 0.9) R.beam(R.mid(C.yellow), [x, y, -1.15], [x, y, 1.15], 0.08, 0.12); }
  for (let y = 0.96; y < H; y += 0.9) for (const s of [-1, 1]) {
    const q = rnd(); if (q < 0.25) continue;
    if (q < 0.6) R.box(R.mid(C.wood, 0.9 + q * 0.3), (rnd() - 0.5) * 0.6, y, s * 0.62, L + 0.6, 0.25 + rnd() * 0.2, 0.8, true);
    else for (let i = 0; i < 3; i++) R.tube(R.mid(fin('steel', 0x77736e, 0.28)), [-L / 2 - 0.5, y + 0.11, s * (0.35 + i * 0.27)], [L / 2 + 0.5, y + 0.11, s * (0.35 + i * 0.27)], 0.11, R.seg(8));
  }
}

export function mast(R: Rig, h = 12) {
  R.box(R.lv ? R.mid(C.dark) : R.big(C.dark), 0, h, 0, 1.6, 0.1, 0.1, true);
  const k = R.lv ? R.mid(C.frame)! : R.big(C.frame);
  if (R.lv) R.cyl(R.mid(C.concrete), 0, -0.5, 0, 0.35, 1.3, 12);
  k.cyl(0, 0, 0, 0.15, 0.08, h, R.seg(10));
  if (R.lv) for (const x of [-0.5, 0.5]) R.lamp(x, h - 0.45, 0.15);
}

export function guard(R: Rig, L: number) {
  const k = R.mid(C.yellow);
  if (!k) return;
  const n = Math.max(1, Math.round(L / 2));
  for (let i = 0; i <= n; i++) R.bollard(-L / 2 + (L * i) / n, 0, 0.8);
  for (const y of [0.4, 0.75]) R.rod(R.mid(C.yellow), -L / 2, y, 0, L / 2, y, 0, 0.05, 8);
}

export function loadRack(R: Rig) {
  const L = 8, W = 7, H = 5.6;
  for (const a of [-1, 1]) for (const b of [-1, 1]) R.column(a * (L / 2 - 0.5), b * (W / 2 - 0.5), H, 0.3, C.frame, 0.3);
  R.slab(R.big(C.white), 0, H, 0, L + 1, 0.6, W + 1);
  R.box(R.big(C.red), 0, H + 0.15, 0, L + 1.04, 0.25, W + 1.04);
  if (!R.lv) return;
  R.slab(R.mid(C.concrete), 0, -0.4, 0, L, 0.65, 1.4);
  R.pipe(R.mid(C.grey), [[-L / 2 + 0.5, 0, 0], [-L / 2 + 0.5, 0.7, 0], [L / 2 - 0.5, 0.7, 0], [L / 2 - 0.5, 0, 0]], 0.12, 10);
  for (let i = -1; i <= 1; i++) { const x = i * 2.2; R.pipe(R.mid(C.stainless), [[x, 0.3, 0], [x, 3.6, 0], [x + 0.4, 3.8, i ? 1.4 : -1.4], [x + 0.6, 2.2, i ? 2.2 : -2.2]], 0.06, 8); R.box(R.mid(C.blue), x, 1.2, 0.2, 0.4, 0.5, 0.4, true); R.valve([x, 1.0, 0], [0, 1, 0], 0.08, [0, 0, 1]); }
  for (const s of [-1, 1]) { R.bollard(s * (L / 2 + 0.5), 0); R.box(R.mid(fin('lamp', 0xffe8c8, 0)), s * 2, H - 0.06, 1.8, 1, 0.06, 0.4, true); R.box(R.mid(fin('lamp', 0xffe8c8, 0)), s * 2, H - 0.06, -1.8, 1, 0.06, 0.4, true); }
}

export function shelter(R: Rig, L: number, D: number, rnd: () => number, c = 0x8c9599) {
  const H = 4.5, n = Math.max(2, Math.round(L / 5));
  for (let i = 0; i <= n; i++) { const x = -L / 2 + (L * i) / n; R.column(x, -D / 2, H + 0.8, 0.22, C.frame, 0.2); R.column(x, D / 2, H, 0.22, C.frame, 0.2); R.beam(R.mid(C.frame), [x, H + 0.8, -D / 2 - 0.3], [x, H, D / 2 + 0.3], 0.14, 0.3); }
  const k = R.big(panel(c)), q: V[] = [[-L / 2 - 0.4, H + 0.95, -D / 2 - 0.4], [L / 2 + 0.4, H + 0.95, -D / 2 - 0.4], [L / 2 + 0.4, H + 0.12, D / 2 + 0.4], [-L / 2 - 0.4, H + 0.12, D / 2 + 0.4]];
  R.quad(k, q[0], q[1], q[2], q[3], [0, 1, 0]);
  R.quad(R.big(panel(c), 0.8), q[0], q[1], q[2], q[3], [0, -1, 0]);
  R.box(R.big(panel(c, 0.3)), 0, 0.3, -D / 2 - 0.15, L, H + 0.5, 0.06, true);
  if (!R.lv) return;
  lumberRack(R.at(0, 0, -D / 2 + 1.5), L - 3, rnd);
  pallets(R.at(-L / 4, 0, D / 4), Math.max(1, Math.floor(L / 4)), rnd);
}
