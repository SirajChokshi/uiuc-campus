import { catenary, lib, solid, type Kit, type P2, type Surf, type V3 } from '../../kit.ts';

export const STONE = lib('concrete', 0xb0a99b);
export const PRECAST = lib('concrete', 0x9a9386);
export const LIMESTONE = lib('concrete', 0xcfc6b0);
export const BRICK = lib('brick_red', 0x8e4c3a);
export const WOOD = lib('wood', 0x9a7048);
export const PAVERS = lib('pavers', 0x9a5c48);
export const IRON = solid(0x232426, { rough: 0.45, metal: 0.4 });
export const SOIL = solid(0x4a372a, { rough: 1 });

export const GLOW = solid(0xffc478, { rough: 0.3, glow: 5 });
export const UP: V3 = [0, 1, 0];

export const slab = (k: Kit, s: Surf, x: number, y: number, z: number, w: number, h: number, d: number, skip = 'b') => k.box(s, x - w / 2, y, z - d / 2, x + w / 2, y + h, z + d / 2, 0, skip);

export const arc = (cx: number, cz: number, r: number, a0: number, a1: number, n: number): P2[] =>
  Array.from({ length: n + 1 }, (_, i) => { const a = a0 + ((a1 - a0) * i) / n; return [cx + Math.cos(a) * r, cz + Math.sin(a) * r]; });

export const post = (k: Kit, s: Surf, x: number, z: number, y0: number, y1: number, w: number, cap = false) => slab(k, s, x, y0, z, w, y1 - y0, w, cap ? 'b' : 'bt');

export const section = (half: number, y0: number, y1: number, o = 0): P2[] => [[o + half, y0], [o + half, y1], [o - half, y1], [o - half, y0]];

export const flat = (k: Kit, s: Surf, x0: number, z0: number, x1: number, z1: number, y: number) => k.face(s, [[x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1]], { toward: UP });

export function chain(k: Kit, s: Surf, a: V3, b: V3, sag: number) {
  if (!k.near) { k.cable(s, a, b, sag, 0.015); return; }
  const n = Math.max(4, Math.round(Math.hypot(b[0] - a[0], b[2] - a[2]) / 0.3));
  k.tube(s, Array.from({ length: n + 1 }, (_, i) => catenary(a, b, sag, i / n)), 0.015, { seg: 4, caps: false });
}

function bulb(k: Kit, s: Surf, x: number, y: number, z: number, r: number) {
  if (!k.near) { k.box(s, x - r, y - r, z - r, x + r, y + r, z + r, 0, 'tb'); return; }
  const g: V3[][] = [], ns: V3[][] = [];
  for (const e of [-1.2, 0, 1.15]) {
    const row: V3[] = [], nr: V3[] = [];
    for (let i = 0; i <= 5; i++) {
      const a = ((i % 5) / 5) * Math.PI * 2, d: V3 = [Math.cos(a) * Math.cos(e), Math.sin(e), -Math.sin(a) * Math.cos(e)];
      row.push([x + d[0] * r, y + d[1] * r * 1.2, z + d[2] * r]); nr.push(d);
    }
    g.push(row); ns.push(nr);
  }
  k.grid(s, g, { normals: ns });
}

const WIRE = solid(0x151515, { rough: 0.6 });

export function lights(k: Kit, a: V3, b: V3, sag: number, pitch = 0.5, r = 0.04) {
  const len = Math.hypot(b[0] - a[0], b[2] - a[2]);
  const segs = k.near ? Math.max(3, Math.min(12, Math.round(len / 1.4))) : 3;
  k.tube(WIRE, Array.from({ length: segs + 1 }, (_, i) => catenary(a, b, sag, i / segs)), (r > 0.06 ? 0.016 : 0.012) * k.pick(1, 1.5), { seg: 3, caps: false });
  const n = Math.max(2, Math.round(len / (k.near ? pitch : pitch * 3.2)));
  for (let i = 0; i < n; i++) {
    const [x, y, z] = catenary(a, b, sag, (i + 0.5) / n);
    bulb(k, GLOW, x, y - 0.03 - r * 1.1, z, k.near ? r : r * 1.4);
  }
}
