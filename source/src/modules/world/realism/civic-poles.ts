import { rng } from '../util.ts';
import { F, Kit, TAU, bez, rise, type P2, type V3 } from './civic-kit.ts';
import { ALU, GALV, banner, base, body, fixLed, footing, isBare, luminaire, pendant } from './civic-traffic.ts';

export interface LampSpec { h: number; paint: number; glow: number; led: boolean; style: 'cobra' | 'drop' | 'globe' | 'lantern' | 'cone' | 'low'; concrete: boolean; banner?: [number, number]; heads: number }

export function streetLamp(k: Kit, L: LampSpec) {
  const h = L.h, shell = L.paint;
  const pole = () => (L.concrete ? k.use(F.concrete, 0x8f8a82) : body(k, shell));
  if (L.banner) banner(k, L.banner[0], L.banner[1], 0.1);
  if (L.style === 'drop') {
    footing(k, 0.3, 0.15);
    k.use(F.coat, shell);
    k.lathe([[0.24, 0.15], [0.24, 0.22], [0.2, 0.26], [0.16, 0.5], [0.135, 0.9], [0.15, 0.92], [0.15, 0.97], [0.115, 1.0]], 0, 0, 0, { flute: [10, 0.08], seg: 20 });
    k.lathe(rise(0.115, 1.0, 0.07, h + 0.1));
    k.lathe([[0.07, h], [0.1, h + 0.02], [0.1, h + 0.08], [0.06, h + 0.12], [0.07, h + 0.22], [0.02, h + 0.32], [0, h + 0.45]]);
    k.pipe(bez([0, h - 0.5, 0], [0, h + 0.9, -0.1], [0, h + 0.95, -2.3], [0, h + 0.5, -2.3], 16), (t) => 0.045 - 0.015 * t);
    if (k.mid) { k.pipe(bez([0, h - 0.75, 0], [0, h + 0.1, -0.3], [0, h + 0.55, -0.8], [0, h + 0.63, -1.2], 10), 0.017); k.cyl(0, h - 0.8, 0, 0.095, 0.08); }
    k.at(0, h - 0.05, -2.3, () => pendant(k, shell, L.glow));
    return;
  }
  footing(k, 0.3, 0.45);
  if (!L.concrete) base(k, shell, 0.125, 0.45, !isBare(shell));
  pole().lathe(rise(L.concrete ? 0.15 : 0.125, 0.45, 0.065, h));
  k.lathe([[0.072, h - 0.03], [0.072, h + 0.01], [0, h + 0.04]]);
  if (k.hi && !L.concrete) { body(k, shell).box(0, 1.05, 0.12, 0.09, 0.16, 0.02, 0.006); }
  body(k, L.concrete ? ALU : shell);
  if (!k.mid) k.rod([0, h - 0.45, 0], [0, h - 0.05, -2.0], 0.05, 0.04);
  else {
    k.pipe(bez([0, h - 0.5, 0], [0, h - 0.2, -0.1], [0, h - 0.1, -1.0], [0, h - 0.05, -2.05], 10), (t) => 0.042 - 0.012 * t);
    if (!L.led) k.rod([0, h - 1.15, 0], [0, h - 0.16, -1.0], 0.022);
    k.cyl(0, h - 0.58, 0, 0.085, 0.16); if (!L.led) k.cyl(0, h - 1.2, 0, 0.09, 0.1);
  }
  k.at(0, h - 0.1, -2.35, () => luminaire(k, L.led, L.glow, isBare(shell) || L.concrete ? 0x95989b : 0x3a3b3d));
}

export function lotLamp(k: Kit, L: LampSpec) {
  const h = L.h;
  if (L.banner) banner(k, L.banner[0], L.banner[1], 0.09);
  footing(k, 0.32, 0.8);
  body(k, L.paint);
  if (k.mid) { k.slab(0, 0.8, 0, 0.26, 0.03, 0.26, 0.005); k.box(0, 0.87, 0, 0.2, 0.08, 0.2, 0.03); }
  const ys = k.hi ? [0.83, 1.0, 1.4, 2.1, h] : [0.83, h], r = (y: number) => 0.075 - (0.02 * (y - 0.8)) / (h - 0.8);
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2, c = Math.cos(a), s = Math.sin(a);
    const sec = k.hi ? [[1, -0.8], [1, 0.8], [0.8, 1]] : [[1, -1], [1, 1]];
    const turn = (u: number, v: number, y: number, q: number): V3 => [(u * c - v * s) * q, y, (u * s + v * c) * q];
    for (let q = 0; q < sec.length - 1; q++) {
      const [A, B] = [sec[q], sec[q + 1]];
      k.sheet(ys.map((y) => [turn(A[0], A[1], y, r(y)), turn(B[0], B[1], y, r(y))]), turn(A[0] + B[0], A[1] + B[1], 0, 1));
    }
  }
  k.box(0, h + 0.015, 0, 0.13, 0.03, 0.13, 0.005);
  if (k.hi) { k.box(0, 1.2, -0.077, 0.08, 0.14, 0.012, 0.004); k.use(F.galv, GALV); for (const a of [-1, 1]) for (const b of [-1, 1]) k.bolt([a * 0.105, 0.83, b * 0.105], [0, 1, 0], 0.014); }
  const n = L.heads;
  for (let i = 0; i < n; i++) k.at(0, 0, 0, () => {
    body(k, L.paint).box(0, h - 0.15, -0.14, 0.06, 0.06, 0.18, 0.006);
    k.at(0, h - 0.22, -0.58, () => luminaire(k, true, L.glow, 0x3d3834));
  }, (i / n) * TAU);
}

export function pathLamp(k: Kit, L: LampSpec) {
  const h = L.h, y = h - 0.75, c = L.paint;
  if (L.style === 'low') {
    if (!k.mid) return;
    k.use(F.coat, c).lathe([[0.11, -0.1], [0.11, 0.04], [0.1, 0.05], [0.1, 0.82]]);
    k.lathe([[0.1, 1.0], [0.115, 1.0], [0.115, 1.03], [0.1, 1.06], [0, 1.075]]);
    k.use(F.glow, L.glow).cyl(0, 0.82, 0, 0.085, 0.18, 0.085, { cap: false });
    if (k.hi) { k.use(F.coat, c).dim(0.8); for (const v of [0.86, 0.91, 0.96]) k.lathe([[0.085, v + 0.02], [0.105, v], [0.105, v + 0.008], [0.085, v + 0.03]]); }
    return;
  }
  if (L.banner) banner(k, L.banner[0], L.banner[1], 0.06);
  if (L.style === 'cone') {
    if (k.mid) footing(k, 0.22, 0.08);
    base(k, c, 0.075, 0.08);
    k.use(F.coat, c).lathe(rise(0.075, 0.08, 0.055, h - 0.55));
    k.lathe([[0.055, h - 0.56], [0.07, h - 0.55], [0.07, h - 0.47], [0.05, h - 0.45], [0, h - 0.45]]);
    k.lathe([[0, h - 0.2], [0.3, h - 0.14], [0.31, h - 0.12], [0.3, h - 0.1], [0.12, h - 0.05], [0, h - 0.04]], 0, 0, 0, { seg: 28 });
    if (k.mid) for (let i = 0; i < 3; i++) { const a = (i / 3) * TAU; k.rod([Math.cos(a) * 0.05, h - 0.48, Math.sin(a) * 0.05], [Math.cos(a) * 0.24, h - 0.15, Math.sin(a) * 0.24], 0.012); }
    k.use(F.glow, L.glow).lathe([[0, h - 0.36], [0.04, h - 0.35], [0.16, h - 0.165]]);
    return;
  }
  const fin = L.concrete ? F.concrete : F.coat, tone = L.concrete ? 0x9a958c : c;
  if (k.mid) footing(k, 0.22, 0.06);
  k.use(fin, tone);
  const seg = L.concrete ? { seg: 8 } : { seg: 20 };
  k.lathe([[0.18, 0], [0.18, 0.12], [0.155, 0.14], [0.15, 0.2], [0.12, 0.26], [0.1, 0.62], [0.115, 0.64], [0.115, 0.68], [0.085, 0.72], [0.08, 0.78]], 0, 0, 0, seg);
  k.lathe(rise(0.078, 0.78, 0.052, y - 0.15), 0, 0, 0, L.concrete ? seg : { flute: [10, 0.1] });
  k.use(F.coat, L.concrete ? 0x6b5a48 : c);
  k.lathe([[0.052, y - 0.16], [0.075, y - 0.14], [0.07, y - 0.08], [0.06, y - 0.05], [0.12, y + 0.04], [0.13, y + 0.07], [0, y + 0.07]]);
  if (L.style === 'globe') { k.use(F.glow, L.glow).ball(0, y + 0.27, 0, 0.23, 1.05, { seg: 28 }); return; }
  if (L.style === 'drop') {
    k.use(F.glow, L.glow).lathe([[0.12, y + 0.06], [0.18, y + 0.18], [0.19, y + 0.32], [0.16, y + 0.46], [0.1, y + 0.58], [0.05, y + 0.64]]);
    k.use(F.coat, c).lathe([[0.1, y + 0.57], [0.12, y + 0.58], [0.11, y + 0.61], [0.05, y + 0.67], [0.03, y + 0.7], [0.035, y + 0.74], [0, y + 0.8]]);
    return;
  }
  const six = { seg: 6 };
  k.lathe([[0.12, y + 0.06], [0.15, y + 0.1], [0, y + 0.1]], 0, 0, 0, six);
  k.use(F.glow, L.glow).lathe([[0.14, y + 0.1], [0.22, y + 0.52]], 0, 0, 0, six);
  k.use(F.coat, c);
  if (k.mid) for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU; k.rod([Math.cos(a) * 0.14, y + 0.09, Math.sin(a) * 0.14], [Math.cos(a) * 0.222, y + 0.53, Math.sin(a) * 0.222], 0.012, 0.012, 0, 4); }
  k.lathe([[0.22, y + 0.52], [0.27, y + 0.525], [0.27, y + 0.55], [0.14, y + 0.64], [0.08, y + 0.67], [0.08, y + 0.72], [0.1, y + 0.72], [0.03, y + 0.78], [0.035, y + 0.81], [0, y + 0.88]], 0, 0, 0, six);
}

export function floodMast(k: Kit, h: number, count: number, glow: number) {
  const n = count || 8, rows = n > 20 ? 3 : n > 5 ? 2 : 1, per = Math.min(8, Math.ceil(n / rows)), W = Math.max(1.6, per * 0.8);
  footing(k, 0.5, 0.6); base(k, ALU, 0.28, 0.6, false);
  k.use(F.galv, GALV).lathe(rise(0.28, 0.6, 0.13, h + 0.8));
  k.cyl(0, h + 0.8, 0, 0.14, 0.04);
  if (k.mid) { k.use(F.coat, 0x8a8e90); k.box(0.38, 1.9, 0, 0.3, 0.9, 0.6, 0.02); k.use(F.galv, GALV).rod([0.3, 2.3, 0.1], [0.2, h - 2, 0.1], 0.025); }
  for (let r = 0; r < rows; r++) {
    const y = h - r * 1.15;
    k.use(F.galv, GALV).box(0, y, -0.3, W, 0.12, 0.1, 0.01);
    if (k.mid) k.box(0, y, -0.18, 0.4, 0.2, 0.16, 0.01);
    if (!k.mid) {
      k.use(F.coat, 0x55585a).box(0, y + 0.4, -0.4, W, 0.55, 0.25);
      k.use(F.glow, glow).poly([[-W / 2, y + 0.15, -0.54], [W / 2, y + 0.15, -0.54], [W / 2, y + 0.65, -0.54], [-W / 2, y + 0.65, -0.54]], [0, 0, -1]);
      continue;
    }
    const m = r === rows - 1 ? Math.max(2, Math.min(per, n - per * r)) : per;
    for (let i = 0; i < m; i++) {
      const x = (i - (m - 1) / 2) * 0.8;
      k.use(F.galv, GALV);
      if (k.hi) { for (const s of [-1, 1]) k.box(x + s * 0.36, y + 0.25, -0.4, 0.02, 0.42, 0.06, 0); k.box(x, y + 0.05, -0.4, 0.74, 0.02, 0.06, 0); }
      k.at(x, y + 0.45, -0.42, () => {
        k.use(F.coat, 0x7c8084).side([[-0.12, -0.29], [-0.12, 0.29], [0.14, 0.22], [0.2, -0.2]], -0.33, 0.33, 0.012);
        if (k.hi) for (let f = -2; f <= 2; f++) k.box(f * 0.12, 0.3, 0.02, 0.012, 0.06, 0.22, 0);
        k.use(F.led, glow).poly([[-0.3, -0.26, -0.125], [0.3, -0.26, -0.125], [0.3, 0.26, -0.125], [-0.3, 0.26, -0.125]], [0, 0, -1]);
        fixLed(k, 4, 1.0, 0.9);
      }, (i - (m - 1) / 2) * -0.06, -0.35);
    }
  }
}

export const ARM_Z = 0.16;
export function woodPole(k: Kit, transformer: boolean, variant: number) {
  const R = rng(variant * 977 + 13), tone = [0x6e5a48, 0x63574c, 0x756352][variant % 3];
  const wood = (t = tone) => k.use(F.pole, t);
  wood();
  const rings: P2[] = k.hi ? [[0.17, -0.3], [0.168, 0.15], [0.165, 0.4], [0.162, 0.8], [0.158, 1.4], [0.155, 2.2], [0.14, 5], [0.125, 8], [0.115, 9.83], [0, 9.86]] : [[0.165, -0.3], [0.115, 9.83], [0, 9.86]];
  k.lathe(rings, 0, 0, 0, { seg: 18 });
  const az = ARM_Z;
  wood(0x6a5c4e).box(0, 9.78, az, 2.44, 0.11, 0.09, 0.008);
  k.use(F.galv, GALV);
  for (const x of [-1, 0, 1]) {
    if (k.hi) { k.use(F.gloss, 0x7b5a4a).lathe([[0.02, 0], [0.06, 0.02], [0.065, 0.035], [0.035, 0.07], [0.06, 0.085], [0.06, 0.1], [0.035, 0.13], [0.045, 0.15], [0.03, 0.18], [0, 0.185]], x, 9.83, az, { seg: 14 }); }
    else if (k.mid) { k.use(F.gloss, 0x7b5a4a).cyl(x, 9.84, 0, 0.06, 0.17, 0.03); k.use(F.galv, GALV); }
    k.use(F.galv, GALV);
  }
  if (!k.mid) { if (transformer) k.use(F.coat, 0x8c9296).cyl(0.45, 7.6, 0, 0.28, 0.9); return; }
  for (const s of [-1, 1]) k.beam([s * 0.1, 9.2, 0.1], [s * 0.65, 9.75, 0.1], 0.04, 0.012);
  k.box(0, 6.6, 0, 0.05, 0.05, 0.4, 0.005); k.lathe([[0.14, 6.57], [0.14, 6.63]]);
  if (k.hi) {
    k.bolt([0, 9.74, az + 0.045], [0, 0, 1], 0.02); k.bolt([0, 9.22, 0.125], [0, 0, 1], 0.018);
    for (let i = 0; i < 9; i++) { const s = i % 2 ? 1 : -1, y = 2.6 + i * 0.42; k.pipe([[s * 0.12, y, 0], [s * 0.29, y - 0.01, 0], [s * 0.31, y + 0.04, 0]], 0.009, { seg: 10 }); }
    k.use(F.plastic, 0x5e5e5a).box(0.11, 1.2, -0.115, 0.035, 2.6, 0.02, 0.004);
    k.use(F.galv, ALU).at(0, 0, 0, () => k.box(0, 1.8, -0.158, 0.06, 0.12, 0.008, 0), 1 + R() * 3);
    if (variant % 2) k.use(F.gloss, 0xc8a020).at(0, 0, 0, () => k.box(0, 1.3, -0.16, 0.08, 0.3, 0.008, 0), 0.4);
  }
  if (transformer) {
    const x = 0.46, y = 7.7;
    k.use(F.galv, GALV); for (const v of [0.15, 0.75]) k.box(0.18, y + v, 0, 0.2, 0.07, 0.14, 0.005);
    k.use(F.coat, 0x8e9498);
    k.lathe([[0, 0], [0.26, 0], [0.28, 0.03], [0.28, 0.86], [0.3, 0.88], [0.3, 0.91], [0.27, 0.94], [0.15, 0.97], [0, 0.98]], x, y, 0, { seg: 24 });
    if (k.hi) {
      k.dim(0.9); for (let i = -1; i <= 1; i++) k.at(x, y, 0, () => k.box(0, 0.42, -0.32, 0.025, 0.55, 0.12, 0.005), -Math.PI / 2 + i * 0.5);
      k.use(F.gloss, 0x8a8f94).lathe([[0.05, 0], [0.06, 0.04], [0.04, 0.06], [0.06, 0.09], [0.04, 0.11], [0.05, 0.14], [0.02, 0.18], [0, 0.2]], x, y + 0.96, 0);
      for (const s of [-1, 1]) k.along([x + 0.1, y + 0.65, s * 0.26], [0.3, 0.3, s], () => k.lathe([[0.04, 0], [0.045, 0.06], [0.025, 0.1], [0, 0.12]]));
    }
    k.use(F.galv, GALV).box(0.4, 9.0, -0.05, 0.7, 0.05, 0.06, 0);
    k.use(F.gloss, 0x8a8f94).rod([0.62, 8.8, -0.05], [0.74, 9.25, -0.05], 0.035, 0.035, 2);
    if (k.hi) {
      k.use(F.rubber, 0x1e1e1e);
      k.pipe(bez([x, y + 1.15, 0], [0.5, 8.95, 0], [0.6, 8.9, -0.05], [0.62, 8.82, -0.05], 4), 0.007, { seg: 10 }).pipe([[0.74, 9.25, -0.05], [0.9, 9.5, -0.05], [1, 9.8, -0.02], [1, 9.99, 0.12]], 0.007, { seg: 10 });
      for (const s of [-1, 1]) k.pipe(bez([x + 0.13, y + 0.68, s * 0.36], [0.5, 7.4, s * 0.4], [0.1, 6.7, s * 0.2], [0, 6.62, 0.1], 8), 0.01, { seg: 10 });
    }
  }
}

export function flagpole(k: Kit, h: number) {
  k.use(F.galv, ALU).lathe([[0.2, -0.1], [0.2, 0.04], [0.16, 0.07], [0.11, 0.2], [0.09, 0.22]]);
  k.lathe(rise(0.075 * Math.min(1.4, 0.6 + h / 25), 0.2, 0.035, h));
  k.use(F.steel, 0xc8a050).ball(0, h + 0.09, 0, 0.1);
  if (k.hi) { k.use(F.cloth, 0xd8d4c8).rod([0.1, 1.3, 0], [0.07, h, 0], 0.004, 0.004, 0, 4); k.use(F.steel, ALU).box(0.08, 1.3, 0, 0.03, 0.16, 0.03, 0.005); }
  const H = h > 12 ? 1.5 : 1.07, W = H * 1.9, top = h - 0.15, x0 = 0.09;
  const wave = (u: number, v: number): V3 => [x0 + u * W * 0.94, top - v * H - u * u * 0.12 * H + 0.02 * Math.sin(u * 7), (0.02 + 0.13 * u) * Math.sin(u * 8 + v * 1.3) + 0.03 * u * Math.sin(u * 17 - v * 3)];
  const patch = (u0: number, u1: number, v0: number, v1: number, hex: number, lift = 0) => {
    const nu = Math.max(1, Math.round((u1 - u0) * (k.hi ? 20 : k.mid ? 6 : 1))), nv = k.hi ? 2 : 1;
    const g = Array.from({ length: nv + 1 }, (_, i) => Array.from({ length: nu + 1 }, (_, j) => wave(u0 + ((u1 - u0) * j) / nu, v0 + ((v1 - v0) * i) / nv)));
    k.use(F.cloth, hex);
    for (const s of [1, -1]) k.sheet(g.map((r) => r.map((p) => [p[0], p[1], p[2] + s * lift] as V3)), [0, 0, s]);
  };
  const st = 1 / 13, cu = 0.4, red = 0xa8202c, white = 0xe4e2dc;
  if (!k.mid) { patch(0, 1, 0, 1, 0x9a5a60); patch(0, cu, 0, 7 * st, 0x28305a, 0.01); return; }
  patch(0, cu, 0, 7 * st, 0x28305a);
  for (let i = 0; i < 13; i++) patch(i < 7 ? cu : 0, 1, i * st, (i + 1) * st, i % 2 ? white : red);
  if (k.hi) for (let r = 0; r < 5; r++) for (let c = 0; c < 6; c++) { const u = 0.035 + c * 0.066, v = 0.05 + r * 0.105; for (const s of [1, -1]) { k.use(F.cloth, white); const p = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => { const q = wave(u + a * 0.008, v + b * 0.015); return [q[0], q[1], q[2] + s * 0.008] as V3; }); k.poly(p, [0, 0, s]); } }
}
