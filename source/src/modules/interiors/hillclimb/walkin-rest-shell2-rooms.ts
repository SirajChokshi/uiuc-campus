
import type { XZ } from '../../../core/data.ts';
import type { InteriorFloor, InteriorOpening } from '../api.ts';

class Frame {
  o: XZ; i: XZ;
  constructor(o: XZ, i: XZ) { this.o = o; this.i = i; }
  to([x, z]: XZ): XZ { const dx = x - this.o[0], dz = z - this.o[1], [ix, iz] = this.i; return [dx * ix + dz * iz, dz * ix - dx * iz]; }
  at(a: number, c: number): XZ { const [ix, iz] = this.i; return [this.o[0] + ix * a - iz * c, this.o[1] + iz * a + ix * c]; }
}
const same = (p: XZ, q: XZ) => Math.abs(p[0] - q[0]) < 0.05 && Math.abs(p[1] - q[1]) < 0.05;

function shift(f: InteriorFloor, F: Frame, ids: string[], moves: [number, number, number, number][]) {
  const rooms = f.rooms.filter((r) => ids.includes(r.id));
  const find = (p: XZ) => { const q = F.to(p); return moves.find((m) => same(q, [m[0], m[1]])); };
  if (rooms.length !== ids.length || !moves.every((m) => rooms.some((r) => r.polygon[0].some((p) => same(F.to(p), [m[0], m[1]]))))) return false;
  for (const r of rooms) r.polygon = [r.polygon[0].map((p): XZ => { const m = find(p); return m ? F.at(m[2], m[3]) : p; }), ...r.polygon.slice(1)];
  return true;
}
const opening = (f: InteriorFloor, F: Frame, kind: InteriorOpening['kind'], a: number, c: number) => f.openings.find((o) => o.kind === kind && Math.hypot(F.to(o.at)[0] - a, F.to(o.at)[1] - c) < 0.3);
function put(f: InteriorFloor, o: InteriorOpening | undefined, at: XZ, width?: number) {
  if (o) f.openings = f.openings.map((q) => (q === o ? { ...q, at, ...(width && { width }) } : q));
}

const EDITS: Record<string, (f: InteriorFloor) => void> = {
  'osm:way/138519996': (f) => {
    const F = new Frame([52.6, -825.1], [-1, 0]);
    if (!shift(f, F, ['0.c', '0.8', '0.9'], [[1, 0.8, 1, 0], [5, 0.8, 5, 0], [1, 1.8, 1, 2], [5, 1.8, 5, 2]])) return;
    put(f, opening(f, F, 'door', 3.5, 0.8), F.at(3.9, 0));
    put(f, opening(f, F, 'door', 3.5, 1.8), F.at(3.9, 2));
    put(f, opening(f, F, 'exit', 0.2, 0), F.at(0.2, 1));
  },
  'osm:way/137367434': (f) => {
    const F = new Frame([-505.3, 397.9], [1, 0]);
    if (!shift(f, F, ['0.c', '0.14'], [[1, 0, 1, -1], [9, 0, 9, -1]])) return;
    put(f, opening(f, F, 'door', 2.5, 1), F.at(4.6, 1));
    put(f, opening(f, F, 'door', 4.5, 0), F.at(6.4, -1));
  },
  'osm:way/358727577': (f) => {
    const F = new Frame([854.3, -781.3], [0, -1]), nave = f.rooms.find((r) => r.id === '0.2');
    if (!nave) return;
    const ring = nave.polygon[0], i = ring.findIndex((p, k) => same(F.to(p), [3.5, 6.4]) && same(F.to(ring[(k + 1) % ring.length]), [3.5, -9.1]));
    if (i < 0 || !shift(f, F, ['0.6'], [[3.5, 3.4, 5, 3.4], [3.5, -3.6, 5, -3.6]])) return;
    const deep = [F.at(3.5, 3.4), F.at(5, 3.4), F.at(5, -3.6), F.at(3.5, -3.6)];
    nave.polygon = [[...ring.slice(0, i + 1), ...deep, ...ring.slice(i + 1)], ...nave.polygon.slice(1)];
  },
  'osm:way/904628673': (f) => {
    const F = new Frame([1187.5, 40.28], [-1, 0]);
    if (f.rooms.some((r) => r.id === '0.3')) put(f, opening(f, F, 'exit', -0.2, -0.82), F.at(-0.2, -2.3), 1.2);
  },
};

export function makeRoom(id: string, f: InteriorFloor) { EDITS[id]?.(f); }
