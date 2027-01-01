import { leaf, lib, shade, solid, type Kit, type P2, type Surf, type V3 } from '../../kit.ts';
import { MULCH, plant, type Plant } from './plants.ts';

export const CONCRETE = lib('concrete', 0xa39d91);
export const BRICK = lib('brick_red', 0x84503e);
export const TAN_BRICK = lib('brick_red', 0x9c8468);
export const STONE = lib('concrete', 0xc8bda6);
export const IRON = solid(0x1d1f20, { rough: 0.45, metal: 0.5 });
export const BRONZE = solid(0x3a3029, { rough: 0.4, metal: 0.5 });
const LAMP = solid(0xffd9a0, { glow: 3, rough: 0.3 });

export function pickets(k: Kit, x0: number, x1: number, y: number, h: number, surf: Surf = IRON, finial = true) {
  const bar = (yy: number, t: number, d: number) => k.box(surf, x0, y + yy - t / 2, -d / 2, x1, y + yy + t / 2, d / 2, 0);
  bar(h - 0.2, 0.04, 0.045);
  if (!k.near) { bar(0.12, 0.06, 0.05); for (let x = x0 + 0.3; x < x1; x += 0.6) k.box(surf, x - 0.04, y + 0.1, -0.01, x + 0.04, y + h, 0.01, 0, 'btlr'); return; }
  bar(0.12, 0.04, 0.045);
  bar(h - 0.08, 0.03, 0.035);
  const n = Math.max(2, Math.round((x1 - x0) / 0.135));
  for (let i = 0; i < n; i++) {
    const x = x0 + ((i + 0.5) / n) * (x1 - x0), t = finial ? h : h - 0.08;
    k.box(surf, x - 0.01, y + 0.06, -0.01, x + 0.01, y + t, 0.01, 0, 'bt');
    if (finial && i % 2 === 0) {
      const q = 0.022, b = y + t - 0.02;
      const c: V3[] = [[x - q, b, -q], [x + q, b, -q], [x + q, b, q], [x - q, b, q]];
      for (let f = 0; f < 4; f++) { const A = c[f], B = c[(f + 1) % 4]; k.face(surf, [A, B, [x, b + 0.07, 0]], { toward: [(A[0] + B[0]) / 2 - x, 0.5, (A[2] + B[2]) / 2] }); }
    }
  }
}

export function post(k: Kit, x: number, y: number, h: number, surf: Surf = IRON) {
  k.cbox(surf, x, y - 0.2, 0, 0.075, h + 0.26, 0.075, 0.008, 'b');
  k.detail(() => { k.cbox(surf, x, y + h + 0.06, 0, 0.1, 0.03, 0.1, 0.005); k.ball(surf, x, y + h + 0.13, 0, 0.045, 8, 0.8); });
}

export function pier(k: Kit, x: number, y: number, z: number, w: number, h: number, body: Surf = BRICK, light = false) {
  k.cbox(shade(body, 0.85), x, y - 0.3, z, w + 0.08, 0.62, w + 0.08, 0.02);
  k.cbox(STONE, x, y + 0.32, z, w + 0.1, 0.08, w + 0.1, 0.02, 'b');
  k.cbox(body, x, y + 0.4, z, w, h - 0.4, w, 0.015, 'bt');
  if (h > 1.5) k.detail(() => {
    for (let i = 0; i < 4; i++) k.at(x, y, z, (i * Math.PI) / 2, () => {
      const f = -w / 2;
      k.box(shade(body, 1.12), -w * 0.32, 0.7, f - 0.03, w * 0.32, 0.78, f, 0.01, 'k');
      k.box(shade(body, 1.12), -w * 0.32, h - 0.42, f - 0.03, w * 0.32, h - 0.34, f, 0.01, 'k');
      for (const s of [-1, 1]) k.box(shade(body, 1.12), s * w * 0.32, 0.78, f - 0.03, s * (w * 0.32 - 0.08), h - 0.42, f, 0.01, 'kbt');
      k.at(0, (h + 0.36) / 2, f - 0.015, 0, () => k.rot(0, 0, 0, 0, 0, Math.PI / 4, () => k.cbox(STONE, 0, -w * 0.13, 0, w * 0.26, w * 0.26, 0.05, 0.01, 'k')));
    });
  });
  k.cbox(shade(body, 0.8), x, y + h - 0.16, z, w + 0.05, 0.08, w + 0.05, 0.01);
  k.cbox(STONE, x, y + h, z, w + 0.08, 0.07, w + 0.08, 0.015);
  k.cbox(STONE, x, y + h + 0.07, z, w + 0.18, 0.09, w + 0.18, 0.025);
  const a = w / 2 + 0.07, b = w * 0.28, y0 = y + h + 0.16, y1 = y0 + 0.12;
  const lo: V3[] = [[-a, y0, -a], [a, y0, -a], [a, y0, a], [-a, y0, a]], hi: V3[] = [[-b, y1, -b], [b, y1, -b], [b, y1, b], [-b, y1, b]];
  k.at(x, 0, z, 0, () => {
    for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; k.face(STONE, [lo[i], lo[j], hi[j], hi[i]], { toward: [lo[i][0] + lo[j][0], 1, lo[i][2] + lo[j][2]] }); }
    k.face(STONE, hi, { toward: [0, 1, 0] });
  });
  if (light) lantern(k, x, y1, z);
}

export function lantern(k: Kit, x: number, y: number, z: number) {
  k.lathe(IRON, x, y, z, k.pick<P2[]>([[0.16, 0], [0.16, 0.04], [0.07, 0.1], [0.05, 0.22], [0.14, 0.3], [0, 0.3]], [[0.12, 0], [0.12, 0.3], [0, 0.3]]), 12);
  k.cyl(LAMP, x, y + 0.3, z, 0.11, 0.34, { top: 0.15, seg: 8 });
  k.detail(() => { for (let i = 0; i < 4; i++) { const a = i * 1.5708 + 0.78, c = Math.cos(a), s = Math.sin(a); k.rod(IRON, [x + c * 0.125, y + 0.3, z + s * 0.125], [x + c * 0.165, y + 0.64, z + s * 0.165], 0.012, 4); } });
  k.lathe(IRON, x, y + 0.64, z, k.pick<P2[]>([[0.2, 0], [0.2, 0.03], [0.06, 0.16], [0.03, 0.18], [0.04, 0.22], [0, 0.28]], [[0.2, 0], [0.03, 0.18], [0, 0.25]]), 12);
}

export function wall(k: Kit, len: number, h: number, t = 0.36, body: Surf = BRICK, y = 0, o: { soldier?: boolean; z?: number } = {}) {
  const z = o.z ?? 0, L = len / 2;
  k.cbox(shade(body, 0.88), 0, y - 0.35, z, len, 0.35 + 0.14, t + 0.05, 0.01);
  k.cbox(body, 0, y + 0.14, z, len, h - 0.14, t, 0.01, 'bt');
  const top = y + h, c = t + 0.1;
  if (!k.near) return k.cbox(STONE, 0, top, z, len + 0.06, 0.1, c);
  if (o.soldier !== false) {
    const n = Math.floor(len / 0.075), deep = shade(body, 0.72);
    k.cbox(deep, 0, top - 0.21, z, len, 0.21, t + 0.004, 0, 'bt');
    for (let i = 0; i < n; i++) {
      const x = -L + ((i + 0.5) / n) * len, s = shade(body, 0.85 + k.vary() * 0.4), w = len / n / 2 - 0.006;
      for (const f of [-1, 1]) {
        const zf = z + f * (t / 2 + 0.022 + k.vary() * 0.006);
        k.box(s, x - w, top - 0.205, zf, x + w, top - 0.005, z + f * (t / 2), 0, f < 0 ? 'kt' : 'ft');
      }
    }
  }
  const m = Math.max(1, Math.round(len / 1.1));
  for (let i = 0; i < m; i++) {
    const x0 = -L - 0.03 + ((len + 0.06) * i) / m, x1 = -L - 0.03 + ((len + 0.06) * (i + 1)) / m - (i < m - 1 ? 0.012 : 0);
    k.box(shade(STONE, 0.93 + k.vary() * 0.1), x0, top, z - c / 2, x1, top + 0.1, z + c / 2, 0.025);
  }
}

export function uplight(k: Kit, x: number, y: number, z: number, yaw = 0) {
  k.detail(() => k.at(x, y, z, yaw, () => {
    k.cyl(BRONZE, 0, -0.05, 0, 0.015, 0.2, { seg: 6 });
    k.rot(0, 0.17, 0, 0.7, 0, 0, () => { k.cyl(BRONZE, 0, -0.07, 0, 0.055, 0.14, { seg: 10, caps: true }); k.cyl(LAMP, 0, 0.07, 0, 0.043, 0.005, { seg: 10 }); });
  }));
}

export function urn(k: Kit, x: number, y: number, z: number, s = 1, body: Surf = STONE, fill: Plant = 'floss') {
  k.scaled(x, y, z, s, () => {
    k.cbox(body, 0, -0.2, 0, 0.56, 0.32, 0.56, 0.02);
    k.lathe(body, 0, 0.12, 0, k.pick<P2[]>(
      [[0.24, 0], [0.24, 0.07], [0.17, 0.12], [0.11, 0.24], [0.12, 0.36], [0.2, 0.42], [0.34, 0.54], [0.42, 0.7], [0.43, 0.8], [0.48, 0.82], [0.48, 0.9], [0.4, 0.9], [0.38, 0.82]],
      [[0.2, 0], [0.12, 0.3], [0.4, 0.65], [0.47, 0.9], [0, 0.85]]), 20);
    k.cyl(MULCH, 0, 0.9, 0, 0.39, 0.07, { seg: 16 });
  });
  plant(k, fill, x, y + 0.92 * s, z, (fill === 'floss' ? 0.45 : 0.8) * s);
}

export function parkSign(k: Kit, text: string) {
  const wood = solid(0x5b4636, { rough: 0.9 }), panel = solid(0x3e3129, { rough: 0.8 });
  for (const x of [-1.15, 1.15]) {
    k.cbox(wood, x, -0.8, 0, 0.15, 2.95, 0.15, 0.015);
    k.prism(shade(wood, 0.9), [[x - 0.06, -0.06], [x + 0.06, -0.06], [x + 0.06, 0.06], [x - 0.06, 0.06]], 2.15, 2.18);
  }
  for (const y of [1.12, 1.92]) k.cbox(wood, 0, y, 0, 2.2, 0.1, 0.09, 0.01);
  k.cbox(panel, 0, 1.22, 0, 2.12, 0.7, 0.05, 0.01);
  const spec = { text, fg: 0xe9e2d2, bg: 0x3e3129, font: 'condensed' as const };
  k.detail(() => { k.label(spec, 0, 1.57, -0.03, 1.9, 0.5); k.label(spec, 0, 1.57, 0.03, 1.9, 0.5, true); });
}

export function mast(k: Kit) {
  const white = solid(0xe6e4de, { rough: 0.35, metal: 0.2 });
  k.cbox(STONE, 0, -0.3, 0, 0.9, 0.55, 0.9, 0.03);
  k.lathe(white, 0, 0.25, 0, [[0.2, 0], [0.2, 0.12], [0.13, 0.25], [0.12, 6], [0.06, 14], [0.08, 14.05], [0, 14.1]], 12);
  k.ball(solid(0xc9a34a, { metal: 0.8, rough: 0.3 }), 0, 14.45, 0, 0.13, 10);
  k.tube(white, [[-2, 9.2, 0], [0, 9.2, 0], [2, 9.2, 0]], [0.035, 0.06, 0.035], { seg: 8 });
  k.cbox(white, 0, 9.05, 0, 0.32, 0.3, 0.32, 0.02);
  k.detail(() => {
    for (const s of [-1, 1]) {
      k.rod(white, [s * 1.5, 9.2, 0], [0, 10.4, 0], 0.012, 4);
      k.rod(solid(0xcfcac0), [s * 0.2, 1.3, -0.12], [s * 0.05, 14, -0.07], 0.006, 4);
    }
  });
  flag(k, [0.08, 13.9, 0], 2.6, 1.5, true);
  for (const s of [-1, 1]) flag(k, [s * 1.9, 9.15, 0], 1.5, 0.9, false, s);
}

function flag(k: Kit, at: V3, w: number, h: number, stripes: boolean, dir = 1) {
  const rows = stripes && k.near ? 13 : 2, cols = k.pick(10, 3), ph = at[0] + at[1];
  const P = (i: number, j: number): V3 => {
    const u = i / cols, v = j / rows;
    return [at[0] + dir * u * w * (dir < 0 ? 1 : 0.95) + 0.1 * u, at[1] - h + v * h - u * 0.25, at[2] + Math.sin(u * 7 + ph + v) * 0.14 * u + 0.1 * u];
  };
  for (let j = 0; j < rows; j++) {
    const g = [0, 1].map((d) => Array.from({ length: cols + 1 }, (_, i) => P(i, j + d)));
    const c = !stripes ? 0x23406e : !k.near ? 0xa8565a : j % 2 ? 0xe8e6e0 : 0xa8262e;
    if (stripes && k.near && j >= 6) {
      k.grid(leaf(0x2a3358), g.map((r) => r.slice(0, 5)));
      k.grid(leaf(c), g.map((r) => r.slice(4)));
    } else k.grid(leaf(c), g);
  }
}
