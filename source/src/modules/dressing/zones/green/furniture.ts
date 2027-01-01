import { leaf, shade, solid, type Kit, type V3 } from '../../kit.ts';
import { bush } from './plants.ts';
import { IRON, LIMESTONE, WOOD, lights, section, slab } from './shape.ts';

const pick = <T>(r: () => number, list: readonly T[]): T => list[Math.floor(r() * list.length) % list.length];
const range = (r: () => number, a: number, b: number) => a + (b - a) * r();

function still(k: Kit, y: number, w: number, d: number) {
  if (!k.near) return;
  k.cyl(solid(0xa85a38), 0, y, 0, 0.07, 0.11, { top: 0.09, seg: 8 });
  bush(k, 0, y + 0.1, 0, 0.13, 0x5a8a38, k.rng() < 0.5 ? 0xd966a6 : 0xf2f0ea);
  for (let i = 0; i < 2; i++) if (k.rng() < 0.7) k.cyl(solid(i ? 0xe8e2d6 : 0xc8902e, { rough: 0.3 }), (i ? 1 : -1) * w * (0.25 + k.rng() * 0.2), y, (k.rng() - 0.5) * d, 0.03, 0.13, { top: 0.04, seg: 7 });
}

export function picnic(k: Kit, len = 1.9) {
  const h = len / 2;
  if (!k.near) {
    slab(k, WOOD, 0, 0.72, 0, len, 0.06, 0.75, ' ');
    for (const z of [-0.62, 0.62]) slab(k, WOOD, 0, 0.42, z, len, 0.05, 0.28, ' ');
    for (const x of [-h + 0.3, h - 0.3]) slab(k, WOOD, x, 0, 0, 0.06, 0.7, 1.2);
    return;
  }
  for (let i = -2; i <= 2; i++) k.cbox(WOOD, 0, 0.72, i * 0.155, len, 0.045, 0.14, 0, ' ');
  still(k, 0.765, len * 0.7, 0.4);
  for (const side of [-1, 1]) for (const o of [-0.075, 0.075]) k.cbox(WOOD, 0, 0.42, side * 0.62 + o, len, 0.045, 0.135, 0, ' ');
  for (const x of [-h + 0.32, h - 0.32]) {
    k.cbox(WOOD, x, 0.33, 0, 0.05, 0.09, 1.5, 0, ' ');
    k.cbox(WOOD, x, 0.64, 0, 0.05, 0.08, 0.7, 0, ' ');
    for (const side of [-1, 1]) k.beam(WOOD, [x + 0.06, 0.7, side * 0.15], [x + 0.06, -0.05, side * 0.62], 0.09, 0.05);
    k.beam(WOOD, [x, 0.36, 0], [x * 0.4, 0.7, 0], 0.05, 0.08);
  }
}

function chair(k: Kit, color = 0xe8e4dc) {
  const s = solid(color, { rough: 0.45, metal: 0.3 });
  if (!k.near) slab(k, s, 0, 0.42, 0, 0.4, 0.04, 0.4, ' ');
  if (!k.near) { slab(k, s, 0, 0.45, 0.2, 0.4, 0.4, 0.04, 'b'); slab(k, s, 0, 0, 0, 0.3, 0.42, 0.3, 'bt'); return; }
  for (const x of [-0.18, 0.18]) {
    k.rod(s, [x, 0, -0.2], [x * 0.95, 0.43, -0.17], 0.016, 4);
    k.tube(s, [[x, 0, 0.22], [x, 0.43, 0.18], [x, 0.85, 0.23]], 0.015, { seg: 5, caps: false });
  }
  k.lathe(s, 0, 0.41, 0, [[0.2, 0], [0.21, 0.03], [0, 0.035]], 10);
  for (const y of [0.62, 0.73, 0.84]) {
    const o = 0.2 + (y - 0.6) * 0.14;
    k.sweep(s, [[-0.18, o], [-0.06, o + 0.06], [0.06, o + 0.06], [0.18, o]], section(0.012, y - 0.035, y + 0.035), false);
  }
  k.rod(s, [-0.18, 0.18, -0.19], [0.18, 0.18, -0.19], 0.01, 4);
}

export function bistro(k: Kit, o: { chairs?: number; frame?: number; shade?: number } = {}) {
  const n = o.chairs ?? 2, turn = k.rng() * 3;
  const metal = solid(o.frame ?? 0xe8e4dc, { rough: 0.45, metal: 0.3 });
  k.cyl(metal, 0, 0.72, 0, 0.36, 0.03, { seg: 16, caps: true });
  k.cyl(metal, 0, 0, 0, 0.03, 0.72, { seg: 6 });
  k.cyl(metal, 0, -0.02, 0, 0.22, 0.05, { seg: 10 });
  for (let i = 0; i < n; i++) {
    const a = turn + (i / n) * Math.PI * 2 + range(k.rng, -0.15, 0.15);
    const x = Math.cos(a) * 0.62, z = Math.sin(a) * 0.62;
    k.at(x, 0, z, Math.atan2(x, z), () => chair(k, o.frame));
  }
  if (o.shade !== undefined) parasol(k, o.shade);
}

function parasol(k: Kit, color: number, r = 1.3, h = 2.75) {
  const n = k.pick(8, 6), a0 = k.rng() * 3;
  k.cyl(IRON, 0, 0, 0, 0.25, 0.08, { seg: 10 });
  k.cyl(IRON, 0, 0, 0, 0.025, h + 0.15, { seg: 6 });
  const at = (f: number, y: number) => (i: number): V3 => { const a = a0 + (i / n) * Math.PI * 2; return [Math.cos(a) * r * f, y, Math.sin(a) * r * f]; };
  const rim = at(1, h - 0.42), mid = at(0.5, h - 0.2), top: V3 = [0, h + 0.05, 0];
  for (let i = 0; i < n; i++) {
    const s = leaf(i % 2 ? 0xeee6d6 : color), p = rim(i), q = rim(i + 1), m = mid(i), o = mid(i + 1);
    const out: V3 = [(p[0] + q[0]) * 0.3, 1, (p[2] + q[2]) * 0.3];
    k.face(s, [top, m, o], { toward: out });
    k.face(s, [m, p, q, o], { toward: out });
    if (!k.near) continue;
    k.face(shade(s, 0.9), [p, q, [q[0], q[1] - 0.16, q[2]], [p[0], p[1] - 0.16, p[2]]]);
      }
}

export function bollard(k: Kit, x = 0, z = 0, h = 0.9) {
  if (k.near) k.lathe(IRON, x, 0, z, [[0.1, -0.1], [0.1, 0.06], [0.07, 0.1], [0.06, h - 0.15], [0.075, h - 0.12], [0.06, h - 0.08], [0, h]], 8);
  else k.cyl(IRON, x, 0, 0, 0.07, h, { seg: 6 });
}

export function mast(k: Kit, x: number, z: number, h: number, y0 = 0) {
  if (k.near) { k.cyl(IRON, x, y0 - 0.2, z, 0.1, 0.3, { seg: 10 }); }
  k.cyl(IRON, x, y0 - 0.2, z, 0.05, h + 0.2, { seg: 8 });
  if (k.near) k.ball(IRON, x, y0 + h, z, 0.06, 8);
}

export function racks(k: Kit, n: number, gap = 0.9) {
  for (let i = 0; i < n; i++) {
    const x = (i - (n - 1) / 2) * gap;
    if (k.near) k.tube(IRON, [[x, -0.1, -0.35], [x, 0.7, -0.35], [x, 0.82, -0.28], [x, 0.85, -0.2], [x, 0.85, 0.2], [x, 0.82, 0.28], [x, 0.7, 0.35], [x, -0.1, 0.35]], 0.025, { seg: 6 });
    else k.cbox(IRON, x, 0, 0, 0.04, 0.85, 0.7, 0);
    if (k.rng() < 0.7) k.at(x + 0.15, 0, range(k.rng, -0.1, 0.1), range(k.rng, -0.05, 0.05), () => bike(k, pick(k.rng, [0x2f5d8a, 0xa33a2a, 0x3d6b45, 0xc77a2a, 0x30343a])));
  }
}

function bike(k: Kit, color: number) {
  if (!k.near) return;
  const f = solid(color, { rough: 0.4, metal: 0.4 });
  for (const z of [-0.52, 0.52]) {
    const loop: V3[] = [];
    for (let i = 0; i <= 14; i++) { const a = (i / 14) * Math.PI * 2; loop.push([0, 0.34 + Math.sin(a) * 0.33, z + Math.cos(a) * 0.33]); }
    k.tube(IRON, loop, 0.022, { seg: 4, caps: false });
  }
  const R: V3 = [0, 0.34, 0.52], F: V3 = [0, 0.34, -0.52], C: V3 = [0, 0.3, 0.08], S: V3 = [0, 0.82, 0.22], H: V3 = [0, 0.85, -0.36];
  for (const [a, b] of [[R, C], [R, S], [C, S], [S, H], [C, H], [H, F]] as [V3, V3][]) k.rod(f, a, b, 0.02, 5);
  k.cbox(IRON, 0, 0.9, 0.24, 0.12, 0.05, 0.24, 0.01, ' ');
  k.rod(IRON, S, [0, 0.92, 0.24], 0.015, 4);
  k.rod(IRON, H, [0, 0.98, -0.34], 0.015, 4);
  k.rod(IRON, [-0.25, 0.98, -0.34], [0.25, 0.98, -0.34], 0.015, 4);
}

export function pergola(k: Kit, w: number, d: number, h = 2.9) {
  const hw = w / 2, hd = d / 2;
  for (const x of [-hw, hw]) for (const z of [-hd, hd]) {
    k.cbox(LIMESTONE, x, -0.2, z, 0.42, 0.6, 0.42);
    k.cbox(WOOD, x, 0.4, z, 0.16, h - 0.36, 0.16);
    if (k.near) {
      k.beam(WOOD, [x, h - 0.6, z], [x - Math.sign(x) * 0.6, h, z], 0.1, 0.1);
      k.beam(WOOD, [x, h - 0.6, z], [x, h, z - Math.sign(z) * 0.6], 0.1, 0.1);
    }
  }
  for (const z of [-hd, hd]) for (const o of k.near ? [-0.12, 0.12] : [0]) k.cbox(WOOD, 0, h - 0.2, z + o, w + 0.8, 0.24, k.pick(0.08, 0.2), 0.015, ' ');
  const n = Math.round((w + 0.4) / (k.near ? 0.5 : 1.2)), L = hd + 0.5;
  for (let i = 0; i <= n; i++) {
    const x = -hw - 0.2 + ((w + 0.4) * i) / n;
    if (k.near) k.at(x, h + 0.04, 0, Math.PI / 2, () => k.extrude(shade(WOOD, 0.92 + (i % 3) * 0.06), [[-L, 0.2], [-L, 0.12], [-L + 0.25, 0], [L - 0.25, 0], [L, 0.12], [L, 0.2]], -0.035, 0.035));
    else k.cbox(WOOD, x, h + 0.04, 0, 0.08, 0.2, d + 0.9, 0, ' ');
  }
  if (k.near) for (let i = -3; i <= 3; i++) k.cbox(WOOD, 0, h + 0.24, (i * d) / 7, w + 0.6, 0.05, 0.06, 0, ' ');
  const legs = 5;
  for (let i = 0; i < legs; i++) lights(k, [-hw + (w * i) / legs, h - 0.18, i % 2 ? hd : -hd], [-hw + (w * (i + 1)) / legs, h - 0.18, i % 2 ? -hd : hd], 0.18, 0.5);
}

export function screen(k: Kit, len: number, h = 1.8, first = true) {
  const n = Math.max(1, Math.round(len / 2)), sp = len / n;
  for (let i = first ? 0 : 1; i <= n; i++) k.cbox(IRON, -len / 2 + i * sp, -0.4, 0, 0.12, h + 0.45, 0.12);
  if (!k.near) { k.cbox(WOOD, 0, -0.1, 0, len, h, 0.06); return; }
  const rows = Math.floor((h - 0.04) / 0.16);
  for (let j = 0; j < rows; j++) k.cbox(shade(WOOD, 0.85 + ((j * 7) % 5) * 0.06), 0, j * 0.16 - 0.06, 0, len, 0.13, 0.06, 0, ' ');
  k.cbox(IRON, 0, h - 0.08, 0, len + 0.1, 0.06, 0.12, 0.01, ' ');
}

export function bar(k: Kit, len = 3, oneSide = false) {
  k.cbox(WOOD, 0, 1.02, 0, len, 0.07, 0.55, 0.012, ' ');
  for (const x of [-len / 2 + 0.3, len / 2 - 0.3]) {
    slab(k, IRON, x, -0.3, 0, 0.07, 1.32, 0.07, 'bt');
    slab(k, IRON, x, 0.08, 0, 0.07, 0.05, 0.5, ' ');
  }
  slab(k, IRON, 0, 0.28, 0, len - 0.6, 0.05, 0.05, ' ');
  if (!k.near) return;
  still(k, 1.09, len * 0.8, 0.35);
  const seat = solid(0xb8452c, { rough: 0.4, metal: 0.3 }), n = Math.floor(len / 0.9);
  for (let i = 0; i < n; i++) for (const z of oneSide ? [-0.55] : [-0.55, 0.55]) {
    const x = -len / 2 + ((i + 0.5) / n) * len + range(k.rng, -0.08, 0.08), zz = z + range(k.rng, -0.06, 0.06);
    k.cyl(seat, x, 0.72, zz, 0.17, 0.04, { seg: 10, caps: true });
    for (let j = 0; j < 3; j++) { const a = j * 2.094; k.rod(seat, [x + Math.cos(a) * 0.22, -0.2, zz + Math.sin(a) * 0.22], [x + Math.cos(a) * 0.11, 0.72, zz + Math.sin(a) * 0.11], 0.014, 4); }
  }
}

export function boards(k: Kit, gap = 5) {
  for (const sg of [-1, 1]) k.at(sg * gap / 2, 0, 0, sg * Math.PI / 2, () => {
    k.rot(0, 0.2, 0, -0.18, 0, 0, () => {
      k.cbox(WOOD, 0, -0.08, 0, 0.6, 0.08, 1.2, 0.01, ' ');
      k.cbox(solid(sg > 0 ? 0x1f3566 : 0xd96a24, { rough: 0.4 }), 0, 0, 0, 0.5, 0.006, 1.1, 0);
      k.detail(() => k.cyl(IRON, 0, 0.004, 0.35, 0.08, 0.006, { seg: 10 }));
    });
    slab(k, WOOD, 0, -0.05, 0.5, 0.5, 0.3, 0.05);
  });
}

export function fireTable(k: Kit) {
  k.lathe(solid(0x6e6a64, { rough: 0.9 }), 0, 0, 0, [[0.75, -0.2], [0.75, 0.38], [0.5, 0.38], [0.5, 0.3]], 20);
  k.lathe(LIMESTONE, 0, 0.36, 0, [[0.85, 0], [0.85, 0.08], [0.5, 0.08], [0.5, 0]], 24);
  k.cyl(solid(0x2a2420), 0, 0.3, 0, 0.51, 0.05, { seg: 16 });
  k.cyl(solid(0xc2501c, { glow: 2.5 }), 0, 0.34, 0, 0.32, 0.03, { seg: 12 });
  for (let i = 0; i < 7; i++) {
    const a = i * 2.4, r = 0.22 * (i / 7);
    k.cyl(solid(i % 2 ? 0xffa040 : 0xffc060, { glow: 12 }), Math.cos(a) * r, 0.36, Math.sin(a) * r, 0.08, 0.25 + (i % 3) * 0.1, { top: 0, seg: 5 });
  }
}

