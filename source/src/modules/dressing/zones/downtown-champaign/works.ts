import { shade, solid, type Kit, type P2, type Picture, type V3 } from '../../kit.ts';
import { CLOCK } from './art.ts';
import { ALU, bar, BRASS, BRICK, BULB, CEDAR, IRON, LIME, STONE, STONE_DARK, TIMBER } from './pieces.ts';

const TAU = Math.PI * 2;
function flutes(k: Kit, s: typeof IRON, y0: number, y1: number, r0: number, r1: number, n = 16) {
  k.lathe(s, 0, y0, 0, [[r0 * 0.94, 0], [r1 * 0.94, y1 - y0]], 16);
  k.detail(() => { for (let i = 0; i < n; i++) { const a = (i / n) * TAU, c = Math.cos(a), d = Math.sin(a); k.tube(s, [[c * r0 * 0.92, y0, d * r0 * 0.92], [c * r1 * 0.92, y1, d * r1 * 0.92]], [(r0 * 0.8 * Math.PI) / n, (r1 * 0.8 * Math.PI) / n], { seg: 4, caps: false }); } });
}

export function streetClock(k: Kit) {
  k.cbox(STONE, 0, -0.4, 0, 0.72, 0.58, 0.72, 0.04);
  k.cbox(IRON, 0, 0.18, 0, 0.56, 0.22, 0.56, 0.03);
  k.cbox(IRON, 0, 0.4, 0, 0.5, 0.08, 0.5, 0.03);
  k.cbox(IRON, 0, 0.48, 0, 0.44, 1.05, 0.44, 0.03);
  k.cbox(IRON, 0, 1.53, 0, 0.52, 0.08, 0.52, 0.025);
  k.cbox(IRON, 0, 1.61, 0, 0.46, 0.14, 0.46, 0.04);
  k.detail(() => { for (let i = 0; i < 4; i++) k.at(0, 0, 0, (i * Math.PI) / 2, () => {
    k.cbox(shade(IRON, 1.3), 0, 0.62, -0.225, 0.28, 0.76, 0.02, 0.008); k.cbox(shade(IRON, 0.7), 0, 0.68, -0.235, 0.2, 0.64, 0.01, 0);
    k.rot(0, 1.0, -0.24, 0, 0, Math.PI / 4, () => k.cbox(shade(IRON, 1.4), 0, -0.05, 0, 0.1, 0.1, 0.02, 0.005));
  }); });
  k.lathe(IRON, 0, 1.74, 0, [[0.21, 0], [0.21, 0.05], [0.17, 0.1], [0.17, 0.16], [0.14, 0.2]], 18);
  flutes(k, IRON, 1.92, 4.0, 0.135, 0.1);
  k.lathe(IRON, 0, 3.98, 0, [[0.1, 0], [0.13, 0.03], [0.13, 0.08], [0.11, 0.1], [0.12, 0.14]], 16);
  k.cbox(IRON, 0, 4.1, 0, 0.3, 0.22, 0.28, 0.03);
  k.cbox(IRON, 0, 4.3, 0, 0.4, 0.1, 0.3, 0.03);
  k.rot(0, 4.85, 0, Math.PI / 2, 0, 0, () => k.lathe(IRON, 0, -0.17, 0, [[0.44, 0], [0.5, 0], [0.53, 0.03], [0.53, 0.07], [0.5, 0.09], [0.5, 0.25], [0.53, 0.27], [0.53, 0.31], [0.5, 0.34], [0.44, 0.34], [0.44, 0]], 32));
  for (const z of [-0.13, 0.13]) {
    k.rot(0, 4.85, z * 0.9, (z > 0 ? 1 : -1) * Math.PI / 2, 0, 0, () => k.cyl(IRON, 0, -0.05, 0, 0.445, 0.05, { seg: 24 }));
    k.picture(CLOCK, 0, 4.85, z * 0.95, 0.9, 0.9, z > 0);
  }
  k.lathe(IRON, 0, 5.34, 0, [[0.08, 0], [0.05, 0.05], [0.07, 0.1], [0.03, 0.17], [0, 0.26]], 10);
}

export function banner(k: Kit, art: Picture, y: number, w: number, h: number) {
  const x0 = 0.16;
  for (const yy of [y, y + h]) {
    k.rod(IRON, [0.05, yy, 0], [x0 + w + 0.05, yy, 0], 0.014, 5);
    k.detail(() => { k.cyl(ALU, 0, yy - 0.03, 0, 0.085, 0.06, { seg: 10, caps: false }); k.ball(IRON, x0 + w + 0.06, yy, 0, 0.025, 6); });
  }
  k.picture(art, x0 + w / 2, y + h / 2, -0.004, w, h);
  k.picture(art, x0 + w / 2, y + h / 2, 0.004, w, h, true);
}

export function totem(k: Kit, art: Picture) {
  const ink = solid(0x1b2433, { rough: 0.4, metal: 0.4 });
  k.cbox(STONE_DARK, 0, -0.3, 0, 1.15, 0.45, 0.45, 0.02);
  k.cbox(ink, 0, 0.15, 0, 0.98, 0.5, 0.22, 0.02);
  k.cbox(ink, 0, 0.65, 0, 0.98, 1.8, 0.16, 0.015);
  for (const s of [-1, 1]) k.cbox(ink, s * 0.47, 0.6, 0, 0.07, 1.9, 0.24, 0.015);
  k.cbox(ink, 0, 2.45, 0, 1.06, 0.09, 0.3, 0.02);
  k.cbox(solid(0xb4502a), 0, 2.54, 0, 0.7, 0.04, 0.2, 0.01);
  k.picture(art, 0, 1.55, -0.085, 0.86, 1.72); k.picture(art, 0, 1.55, 0.085, 0.86, 1.72, true);
}

export function monument(k: Kit, title: string, line: string) {
  const w = 3.0;
  k.cbox(STONE_DARK, 0, -0.4, 0, w + 0.3, 0.6, 0.8, 0.03);
  k.cbox(BRICK, 0, 0.2, 0, w, 1.1, 0.5, 0.015);
  for (const s of [-1, 1]) { k.cbox(BRICK, s * (w / 2), 0.2, 0, 0.5, 1.5, 0.66, 0.015); k.cbox(LIME, s * (w / 2), 1.7, 0, 0.62, 0.1, 0.78, 0.02); k.cbox(LIME, s * (w / 2), 1.8, 0, 0.46, 0.08, 0.6, 0.03); k.cbox(LIME, s * (w / 2), 0.2, 0, 0.54, 0.2, 0.7, 0.01); }
  k.cbox(LIME, 0, 1.3, 0, w - 0.4, 0.1, 0.62, 0.02);
  const arch: P2[] = Array.from({ length: 13 }, (_, i): P2 => { const x = -1.2 + i * 0.2; return [x, 1.4 + 0.22 * (1 - (x / 1.2) ** 2)]; });
  k.extrude(LIME, [[-1.2, 1.38], ...arch, [1.2, 1.38]], -0.22, 0.22);
  for (const s of [-1, 1]) {
    k.cbox(solid(0x1d2c3a, { rough: 0.5 }), 0, 0.42, s * 0.26, 2.3, 0.78, 0.04, 0.01);
    k.detail(() => { for (const y of [0.45, 1.16]) bar(k, BRASS, 0, y, s * 0.282, 2.24, 0.015, 0.01); });
    k.label({ text: title, fg: 0xe8d7a8, font: 'serif', glow: 0.8 }, 0, 0.93, s * 0.286, 2.1, 0.36, s > 0);
    k.label({ text: line, fg: 0xd8d0bc, font: 'sans', glow: 0.6 }, 0, 0.62, s * 0.286, 1.6, 0.2, s > 0);
  }
}

export function archGate(k: Kit, w: number) {
  const hw = w / 2, H = 3.3, rise = 0.75;
  for (const s of [-1, 1]) {
    const x = s * hw;
    k.cbox(BRICK, x, -0.4, 0, 0.62, 1.0, 0.62, 0.015); k.cbox(LIME, x, 0.6, 0, 0.72, 0.1, 0.72, 0.02);
    for (const i of [-1, 1]) for (const j of [-1, 1]) bar(k, IRON, x + i * 0.17, 0.7, j * 0.17, 0.05, H - 0.7);
    for (let y = 0.75; y < H; y += k.near ? 0.6 : 1.3) for (const e of [-1, 1]) { bar(k, IRON, x, y, e * 0.17, 0.36, 0.04, 0.03); bar(k, IRON, x + e * 0.17, y, 0, 0.03, 0.04, 0.36); }
    k.detail(() => { for (let y = 0.78; y < H - 0.5; y += 0.6) for (const e of [-1, 1]) {
      k.beam(IRON, [x - 0.15, y, e * 0.17], [x + 0.15, y + 0.58, e * 0.17], 0.02, 0.02, 0); k.beam(IRON, [x + 0.15, y, e * 0.17], [x - 0.15, y + 0.58, e * 0.17], 0.02, 0.02, 0);
    } });
    k.cbox(IRON, x, H, 0, 0.5, 0.08, 0.5);
    k.lathe(IRON, x, H + 0.08, 0, [[0.12, 0], [0.05, 0.12], [0.05, 0.3], [0.14, 0.4]], 10);
    k.lathe(solid(0xffd9a0, { glow: 3 }), x, H + 0.48, 0, [[0.12, 0], [0.19, 0.2], [0.16, 0.4], [0.06, 0.5], [0, 0.5]], 14);
    const br: V3[] = Array.from({ length: 9 }, (_, i): V3 => { const a = (i / 8) * Math.PI / 2; return [x - s * (0.95 - 0.8 * Math.cos(a)), H - 0.9 + 0.9 * Math.sin(a), 0]; });
    k.tube(IRON, br, 0.03, { seg: 5 });
    k.detail(() => scroll(k, x - s * 0.36, H - 0.18, 0.16, -s));
  }
  const Y = (x: number) => H + rise * (1 - (x / hw) ** 2), N = k.near ? 16 : 6;
  const curve = (o: number, z = 0) => Array.from({ length: N + 1 }, (_, i): V3 => { const x = -hw + (w * i) / N; return [x, Y(x) + o, z]; });
  for (const z of [-0.12, 0.12]) { k.tube(IRON, curve(0, z), 0.045, { seg: 6 }); k.tube(IRON, curve(0.5, z), 0.035, { seg: 6 }); }
  const m = k.near ? 14 : 5;
  for (let i = 1; i < m; i++) { const x = -hw + (w * i) / m; for (const z of k.near ? [-0.12, 0.12] : [0]) bar(k, IRON, x, Y(x), z, 0.025, 0.5); if (k.near && i < m) scrollRing(k, x - w / m / 2, Y(x - w / m / 2) + 0.25, 0.15); }
  const top = Y(0) + 0.5;
  scrollRing(k, 0, top + 0.42, 0.36, 0.04);
  k.detail(() => {
    for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU; k.rod(BRASS, [0, top + 0.42, 0], [Math.cos(a) * 0.33, top + 0.42 + Math.sin(a) * 0.33, 0], 0.015, 4); }
    k.ball(BRASS, 0, top + 0.42, 0, 0.08, 10);
    for (const s of [-1, 1]) { scroll(k, s * 0.65, Y(0.65 * s) + 0.72, 0.22, s); scroll(k, s * 1.15, Y(1.15 * s) + 0.64, 0.14, s); k.tube(IRON, [[s * 0.4, top, 0], [s * 0.9, top + 0.05, 0], [s * 1.5, Y(1.5) + 0.5, 0]], 0.025, { seg: 5 }); }
  });
  for (let i = 1; i < 16; i += k.near ? 1 : 3) { const x = -hw + (w * i) / 16; k.lathe(BULB, x, Y(x) - 0.15, 0, [[0, 0], [0.045, 0.05], [0, 0.11]], 5); }
}
function scrollRing(k: Kit, x: number, y: number, r: number, t = 0.015) {
  const n = k.near ? 10 : 6;
  k.tube(IRON, Array.from({ length: n + 1 }, (_, i): V3 => [x + Math.cos((i / n) * TAU) * r, y + Math.sin((i / n) * TAU) * r, 0]), t, { seg: 3, caps: false });
}
function scroll(k: Kit, x: number, y: number, r: number, dir: number) {
  k.tube(IRON, Array.from({ length: 12 }, (_, i): V3 => { const a = (i / 11) * TAU * 1.5 - Math.PI / 2, q = r * (1 - i / 15); return [x + dir * Math.cos(a) * q, y + Math.sin(a) * q, 0]; }), 0.018, { seg: 3, caps: false });
}

export function pergola(k: Kit, w: number, d: number, H = 3.0) {
  const hw = w / 2 - 0.1, hd = d / 2 - 0.1;
  for (const i of [-1, 0, 1]) for (const j of [-1, 1]) {
    if (i === 0 && w < 6) continue;
    k.cbox(STONE, i * hw, -0.3, j * hd, 0.3, 0.42, 0.3); k.cbox(IRON, i * hw, 0.1, j * hd, 0.13, H - 0.1, 0.13, 0.01);
  }
  for (const j of [-1, 1]) k.cbox(IRON, 0, H - 0.25, j * hd, w + 0.6, 0.25, 0.1);
  const n = k.near ? Math.round((w + 0.4) / 0.28) : 1;
  for (let i = 0; i < n; i++) k.cbox(shade(CEDAR, 0.85 + k.vary() * 0.3), -w / 2 - 0.2 + ((w + 0.4) * (i + 0.5)) / n, H, 0, n > 1 ? 0.07 : w + 0.4, n > 1 ? 0.18 : 0.08, d + 0.7, 0.01);
  const m = k.near ? Math.round(w / 0.2) : 1;
  for (let i = 0; i < m; i++) bar(k, shade(TIMBER, 0.85 + k.vary() * 0.3), -hw + (2 * hw * (i + 0.5)) / m, 0.3, hd, m > 1 ? 0.12 : 2 * hw, H - 0.55, 0.05);
  k.cbox(STONE_DARK, 0, -0.3, hd - 0.25, 2 * hw, 0.68, 0.55, 0.02);
  k.cbox(CEDAR, 0, 0.38, hd - 0.27, 2 * hw - 0.1, 0.07, 0.6, 0.015);
}
