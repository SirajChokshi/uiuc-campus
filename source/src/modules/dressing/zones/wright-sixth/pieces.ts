import { catenary, lib, shade, solid, type Kit, type Surf, type V3 } from '../../kit.ts';
import { BLOOMS, GRASS, annuals, bed, grass, spire, vine, type Mix } from './plants.ts';

export const BRICK = lib('brick_red', 0x8a4a3a);
export const TANBRICK = lib('brick_red', 0x8a7460);
export const STONE = lib('limestone', 0xa8a192);
export const CONC = lib('concrete', 0xb0aaa0);
export const WOOD = lib('wood', 0x8a6444);
export const MULCH = lib('mulch', 0x4a3526);
export const PAVER = lib('pavers', 0x80574c);
export const IRON = solid(0x232527, { rough: 0.45, metal: 0.6 });
export const NAVY = solid(0x1c2a44, { rough: 0.45, metal: 0.3 });
export const BULB = solid(0xffc98a, { glow: 6, rough: 0.3 });

function ring(k: Kit, s: Surf, w: number, d: number, t: number, y0: number, y1: number, bevel?: number) {
  const a = w / 2, b = d / 2;
  k.box(s, -a, y0, -b, a, y1, -b + t, bevel, 'b');
  k.box(s, -a, y0, b - t, a, y1, b, bevel, 'b');
  k.box(s, -a, y0, -b + t, -a + t, y1, b - t, bevel, 'bfk');
  k.box(s, a - t, y0, -b + t, a, y1, b - t, bevel, 'bfk');
}
function soil(k: Kit, w: number, d: number, y: number) {
  k.face(MULCH, [[-w / 2, y, -d / 2], [-w / 2, y, d / 2], [w / 2, y, d / 2], [w / 2, y, -d / 2]], { toward: [0, 1, 0] });
}

function coping(k: Kit, s: Surf, x0: number, x1: number, y: number, z: number, dep: number, th = 0.08) {
  if (!k.near) { k.box(s, x0, y, z - dep / 2, x1, y + th, z + dep / 2); return; }
  const n = Math.max(1, Math.round((x1 - x0) / 1.1));
  for (let i = 0; i < n; i++) {
    const a = x0 + ((x1 - x0) * i) / n, b = x0 + ((x1 - x0) * (i + 1)) / n;
    k.box(shade(s, 0.92 + k.vary() * 0.14), a + 0.006, y, z - dep / 2, b - 0.006, y + th, z + dep / 2, 0.015);
  }
}

export interface BedOpts { h?: number; mix?: Mix; wall?: Surf; seat?: boolean; rail?: boolean; scale?: number; piers?: boolean }

export function brickBed(k: Kit, w: number, d: number, o: BedOpts = {}) {
  const h = o.h ?? 0.5, wall = o.wall ?? BRICK, cap = STONE, t = 0.24, body = h - 0.08;
  ring(k, wall, w, d, t, -0.35, body, 0.01);
  k.detail(() => ring(k, shade(CONC, 0.85), w + 0.05, d + 0.05, t, -0.3, 0.1, 0.01));
  const cd = o.seat ? 0.42 : t + 0.07, zf = -d / 2 + cd / 2 - 0.035, zb = d / 2 - (t + 0.07) / 2 + 0.035;
  coping(k, cap, -w / 2 - 0.035, w / 2 + 0.035, body, zf, cd);
  coping(k, cap, -w / 2 - 0.035, w / 2 + 0.035, body, zb, t + 0.07);
  const z0 = zf + cd / 2, z1 = zb - (t + 0.07) / 2;
  if (z1 > z0 + 0.05) for (const sx of [-1, 1]) {
    const x = sx * (w / 2 - (t + 0.07) / 2 + 0.035);
    k.at(x, 0, (z0 + z1) / 2, Math.PI / 2, () => coping(k, cap, -(z1 - z0) / 2, (z1 - z0) / 2, body, 0, t + 0.07));
  }
  if (o.piers) for (const sx of [-1, 1]) {
    const x = sx * (w / 2 - 0.2);
    k.cbox(wall, x, -0.3, -d / 2 + 0.2, 0.5, h + 0.55, 0.5, 0.01);
    k.cbox(cap, x, h + 0.25, -d / 2 + 0.2, 0.58, 0.08, 0.58, 0.02);
    k.cbox(shade(cap, 1.05), x, h + 0.33, -d / 2 + 0.2, 0.42, 0.06, 0.42, 0.025);
  }
  soil(k, w - t * 2 + 0.02, d - t * 2 + 0.02, h - 0.07);
  const inner = d - cd - t;
  bed(k, 0, h - 0.08, (cd - t) / 2, w - 0.6, Math.max(0.3, inner - 0.25), o.mix ?? 'formal', false, o.scale ?? 1);
}

function gridRail(k: Kit, x0: number, x1: number, y: number, z0: number, z1: number, h = 0.42) {
  const side = (L: number) => {
    for (const yy of [0.08, h]) k.box(IRON, -L / 2, y + yy - 0.015, -0.015, L / 2, y + yy + 0.015, 0.015, 0);
    k.detail(() => k.box(IRON, -L / 2, y + h * 0.55, -0.01, L / 2, y + h * 0.55 + 0.02, 0.01, 0, 'b'));
    const n = Math.max(1, Math.round(L / k.pick(0.2, 1.5)));
    for (let i = 0; i <= n; i++) {
      const x = -L / 2 + (L * i) / n, post = i === 0 || i === n || i % 8 === 0, r = post ? 0.02 : 0.009;
      k.box(IRON, x - r, post ? y : y + 0.08, -r, x + r, y + h + (post ? 0.04 : 0), r, 0, 'bt');
    }
  };
  k.at((x0 + x1) / 2, 0, z0, 0, () => side(x1 - x0));
  if (z1 - z0 > 0.3) {
    k.at((x0 + x1) / 2, 0, z1, 0, () => side(x1 - x0));
    for (const x of [x0, x1]) k.at(x, 0, (z0 + z1) / 2, Math.PI / 2, () => side(z1 - z0));
  }
}

export function trough(k: Kit, w: number, d: number, o: BedOpts = {}) {
  const h = o.h ?? 0.45, s = o.wall ?? CONC, t = 0.09;
  k.cbox(shade(s, 0.6), 0, -0.2, 0, w - 0.12, 0.27, d - 0.12, 0.01);
  ring(k, s, w, d, t, 0.06, h, 0.02);
  k.detail(() => {
    const n = Math.round(w / 1.2);
    for (let i = 1; i < n; i++) { const x = -w / 2 + (w * i) / n; k.box(solid(0x6e6a64), x - 0.008, 0.08, -d / 2 - 0.003, x + 0.008, h - 0.03, -d / 2 + 0.01, 0, 'btk'); }
  });
  soil(k, w - 2 * t, d - 2 * t, h - 0.06);
  bed(k, 0, h - 0.07, 0, w - 0.45, Math.max(0.3, d - 0.4), o.mix ?? 'prairie', true, o.scale ?? 0.9);
  if (o.seat) seatTop(k, w, d, h);
  if (o.rail) gridRail(k, -w / 2 + 0.05, w / 2 - 0.05, h, -d / 2 + 0.05, d / 2 - 0.05);
}

function seatTop(k: Kit, w: number, d: number, h: number) {
  const n = k.pick(4, 1), dep = 0.4, L = w - 0.5;
  for (let i = 0; i < n; i++) {
    const z = -d / 2 - 0.34 + (i * dep) / n;
    k.box(shade(WOOD, 0.85 + k.vary() * 0.25), -L / 2, h - 0.05, z + 0.006, L / 2, h, z + dep / n - 0.006, 0.008);
  }
  k.detail(() => { for (let x = -L / 2 + 0.2; x <= L / 2; x += (L - 0.4) / Math.max(1, Math.round(L / 1.4))) k.box(IRON, x - 0.02, h - 0.11, -d / 2 - 0.32, x + 0.02, h - 0.05, -d / 2, 0.005); });
}

export function bollard(k: Kit, x = 0, z = 0, h = 0.95) {
  k.at(x, 0, z, 0, () => {
    k.cbox(shade(STONE, 0.9), 0, -0.2, 0, 0.34, 0.45, 0.34, 0.02);
    k.cbox(STONE, 0, 0.25, 0, 0.29, h - 0.45, 0.29, 0.025);
    k.detail(() => k.cbox(shade(STONE, 0.7), 0, h - 0.2, 0, 0.26, 0.04, 0.26, 0));
    k.cbox(STONE, 0, h - (k.near ? 0.17 : 0.2), 0, 0.32, 0.1, 0.32, 0.02);
    k.cbox(shade(STONE, 1.05), 0, h - 0.08, 0, 0.24, 0.08, 0.24, 0.03);
  });
}

export function bowl(k: Kit, r = 0.75, hue = 0) {
  const h = r * 0.72;
  k.lathe(CONC, 0, -0.1, 0, [[r * 0.55, 0], [r * 0.62, 0.16], [r * 0.85, h * 0.45 + 0.1], [r, h * 0.85 + 0.1], [r * 1.02, h + 0.06], [r * 0.98, h + 0.1], [r * 0.86, h + 0.1], [r * 0.84, h + 0.02]], 24);
  k.cyl(MULCH, 0, h - 0.01, 0, r * 0.85, 0.04, { seg: 16 });
  spire(k, 0, h, 0, r * 1.35, r * 0.28, 0x46743a);
  const n = 7;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + k.rng() * 0.3, cs = Math.cos(a), sn = Math.sin(a), q = r * 0.56;
    if (i % 3 === 2) grass(k, cs * q, h, sn * q, r * 0.95, GRASS, r * 0.4);
    else annuals(k, cs * q, h - 0.02, sn * q, r * 0.37, BLOOMS[(hue * 2 + (i >> 1)) % BLOOMS.length]);
    vine(k, cs * r * 1.0, h + 0.1, sn * r * 1.0, cs, sn, h * (0.35 + k.vary() * 0.4), i % 2 ? 0x80ae3c : 0x4a7c34);
  }
}

export function bench(k: Kit, L = 1.8, back = true) {
  for (const sx of [-1, 1]) {
    const x = sx * (L / 2 - 0.25);
    k.cbox(CONC, x, -0.15, 0, 0.16, 0.56, 0.46, 0.02);
    k.detail(() => { k.cbox(IRON, x, 0.45, -0.02, 0.04, 0.22, 0.04, 0.005); k.cbox(IRON, x, 0.66, 0.0, 0.05, 0.03, 0.42, 0.005); });
    if (back) k.beam(IRON, [x, 0.4, 0.22], [x, 0.88, 0.34], 0.05, 0.04, 0.005);
  }
  const n = k.pick(4, 1);
  for (let i = 0; i < n; i++) { const z = -0.25 + (i * 0.5) / n; k.box(shade(WOOD, 0.85 + k.vary() * 0.25), -L / 2, 0.41, z + 0.005, L / 2, 0.45, z + 0.5 / n - 0.005, 0.01); }
  if (back) k.rot(0, 0.52, 0.21, 0.24, 0, 0, () => {
    const m = k.pick(3, 1);
    for (let i = 0; i < m; i++) { const y = (i * 0.36) / m; k.box(shade(WOOD, 0.85 + k.vary() * 0.25), -L / 2, y + 0.01, -0.02, L / 2, y + 0.36 / m - 0.01, 0.02, 0.01, ' '); }
  });
}

function chair(k: Kit, c: Surf = IRON) {
  k.cbox(c, 0, 0.435, 0, 0.42, 0.03, 0.42, 0.01);
  if (!k.near) { k.cbox(c, 0, 0.46, 0.2, 0.42, 0.36, 0.03); return; }
  for (const sx of [-1, 1]) {
    k.rod(IRON, [sx * 0.2, 0, -0.2], [sx * 0.18, 0.44, -0.18], 0.016, 4);
    k.tube(IRON, [[sx * 0.21, 0, 0.24], [sx * 0.18, 0.45, 0.18], [sx * 0.18, 0.86, 0.25]], 0.016, { seg: 4, caps: false });
    k.rod(IRON, [sx * 0.2, 0.64, -0.12], [sx * 0.2, 0.66, 0.21], 0.014, 4); k.rod(IRON, [sx * 0.2, 0.45, -0.12], [sx * 0.2, 0.64, -0.12], 0.012, 4);
  }
  k.rot(0, 0.6, 0.21, 0.17, 0, 0, () => { for (let i = 0; i < 2; i++) k.cbox(c, 0, i * 0.13, 0, 0.38, 0.11, 0.025, 0); });
}

export function cafeSet(k: Kit, seats = 4, top: Surf = IRON, seat: Surf = IRON) {
  k.cyl(IRON, 0, 0, 0, 0.24, 0.03, { top: 0.12, seg: 12 });
  k.cyl(IRON, 0, 0.03, 0, 0.035, 0.7, { seg: 8, caps: false });
  k.lathe(top, 0, 0.72, 0, [[0, 0], [0.42, 0], [0.43, 0.015], [0.42, 0.03], [0, 0.03]], 18);
  for (let i = 0; i < seats; i++) {
    const a = (i / seats) * Math.PI * 2 + (k.rng() - 0.5) * 0.3, r = 0.68 + k.rng() * 0.12;
    k.at(Math.sin(a) * r, 0, Math.cos(a) * r, a + (k.rng() - 0.5) * 0.4, () => chair(k, seat));
  }
  k.detail(() => {
    if (k.vary() < 0.6) k.lathe(solid(0xe8e2d6, { rough: 0.4 }), 0.15, 0.75, 0.1, [[0.03, 0], [0.042, 0.12], [0.045, 0.13], [0, 0.135]], 8);
    k.cyl(BULB, -0.05, 0.75, -0.02, 0.035, 0.07, { seg: 6 });
  });
}

export function picnic(k: Kit, L = 2.2) {
  const n = k.pick(5, 1);
  for (let i = 0; i < n; i++) { const z = -0.4 + (i * 0.8) / n; k.box(shade(WOOD, 0.8 + k.vary() * 0.3), -L / 2, 0.72, z + 0.005, L / 2, 0.76, z + 0.8 / n - 0.005, 0.008); }
  for (const s of [-1, 1]) {
    k.box(shade(WOOD, 0.9), -L / 2, 0.42, s * 0.62 - 0.14, L / 2, 0.46, s * 0.62 + 0.14, 0.01);
  }
  for (const x of [-L / 2 + 0.3, L / 2 - 0.3]) {
    k.box(IRON, x - 0.025, 0.38, -0.76, x + 0.025, 0.42, 0.76, 0);
    k.box(IRON, x - 0.025, 0.68, -0.38, x + 0.025, 0.72, 0.38, 0);
    for (const s of [-1, 1]) { k.beam(IRON, [x, -0.05, s * 0.7], [x, 0.4, s * 0.55], 0.05, 0.05, 0); k.beam(IRON, [x, 0.4, s * 0.35], [x, 0.7, s * 0.25], 0.05, 0.05, 0); }
  }
}

export function lounger(k: Kit, color: number) {
  const c = solid(color, { rough: 0.55 });
  for (const s of [-1, 1]) {
    k.beam(shade(c, 0.9), [s * 0.3, 0.34, -0.32], [s * 0.3, 0.1, 0.45], 0.04, 0.12, 0.006);
    k.cbox(shade(c, 0.9), s * 0.33, -0.03, -0.24, 0.04, 0.6, 0.11, 0.006);
    k.cbox(c, s * 0.35, 0.56, 0.0, 0.13, 0.03, 0.66, 0.008);
  }
  k.beam(c, [0, 0.4, -0.33], [0, 0.2, 0.3], 0.58, 0.03, 0);
  const n = k.pick(5, 1);
  for (let i = 0; i < n; i++) {
    const u = (i + 0.5) / n - 0.5, top = 1.0 - Math.abs(u) * 0.3;
    k.beam(shade(c, 0.92 + (i % 2) * 0.1), [u * 0.5, 0.18, 0.28], [u * 0.66, top, 0.68], k.near ? 0.1 : 0.58, 0.025, 0.004);
  }
}

export function fence(k: Kit, x0: number, x1: number, y: number, z: number, h = 0.9) {
  for (const yy of [0.1, h - 0.1]) k.box(IRON, x0, y + yy - 0.018, z - 0.018, x1, y + yy + 0.018, z + 0.018, 0);
  const L = x1 - x0, posts = Math.max(1, Math.round(L / 2));
  for (let i = 0; i <= posts; i++) { const x = x0 + (L * i) / posts; k.cbox(IRON, x, y - 0.05, z, 0.055, h + 0.1, 0.055, 0); k.detail(() => k.ball(IRON, x, y + h + 0.08, z, 0.035, 6)); }
  const n = Math.round(L / k.pick(0.12, 0.5));
  for (let i = 1; i < n; i++) { const x = x0 + (L * i) / n; k.box(IRON, x - 0.009, y + 0.04, z - 0.009, x + 0.009, y + h, z + 0.009, 0, 'bt'); }
}

export function lightPost(k: Kit, x: number, y: number, z: number, h = 3.3) {
  k.cbox(shade(CONC, 0.8), x, y - 0.15, z, 0.3, 0.27, 0.3, 0.02);
  k.cbox(IRON, x, y + 0.1, z, 0.09, h - 0.1, 0.09, 0.01);
  k.detail(() => { k.cbox(IRON, x, y + h, z, 0.13, 0.03, 0.13, 0.005); k.cbox(IRON, x, y + 0.12, z, 0.18, 0.015, 0.18, 0); });
}

function bulb(k: Kit, c: Surf, x: number, y: number, z: number) {
  const r = 0.045, ring: V3[] = [[1, 0, 0], [0, 0, 1], [-1, 0, 0], [0, 0, -1]];
  for (const v of [1, -1]) for (let i = 0; i < 4; i++) {
    const n: V3[] = [[0, v, 0], ring[i], ring[(i + 1) % 4]];
    k.face(c, n.map(([a, b, d]): V3 => [x + a * r, y + b * r * 1.3, z + d * r]), { toward: [n[1][0] + n[2][0], v, n[1][2] + n[2][2]], soft: n });
  }
}

export function festoon(k: Kit, a: V3, b: V3, sag = 0.45, step = 0.6, c: Surf = BULB) {
  k.cable(solid(0x151515), a, b, sag, 0.008);
  const L = Math.hypot(b[0] - a[0], b[2] - a[2]), n = Math.max(2, Math.floor(L / step)), st = k.pick(1, 2);
  for (let i = 1; i < n; i += st) {
    const p = catenary(a, b, sag, i / n);
    if (k.near) { k.cbox(IRON, p[0], p[1] - 0.06, p[2], 0.03, 0.06, 0.03, 0, 'tb'); bulb(k, c, p[0], p[1] - 0.1, p[2]); }
    else k.cbox(c, p[0], p[1] - 0.14, p[2], 0.09, 0.1, 0.09);
  }
}

export function lantern(k: Kit, x: number, y: number, z: number, color = 0xc8202c, r = 0.2) {
  k.rod(IRON, [x, y, z], [x, y - 0.25, z], 0.006, 4);
  const c = solid(color, { glow: 2.2, rough: 0.8 }), cy = y - 0.25 - r * 0.85;
  k.ball(c, x, cy, z, r, 12, 0.85);
  k.detail(() => {
    for (const s of [-1, 1]) k.cyl(solid(0xc9a040, { rough: 0.5 }), x, cy + s * r * 0.78 - 0.02, z, r * 0.5, 0.04, { seg: 10, caps: true });
    k.cyl(solid(color), x, cy - r * 1.9, z, 0.025, r, { top: 0.008, seg: 5 });
  });
}

