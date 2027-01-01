
import type { V } from '../../infra/kit.ts';
import { lerp, smooth } from '../../util.ts';


const SETTLE = 4;

export function fillToTrack(edge: V[], held: number, rear: (x: number) => number, top: (x: number) => number, grade: (x: number, z: number) => number): V[][] {
  const x0 = edge[held][0], x1 = edge[edge.length - 1][0];
  return edge.map(([x, y, z]) => {
    const z1 = Math.max(z + 0.4, rear(x)), back = lerp(top(x), grade(x, z1), smooth(x1 - SETTLE, x1, x));
    const reach = Math.min(z1 - z - 0.2, lerp(2.2, 1.4, smooth(x0 - 4.5, x0 - 1.5, x))), ease = smooth(x0 + 2.5, x0 + 10.5, x);
    const mid = Math.max(y + 0.1, lerp(back + 0.05, y + 0.25, ease));
    const len = z1 - z, settle = smooth(x1 - SETTLE, x1, x);
    const at = (d: number, h: number): V => [x, lerp(h, lerp(y, back, d / len), settle), z + d];
    return [[x, y, z], at(reach / 2, lerp(y, mid, 0.5)), at(reach, mid), at((reach + len) / 2, lerp(mid, back, 0.5)), [x, back, z1]];
  });
}

export function weldNormals(m: { pos: number[]; nor: number[] }, from: number, to: number, edge: V[]) {
  const key = (x: number, y: number, z: number) => `${Math.round(x * 200)},${Math.round(y * 200)},${Math.round(z * 200)}`;
  const at = new Map<string, number[]>(edge.map((p) => [key(p[0], p[1], p[2]), []]));
  for (let i = from; i < to; i++) at.get(key(m.pos[i * 3], m.pos[i * 3 + 1], m.pos[i * 3 + 2]))?.push(i);
  for (const l of at.values()) {
    if (l.length < 2) continue;
    const n = [0, 1, 2].map((e) => l.reduce((s, i) => s + m.nor[i * 3 + e], 0)), len = Math.hypot(n[0], n[1], n[2]) || 1;
    for (const i of l) for (let e = 0; e < 3; e++) m.nor[i * 3 + e] = Math.round((n[e] / len) * 127);
  }
}
