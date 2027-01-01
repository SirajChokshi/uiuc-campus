import { shade, solid, type Kit, type P2, type Surf, type V3 } from '../../kit.ts';
import { ribbon, type Cut } from './ground.ts';
import { BRICK, BRONZE, STONE, pier, uplight, urn, wall } from './pieces.ts';
import { MULCH, plant, type Plant } from './plants.ts';

export type Gy = (x: number, z: number) => number;
const flat: Gy = () => 0;

export function mound(k: Kit, rx: number, rz: number, G: Gy = flat, o: { cover?: Surf; kerb?: Surf; h?: number; wobble?: number } = {}): Gy {
  const cover = o.cover ?? MULCH, h = o.h ?? 0.1, wob = k.rng() * 6, n = k.pick(rx > 3 ? 40 : 28, 14);
  const A = (i: number) => (-(i % n) / n) * Math.PI * 2;
  const X = (i: number, f: number): P2 => { const a = A(i), q = o.kerb ? 1 : 1 + (o.wobble ?? 0.08) * (Math.sin(a * 3 + wob) * 0.7 + Math.sin(a * 5 + wob * 2) * 0.3); return [Math.cos(a) * rx * f * q, Math.sin(a) * rz * f * q]; };
  const loop = (f: number, y: (x: number, z: number) => number): V3[] => Array.from({ length: n + 1 }, (_, i) => { const [x, z] = X(i, f); return [x, y(x, z), z]; });
  const side = loop(1, flat).map((p): V3 => [p[0] / (rx * rx), 0, p[2] / (rz * rz)]), up = side.map((): V3 => [0, 1, 0]);
  let soil: Gy;
  if (o.kerb) {
    let top = -9, low = 9;
    for (let i = 0; i < 12; i++) { const g = G(Math.cos(i / 1.91) * rx, Math.sin(i / 1.91) * rz); top = Math.max(top, g); low = Math.min(low, g); }
    top += h;
    const lv = (d: number) => () => top + d, o2 = 1 + 0.05 / Math.min(rx, rz), inner = 1 - 0.26 / Math.min(rx, rz);
    k.grid(o.kerb, [loop(1, () => low - 0.3), loop(1, lv(-0.1))], { normals: [side, side] });
    k.grid(STONE, [loop(1, lv(-0.1)), loop(o2, lv(-0.1))]);
    k.grid(STONE, [loop(o2, lv(-0.1)), loop(o2, lv(0))], { normals: [side, side] });
    k.grid(STONE, [loop(o2, lv(0)), loop(o2 - 0.02 / rx, lv(0.025)), loop(inner, lv(0.025))], { normals: [up, up, up] });
    soil = (x, z) => top + 0.03 + 0.06 * (1 - Math.min(1, Math.hypot(x / rx, z / rz)));
    k.grid(cover, [loop(inner, lv(0.03)), loop(inner * 0.6, soil), loop(0.01, soil)], { normals: [up, up, up] });
  } else {
    soil = (x, z) => { const r = Math.min(1, Math.hypot(x / rx, z / rz)); return G(x, z) + h * Math.min(1.2, (1 - r) * 6 + 0.2); };
    k.grid(cover, [loop(1.04, (x, z) => G(x, z) - 0.06), loop(0.9, soil), loop(0.6, soil), loop(0.3, soil), loop(0.01, soil)], { normals: [up, up, up, up, up] });
  }
  return soil;
}

export function sow(k: Kit, G: Gy, p: Plant, x: number, z: number, h: number, sx = 1) { plant(k, p, x, G(x, z), z, h * (0.9 + k.rng() * 0.2), undefined, sx, sx); }

export function ring(k: Kit, G: Gy, rx: number, rz: number, kinds: [Plant, number][], o: { run?: number; gap?: number; arc?: P2 } = {}) {
  const [a0, a1] = o.arc ?? [0, Math.PI * 2], len = ((a1 - a0) / 2) * (rx + rz), n = Math.max(2, Math.round(len / ((o.gap ?? 0.62) * (k.near ? 1 : 1.8))));
  const run = Math.max(1, Math.round((o.run ?? 3) * (k.near ? 1 : 0.55)));
  for (let i = 0; i < n; i++) {
    const a = a0 + ((i + 0.5 + (k.rng() - 0.5) * 0.5) / n) * (a1 - a0), [p, h] = kinds[Math.floor(i / run) % kinds.length], j = (k.rng() - 0.5) * 0.28;
    sow(k, G, p, Math.cos(a) * (rx + j), Math.sin(a) * (rz + j), h);
  }
}
const FRONT = (pad = 0.1): P2 => [Math.PI * (1 + pad), Math.PI * (2 - pad)], BACK = (pad = 0.1): P2 => [Math.PI * pad, Math.PI * (1 - pad)];

const SLATE = 0x24292c, IVORY = 0xece2c8;
function plaque(k: Kit, text: string, y: number, z: number, w: number, h: number, back: boolean, bg = SLATE) {
  const s = back ? 1 : -1, hide = back ? 'f' : 'k';
  k.cbox(STONE, 0, y - h / 2 - 0.12, z + s * 0.02, w + 0.24, h + 0.24, 0.06, 0.02, hide);
  k.cbox(solid(bg, { rough: 0.45, metal: 0.3 }), 0, y - h / 2, z + s * 0.05, w, h, 0.03, 0.01, hide);
  k.detail(() => k.label({ text, fg: IVORY, bg, font: 'serif', glow: 0.45 }, 0, y, z + s * 0.07, w * 0.94, h * 0.88, back));
}

export function gateway(k: Kit, G: Gy, text: string, body: Surf = BRICK, bg = SLATE) {
  let M: Gy = G;
  k.at(0, 0, -0.5, 0, () => { M = mound(k, 4.5, 2.5, (x, z) => G(x, z - 0.5), { h: 0.12, wobble: 0.06 }); });
  const S: Gy = (x, z) => M(x, z + 0.5), y = Math.max(G(-1.8, 0.3), G(1.8, 0.3)) * 0.7 + 0.1;
  k.cbox(shade(body, 0.85), 0, -1, 0.3, 3.6, 1 + y, 0.52, 0);
  wall(k, 3.6, 1.6, 0.5, body, y, { z: 0.3 });
  k.cbox(STONE, 0, y + 1.7, 0.3, 3.1, 0.07, 0.48, 0.02);
  k.cbox(body, 0, y + 1.77, 0.3, 2.2, 0.22, 0.4, 0.01, 'bt');
  k.cbox(STONE, 0, y + 1.99, 0.3, 2.4, 0.1, 0.5, 0.03);
  for (const back of [false, true]) {
    plaque(k, text, y + 0.95, back ? 0.55 : 0.05, 2.9, 0.8, back, bg);
    k.rot(0, y + 1.88, back ? 0.51 : 0.09, 0, 0, Math.PI / 4, () => k.cbox(STONE, 0, -0.07, 0, 0.14, 0.14, 0.04, 0.005));
  }
  for (const s of [-1, 1]) {
    k.cbox(shade(body, 0.85), s * 2.15, y - 1, 0.3, 0.86, 1, 0.86, 0);
    pier(k, s * 2.15, y, 0.3, 0.8, 2.4, body, true);
    const wy = G(s * 3.1, -0.05);
    k.at(s * 3.1, wy, -0.05, s * 0.5, () => { k.cbox(shade(body, 0.85), 0, -0.8, 0, 1.5, 0.8, 0.42, 0); wall(k, 1.5, 0.6, 0.4, body); k.cbox(shade(body, 0.85), s * 0.85, -0.8, 0, 0.66, 0.8, 0.66, 0); pier(k, s * 0.85, 0, 0, 0.6, 0.95, body); });
    sow(k, S, 'yew', s * 3.25, 0.75, 1.05);
    sow(k, S, 'spirea', s * 2.3, -0.55, 0.62);
    sow(k, S, 'box', s * 1.5, -0.75, 0.5);
    uplight(k, s * 0.8, S(s * 0.8, -0.5), -0.5);
  }
  ring(k, S, 2.6, 1.15, [['reed', 1.5], ['fountain', 1.0]], { arc: BACK(0.12), gap: 0.7, run: 4 });
  k.at(0, 0, -0.4, 0, () => {
    const T: Gy = (x, z) => S(x, z - 0.4);
    ring(k, T, 1.9, 0.75, [['floss', 0.46]], { arc: FRONT(0.1), gap: 0.5 });
    ring(k, T, 2.9, 1.4, [['blue', 0.66], ['cone', 0.62], ['fountain', 0.7]], { arc: FRONT(0.12), gap: 0.6, run: 4 });
    ring(k, T, 3.9, 2.1, [['floss', 0.5], ['cone', 0.58], ['floss', 0.46], ['blue', 0.6]], { arc: FRONT(0.03), gap: 0.56, run: 5 });
  });
}

export function totem(k: Kit, G: Gy, head: string, bands: string[], rear: string[]) {
  const S = mound(k, 2.0, 1.4, G, { h: 0.12, wobble: 0.12 }), y = -0.35;
  k.cbox(BRICK, 0, y - 0.4, 0, 1.5, 1.35, 0.62, 0.02);
  k.cbox(shade(BRICK, 0.85), 0, y - 0.4, 0, 1.6, 0.95, 0.72, 0.02);
  k.cbox(STONE, 0, y + 0.95, 0, 1.62, 0.12, 0.74, 0.03);
  k.cbox(BRONZE, 0, y + 1.07, 0, 1.2, 2.3, 0.3, 0.03, 'b');
  for (const s of [-1, 1]) k.cbox(solid(0x4f4236, { metal: 0.6, rough: 0.35 }), s * 0.62, y + 1.07, 0, 0.08, 2.42, 0.36, 0.015);
  k.cbox(BRONZE, 0, y + 3.37, 0, 1.36, 0.14, 0.4, 0.02);
  for (const back of [false, true]) {
    const z = back ? 0.155 : -0.155;
    k.detail(() => k.label({ text: head, fg: IVORY, bg: 0x1f3a4d, font: 'serif', glow: 0.8 }, 0, y + 3.02, z, 1.1, 0.5, back));
    k.detail(() => (back ? rear : bands).forEach((t, i) => k.label({ text: t, fg: 0xf2f0ea, bg: 0x2d2a27, font: 'sans', glow: 0.7 }, 0, y + 2.55 - i * 0.36, z, 1.1, 0.3, back)));
  }
  for (const s of [-1, 1]) { sow(k, S, 'box', s * 1.15, 0.05, 0.6); sow(k, S, 'reed', s * 1.3, 0.45, 1.2); }
  ring(k, S, 1.6, 0.9, [['floss', 0.5], ['blue', 0.64]], { run: 3, gap: 0.5, arc: FRONT(-0.02) });
  ring(k, S, 1.6, 0.9, [['cone', 0.58], ['floss', 0.46]], { run: 3, gap: 0.52, arc: BACK(0.02) });
}

export function seatGarden(k: Kit, G: Gy, r: number, body: Surf) {
  const n = k.pick(16, 7), cuts: Cut[] = [], bed: Cut[] = [], back: number[] = [];
  const W = (a: number, d: number): P2 => [Math.cos(a) * d, r * 0.55 - Math.sin(a) * d * 0.75];
  let top = -9;
  for (let i = 0; i <= 6; i++) top = Math.max(top, G(...W(Math.PI * (0.15 + (0.7 * i) / 6), r)));
  top -= 0.2;
  for (let i = 0; i <= n; i++) {
    const t = i / n, a = Math.PI * (0.15 + 0.7 * t), [x, z] = W(a, r), [nx, nz] = [-Math.cos(a), Math.sin(a) * 0.75], l = Math.hypot(nx, nz);
    const g = Math.max(G(x, z), top - 0.12), dep = 1.3 + 0.8 * Math.sin(t * Math.PI), fall = G(x + (nx / l) * (dep + 0.4), z + (nz / l) * (dep + 0.4)) - g;
    const c = { x, z, nx: nx / l, nz: nz / l, hw: 0.24, y: g, u: i };
    cuts.push(c);
    bed.push({ ...c, x: x + (c.nx * dep) / 2 + c.nx * 0.15, z: z + (c.nz * dep) / 2 + c.nz * 0.15, hw: dep / 2 });
    back.push(fall - 0.2);
  }
  ribbon(k, shade(body, 0.85), cuts, [[-1, 0.01, -1], [-1, 0.01, 0.12], [1, 0.01, 0.12], [1, 0.01, -1]], [true, true]);
  ribbon(k, body, cuts, [[-1, 0.05, 0.1], [-1, 0.05, 0.52], [1, 0.05, 0.52], [1, 0.05, 0.1]], [true, true]);
  const cope: [number, number, number][] = [[-1, 0, 0.52], [-1, -0.03, 0.54], [-1, -0.03, 0.62], [-1, 0.01, 0.65], [1, 0.01, 0.65], [1, -0.03, 0.62], [1, -0.03, 0.54], [1, 0, 0.52]];
  if (k.near) for (let i = 1; i <= n; i++) {
    const a = cuts[i - 1], b = cuts[i], m = (t: number): Cut => ({ ...a, x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, y: a.y + (b.y - a.y) * t, nx: a.nx + (b.nx - a.nx) * t, nz: a.nz + (b.nz - a.nz) * t });
    ribbon(k, shade(STONE, 0.92 + k.vary() * 0.12), [m(0.01), m(0.99)], cope, [true, true]);
  } else ribbon(k, STONE, cuts, cope, [true, true]);
  const edgeY = (i: number, f: number) => (f < 0 ? 0.5 + 0.12 * Math.min(1, (f + 1) / 0.8) : 0.62 + (Math.min(0.3, back[i]) - 0.62) * f);
  const grid = bed.map((c, i) => [-1, -0.2, 0.4, 1.15].map((f): V3 => [c.x + c.nx * f * c.hw, c.y + edgeY(i, Math.min(1, f)), c.z + c.nz * f * c.hw]));
  k.grid(MULCH, grid, { flip: true });
  for (const [i, s] of [[0, -1], [n, 1]]) { const q = grid[i], o = grid[i + (s < 0 ? 1 : -1)][0]; k.face(MULCH, [...q, [q[3][0], q[3][1] - 1, q[3][2]], [q[0][0], q[0][1] - 1.5, q[0][2]]], { toward: [q[0][0] - o[0], 0, q[0][2] - o[2]] }); }
  for (const c of [cuts[0], cuts[n]]) k.at(c.x, c.y, c.z, Math.atan2(c.nx, c.nz), () => { k.cbox(shade(body, 0.85), 0, -1, 0, 0.76, 1, 0.76, 0); pier(k, 0, 0, 0, 0.7, 1.2, body, true); });
  const row = (f: number, kinds: [Plant, number][], gap: number, run: number) => {
    const m = Math.round((r * 2.4) / (gap * (k.near ? 1 : 1.8)));
    for (let i = 0; i < m; i++) {
      const q = ((i + 0.5) / m) * 0.94 + 0.03, c = bed[Math.min(n, Math.round(q * n))], t = 0.15 + 0.7 * q, [x, z] = W(Math.PI * t, r), d = c.hw + 0.15 + f * c.hw + (k.rng() - 0.5) * 0.15;
      const [p, h] = kinds[Math.floor(i / run) % kinds.length];
      plant(k, p, x + c.nx * d, c.y + edgeY(bed.indexOf(c), f) - 0.04, z + c.nz * d, h * (0.9 + k.rng() * 0.2));
    }
  };
  row(-0.68, [['floss', 0.48], ['cone', 0.6]], 0.55, 4);
  row(-0.15, [['spirea', 0.65], ['box', 0.6]], 1.05, 2);
  row(0.3, [['reed', 1.55], ['reed', 1.7]], 0.65, 3);
  const fy = cuts[n >> 1].y, fz = r * 0.32 - 0.45;
  k.cbox(body, 0, fy - 1, fz, 1.0, 1.75, 1.0, 0.02); k.cbox(STONE, 0, fy + 0.75, fz, 1.12, 0.1, 1.12, 0.02); urn(k, 0, fy + 0.85, fz, 1.5);
}

export function blades(k: Kit, G: Gy) {
  const S = mound(k, 2.4, 2.4, G, { kerb: BRICK, h: 0.25 }), y = S(0, 0), patina = solid(0x4f8c84, { rough: 0.45, metal: 0.5 });
  k.lathe(STONE, 0, y - 0.2, 0, [[1.05, 0], [1.05, 0.5], [1.0, 0.55], [0.75, 0.55], [0.75, 0.75], [0, 0.75]], 28);
  const N = k.pick(18, 6);
  for (let b = 0; b < 5; b++) k.at(0, y + 0.5, 0, b * 2.4 + 0.4, () => {
    const H = [4.6, 3.9, 3.4, 2.8, 2.3][b], rows: V3[][] = [];
    for (let i = 0; i <= N; i++) {
      const t = i / N, o = 0.15 + (b % 2) * 0.2 + (1.0 + b * 0.15) * t * t, w = 0.5 * Math.sin(Math.PI * (0.15 + 0.85 * t)) + 0.008, tw = 1.5708 + t * 1.1;
      const c = Math.cos(tw) * w, s = Math.sin(tw) * w, th = 0.05 / w + 0.02;
      rows.push([[o - c, H * t, -s], [o + s * th, H * t, -c * th], [o + c, H * t, s], [o - s * th, H * t, c * th]]);
    }
    for (let f = 0; f < 4; f++) {
      const e = (f + 1) % 4;
      k.grid(shade(patina, 0.8 + (f % 2) * 0.25 + b * 0.03), rows.map((q) => [q[f], q[e]]));
    }
  });
  ring(k, S, 1.4, 1.4, [['reed', 1.3], ['fountain', 0.9]], { gap: 0.8, run: 2 });
  ring(k, S, 1.9, 1.9, [['floss', 0.45], ['blue', 0.6], ['cone', 0.55]], { gap: 0.58, run: 3 });
  for (let i = 0; i < 3; i++) uplight(k, Math.cos(i * 2.1 + 0.5) * 1.2, y, Math.sin(i * 2.1 + 0.5) * 1.2, -(i * 2.1 + 0.5) - 1.5708);
}
