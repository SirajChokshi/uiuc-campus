import * as THREE from 'three';
import { Carving, gather, type Volume } from '../dooranim/clip.ts';
import { bufOf, idxOf, S } from '../dooranim/scan.ts';
import type { Swing } from '../dooranim/split.ts';
import { finish, type Steps } from '../dooranim/steps.ts';
import { L, M, MeshBuilder, lamp, solid, type Mat, type P3 } from '../mesh.ts';
import type { Model, Part } from '../model.ts';
import { keepPanes } from '../panes.ts';
import type { RearWay } from './api.ts';
import { Back, fitBack } from './fit.ts';

export interface Carved {
  way: RearWay;
  body: Part[];
  swing: Swing[];
  made: Part[];
  over(other: Part[]): { body: Part[]; made: Part[] };
}

const THICK = 0.07;
export const SWING = 2.1;

const WALL = solid(0xc9ccce, 0.7, 0, 0), WALL2 = solid(0xa9aeb3, 0.7, 0, 0), FLOOR = solid(0x4a4d52, 0.85, 0, 0), CEIL = solid(0xd6d8d8, 0.8, 0, 0);
const SEAT = solid(0x2b3f66, 0.75, 0, 0), MATTRESS = solid(0xd9822b, 0.7, 0, 0), SHEET = solid(0xe8e8e4, 0.9, 0, 0), RED = solid(0xa8231f, 0.6, 0, 0);
const PANE = solid(0x59636e, 0.25, 0.2, 0.5), LINER = solid(0xb4b8bb, 0.6, 0, 0), EDGE = solid(0x55585c, 0.6, 0.3, 0), GLOW = lamp(0xfff6e6, L.always);
const SCREEN = lamp(0x0c3a2c, L.always), OXYGEN = solid(0x2f7d4a, 0.5, 0.2, 0.3);

const box = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number): Volume => ({
  planes: [[1, 0, 0, -x0], [-1, 0, 0, x1], [0, 1, 0, -y0], [0, -1, 0, y1], [0, 0, 1, -z0], [0, 0, -1, z1]], lo: [x0, y0, z0], hi: [x1, y1, z1],
});

function face(b: MeshBuilder, p: P3, q: P3, r: P3, t: P3, n: P3, m: Mat) {
  const ux = r[0] - p[0], uy = r[1] - p[1], uz = r[2] - p[2], vx = t[0] - q[0], vy = t[1] - q[1], vz = t[2] - q[2];
  const d = (uy * vz - uz * vy) * n[0] + (uz * vx - ux * vz) * n[1] + (ux * vy - uy * vx) * n[2];
  if (d >= 0) b.quad(p, q, r, t, m); else b.quad(p, t, r, q, m);
}

function area(parts: Part[]) {
  let a = 0;
  for (const p of parts) {
    const b = bufOf(p.geo), I = idxOf(p.geo);
    for (let t = 0; t < I.length; t += 3) {
      const A = I[t] * S, B = I[t + 1] * S, C = I[t + 2] * S;
      a += Math.max(0, (b[B] - b[A]) * (b[C + 1] - b[A + 1]) - (b[C] - b[A]) * (b[B + 1] - b[A + 1])) / 2;
    }
  }
  return a;
}

const roomHalf = (w: RearWay, m: Model) => Math.max(w.half + 0.04, Math.min(w.half + 0.4, m.spec.w / 2 - 0.14));

function lining(w: RearWay, side: number) {
  const b = new MeshBuilder(), x0 = Math.min(0, side * w.half) + 0.004, x1 = Math.max(0, side * w.half) - 0.004;
  const y0 = w.floor + 0.004, y1 = w.top - 0.004, zo = w.z - 0.006, zi = w.z - THICK, xm = (x0 + x1) / 2, W = x1 - x0, H = y1 - y0;
  face(b, [x0, y0, zi], [x1, y0, zi], [x1, y1, zi], [x0, y1, zi], [0, 0, -1], LINER);
  face(b, [x0, y0, zo], [x0, y1, zo], [x0, y1, zi], [x0, y0, zi], [-1, 0, 0], EDGE);
  face(b, [x1, y0, zo], [x1, y1, zo], [x1, y1, zi], [x1, y0, zi], [1, 0, 0], EDGE);
  face(b, [x0, y1, zo], [x1, y1, zo], [x1, y1, zi], [x0, y1, zi], [0, 1, 0], EDGE);
  face(b, [x0, y0, zo], [x1, y0, zo], [x1, y0, zi], [x0, y0, zi], [0, -1, 0], EDGE);
  const wy = y0 + H * 0.74, wh = H * 0.3;
  b.box(xm, wy, zi - 0.004, W * 0.74, wh, 0.01, M.rubber);
  b.box(xm, wy, zi - 0.008, W * 0.66, wh - 0.05, 0.01, PANE);
  b.box(xm, y0 + 0.16, zi - 0.004, W - 0.06, 0.28, 0.01, M.steel);
  const gx = side * 0.1, gy = y0 + H * 0.45;
  b.box(gx, gy, zi - 0.05, 0.03, 0.32, 0.03, M.chrome);
  for (const e of [-0.14, 0.14]) b.box(gx, gy + e, zi - 0.025, 0.025, 0.03, 0.05, M.chrome);
  return b.build();
}

function room(w: RearWay, m: Model) {
  const b = new MeshBuilder(), X = roomHalf(w, m), y0 = w.floor, y1 = w.top + 0.04, z0 = w.front, z1 = w.z - 0.03, h = w.half, len = z1 - z0, zm = (z0 + z1) / 2, H = y1 - y0;
  face(b, [-X, y0, z0], [X, y0, z0], [X, y0, z1], [-X, y0, z1], [0, 1, 0], FLOOR);
  face(b, [-X, y1, z0], [X, y1, z0], [X, y1, z1], [-X, y1, z1], [0, -1, 0], CEIL);
  face(b, [-X, y0, z0], [X, y0, z0], [X, y1, z0], [-X, y1, z0], [0, 0, 1], WALL2);
  for (const s of [-1, 1]) {
    face(b, [s * X, y0, z0], [s * X, y0, z1], [s * X, y1, z1], [s * X, y1, z0], [-s, 0, 0], WALL);
    const j = w.z - 0.16;
    face(b, [s * h, y0, w.z], [s * h, w.top, w.z], [s * h, w.top, j], [s * h, y0, j], [-s, 0, 0], EDGE);
    face(b, [s * h, y0, j], [s * X, y0, j], [s * X, y1, j], [s * h, y1, j], [0, 0, -1], WALL2);
    b.box(s * (h - 0.2), y1 - 0.012, zm, 0.12, 0.02, len * 0.7, GLOW);
    b.box(s * (h - 0.03), y0 + 0.95, w.z - 0.24, 0.03, 0.5, 0.03, M.chrome);
  }
  face(b, [-h, w.top, w.z], [h, w.top, w.z], [h, w.top, w.z - 0.16], [-h, w.top, w.z - 0.16], [0, -1, 0], EDGE);
  face(b, [-h, w.top, w.z - 0.16], [h, w.top, w.z - 0.16], [h, y1, w.z - 0.16], [-h, y1, w.z - 0.16], [0, 0, -1], WALL2);
  b.box(0, y0 - 0.02, w.z - 0.1, 2 * h, 0.045, 0.2, M.steel);

  const { bench } = w, bz0 = z0 + 0.5, bz1 = w.z - 0.45, bx0 = bench.x - 0.24, bw = X - bx0, bx = (bx0 + X) / 2, bm = (bz0 + bz1) / 2, bl = bz1 - bz0;
  b.box(bx + 0.02, (y0 + bench.y - 0.1) / 2, bm, bw - 0.04, bench.y - 0.1 - y0, bl, WALL2);
  b.box(bx, bench.y - 0.05, bm, bw, 0.1, bl, SEAT, 0.03);
  b.box(X - 0.05, bench.y + 0.3, bm, 0.1, 0.55, bl, SEAT, 0.03);

  const cx = -X + 0.14, cy = y0 + H * 0.72;
  b.box(cx, cy, zm - 0.1, 0.28, H * 0.42, len - 0.6, WALL2);
  for (let i = 0; i < 4; i++) {
    const z = z0 + 0.2 + (i + 0.5) * ((len - 0.6) / 4);
    b.box(cx + 0.142, cy, z, 0.01, H * 0.32, (len - 0.6) / 4 - 0.08, PANE);
  }
  b.box(-X + 0.2, y0 + 0.25, z0 + 0.3, 0.4, 0.5, 0.5, RED, 0.03);
  b.box(-0.15, y0 + 0.4, z0 + 0.3, 0.46, 0.12, 0.45, SEAT, 0.03);
  b.box(-0.15, y0 + 0.75, z0 + 0.08, 0.46, 0.6, 0.1, SEAT, 0.03);
  b.box(X - 0.45, y0 + 1.05, z0 + 0.1, 0.4, 0.3, 0.18, M.black);
  b.box(X - 0.45, y0 + 1.06, z0 + 0.192, 0.32, 0.22, 0.01, SCREEN);
  b.box(-X + 0.42, y0 + 0.95, z0 + 0.1, 0.14, 0.6, 0.14, OXYGEN, 0.05);
  b.box(0.1, y0 + 0.004, zm, 0.04, 0.008, len - 0.4, MATTRESS);
  const sx = -X + 0.36, sl = Math.min(1.9, len - 0.9), sz = w.z - 0.35 - sl / 2, sy = y0 + 0.55;
  b.box(sx, sy, sz, 0.52, 0.1, sl, MATTRESS, 0.03);
  b.box(sx, sy + 0.055, sz + sl * 0.12, 0.46, 0.015, sl * 0.6, SHEET);
  b.box(sx, sy + 0.09, sz - sl / 2 + 0.2, 0.36, 0.08, 0.26, SHEET, 0.03);
  b.box(sx, sy - 0.07, sz, 0.54, 0.04, sl, M.steel);
  for (const e of [-0.35, 0.35]) b.box(sx, (y0 + sy) / 2, sz + e * sl, 0.4, sy - y0 - 0.1, 0.04, M.steel);
  return b.build();
}

export function* carveBack(m: Model, parts: Part[]): Steps<Carved | null> {
  const k = yield* Back.of(parts, m.spec.l / 2 - 3.6, m.spec.h);
  const way = fitBack(k, m);
  if (!way) return null;
  yield;
  const C = new Carving(parts), holes = C.begin(), swing: Swing[] = [], { half, floor, top, z } = way;
  const X = roomHalf(way, m) + 0.02;
  const keep = [box(-half, half, floor, top, z - 0.12, z + 0.5)], clear = [box(-X, X, floor - 0.01, top + 0.06, way.front - 0.02, z - 0.12)];
  const got = yield* C.cut(holes, keep, clear, k.near, 0);
  if (area(got.parts) < half * (top - floor)) return null;
  const leaves = new Carving(got.parts), all = every(got.parts);
  for (const side of [-1, 1]) {
    const one = yield* leaves.cut(leaves.begin(), [box(Math.min(0, side * 2), Math.max(0, side * 2), -1, 9, -9, 9)], [], all, 0);
    for (const p of one.parts) if (p.glass) keepPanes(p.geo);
    swing.push({ parts: gather([...one.parts, { geo: lining(way, side), skin: null }]), hx: side * half, hz: z, angle: side * SWING, slide: 0, out: 0 });
    yield;
  }
  for (const q of holes) q.rest.seal();
  C.holes[0] = holes;
  const inside: Part = { geo: room(way, m), skin: null };
  yield;
  const { parts: body, made } = yield* C.opening([0], [inside]);
  if (body.includes(inside)) made.push(inside);
  const over = (other: Part[]) => {
    const out: Part[] = [], extra: Part[] = [], fresh: Part[] = [];
    for (const p of other) {
      const i = parts.findIndex((q) => verts(q) === verts(p));
      if (i < 0) { fresh.push(p); continue; }
      if (!holes[i].tris.length) { out.push(p); continue; }
      const cut = without(p, parts[i], holes[i].tris);
      if (cut) { out.push(cut); extra.push(cut); }
    }
    for (const p of made) if (!p.geo.userData.lent) out.push(p);
    if (fresh.length) {
      const F = new Carving(fresh), H = F.begin();
      finish(F.cut(H, [], [...keep, ...clear], every(fresh), 0));
      for (const q of H) q.rest.seal();
      F.holes[0] = H;
      const r = F.body([0]);
      out.push(...r.parts); extra.push(...r.made);
    }
    return { body: out, made: extra };
  };
  return { way, body, swing, made: [...made, ...swing.flatMap((s) => s.parts)], over };
}

const verts = (p: Part) => (p.geo.attributes.position as THREE.InterleavedBufferAttribute).data;
const every = (parts: Part[]) => parts.map((p) => Array.from({ length: idxOf(p.geo).length / 3 }, (_, i) => i * 3));

function without(p: Part, from: Part, gone: number[]): Part | null {
  const I = idxOf(from.geo), J = idxOf(p.geo), kept = J.slice(), drop = new Map<number, number[]>();
  for (const t of gone) { const l = drop.get(I[t * 3]); if (l) l.push(t * 3); else drop.set(I[t * 3], [t * 3]); }
  let w = 0;
  for (let t = 0; t < J.length; t += 3) {
    if (drop.get(J[t])?.some((o) => I[o + 1] === J[t + 1] && I[o + 2] === J[t + 2])) continue;
    kept[w++] = J[t]; kept[w++] = J[t + 1]; kept[w++] = J[t + 2];
  }
  if (!w) return null;
  const g = new THREE.BufferGeometry();
  for (const [name, a] of Object.entries(p.geo.attributes)) g.setAttribute(name, a);
  g.setIndex(new THREE.BufferAttribute(kept.slice(0, w), 1));
  g.boundingSphere = p.geo.boundingSphere; g.boundingBox = p.geo.boundingBox; g.userData.shared = g.userData.lent = true;
  return { ...p, geo: g };
}
