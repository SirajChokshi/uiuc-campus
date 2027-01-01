
import type { XZ } from '../../../core/data.ts';
import { yawForward } from '../../../core/geo.ts';
import type { Item } from '../furnish.ts';
import { clamp, inPoly } from '../geom.ts';
import { rgb } from '../mesher.ts';
import type { Plan, PRoom } from '../plan.ts';
import type { Scheme, Skin } from './tpl-home-style.ts';

type V = [number, number, number];
export const MIRRORED = /mirror|vanity/;
export const isPane = (key: string, name: string) => /mirror/.test(name) || (key.includes('acad_mirror_restroom') && name === 'kit_utility_vanity');

export const FEATURES = 4, HEAD = 8, TEXELS = HEAD + FEATURES * 3;
export const DOOR = 1, WINDOW = 2, OPENING = 5;

export interface Walls { wall: number; floor: number; ceil: number; trim: number; dado?: { c: number; top: number; cap: number }; tiled?: boolean; grid?: boolean }
export interface Feature { lo: V; hi: V; c: V; kind: number; rank: number }
export interface View { o: XZ; n: XZ; x0: number; x1: number; depth: number; h: number; walls: Walls; features: Feature[] }

const PLAIN: Record<string, number> = { checker_tile: 0x8e8a84, marble: 0xd6d0c6, wood_plank: 0x8a6446, luxury_vinyl_plank: 0xa88c6c, carpet: 0x8a8478, wall_tile: 0xdcdcd8, wood_panel: 0x9a7450, wood_slat: 0x947451, wainscot: 0xe0ddd6 };
const tone = (s: Skin) => s.c ?? PLAIN[s.m] ?? 0xb8b4ac;
export const wallsOf = (sc: Scheme): Walls => ({
  wall: tone(sc.wall), floor: tone(sc.floor), ceil: tone(sc.ceil), trim: sc.trim, tiled: /tile|terrazzo|marble/.test(sc.floor.m), grid: sc.ceil.m === 'ceiling_tile',
  dado: sc.dado && { c: tone(sc.dado.skin), top: sc.dado.top, cap: sc.dado.stripe ?? sc.dado.cap },
});

function reach(r: PRoom, p: XZ, d: XZ, most = 12) {
  let t = 0;
  while (t < most && inPoly(r.poly, p[0] + d[0] * (t + 0.1), p[1] + d[1] * (t + 0.1))) t += 0.1;
  return t;
}

export function viewFrom(r: PRoom, it: Item, walls: Walls): View {
  const n = yawForward(it.yaw), u: XZ = [-n[1], n[0]];
  const back = it.d / 2 - Math.min(0.1, it.d / 2), o: XZ = [it.x - n[0] * back, it.z - n[1] * back];
  const loc = (x: number, z: number): XZ => [(x - o[0]) * u[0] + (z - o[1]) * u[1], (x - o[0]) * n[0] + (z - o[1]) * n[1]];
  const from: XZ = [o[0] + n[0] * 0.4, o[1] + n[1] * 0.4];
  const depth = clamp(reach(r, from, n) + 0.4, 1.2, 12);
  const x1 = clamp(reach(r, from, u), it.w / 2 + 0.05, 10), x0 = -clamp(reach(r, from, [-u[0], -u[1]]), it.w / 2 + 0.05, 10);
  const h = Math.max(2.2, r.h), out: Feature[] = [];
  const add = (lo: V, hi: V, c: number, kind: number, weight = 1) => {
    lo = [clamp(lo[0], x0, x1), clamp(lo[1], 0, h), clamp(lo[2], 0.05, depth)]; hi = [clamp(hi[0], x0, x1), clamp(hi[1], 0, h), clamp(hi[2], 0.05, depth)];
    if (hi[0] - lo[0] < 0.02 || hi[1] - lo[1] < 0.05 || hi[2] - lo[2] < 0.02 || hi[2] < 0.3) return;
    const cx = (lo[0] + hi[0]) / 2, cz = (lo[2] + hi[2]) / 2, d = Math.max(0.5, Math.hypot(cx, cz));
    const size = Math.max(hi[0] - lo[0], hi[2] - lo[2]) * (hi[1] - lo[1]);
    out.push({ lo, hi, c: rgb(c), kind, rank: (weight * size) / (d * d) * (0.4 + cz / d) });
  };
  for (const d of [...r.doors, ...r.windows]) {
    const [cx, cz] = loc(d.at[0], d.at[1]);
    if (cz < 0.3) continue;
    const across = Math.abs(d.n[0] * n[0] + d.n[1] * n[1]) > 0.7, hw = Math.min(d.w, 4) / 2;
    let y0 = 0, y1 = Math.min(d.h || 2.1, h - 0.1);
    const glass = d.kind === 'window';
    if (glass) {
      const t = (d.at[0] - d.wall.a[0]) * d.wall.dx + (d.at[1] - d.wall.a[1]) * d.wall.dz, c = d.wall.cuts.find((q) => q.kind === 'window' && t > q.t0 - 0.1 && t < q.t1 + 0.1);
      y0 = c?.y0 ?? 0.9; y1 = c?.y1 ?? 2.1;
    }
    const kind = glass ? WINDOW : d.kind === 'open' ? OPENING : DOOR, col = glass ? 0xc8dcf0 : d.kind === 'open' ? 0x8a8074 : 0x8a6446;
    if (across) add([cx - hw, y0, depth - 0.04], [cx + hw, y1, depth], col, kind, 2.5);
    else if (cx > 0) add([x1 - 0.04, y0, cz - hw], [x1, y1, cz + hw], col, kind, 2.5);
    else add([x0, y0, cz - hw], [x0 + 0.04, y1, cz + hw], col, kind, 2.5);
  }
  out.sort((a, b) => b.rank - a.rank);
  return { o, n, x0, x1, depth, h, walls, features: out.slice(0, FEATURES) };
}

export function packViews(views: View[]): Float32Array {
  const plain: View = { o: [0, 0], n: [0, 0], x0: -1.6, x1: 1.4, depth: 2.6, h: 2.6, walls: { wall: 0xd8d4cc, floor: 0x8e8a84, ceil: 0xe8e6e0, trim: 0x6a6660, tiled: true, dado: { c: 0xc8d0d0, top: 1.3, cap: 0x4e5a60 } },
    features: [{ lo: [0.2, 0, 2.56], hi: [1.1, 2.05, 2.6], c: rgb(0x8a6446), kind: DOOR, rank: 1 }] };
  const all = [plain, ...views], data = new Float32Array(all.length * TEXELS * 4);
  all.forEach((v, i) => {
    let k = i * TEXELS * 4;
    const put = (a: number, b: number, c: number, d: number) => { data[k++] = a; data[k++] = b; data[k++] = c; data[k++] = d; };
    const W = v.walls;
    put(v.o[0], v.o[1], v.n[0], v.n[1]);
    put(v.x0, v.x1, v.depth, v.h);
    put(...rgb(W.wall), W.dado?.top ?? 0);
    put(...rgb(W.dado?.c ?? W.wall), W.tiled ? 1 : 0);
    put(...rgb(W.floor), W.grid ? 1 : 0);
    put(...rgb(W.ceil), 0);
    put(...rgb(W.dado?.cap ?? W.trim), 0);
    put(...rgb(W.trim), 0);
    for (let j = 0; j < FEATURES; j++) {
      const f = v.features[j];
      if (f) { put(...f.lo, f.kind); put(...f.hi, 0); put(...f.c, 0); }
      else { put(0, -50, 0, 0); put(0.1, -49, 0.1, 0); put(0, 0, 0, 0); }
    }
  });
  return data;
}

export function viewsOf(plan: Plan, walls: (r: PRoom) => Walls | undefined, most = 250): { it: Item; view: View }[] {
  const out: { it: Item; view: View }[] = [];
  for (const it of plan.items) {
    if (out.length >= most) break;
    const r = plan.rooms[it.room];
    const w = r && it.model && MIRRORED.test(it.model) ? walls(r) : undefined;
    if (w) out.push({ it, view: viewFrom(r, it, w) });
  }
  return out;
}
