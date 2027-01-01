import { lib, shade, solid, type Kit, type Label, type Surf, type V3 } from '../../kit.ts';
import { banner } from './art.ts';
import { BRICK, BRONZE, BULB, GRAVEL, IRON, MAGENTA, PAVE, STONE, TAU, VIOLET, WHITE, WOOD, barrel, bench, bistro, deck, festoon, flowerPot, flowers, lightPost, pickets, picnic, slatRail, spill, timberPlanter, umbrella } from './parts.ts';

function flowerBox(k: Kit, w: number, z: number, wood: Surf) {
  k.cbox(shade(wood, 0.7), 0, 0, z, w, 0.22, 0.24, 0.01);
  if (!k.near) { k.cbox(solid(0x3a6428, { rough: 0.9 }), 0, 0.22, z, w - 0.1, 0.14, 0.2); return; }
  const n = Math.round(w / 0.32);
  for (let j = 0; j < n; j++) flowers(k, ((j + 0.5) / n - 0.5) * w, 0.18, z, 0.15, j % 2 ? WHITE : MAGENTA);
  spill(k, -w / 2 + 0.05, w / 2 - 0.05, 0.2, z - 0.12, -1, 0.3);
}

const CREAM = 0xf3e6c8, NAVY = 0x23384a, ENAMEL = solid(NAVY, { rough: 0.4, metal: 0.3 }), GOLD = solid(0xc08a3a, { rough: 0.35, metal: 0.8 });



export function curbside(k: Kit, w: number, d: number, h: number, dining: boolean, tint: number) {
  const wood = shade(WOOD, 0.95), x0 = -w / 2, x1 = w / 2, z0 = -d / 2, z1 = d / 2;
  if (dining) {
    deck(k, w, d, h, wood);
    slatRail(k, x0 + 0.06, x1 - 0.06, z0 + 0.08, 0.95, h, wood);
    for (const s of [-1, 1]) {
      k.at(s * (w / 2 - 0.08), 0, 0, Math.PI / 2, () => slatRail(k, -d / 2 + 0.1, d / 2 - 0.1, 0, 0.95, h, wood));
      k.at(s * (w / 2 - 0.75), h, z1 - 0.25, 0, () => timberPlanter(k, 1.2, 0.42, 0.6, wood, { tall: 0.5, tone: MAGENTA }));
    }
    for (const s of [-1, 1]) k.at(s * (w / 2 - 0.08), h + 0.62, -0.1, s > 0 ? -Math.PI / 2 : Math.PI / 2, () => flowerBox(k, 1.4, -0.17, wood));
    const n = Math.max(2, Math.round(w / 2.2));
    for (let i = 0; i < n; i++) k.at(x0 + ((i + 0.5) * w) / n, h + 0.62, z0 + 0.08, 0, () => flowerBox(k, 1.3, -0.17, wood));
    const sets = Math.max(1, Math.round((w - 0.6) / 2.1)), top = shade(WOOD, 1.2);
    for (let i = 0; i < sets; i++) k.at(((i + 0.5) / sets - 0.5) * (w - 0.8), h, -0.2, k.rng() * 0.2, () => bistro(k, tint, 2, top));
  } else {
    k.box(PAVE, x0, -0.3, z0, x1, h, z1, 0.015);
    k.at(0, h, z0 + 0.3, 0, () => timberPlanter(k, w - 0.1, 0.55, 0.6, wood, { tall: 0.7, tone: VIOLET }));
    const m = w > 5 ? 2 : 1;
    for (let i = 0; i < m; i++) k.at(((i + 0.5) / m - 0.5) * w, h, z0 + 0.95, Math.PI, () => bench(k, 1.8));
    k.detail(() => { flowerPot(k, x1 - 0.45, h, z1 - 0.4, 0.22, 0x27506a, VIOLET); flowerPot(k, x1 - 0.9, h, z1 - 0.25, 0.15, 0x3c6a5a, WHITE); });
  }
  const H = h + 2.9;
  for (const x of [x0 + 0.12, x1 - 0.12]) for (const z of [z0 + 0.12, z1 - 0.12]) {
    lightPost(k, x, z, H - h + 0.1, h, shade(wood, 0.75));
    k.detail(() => { k.beam(shade(wood, 0.7), [x, H - 0.45, z], [x - Math.sign(x) * 0.5, H + 0.03, z], 0.06, 0.07, 0.008); });
  }
  for (const z of [z0 + 0.12, z1 - 0.12]) k.cbox(shade(wood, 0.75), 0, H + 0.02, z, w + 0.3, 0.14, 0.08, 0.01);
  const rafters = Math.round(w / k.pick(0.9, 1.8));
  for (let i = 0; i <= rafters; i++) k.cbox(shade(wood, 0.8 + k.vary() * 0.3), x0 + (w * i) / rafters, H + 0.16, 0, 0.06, 0.12, d + 0.25, 0.008);
  const A = (t: number, walk: boolean): V3 => [x0 + 0.12 + (w - 0.24) * t, H + 0.02, walk ? z1 - 0.12 : z0 + 0.12];
  const zigs = Math.max(2, Math.round(w / 1.3));
  for (let i = 0; i < zigs; i++) festoon(k, A(i / zigs, i % 2 === 1), A((i + 1) / zigs, i % 2 === 0), 0.22, 0.45);
}

 
export function arch(k: Kit, span: number) {
  const hw = span / 2, H = 4.3, rise = 0.55, name: Label = { text: 'CRANE ALLEY', fg: 0xe8dcc0, bg: 0x1e2021, font: 'serif', glow: 0.4 };
  for (const s of [-1, 1]) {
    const x = s * hw;
    k.cbox(STONE, x, -0.2, 0, 0.34, 0.7, 0.34, 0.02);
    k.cbox(shade(STONE, 1.08), x, 0.5, 0, 0.4, 0.07, 0.4, 0.015);
    for (const o of [-0.09, 0.09]) k.cbox(IRON, x + o, 0.55, 0, 0.06, H - 0.55, 0.08, 0.008);
    k.detail(() => { for (let y = 0.8; y < H - 0.2; y += 0.36) k.cbox(IRON, x, y, 0, 0.18, 0.03, 0.04, 0); });
    k.cyl(IRON, x, H, 0, 0.15, 0.06, { seg: 10, caps: true });
    k.ball(GOLD, x, H + 0.16, 0, 0.09, 12);
    k.detail(() => {
      for (const r of [0.7, 0.45]) k.tube(IRON, Array.from({ length: 9 }, (_, i): V3 => { const a = (i / 8) * Math.PI / 2, ox = x - s * (0.1 + r), oy = H - r; return [ox + s * Math.cos(a) * r, oy + Math.sin(a) * r, 0]; }), 0.018, { seg: 5 });
    });
  }
  const P = (t: number, up: number): V3 => [-hw + span * t, H + up + Math.sin(t * Math.PI) * rise, 0];
  const n = k.pick(16, 6);
  for (const up of [0, 0.62]) k.tube(IRON, Array.from({ length: n + 1 }, (_, i) => P(i / n, up)), 0.045, { seg: 8 });
  const bars = k.pick(14, 4);
  for (let i = 1; i < bars; i++) { const t = i / bars; if (Math.abs(t - 0.5) * span > 1.3) k.rod(IRON, P(t, 0), P(t, 0.62), 0.016, 5); }
  k.cbox(IRON, 0, H + rise - 0.02, 0, 2.5, 0.66, 0.1, 0.015);
  for (const b of [false, true]) k.label(name, 0, H + rise + 0.31, b ? 0.056 : -0.056, 2.36, 0.59, b);
  k.detail(() => {
    k.rod(IRON, [0, H + rise - 0.3, 0], [0, H + rise, 0], 0.015, 5);
    k.cyl(IRON, 0, H + rise - 0.36, 0, 0.16, 0.08, { top: 0.05, caps: true, seg: 12 });
    k.ball(BULB, 0, H + rise - 0.48, 0, 0.11, 10);
  });
}

export function blades(k: Kit, colors: number[], h = 3.0) {
  k.cbox(STONE, 0, -0.2, 0, 1.1, 0.75, 1.1, 0.03);
  k.cbox(shade(STONE, 0.85), 0, 0.55, 0, 0.96, 0.08, 0.96, 0.02);
  colors.forEach((c, i) => {
    const s = solid(c, { rough: 0.4, metal: 0.3 }), N = k.pick(40, 8), H = h * (1 - i * 0.17), rings: V3[][] = [];
    for (let j = 0; j <= N; j++) {
      const t = j / N, a = (i / colors.length) * TAU + t * 2.0, o = 0.2 + Math.sin(t * Math.PI * 0.8) * 0.42, wd = 0.08 + 0.36 * Math.sin(Math.PI * (0.08 + t * 0.92)) ** 0.8, roll = a + 1.3 + t * 1.2;
      const cx = Math.cos(a) * o, cz = Math.sin(a) * o, y = 0.6 + t * H, ux = Math.cos(roll) * wd, uz = Math.sin(roll) * wd, th = 0.2 * (1 - t * 0.6);
      rings.push([[cx - ux, y, cz - uz], [cx - uz * th, y, cz + ux * th], [cx + ux, y, cz + uz], [cx + uz * th, y, cz - ux * th]]);
    }
    for (let e = 0; e < 4; e++) {
      const g = rings.map((r) => [r[(e + 1) % 4], r[e]]);
      const normals = g.map(([p, q], j): V3[] => {
        const a = g[Math.max(0, j - 1)][0], b = g[Math.min(N, j + 1)][0], u = [0, 1, 2].map((i) => q[i] - p[i]), v = [0, 1, 2].map((i) => b[i] - a[i]);
        const n: V3 = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
        return [n, n];
      });
      k.grid(s, g, { normals });
    }
  });
  k.detail(() => k.cbox(BRONZE, 0, 0.2, -0.56, 0.4, 0.18, 0.03, 0.005));
}

export function rings(k: Kit, h = 3.4) {
  k.cbox(STONE, 0, -0.2, 0, 1.5, 0.65, 1.5, 0.03);
  const blue = solid(0x2c4c94, { rough: 0.4, metal: 0.4 }), teal = solid(0x2f7a78, { rough: 0.4, metal: 0.5 });
  for (let i = 0; i < 3; i++) k.rot(0, 0.45 + 0.9 + i * (h - 1.8) / 2, 0, 0.18 * (i - 1), i * 1.05, 0, () => {
    const r = 0.95 - i * 0.18, N = k.pick(28, 10);
    k.tube(i === 1 ? teal : blue, Array.from({ length: N + 1 }, (_, j): V3 => [(Math.cos((j / N) * TAU)) * r, Math.sin((j / N) * TAU) * r, 0]), 0.1, { seg: 8, caps: false });
  });
}

 
export function bannerPole(k: Kit, y = 2.6) {
  const top = y + 1.9;
  k.lathe(IRON, 0, -0.1, 0, [[0.16, 0], [0.16, 0.2], [0.11, 0.3], [0.09, 0.8], [0.065, 0.9], [0.05, top + 0.2], [0, top + 0.2]], 12);
  k.ball(GOLD, 0, top + 0.18, 0, 0.08, 10);
  flag(k, top - 1.9, 1);
}
function flag(k: Kit, y: number, s: number) {
  const w = 0.72, h = 1.575, x = s * (0.1 + w / 2);
  for (const e of [0, h]) { k.rod(IRON, [0, y + e, 0], [s * (w + 0.16), y + e, 0], 0.018, 6); k.detail(() => k.ball(GOLD, s * (w + 0.18), y + e, 0, 0.035, 8)); }
  k.picture(banner, x, y + h / 2, -0.008, w, h);
  k.picture(banner, x, y + h / 2, 0.008, w, h, true);
}
export function lampBanners(k: Kit, sides: number[], y = 2.75) {
  for (const s of sides) flag(k, y, s);
  for (const e of [0, 1.575]) k.cyl(IRON, 0, y + e - 0.05, 0, 0.14, 0.1, { seg: 10, caps: true });
}

export function gateway(k: Kit) {
  const name: Label = { text: 'Downtown\nURBANA', fg: CREAM, bg: NAVY, font: 'serif', glow: 0.5 };
  for (const s of [-1, 1]) {
    const x = s * 1.75;
    k.cbox(BRICK, x, -0.3, 0, 0.7, 2.3, 0.7, 0.02);
    k.cbox(STONE, x, -0.2, 0, 0.8, 0.5, 0.8, 0.02);
    k.cbox(STONE, x, 2.0, 0, 0.84, 0.12, 0.84, 0.025);
    k.cbox(shade(STONE, 1.08), x, 2.12, 0, 0.66, 0.1, 0.66, 0.03);
    k.cyl(IRON, x, 2.22, 0, 0.1, 0.12, { seg: 10 });
    k.ball(BULB, x, 2.52, 0, 0.2, 14);
  }
  k.cbox(BRICK, 0, -0.3, 0, 2.9, 2.1, 0.42);
  k.cbox(STONE, 0, -0.2, 0, 2.9, 0.6, 0.52, 0.02);
  k.cbox(STONE, 0, 1.8, 0, 2.9, 0.14, 0.56, 0.03);
  k.cbox(ENAMEL, 0, 0.64, 0, 2.5, 1.06, 0.48, 0.015);
  for (const b of [false, true]) {
    k.label(name, 0, 1.17, b ? 0.246 : -0.246, 2.36, 0.944, b);
    k.detail(() => { for (const e of [0.66, 1.66]) k.cbox(GOLD, 0, e, b ? 0.245 : -0.245, 2.46, 0.025, 0.012, 0); });
  }
}

export function wayfinder(k: Kit, to: [string, number][]) {
  k.cbox(STONE, 0, -0.2, 0, 0.6, 0.55, 0.6, 0.02);
  k.cbox(ENAMEL, 0, 0.3, 0, 0.24, 3.0, 0.24, 0.02);
  k.cbox(GOLD, 0, 3.3, 0, 0.3, 0.06, 0.3, 0.01);
  k.cyl(ENAMEL, 0, 3.36, 0, 0.17, 0.25, { top: 0.01, seg: 4 });
  to.forEach(([text, a], i) => k.at(0, 2.95 - i * 0.32, 0, a, () => {
    const L = 1.5, lab: Label = { text, fg: CREAM, bg: NAVY, font: 'sans', glow: 0.25 };
    k.extrude(ENAMEL, [[0.1, -0.13], [L, -0.13], [L + 0.18, 0], [L, 0.13], [0.1, 0.13]], -0.025, 0.025);
    for (const b of [false, true]) k.label(lab, 0.82, 0, b ? 0.03 : -0.03, 1.3, 0.2, b);
  }));
  k.cbox(ENAMEL, 0, 1.2, 0, 0.72, 0.32, 0.3, 0.02);
  for (const b of [false, true]) k.label({ text: 'Downtown\nURBANA', fg: CREAM, bg: NAVY, font: 'serif', glow: 0.5 }, 0, 1.36, b ? 0.156 : -0.156, 0.65, 0.26, b);
}

export function clock(k: Kit) {
  const green = solid(0x1f2a26, { rough: 0.4, metal: 0.5 });
  k.lathe(green, 0, -0.1, 0, [[0.36, 0], [0.36, 0.4], [0.3, 0.5], [0.26, 1.0], [0.3, 1.05], [0.3, 1.12], [0.18, 1.25], [0.12, 1.6], [0.11, 2.45], [0.16, 2.5], [0.16, 2.57], [0.1, 2.65], [0.14, 2.9]], 16);
  const Y = 3.4;
  k.rot(0, Y, 0, Math.PI / 2, 0, 0, () => k.lathe(green, 0, -0.2, 0, [[0, 0.02], [0.46, 0.02], [0.5, 0], [0.56, 0.04], [0.56, 0.36], [0.5, 0.4], [0.46, 0.38], [0, 0.38]], 28));
  for (const b of [0, Math.PI]) k.at(0, Y, 0, b, () => {
    k.at(0, 0, -0.185, 0, () => {
      k.rot(0, 0, 0, -Math.PI / 2, 0, 0, () => k.cyl(solid(0xf1e8d0, { glow: 0.8 }), 0, 0, 0, 0.45, 0.005, { seg: 28 }));
      for (let i = 0; i < 12; i++) k.rot(0, 0, -0.01, 0, 0, (i / 12) * TAU, () => k.cbox(IRON, 0, i % 3 ? 0.36 : 0.32, 0, 0.025, i % 3 ? 0.05 : 0.09, 0.01, 0));
      k.rot(0, 0, -0.02, 0, 0, -1.0, () => k.cbox(IRON, 0, -0.04, 0, 0.04, 0.28, 0.01, 0));
      k.rot(0, 0, -0.03, 0, 0, 0.6, () => k.cbox(IRON, 0, -0.05, 0, 0.028, 0.4, 0.01, 0));
    });
  });
  k.lathe(GOLD, 0, Y + 0.54, 0, [[0.12, 0], [0.05, 0.12], [0.08, 0.2], [0, 0.42]], 10);
}

export const patioTables = (w: number) => [-w / 2 + 1.6, -w / 2 + 4.1, 2.6, w / 2 - 1.6];

export function sidePatio(k: Kit, w: number, d: number, h: number) {
  const x0 = -w / 2, x1 = w / 2, z0 = -d / 2, z1 = d / 2, wood = shade(WOOD, 0.7);
  deck(k, w, d, h, shade(WOOD, 0.9), 0.6);
  k.cbox(shade(WOOD, 0.8), 0, -0.4, z0 - 0.18, 2.4, 0.4 + h * 0.5, 0.36, 0.01);
  for (const s of [-1, 1]) {
    const L = w / 2 - 1.3;
    k.at(s * (1.3 + L / 2), h, z0 + 0.25, 0, () => timberPlanter(k, L, 0.45, 0.65, wood, { tall: 0.5, tone: MAGENTA }));
    pickets(k, s * (w / 2 - 0.05), z0 + 0.1, s * (w / 2 - 0.05), z1 - 0.05, 0.95, h);
  }
  pickets(k, x0 + 0.05, z1 - 0.05, x1 - 0.05, z1 - 0.05, 0.95, h);
  const H = h + 3.15, xs = [x0 + 0.15, -1.4, x1 - 0.15];
  for (const x of xs) for (const z of [z0 + 0.55, z1 - 0.15]) { lightPost(k, x, z, H - h, h, wood); }
  for (const z of [z0 + 0.55, z1 - 0.15]) k.box(wood, x0 - 0.1, H - 0.2, z - 0.04, x1 + 0.1, H, z + 0.04, 0.01);
  const pz0 = z0 + 0.4, pz1 = z1 + 0.05, step = k.pick(0.3, 0.9);
  for (let x = x0; x < -1.3; x += step) k.box(shade(wood, 0.9 + k.vary() * 0.25), x, H, pz0, x + 0.05 + (k.near ? 0 : 0.2), H + 0.14, pz1, 0);
  for (let i = 0; i < 6; i++) festoon(k, [-1.4 + (i / 6) * (x1 - 0.15 + 1.4), H - 0.2, i % 2 ? z1 - 0.15 : z0 + 0.55], [-1.4 + ((i + 1) / 6) * (x1 - 0.15 + 1.4), H - 0.2, i % 2 ? z0 + 0.55 : z1 - 0.15], 0.3, 0.5);
  patioTables(w).forEach((x, i) => k.at(x, h, 0.3, 1.5 + i * 0.04, () => { picnic(k); if (i > 1) umbrella(k, 2.15, 1.15, i === 2 ? [0x2a4a78, 0xe4e2d8] : [0x2f5246, 0xe4e2d8]); }));
  k.detail(() => { for (const s of [-1, 1]) { flowerPot(k, s * 1.05, h, z0 + 0.22, 0.17, 0x27506a, MAGENTA); } });
}

export function gravelTerrace(k: Kit, w: number, d: number, h: number) {
  const x0 = -w / 2, x1 = w / 2, z0 = -d / 2, z1 = d / 2;
  k.box(shade(WOOD, 0.7), x0, -0.4, z0, x1, h, z1, 0.01, 'bt');
  k.face(GRAVEL, [[x0, h - 0.02, z0], [x1, h - 0.02, z0], [x1, h - 0.02, z1], [x0, h - 0.02, z1]], { toward: [0, 1, 0] });
  for (const s of [-1, 1]) { k.cbox(WOOD, 0, h - 0.05, s * d / 2, w + 0.08, 0.07, 0.1, 0.01); k.cbox(WOOD, s * w / 2, h - 0.05, 0, 0.1, 0.069, d, 0.01); }
  for (const x of [x0 + 1.6, x1 - 1.6]) k.at(x, h - 0.02, z0 + 0.3, 0, () => timberPlanter(k, 2.6, 0.45, 0.55, shade(WOOD, 0.85), { tall: 0.6, tone: WHITE }));
  const n = 4;
  for (let i = 0; i < n; i++) k.at(((i + 0.5) / n - 0.5) * (w - 1.6), h - 0.02, (i % 2 ? 0.5 : 0.1), Math.PI / 2 + i, () => {
    bistro(k, 0xe6e2d6, 3);
    if (i % 3 === 0) umbrella(k, 2.3, 1.25, [0x6e2432, 0x7a2c3a]);
  });
  for (const [x, z] of [[x0 + 0.5, z1 - 0.6], [x0 + 0.55, z1 - 1.25], [0.05, z1 - 0.45]]) k.at(x, h - 0.02, z, 0, () => barrel(k));
  const H = h + 3.0;
  for (const x of [x0 + 0.1, x1 - 0.1]) for (const z of [z0 + 0.1, z1 - 0.1]) lightPost(k, x, z, 3.0, h);
  for (const z of [z0 + 0.1, z1 - 0.1]) k.cable(IRON, [x0 + 0.1, H, z], [x1 - 0.1, H, z], 0, 0.01);
  const A = (i: number): V3 => [x0 + 0.1 + ((w - 0.2) * i) / 7, H, i % 2 ? z1 - 0.1 : z0 + 0.1];
  for (let i = 0; i < 7; i++) festoon(k, A(i), A(i + 1), 0.35, 0.55);
}

 
export function screenWall(k: Kit, L: number, h = 1.7) {
  const b = lib('brick_red', 0xa08058), piers = Math.max(1, Math.round(L / 1.6)), bay = L / piers;
  k.box(b, -L / 2, -0.3, -0.14, L / 2, 0.3, 0.14);
  k.box(b, -L / 2, h - 0.22, -0.14, L / 2, h, 0.14);
  k.box(STONE, -L / 2 - 0.03, h, -0.18, L / 2 + 0.03, h + 0.07, 0.18, 0.015);
  for (let i = 0; i <= piers; i++) k.cbox(b, -L / 2 + i * bay, i % piers ? 0.3 : -0.3, 0, i % piers ? 0.24 : 0.36, i % piers ? h - 0.52 : h + 0.3, i % piers ? 0.28 : 0.4);
  if (!k.near) { k.box(shade(b, 0.6), -L / 2, 0.3, -0.05, L / 2, h - 0.22, 0.05); return; }
  const rows = Math.round((h - 0.52) / 0.2), rh = (h - 0.52) / rows;
  for (let i = 0; i < piers; i++) {
    const a = -L / 2 + i * bay + 0.15, n = Math.round((bay - 0.3) / 0.135), cw = (bay - 0.3) / n;
    for (let r = 0; r < rows; r++) for (let c = r % 2; c < n; c += 2) k.cbox(shade(b, 0.8 + k.vary() * 0.4), a + (c + 0.5) * cw, 0.3 + r * rh, 0, cw * 1.25, rh, 0.2, 0, 'bt');
  }
}

export function marker(k: Kit, text: string) {
  k.cbox(IRON, 0, -0.2, 0, 0.12, 1.0, 0.12, 0.01);
  k.rot(0, 0.82, 0, 0.6, 0, 0, () => {
    k.cbox(BRONZE, 0, -0.22, 0, 0.9, 0.44, 0.04, 0.01);
    k.label({ text, fg: 0xd9c39a, bg: 0x3a2e20, font: 'serif' }, 0, 0, -0.025, 0.8, 0.36);
  });
}
