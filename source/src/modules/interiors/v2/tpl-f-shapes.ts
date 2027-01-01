
import type { Item } from '../furnish.ts';
import type { Stage } from '../looks/stage.ts';
import { Buf, rgb, shade, type Mat, type Mesher, type UV } from '../mesher.ts';
import { picture, type Picture, type Subject } from './tpl-f-art.ts';

type V = [number, number, number];

export const SHAPES = {
  timpani: [1.7, 0.95, 0.85, 1], marimba: [1.8, 0.95, 0.8, 1], bassDrum: [0.9, 1.35, 0.7, 1], chimes: [1.0, 1.9, 0.5, 1], cello: [0.55, 1.35, 0.5, 0],
  tuba: [0.6, 1.15, 0.6, 0], gong: [1.3, 1.5, 0.5, 1], cases: [0.8, 0.3, 0.4, 0],
  showcase: [1.6, 1.4, 0.85, 1], tower: [0.7, 1.65, 0.7, 1], plinth: [0.6, 1.0, 0.6, 1], deck: [2.2, 0.15, 1.6, 1], stand: [0.6, 1.15, 0.45, 0],
  divider: [2.6, 2.6, 0.16, 1], helix: [1.0, 2.3, 1.0, 1], globe: [0.6, 1.1, 0.6, 1], mobile: [2.0, 1.4, 2.0, 0],
  supplies: [1.2, 2.0, 0.42, 1], taboret: [0.55, 0.8, 0.42, 0], lean: [1.1, 1.2, 0.35, 0], dryer: [0.8, 1.5, 0.7, 1], rolls: [0.4, 1.1, 0.4, 0],
  wheel: [0.6, 0.6, 1.0, 1], kiln: [0.9, 1.1, 0.9, 1], lumber: [1.6, 1.8, 0.5, 1],
  softbox: [0.7, 2.1, 0.7, 0], setwall: [5, 3, 0.3, 1], roadcase: [1.0, 0.7, 0.6, 1], anchor: [2.6, 0.95, 0.9, 1],
  reredos: [3.6, 4, 0.25, 1], flowers: [0.5, 1.3, 0.5, 0], candles: [0.35, 1.5, 0.35, 0], votives: [0.8, 1.1, 0.45, 1], font: [0.75, 1.0, 0.75, 1],
  pulpit: [0.9, 1.2, 0.7, 1], pipes: [2.4, 3.4, 0.5, 1], kit: [1.8, 1.2, 1.4, 1], ark: [1.4, 2.5, 0.6, 1], menorah: [0.8, 1.7, 0.4, 0],
  cabinet: [1.8, 2.1, 0.5, 1], cup: [0.55, 1.75, 0.55, 1], golfBag: [0.5, 1.3, 0.5, 1], green: [2.6, 1.6, 1.1, 0], gear: [1.4, 1.0, 0.06, 0], hopper: [0.45, 0.85, 0.45, 1],
  easel: [0.8, 2.0, 0.7, 1], stack: [1.3, 1.3, 0.8, 1], plotter: [1.8, 1.15, 0.6, 1], press: [2.4, 1.4, 1.0, 1], cutter: [1.2, 1.35, 0.9, 1], reams: [1.0, 0.8, 0.8, 1],
} satisfies Record<string, [number, number, number, number]>;
export type Shape = keyof typeof SHAPES;
export type Spread = 'paint' | 'sketch' | 'clay' | 'model' | 'ink' | 'cloth' | 'papers' | 'flowers' | 'craft' | 'altar' | 'proofs';

const TAG = 'tpl-f:';
export const shapeSrc = (s: Shape) => TAG + s;
export const shapeOf = (it: Item) => (!it.model && it.src?.startsWith(TAG) ? (it.src.slice(TAG.length) as Shape) : undefined);

export interface Fill { s?: Subject; i?: number; c?: number; pics?: Picture[]; seed?: number; top?: boolean }
export const fills = new WeakMap<Item, Fill>();

const sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const plus = (a: V, b: V, k = 1): V => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const crs = (p: V, q: V): V => [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]];
const unit = (p: V): V => { const l = Math.hypot(p[0], p[1], p[2]) || 1; return [p[0] / l, p[1] / l, p[2] / l]; };

const BRASS = 0xc8a050, COPPER = 0xb06a40, STEEL = 0x9a9ea4, BLACK = 0x26272a, OAK = 0xa07a52, WALNUT = 0x5e3e2a, PAPER = 0xf0ece2, WHITE = 0xe8e6e0;
const PAINTS = [0xb83a2e, 0x2e5a9a, 0xd8a830, 0x3e7a4e, 0xe8e4dc, 0x2a2a2c, 0xc86a2a, 0x6a4a8a, 0x4a9aa8];

export class Brush {
  M: Mesher; seg: number; r: () => number; st: Stage; seed: number;
  constructor(st: Stage, seed: number) {
    this.st = st; this.M = st.M; this.seg = st.low ? 6 : 12; this.seed = seed;
    let s = (seed * 2654435761) >>> 0 || 7;
    this.r = () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
  }
  n(a: number, b: number) { return a + (b - a) * this.r(); }
  of<T>(l: T[]) { return l[Math.floor(this.r() * l.length) % l.length]; }
  box(m: Mat, c: number, x: number, y: number, z: number, w: number, h: number, d: number) { this.M.box(m, c, x, y, z, w, h, d, 'b'); }
  cyl(m: Mat, c: number, x: number, y: number, z: number, r: number, h: number, r1 = r) { this.M.cyl(m, c, x, y, z, r, h, r1, r < 0.06 ? 6 : this.seg); }
  ball(m: Mat, c: number, x: number, y: number, z: number, a: number, b = a, d = a) { this.M.ball(m, c, x, y, z, a, b, d, a < 0.05 ? 6 : this.seg); }
  rod(m: Mat, c: number, a: V, b: V, t = 0.02) { this.M.rod(m, c, a, b, t); }
  lathe(m: Mat, c: number, o: V, ax: V, P: [number, number][], seg = this.seg, flat = 1) {
    const a = unit(ax), u = unit(crs(a, Math.abs(a[1]) < 0.9 ? [0, 1, 0] : [0, 0, 1])), v = crs(a, u), b = this.M.buf(m), C = rgb(c), n0 = b.n;
    const dirOf = (j: number) => { const dr = P[j + 1][0] - P[j][0], dl = P[j + 1][1] - P[j][1], l = Math.hypot(dr, dl) || 1; return [dr / l, dl / l]; };
    for (let j = 0; j < P.length - 1; j++) for (const e of [0, 1]) {
      const q0 = P[j + e], o2 = e ? j + 1 : j - 1;
      let [dr, dl] = dirOf(j);
      if (o2 >= 0 && o2 < P.length - 1) { const [er, el] = dirOf(o2); if (dr * er + dl * el > 0.8) { dr += er; dl += el; } }
      const l = Math.hypot(dr, dl) || 1;
      for (let i = 0; i <= seg; i++) {
        const t = (i / seg) * Math.PI * 2, cu = Math.cos(t), sv = Math.sin(t), dir = plus(plus([0, 0, 0], u, cu), v, sv);
        const q = plus(plus(plus(o, a, q0[1]), u, cu * q0[0]), v, sv * q0[0] * flat), nn = unit(plus(plus([0, 0, 0], dir, dl / l), a, -dr / l));
        this.M.vert(b, q[0], q[1], q[2], nn[0], nn[1], nn[2], (i / seg) * 6.28 * q0[0], q0[1], C);
      }
    }
    for (let j = 0; j < P.length - 1; j++) for (let i = 0; i < seg; i++) { const p = n0 + j * 2 * (seg + 1) + i, q = p + seg + 1; b.idx.push(p, p + 1, q, q, p + 1, q + 1); }
  }
  tube(m: Mat, c: number, a: V, b: V, r: number, r1 = r, seg = 8) { const d = sub(b, a), l = Math.hypot(...d); this.lathe(m, c, a, d, [[0, 0], [r, 0], [r1, l], [0, l]], seg); }
  ring(m: Mat, c: number, o: V, rx: number, ry: number, t: number, k = 12) {
    for (let i = 0; i < k; i++) { const a = (i / k) * 6.283, b = ((i + 1) / k) * 6.283; this.rod(m, c, [o[0] + Math.cos(a) * rx, o[1] + Math.sin(a) * ry, o[2]], [o[0] + Math.cos(b) * rx, o[1] + Math.sin(b) * ry, o[2]], t); }
  }
  pic(p: Picture) { return picture(this.st.atlas, p, this.st.plan.floor.level * 31 + this.st.plan.rooms.length, this.st.low); }
  face(uv: UV | null, x: number, y: number, z: number, w: number, h: number, back = false) {
    const s = back ? 1 : -1;
    this.M.quad(uv ? 'sign' : 'paint', uv ? 0xffffff : 0xb8b0a0, [x - (s * w) / 2, y, z], [s * w, 0, 0], [0, h, 0], uv ?? undefined);
  }
  lie(uv: UV | null, x: number, y: number, z: number, w: number, d: number, turn = 0) {
    const c = Math.cos(turn), s = Math.sin(turn), e1: V = [-c * w, 0, -s * w], e2: V = [-s * d, 0, c * d];
    this.M.quad(uv ? 'sign' : 'paint', uv ? 0xffffff : PAPER, [x - e1[0] / 2 - e2[0] / 2, y, z - e1[2] / 2 - e2[2] / 2], e1, e2, uv ?? undefined);
  }
  scaled(x: number, y: number, z: number, s: number, draw: () => void) {
    const probe = new Buf();
    this.M.vert(probe, x, y, z, 0, 1, 0, 0, 0, [0, 0, 0]);
    const [ox, oy, oz] = probe.pos;
    const from = new Map([...this.M.bufs].map(([m, b]) => [m, b.pos.length]));
    draw();
    for (const [m, b] of this.M.bufs) for (let i = from.get(m) ?? 0; i < b.pos.length; i += 3) { b.pos[i] = ox + (b.pos[i] - ox) * s; b.pos[i + 1] = oy + (b.pos[i + 1] - oy) * s; b.pos[i + 2] = oz + (b.pos[i + 2] - oz) * s; }
  }
  legs(m: Mat, c: number, w: number, d: number, h: number, t = 0.03) { for (const a of [-1, 1]) for (const b of [-1, 1]) this.box(m, c, a * (w / 2 - t), 0, b * (d / 2 - t), t, h, t); }
}


function drum(B: Brush, o: V, ax: V, r: number, len: number, shell: number) {
  const a = unit(ax);
  B.lathe('gloss', shell, o, a, [[r, 0], [r, len]], 16);
  B.lathe('paint', 0xe6dcc4, o, a, [[0, 0.004], [r, 0.004]], 16);
  B.lathe('paint', 0xe6dcc4, o, a, [[r, len - 0.004], [0, len - 0.004]], 16);
  for (const k of [0, len - 0.025]) B.lathe('metal', STEEL, plus(o, a, k), a, [[r + 0.008, 0], [r + 0.008, 0.025]], 16);
}
function fiddle(B: Brush, x: number, y: number, z: number, s: number, c = 0x8a4a22) {
  B.ball('gloss', c, x, y + 0.2 * s, z, 0.21 * s, 0.2 * s, 0.07 * s);
  B.ball('gloss', c, x, y + 0.52 * s, z, 0.17 * s, 0.17 * s, 0.065 * s);
  B.ball('gloss', shade(c, 0.9), x, y + 0.37 * s, z, 0.12 * s, 0.14 * s, 0.06 * s);
  B.box('wood', shade(c, 0.8), x, y + 0.62 * s, z, 0.05 * s, 0.5 * s, 0.04 * s);
  B.box('gloss', 0x1c1816, x, y + 0.4 * s, z - 0.07 * s, 0.055 * s, 0.66 * s, 0.015 * s);
  B.box('gloss', 0x1c1816, x, y + 0.06 * s, z - 0.072 * s, 0.05 * s, 0.16 * s, 0.015 * s);
  B.box('wood', 0xd8c098, x, y + 0.28 * s, z - 0.08 * s, 0.09 * s, 0.015 * s, 0.04 * s);
  for (const d of [-1, 1]) B.box('paint', 0x1c1410, x + d * 0.08 * s, y + 0.26 * s, z - 0.062 * s, 0.012 * s, 0.13 * s, 0.01);
  B.ball('wood', shade(c, 0.8), x, y + 1.15 * s, z, 0.04 * s);
}
function horn(B: Brush, x: number, y: number, z: number, s: number, c = BRASS) {
  B.tube('metal', c, [x - 0.25 * s, y + 0.1 * s, z], [x + 0.1 * s, y + 0.1 * s, z], 0.01 * s);
  B.lathe('metal', c, [x - 0.05 * s, y + 0.13 * s, z + 0.02 * s], [1, 0, 0], [[0.012 * s, 0], [0.016 * s, 0.18 * s], [0.03 * s, 0.26 * s], [0.07 * s, 0.31 * s], [0.06 * s, 0.305 * s], [0, 0.24 * s]]);
  for (let i = 0; i < 3; i++) { B.cyl('metal', c, x - 0.08 * s + i * 0.035 * s, y + 0.04 * s, z, 0.014 * s, 0.14 * s); B.cyl('metal', STEEL, x - 0.08 * s + i * 0.035 * s, y + 0.18 * s, z, 0.012 * s, 0.02 * s); }
  B.tube('metal', c, [x - 0.2 * s, y + 0.05 * s, z], [x - 0.08 * s, y + 0.05 * s, z], 0.01 * s);
  B.tube('metal', c, [x - 0.2 * s, y + 0.05 * s, z], [x - 0.2 * s, y + 0.1 * s, z], 0.01 * s);
  B.box('fabric', 0x3a2a30, x, y, z, 0.2 * s, 0.04 * s, 0.08 * s);
}
function frenchHorn(B: Brush, x: number, y: number, z: number, s: number) {
  for (const k of [1, 0.78]) B.ring('metal', BRASS, [x, y + 0.2 * s, z], 0.14 * s * k, 0.14 * s * k, 0.022 * s);
  B.lathe('metal', BRASS, [x + 0.08 * s, y + 0.12 * s, z], [0.8, -0.5, -0.2], [[0.015 * s, 0], [0.04 * s, 0.1 * s], [0.13 * s, 0.18 * s], [0, 0.1 * s]]);
  B.box('fabric', 0x3a2a30, x, y, z, 0.16 * s, 0.05 * s, 0.1 * s);
}
function reed(B: Brush, x: number, y: number, z: number, l: number, c = 0x1e1a18) {
  B.lathe('gloss', c, [x, y, z], [0, 1, 0], [[0.04, 0], [0.018, l * 0.15], [0.016, l * 0.9], [0.006, l], [0, l]], 8);
  for (const k of [0.3, 0.55, 0.8]) B.cyl('metal', STEEL, x, y + l * k, z, 0.02, 0.012);
}

function candle(B: Brush, x: number, y: number, z: number, h = 0.25, r = 0.025) {
  B.cyl('paint', 0xf0e8d4, x, y, z, r, h);
  B.M.ball('glow', 0xffc070, x, y + h + 0.03, z, 0.016, 0.032, 0.016, 6);
}
function blooms(B: Brush, x: number, y: number, z: number, s: number) {
  B.lathe('gloss', 0xe8e2d4, [x, y, z], [0, 1, 0], [[0.07 * s, 0], [0.06 * s, 0.1 * s], [0.11 * s, 0.24 * s], [0, 0.22 * s]], 10);
  B.ball('paint', 0x3e6a3a, x, y + 0.3 * s, z, 0.24 * s, 0.15 * s, 0.22 * s);
  const c = B.of([[0xf4f0e4, 0xe8c860], [0xf4f0e4, 0xd88a9a], [0xf0e0c0, 0xc84a4a]]);
  for (let i = 0; i < 9; i++) { const a = i * 2.4, q = i < 3 ? 0.08 : 0.19; B.M.ball('paint', c[i % 2], x + Math.cos(a) * q * s, y + (i < 3 ? 0.43 : 0.34) * s, z + Math.sin(a) * q * s, 0.075 * s, 0.065 * s, 0.075 * s, 6); }
}
function arch(B: Brush, m: Mat, c: number, x: number, y: number, z: number, w: number, h: number) {
  const r = w / 2, body = Math.max(0.05, h - r);
  B.M.quad(m, c, [x + r, y, z], [-w, 0, 0], [0, body, 0]);
  B.lathe(m, c, [x, y + body, z], [0, 0, -1], [[r, 0], [0, 0]], 20);
}
function crossAt(B: Brush, m: Mat, c: number, x: number, y: number, z: number, h: number, t = 0.06) {
  const k = h * 0.1;
  B.M.box(m, c, x, y, z, k, h, t); B.M.box(m, c, x, y + h * 0.64, z, h * 0.6, k, t * 1.04);
}
function star(B: Brush, c: number, x: number, y: number, z: number, r: number) {
  for (const s of [1, -1]) for (let i = 0; i < 3; i++) {
    const p = (j: number): V => { const a = s * Math.PI / 2 + j * 2.094; return [x + Math.cos(a) * r, y + Math.sin(a) * r, z]; };
    B.rod('metal', c, p(i), p(i + 1), r * 0.14);
  }
}
function reredos(B: Brush, w: number, h: number, d: number, k: number, cloth: number) {
  const dark = 0x4a3020, mid = 0x6e4a2e, gold = 0xd4ae5c, z = d / 2 - 0.08, side = h * 0.78, cw = Math.min(w * 0.5, Math.max(1.1, h * 0.55));
  B.box('wood', dark, 0, 0, d / 2 - 0.04, w, side, 0.08);
  B.box('wood', dark, 0, side, d / 2 - 0.04, cw + 0.3, h - side - 0.1, 0.08);
  B.M.box('wood', mid, 0, h - 0.12, d / 2 - 0.08, cw + 0.46, 0.12, 0.16);
  B.M.box('wood', mid, 0, side - 0.06, d / 2 - 0.08, w + 0.12, 0.1, 0.16);
  B.box('wood', mid, 0, 0, z - 0.02, w, 0.9, 0.04);
  const wing = (w - cw) / 2 - 0.15, n = Math.max(0, Math.floor(wing / 0.5));
  for (const s of [-1, 1]) {
    B.box('wood', mid, s * (cw / 2 + 0.08), 0, z - 0.04, 0.14, h - 0.12, 0.1);
    B.box('wood', mid, s * (w / 2 - 0.06), 0, z - 0.03, 0.12, side, 0.08);
    for (let i = 0; i < n; i++) {
      const pw = (wing - 0.15) / n, x = s * (cw / 2 + 0.15 + (i + 0.5) * pw), ph = side - 1.3;
      if (ph < 0.5) continue;
      if (k === 0 && pw > 0.55) B.face(B.pic({ k: 'lancet', i: i % 2 }), x, 1.1, z - 0.01, pw - 0.14, ph);
      else arch(B, 'wood', 0x7e5a3a, x, 1.1, z - 0.01, pw - 0.14, ph);
    }
  }
  const y0 = Math.min(1.0, h * 0.3), ah = h - y0 - 0.25, cy = y0 + ah * 0.2, ch = ah * 0.68;
  arch(B, 'metal', gold, 0, y0 - 0.05, z - 0.012, cw + 0.08, ah + 0.1);
  arch(B, 'fabric', cloth, 0, y0, z - 0.02, cw, ah);
  if (k === 0) {
    const q = Math.min(ch, cw * 1.4);
    B.ring('metal', shade(gold, 0.8), [0, cy + q * 0.69, z - 0.04], q * 0.2, q * 0.2, 0.025, 18);
    crossAt(B, 'metal', gold, 0, cy, z - 0.08, q, 0.07);
  } else if (k === 1) {
    const q = Math.min(ch, cw), o = cy + q * 0.1;
    B.lathe('metal', gold, [0, o, z - 0.12], [0, 1, 0], [[q * 0.25, 0], [q * 0.06, q * 0.08], [q * 0.06, q * 0.25], [q * 0.3, q * 0.4], [q * 0.34, q * 0.5], [0, q * 0.48]], 14, 0.3);
    B.ball('glow', 0xffa040, 0, o + q * 0.68, z - 0.12, q * 0.1, q * 0.2, 0.03);
  } else if (k === 2) {
    const q = Math.min(cw * 0.9, 1.6);
    B.face(B.pic({ k: 'verse' }), 0, cy + ch * 0.35, z - 0.04, q, q * 0.375);
  } else {
    const q = Math.min(cw * 0.36, ch * 0.4), o = cy + ch * 0.55;
    B.lathe('glow', 0xc8a870, [0, o, z - 0.03], [0, 0, -1], [[q * 0.45, 0], [0, 0]], 18);
    for (let i = 0; i < 16; i++) { const a = i * 0.3927, l = i % 2 ? 0.85 : 1.1; B.rod('metal', gold, [Math.cos(a) * q * 0.58, o + Math.sin(a) * q * 0.58, z - 0.05], [Math.cos(a) * q * l, o + Math.sin(a) * q * l, z - 0.05], 0.025); }
  }
}

function trophy(B: Brush, x: number, y: number, z: number, s: number, c = 0xd8b050) {
  B.box('wood', 0x3a2a20, x, y, z, 0.16 * s, 0.07 * s, 0.16 * s);
  B.M.quad('metal', c, [x + 0.05 * s, y + 0.02 * s, z - 0.083 * s], [-0.1 * s, 0, 0], [0, 0.03 * s, 0]);
  B.lathe('metal', c, [x, y + 0.07 * s, z], [0, 1, 0], [[0.06 * s, 0], [0.018 * s, 0.05 * s], [0.03 * s, 0.09 * s], [0.016 * s, 0.12 * s], [0.08 * s, 0.18 * s], [0.1 * s, 0.3 * s], [0.09 * s, 0.3 * s], [0, 0.22 * s]], B.seg);
  for (const d of [-1, 1]) {
    B.rod('metal', c, [x + d * 0.09 * s, y + 0.34 * s, z], [x + d * 0.15 * s, y + 0.31 * s, z], 0.014 * s);
    B.rod('metal', c, [x + d * 0.15 * s, y + 0.31 * s, z], [x + d * 0.07 * s, y + 0.23 * s, z], 0.014 * s);
  }
}
function club(B: Brush, a: V, b: V, wood = false) {
  B.rod(wood ? 'wood' : 'metal', wood ? 0xa07a4a : 0xb8bcc2, a, b, 0.016);
  B.rod('fabric', BLACK, a, plus(a, sub(b, a), 0.22), 0.03);
  if (wood) B.ball('gloss', 0x5a2e1a, b[0] + 0.04, b[1], b[2], 0.07, 0.04, 0.05);
  else B.M.box('metal', 0xb8bcc2, b[0] + 0.05, b[1] - 0.03, b[2], 0.12, 0.06, 0.02);
}
function racket(B: Brush, x: number, y: number, z: number, s: number, c = 0xc8502a, tilt = 0) {
  const at = (a: number, b: number): V => [x + (a * Math.cos(tilt) - b * Math.sin(tilt)) * s, y + (a * Math.sin(tilt) + b * Math.cos(tilt)) * s, z];
  B.rod('fabric', BLACK, at(0, 0), at(0, 0.2), 0.035 * s);
  for (const d of [-1, 1]) B.rod('gloss', c, at(0, 0.2), at(d * 0.08, 0.38), 0.02 * s);
  const p = (i: number) => at(Math.cos(i * 0.5236) * 0.13, 0.52 + Math.sin(i * 0.5236) * 0.17);
  for (let i = 0; i < 12; i++) B.rod('gloss', c, p(i), p(i + 1), 0.022 * s);
  for (let i = -2; i <= 2; i++) { B.rod('paint', 0xe0dccc, at(i * 0.045, 0.38), at(i * 0.045, 0.66), 0.006); B.rod('paint', 0xe0dccc, at(-0.11, 0.52 + i * 0.05), at(0.11, 0.52 + i * 0.05), 0.006); }
}
function medals(B: Brush, x: number, y: number, z: number) {
  B.box('fabric', 0x1e3460, x, y, z, 0.4, 0.03, 0.26);
  for (let i = 0; i < 3; i++) { B.box('fabric', 0xd8602a, x + (i - 1) * 0.12, y + 0.03, z + 0.05, 0.03, 0.005, 0.14); B.cyl('metal', [BRASS, STEEL, COPPER][i], x + (i - 1) * 0.12, y + 0.03, z - 0.05, 0.04, 0.01); }
}
function golfBalls(B: Brush, x: number, y: number, z: number) {
  B.box('fabric', 0x3e7a3a, x, y, z, 0.4, 0.03, 0.28);
  for (let i = 0; i < 8; i++) { const a = x + ((i % 4) - 1.5) * 0.09, b = z + ((i >> 2) - 0.5) * 0.12; B.cyl('wood', 0xc8a070, a, y + 0.03, b, 0.006, 0.04, 0.014); B.M.ball('gloss', i === 5 ? 0xe8d040 : 0xf6f6f2, a, y + 0.095, b, 0.028, 0.028, 0.028, 8); }
}
function cap(B: Brush, x: number, y: number, z: number, c: number) {
  B.lathe('fabric', c, [x, y, z], [0, 1, 0], [[0.11, 0], [0.1, 0.06], [0.06, 0.11], [0, 0.12]], 12);
  B.ball('fabric', shade(c, 0.85), x, y + 0.01, z - 0.11, 0.09, 0.01, 0.08);
  B.box('fabric', 0xe8703a, x, y + 0.03, z - 0.105, 0.05, 0.04, 0.01);
}

function relic(B: Brush, s: Subject, k: number, x: number, y: number, z: number) {
  const v = k % 6;
  switch (s) {
    case 'music':
      if (v === 0) horn(B, x, y, z, 0.85);
      else if (v === 1) frenchHorn(B, x, y, z, 0.8);
      else if (v === 2) { B.box('wood', WALNUT, x, y, z, 0.4, 0.03, 0.3); B.lie(B.pic({ k: 'score', i: k % 4 }), x, y + 0.034, z, 0.24, 0.28); }
      else if (v === 3) drum(B, [x, y, z], [0, 1, 0], 0.15, 0.16, 0x7a2a2a);
      else if (v === 4) { B.tube('gloss', 0x1e1a18, [x - 0.22, y + 0.05, z], [x + 0.2, y + 0.05, z], 0.035, 0.014); B.tube('metal', STEEL, [x - 0.2, y + 0.03, z + 0.12], [x + 0.2, y + 0.03, z + 0.12], 0.012); B.box('fabric', 0x3a2a30, x, y, z + 0.05, 0.46, 0.02, 0.24); }
      else { B.lathe('metal', BRASS, [x, y, z], [0, 1, 0], [[0.1, 0], [0.06, 0.06], [0.05, 0.14], [0, 0.16]]); B.cyl('wood', WALNUT, x, y + 0.15, z, 0.018, 0.1); }
      return;
    case 'science':
      if (v === 0) { for (let i = 0; i < 4; i++) { const a = x + ((i % 2) - 0.5) * 0.2, b = z + ((i >> 1) - 0.5) * 0.2; B.cyl('glass', 0xffffff, a, y, b, 0.08, 0.02); B.cyl('gloss', [0xd8b060, 0xc87a60, 0xa8c088, 0xe0d0a0][i], a, y, b, 0.07, 0.012); } }
      else if (v === 1) molecule(B, x, y + 0.14, z, 0.13);
      else if (v === 2) for (let i = 0; i < 3; i++) { const a = x + (i - 1) * 0.13; B.lathe('gloss', [0x4a8ab0, 0xc8607a, 0x6aa860][i], [a, y, z], [0, 1, 0], [[0.055, 0], [0.03, 0.07], [0, 0.07]], 10); B.lathe('glass', 0xffffff, [a, y, z], [0, 1, 0], [[0.06, 0], [0.018, 0.12], [0.018, 0.18]], 10); }
      else if (v === 3) { B.box('paint', 0xc8c0a8, x, y, z, 0.36, 0.2, 0.24); B.box('gloss', 0x2a3a34, x - 0.06, y + 0.07, z - 0.122, 0.16, 0.09, 0.005); for (const a of [0.08, 0.13]) B.ball('gloss', BLACK, x + a, y + 0.1, z - 0.12, 0.02); }
      else if (v === 4) openBook(B, x, y, z);
      else { B.box('metal', STEEL, x, y + 0.1, z, 0.34, 0.015, 0.1); for (const a of [-0.16, 0.16]) B.box('metal', STEEL, x + a, y, z, 0.015, 0.1, 0.1); for (let i = 0; i < 6; i++) B.cyl('gloss', PAINTS[(i + k) % 4], x - 0.12 + i * 0.048, y + 0.02, z, 0.014, 0.14); }
      return;
    case 'sports':
      if (v === 0) trophy(B, x, y, z, 0.85);
      else if (v === 1) { B.box('wood', WALNUT, x, y, z, 0.2, 0.04, 0.12); B.ball('gloss', 0x6a3a22, x, y + 0.13, z, 0.15, 0.09, 0.09); B.box('paint', WHITE, x, y + 0.215, z, 0.1, 0.008, 0.015); }
      else if (v === 2) { B.ball('gloss', k % 2 ? 0xd8602a : 0x1e3460, x, y + 0.14, z, 0.13, 0.13, 0.15); B.box('metal', STEEL, x, y + 0.04, z - 0.15, 0.16, 0.1, 0.015); }
      else if (v === 3) { B.cyl('metal', BLACK, x, y, z, 0.06, 0.03); B.ball('paint', 0xb8602a, x, y + 0.15, z, 0.12); }
      else if (v === 4) medals(B, x, y, z);
      else trophy(B, x, y, z, 0.7, 0xc4c8cc);
      return;
    case 'golf':
      if (v === 0) trophy(B, x, y, z, 0.85);
      else if (v === 1) golfBalls(B, x, y, z);
      else if (v === 2) { B.box('fabric', 0x3e7a3a, x, y, z, 0.4, 0.03, 0.26); for (let i = 0; i < 3; i++) { B.ball('gloss', [0x5a2e1a, 0x2a2a2c, 0x7a4a2a][i], x + (i - 1) * 0.13, y + 0.08, z, 0.06, 0.045, 0.07); B.rod('wood', 0xa07a4a, [x + (i - 1) * 0.13 + 0.04, y + 0.08, z], [x + (i - 1) * 0.13 + 0.04, y + 0.3, z + 0.05], 0.016); } }
      else if (v === 3) { cap(B, x - 0.1, y, z, 0x1e3460); cap(B, x + 0.11, y, z + 0.05, 0xe8e6e0); }
      else if (v === 4) medals(B, x, y, z);
      else trophy(B, x, y, z, 0.7, 0xc4c8cc);
      return;
    case 'tennis':
      if (v === 0) trophy(B, x, y, z, 0.85);
      else if (v === 1) { B.box('fabric', 0x3a6a8a, x, y, z, 0.4, 0.03, 0.28); for (let i = 0; i < 6; i++) B.ball('fabric', 0xd0dc40, x + ((i % 3) - 1) * 0.12, y + 0.07, z + (i < 3 ? -0.06 : 0.06), 0.04); }
      else if (v === 2) for (let i = 0; i < 3; i++) { B.cyl('gloss', 0x2e6a4a, x + (i - 1) * 0.12, y, z, 0.045, 0.24); B.cyl('paint', 0xd0dc40, x + (i - 1) * 0.12, y + 0.08, z, 0.048, 0.08); B.cyl('paint', WHITE, x + (i - 1) * 0.12, y + 0.24, z, 0.047, 0.02); }
      else if (v === 3) { cap(B, x - 0.1, y, z, 0xe8e6e0); cap(B, x + 0.11, y, z + 0.05, 0xd8602a); }
      else if (v === 4) medals(B, x, y, z);
      else trophy(B, x, y, z, 0.7, 0xc4c8cc);
      return;
    case 'nature':
      if (v % 3 === 0) { B.box('wood', OAK, x, y, z, 0.42, 0.03, 0.32); B.box('paint', PAPER, x, y + 0.03, z, 0.38, 0.004, 0.28); for (let i = 0; i < 6; i++) { const a = x + ((i % 3) - 1) * 0.12, b = z + (Math.floor(i / 3) - 0.5) * 0.13, c = PAINTS[(i + k) % 4]; for (const d of [-1, 1]) B.M.box('paint', c, a + d * 0.025, y + 0.036, b, 0.04, 0.004, 0.06, 'b'); } }
      else if (v % 3 === 1) for (let i = 0; i < 3; i++) B.ball('stone', [0x8a8070, 0xa89880, 0x6e6a64][i], x + (i - 1) * 0.13, y + 0.05, z + (i % 2) * 0.1, 0.08, 0.06, 0.07);
      else { B.cyl('wood', WALNUT, x, y, z, 0.12, 0.03); sprig(B, x, y + 0.03, z, 0.22); B.lathe('glass', 0xffffff, [x, y + 0.03, z], [0, 1, 0], [[0.11, 0], [0.11, 0.2], [0.06, 0.27], [0, 0.28]]); }
      return;
    case 'service':
      if (v === 0) { B.lathe('gloss', k % 4 ? 0x8a2a24 : 0x1e2a44, [x, y + 0.04, z], [0, 1, 0], [[0.17, 0], [0.12, 0.03], [0.11, 0.1], [0.06, 0.16], [0, 0.17]], 14, 1.2); B.box('metal', BRASS, x, y + 0.08, z - 0.14, 0.06, 0.08, 0.01); B.cyl('metal', BLACK, x, y, z, 0.02, 0.06); }
      else if (v === 1) { B.box('fabric', 0x1e2a44, x, y, z, 0.4, 0.03, 0.28); for (let i = 0; i < 6; i++) B.cyl('metal', i % 2 ? BRASS : STEEL, x + ((i % 3) - 1) * 0.12, y + 0.03, z + (Math.floor(i / 3) - 0.5) * 0.12, 0.035, 0.012); }
      else if (v === 2) { B.cyl('metal', BRASS, x, y, z, 0.07, 0.03); B.cyl('glow', 0xc8a060, x, y + 0.03, z, 0.045, 0.12); B.cyl('metal', BRASS, x, y + 0.15, z, 0.06, 0.05, 0.02); }
      else if (v === 3) openBook(B, x, y, z);
      else if (v === 4) { B.box('gloss', BLACK, x, y, z, 0.3, 0.14, 0.2); B.tube('gloss', BLACK, [x - 0.12, y + 0.17, z], [x + 0.12, y + 0.17, z], 0.025); B.cyl('metal', BRASS, x, y + 0.14, z - 0.05, 0.04, 0.005); }
      else cup(B, x, y, z, 0.8, STEEL);
      return;
    case 'salvage':
      if (v % 3 === 0) for (let i = 0; i < 4; i++) B.box('brick', 0x9a5a44, x + ((i % 2) - 0.5) * 0.22, y + (i >> 1) * 0.065, z, 0.2, 0.065, 0.1);
      else if (v % 3 === 1) for (let i = 0; i < 4; i++) { const a = x + ((i % 2) - 0.5) * 0.18, b = z + ((i >> 1) - 0.5) * 0.18; B.cyl('metal', BRASS, a, y, b, 0.035, 0.01); B.ball('gloss', i % 2 ? BRASS : 0xe0dcd0, a, y + 0.05, b, 0.035, 0.03, 0.035); }
      else for (let i = 0; i < 4; i++) B.box('gloss', [0x3e6a64, 0xc8b088, 0x8a4a30, 0x4a5a7a][i], x + ((i % 2) - 0.5) * 0.17, y, z + ((i >> 1) - 0.5) * 0.17, 0.15, 0.015, 0.15);
      return;
    case 'archive':
      if (v % 3 === 0) openBook(B, x, y, z);
      else if (v % 3 === 1) { for (let i = 0; i < 3; i++) B.box('fabric', [0x6a2a2a, 0x2a4a3a, 0x3a3a5a][(i + k) % 3], x + i * 0.01, y + i * 0.05, z, 0.28 - i * 0.03, 0.048, 0.2); }
      else { B.box('paint', 0x8a8478, x, y, z, 0.4, 0.02, 0.3); B.lie(B.pic({ k: 'panel', s: 'archive', i: 4 + (k % 2), head: 'Letters' }), x, y + 0.024, z, 0.36, 0.27); }
      return;
    case 'ancient':
      if (v % 3 === 0) { B.box('fabric', 0x4a3a30, x, y, z, 0.4, 0.03, 0.28); for (let i = 0; i < 8; i++) B.cyl('metal', i % 3 ? BRASS : COPPER, x + ((i % 4) - 1.5) * 0.09, y + 0.03, z + ((i >> 2) - 0.5) * 0.12, 0.03, 0.008); }
      else if (v % 3 === 1) { B.box('stone', 0xb8a888, x, y, z, 0.34, 0.24, 0.08); B.box('stone', 0xa89878, x, y + 0.05, z - 0.045, 0.24, 0.14, 0.01); }
      else B.lathe('metal', 0x6a7a5a, [x, y, z], [0, 1, 0], [[0.05, 0], [0.1, 0.08], [0.08, 0.16], [0.03, 0.2], [0.04, 0.24], [0, 0.23]]);
      return;
    case 'history':
      if (v === 0) openBook(B, x, y, z);
      else if (v === 1) { B.box('wood', WALNUT, x, y, z, 0.2, 0.26, 0.1); B.lathe('paint', PAPER, [x, y + 0.16, z - 0.05], [0, 0, -1], [[0.07, 0], [0.07, 0.005], [0, 0.005]]); B.box('metal', BRASS, x, y + 0.26, z, 0.08, 0.03, 0.06); }
      else if (v === 2) { B.box('gloss', BLACK, x, y, z, 0.34, 0.1, 0.28); B.tube('gloss', BLACK, [x - 0.18, y + 0.15, z + 0.08], [x + 0.18, y + 0.15, z + 0.08], 0.03); B.box('paint', PAPER, x, y + 0.16, z + 0.11, 0.2, 0.1, 0.004); for (let i = 0; i < 3; i++) B.box('paint', 0xc8c4b8, x, y + 0.1, z - 0.1 + i * 0.04, 0.24, 0.01, 0.02); }
      else if (v === 3) { B.box('wood', WALNUT, x, y, z, 0.22, 0.2, 0.16); B.tube('metal', BRASS, [x, y + 0.1, z - 0.08], [x, y + 0.1, z - 0.16], 0.05); }
      else if (v === 4) { B.cyl('metal', BRASS, x, y, z, 0.07, 0.04); B.ball('glass', 0xffffff, x, y + 0.12, z, 0.06, 0.08, 0.06); B.cyl('glow', 0xd8a860, x, y + 0.08, z, 0.015, 0.05); B.cyl('glass', 0xffffff, x, y + 0.18, z, 0.025, 0.1); }
      else { B.box('fabric', 0x5a2a30, x, y, z, 0.4, 0.03, 0.28); for (let i = 0; i < 5; i++) B.cyl('metal', i % 2 ? BRASS : STEEL, x + (i - 2) * 0.075, y + 0.03, z + (i % 2) * 0.06, 0.028, 0.008); }
      return;
    default: { const never: never = s; return never; }
  }
}
function openBook(B: Brush, x: number, y: number, z: number) {
  B.box('wood', WALNUT, x, y, z, 0.36, 0.05, 0.26);
  B.box('fabric', 0x5a2a24, x, y + 0.05, z, 0.34, 0.012, 0.24);
  for (const d of [-1, 1]) { B.box('paint', 0xe8dcc0, x + d * 0.082, y + 0.062, z, 0.155, 0.02, 0.22); for (let i = 0; i < 6; i++) B.M.quad('paint', 0x8a8070, [x + d * 0.082 - 0.055, y + 0.084, z - 0.07 + i * 0.028], [0.11, 0, 0], [0, 0, -0.008]); }
}
function cup(B: Brush, x: number, y: number, z: number, s: number, c = BRASS) {
  B.box('wood', 0x3a2a20, x, y, z, 0.14 * s, 0.06 * s, 0.14 * s);
  B.lathe('metal', c, [x, y + 0.06 * s, z], [0, 1, 0], [[0.05 * s, 0], [0.015 * s, 0.04 * s], [0.015 * s, 0.1 * s], [0.07 * s, 0.16 * s], [0.085 * s, 0.26 * s], [0, 0.2 * s]]);
}
function molecule(B: Brush, x: number, y: number, z: number, r: number) {
  const pts: V[] = [[x, y, z]];
  for (let i = 0; i < 7; i++) {
    const from = pts[Math.floor(B.r() * pts.length)], d = unit([B.n(-1, 1), B.n(-0.6, 1), B.n(-1, 1)]), p = plus(from, d, r * 0.7);
    if (p[1] < y - r * 0.8) continue;
    pts.push(p); B.rod('metal', STEEL, from, p, r * 0.08);
  }
  pts.forEach((p, i) => B.ball('gloss', [0x303034, 0xc03a30, 0x3a5ab0, 0xe8e8e8][i % 4], p[0], p[1], p[2], r * 0.22));
}
function sprig(B: Brush, x: number, y: number, z: number, h: number, c = B.of([0xc84a5a, 0xe0a030, 0x9a5ab0, 0xf0e8e0, 0xe07a50])) {
  for (let i = 0; i < 5; i++) {
    const a = i * 1.26 + B.r(), t: V = [x + Math.cos(a) * h * 0.3, y + h * B.n(0.75, 1.05), z + Math.sin(a) * h * 0.3];
    B.rod('paint', 0x4a6a34, [x, y, z], t, 0.008);
    B.ball('paint', c, t[0], t[1], t[2], h * 0.13, h * 0.1, h * 0.13);
  }
  B.ball('paint', 0x4e7038, x, y + h * 0.5, z, h * 0.28, h * 0.18, h * 0.28);
}
function form(B: Brush, k: number, y: number, c: number) {
  switch (k % 5) {
    case 0: B.box('wood', WALNUT, 0, y, 0, 0.3, 0.06, 0.3); for (const s of [-1, 1]) B.box('stone', 0xc0b8a8, s * 0.1, y + 0.06, 0, 0.08, 0.42, 0.14); B.box('stone', 0xc8c0b0, 0, y + 0.48, 0, 0.28, 0.08, 0.14); B.ball('metal', 0x7a5c38, 0, y + 0.26, 0, 0.06); break;
    case 1: B.box('metal', BLACK, 0, y, 0, 0.2, 0.04, 0.2); B.ring('metal', 0x8a5a3a, [0, y + 0.3, 0], 0.22, 0.26, 0.06, 18); break;
    case 2: for (let i = 0; i < 9; i++) { const a = i * 0.35; B.rod('gloss', c, [Math.cos(a) * 0.2, y + 0.03 + i * 0.06, Math.sin(a) * 0.2], [-Math.cos(a) * 0.2, y + 0.03 + i * 0.06, -Math.sin(a) * 0.2], 0.06); } break;
    case 3: B.box('stone', 0x8a847a, 0, y, 0, 0.36, 0.14, 0.3); B.box('stone', 0xb0a898, 0.05, y + 0.14, 0, 0.2, 0.3, 0.2); B.box('metal', 0x7a5c38, -0.02, y + 0.44, 0, 0.3, 0.1, 0.16); B.ball('stone', 0xb8b0a0, -0.08, y + 0.62, 0, 0.08); break;
    default: for (let i = 0; i < 5; i++) B.rod('metal', i % 2 ? 0x6a4a3a : BLACK, [B.n(-0.15, 0.15), y, B.n(-0.15, 0.15)], [B.n(-0.2, 0.2), y + B.n(0.4, 0.7), B.n(-0.2, 0.2)], 0.025); B.ball('metal', BRASS, 0, y + 0.45, 0, 0.09);
  }
}

function jar(B: Brush, x: number, y: number, z: number) {
  B.cyl('gloss', B.of([0xc8c0b0, 0x6a8a90, 0xa8684a]), x, y, z, 0.055, 0.14);
  for (let i = 0; i < 6; i++) { const t: V = [x + B.n(-0.08, 0.08), y + B.n(0.3, 0.4), z + B.n(-0.08, 0.08)]; B.rod('wood', 0xb08850, [x, y + 0.1, z], t, 0.013); B.ball('paint', B.of(PAINTS), t[0], t[1], t[2], 0.016, 0.03, 0.016); }
}
function tin(B: Brush, x: number, y: number, z: number, r = 0.06) {
  const c = B.of(PAINTS), h = r * 2.2;
  B.cyl('gloss', c, x, y, z, r, h); B.cyl('paint', 0xe0ded8, x, y + h * 0.3, z, r + 0.003, h * 0.35);
}
function palette(B: Brush, x: number, y: number, z: number) {
  B.M.cyl('wood', 0xc8a070, x, y, z, 0.19, 0.01, 0.19, 12);
  for (let i = 0; i < 7; i++) { const a = i * 0.75; B.M.cyl('gloss', PAINTS[(i * 2 + 1) % 9], x + Math.cos(a) * 0.13, y + 0.01, z + Math.sin(a) * 0.13, 0.03, 0.015, 0.02, 6); }
}
function tubes(B: Brush, x: number, y: number, z: number) {
  for (let i = 0; i < 4; i++) B.tube('gloss', PAINTS[(i * 2 + Math.floor(B.r() * 3)) % 9], [x - 0.08, y + 0.018, z + i * 0.045], [x + 0.08, y + 0.018, z + i * 0.045 + 0.02], 0.018, 0.012, 6);
}

export function spread(B: Brush, kind: Spread, w: number, d: number, k0: number) {
  if (kind === 'altar') {
    for (const s of [-1, 1]) { B.cyl('metal', BRASS, s * w * 0.35, 0, 0, 0.05, 0.12, 0.03); candle(B, s * w * 0.35, 0.12, 0); }
    openBook(B, 0, 0, 0);
    return;
  }
  const n = Math.max(1, Math.round(w / 0.8)), step = (w - 0.1) / n;
  for (let i = 0; i < n; i++) {
    const x = ((i + 0.5) / n - 0.5) * (w - 0.1) - 0.08, z = n > 1 ? (i % 2 ? 1 : -1) * d * 0.14 : 0, back = z > 0 ? -d * 0.32 : d * 0.32, k = k0 + i, sw = Math.min(0.46, step - 0.28), sd = Math.min(0.52, d * 0.5);
    const side = x + sw / 2 + 0.1, turn = B.n(-0.25, 0.25);
    switch (kind) {
      case 'paint':
        B.box('paint', 0xe4dccb, x - 0.05, 0, z, sw, 0.025, sd);
        B.lie(B.pic({ k: 'canvas', i: k % 12 }), x - 0.05, 0.028, z, sw, sd);
        tin(B, side, 0, z - 0.1); tin(B, side + 0.03, 0, z + 0.06, 0.05); tin(B, side - 0.01, 0, z + (z > 0 ? -0.23 : 0.19), 0.045);
        if (k % 2 === 0 && d > 0.8) { palette(B, x - 0.08, 0, back * 0.9); jar(B, x + 0.2, 0, back); } else { jar(B, x - 0.12, 0, back); tubes(B, x + 0.1, 0, back - 0.06); }
        break;
      case 'proofs':
        B.lie(B.pic({ k: 'graphic', i: k % 6 }), x, 0.006, z, sw, sd, turn);
        for (let j = 0; j < 5; j++) B.M.box('paint', PAINTS[(j + k) % 9], side, j * 0.004, z - 0.1 + j * 0.05, 0.16, 0.004, 0.045, 'b');
        if (k % 2) B.box('paint', 0x3e6a50, x, 0, back, 0.5, 0.006, 0.25); else tubes(B, x, 0, back - 0.06);
        break;
      case 'sketch':
        B.lie(B.pic({ k: 'sketch', i: k % 3 }), x, 0.006, z, sw, sd, turn);
        if (k % 2 === 0) { tin(B, x - 0.1, 0, back, 0.05); jar(B, x + 0.08, 0, back); }
        for (let j = 0; j < 4; j++) B.rod('paint', PAINTS[(j + k) % 9], [side - 0.03, 0.008, z - 0.1 + j * 0.04], [side + 0.08, 0.008, z - 0.06 + j * 0.04], 0.012);
        if (k % 2) B.box('paint', 0x2a2a2c, x + 0.05, 0, back, 0.3, 0.03, 0.18);
        break;
      case 'clay':
        B.box('wood', 0xb89870, x, 0, z, sw, 0.015, sd * 0.8);
        if (k % 2) B.ball('paint', 0x9a7a64, x, 0.06, z, 0.11, 0.07, 0.1);
        else B.lathe('paint', 0xa88870, [x, 0.015, z], [0, 1, 0], [[0.07, 0], [0.11, 0.08], [0.1, 0.16], [0.08, 0.16], [0, 0.05]]);
        B.cyl('paint', 0x6a7a84, side, 0, z, 0.06, 0.1, 0.07);
        break;
      case 'model':
        if (k % 2) { B.lie(B.pic({ k: 'plan', i: k % 6 }), x, 0.006, z, Math.min(0.6, step - 0.1), sd, turn); B.tube('paint', PAPER, [x - 0.25, 0.035, back], [x + 0.25, 0.035, back + 0.05], 0.03); }
        else {
          B.box('paint', 0x3e6a50, x, 0, z, sw + 0.1, 0.006, sd); B.box('wood', 0xc8b090, x, 0.006, z, sw * 0.85, 0.02, sd * 0.8);
          for (let j = 0; j < 3; j++) B.box('paint', 0xf2f0ea, x + (j - 1) * 0.1, 0.026, z + B.n(-0.06, 0.06), B.n(0.07, 0.12), B.n(0.05, 0.22), B.n(0.08, 0.16));
          B.ball('paint', 0x7a9a6a, x + sw * 0.3, 0.07, z - sd * 0.28, 0.03);
        }
        break;
      case 'ink':
        B.lie(B.pic({ k: 'print', i: k % 6 }), x, 0.006, z, sw, sd, turn);
        B.tube('gloss', BLACK, [side, 0.03, z - 0.08], [side, 0.03, z + 0.08], 0.025); B.rod('wood', OAK, [side, 0.03, z], [side + 0.1, 0.03, z], 0.02);
        tin(B, x - 0.1, 0, back, 0.05);
        break;
      case 'cloth':
        for (let j = 0; j < 3; j++) B.M.soft('fabric', PAINTS[(k * 3 + j) % 9], x, j * 0.035, z, sw, 0.035, sd * 0.7, 0.015);
        for (let j = 0; j < 3; j++) B.cyl('fabric', PAINTS[(k + j * 2) % 9], side, 0, z - 0.1 + j * 0.09, 0.025, 0.07);
        break;
      case 'papers':
        if (k % 2) openBook(B, x, 0, z); else { B.box('paint', 0xb8b0a0, x, 0, z, 0.36, 0.12, 0.28); B.box('paint', 0xa8a090, x, 0.12, z, 0.37, 0.03, 0.29); }
        break;
      case 'flowers':
        B.cyl('glass', 0xffffff, x, 0, z, 0.06, 0.18); sprig(B, x, 0.12, z, 0.3);
        if (k % 2) B.cyl('paint', 0xa8684a, side + 0.03, 0, z, 0.05, 0.1, 0.07);
        break;
      case 'craft':
        for (let j = 0; j < 3; j++) B.M.box('paint', PAINTS[(k + j * 3) % 9], x + j * 0.03, j * 0.004, z + j * 0.02, sw * 0.8, 0.004, sd * 0.7, 'b');
        if (k % 2) jar(B, side, 0, z); else for (let j = 0; j < 3; j++) B.ball('fabric', PAINTS[(k + j) % 9], side, 0.05, z - 0.1 + j * 0.1, 0.05);
        break;
      default: { const never: never = kind; return never; }
    }
  }
}

function hood(B: Brush, w: number, d: number, y: number, h: number) {
  B.M.box('glass', 0xd8e4ea, 0, y, 0, w, h, d, 'b');
  for (const b of [-1, 1]) { B.box('metal', 0x6a6e72, 0, y, (b * d) / 2, w, 0.015, 0.015); B.box('metal', 0x6a6e72, (b * w) / 2, y, 0, 0.015, 0.015, d); }
}

export function drawShape(st: Stage, it: Item) {
  const s = shapeOf(it);
  if (!s) return;
  const f = fills.get(it) ?? {}, { w, h, d } = it, k = f.i ?? 0, subj = f.s ?? 'history', B = new Brush(st, f.seed ?? it.tint + 1), M = st.M;
  M.place(it.x, it.y, it.z, it.yaw);
  switch (s) {
    case 'timpani':
      for (const [x, r] of [[-0.42, 0.36], [0.42, 0.32]]) {
        B.lathe('metal', COPPER, [x, h - 0.45, 0], [0, 1, 0], [[0, 0], [r * 0.5, 0.06], [r * 0.85, 0.22], [r, 0.42]], 16);
        B.lathe('paint', 0xe6dcc4, [x, h - 0.03, 0], [0, 1, 0], [[r, 0], [r, 0.01], [0, 0.01]], 16);
        B.lathe('metal', STEEL, [x, h - 0.06, 0], [0, 1, 0], [[r + 0.015, 0], [r + 0.015, 0.05]], 16);
        for (let i = 0; i < 3; i++) { const a = i * 2.09; B.rod('metal', BLACK, [x + Math.cos(a) * r, h - 0.05, Math.sin(a) * r], [x + Math.cos(a) * r * 0.8, 0, Math.sin(a) * r * 0.8], 0.025); }
      }
      return;
    case 'marimba': {
      B.legs('metal', BLACK, w - 0.2, d - 0.2, h - 0.1);
      for (const z of [-0.2, 0.15]) B.box('metal', BLACK, 0, h - 0.12, z, w, 0.06, 0.04);
      const n = st.low ? 14 : 26;
      for (let i = 0; i < n; i++) {
        const x = ((i + 0.5) / n - 0.5) * w, l = 0.5 - (i / n) * 0.25;
        B.box('wood', 0x6a3a24, x, h - 0.05, -0.05, w / n - 0.012, 0.025, l);
        B.cyl('metal', BRASS, x, h - 0.2 - l * 0.9 + 0.1, -0.05, (w / n) * 0.38, l * 0.9);
      }
      return;
    }
    case 'bassDrum':
      drum(B, [0, h - 0.42, -0.2], [0, 0, 1], 0.4, 0.4, 0x6a2a24);
      for (const x of [-0.3, 0.3]) { B.rod('metal', BLACK, [x, 0, -0.3], [x, h - 0.7, 0], 0.03); B.rod('metal', BLACK, [x, 0, 0.3], [x, h - 0.7, 0], 0.03); }
      return;
    case 'chimes':
      for (const x of [-w / 2, w / 2]) { B.box('metal', BLACK, x, 0, 0, 0.03, h, 0.03); B.box('metal', BLACK, x, 0, 0, 0.04, 0.04, d); }
      B.box('metal', BLACK, 0, h - 0.04, 0, w, 0.04, 0.06);
      for (let i = 0; i < 12; i++) { const l = 1.4 - i * 0.05; B.cyl('metal', BRASS, ((i + 0.5) / 12 - 0.5) * (w - 0.1), h - 0.08 - l, (i % 2) * 0.04, 0.02, l); }
      return;
    case 'cello':
      B.rod('metal', STEEL, [0, 0, 0], [0, 0.15, 0], 0.012);
      fiddle(B, 0, 0.14, 0, 1);
      B.rod('metal', BLACK, [0, 0, 0.22], [0, 0.8, 0.05], 0.02);
      return;
    case 'tuba':
      B.cyl('metal', BLACK, 0, 0, 0, 0.2, 0.03); B.cyl('metal', BLACK, 0, 0, 0, 0.02, 0.2);
      B.lathe('metal', BRASS, [0.05, 0.2, 0], [0, 1, 0], [[0, 0], [0.08, 0.05], [0.07, 0.4], [0.1, 0.7], [0.24, 0.92], [0.22, 0.91], [0, 0.7]], 16);
      B.ring('metal', BRASS, [-0.08, 0.45, -0.06], 0.12, 0.2, 0.05);
      for (let i = 0; i < 3; i++) B.cyl('metal', BRASS, -0.14 + i * 0.05, 0.5, -0.1, 0.02, 0.16);
      return;
    case 'gong':
      for (const x of [-w / 2 + 0.05, w / 2 - 0.05]) { B.box('wood', 0x3a2420, x, 0, 0, 0.06, h, 0.06); B.box('wood', 0x3a2420, x, 0, 0, 0.08, 0.06, d); }
      B.box('wood', 0x3a2420, 0, h - 0.07, 0, w, 0.07, 0.07);
      B.lathe('metal', 0xa88040, [0, 0.85, 0.02], [0, 0, -1], [[0, 0], [0.45, 0], [0.45, 0.03], [0.3, 0.05], [0.12, 0.06], [0.08, 0.1], [0, 0.11]], 20);
      for (const x of [-0.2, 0.2]) B.rod('fabric', BLACK, [x, 1.25, 0], [x, h - 0.07, 0], 0.012);
      return;
    case 'cases':
      M.soft('gloss', BLACK, 0, 0, 0, w, 0.14, d * 0.7, 0.04);
      if (k % 2) M.soft('gloss', 0x4a3024, 0.05, 0.14, 0, w * 0.7, 0.12, d * 0.55, 0.04);
      B.box('metal', BRASS, 0.2, 0.06, -d * 0.35 - 0.004, 0.04, 0.02, 0.01); B.box('metal', BRASS, -0.2, 0.06, -d * 0.35 - 0.004, 0.04, 0.02, 0.01);
      return;
    case 'showcase': {
      const base = 0.85, c = f.c ?? 0x5e6266, wood = subj === 'music' || subj === 'archive' || subj === 'history' || subj === 'service' || subj === 'golf';
      B.box('paint', BLACK, 0, 0, 0, w - 0.08, 0.08, d - 0.08);
      B.box(wood ? 'wood' : 'paint', wood ? WALNUT : c, 0, 0.08, 0, w, base - 0.08, d);
      B.box('fabric', [0x8a8478, 0x5a6470, 0x6a5a50, 0xa8a090][k % 4], 0, base, 0, w - 0.06, 0.01, d - 0.06);
      const n = Math.max(2, Math.round(w / 0.8));
      for (let i = 0; i < n; i++) {
        const x = ((i + 0.5) / n - 0.5) * (w - 0.1), lift = i % 2 ? 0.05 : 0, z = i % 2 ? 0.04 : -0.04;
        if (lift) B.box('paint', 0xc8c4ba, x, base + 0.01, z, 0.6, lift, 0.5);
        B.scaled(x, base + 0.01 + lift, z, 1.4, () => relic(B, subj, k * 2 + i, x, base + 0.01 + lift, z));
      }
      hood(B, w - 0.02, d - 0.02, base, h - base);
      return;
    }
    case 'tower': {
      const base = 0.95, wood = subj === 'music' || subj === 'archive' || subj === 'history' || subj === 'service' || subj === 'golf';
      B.box('paint', BLACK, 0, 0, 0, w - 0.08, 0.08, d - 0.08);
      B.box(wood ? 'wood' : 'paint', wood ? 0x6a4a32 : f.c ?? 0x6a6c70, 0, 0.08, 0, w - 0.04, base - 0.08, d - 0.04);
      B.box('fabric', [0x8a8478, 0x9a8a78, 0x7a8480][k % 3], 0, base, 0, w - 0.08, 0.01, d - 0.08);
      if (subj === 'music') {
        if (k % 3 === 0) fiddle(B, 0, base + 0.03, 0, 0.52, k % 2 ? 0x9a5a2a : 0x7a3a1e);
        else if (k % 3 === 1) { reed(B, -0.12, base, 0, 0.56); reed(B, 0.1, base, 0.05, 0.64, 0x5a3020); }
        else frenchHorn(B, -0.05, base + 0.05, 0, 1.2);
      } else B.scaled(0, base + 0.01, 0, 1.4, () => relic(B, subj, k, 0, base + 0.01, 0));
      hood(B, w - 0.06, d - 0.06, base, h - base);
      return;
    }
    case 'plinth':
      B.box('paint', 0x8a8a88, 0, 0, 0, w - 0.04, 0.03, d - 0.04);
      B.box('paint', WHITE, 0, 0.03, 0, w, h - 0.03, d);
      M.quad('paint', 0x9a9a98, [0.2, h - 0.2, -d / 2 - 0.003], [-0.12, 0, 0], [0, 0.07, 0]);
      if (f.top) return;
      if (f.s) B.scaled(0, h, 0, 1.4, () => relic(B, f.s!, k, 0, h, 0)); else form(B, k, h, f.c ?? [0xb8b0a0, 0xa84a30, 0x3a5a7a, 0xc8a040, 0x4a6a5a][k % 5]);
      return;
    case 'deck':
      B.box('paint', f.c ?? 0x8a847c, 0, 0, 0, w, h, d);
      return;
    case 'stand':
      B.box('metal', BLACK, 0, 0, 0, 0.4, 0.02, 0.3); B.box('metal', BLACK, 0, 0, 0, 0.05, h - 0.2, 0.05);
      M.quad('paint', BLACK, [w / 2, h - 0.3, -0.15], [-w, 0, 0], [0, 0.3, 0.3]);
      M.quad('paint', BLACK, [-w / 2, h - 0.31, -0.15], [w, 0, 0], [0, 0.3, 0.3]);
      if (f.pics?.[0]) { const uv = B.pic(f.pics[0]); if (uv) M.quad('sign', 0xffffff, [w / 2 - 0.03, h - 0.28, -0.135], [-w + 0.06, 0, 0], [0, 0.27, 0.27], uv); }
      return;
    case 'divider':
      B.box('paint', 0x6a6a68, 0, 0, 0, w - 0.04, 0.06, d - 0.04);
      B.box('paint', f.c ?? WHITE, 0, 0.06, 0, w, h - 0.06, d);
      (f.pics ?? []).forEach((p, i) => {
        const back = i >= 2, x = (i % 2 ? 1 : -1) * w * 0.24, pw = Math.min(1.0, w / 2 - 0.25), ph = pw * 0.75, z = (back ? 1 : -1) * (d / 2);
        M.box('paint', 0x303034, x, 1.1, z, pw + 0.04, ph + 0.04, 0.03);
        B.face(B.pic(p), x, 1.12, z + (back ? 0.018 : -0.018), pw, ph, back);
      });
      return;
    case 'helix': {
      B.cyl('paint', 0x3a3e44, 0, 0, 0, w / 2, 0.2);
      const N = st.low ? 16 : 28, R = 0.32, at = (i: number, o: number): V => { const a = i * (12 / N) + o; return [Math.cos(a) * R, 0.3 + (i / N) * (h - 0.4), Math.sin(a) * R]; };
      for (let i = 0; i <= N; i++) {
        const a = at(i, 0), b = at(i, Math.PI);
        if (i < N) { B.rod('gloss', 0x2a6a9a, a, at(i + 1, 0), 0.04); B.rod('gloss', 0x2a8a7a, b, at(i + 1, Math.PI), 0.04); }
        B.rod('gloss', [0xc8503a, 0xd8a830, 0x4a9a60, 0xe0e0e0][i % 4], a, b, 0.025);
      }
      B.cyl('metal', STEEL, 0, 0.2, 0, 0.015, h - 0.3);
      return;
    }
    case 'globe':
      B.cyl('wood', WALNUT, 0, 0, 0, 0.22, 0.05); B.cyl('wood', WALNUT, 0, 0.05, 0, 0.04, 0.5, 0.03);
      B.ball('gloss', 0x5a7a8a, 0, 0.82, 0, 0.24);
      for (let i = 0; i < 5; i++) { const a = i * 1.3; B.ball('paint', 0xb8a070, Math.cos(a) * 0.17, 0.82 + B.n(-0.08, 0.1), Math.sin(a) * 0.17, 0.09, 0.1, 0.09); }
      B.ring('metal', BRASS, [0, 0.82, 0], 0.27, 0.27, 0.02, 16);
      return;
    case 'mobile':
      B.rod('metal', BLACK, [0, h * 0.6, 0], [0, h, 0], 0.01);
      for (let i = 0; i < 5; i++) {
        const a = i * 2.4 + k, y = h * 0.6 - i * 0.16, r = w / 2 - i * 0.12, p: V = [Math.cos(a) * r, y, Math.sin(a) * r], q: V = [-p[0] * 0.5, y, -p[2] * 0.5];
        B.rod('metal', BLACK, q, p, 0.012);
        B.ball('gloss', [0xb83a2e, 0xd8a830, 0x2e5a9a, 0x2a2a2c, 0xe8e4dc][(i + k) % 5], p[0], y - 0.12, p[2], 0.16, 0.1, 0.02);
      }
      B.rod('metal', BLACK, [0, h * 0.6 - 0.64, 0], [0, h * 0.6, 0], 0.012);
      return;
    case 'supplies': {
      for (const x of [-1, 1]) for (const z of [-1, 1]) B.box('wood', OAK, x * (w / 2 - 0.02), 0, z * (d / 2 - 0.02), 0.04, h, 0.04);
      for (let j = 0; j < 5; j++) {
        const y = 0.1 + j * ((h - 0.45) / 4);
        M.box('wood', OAK, 0, y, 0, w, 0.03, d);
        const t = y + 0.03, v = (j + k) % 5;
        if (f.s === 'ancient') { for (let i = 0; i < 4; i++) B.lathe('paint', B.of([0xa8684a, 0xc8b8a0, 0x6a7a70, 0x8a6a58]), [((i + 0.5) / 4 - 0.5) * w, t, 0], [0, 1, 0], [[0.06, 0], [0.1, 0.08], [0.08 + B.r() * 0.04, B.n(0.12, 0.24)], [0, 0.08]], 10); continue; }
        if (v === 0) for (let i = 0; i < 3; i++) { const x = (i - 1) * w * 0.31; B.cyl('paint', 0xe0ded8, x, t, 0, 0.13, 0.28, 0.15); B.cyl('paint', PAINTS[(i * 3 + k) % 9], x, t + 0.28, 0, 0.155, 0.02); }
        else if (v === 1) for (let i = 0; i < (st.low ? 4 : 8); i++) tin(B, ((i + 0.5) / (st.low ? 4 : 8) - 0.5) * (w - 0.1), t, -0.06 + (i % 2) * 0.1, 0.055);
        else if (v === 2) for (let i = 0; i < 2; i++) for (let q = 0; q < 4; q++) B.box('paint', q === 3 ? PAPER : PAINTS[(q + i * 2 + k) % 9], (i - 0.5) * w * 0.48, t + q * 0.04, 0, w * 0.4, 0.04, d * 0.8);
        else if (v === 3) { jar(B, -w * 0.3, t, 0); jar(B, -w * 0.1, t, 0.05); B.box('fabric', 0x5a6a7a, w * 0.22, t, 0, w * 0.35, 0.2, d * 0.8); }
        else for (let i = 0; i < 6; i++) B.cyl('gloss', PAINTS[(i + k * 2) % 9], ((i + 0.5) / 6 - 0.5) * (w - 0.15), t, 0, 0.04, 0.2, 0.03);
      }
      return;
    }
    case 'taboret':
      B.legs('wood', 0x8a6444, w, d, h - 0.05, 0.035);
      for (const y of [0.15, 0.45, h - 0.06]) M.box('wood', OAK, 0, y, 0, w, 0.03, d);
      palette(B, -0.06, h - 0.03, -0.02); jar(B, 0.17, h - 0.03, 0.1); tin(B, 0.17, h - 0.03, -0.1, 0.045);
      for (let i = 0; i < 3; i++) tin(B, (i - 1) * 0.15, 0.48, 0, 0.055);
      B.box('paint', PAPER, 0, 0.18, 0, w - 0.1, 0.08, d - 0.1);
      return;
    case 'lean':
      for (let i = 0; i < 3; i++) {
        const cw = w * (1 - i * 0.22), ch = h * (1 - i * 0.22), x = (i - 1) * 0.06, z0 = -0.02 - i * 0.06, lean = 0.18 * (ch / h);
        const uv = B.pic({ k: 'canvas', i: (k + i) % 12 });
        M.quad('paint', 0xd8d0c0, [-cw / 2 + x, 0, z0 + 0.03], [cw, 0, 0], [0, ch, lean]);
        M.quad(uv ? 'sign' : 'paint', uv ? 0xffffff : PAPER, [cw / 2 + x, 0, z0], [-cw, 0, 0], [0, ch, lean], uv ?? undefined);
        M.quad('paint', 0xd8d0c0, [cw / 2 + x, ch, z0 + lean], [-cw, 0, 0], [0, 0, 0.03]);
      }
      return;
    case 'dryer':
      B.legs('metal', 0x4a4e54, w, d, h, 0.03);
      for (let i = 0; i < 10; i++) {
        const y = 0.3 + i * ((h - 0.35) / 10);
        M.box('metal', 0x6a6e74, 0, y, 0, w, 0.008, d);
        if (i % 3 === k % 3) B.lie(B.pic({ k: 'print', i: (i + k) % 6 }), 0, y + 0.012, -0.05, 0.45, 0.5);
      }
      return;
    case 'rolls':
      B.lathe('metal', 0x5a5e64, [0, 0, 0], [0, 1, 0], [[0.16, 0], [0.18, 0.5], [0.17, 0.5], [0, 0.05]]);
      for (let i = 0; i < 6; i++) { const a = i * 1.05; B.tube('paint', i % 3 ? PAPER : 0xc8b088, [Math.cos(a) * 0.06, 0.1, Math.sin(a) * 0.06], [Math.cos(a) * 0.14, B.n(0.8, h), Math.sin(a) * 0.14], 0.035, 0.035, 6); }
      return;
    case 'wheel':
      for (let i = 0; i < 3; i++) { const a = i * 2.09; B.rod('metal', 0x3a3c40, [Math.cos(a) * 0.25, 0, 0.15 + Math.sin(a) * 0.25], [Math.cos(a) * 0.2, 0.3, 0.15 + Math.sin(a) * 0.2], 0.04); }
      B.cyl('paint', 0x6a6e70, 0, 0.26, 0.15, 0.27, 0.12);
      B.lathe('paint', 0xa8a49c, [0, 0.38, 0.15], [0, 1, 0], [[0.24, 0], [0.3, 0.1], [0.28, 0.1], [0, 0.03]], 16);
      B.cyl('metal', STEEL, 0, 0.41, 0.15, 0.16, 0.05);
      B.lathe('paint', 0x9a7a64, [0, 0.46, 0.15], [0, 1, 0], [[0.08, 0], [0.1, 0.08], [0.08, 0.15], [0, 0.06]]);
      B.cyl('wood', OAK, 0, 0.46, -0.36, 0.16, 0.04);
      for (let i = 0; i < 3; i++) { const a = i * 2.09; B.rod('wood', OAK, [Math.cos(a) * 0.15, 0, -0.36 + Math.sin(a) * 0.15], [Math.cos(a) * 0.1, 0.46, -0.36 + Math.sin(a) * 0.1], 0.03); }
      return;
    case 'kiln':
      B.legs('metal', BLACK, w * 0.7, d * 0.7, 0.25, 0.04);
      B.lathe('metal', 0xb0b4b8, [0, 0.25, 0], [0, 1, 0], [[0, 0], [w / 2, 0], [w / 2, h - 0.35], [w / 2 + 0.01, h - 0.35], [w / 2 + 0.01, h - 0.25], [0, h - 0.25]], 10);
      B.box('paint', 0x3a3e44, 0, 0.5, -w / 2 - 0.04, 0.25, 0.3, 0.1);
      M.quad('glow', 0xa03020, [0.05, 0.7, -w / 2 - 0.093], [-0.1, 0, 0], [0, 0.04, 0]);
      return;
    case 'lumber':
      for (const x of [-1, 1]) B.box('wood', OAK, x * (w / 2 - 0.03), 0, 0, 0.06, h, d);
      for (let j = 0; j < 3; j++) {
        M.box('wood', OAK, 0, 0.1 + j * 0.6, 0, w, 0.04, d);
        for (let i = 0; i < 6; i++) B.box('wood', B.of([0xc8a878, 0xb08a60, 0x8a6444]), B.n(-0.05, 0.05), 0.14 + j * 0.6 + Math.floor(i / 3) * 0.06, ((i % 3) - 1) * 0.13, w - 0.2 - B.r() * 0.3, 0.055, 0.11);
      }
      return;
    case 'softbox': {
      for (let i = 0; i < 3; i++) { const a = i * 2.09; B.rod('metal', BLACK, [0, 0.6, 0], [Math.cos(a) * 0.35, 0, Math.sin(a) * 0.35], 0.02); }
      B.rod('metal', BLACK, [0, 0.5, 0], [0, h - 0.35, 0], 0.025);
      const y = h - 0.35, q = 0.38, zf = -0.2, zb = 0.15;
      B.lathe('fabric', 0x1e1e20, [0, y, zb], [0, 0, -1], [[0, 0], [0.08, 0], [q * 1.2, zb - zf]], 8);
      B.lathe('glow', 0x9a968c, [0, y, zf - 0.002], [0, 0, -1], [[q * 1.15, 0], [0, 0]], 8);
      return;
    }
    case 'setwall': {
      B.box('paint', f.c ?? 0x1e2a40, 0, 0, 0, w, h, d);
      if (f.c !== undefined) { M.quad('paint', f.c, [-w / 2, 0.012, -d / 2], [w, 0, 0], [0, 0, -2.4]); return; }
      const sw = Math.min(w * 0.6, (h - 1.2) * 2);
      B.face(B.pic({ k: 'set', i: k % 2 }), 0, 0.9, -d / 2 - 0.01, sw, sw / 2);
      for (const s2 of [-1, 1]) {
        B.box('glow', 0x2a4a80, s2 * (sw / 2 + 0.15), 0.2, -d / 2 - 0.01, 0.05, h - 0.4, 0.02);
        for (let i = 0; i < 4; i++) B.box('wood', 0x8a6a4a, s2 * (sw / 2 + 0.4 + i * 0.18), 0.2, -d / 2 - 0.02, 0.1, (sw / 2 + 0.4 + i * 0.18) < w / 2 - 0.1 ? h - 0.4 : 0, 0.04);
      }
      return;
    }
    case 'roadcase':
      B.box('paint', 0x24252a, 0, 0.08, 0, w, h - 0.08, d);
      for (const y of [0.08, h - 0.03, h * 0.6]) B.box('metal', STEEL, 0, y, 0, w + 0.01, 0.032, d + 0.01);
      for (const x of [-0.25, 0.25]) B.box('metal', STEEL, x * w, h * 0.5, -d / 2 - 0.005, 0.08, 0.1, 0.01);
      for (const a of [-1, 1]) for (const b of [-1, 1]) B.ball('paint', BLACK, a * (w / 2 - 0.08), 0.05, b * (d / 2 - 0.08), 0.05);
      return;
    case 'anchor':
      B.box('gloss', 0x1e2a40, 0, 0, -0.1, w - 0.2, h - 0.05, d - 0.4);
      B.box('gloss', 0xd8d8d4, 0, h - 0.05, 0, w, 0.05, d);
      B.box('glow', 0x2a4a80, 0, 0.15, -d / 2 + 0.1 - 0.005, w - 0.3, 0.04, 0.01);
      B.face(B.pic({ k: 'set', i: k % 2 }), 0, 0.25, -d / 2 + 0.095, 1.1, 0.55);
      for (const x of [-0.6, 0.6]) B.box('paint', PAPER, x, h, 0.1, 0.3, 0.01, 0.22);
      return;
    case 'reredos': return reredos(B, w, h, d, k, f.c ?? 0x6a2430);
    case 'flowers':
      B.box('wood', 0x4a3020, 0, 0, 0, 0.36, 0.06, 0.36); B.box('wood', 0x5e3e2a, 0, 0.06, 0, 0.24, h - 0.5, 0.24); B.box('wood', 0x4a3020, 0, h - 0.46, 0, 0.36, 0.05, 0.36);
      blooms(B, 0, h - 0.41, 0, 1.05);
      return;
    case 'candles':
      B.lathe('metal', BRASS, [0, 0, 0], [0, 1, 0], [[0.16, 0], [0.05, 0.1], [0.02, 0.2], [0.02, h - 0.4], [0.07, h - 0.32], [0, h - 0.32]], 10);
      candle(B, 0, h - 0.32, 0, 0.28, 0.04);
      return;
    case 'votives':
      B.legs('metal', BLACK, w, d, 0.7);
      for (let j = 0; j < 3; j++) {
        const y = 0.7 + j * 0.12, z = (j - 1) * 0.13;
        M.box('metal', BLACK, 0, y, z, w, 0.03, 0.14);
        for (let i = 0; i < 6; i++) { const x = ((i + 0.5) / 6 - 0.5) * (w - 0.06); B.cyl('gloss', 0x8a2a24, x, y + 0.03, z, 0.035, 0.08); if ((i * 7 + j * 3) % 4) M.ball('glow', 0xffb060, x, y + 0.13, z, 0.016, 0.028, 0.016, 6); }
      }
      return;
    case 'font':
      B.lathe('stone', 0xcfc6b4, [0, 0, 0], [0, 1, 0], [[0.32, 0], [0.28, 0.12], [0.14, 0.18], [0.12, 0.68], [0.36, 0.9], [0.36, 1.0], [0.3, 1.0], [0, 0.94]], 8);
      B.cyl('gloss', 0x8aa8b8, 0, 0.96, 0, 0.28, 0.01);
      return;
    case 'pulpit': {
      B.box('wood', 0x4a3020, 0, 0, 0, w, 0.12, d);
      B.box('wood', 0x6e4a2e, 0, 0.12, -d / 2 + 0.05, w - 0.06, h - 0.2, 0.08);
      for (const s of [-1, 1]) B.box('wood', 0x6e4a2e, s * (w / 2 - 0.07), 0.12, 0, 0.08, h - 0.3, d - 0.1);
      B.box('wood', 0x4a3020, 0, h - 0.1, -0.08, w + 0.06, 0.06, d - 0.1);
      const c = f.c ?? 0x6a2430, z = -d / 2 + 0.005;
      M.quad('fabric', c, [0.2, 0.35, z], [-0.4, 0, 0], [0, h - 0.45, 0]);
      M.quad('metal', 0xc8a050, [0.2, 0.35, z - 0.004], [-0.4, 0, 0], [0, 0.05, 0]);
      if (k === 0) crossAt(B, 'metal', 0xd4ae5c, 0, 0.55, z - 0.01, Math.min(0.4, h - 0.7), 0.015);
      B.box('paint', 0xece2c8, 0, h - 0.04, -0.05, 0.4, 0.04, 0.28);
      return;
    }
    case 'pipes': {
      B.box('wood', 0x4a3020, 0, 0, 0, w, 1.0, d);
      B.box('wood', 0x2e1e14, 0, 1.0, d / 2 - 0.04, w, h - 1.0, 0.08);
      for (const s of [-1, 1]) B.box('wood', 0x5e3e2a, s * (w / 2 - 0.06), 1.0, 0, 0.12, h - 1.0, d);
      const n = Math.max(7, Math.round(w / 0.16));
      for (let i = 0; i < n; i++) {
        const t = (i + 0.5) / n, x = (t - 0.5) * (w - 0.3), r = ((w - 0.3) / n) * 0.42, l = (h - 1.3) * (0.5 + 0.5 * Math.abs(Math.cos(t * Math.PI * 2)));
        B.cyl('metal', 0xc8ccd0, x, 1.0, -0.02, r * 0.3, 0.2, r); B.cyl('metal', 0xc8ccd0, x, 1.2, -0.02, r, l);
        B.box('paint', 0x2a2a2c, x, 1.2, -0.02 - r, r, 0.05, 0.01);
      }
      return;
    }
    case 'kit':
      drum(B, [0, 0.29, -0.3], [0, 0, 1], 0.28, 0.4, 0x7a1e24);
      for (const [x, y, z, r] of [[-0.5, 0.6, 0.1, 0.18], [0.5, 0.3, 0.15, 0.2], [0.15, 0.68, -0.1, 0.15]]) { drum(B, [x, y, z], [0, 1, 0], r, 0.18, 0x7a1e24); B.rod('metal', STEEL, [x, 0, z], [x, y, z], 0.025); }
      for (const s of [-1, 1]) { B.rod('metal', STEEL, [s * 0.7, 0, -0.25], [s * 0.7, 1.1, -0.25], 0.02); B.cyl('metal', BRASS, s * 0.7, 1.1, -0.25, 0.24, 0.03, 0.04); }
      B.cyl('fabric', BLACK, 0, 0, 0.5, 0.17, 0.5);
      return;
    case 'ark': {
      const top = h - 0.5, z = -d / 2;
      B.box('wood', 0x4a3020, 0, 0, 0, w, 0.5, d); B.box('wood', 0x6e4a2e, 0, 0.5, 0.03, w - 0.1, top - 0.5, d - 0.06);
      M.box('wood', 0x4a3020, 0, top, 0, w + 0.1, 0.12, d + 0.06);
      for (const s of [-1, 1]) { arch(B, 'stone', 0xd8d0be, s * 0.17, top + 0.12, 0, 0.32, 0.38); B.box('stone', 0xc8c0ae, s * 0.17, top + 0.12, 0.04, 0.32, 0.22, 0.07); }
      for (let i = 0; i < 8; i++) B.box('fabric', shade(0x7a1e2a, i % 2 ? 1.1 : 0.9), ((i + 0.5) / 8 - 0.5) * (w - 0.4), 0.6, z + 0.02, (w - 0.4) / 8, top - 0.7, 0.03);
      B.box('metal', 0xc8a050, 0, top - 0.3, z - 0.005, w - 0.4, 0.2, 0.02);
      star(B, 0xd8b460, 0, (top + 0.4) / 2, z - 0.01, 0.2);
      B.ball('glow', 0xff9060, 0, top + 0.02, z - 0.2, 0.06, 0.08, 0.06); B.rod('metal', BRASS, [0, top + 0.1, z], [0, top + 0.1, z - 0.2], 0.02);
      return;
    }
    case 'menorah': {
      const y = h - 0.5;
      B.lathe('metal', BRASS, [0, 0, 0], [0, 1, 0], [[0.2, 0], [0.04, 0.12], [0.025, 0.2], [0.025, y + 0.3], [0, y + 0.3]], 8);
      for (let i = 1; i <= 3; i++) for (const s of [-1, 1]) {
        const r = i * 0.12, p = (j: number): V => { const a = (j / 6) * Math.PI / 2; return [s * Math.sin(a) * r, y + 0.3 - Math.cos(a) * r, 0]; };
        for (let j = 0; j < 6; j++) B.rod('metal', BRASS, p(j), p(j + 1), 0.025);
        candle(B, s * r, y + 0.3, 0, 0.14, 0.018);
      }
      candle(B, 0, y + 0.3, 0, 0.14, 0.018);
      return;
    }
    case 'cabinet': {
      const c = f.c ?? 0x1e2e4a, base = 0.6;
      B.box('wood', 0x4a3020, 0, 0, 0, w, base, d); B.box('wood', 0x4a3020, 0, h - 0.14, 0, w + 0.04, 0.14, d + 0.02);
      B.box('fabric', c, 0, base, d / 2 - 0.02, w, h - base, 0.04);
      for (const s of [-1, 1]) B.box('wood', 0x4a3020, s * (w / 2 - 0.03), base, 0, 0.06, h - base - 0.14, d);
      M.quad('glow', 0xa89878, [-w / 2 + 0.1, h - 0.143, -d / 2 + 0.06], [w - 0.2, 0, 0], [0, 0, d - 0.12]);
      const rowsN = 3, gap = (h - 0.14 - base) / rowsN, n = Math.max(2, Math.round(w / 0.42));
      for (let j = 0; j < rowsN; j++) {
        const y = base + j * gap;
        M.box('wood', 0x8a6a4a, 0, y, 0, w - 0.1, 0.025, d - 0.06);
        for (let i = 0; i < n; i++) {
          const x = ((i + 0.5) / n - 0.5) * (w - 0.14), v = (i + j * 2 + k) % 5;
          if (v === 3) B.scaled(x, y + 0.025, 0, 0.8, () => relic(B, subj, 1 + ((i + j) % 3), x, y + 0.025, 0));
          else trophy(B, x, y + 0.025, 0, Math.min(1.05, (gap - 0.06) / 0.38) * (0.7 + ((i * 3 + j) % 4) * 0.1), v === 1 ? 0xc4c8cc : 0xd8b050);
        }
      }
      return;
    }
    case 'cup': {
      B.box('wood', 0x3a2a20, 0, 0, 0, w, 0.1, d); B.box('paint', f.c ?? 0x1e2e4a, 0, 0.1, 0, w - 0.08, 0.85, d - 0.08);
      M.box('wood', 0x3a2a20, 0, 0.95, 0, w, 0.05, d);
      M.quad('metal', 0xc8a050, [0.14, 0.6, -d / 2 + 0.036], [-0.28, 0, 0], [0, 0.16, 0]);
      trophy(B, 0, 1.0, 0, (h - 1.0) / 0.42, k % 2 ? 0xc8ccd0 : 0xd8b050);
      return;
    }
    case 'golfBag': {
      const c = [0x1e3460, 0xe8e6e0, 0x2e5a3a, 0xc8602a][k % 4];
      B.box('wood', 0x3a2a20, 0, 0, 0, w, 0.08, d);
      B.lathe('fabric', c, [0, 0.08, 0], [0, 1, 0], [[0.12, 0], [0.13, 0.1], [0.12, 0.7], [0.14, 0.82], [0.14, 0.88], [0, 0.86]], 12);
      B.cyl('fabric', 0xe8703a, 0, 0.6, 0, 0.126, 0.06, 0.128);
      M.soft('fabric', shade(c, 0.8), 0, 0.2, -0.13, 0.16, 0.36, 0.08, 0.03);
      for (let i = 0; i < 7; i++) {
        const a = i * 0.9, t: V = [Math.cos(a) * 0.12, 1.12 + (i % 3) * 0.07, Math.sin(a) * 0.12];
        B.rod('metal', 0xb8bcc2, [Math.cos(a) * 0.06, 0.94, Math.sin(a) * 0.06], t, 0.014);
        if (i % 3 === 2) B.ball('fabric', [0xe8703a, 0x1e3460][i % 2], t[0], t[1], t[2], 0.06, 0.08, 0.06);
        else M.box('metal', 0xc0c4c8, t[0] + 0.03, t[1], t[2], 0.1, 0.05, 0.02);
      }
      return;
    }
    case 'green':
      B.box('wood', 0x5e3e2a, 0, 0, 0, w, 0.06, d); B.box('fabric', 0x557a44, 0, 0.06, 0, w - 0.08, 0.012, d - 0.08);
      B.cyl('paint', 0x141414, w / 2 - 0.4, 0.072, 0, 0.06, 0.003);
      B.rod('paint', 0xf0e8c0, [w / 2 - 0.4, 0.07, 0], [w / 2 - 0.4, h, 0], 0.025);
      M.quad('fabric', 0xd03a2a, [w / 2 - 0.4, h - 0.3, 0], [-0.45, 0, 0], [0, 0.3, 0]); M.quad('fabric', 0xd03a2a, [w / 2 - 0.85, h - 0.3, 0.002], [0.45, 0, 0], [0, 0.3, 0]);
      for (let i = 0; i < 3; i++) B.ball('gloss', 0xf6f6f2, -w / 2 + 0.4 + i * 0.3, 0.1, (i - 1) * 0.15, 0.03);
      return;
    case 'gear': {
      B.box('wood', 0x4a3020, 0, 0, 0, w, h, d);
      M.quad('fabric', subj === 'golf' ? 0x2a4a34 : 0x1e2e4a, [w / 2 - 0.05, 0.05, -d / 2 - 0.004], [-w + 0.1, 0, 0], [0, h - 0.1, 0]);
      const z = -d / 2 - 0.05;
      if (subj === 'golf') for (let i = 0; i < 4; i++) { const y = 0.18 + i * ((h - 0.3) / 3); club(B, [w / 2 - 0.15, y, z], [-w / 2 + 0.25 + i * 0.05, y, z], i % 2 === 0); }
      else if (subj === 'tennis') for (let i = 0; i < 3; i++) racket(B, (i - 1) * w * 0.3, 0.1, z, (h - 0.2) / 0.7, [0xa07a4a, 0xc8502a, 0xd8d8d0][i]);
      else for (let i = 0; i < 2; i++) B.face(B.pic({ k: 'jersey', i: (k + i) % 6 }), (i - 0.5) * w * 0.46, 0.08, -d / 2 - 0.01, (h - 0.16) * 0.875, h - 0.16);
      return;
    }
    case 'hopper':
      B.legs('metal', STEEL, w * 0.8, d * 0.8, 0.5, 0.02);
      B.box('metal', BLACK, 0, 0.5, 0, w, 0.03, d);
      for (let i = 0; i <= 4; i++) for (const s of [-1, 1]) { const q = (i / 4 - 0.5) * w; B.rod('metal', BLACK, [q, 0.5, (s * d) / 2], [q, h, (s * d) / 2], 0.012); B.rod('metal', BLACK, [(s * w) / 2, 0.5, q], [(s * w) / 2, h, q], 0.012); }
      for (let i = 0; i < 16; i++) B.ball('fabric', 0xd0dc40, ((i % 4) - 1.5) * 0.09, 0.6 + (i % 3) * 0.05 + (i > 11 ? 0.1 : 0), (Math.floor(i / 4) - 1.5) * 0.09, 0.045);
      racket(B, w / 2 + 0.05, 0, 0, 1, 0xc8502a, 0.25);
      return;
    case 'easel': {
      const wood = 0xb08a5a, cw = w, ch = Math.min(1.0, w * 1.15), y = 0.85, z = -0.12;
      for (const s of [-1, 1]) { B.rod('wood', wood, [s * 0.3, 0, -0.2], [s * 0.06, h, 0], 0.045); }
      B.rod('wood', wood, [0, 0, d / 2], [0, h - 0.2, 0.02], 0.04); B.rod('wood', wood, [0, 0.3, -0.15], [0, h, 0.02], 0.05);
      B.rod('wood', wood, [-0.25, 0.35, -0.16], [0.25, 0.35, -0.16], 0.04);
      M.box('wood', wood, 0, y - 0.04, z - 0.03, cw + 0.1, 0.04, 0.1);
      B.box('paint', 0xe4dccb, 0, y, z, cw, ch, 0.035);
      B.face(B.pic(f.pics?.[0] ?? { k: 'canvas', i: k % 12 }), 0, y, z - 0.021, cw, ch);
      for (const s of [-1, 1]) B.box('wood', 0xc8a878, s * (cw / 2 - 0.03), y, z + 0.025, 0.05, ch, 0.02);
      for (const q of [0, 0.5, 1]) B.box('wood', 0xc8a878, 0, y + q * (ch - 0.05), z + 0.025, cw, 0.05, 0.02);
      for (let i = 0; i < 3; i++) B.tube('gloss', PAINTS[(k + i * 2) % 9], [-0.25 + i * 0.2, y + 0.015, z - 0.055], [-0.13 + i * 0.2, y + 0.015, z - 0.055], 0.016, 0.016, 6);
      return;
    }
    case 'stack': {
      B.box('wood', OAK, 0, 0, 0, w, 0.08, d);
      const n = 5;
      for (let i = 0; i <= n; i++) B.box('wood', OAK, (i / n - 0.5) * w, 0.08, 0, 0.03, 0.9, d);
      for (let i = 0; i < n; i++) for (let j = 0; j < 2; j++) {
        const x = ((i + 0.35 + j * 0.3) / n - 0.5) * w, ch = B.n(0.7, h - 0.1);
        B.box('paint', (i + j) % 3 ? 0xe8e2d4 : PAINTS[(i + k) % 9], x, 0.08, 0, 0.035, ch, d - 0.08 - j * 0.1);
      }
      return;
    }
    case 'plotter':
      for (const s of [-1, 1]) { B.box('metal', 0x4a4e54, s * (w / 2 - 0.15), 0, 0, 0.06, 0.85, 0.08); B.box('metal', 0x4a4e54, s * (w / 2 - 0.15), 0, 0, 0.08, 0.05, d); }
      M.soft('paint', 0x3a3e44, 0, 0.85, 0, w, h - 0.85, d * 0.7, 0.05);
      B.box('paint', 0xd8d8d4, 0, h - 0.12, -d * 0.35, w - 0.3, 0.08, 0.02);
      M.quad('paint', PAPER, [w / 2 - 0.2, 0.3, -d / 2], [-w + 0.4, 0, 0], [0, 0.6, 0.12]);
      for (let i = 0; i < 2; i++) { const uv = B.pic({ k: 'graphic', i: (k + i * 2) % 6 }); if (uv) M.quad('sign', 0xffffff, [(i ? 0.05 : 0.55), 0.36, -d / 2 + 0.008], [-0.45, 0, 0], [0, 0.5, 0.1], uv); }
      return;
    case 'press': {
      B.box('paint', 0x2e3238, 0, 0, 0, w * 0.6, 0.1, d * 0.85);
      for (let i = 0; i < 3; i++) {
        const x = (i - 1) * w * 0.2, uw = w * 0.195, top = h - (i === 1 ? 0 : 0.15);
        B.box('paint', 0x9aa2a8, x, 0.1, 0, uw, top - 0.1, d * 0.9);
        for (const s of [false, true]) {
          const z = (s ? 1 : -1) * (d * 0.45 + 0.004), q = (c: number, m: Mat, y: number, a: number, b: number) => M.quad(m, c, [x + (s ? -a : a) / 2, y, z], [s ? a : -a, 0, 0], [0, b, 0]);
          q(0x3a4048, 'paint', 0.15, uw - 0.08, 0.45); q(0x1e242a, 'gloss', 0.8, uw - 0.14, 0.25); q([0x2a7aa8, 0xa83a6a, 0xc8a030][i], 'paint', 0.7, uw - 0.08, 0.05);
        }
      }
      B.box('paint', 0x2e3238, 0, h, -0.1, 0.4, 0.25, 0.04); M.quad('glow', 0x3a6a80, [0.17, h + 0.03, -0.124], [-0.34, 0, 0], [0, 0.19, 0]);
      for (const s of [-1, 1]) { B.box('metal', 0x4a4e54, s * w * 0.4, 0, 0, w * 0.18, 0.6, d * 0.75); B.box('paint', PAPER, s * w * 0.4, 0.6, 0, w * 0.15, s > 0 ? 0.25 : 0.12, d * 0.55); }
      B.lie(B.pic({ k: 'graphic', i: k % 6 }), -w * 0.4, 0.725, 0, w * 0.13, d * 0.45);
      return;
    }
    case 'cutter':
      B.box('paint', 0x4a6a5a, 0, 0, 0, w * 0.8, 0.85, d * 0.8); B.box('metal', STEEL, 0, 0.85, 0, w, 0.05, d);
      for (const s of [-1, 1]) B.box('paint', 0x4a6a5a, s * (w / 2 - 0.08), 0.9, 0.05, 0.14, 0.4, 0.3);
      B.box('paint', 0x4a6a5a, 0, 1.2, 0.05, w, 0.15, 0.3); B.box('metal', 0xc8ccd0, 0, 1.08, 0.05, w - 0.3, 0.12, 0.02);
      B.box('paint', PAPER, 0, 0.9, -0.15, 0.5, 0.06, 0.35);
      return;
    case 'reams':
      B.box('wood', 0xb89870, 0, 0, 0, w, 0.12, d);
      for (let i = 0; i < 4; i++) { const x = ((i % 2) - 0.5) * w * 0.48, z = ((i >> 1) - 0.5) * d * 0.48, t = B.n(0.3, h - 0.15); B.box('paint', PAPER, x, 0.12, z, w * 0.45, t, d * 0.45); for (let y = 0.2; y < t + 0.1; y += 0.12) B.box('paint', [0x3a6aa0, 0xc8a040, 0x5a9a6a, 0xb85a4a][i], x, y, z, w * 0.455, 0.05, d * 0.455); }
      return;
    default: { const never: never = s; return never; }
  }
}
