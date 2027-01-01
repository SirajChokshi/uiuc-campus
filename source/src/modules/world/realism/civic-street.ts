import { F, Kit, TAU, bend, bez, ngon, rect, round, type Fin, type P2, type V3 } from './civic-kit.ts';
import { ALU, GALV, YELLOW, isBare } from './civic-traffic.ts';

const IRON = 0x26282a, CONC = 0xb3ada2;
export type Stuff = { fin: Fin; hex: number };
const use = (k: Kit, s: Stuff) => k.use(s.fin, s.hex);
const FRONT: V3 = [0, 0, -1];


export function bench(k: Kit, s: Stuff, backless: boolean) {
  if (s.fin === F.concrete) {
    use(k, s);
    k.plan(round(rect(1.85, 0.56), 0.04, 2), 0.32, 0.46, 0.025);
    for (const x of [-0.6, 0.6]) k.slab(x, -0.1, 0, 0.24, 0.43, 0.44, 0.02);
    if (!backless) k.prism(round([[-0.85, 0.45], [0.85, 0.45], [0.82, 0.86], [-0.82, 0.86]], 0.05, 2), 0.17, 0.28, 0.025);
    return;
  }
  const wood = s.fin === F.wood;
  const prof: V3[] = bend([[0, 0.42, -0.27], [0, 0.475, -0.2], [0, 0.45, 0.12], [0, 0.5, 0.2], [0, 0.86, 0.29]], 0.1, 4);
  const seat = prof.filter((p) => !backless || p[1] < 0.47);
  const along = (pts: V3[], n: number) => {
    const L = [0]; for (let i = 1; i < pts.length; i++) L.push(L[i - 1] + Math.hypot(pts[i][1] - pts[i - 1][1], pts[i][2] - pts[i - 1][2]));
    return Array.from({ length: n }, (_, q) => {
      const d = ((q + 0.5) / n) * L[L.length - 1]; let i = 1; while (i < L.length - 1 && L[i] < d) i++;
      const t = (d - L[i - 1]) / (L[i] - L[i - 1]), a = pts[i - 1], b = pts[i];
      return { y: a[1] + (b[1] - a[1]) * t, z: a[2] + (b[2] - a[2]) * t, ang: Math.atan2(b[1] - a[1], b[2] - a[2]), w: L[L.length - 1] / n };
    });
  };
  const frames = [-0.72, 0, 0.72];
  k.use(F.iron, IRON);
  for (const x of k.mid ? frames : [-0.72, 0.72]) {
    const under = seat.map(([, y, z]) => [x, y - 0.035, z + (y > 0.5 ? 0.03 : 0)] as V3);
    if (!k.mid) { k.box(x, 0.2, 0, 0.05, 0.5, 0.4, 0, 'bt'); continue; }
    k.strap(under, 0.05, 0.014);
    k.strap(bend([[x, 0.0, -0.24], [x, 0.43, -0.17]], 0.1), 0.05, 0.016);
    k.strap(bend([[x, 0.0, 0.26], [x, 0.42, 0.14]], 0.1), 0.05, 0.016);
    if (k.hi) for (const z of [-0.24, 0.26]) k.slab(x, -0.03, z, 0.09, 0.045, 0.12, 0.004);
    if (!backless) k.strap(bend([[x, 0.42, -0.21], [x, 0.6, -0.25], [x, 0.66, -0.16], [x, 0.65, 0.25]], 0.08, 4), 0.05, 0.016);
  }
  if (k.mid) k.rod([-0.72, 0.2, -0.2], [0.72, 0.2, -0.2], 0.015);
  use(k, s);
  if (!k.hi) { const g = along(seat, backless ? 1 : k.mid ? 3 : 2); for (const q of g) k.at(0, q.y, q.z, () => k.box(0, 0, 0, 1.8, 0.035, q.w + 0.01), 0, -q.ang); return; }
  const slats = along(seat, backless ? (wood ? 5 : 8) : wood ? 10 : 17);
  for (const q of slats) k.at(0, q.y, q.z, () => {
    use(k, s).box(0, -0.012, 0, 1.8, wood ? 0.034 : 0.014, q.w * (wood ? 0.88 : 0.78), wood ? 0.007 : 0.004);
    if (wood) for (const x of frames) k.use(F.iron, 0x3a3a3a).stud([x, 0.005, 0], [0, 1, 0], 0.009);
  }, 0, -q.ang);
}

export function picnic(k: Kit, s: Stuff) {
  const wood = s.fin === F.wood, stone = s.fin === F.concrete;
  const y = 0.75, sy = 0.455;
  if (stone) {
    use(k, s).plan(round(rect(1.8, 0.8), 0.05, 2), y - 0.08, y + 0.02, 0.02);
    for (const z of [-0.62, 0.62]) k.plan(round(rect(1.8, 0.3, 0, z), 0.04, 2), sy - 0.08, sy + 0.02, 0.02);
    for (const x of [-0.6, 0.6]) { k.slab(x, -0.1, 0, 0.16, y + 0.03, 0.5, 0.015); k.side([[-0.7, sy - 0.07], [0.7, sy - 0.07], [0.6, sy - 0.2], [-0.6, sy - 0.2]], x - 0.08, x + 0.08, 0.015); }
    return;
  }
  if (wood) {
    for (let i = 0; i < 5; i++) { if (!k.mid && i) break; use(k, s).box(0, y, k.mid ? (i - 2) * 0.148 : 0, 1.83, 0.04, k.mid ? 0.14 : 0.74, 0.007); }
    for (const z of [-0.62, 0.62]) for (const o of k.mid ? [-0.073, 0.073] : [0]) use(k, s).box(0, sy, z + o, 1.83, 0.04, k.mid ? 0.14 : 0.28, 0.007);
    for (const x of [-0.62, 0.62]) {
      use(k, s);
      for (const q of [-1, 1]) { k.side([[q * 0.68, -0.04], [q * 0.52, -0.04], [q * 0.07, y - 0.02], [q * 0.23, y - 0.02]], x - 0.02, x + 0.02, 0.006); k.use(F.galv, GALV).stud([x + Math.sign(x) * 0.06, sy - 0.09, q * 0.39], [Math.sign(x), 0, 0], 0.012); use(k, s); }
      k.box(x + Math.sign(x) * 0.04, sy - 0.09, 0, 0.04, 0.14, 1.52, 0.007);
      k.box(x + Math.sign(x) * 0.04, y - 0.065, 0, 0.04, 0.09, 0.7, 0.007);
      if (k.mid) k.beam([x * 0.98, sy - 0.12, 0], [x * 0.12, y - 0.03, 0], 0.04, 0.09, 0.006);
    }
    if (k.mid) k.box(0, y - 0.065, 0, 0.04, 0.09, 0.7, 0.007);
    if (k.hi) { k.use(F.galv, GALV); for (const x of [-0.58, 0.58]) { for (let i = 0; i < 5; i++) k.stud([x, y + 0.02, (i - 2) * 0.148], [0, 1, 0]); for (const z of [-0.69, -0.55, 0.55, 0.69]) k.stud([x, sy + 0.02, z], [0, 1, 0]); } }
    return;
  }
  const fin: Fin = k.hi ? F.mesh : F.coat;
  const deck = (w: number, d: number, cy: number, z: number) => {
    use(k, s); k.plan(round(rect(w, d, 0, z), 0.05, 2), cy - 0.035, cy, 0.012);
    if (k.hi) k.use(fin, s.hex).poly([[-w / 2 + 0.03, cy + 0.002, z - d / 2 + 0.03], [w / 2 - 0.03, cy + 0.002, z - d / 2 + 0.03], [w / 2 - 0.03, cy + 0.002, z + d / 2 - 0.03], [-w / 2 + 0.03, cy + 0.002, z + d / 2 - 0.03]], [0, 1, 0]);
  };
  deck(1.83, 0.76, y + 0.02, 0);
  for (const z of [-0.66, 0.66]) deck(1.83, 0.28, sy + 0.02, z);
  k.use(F.coat, IRON);
  for (const x of [-0.6, 0.6]) {
    k.pipe(bend([[x, 0.0, -0.5], [x, y - 0.04, -0.22], [x, y - 0.04, 0.22], [x, 0.0, 0.5]], 0.12, 5), 0.03);
    k.rod([x, sy - 0.04, -0.78], [x, sy - 0.04, 0.78], 0.026, 0.026, 2);
  }
  if (k.mid) k.rod([-0.6, 0.3, 0], [0.6, 0.3, 0], 0.025);
  if (k.mid) for (const x of [-0.6, 0.6]) k.rod([x, 0.3, -0.39], [x, 0.3, 0.39], 0.022);
}


export function bin(k: Kit, s: Stuff, recycle: boolean) {
  if (s.fin === F.concrete) {
    k.use(F.concrete, 0x9a948a).lathe([[0.29, -0.05], [0.3, 0.0], [0.3, 0.12], [0.3, 0.4], [0.3, 0.76]]);
    k.use(F.stone, 0xa8a296).lathe([[0.305, 0.14], [0.308, 0.15], [0.308, 0.68], [0.3, 0.69]], 0, 0, 0, { seg: 32 });
    k.use(F.coat, IRON).lathe([[0.3, 0.76], [0.31, 0.77], [0.31, 0.8], [0.28, 0.83], [0.14, 0.83], [0.13, 0.82]]);
    k.use(F.rubber, 0x080808).dim(0.3).lathe([[0.13, 0.82], [0.13, 0.77], [0, 0.77]]);
    return;
  }
  const r = 0.3, top = 0.78;
  k.use(F.rubber, 0x141414).dim(0.45).lathe([[r - 0.04, 0], [r - 0.03, top]]);
  use(k, s);
  k.lathe([[r - 0.05, -0.05], [r - 0.02, 0.0], [r - 0.02, 0.05], [r - 0.05, 0.05]]);
  if (k.mid) {
    const n = k.hi ? 20 : 10;
    for (let i = 0; i < n; i++) k.at(0, 0, 0, () => k.box(0, 0.4, -r, k.hi ? 0.065 : 0.14, 0.76, 0.014, 0.005, k.hi ? '' : 'btk'), (i / n) * TAU);
  } else k.lathe([[r, 0], [r, top]]);
  for (const y of [0.1, 0.66]) if (k.mid) k.lathe([[r - 0.02, y - 0.012], [r - 0.005, y], [r - 0.005, y + 0.06], [r - 0.02, y + 0.06]]);
  k.lathe([[r - 0.02, top - 0.02], [r + 0.02, top - 0.02], [r + 0.025, top + 0.14], [r + 0.035, top + 0.15], [r + 0.035, top + 0.18], [r + 0.01, top + 0.195], [0.14, top + 0.195], [0.13, top + 0.185]]);
  k.use(F.rubber, 0x080808).dim(0.3).lathe([[0.13, top + 0.185], [0.13, top + 0.05], [0, top + 0.05]]);
  if (k.hi) {
    k.use(F.vinyl, 0xd8d8d2).lathe([[r + 0.027, top + 0.035], [r + 0.0275, top + 0.1]], 0, 0, 0, { a0: -Math.PI / 2 - 0.4, a1: -Math.PI / 2 + 0.4, seg: 12 });
    use(k, s).lathe([[r + 0.029, top + 0.06], [r + 0.029, top + 0.075]], 0, 0, 0, { a0: -Math.PI / 2 - 0.28, a1: -Math.PI / 2 + 0.28, seg: 10 });
  }
  if (recycle && k.mid) use(k, s).box(0, top + 0.2, 0, 0.3, 0.012, 0.06, 0.003);
}

export function dumpster(k: Kit, hex: number) {
  const W = 0.92, paint = () => k.use(F.coat, hex);
  const prof: P2[] = [[0.6, 0.08], [0.6, 1.32], [-0.6, 1.1], [-0.6, 0.45], [-0.4, 0.08]];
  paint().side(round(prof, 0.03, 2), -W, W, 0.015);
  if (!k.mid) { k.use(F.plastic, 0x1e1e1e).at(0, 1.23, 0, () => k.box(0, 0, 0, 1.86, 0.05, 1.24), -0.18); return; }
  for (const s of [-1, 1]) {
    paint();
    k.box(s * (W + 0.065), 0.78, 0, 0.13, 0.2, 1.0, 0.01);
    k.use(F.rubber, 0x0a0a0a).dim(0.3);
    for (const z of [-0.502, 0.502]) k.box(s * (W + 0.065), 0.78, z, 0.1, 0.16, 0.004, 0);
    paint().box(s * (W - 0.2), 0.03, 0, 0.12, 0.1, 0.95, 0.01);
    
    k.at(s * 0.465, 1.225, 0, () => {
      k.use(F.plastic, 0x222222).box(0, 0, 0, 0.9, 0.05, 1.27, 0.02);
      if (k.hi) { for (const x of [-0.28, 0, 0.28]) k.box(x, 0.035, -0.02, 0.16, 0.03, 1.05, 0.012); k.box(0, 0, -0.65, 0.3, 0.03, 0.06, 0.01); }
    }, 0, -0.181);
  }
  paint();
  if (k.hi) {
    for (const x of [-0.6, 0, 0.6]) k.box(x, 0.75, -0.615, 0.1, 0.6, 0.04, 0.012);
    for (const s of [-1, 1]) { k.beam([s * (W + 0.02), 0.68, -0.3], [s * (W + 0.02), 0.2, -0.3], 0.08, 0.04); k.beam([s * (W + 0.02), 0.68, 0.3], [s * (W + 0.02), 0.2, 0.3], 0.08, 0.04); }
    k.use(F.iron, 0x3a3836).rod([-W - 0.03, 1.34, 0.63], [W + 0.03, 1.34, 0.63], 0.02, 0.02, 2);
    k.use(F.vinyl, 0xdcdcd4).box(-0.3, 0.82, -0.602, 0.4, 0.26, 0.004, 0);
    k.use(F.vinyl, 0xb02a20).box(-0.3, 0.91, -0.605, 0.4, 0.07, 0.004, 0);
    k.use(F.vinyl, 0x333333); for (let i = 0; i < 4; i++) k.box(-0.3, 0.84 - i * 0.04, -0.605, 0.32 - (i % 2) * 0.1, 0.014, 0.003, 0);
    paint();
  }
  k.box(0, 1.1, -0.6, W * 2 + 0.04, 0.07, 0.08, 0.012);
  k.box(0, 1.31, 0.6, W * 2 + 0.04, 0.07, 0.08, 0.012);
}

export function mailbox(k: Kit) {
  const blue = 0x1f4382, w = 0.26, d = 0.25, y0 = 0.22, y1 = 1.03;
  const arch = (r: number, n: number): P2[] => Array.from({ length: n + 1 }, (_, i) => { const a = (i / n) * Math.PI; return [Math.cos(a) * r, y1 + Math.sin(a) * r]; });
  k.use(F.gloss, blue);
  k.side([[-d, y0], [d, y0], ...arch(d, k.hi ? 14 : 6)], -w, w, 0.012);
  for (const x of [-1, 1]) for (const z of [-1, 1]) {
    k.use(F.gloss, blue).box(x * (w - 0.03), 0.1, z * (d - 0.04), 0.05, 0.26, 0.07, 0.006, 'bt');
    if (k.hi) { k.box(x * (w - 0.03), 0.005, z * (d - 0.04), 0.08, 0.012, 0.1, 0); }
  }
  if (!k.mid) return;
  k.sign('mail', 0, 0.72, -d - 0.006, 0.4, 0.3);
  if (!k.hi) return;
  k.use(F.rubber, 0x101418);
  for (const [a, b, c, e] of [[0, 0.96, 0.46, 0.006], [0, 0.27, 0.46, 0.006], [-0.23, 0.615, 0.006, 0.69], [0.23, 0.615, 0.006, 0.69]]) k.box(a, b, -d - 0.001, c, e, 0.003, 0);
  k.use(F.gloss, blue).dim(0.95).side([[-d + 0.02, y1 + 0.0], [-d - 0.07, y1 + 0.06], [-d - 0.05, y1 + 0.17], [-0.1, y1 + 0.24], [0, y1 + 0.2], [0, y1]], -0.2, 0.2, 0.01);
  k.use(F.steel, 0xc0c0c0).pipe(bend([[-0.12, y1 + 0.13, -d - 0.05], [-0.12, y1 + 0.14, -d - 0.11], [0.12, y1 + 0.14, -d - 0.11], [0.12, y1 + 0.13, -d - 0.05]], 0.03, 3), 0.011);
  k.box(0.15, 0.33, -d - 0.006, 0.06, 0.08, 0.012, 0.003);
  for (const x of [-1, 1]) for (let i = 0; i < 6; i++) k.use(F.gloss, blue).stud([x * w, 0.3 + i * 0.14, -d + 0.03], [x, 0, 0], 0.007);
  k.use(F.steel, 0xb0b0b0).box(0, y1 - 0.03, -d - 0.005, 0.3, 0.04, 0.01, 0.003);
}


function neck(k: Kit, at: V3, dir: V3, r: number, hex: number, fin: Fin) {
  k.along(at, dir, () => {
    k.use(fin, hex).lathe([[r * 1.4, -0.03], [r * 1.35, 0.03], [r * 1.05, 0.08], [r, 0.12], [r * 1.2, 0.122], [r * 1.22, 0.13], [r * 1.22, 0.165], [r * 1.1, 0.178], [r * 0.6, 0.185], [0, 0.187]]);
    k.lathe([[r * 0.42, 0.185], [r * 0.38, 0.22], [0, 0.223]], 0, 0, 0, { seg: 6 });
    if (k.hi) for (let i = 0; i < 4; i++) k.at(0, 0, 0, () => k.box(r * 1.24, 0.147, 0, r * 0.25, 0.03, r * 0.3, 0.002), (i * Math.PI) / 2 + 0.4);
  });
}
export function hydrant(k: Kit, hex: number) {
  const fin: Fin = isBare(hex) ? F.galv : F.gloss;
  if (!k.mid) { k.use(fin, hex).lathe([[0.15, 0], [0.12, 0.1], [0.12, 0.65], [0, 0.8]]); k.box(0, 0.46, -0.03, 0.42, 0.1, 0.1); return; }
  k.use(fin, hex);
  k.lathe([[0.13, -0.1], [0.13, 0.06], [0.17, 0.07], [0.175, 0.08], [0.175, 0.125], [0.165, 0.135], [0.125, 0.15], [0.115, 0.18]], 0, 0, 0, { seg: 28 });
  k.lathe([[0.118, 0.17], [0.112, 0.35], [0.112, 0.6]], 0, 0, 0, { seg: 28, flute: [9, 0.06] });
  k.lathe([[0.11, 0.59], [0.15, 0.6], [0.155, 0.61], [0.155, 0.64], [0.135, 0.645], [0.125, 0.65], [0.122, 0.69], [0.1, 0.73], [0.06, 0.755], [0.045, 0.76], [0.045, 0.785], [0, 0.785]], 0, 0, 0, { seg: 28 });
  if (k.hi) for (let i = 0; i < 6; i++) for (const y of [0.135, 0.65]) { const a = (i / 6) * TAU + 0.3, r = y < 0.5 ? 0.15 : 0.142; k.bolt([Math.cos(a) * r, y - 0.004, Math.sin(a) * r], [0, 1, 0], 0.011); }
  neck(k, [0, 0.4, -0.05], FRONT, 0.07, hex, fin);
  for (const s of [-1, 1]) {
    neck(k, [s * 0.06, 0.47, 0], [s, 0, 0], 0.045, hex, fin);
    if (k.hi) k.use(F.iron, 0x4a4440).pipe(bez([s * 0.235, 0.43, 0], [s * 0.24, 0.22, 0.06], [s * 0.12, 0.25, 0.08], [s * 0.1, 0.38, 0.05], 12), 0.005, { seg: 10 });
  }
  k.use(F.iron, 0x55504a).lathe([[0.032, 0.78], [0.026, 0.83], [0, 0.835]], 0, 0, 0, { seg: 6 });
}

export function bollard(k: Kit, hex: number | undefined) {
  const r = hex === undefined ? 0.085 : 0.1;
  k.use(hex === undefined ? F.iron : F.gloss, hex ?? IRON);
  k.lathe([[r, -0.1], [r, 0.1], [r, 0.3], [r, 0.95], [r * 0.95, 0.975], [r * 0.75, 1.0], [r * 0.4, 1.015], [0, 1.02]]);
  k.use(F.vinyl, 0xd8d8d0).lathe([[r + 0.002, 0.8], [r + 0.002, 0.86]]);
  if (k.hi && hex !== undefined) k.use(F.rubber, 0x222222).lathe([[r + 0.002, 0.72], [r + 0.002, 0.75]]);
}

export function meter(k: Kit) {
  k.use(F.galv, 0x8a8e90);
  if (k.mid) k.lathe([[0.07, -0.05], [0.065, 0.02], [0.035, 0.05]]);
  k.lathe([[0.03, 0], [0.03, 0.2], [0.03, 0.5], [0.03, 1.02]]);
  if (!k.mid) { k.use(F.coat, IRON).box(0, 1.2, 0, 0.18, 0.32, 0.14); return; }
  k.use(F.coat, IRON);
  k.lathe([[0.035, 1.0], [0.05, 1.02], [0.075, 1.08], [0.085, 1.14], [0.09, 1.17], [0.07, 1.19]], 0, 0, 0, { sz: 0.85, seg: 20 });
  const rim = (w: number, h: number, z: number): V3[] => (k.hi ? ngon(20, 1) : ngon(8, 1)).map(([a, b]) => [a * w * (0.8 + 0.2 * b), 1.28 + b * h, z]);
  k.loft([rim(0.1, 0.125, -0.07), rim(0.112, 0.14, -0.055), rim(0.112, 0.14, 0.055), rim(0.1, 0.125, 0.07)], {});
  for (const t of [0, Math.PI]) k.at(0, 0, 0, () => {
    k.use(F.plastic, 0x55595c).prism([[-0.06, 1.26], [0.06, 1.26], [0.07, 1.36], [0, 1.395], [-0.07, 1.36]], -0.076, -0.06, 0.003, { back: false });
    k.use(F.glass, 0x1a2224);
    k.poly([[-0.045, 1.3, -0.078], [0.045, 1.3, -0.078], [0.045, 1.345, -0.078], [-0.045, 1.345, -0.078]], FRONT);
    if (k.hi) {
      k.use(F.vinyl, 0x6f8a70).poly([[-0.03, 1.315, -0.0795], [0.03, 1.315, -0.0795], [0.03, 1.33, -0.0795], [-0.03, 1.33, -0.0795]], FRONT);
      k.use(F.vinyl, 0xc89a20).box(0, 1.275, -0.077, 0.05, 0.012, 0.002, 0);
    }
  }, t);
  if (k.hi) {
    k.use(F.steel, 0xb8b8b8).box(0, 1.215, -0.072, 0.03, 0.06, 0.01, 0.003);
    k.use(F.rubber, 0x050505).box(0, 1.215, -0.078, 0.004, 0.03, 0.002, 0);
    k.use(F.steel, 0x9a9a9a).along([0, 1.11, -0.066], FRONT, () => k.cyl(0, 0, 0, 0.015, 0.012));
  }
}

export function emergencyPhone(k: Kit) {
  const blue = 0x1c3c86;
  k.use(F.concrete, CONC).lathe([[0.3, -0.2], [0.3, 0.06], [0.28, 0.08], [0, 0.08]]);
  k.use(F.gloss, blue);
  if (k.mid) k.lathe([[0.21, 0.08], [0.21, 0.12], [0.12, 0.2], [0.09, 0.3], [0.09, 1.0]], 0, 0, 0, { seg: 24 });
  k.plan(round(rect(0.3, 0.24), 0.03, 2), k.mid ? 0.92 : 0, 2.72, 0.01);
  for (const t of [0, Math.PI]) {
    k.at(0, 2.15, 0, () => k.sign('emergency', 0, 0, -0.124, 0.26, 1.0), t);
    k.at(0, 0, 0, () => {
      k.use(F.steel, 0xb4b6b8).box(0, 1.3, -0.123, 0.22, 0.42, 0.012, 0.004);
      k.use(F.gloss, 0xc01e18).along([0, 1.27, -0.13], FRONT, () => k.lathe([[0.04, 0], [0.04, 0.012], [0.03, 0.02], [0, 0.022]], 0, 0, 0, { seg: 20 }));
      if (k.hi) { k.use(F.rubber, 0x0c0c0c); for (let i = 0; i < 6; i++) k.box(0, 1.37 + i * 0.018, -0.13, 0.12, 0.007, 0.003, 0); k.use(F.vinyl, 0x111111).box(0, 1.2, -0.13, 0.1, 0.02, 0.002, 0); }
    }, t);
    if (!k.mid) break;
  }
  k.use(F.gloss, blue).lathe([[0.12, 2.7], [0.17, 2.73], [0.17, 2.78], [0, 2.78]]);
  k.use(F.beacon, 0x2a5cff).lathe([[0.15, 2.78], [0.155, 2.82], [0.15, 2.84], [0.152, 2.9], [0.147, 2.92], [0.148, 2.98], [0.142, 3.0], [0.14, 3.06], [0.11, 3.1], [0, 3.12]], 0, 0, 0, { seg: 24 });
}

export function drinking(k: Kit) {
  const g = 0x3f604e;
  k.use(F.coat, g).lathe([[0.17, -0.05], [0.165, 0.04], [0.13, 0.08], [0.12, 0.3], [0.12, 0.8], [0.13, 0.84], [0.12, 0.86], [0, 0.86]]);
  k.lathe([[0.12, 0.86], [0.12, 1.44], [0.15, 1.45]]);
  k.at(0, 0.86, -0.2, () => {
    k.use(F.coat, g).lathe([[0, -0.16], [0.08, -0.15], [0.2, -0.08], [0.24, -0.02], [0.24, 0.03]]);
    k.use(F.steel, 0xc4c6c8).lathe([[0.24, 0.03], [0.235, 0.04], [0.21, 0.04], [0.17, -0.01], [0.06, -0.06], [0, -0.065]]);
    if (k.hi) { k.ball(0.1, -0.01, 0.08, 0.03); k.use(F.coat, g).rod([0, -0.3, 0.12], [0, -0.1, 0.05], 0.06); }
    else if (k.mid) k.use(F.coat, g).rod([0, -0.3, 0.15], [0, -0.1, 0.05], 0.05);
    k.use(F.steel, 0xc4c6c8).box(0, -0.03, -0.245, 0.12, 0.03, 0.03, 0.008);
  });
  k.use(F.coat, g).lathe([[0.15, 1.45], [0.15, 1.47], [0.1, 1.51], [0, 1.52]]);
  if (k.hi) { k.use(F.rubber, 0x141618).dim(0.6).lathe([[0.122, 1.08], [0.122, 1.38]], 0, 0, 0, { a0: -Math.PI / 2 - 0.6, a1: -Math.PI / 2 + 0.6, seg: 12 }); k.use(F.steel, 0xc4c6c8).rod([0, 1.38, -0.12], [0, 1.34, -0.13], 0.012, 0.012, 1); }
}

export function cabinet(k: Kit, signal: boolean) {
  k.use(F.concrete, CONC).slab(0, -0.2, 0, 1.5, 0.32, 0.9, 0.025);
  if (signal) {
    const a = () => k.use(F.galv, 0xa4a8aa);
    a().slab(0, 0.12, 0, 1.0, 1.3, 0.56, 0.012);
    k.box(0, 1.44, 0, 1.08, 0.05, 0.64, 0.012);
    if (!k.mid) return;
    k.box(0, 0.77, -0.288, 0.86, 1.14, 0.02, 0.006);
    if (!k.hi) return;
    for (const y of [0.3, 0.33, 0.36, 0.39, 0.42]) { k.use(F.rubber, 0x151515).box(0, y, -0.299, 0.4, 0.012, 0.003, 0); a().box(0, y + 0.012, -0.305, 0.42, 0.01, 0.014, 0); }
    k.use(F.steel, 0xc0c0c0).box(-0.34, 0.85, -0.315, 0.025, 0.14, 0.03, 0.006);
    for (const y of [0.4, 1.15]) a().rod([0.44, y - 0.06, -0.29], [0.44, y + 0.06, -0.29], 0.014, 0.014, 2);
    k.use(F.vinyl, 0xd8a818).prism([[-0.1, 1.0], [0.1, 1.0], [0.1, 1.12], [-0.1, 1.12]], -0.301, -0.298, 0, { back: false });
    k.use(F.vinyl, 0x111111).box(0, 1.1, -0.302, 0.2, 0.03, 0.002, 0).box(0, 1.05, -0.302, 0.14, 0.012, 0.002, 0);
    return;
  }
  const g = 0x4a5a48;
  k.use(F.coat, g).side(round([[-0.36, 0.12], [0.36, 0.12], [0.36, 1.15], [-0.1, 1.15], [-0.36, 0.9]], 0.03, 2), -0.62, 0.62, 0.015);
  if (!k.mid) return;
  k.box(0, 0.52, -0.37, 1.1, 0.72, 0.025, 0.008);
  if (k.hi) {
    k.use(F.galv, GALV).box(0.4, 0.6, -0.395, 0.04, 0.12, 0.03, 0.005); k.box(0.4, 0.52, -0.4, 0.05, 0.06, 0.02, 0.005);
    k.use(F.vinyl, YELLOW).box(-0.2, 0.7, -0.384, 0.26, 0.16, 0.003, 0); k.use(F.vinyl, 0x151515).box(-0.2, 0.75, -0.386, 0.26, 0.04, 0.002, 0);
    for (let i = 0; i < 3; i++) k.box(-0.2, 0.71 - i * 0.03, -0.386, 0.2, 0.012, 0.002, 0);
    for (const s of [-1, 1]) for (let i = 0; i < 6; i++) k.use(F.rubber, 0x151515).box(s * 0.621, 0.4 + i * 0.06, 0.1, 0.004, 0.02, 0.3, 0);
  }
}

export function charger(k: Kit) {
  k.use(F.concrete, CONC).slab(0, -0.2, 0.05, 0.7, 0.3, 0.6, 0.02);
  k.use(F.gloss, 0xc9cbc8).plan(round(rect(0.32, 0.22), 0.04, 2), 0.1, 1.75, 0.012);
  if (!k.mid) return;
  k.use(F.plastic, 0x25282b).box(0, 1.2, -0.11, 0.27, 0.95, 0.03, 0.012);
  k.use(F.glass, 0x1c2a36).box(0, 1.45, -0.127, 0.18, 0.14, 0.006, 0);
  k.use(F.beacon, 0x22885a).box(0, 1.3, -0.128, 0.24, 0.02, 0.006, 0);
  k.use(F.galv, ALU).box(0, 1.82, 0.05, 0.62, 0.07, 0.12, 0.02);
  for (const s of [-1, 1]) {
    k.use(F.plastic, 0x1e1e1e).at(s * 0.17, 1.0, -0.14, () => k.box(0, 0, 0, 0.06, 0.2, 0.08, 0.02), 0, 0.4);
    k.use(F.rubber, 0x161616).pipe(bez([s * 0.28, 1.8, 0.05], [s * 0.32, -0.5, 0.1], [s * 0.4, 0.0, -0.3], [s * 0.17, 0.92, -0.18], 18), 0.013, { seg: 10 });
  }
  k.use(F.gloss, YELLOW).lathe([[0.08, -0.1], [0.08, 0.3], [0.08, 1.0], [0.05, 1.04], [0, 1.05]], 0, 0, -0.55);
}


export function bikeRack(k: Kit, n: number, hex: number, kind: 'hoop' | 'wave' | 'post' | 'grid') {
  const fin: Fin = isBare(hex) || hex === 0x8e9294 ? F.galv : F.coat;
  k.use(fin, hex);
  const L = n * 0.9;
  if (kind === 'wave') {
    const pts: V3[] = [];
    const m = n * 2; for (let i = 0; i <= m; i++) { const x = -L / 2 + i * 0.45; if (!i) pts.push([x, -0.05, 0]); pts.push([x, i % 2 || i === m ? 0.8 : 0.18, 0]); if (i === m) pts.push([x, -0.05, 0]); }
    k.pipe(bend(pts, 0.2, k.hi ? 6 : k.mid ? 2 : 1), 0.024);
    if (k.mid) k.box(0, 0.0, 0, L + 0.1, 0.06, 0.08, 0.005);
    return;
  }
  if (kind === 'grid') {
    for (const z of [-0.3, 0.3]) k.rod([-L / 2, 0.08, z], [L / 2, 0.08, z], 0.02, 0.02, 1);
    k.rod([-L / 2, 0.7, 0], [L / 2, 0.7, 0], 0.025, 0.025, 2);
    for (const x of [-L / 2, L / 2]) k.pipe(bend([[x, -0.05, -0.3], [x, 0.7, 0], [x, -0.05, 0.3]], 0.1), 0.025);
    const m = k.hi ? n * 4 : k.mid ? n * 2 : n;
    for (let i = 0; i < m; i++) { const x = -L / 2 + ((i + 0.5) * L) / m; k.pipe([[x, 0.08, -0.3], [x, 0.7, 0], [x, 0.08, 0.3]], k.hi ? 0.011 : 0.02, { seg: 10 }); }
    return;
  }
  for (let i = 0; i < n; i++) {
    const x = (i - (n - 1) / 2) * 0.9;
    if (kind === 'post') {
      k.cyl(x, -0.05, 0, 0.04, 1.0);
      if (k.mid) k.along([x, 0.82, 0], [1, 0, 0], () => k.pipe(ngon(k.hi ? 20 : 10, 0.2).concat([[0.2, 0]]).map(([a, b]) => [a, 0, b] as V3), 0.016));
      continue;
    }
    const arc: V3[] = [[x, -0.05, -0.3]];
    const m = k.hi ? 12 : k.mid ? 8 : 4;
    for (let j = 0; j <= m; j++) { const a = Math.PI + (j / m) * Math.PI; arc.push([x, 0.6 - Math.sin(a) * 0.3, Math.cos(a) * 0.3]); }
    arc.push([x, -0.05, 0.3]);
    k.pipe(arc, 0.03, { seg: k.hi ? 14 : 10 });
    if (k.hi) for (const z of [-0.3, 0.3]) k.use(fin, hex).cyl(x, -0.02, z, 0.07, n > 2 ? 0.09 : 0.035, 0.065, { seg: 12 });
  }
  if (kind === 'hoop' && n > 2 && k.mid) for (const z of [-0.3, 0.3]) k.box(0, 0.02, z, L - 0.7, 0.07, 0.08, 0.006, 'b');
}

export function corral(k: Kit) {
  k.use(F.vinyl, 0xd6d6cc);
  for (const s of [-1, 1]) { k.box(0, 0.008, s, 3.4, 0.01, 0.1, 0, 'b'); k.box(s * 1.7, 0.008, 0, 0.1, 0.01, 2.1, 0, 'b'); }
  k.use(F.galv, GALV).box(1.6, 1.0, 0.9, 0.057, 2.2, 0.057, 0.004, 'b');
  k.sign('share', 1.6, 1.85, 0.864, 0.45, 0.56);
  k.use(F.galv, ALU).prism(round(rect(0.445, 0.555, 1.6, 1.85), 0.031, 2), 0.867, 0.871, 0);
}

export function repairStand(k: Kit) {
  const red = 0xb83222;
  k.use(F.coat, IRON);
  if (k.mid) k.slab(0, -0.05, 0, 0.3, 0.07, 0.26, 0.005);
  k.use(F.gloss, red).plan(round(rect(0.18, 0.12), 0.02, 2), 0, 1.32, 0.01);
  k.sign('fixit', 0, 1.2, -0.063, 0.15, 0.15);
  k.use(F.coat, IRON);
  k.rod([-0.55, 1.33, 0], [0.55, 1.33, 0], 0.025, 0.025, 2);
  for (const s of [-1, 1]) { k.use(F.coat, IRON).rod([s * 0.5, 1.33, 0], [s * 0.53, 1.4, -0.35], 0.02, 0.02, 1); k.use(F.rubber, 0x161616).rod([s * 0.52, 1.38, -0.22], [s * 0.535, 1.41, -0.4], 0.03, 0.03, 2); }
  if (k.hi) {
    k.use(F.gloss, red).box(0, 1.05, -0.07, 0.22, 0.04, 0.03, 0.005);
    for (let i = 0; i < 5; i++) {
      const x = -0.08 + i * 0.04, l = 0.3 + ((i * 7) % 3) * 0.07;
      k.use(F.steel, 0xaaaaaa).rod([x, 1.04, -0.08], [x * 0.8, 1.04 - l, -0.075], 0.003, 0.003, 0, 4);
      k.use(F.plastic, [0x202020, 0x2a5aa0, 0x202020, 0xd08a18, 0x202020][i]).rod([x * 0.8, 1.04 - l, -0.078], [x * 0.8, 0.92 - l, -0.078], 0.014, 0.012, 2, 10);
      k.use(F.steel, 0xb0b0b0).rod([x * 0.8, 0.92 - l, -0.078], [x * 0.8, 0.82 - l, -0.078], 0.005, 0.005, 1, 4);
    }
  }
  k.at(0.5, 0, 0.1, () => {
    k.use(F.coat, IRON); if (k.mid) k.cyl(0, -0.05, 0, 0.13, 0.08);
    k.use(F.gloss, YELLOW).cyl(0, 0, 0, 0.035, 0.75);
    k.use(F.steel, 0xc0c0c0).cyl(0, 0.75, 0, 0.012, 0.18);
    k.use(F.rubber, 0x181818).rod([-0.15, 0.94, 0], [0.15, 0.94, 0], 0.018, 0.018, 2);
    if (k.hi) { k.pipe(bez([0.03, 0.1, 0], [0.3, -0.1, -0.1], [0.25, 0.6, -0.2], [0.06, 0.65, -0.03], 14), 0.008, { seg: 10 }); k.use(F.vinyl, 0xdddddd).along([0, 0.62, -0.035], FRONT, () => k.cyl(0, 0, 0, 0.04, 0.03, 0.04, { bottom: true })); }
  });
}
