import { shade, solid, type Kit, type P2, type Surf, type V3 } from '../../kit.ts';
import { GREENS, bush, carpet, fill, grass, modelled } from './plants.ts';
import { BRICK, IRON, LIMESTONE, PRECAST, SOIL, WOOD, arc, flat, post, slab } from './shape.ts';

export function drum(k: Kit, r: number, h: number, blooms: readonly number[], body: Surf = PRECAST) {
  const soil = h - 0.07;
  const prof: P2[] = [[r * 0.8, -0.2], [r * 0.82, 0.07], [r * 0.92, 0.11], [r * 1.02, h - 0.13], [r * 1.1, h - 0.11], [r * 1.1, h - 0.02], [r * 1.07, h], [r * 0.88, h], [r * 0.88, soil]];
  k.lathe(body, 0, 0, 0, k.near ? prof : [[r * 0.85, -0.1], [r * 1.05, h]], 16);
  k.detail(() => k.cyl(SOIL, 0, soil - 0.05, 0, r * 0.89, 0.05, { seg: 14 }));
  const first = Math.floor(k.rng() * blooms.length), shift = modelled(blooms[first]) ? first : blooms.findIndex(modelled);
  grass(k, 0, soil, 0, 0.5 + r * 0.5, r * 0.85);
  carpet(k, 0, soil, 0, r * 0.9, 0.16, r * 0.9);
  const n = 4;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + shift;
    bush(k, Math.cos(a) * r * 0.58, soil - 0.02, Math.sin(a) * r * 0.58, r * 0.6, GREENS[i % 4], blooms[shift]);
  }
}

function rim(k: Kit, s: Surf, w: number, d: number, y: number, h: number, t: number) {
  for (const sg of [-1, 1]) {
    k.cbox(s, 0, y, sg * (d - t) / 2, w, h, t, 0.015, ' ');
    k.cbox(s, sg * (w - t) / 2, y, 0, t, h, d - 2 * t, 0.015, ' ');
  }
}

export type BedStyle = 'brick' | 'precast' | 'timber';

export function bed(k: Kit, w: number, d: number, h: number, blooms: readonly number[], style: BedStyle = 'brick') {
  const body = style === 'brick' ? BRICK : style === 'timber' ? WOOD : PRECAST, cap = style === 'brick' ? LIMESTONE : shade(body, 1.12);
  if (!k.near) {
    k.cbox(body, 0, -0.3, 0, w, h + 0.3, d);
    k.cbox(cap, 0, h - 0.1, 0, w + 0.08, 0.11, d + 0.08, 0);
  } else if (style === 'timber') {
    k.cbox(IRON, 0, -0.2, 0, w - 0.06, h + 0.12, d - 0.06, 0, 'bt');
    const rows = Math.round(h / 0.14);
    for (let i = 0; i < rows; i++) k.cbox(shade(WOOD, 0.88 + (i % 3) * 0.08), 0, (i * (h - 0.08)) / rows, 0, w, (h - 0.08) / rows - 0.015, d, 0, 'bt');
    for (const x of [-1, 1]) for (const z of [-1, 1]) k.cbox(IRON, (x * (w - 0.02)) / 2, -0.2, (z * (d - 0.02)) / 2, 0.07, h + 0.2, 0.07, 0);
    rim(k, cap, w + 0.06, d + 0.06, h - 0.08, 0.08, 0.1);
  } else {
    k.cbox(body, 0, -0.4, 0, w, h + 0.29, d, 0.015, 'bt');
    k.cbox(shade(body, 0.82), 0, -0.4, 0, w + 0.08, 0.52, d + 0.08, 0.01);
    const bays = Math.max(1, Math.round(w / 2));
    for (let i = 0; i <= bays; i++) k.cbox(shade(body, 0.93), -w / 2 + 0.14 + ((w - 0.28) * i) / bays, 0.1, 0, 0.34, h - 0.2, d + 0.06, 0.01, 'bt');
    rim(k, cap, w + 0.1, d + 0.1, h - 0.11, 0.11, 0.16);
  }
  k.detail(() => flat(k, SOIL, -w / 2 + 0.05, -d / 2 + 0.05, w / 2 - 0.05, d / 2 - 0.05, h - 0.04));
  fill(k, 0, h - 0.05, 0, w - 0.25, d - 0.2, blooms);
}

export const DARKPOT = solid(0x2c3a4c, { rough: 0.35, metal: 0.1 });

export function railing(k: Kit, a: P2, b: P2, o: { h?: number; y?: number; s?: Surf; pitch?: number; hoops?: boolean } = {}) {
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
  if (len < 0.2) return;
  const h = o.h ?? 0.95, s = o.s ?? IRON, yaw = -Math.atan2(b[1] - a[1], b[0] - a[0]);
  const spans = Math.max(1, Math.ceil(len / 1.9)), sp = len / spans;
  k.at(a[0], o.y ?? 0, a[1], yaw, () => {
    for (let i = 0; i <= spans; i++) {
      const x = i * sp;
      if (k.near) { post(k, s, x, 0, -0.4, h + 0.04, 0.07, true); k.cbox(s, x, -0.05, 0, 0.16, 0.08, 0.16, 0.01); k.cyl(s, x, h + 0.04, 0, 0.045, 0.06, { top: 0.02, seg: 6 }); }
      else post(k, s, x, 0, -0.2, h, 0.08);
    }
    slab(k, s, len / 2, h - 0.06, 0, len, 0.05, 0.045, ' ');
    slab(k, s, len / 2, 0.12, 0, len, 0.04, 0.035, ' ');
    if (!k.near) { slab(k, s, len / 2, h * 0.5, 0, len, 0.04, 0.03, ' '); return; }
    slab(k, s, len / 2, h - 0.24, 0, len, 0.03, 0.03, ' ');
    const n = Math.max(2, Math.round(len / (o.pitch ?? 0.15)));
    for (let i = 1; i < n; i++) {
      const x = (i * len) / n;
      k.box(s, x - 0.009, 0.14, -0.009, x + 0.009, h - 0.06, 0.009, 0, 'bt');
      if ((o.hoops ?? true) && i % 3 === 0) {
        const ring = arc(x + len / n / 2, h - 0.135, Math.min(0.07, len / n), 0, Math.PI * 2, 6).map(([u, v]): V3 => [u, v, 0]);
        k.tube(s, ring, 0.006, { seg: 4, caps: false });
      }
    }
  });
}

export function bench(k: Kit, slats: Surf = WOOD) {
  const len = 1.8;
  if (!k.near) {
    k.cbox(slats, 0, 0.42, 0, len, 0.06, 0.5, 0, ' ');
    k.beam(slats, [-len / 2, 0.7, 0.25], [len / 2, 0.7, 0.25], 0.05, 0.4);
    for (const x of [-len / 2 + 0.15, len / 2 - 0.15]) post(k, IRON, x, 0, 0, 0.45, 0.06);
    return;
  }
  for (let i = 0; i < 5; i++) k.cbox(slats, 0, 0.42 + (i % 4 === 0 ? -0.01 : 0), -0.2 + i * 0.1, len, 0.04, 0.08, 0, ' ');
  for (let i = 0; i < 3; i++) k.rot(0, 0.6 + i * 0.13, 0.25 + i * 0.03, 0.22, 0, 0, () => k.cbox(slats, 0, 0, 0, len, 0.1, 0.035, 0, ' '));
  for (const x of [-len / 2 + 0.15, len / 2 - 0.15]) {
    k.tube(IRON, [[x, 0, -0.22], [x, 0.4, -0.2]], 0.03, { seg: 5, caps: false });
    k.tube(IRON, [[x, 0, 0.25], [x, 0.4, 0.2], [x, 0.95, 0.34]], 0.03, { seg: 5, caps: false });
    k.tube(IRON, [[x, 0.4, -0.25], [x, 0.4, 0.22]], 0.03, { seg: 5, caps: false });
    k.tube(IRON, [[x, 0.4, -0.2], [x, 0.62, -0.24], [x, 0.66, -0.1], [x, 0.64, 0.27]], 0.025, { seg: 5, caps: false });
  }
}
