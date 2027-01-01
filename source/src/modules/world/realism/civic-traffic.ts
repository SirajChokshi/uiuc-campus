import { F, Kit, TAU, bend, bez, ngon, rect, rise, round, type Fin, type P2, type V3 } from './civic-kit.ts';

export const BLACK = 0x2a2b2d, GALV = 0xa9adb0, ALU = 0xb4b7b8, YELLOW = 0xd9a91c, GREEN = 0x0f5a38;

export function isBare(hex: number) {
  const c = [hex >> 16, (hex >> 8) & 255, hex & 255], hi = Math.max(...c), lo = Math.min(...c);
  return hi - lo < 18 && lo > 0x80;
}
export const body = (k: Kit, hex: number) => (isBare(hex) ? k.use(F.galv, ALU) : k.use(F.coat, hex));

export const LENS_R = 0.15, PITCH = 0.36;

export function footing(k: Kit, r: number, top: number, seg?: number) {
  k.use(F.concrete, 0xb0aba2);
  k.lathe(k.mid ? [[r, -0.4], [r, top - 0.025], [r - 0.025, top], [0, top]] : [[r, -0.4], [r, top], [0, top]], 0, 0, 0, { seg });
}
export function base(k: Kit, hex: number, r: number, y: number, cover = true) {
  if (!k.mid) return;
  body(k, hex);
  if (cover) {
    k.lathe([[r * 1.75, y], [r * 1.75, y + r * 0.5], [r * 1.25, y + r * 2.0], [r * 1.08, y + r * 2.1], [r * 1.08, y + r * 2.4], [r * 0.95, y + r * 2.45]]);
    return;
  }
  const w = r * 2.9;
  k.plan(round(rect(w, w), r * 0.5, 2), y, y + 0.035, 0.005, false);
  k.use(F.galv, GALV);
  for (const a of [-1, 1]) for (const b of [-1, 1]) if (k.hi) { k.bolt([a * r * 1.05, y + 0.035, b * r * 1.05], [0, 1, 0], 0.022); k.cyl(a * r * 1.05, y + 0.05, b * r * 1.05, 0.012, 0.03); }
}
function handhole(k: Kit, hex: number, r: number, y: number, yaw = Math.PI) {
  if (!k.hi) return;
  k.at(0, y, 0, () => {
    body(k, hex).box(0, 0, -r - 0.004, 0.11, 0.2, 0.025, 0.008);
    k.use(F.galv, GALV).stud([0, 0.06, -r - 0.016], [0, 0, -1]).stud([0, -0.06, -r - 0.016], [0, 0, -1]);
  }, yaw);
}
const cap = (k: Kit, r: number, y: number) => k.lathe([[r * 1.1, y - 0.05], [r * 1.12, y + 0.01], [r * 0.9, y + 0.05], [r * 0.4, y + 0.075], [0, y + 0.08]]);


export function luminaire(k: Kit, led: boolean, glow: number, shell = 0x8d9194) {
  k.use(F.coat, shell);
  if (led) {
    k.side(round([[0.36, 0.0], [0.36, 0.09], [-0.3, 0.075], [-0.38, 0.04], [-0.36, -0.01]], 0.03, k.hi ? 3 : 1), -0.17, 0.17, 0.015);
    if (k.hi) for (let i = -2; i <= 2; i++) k.box(i * 0.055, 0.095, -0.02, 0.012, 0.025, 0.42, 0);
    k.use(F.led, glow);
    k.poly([[-0.13, -0.014, -0.28], [0.13, -0.014, -0.28], [0.13, -0.012, 0.12], [-0.13, -0.012, 0.12]], [0, -1, 0]);
    fixLed(k, 4, 0.4, 0.26);
  } else {
    const ring = (z: number, w: number, h: number, y: number): V3[] => Array.from({ length: k.hi ? 16 : 8 }, (_, i) => {
      const a = (i / (k.hi ? 16 : 8)) * TAU, s = Math.sin(a);
      return [Math.cos(a) * w, y + (s > 0 ? s * h : s * h * 0.35), z];
    });
    k.loft([ring(0.42, 0.06, 0.06, 0.05), ring(0.3, 0.1, 0.09, 0.05), ring(0.12, 0.17, 0.11, 0.04), ring(-0.1, 0.2, 0.11, 0.035), ring(-0.28, 0.16, 0.09, 0.03), ring(-0.4, 0.07, 0.04, 0.03)]);
    k.use(F.glow, glow).lathe([[0, -0.07], [0.07, -0.062], [0.12, -0.03], [0.135, 0.01], [0.13, 0.03]], 0, 0, -0.1, { sz: 1.6 });
  }
  if (k.hi) k.use(F.plastic, 0x30343a).cyl(0, 0.09, 0.22, 0.035, 0.11, 0.032);
}
export function fixLed(k: Kit, n: number, w: number, h: number) {
  if (k.marksOnly) return;
  const o = k.uv.length - n * 2;
  [[0, 0], [w, 0], [w, h], [0, h]].forEach(([u, v], i) => { k.uv[o + i * 2] = u; k.uv[o + i * 2 + 1] = v; });
}
export function pendant(k: Kit, hex: number, glow: number) {
  k.use(F.coat, hex);
  k.lathe([[0.17, 0.02], [0.22, 0.03], [0.22, 0.06], [0.17, 0.1], [0.1, 0.22], [0.075, 0.3], [0.09, 0.31], [0.09, 0.35], [0.05, 0.4], [0.03, 0.42], [0.025, 0.56], [0, 0.57]]);
  k.use(F.glow, glow).lathe([[0, -0.26], [0.05, -0.25], [0.1, -0.19], [0.145, -0.08], [0.165, 0.03]]);
}
export function banner(k: Kit, y: number, h: number, r = 0.1) {
  const z0 = r + 0.05, w = 0.6, rows = k.hi ? 12 : k.mid ? 4 : 1, cols = k.hi ? 5 : 1;
  const swell = (u: number, v: number) => (k.hi ? 0.018 * Math.sin(u * 3.1) * Math.sin(v * Math.PI) + 0.006 * Math.sin(v * 11 + u * 4) * u : 0.0);
  const panel = (v0: number, v1: number, hex: number, n: number) => {
    k.use(F.cloth, hex);
    k.sheet(Array.from({ length: n + 1 }, (_, i) => Array.from({ length: cols + 1 }, (_, j) => { const u = j / cols, v = v0 + ((v1 - v0) * i) / n; return [swell(u, v), y + v * h, z0 + u * w] as V3; })), [1, 0, 0], true);
  };
  panel(0, 0.25, 0xd2502a, Math.max(1, rows >> 2)); panel(0.25, 0.28, 0xd8d4c8, 1); panel(0.28, 1, 0x1a2c52, rows);
  if (!k.mid) return;
  k.use(F.coat, BLACK);
  for (const yy of [y, y + h]) { k.rod([0, yy, 0], [0, yy, z0 + w + 0.03], 0.011, 0.009, 1); if (k.hi) { k.cyl(0, yy - 0.025, 0, r + 0.012, 0.05); k.ball(0, yy, z0 + w + 0.035, 0.018); } }
}


export function signalHead(k: Kit, hex: number) {
  for (let s = 0; s < 3; s++) k.lens(0, PITCH * (1 - s), -0.142, s);
  if (k.marksOnly) return;
  const H = PITCH * 3;
  const fin: Fin = hex === YELLOW ? F.gloss : F.plastic;
  if (!k.mid) { k.use(fin, hex).box(0, 0, -0.03, 0.37, H, 0.21); return; }
  for (let s = 0; s < 3; s++) {
    const y = PITCH * (1 - s);
    k.use(fin, hex);
    k.box(0, y, -0.1, 0.37, PITCH - 0.004, 0.07, 0.012);
    const sq = (w: number, z: number): V3[] => round(rect(w, w), 0.05, k.hi ? 2 : 1).map(([a, b]) => [a, y + b, z]);
    k.loft([sq(0.35, -0.07), sq(0.3, 0.03), sq(0.24, 0.08)], {});
    const a0 = -Math.PI * 0.5 - 2.25, a1 = -Math.PI * 0.5 + 2.25, n = k.hi ? 16 : 8;
    if (k.hi) {
      k.along([0, y, -0.135], [0, 0, -1], () => k.lathe([[0.178, 0], [0.176, 0.012], [0.158, 0.016], [0.152, 0.004]]));
      k.use(F.galv, GALV).box(0.19, y, -0.11, 0.012, 0.05, 0.03, 0);
      k.use(fin, hex).box(-0.19, y, -0.11, 0.02, 0.06, 0.03, 0);
    }
    const visor = Array.from({ length: 3 }, (_, i) => Array.from({ length: n + 1 }, (_, j) => {
      const t = j / n, a = a0 + (a1 - a0) * t, reach = 0.07 + 0.2 * Math.sin(t * Math.PI) ** 0.6;
      return [Math.sin(a + Math.PI / 2) * -0.168 * (1 + i * 0.012), y + Math.cos(a + Math.PI / 2) * 0.168 * (1 + i * 0.012), -0.14 - (reach * i) / 2] as V3;
    }));
    k.use(fin, hex).sheet(visor, [0, 1, 0]);
    k.use(F.rubber, 0x151515).dim(0.6).sheet(visor, [0, -1, 0]);
  }
}
function hanger(k: Kit, hex: number, x: number, y: number, z: number, across: boolean) {
  if (!k.mid) return;
  body(k, hex);
  const h = PITCH * 1.5;
  if (across) {
    k.pipe(bend([[x, y + h - 0.02, z - 0.02], [x, y + h + 0.07, z - 0.02], [x, y + h + 0.07, 0], [x, y - h - 0.07, 0], [x, y - h - 0.07, z - 0.02], [x, y - h + 0.02, z - 0.02]], 0.04, 2), 0.02);
  } else {
    k.rod([x, y + h, z], [x, y + h + 0.07, z], 0.025, 0.025, 1); k.rod([x, y - h, z], [x, y - h - 0.07, z], 0.025, 0.025, 1);
    for (const s of [-1, 1]) k.box(x, y + s * (h + 0.05), z / 2, 0.04, 0.03, -z + 0.04, 0.004);
  }
}

export interface MastSpec { arm: number; heads: number[]; paint: number; head: number; post: boolean; mount: number; lamp?: { glow: number; led: boolean; drop: boolean }; name?: string }

const ARM_Y = 6.3;
export interface Shared { head: (k: Kit, x: number, y: number, z: number) => void; }

export function mast(k: Kit, m: MastSpec, shared?: Shared) {
  const head = (x: number, y: number, z: number) => (shared ? shared.head(k, x, y, z) : k.at(x, y, z, () => signalHead(k, m.head)));
  if (m.post) {
    if (m.mount) { const z = -(m.mount + 0.3); hanger(k, BLACK, 0, 3.4, z, false); head(0, 3.4, z); return; }
    footing(k, 0.3, 0.15);
    base(k, m.paint, 0.075, 0.15);
    body(k, m.paint).lathe(rise(0.075, 0.15, 0.07, 2.82));
    if (k.mid) { k.lathe([[0.07, 2.74], [0.085, 2.75], [0.085, 2.82], [0.04, 2.84], [0.04, 2.88], [0, 2.88]]); k.box(0, 2.865, 0, 0.12, 0.03, 0.12, 0.005); }
    handhole(k, m.paint, 0.075, 0.75);
    head(0, 3.4, 0.05);
    return;
  }
  const L = m.arm, top = m.lamp ? 8.75 : ARM_Y + 0.55, r0 = 0.2, r1 = m.lamp ? 0.085 : 0.14;
  const rad = (y: number) => r0 + ((r1 - r0) * y) / top;
  footing(k, 0.42, 0.22);
  base(k, m.paint, r0, 0.22, !isBare(m.paint));
  handhole(k, m.paint, rad(1.1), 1.1, 1.6);
  body(k, m.paint).lathe(rise(r0, 0.2, r1, top));
  cap(k, r1, top);
  const ay = (d: number) => ARM_Y + (0.4 * d) / L, ar = (d: number) => 0.13 - (0.075 * d) / L;
  k.rod([0.1, ay(0.1), 0], [L, ay(L), 0], ar(0.1), ar(L), 1, 20);
  if (k.mid) {
    k.box(0.2, ARM_Y, 0, 0.1, 0.62, 0.4, 0.02);
    k.rod([0.24, ay(0.24), 0], [0.5, ay(0.5), 0], 0.16, ar(0.5) + 0.004);
    k.use(F.galv, GALV);
    for (const s of [-1, 1]) for (const t of [-1, 1]) k.bolt([0.25, ARM_Y + s * 0.24, t * 0.14], [1, 0, 0], 0.02);
  }
  if (m.lamp) {
    const { glow, led, drop } = m.lamp;
    k.at(0, 0, 0, () => {
      body(k, m.paint);
      if (drop) {
        k.pipe(bez([0, 8.3, 0], [0, 9.7, -0.1], [0, 9.75, -2.3], [0, 9.22, -2.3], 14), (t) => 0.05 - 0.018 * t);
        if (k.hi) k.pipe(bez([0, 8.1, 0], [0, 8.9, -0.2], [0, 9.35, -0.9], [0, 9.42, -1.25], 8), 0.016);
        k.at(0, 8.68, -2.3, () => pendant(k, m.paint, glow));
      } else {
        k.pipe(bez([0, 8.35, 0], [0, 8.6, -0.2], [0, 8.7, -1.0], [0, 8.74, -2.0], 8), (t) => 0.05 - 0.015 * t);
        k.at(0, 8.7, -2.3, () => luminaire(k, led, glow, isBare(m.paint) ? 0x9a9da0 : 0x2c2d2f));
      }
    }, -Math.PI / 2);
  }
  for (const d of m.heads) {
    const y = ay(d) - 0.15;
    hanger(k, m.paint, d, y, -0.3, true);
    if (k.hi) body(k, m.paint).rod([d - 0.03, ay(d), 0], [d + 0.03, ay(d), 0], ar(d) + 0.012, ar(d) + 0.012, 2, 16);
    head(d, y, -0.3);
  }
  if (m.name) {
    const free = Math.min(...m.heads) > 3.0, x = free ? 1.7 : Math.min(1.8, L / 2), h = 0.4;
    const y = free ? ay(x) : ay(x) + 0.32, z = -0.24;
    blade(k, `name:${m.name}`, x, y, z, 2.0, h);
    if (k.mid) {
      k.use(F.galv, GALV);
      for (const s of [-0.7, 0.7]) { k.box(x + s, (y + ay(x + s)) / 2, -0.215, 0.05, Math.abs(y - ay(x + s)) + 0.3, 0.03, 0); k.box(x + s, ay(x + s), -0.12, 0.05, 0.05, 0.2, 0); }
    }
  }
}

function blade(k: Kit, key: string, x: number, y: number, z: number, w: number, h: number) {
  k.sign(key, x, y, z - 0.012, w, h); k.sign(key, x, y, z + 0.012, w, h, true);
  k.use(F.coat, GREEN).prism(round(rect(w + 0.012, h + 0.012, x, y), 0.012, 1), z - 0.008, z + 0.008, 0.002);
}

export interface PedSpec { paint: number; mount: number; button: boolean; only: boolean }
function pushButton(k: Kit, y: number, z: number) {
  k.use(F.gloss, YELLOW).box(0, y, z - 0.04, 0.13, 0.2, 0.08, 0.018);
  if (!k.mid) return;
  k.sign('push', 0, y + 0.27, z - 0.02, 0.2, 0.25);
  k.use(F.galv, ALU).prism(round(rect(0.196, 0.246, 0, y + 0.27), 0.014, 2), z - 0.017, z - 0.012, 0);
  k.use(F.coat, BLACK).box(0, y + 0.27, z - 0.006, 0.04, 0.2, 0.014, 0);
  if (!k.hi) return;
  k.use(F.steel, 0xc8c8c8).along([0, y - 0.01, z - 0.08], [0, 0, -1], () => k.lathe([[0.04, 0], [0.038, 0.01], [0.028, 0.01], [0.026, 0.018], [0, 0.02]]));
  k.use(F.rubber, 0x151515).box(0, y + 0.065, z - 0.081, 0.06, 0.012, 0.004, 0);
}
export function pedPost(k: Kit, p: PedSpec) {
  const top = p.button ? 1.35 : 3.0;
  if (!p.mount) {
    if (k.mid) footing(k, 0.22, 0.08);
    if (k.mid) body(k, p.paint).lathe([[0.17, 0.08], [0.17, 0.11], [0.14, 0.2], [0.1, 0.36], [0.062, 0.42], [0.07, 0.43], [0.07, 0.47], [0.057, 0.48]]);
    body(k, p.paint).lathe(rise(0.058, 0.05, 0.058, p.only || p.button ? top : top - 0.55));
    if (p.only || p.button) cap(k, 0.058, top);
    else { k.lathe([[0.058, 2.4], [0.07, 2.41], [0.07, 2.47], [0.03, 2.49], [0.03, 2.52]]); }
    handhole(k, p.paint, 0.06, 0.7, 2.2);
    if (k.hi) for (const a of [0.8, 2.4, 3.9, 5.5]) body(k, p.paint).bolt([Math.cos(a) * 0.14, 0.2, Math.sin(a) * 0.14], [0, 1, 0], 0.013);
  }
  if (p.only) return;
  const o = p.mount ? p.mount : 0.055;
  if (p.button || !p.mount) pushButton(k, p.button && !p.mount ? 0.92 : 1.12, -o);
  if (p.button) return;
  const y = p.mount ? 2.58 : 2.72, z = p.mount ? -(p.mount + 0.16) : -0.06;
  k.lens(0, y, z - 0.118, 3);
  if (k.marksOnly) return;
  if (p.mount) { body(k, BLACK); for (const s of [-1, 1]) k.box(0, y + s * 0.14, -(p.mount + 0.03), 0.05, 0.04, 0.1, 0.004); }
  k.use(F.plastic, 0x222222);
  if (!k.mid) { k.box(0, y, z, 0.42, 0.42, 0.22); return; }
  k.box(0, y, z - 0.08, 0.43, 0.43, 0.06, 0.012);
  const sq = (w: number, dz: number): V3[] => round(rect(w, w), 0.05, 2).map(([a, b]) => [a, y + b, z + dz]);
  k.loft([sq(0.4, -0.05), sq(0.34, 0.05), sq(0.28, 0.09)], {});
  k.side([[z - 0.1, y + 0.2], [z - 0.32, y + 0.19], [z - 0.32, y + 0.2], [z - 0.1, y + 0.215]], -0.205, 0.205, 0.002);
  for (const s of [-1, 1]) k.side([[z - 0.1, y + 0.21], [z - 0.32, y + 0.2], [z - 0.2, y - 0.02], [z - 0.1, y - 0.18]], s * 0.2 - 0.007, s * 0.2 + 0.007, 0.002);
}


export type Outline = 'rect' | 'oct' | 'diamond' | 'tri';
export const CORNER: Record<Outline, number> = { rect: 0.07, oct: 0.03, diamond: 0.07, tri: 0.1 };
export function outlineOf(s: Outline, w: number, h: number, x = 0, y = 0): P2[] {
  switch (s) {
    case 'rect': return rect(w, h, x, y);
    case 'oct': return ngon(8, w / 2 / Math.cos(Math.PI / 8), Math.PI / 8, x, y);
    case 'diamond': return [[x, y - h / 2], [x + w / 2, y], [x, y + h / 2], [x - w / 2, y]];
    case 'tri': return [[x, y - h / 2], [x + w / 2, y + h / 2], [x - w / 2, y + h / 2]];
    default: { const never: never = s; return never; }
  }
}
export const cornerOf = (s: Outline, w: number, h: number) => CORNER[s] * Math.min(w, h);

function signPost(k: Kit, h: number, x = 0, z = 0.03) {
  k.use(k.hi ? F.punched : F.galv, GALV).box(x, h / 2 - 0.1, z, 0.057, h + 0.2, 0.057, 0.004, 'b');
  if (k.hi) { k.box(x, 0.05, z, 0.066, 0.4, 0.066, 0.004, 'b'); k.use(F.rubber, 0x202020).box(x, h + 0.002, z, 0.05, 0.006, 0.05, 0); }
}
function plate(k: Kit, key: string, y: number, w: number, h: number, s: Outline = 'rect', z = 0, x = 0, posts = [x]) {
  k.sign(key, x, y, z - 0.004, w, h);
  const out = outlineOf(s, w - 0.006, h - 0.006, x, y);
  k.use(F.galv, ALU).prism(k.mid ? round(out, cornerOf(s, w, h), k.hi ? 4 : 1) : out, z, z + 0.004, 0);
  if (!k.hi) return;
  const off = s === 'tri' ? [h * 0.38, -h * 0.2] : [h / 2 - (s === 'diamond' ? 0.1 : 0.05), -(h / 2 - (s === 'diamond' ? 0.1 : 0.05))];
  k.use(F.steel, 0x9c9c9c);
  for (const px of posts) for (const d of off) k.stud([px, y + d, z - 0.005], [0, 0, -1], 0.009);
}
const SIGNS: Record<string, [key: string, y: number, w: number, h: number, s: Outline]> = {
  stop_sign: ['stop', 2.5, 0.76, 0.76, 'oct'], yield_sign: ['yield', 2.5, 0.92, 0.8, 'tri'], speed_sign: ['speed', 2.45, 0.61, 0.76, 'rect'],
  oneway_sign: ['oneway', 2.6, 0.91, 0.3, 'rect'], ped_sign: ['ped', 2.6, 1.0, 1.0, 'diamond'], bike_sign: ['bike', 2.45, 0.61, 0.76, 'rect'],
  no_entry_sign: ['noentry', 2.5, 0.76, 0.76, 'rect'], no_parking_sign: ['nopark', 2.4, 0.31, 0.46, 'rect'], access_sign: ['access', 2.2, 0.31, 0.46, 'rect'],
};
export const isSign = (kind: string) => kind in SIGNS;
export function roadSign(k: Kit, kind: string, text = '25') {
  const [key, y, w, h, s] = SIGNS[kind];
  signPost(k, y + h / 2 - (s === 'tri' ? 0.06 : s === 'diamond' ? 0.08 : 0.02));
  plate(k, key === 'speed' ? `speed:${text}` : key, y, w, h, s);
  if (kind === 'ped_sign') plate(k, 'arrow', y - 0.76, 0.6, 0.3);
}
export function beacon(k: Kit) {
  footing(k, 0.26, 0.1); base(k, BLACK, 0.07, 0.1);
  k.use(F.coat, BLACK).lathe(rise(0.07, 0.1, 0.06, 3.75)); cap(k, 0.06, 3.75);
  if (k.mid) k.box(0, 3.0, -0.07, 0.12, 0.5, 0.04, 0.005);
  plate(k, 'ped', 3.0, 0.95, 0.95, 'diamond', -0.095);
  plate(k, 'arrow', 1.95, 0.6, 0.3, 'rect', -0.095);
  if (k.mid) k.use(F.coat, BLACK).box(0, 1.95, -0.07, 0.12, 0.2, 0.04, 0.005);
  k.use(F.coat, BLACK).box(0, 2.3, -0.13, 0.78, 0.17, 0.12, 0.015);
  for (const s of [0, 1]) {
    const x = s ? 0.24 : -0.24;
    k.lens(x, 2.3, -0.2, 4);
    if (k.hi) { k.use(F.coat, BLACK).box(x, 2.375, -0.22, 0.22, 0.012, 0.07, 0); for (const q of [-1, 1]) k.box(x + q * 0.108, 2.31, -0.215, 0.01, 0.13, 0.05, 0); }
  }
  pushButton(k, 1.12, -0.065);
  k.at(0, 3.95, 0, () => {
    k.use(F.galv, ALU).box(0, 0, 0, 0.7, 0.035, 0.5, 0.006);
    k.use(F.led, 0x000000).poly([[-0.33, 0.019, -0.23], [0.33, 0.019, -0.23], [0.33, 0.019, 0.23], [-0.33, 0.019, 0.23]], [0, 1, 0]); fixLed(k, 4, 0.66, 0.46);
  }, 0, 0.6);
  if (k.mid) k.use(F.coat, BLACK).rod([0, 3.7, 0], [0, 3.95, 0], 0.03);
}
export function streetSign(k: Kit, names: string[], turn: number) {
  signPost(k, 2.86, 0, 0);
  k.use(F.galv, ALU);
  if (k.mid) { k.box(0, 2.85, 0, 0.08, 0.08, 0.08, 0.006); k.box(0, 2.895, 0, 0.2, 0.03, 0.035, 0.004); }
  blade(k, `name:${names[0] ?? ''}`, 0, 3.01, 0, 1.2, 0.22);
  if (names[1] !== undefined) {
    if (k.mid) k.use(F.galv, ALU).box(0, 3.14, 0, 0.16, 0.06, 0.04, 0.005);
    k.at(0, 0, 0, () => { if (k.mid) k.use(F.galv, ALU).box(0, 3.15, 0, 0.16, 0.04, 0.04, 0.005); blade(k, `name:${names[1]}`, 0, 3.27, 0, 1.2, 0.22); }, turn);
  }
}

export const XB_ANGLE = 0.55, XB_LEN = 1.36, XB_W = 0.2;
export function crossbuck(k: Kit) {
  footing(k, 0.35, 0.2);
  base(k, ALU, 0.09, 0.2, false);
  k.use(F.galv, ALU).lathe(rise(0.07, 0.2, 0.065, 4.0));
  k.lathe([[0.1, 3.98], [0.1, 4.02], [0.07, 4.08], [0.075, 4.14], [0.04, 4.22], [0, 4.24]]);
  if (k.mid) k.box(0, 3.45, -0.08, 0.14, 0.3, 0.05, 0.006);
  k.sign('crossbuck', 0, 3.45, -0.118, 1.4, 0.95);
  for (const [i, a] of [[0, XB_ANGLE], [1, -XB_ANGLE]]) k.at(0, 3.45, -0.112 + i * 0.005, () => k.use(F.galv, ALU).box(0, 0, 0, XB_LEN - 0.01, XB_W - 0.01, 0.004, 0), 0, 0, a);
  plate(k, 'tracks', 2.82, 0.62, 0.2, 'rect', -0.07);
  k.use(F.galv, ALU).box(0, 2.45, 0, 0.2, 0.24, 0.2, 0.02);
  for (const s of [-1, 1]) {
    k.use(F.galv, ALU).rod([0, 2.45, 0], [s * 0.42, 2.45, 0], 0.035);
    k.at(s * 0.42, 2.45, -0.02, () => {
      k.use(F.plastic, 0x1c1c1c);
      k.along([0, 0, 0], [0, 0, -1], () => { k.lathe([[0, -0.08], [0.1, -0.07], [0.14, 0.02], [0.15, 0.1]]); k.lathe([[0.14, 0.08], [0.26, 0.08], [0.26, 0.095], [0.14, 0.095]], 0, 0, 0, { seg: 28 }); });
      k.use(F.glass, 0x4a0a08).along([0, 0, -0.1], [0, 0, -1], () => k.lathe([[0.11, 0], [0.08, 0.02], [0, 0.03]]));
      if (k.mid) {
        const g = [0, 1].map((i) => Array.from({ length: 13 }, (_, j) => { const a = (j / 12 - 0.5) * 3.6; return [Math.sin(a) * 0.13, Math.cos(a) * 0.13, -0.1 - i * (0.1 + 0.16 * Math.sin((j / 12) * Math.PI))] as V3; }));
        k.use(F.plastic, 0x1c1c1c).sheet(g, [0, 1, 0], true);
      }
    });
  }
  if (k.mid) { k.use(F.galv, ALU).box(0, 1.0, 0.13, 0.26, 0.34, 0.14, 0.015); }
}
